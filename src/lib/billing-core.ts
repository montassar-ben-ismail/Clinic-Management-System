/*
 * CŒUR DU CALCUL DE FACTURATION : fonctions PURES, entiers uniquement (millimes).
 * Fichier sans dépendance serveur : le navigateur l'utilise pour AFFICHER un aperçu, mais
 * les montants enregistrés sont TOUJOURS recalculés par le serveur avec ce même code ;
 * la base vérifie ensuite que les totaux sont cohérents. Rien du client n'est cru.
 */

export const BILLING_LIMITS = {
    maxLines: 100,
    maxQuantity: 1000,
    maxUnitMinor: 1_000_000_000, //1 000 000 TND
    maxLineGrossMinor: 1_000_000_000,
    maxDocumentMinor: 2_000_000_000, //limite d'un entier 32 bits de la base
    description: 200,
} as const;

export type LineInput = {
    description: string;
    quantity: number;
    unitPriceMinor: number;
    //points de base : 10000 = 100 %, 1900 = 19 %
    discountBp: number;
    taxRateBp: number;
    serviceId?: string | null;
};

export type ComputedLine = LineInput & {
    grossMinor: number; //quantité × prix unitaire
    discountMinor: number;
    netMinor: number; //brut − remise (base de la TVA)
    taxMinor: number;
    totalMinor: number; //net + TVA
};

export type ComputedDocument = {
    lines: ComputedLine[];
    grossMinor: number;
    discountMinor: number;
    taxMinor: number;
    totalMinor: number;
};

//pourcentage d'un montant, arrondi au millime le plus proche (0,5 vers le haut). Entiers seulement.
export function percentOf(amountMinor: number, basisPoints: number): number {
    return Math.floor((amountMinor * basisPoints + 5000) / 10000);
}

const isInt = (n: unknown): n is number => typeof n === "number" && Number.isInteger(n);

/** Calcule une ligne, ou renvoie un message d'erreur. */
export function computeLine(input: LineInput): { ok: true; line: ComputedLine } | { ok: false; error: string } {
    const L = BILLING_LIMITS;
    if (!isInt(input.quantity) || input.quantity < 1 || input.quantity > L.maxQuantity) {
        return { ok: false, error: `Quantité invalide (1 à ${L.maxQuantity})` };
    }
    if (!isInt(input.unitPriceMinor) || input.unitPriceMinor < 0 || input.unitPriceMinor > L.maxUnitMinor) {
        return { ok: false, error: "Prix unitaire invalide" };
    }
    if (!isInt(input.discountBp) || input.discountBp < 0 || input.discountBp > 10000) {
        return { ok: false, error: "Remise invalide (0 à 100 %)" };
    }
    if (!isInt(input.taxRateBp) || input.taxRateBp < 0 || input.taxRateBp > 10000) {
        return { ok: false, error: "Taux de TVA invalide (0 à 100 %)" };
    }
    const grossMinor = input.quantity * input.unitPriceMinor;
    if (grossMinor > L.maxLineGrossMinor) {
        return { ok: false, error: "Montant de la ligne trop élevé" };
    }
    const discountMinor = percentOf(grossMinor, input.discountBp);
    const netMinor = grossMinor - discountMinor;
    const taxMinor = percentOf(netMinor, input.taxRateBp);
    return { ok: true, line: { ...input, grossMinor, discountMinor, netMinor, taxMinor, totalMinor: netMinor + taxMinor } };
}

