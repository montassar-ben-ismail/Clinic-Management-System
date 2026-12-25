import { prisma } from "@/lib/prisma";
import { Prisma } from "@/generated/prisma/client";
import { addDaysStr, localToUtc } from "@/lib/tz";
import { bucketKeys, granularityFor, type Granularity } from "@/lib/periods";
import { readableFilter } from "@/lib/consultations";
import type { RoleName } from "@/lib/permissions";
import type { StatusName } from "@/lib/scheduling-core";

/*
 * Indicateurs de pilotage. TOUT est agrégé en base (jamais de boucle sur des milliers de lignes).
 *
 * Définitions (affichées à l'écran) :
 *  - période  : jours calendaires dans le fuseau du cabinet, bornes incluses ;
 *  - rendez-vous : ceux dont l'HEURE DE DÉBUT tombe dans la période ;
 *  - taux d'absence      = absents ÷ (terminés + absents) ;
 *  - taux d'annulation   = annulés ÷ tous les rendez-vous de la période ;
 *  - facturé  : total des factures ÉMISES (hors annulées) dont la date d'émission est dans la période ;
 *  - encaissé : paiements − remboursements enregistrés dans la période ;
 *  - reste à encaisser : solde des factures émises, tous exercices confondus, À CE JOUR ;
 *  - filtre praticien : seuls les documents RATTACHÉS à un rendez-vous de ce praticien sont comptés.
 */

export type AppointmentIndicators = {
    total: number;
    byStatus: Record<StatusName, number>;
    noShowRatePercent: number | null;
    cancellationRatePercent: number | null;
    onlineRequests: number;
};

export type MethodBreakdown = { method: string; paymentsMinor: number; refundsMinor: number; netMinor: number };

export type FinanceIndicators = {
    invoicedMinor: number;
    invoicedCount: number;
    taxMinor: number;
    paymentsMinor: number;
    refundsMinor: number;
    collectedNetMinor: number;
    byMethod: MethodBreakdown[];
    outstandingMinor: number;
    unpaidCount: number;
    overdueMinor: number;
    granularity: Granularity;
    series: { key: string; invoicedMinor: number; collectedMinor: number }[];
};

export type Indicators = {
    appointments: AppointmentIndicators | null;
    signedConsultations: number | null;
    finance: FinanceIndicators | null;
};

const STATUSES: StatusName[] = ["REQUESTED", "CONFIRMED", "COMPLETED", "CANCELLED", "NO_SHOW"];

//BigInt (sommes SQL) -> nombre ; les montants restent bien en dessous de 2^53
const num = (value: unknown): number => Number(value ?? 0);

//1 décimale ; null s'il n'y a rien à diviser (on n'affiche pas « 0 % » quand il n'y a aucune donnée)
const percent = (part: number, whole: number): number | null => (whole === 0 ? null : Math.round((part / whole) * 1000) / 10);

//instant UTC (ms) -> texte « timestamp sans fuseau » : le cast SQL ::timestamp ne dépend d'aucun réglage de fuseau du serveur
const stamp = (ms: number) => new Date(ms).toISOString().replace("Z", "");

export async function getIndicators(params: {
    clinicId: string;
    timezone: string;
    from: string; //jour local, inclus
    to: string; //jour local, inclus
    today: string; //jour local
    practitionerId: string | null;
    include: { appointments: boolean; finance: boolean; consultations: boolean };
    actor: { id: string; role: RoleName | null };
}): Promise<Indicators> {
    const { clinicId, timezone, practitionerId, include } = params;
    const fromMs = localToUtc(params.from, 0, timezone);
    const toMs = localToUtc(addDaysStr(params.to, 1), 0, timezone); //exclusif
    const fromDate = new Date(fromMs);
    const toDate = new Date(toMs);

    const [appointments, signedConsultations, finance] = await Promise.all([
        include.appointments ? appointmentIndicators(clinicId, fromDate, toDate, practitionerId) : null,
        include.consultations
            ? prisma.consultation.count({
                where: {
                    clinicId, status: "SIGNED", signedAt: { gte: fromDate, lt: toDate },
                    ...readableFilter(params.actor),
                    ...(practitionerId ? { authorId: practitionerId } : {}),
                },
            })
            : null,
        include.finance ? financeIndicators({ clinicId, timezone, fromMs, toMs, from: params.from, to: params.to, today: params.today, practitionerId }) : null,
    ]);
    return { appointments, signedConsultations, finance };
}

