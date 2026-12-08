import { z } from "zod";
import { BILLING_LIMITS, looksLikeCardNumber, parsePercentToBp } from "@/lib/billing-core";
import { parseMoney } from "@/lib/money";
import { isValidDateStr } from "@/lib/tz";

//montant saisi en TND (chaîne ou nombre) -> millimes ; plus de 3 décimales = refusé, jamais arrondi en silence
const money = (label: string) =>
    z.union([z.string(), z.number()])
        .refine((v) => parseMoney(v) !== null, `${label} invalide (3 décimales maximum)`)
        .transform((v) => parseMoney(v)!);

//pourcentage facultatif (vide ou absent = 0) -> points de base
const percent = (label: string) =>
    z.union([z.string(), z.number()]).nullish()
        .refine((v) => v === undefined || v === null || v === "" || parsePercentToBp(v) !== null, `${label} invalide (0 à 100, 2 décimales maximum)`)
        .transform((v) => (v === undefined || v === null || v === "" ? 0 : parsePercentToBp(v)!));

//texte libre : jamais un numéro de carte bancaire
const noCardNumber = (value: string | null | undefined) => !value || !looksLikeCardNumber(value);
const CARD_MESSAGE = "Ne saisissez jamais un numéro de carte bancaire : indiquez seulement une référence (virement, chèque…)";

export const lineSchema = z.object({
    description: z.string().trim().min(1, "La description est obligatoire").max(BILLING_LIMITS.description, "Description trop longue"),
    quantity: z.number({ message: "Quantité invalide" }).int("Quantité invalide").min(1, "Quantité minimale : 1").max(BILLING_LIMITS.maxQuantity, `Quantité maximale : ${BILLING_LIMITS.maxQuantity}`),
    unitPrice: money("Prix unitaire"),
    discountPercent: percent("Remise"),
    taxPercent: percent("TVA"),
    serviceId: z.string().max(100).nullish().transform((v) => v ?? null),
}).refine((l) => l.unitPrice <= BILLING_LIMITS.maxUnitMinor, { message: "Prix unitaire trop élevé", path: ["unitPrice"] })
  .transform((l) => ({
      description: l.description, quantity: l.quantity, unitPriceMinor: l.unitPrice,
      discountBp: l.discountPercent, taxRateBp: l.taxPercent, serviceId: l.serviceId,
  }));

const dueDate = z.string().refine(isValidDateStr, "Date d'échéance invalide").nullish().transform((v) => v ?? null);
const notes = z.string().trim().max(1000, "Note trop longue (1000 caractères maximum)").nullish().transform((v) => (v ? v : null));

//création : si un rendez-vous est donné, les lignes peuvent être vides (ligne par défaut = la consultation)
export const createDocumentSchema = z.object({
    kind: z.enum(["PROFORMA", "INVOICE"]),
    patientId: z.string().min(1).max(100),
    appointmentId: z.string().min(1).max(100).nullish().transform((v) => v ?? null),
    dueDate,
    notes,
    lines: z.array(lineSchema).max(BILLING_LIMITS.maxLines, `${BILLING_LIMITS.maxLines} lignes maximum`),
});

export const updateDocumentSchema = z.object({
    dueDate,
    notes,
    lines: z.array(lineSchema).min(1, "Ajoutez au moins une ligne").max(BILLING_LIMITS.maxLines, `${BILLING_LIMITS.maxLines} lignes maximum`),
});

const METHODS = ["CASH", "CARD", "BANK_TRANSFER", "CHEQUE", "OTHER"] as const;
export const PAYMENT_METHOD_LABELS: Record<(typeof METHODS)[number], string> = {
    CASH: "Espèces", CARD: "Carte bancaire", BANK_TRANSFER: "Virement", CHEQUE: "Chèque", OTHER: "Autre",
};
export const PAYMENT_METHODS = METHODS;

const reference = z.string().trim().max(100, "Référence trop longue").nullish()
    .refine(noCardNumber, CARD_MESSAGE).transform((v) => (v ? v : null));
const shortNote = z.string().trim().max(300, "Note trop longue (300 caractères maximum)").nullish()
    .refine(noCardNumber, CARD_MESSAGE).transform((v) => (v ? v : null));

export const paymentSchema = z.object({
    amount: money("Montant"),
    method: z.enum(METHODS),
    reference,
    note: shortNote,
}).refine((p) => p.amount > 0, { message: "Le montant doit être supérieur à zéro", path: ["amount"] })
  .refine((p) => p.amount <= BILLING_LIMITS.maxDocumentMinor, { message: "Montant trop élevé", path: ["amount"] });

export const refundSchema = z.object({
    amount: money("Montant"),
    method: z.enum(METHODS),
    reason: z.string().trim().min(3, "Le motif du remboursement est obligatoire").max(300, "Motif trop long")
        .refine(noCardNumber, CARD_MESSAGE),
}).refine((p) => p.amount > 0, { message: "Le montant doit être supérieur à zéro", path: ["amount"] });

export const cancelSchema = z.object({
    reason: z.string().trim().min(3, "Le motif d'annulation est obligatoire").max(300, "Motif trop long"),
});

export const serviceSchema = z.object({
    name: z.string().trim().min(2, "Le nom est obligatoire").max(100, "Nom trop long"),
    code: z.string().trim().max(30, "Code trop long").nullish().transform((v) => (v ? v : null)),
    price: money("Prix").refine((v) => v <= BILLING_LIMITS.maxUnitMinor, "Prix trop élevé"),
    taxPercent: percent("TVA"),
    active: z.boolean().optional(),
});

export const billingSettingsSchema = z.object({
    taxId: z.string().trim().max(50, "Matricule fiscal trop long").nullish().transform((v) => (v ? v : null)),
    invoiceFooter: z.string().trim().max(500, "Pied de page trop long (500 caractères maximum)").nullish().transform((v) => (v ? v : null)),
    enabledPaymentMethods: z.array(z.enum(METHODS)).min(1, "Activez au moins un moyen de paiement")
        .transform((list) => [...new Set(list)]),
});
