import { prisma } from "@/lib/prisma";
import { addDaysStr, localToUtc, utcToLocal } from "@/lib/tz";
import { can, type RoleName } from "@/lib/permissions";
import type { StatusName } from "@/lib/scheduling-core";

/*
 * « Aujourd'hui » : les rendez-vous du jour et les tâches en attente.
 * Chaque tâche n'est calculée que si le rôle a le droit de lire le module concerné.
 * Un praticien ne voit que SES rendez-vous ; l'administrateur et le secrétariat voient tout le cabinet.
 */

export const TODAY_APPOINTMENTS_LIMIT = 40;

export type TodayAppointment = {
    id: string;
    time: string; //« HH:MM » heure locale du cabinet
    patientName: string;
    practitionerName: string;
    typeName: string;
    status: StatusName;
};

export type PendingTask = {
    key: string;
    label: string;
    count: number;
    href: string;
};

export type TodayOverview = {
    appointments: TodayAppointment[];
    totalToday: number; //peut dépasser la liste affichée (plafonnée)
    tasks: PendingTask[];
};

const pad = (n: number) => String(n).padStart(2, "0");

export async function getToday(params: {
    clinicId: string;
    timezone: string;
    today: string;
    actor: { id: string; role: RoleName };
}): Promise<TodayOverview> {
    const { clinicId, timezone, today, actor } = params;
    const from = new Date(localToUtc(today, 0, timezone));
    const to = new Date(localToUtc(addDaysStr(today, 1), 0, timezone));
    const now = new Date();
    const ownOnly = actor.role === "PRACTITIONER" ? { practitionerId: actor.id } : {};
    const canAgenda = can(actor.role, "appointments", "read");
    const canBilling = can(actor.role, "billing", "read");
    const canWriteConsultations = can(actor.role, "consultations", "write");

    const dayWhere = { clinicId, startsAt: { gte: from, lt: to }, status: { not: "CANCELLED" as const }, ...ownOnly };

    const [rows, totalToday, toConfirm, stale, drafts, draftInvoices, overdue, waiting] = await Promise.all([
        canAgenda
            ? prisma.appointment.findMany({
                where: dayWhere,
                orderBy: { startsAt: "asc" },
                take: TODAY_APPOINTMENTS_LIMIT,
                select: {
                    id: true, startsAt: true, typeName: true, status: true,
                    patient: { select: { firstName: true, lastName: true } },
                    practitioner: { select: { name: true, email: true } },
                },
            })
            : [],
        canAgenda ? prisma.appointment.count({ where: dayWhere }) : 0,
        //demandes (souvent en ligne) à confirmer, pas encore commencées
        canAgenda ? prisma.appointment.count({ where: { clinicId, status: "REQUESTED", startsAt: { gte: now }, ...ownOnly } }) : 0,
        //rendez-vous confirmés déjà commencés mais jamais clôturés (ni « terminé » ni « absent »)
        canAgenda ? prisma.appointment.count({ where: { clinicId, status: "CONFIRMED", startsAt: { lt: now }, ...ownOnly } }) : 0,
        //mes comptes rendus encore en brouillon
        canWriteConsultations ? prisma.consultation.count({ where: { clinicId, authorId: actor.id, status: "DRAFT" } }) : 0,
        canBilling ? prisma.invoice.count({ where: { clinicId, kind: "INVOICE", status: "DRAFT" } }) : 0,
        canBilling
            ? prisma.$queryRaw<{ n: number }[]>`
                SELECT count(*)::int AS n
                FROM "Invoice" i
                LEFT JOIN (
                    SELECT "invoiceId", SUM(CASE WHEN "kind" = 'PAYMENT' THEN "amountMinor" ELSE -"amountMinor" END) AS net
                    FROM "Payment" WHERE "clinicId" = ${clinicId} GROUP BY "invoiceId"
                ) pay ON pay."invoiceId" = i."id"
                WHERE i."clinicId" = ${clinicId} AND i."kind" = 'INVOICE' AND i."status" = 'ISSUED'
                  AND i."dueDate" < ${today}::date AND i."totalMinor" > COALESCE(pay.net, 0)`
            : [],
        canAgenda ? prisma.waitlistEntry.count({ where: { clinicId, status: "WAITING" } }) : 0,
    ]);

    const appointments: TodayAppointment[] = rows.map((r) => {
        const local = utcToLocal(r.startsAt.getTime(), timezone);
        return {
            id: r.id,
            time: `${pad(Math.floor(local.minutes / 60))}:${pad(local.minutes % 60)}`,
            patientName: `${r.patient.firstName} ${r.patient.lastName}`.trim(),
            practitionerName: r.practitioner.name ?? r.practitioner.email,
            typeName: r.typeName,
            status: r.status,
        };
    });

    const tasks: PendingTask[] = [
        { key: "confirm", label: "Demandes de rendez-vous à confirmer", count: toConfirm, href: "/agenda" },
        { key: "stale", label: "Rendez-vous passés à clôturer (terminé ou absent)", count: stale, href: "/agenda" },
        { key: "notes", label: "Comptes rendus en brouillon à signer", count: drafts, href: "/patients" },
        { key: "draft-invoices", label: "Factures en brouillon à émettre", count: draftInvoices, href: "/facturation" },
        { key: "overdue", label: "Factures en retard d'échéance", count: overdue[0]?.n ?? 0, href: "/facturation" },
        { key: "waitlist", label: "Patients en liste d'attente", count: waiting, href: "/agenda/attente" },
    ].filter((t) => t.count > 0);

    return { appointments, totalToday, tasks };
}