async function appointmentIndicators(clinicId: string, from: Date, to: Date, practitionerId: string | null): Promise<AppointmentIndicators> {
    const where = { clinicId, startsAt: { gte: from, lt: to }, ...(practitionerId ? { practitionerId } : {}) };
    const [groups, onlineRequests] = await Promise.all([
        prisma.appointment.groupBy({ by: ["status"], where, _count: { _all: true } }),
        prisma.appointment.count({ where: { ...where, bookedOnline: true } }),
    ]);
    const byStatus = Object.fromEntries(STATUSES.map((s) => [s, 0])) as Record<StatusName, number>;
    for (const g of groups) byStatus[g.status] = g._count._all;
    const total = STATUSES.reduce((sum, s) => sum + byStatus[s], 0);
    return {
        total,
        byStatus,
        noShowRatePercent: percent(byStatus.NO_SHOW, byStatus.COMPLETED + byStatus.NO_SHOW),
        cancellationRatePercent: percent(byStatus.CANCELLED, total),
        onlineRequests,
    };
}

async function financeIndicators(p: {
    clinicId: string; timezone: string; fromMs: number; toMs: number; from: string; to: string; today: string; practitionerId: string | null;
}): Promise<FinanceIndicators> {
    const { clinicId, timezone, practitionerId } = p;
    const from = stamp(p.fromMs);
    const to = stamp(p.toMs);
    const granularity = granularityFor(p.from, p.to);
    const bucketFormat = granularity === "day" ? "YYYY-MM-DD" : "YYYY-MM";
    //filtre praticien : le document doit être rattaché à un rendez-vous de ce praticien
    const filter = practitionerId ? Prisma.sql`AND a."practitionerId" = ${practitionerId}` : Prisma.empty;

    const [invoiced, byMethod, outstanding, invoicedSeries, collectedSeries] = await Promise.all([
        prisma.$queryRaw<{ n: number; total: bigint; tax: bigint }[]>`
            SELECT count(*)::int AS n, COALESCE(SUM(i."totalMinor"), 0)::bigint AS total, COALESCE(SUM(i."taxMinor"), 0)::bigint AS tax
            FROM "Invoice" i LEFT JOIN "Appointment" a ON a."id" = i."appointmentId"
            WHERE i."clinicId" = ${clinicId} AND i."kind" = 'INVOICE' AND i."status" = 'ISSUED'
              AND i."issuedAt" >= ${from}::timestamp AND i."issuedAt" < ${to}::timestamp ${filter}`,
        prisma.$queryRaw<{ kind: string; method: string; total: bigint }[]>`
            SELECT p."kind"::text AS kind, p."method"::text AS method, COALESCE(SUM(p."amountMinor"), 0)::bigint AS total
            FROM "Payment" p
            JOIN "Invoice" i ON i."id" = p."invoiceId"
            LEFT JOIN "Appointment" a ON a."id" = i."appointmentId"
            WHERE p."clinicId" = ${clinicId} AND p."paidAt" >= ${from}::timestamp AND p."paidAt" < ${to}::timestamp ${filter}
            GROUP BY 1, 2`,
        prisma.$queryRaw<{ billed: bigint; paid: bigint; unpaid: number; overdue: bigint }[]>`
            SELECT COALESCE(SUM(i."totalMinor"), 0)::bigint AS billed,
                   COALESCE(SUM(COALESCE(pay.net, 0)), 0)::bigint AS paid,
                   (count(*) FILTER (WHERE i."totalMinor" > COALESCE(pay.net, 0)))::int AS unpaid,
                   COALESCE(SUM(CASE WHEN i."dueDate" < ${p.today}::date AND i."totalMinor" > COALESCE(pay.net, 0)
                                     THEN i."totalMinor" - COALESCE(pay.net, 0) ELSE 0 END), 0)::bigint AS overdue
            FROM "Invoice" i
            LEFT JOIN "Appointment" a ON a."id" = i."appointmentId"
            LEFT JOIN (
                SELECT "invoiceId", SUM(CASE WHEN "kind" = 'PAYMENT' THEN "amountMinor" ELSE -"amountMinor" END) AS net
                FROM "Payment" WHERE "clinicId" = ${clinicId} GROUP BY "invoiceId"
            ) pay ON pay."invoiceId" = i."id"
            WHERE i."clinicId" = ${clinicId} AND i."kind" = 'INVOICE' AND i."status" = 'ISSUED' ${filter}`,
        prisma.$queryRaw<{ bucket: string; total: bigint }[]>`
            SELECT to_char((i."issuedAt" AT TIME ZONE 'UTC') AT TIME ZONE ${timezone}, ${bucketFormat}) AS bucket,
                   COALESCE(SUM(i."totalMinor"), 0)::bigint AS total
            FROM "Invoice" i LEFT JOIN "Appointment" a ON a."id" = i."appointmentId"
            WHERE i."clinicId" = ${clinicId} AND i."kind" = 'INVOICE' AND i."status" = 'ISSUED'
              AND i."issuedAt" >= ${from}::timestamp AND i."issuedAt" < ${to}::timestamp ${filter}
            GROUP BY 1`,
        prisma.$queryRaw<{ bucket: string; total: bigint }[]>`
            SELECT to_char((p."paidAt" AT TIME ZONE 'UTC') AT TIME ZONE ${timezone}, ${bucketFormat}) AS bucket,
                   COALESCE(SUM(CASE WHEN p."kind" = 'PAYMENT' THEN p."amountMinor" ELSE -p."amountMinor" END), 0)::bigint AS total
            FROM "Payment" p
            JOIN "Invoice" i ON i."id" = p."invoiceId"
            LEFT JOIN "Appointment" a ON a."id" = i."appointmentId"
            WHERE p."clinicId" = ${clinicId} AND p."paidAt" >= ${from}::timestamp AND p."paidAt" < ${to}::timestamp ${filter}
            GROUP BY 1`,
    ]);

    //ventilation par moyen de paiement
    const methods = new Map<string, MethodBreakdown>();
    for (const row of byMethod) {
        const entry = methods.get(row.method) ?? { method: row.method, paymentsMinor: 0, refundsMinor: 0, netMinor: 0 };
        if (row.kind === "PAYMENT") entry.paymentsMinor += num(row.total);
        else entry.refundsMinor += num(row.total);
        entry.netMinor = entry.paymentsMinor - entry.refundsMinor;
        methods.set(row.method, entry);
    }
    const breakdown = [...methods.values()].sort((a, b) => b.netMinor - a.netMinor);
    const paymentsMinor = breakdown.reduce((s, m) => s + m.paymentsMinor, 0);
    const refundsMinor = breakdown.reduce((s, m) => s + m.refundsMinor, 0);

    //série temporelle : on complète les jours/mois sans activité par des zéros
    const invoicedBy = new Map(invoicedSeries.map((r) => [r.bucket, num(r.total)]));
    const collectedBy = new Map(collectedSeries.map((r) => [r.bucket, num(r.total)]));
    const series = bucketKeys(p.from, p.to, granularity).map((key) => ({
        key, invoicedMinor: invoicedBy.get(key) ?? 0, collectedMinor: collectedBy.get(key) ?? 0,
    }));

    const out = outstanding[0];
    return {
        invoicedMinor: num(invoiced[0]?.total),
        invoicedCount: num(invoiced[0]?.n),
        taxMinor: num(invoiced[0]?.tax),
        paymentsMinor,
        refundsMinor,
        collectedNetMinor: paymentsMinor - refundsMinor,
        byMethod: breakdown,
        outstandingMinor: num(out?.billed) - num(out?.paid),
        unpaidCount: num(out?.unpaid),
        overdueMinor: num(out?.overdue),
        granularity,
        series,
    };
}