/** Calcule tout le document (la remise et la TVA sont calculées ligne par ligne, puis additionnées). */
export function computeDocument(inputs: LineInput[]): { ok: true; document: ComputedDocument } | { ok: false; error: string } {
    if (inputs.length === 0) return { ok: false, error: "Ajoutez au moins une ligne" };
    if (inputs.length > BILLING_LIMITS.maxLines) return { ok: false, error: `${BILLING_LIMITS.maxLines} lignes maximum` };
    const lines: ComputedLine[] = [];
    for (const [index, input] of inputs.entries()) {
        const result = computeLine(input);
        if (!result.ok) return { ok: false, error: `Ligne ${index + 1} : ${result.error}` };
        lines.push(result.line);
    }
    const sum = (key: "grossMinor" | "discountMinor" | "taxMinor" | "totalMinor") => lines.reduce((total, line) => total + line[key], 0);
    const document = { lines, grossMinor: sum("grossMinor"), discountMinor: sum("discountMinor"), taxMinor: sum("taxMinor"), totalMinor: sum("totalMinor") };
    if (document.totalMinor > BILLING_LIMITS.maxDocumentMinor) {
        return { ok: false, error: "Le total du document est trop élevé" };
    }
    return { ok: true, document };
}

/* ───────────── Paiements et soldes ───────────── */

export type PaymentLike = { kind: "PAYMENT" | "REFUND"; amountMinor: number };

//encaissé net = paiements − remboursements
export function netPaid(payments: PaymentLike[]): number {
    return payments.reduce((total, p) => total + (p.kind === "PAYMENT" ? p.amountMinor : -p.amountMinor), 0);
}

export type PaymentStatus = "UNPAID" | "PARTIAL" | "PAID";

export function balanceOf(totalMinor: number, payments: PaymentLike[]): { paidMinor: number; balanceMinor: number; status: PaymentStatus } {
    const paidMinor = netPaid(payments);
    const balanceMinor = totalMinor - paidMinor;
    return { paidMinor, balanceMinor, status: paidMinor <= 0 ? "UNPAID" : balanceMinor <= 0 ? "PAID" : "PARTIAL" };
}

export const PAYMENT_STATUS_LABELS: Record<PaymentStatus, string> = {
    UNPAID: "Impayée",
    PARTIAL: "Partiellement payée",
    PAID: "Payée",
};

/* ───────────── Saisie : pourcentages ───────────── */

/** "19", "19.5", "12,25" -> points de base (1900, 1950, 1225) ; null si invalide (> 2 décimales, hors 0–100). */
export function parsePercentToBp(input: unknown): number | null {
    let text: string;
    if (typeof input === "number") {
        if (!Number.isFinite(input)) return null;
        text = String(input);
    } else if (typeof input === "string") {
        text = input.trim().replace(",", ".");
    } else {
        return null;
    }
    const match = /^(\d{1,3})(?:\.(\d{1,2}))?$/.exec(text);
    if (!match) return null;
    const bp = Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0"));
    return bp <= 10000 ? bp : null;
}

export const bpToPercentText = (bp: number): string => (bp % 100 === 0 ? String(bp / 100) : (bp / 100).toFixed(2).replace(/0$/, ""));

//taux de TVA courants proposés dans l'interface (le cabinet peut en saisir un autre)
export const COMMON_TAX_RATES_BP = [0, 700, 1300, 1900];

/* ───────────── Protection des données de carte ───────────── */

function luhnValid(digits: string): boolean {
    let sum = 0;
    let double = false;
    for (let i = digits.length - 1; i >= 0; i--) {
        let n = Number(digits[i]);
        if (double) {
            n *= 2;
            if (n > 9) n -= 9;
        }
        sum += n;
        double = !double;
    }
    return sum % 10 === 0;
}

/**
 * Vrai si le texte contient quelque chose qui ressemble à un NUMÉRO DE CARTE BANCAIRE
 * (13 à 19 chiffres, séparés ou non, valides selon l'algorithme de Luhn).
 * Le cabinet n'a pas le droit de conserver ces numéros : le champ « référence » d'un
 * paiement sert à un numéro de virement ou de chèque, jamais à une carte.
 */
export function looksLikeCardNumber(text: string): boolean {
    for (const run of text.match(/(?:\d[ -]?){13,19}/g) ?? []) {
        const digits = run.replace(/\D/g, "");
        if (digits.length >= 13 && digits.length <= 19 && luhnValid(digits)) return true;
    }
    return false;
}
