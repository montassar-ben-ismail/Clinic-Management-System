/*
 * Argent : dinar tunisien (TND), 3 décimales.
 * 1 TND = 1000 millimes. Tous les montants sont des ENTIERS de millimes ("minor units") :
 * on ne calcule jamais avec des nombres décimaux (0,1 + 0,2 ≠ 0,3 en flottant).
 * Fichier sans dépendance serveur : utilisable côté navigateur.
 */
export const CURRENCY = "TND";
export const DECIMALS = 3;
export const MINOR_PER_UNIT = 1000;

//25000 -> "25,000 TND" (séparateur de milliers : espace insécable, virgule décimale)
export function formatMoney(minor: number): string {
    const negative = minor < 0;
    const abs = Math.abs(Math.round(minor));
    const whole = Math.floor(abs / MINOR_PER_UNIT);
    const fraction = String(abs % MINOR_PER_UNIT).padStart(DECIMALS, "0");
    const grouped = String(whole).replace(/\B(?=(\d{3})+(?!\d))/g, " ");
    return `${negative ? "-" : ""}${grouped},${fraction} ${CURRENCY}`;
}

//ancien nom, conservé pour le code existant
export const formatPrice = formatMoney;

//25500 -> "25.500" (valeur d'un champ de saisie)
export function minorToInput(minor: number): string {
    const abs = Math.abs(Math.round(minor));
    return `${minor < 0 ? "-" : ""}${Math.floor(abs / MINOR_PER_UNIT)}.${String(abs % MINOR_PER_UNIT).padStart(DECIMALS, "0")}`;
}

/**
 * Montant saisi en TND -> millimes (entier), ou null si invalide.
 * Accepte "25", "25.5", "25,500" ; refuse plus de 3 décimales, les négatifs, les notations
 * scientifiques ("1e3") et tout ce qui n'est pas un nombre : on ne devine jamais.
 */
export function parseMoney(input: unknown): number | null {
    let text: string;
    if (typeof input === "number") {
        if (!Number.isFinite(input)) return null;
        text = String(input);
    } else if (typeof input === "string") {
        text = input.trim().replace(",", ".");
    } else {
        return null;
    }
    const match = /^(\d{1,9})(?:\.(\d{1,3}))?$/.exec(text);
    if (!match) return null;
    const fraction = (match[2] ?? "").padEnd(DECIMALS, "0");
    return Number(match[1]) * MINOR_PER_UNIT + Number(fraction);
}
