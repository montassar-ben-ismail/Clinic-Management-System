import { prisma } from "@/lib/prisma";
import { AUDIT_LABELS } from "@/lib/audit";
import { STATUS_LABELS } from "@/lib/scheduling-core";
import { readableFilter } from "@/lib/consultations";

/*
 * Chronologie d'un patient.
 *
 * Un "événement" est une ligne datée. Chaque module alimente la chronologie
 * en ajoutant une source dans getPatientTimeline() :
 *   - fiche patient (créée, modifiée, archivée…)  ← disponible aujourd'hui (journal d'audit)
 *   - rendez-vous                                  ← disponible
 *   - consultations, factures, paiements            ← à brancher quand ces
 *     modules existeront (même forme d'événement, puis tri par date).
 */
export type TimelineKind = "record" | "appointment" | "consultation" | "invoice" | "payment";

export type TimelineEvent = {
    id: string;
    date: Date;
    kind: TimelineKind;
    title: string;
};

export async function getPatientTimeline(
    clinicId: string,
    patientId: string,
    //réservé aux utilisateurs qui ont le droit de lire les consultations
    consultations?: { actor: { id: string; role: "ADMIN" | "PRACTITIONER" | "SECRETARY" | null } }
): Promise<TimelineEvent[]> {
    //source 1 : événements de la fiche, tirés du journal d'audit (jamais de données perso)
    const logs = await prisma.auditLog.findMany({
        where: {
            clinicId, targetType: "Patient", targetId: patientId,
            //les événements « consultation.* » révèlent l'existence et les dates d'un dossier médical :
            //masqués à qui n'a pas le droit de lire les consultations ; et même pour les autres,
            //on écarte les accès/échecs (bruit) pour ne garder que les faits (ouverte, signée, addendum)
            NOT: consultations
                ? [{ action: { in: ["consultation.view", "consultation.history_view", "consultation.sign_failed"] } }]
                : [{ action: { startsWith: "consultation." } }],
        },
        orderBy: { createdAt: "desc" },
        take: 50,
        select: { id: true, createdAt: true, action: true },
    });
    const events: TimelineEvent[] = logs.map((log) => ({
        id: log.id,
        date: log.createdAt,
        kind: "record",
        title: AUDIT_LABELS[log.action] ?? log.action,
    }));

    //source 2 : rendez-vous (avec leur statut actuel)
    const appointments = await prisma.appointment.findMany({
        where: { clinicId, patientId },
        orderBy: { startsAt: "desc" },
        take: 50,
        select: { id: true, startsAt: true, typeName: true, status: true },
    });
    for (const a of appointments) {
        events.push({
            id: `appointment-${a.id}`,
            date: a.startsAt,
            kind: "appointment",
            title: `${a.typeName} — ${STATUS_LABELS[a.status]}`,
        });
    }

    //source 3 : consultations (date + statut seulement, jamais le contenu clinique)
    if (consultations) {
        const rows = await prisma.consultation.findMany({
            where: { clinicId, patientId, ...readableFilter(consultations.actor) },
            orderBy: { createdAt: "desc" },
            take: 50,
            select: { id: true, status: true, createdAt: true, signedAt: true },
        });
        for (const c of rows) {
            events.push({
                id: `consultation-${c.id}`,
                date: c.signedAt ?? c.createdAt,
                kind: "consultation",
                title: c.status === "SIGNED" ? "Consultation signée" : "Consultation (brouillon)",
            });
        }
    }

    //sources futures : invoices, payments → events.push(...)

    return events.sort((a, b) => b.date.getTime() - a.date.getTime());
}
