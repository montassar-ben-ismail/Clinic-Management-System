import { prisma } from "@/lib/prisma";
import { errorText, getClinicTimezone } from "@/lib/appointments";
import { utcToLocal } from "@/lib/tz";
import { balanceOf, type PaymentLike } from "@/lib/billing-core";

/*
 * Facturation : fonctions serveur partagées par les routes et les pages.
 * Les règles d'intégrité (numéros sans trou, immutabilité, soldes) sont dans la BASE
 * (triggers) ; ici on traduit leurs refus en messages clairs pour l'utilisateur.
 */

//année fiscale = année civile LOCALE du cabinet (un document émis le 31 décembre à 23h30 reste de cette année-là)
export async function currentFiscalYear(clinicId: string): Promise<number> {
    const timezone = await getClinicTimezone(clinicId);
    return Number(utcToLocal(Date.now(), timezone).dateStr.slice(0, 4));
}

//refus de la base (messages des triggers/contraintes, sans accents) -> message utilisateur
const DB_MESSAGES: [RegExp, string][] = [
    [/depasse le solde/i, "Le paiement dépasse le solde dû"],
    [/depasse le paiement d origine/i, "Le remboursement dépasse le paiement d'origine"],
    [/origine invalide/i, "Paiement d'origine invalide"],
    [/seule une facture emise/i, "Seule une facture émise peut recevoir des paiements"],
    [/remboursez les paiements/i, "Remboursez d'abord les paiements avant d'annuler la facture"],
    [/motif d annulation/i, "Un motif d'annulation est obligatoire"],
    [/document emis ne peut plus etre modifie|lignes d un document emis|ne peut pas etre supprime|changement de statut interdit|brouillon ne peut qu/i, "Ce document est émis : il n'est plus modifiable"],
    [/totaux du document ne correspondent/i, "Les totaux ne correspondent pas aux lignes : rechargez la page"],
    [/sans ligne ne peut pas etre emis/i, "Ajoutez au moins une ligne avant d'émettre"],
    [/total superieur a zero/i, "Le total doit être supérieur à zéro pour émettre le document"],
    [/Invoice_one_active_invoice_per_appointment/i, "Ce rendez-vous a déjà une facture"],
    [/Invoice_sourceProformaId_key/i, "Ce proforma a déjà été converti"],
];

/** Message clair si l'erreur vient d'une garde de la base de facturation, sinon null (erreur inattendue). */
export function billingDbError(error: unknown): string | null {
    const text = errorText(error);
    for (const [pattern, message] of DB_MESSAGES) {
        if (pattern.test(text)) return message;
    }
    return null;
}

//identité du patient FIGÉE sur le document ; null si le patient n'existe pas ici ou est anonymisé
export async function patientSnapshot(clinicId: string, patientId: string) {
    const patient = await prisma.patient.findFirst({
        where: { id: patientId, clinicId, anonymizedAt: null },
        select: { firstName: true, lastName: true, address: true, postalCode: true, city: true },
    });
    if (!patient) return null;
    const address = [patient.address, [patient.postalCode, patient.city].filter(Boolean).join(" ")].filter(Boolean).join(", ");
    return { name: `${patient.lastName.toUpperCase()} ${patient.firstName}`, address: address || null };
}

export const invoiceListSelect = {
    id: true, kind: true, status: true, number: true, patientId: true, patientName: true,
    totalMinor: true, issuedAt: true, createdAt: true, dueDate: true,
} as const;

/** Encaissé net et solde de plusieurs factures, en UNE requête. */
export async function balancesFor(invoiceIds: string[], totals: Map<string, number>) {
    const sums = invoiceIds.length === 0 ? [] : await prisma.payment.groupBy({
        by: ["invoiceId", "kind"],
        where: { invoiceId: { in: invoiceIds } },
        _sum: { amountMinor: true },
    });
    const result = new Map<string, ReturnType<typeof balanceOf>>();
    for (const id of invoiceIds) {
        const payments: PaymentLike[] = sums.filter((s) => s.invoiceId === id).map((s) => ({ kind: s.kind, amountMinor: s._sum.amountMinor ?? 0 }));
        result.set(id, balanceOf(totals.get(id) ?? 0, payments));
    }
    return result;
}

/** Total restant dû sur toutes les factures ÉMISES du cabinet. */
export async function outstandingTotal(clinicId: string): Promise<number> {
    const [issued, sums] = await Promise.all([
        prisma.invoice.aggregate({ where: { clinicId, kind: "INVOICE", status: "ISSUED" }, _sum: { totalMinor: true } }),
        prisma.payment.groupBy({
            by: ["kind"],
            where: { clinicId, invoice: { kind: "INVOICE", status: "ISSUED" } },
            _sum: { amountMinor: true },
        }),
    ]);
    const paid = sums.reduce((total, s) => total + (s.kind === "PAYMENT" ? 1 : -1) * (s._sum.amountMinor ?? 0), 0);
    return (issued._sum.totalMinor ?? 0) - paid;
}

/**
 * Émet un BROUILLON : le fige, lui donne son numéro (attribué par la base, sans trou) et fixe
 * l'identité du patient telle qu'elle est à cet instant. Renvoie 0 si ce n'était plus un brouillon.
 * Peut lever une erreur de la base (passer par billingDbError pour l'expliquer).
 */
export async function issueDraft(clinicId: string, invoiceId: string, patientId: string): Promise<number> {
    const snapshot = await patientSnapshot(clinicId, patientId);
    if (!snapshot) throw new Error("PATIENT_UNAVAILABLE");
    const fiscalYear = await currentFiscalYear(clinicId);
    const updated = await prisma.invoice.updateMany({
        where: { id: invoiceId, clinicId, status: "DRAFT" },
        data: { status: "ISSUED", issuedAt: new Date(), fiscalYear, patientName: snapshot.name, patientAddress: snapshot.address },
    });
    return updated.count;
}
