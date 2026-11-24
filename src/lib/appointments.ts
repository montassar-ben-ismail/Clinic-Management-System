import { prisma } from "@/lib/prisma";
import type { RoleName } from "@/lib/permissions";
import { addDaysStr, isoWeekday, localToUtc, utcToLocal } from "@/lib/tz";
import { ACTIVE_STATUSES, generateSlots, type ScheduleContext } from "@/lib/scheduling-core";
import { formatTime, todayIn } from "@/lib/tz";

//un "praticien" qui peut recevoir des rendez-vous : rôle PRACTITIONER, ou ADMIN
//(un médecin qui crée son cabinet seul est ADMIN et doit pouvoir recevoir des patients)
export const PRACTITIONER_ROLES: RoleName[] = ["PRACTITIONER", "ADMIN"];

export async function listPractitioners(clinicId: string) {
    const memberships = await prisma.membership.findMany({
        where: { clinicId, role: { in: PRACTITIONER_ROLES } },
        select: { role: true, user: { select: { id: true, name: true, email: true } } },
        orderBy: { createdAt: "asc" },
    });
    return memberships.map((m) => ({
        id: m.user.id,
        name: m.user.name ?? m.user.email,
        role: m.role,
    }));
}

export async function isPractitionerOf(clinicId: string, userId: string) {
    const membership = await prisma.membership.findFirst({
        where: { clinicId, userId, role: { in: PRACTITIONER_ROLES } },
        select: { id: true },
    });
    return membership !== null;
}

export async function getClinicTimezone(clinicId: string): Promise<string> {
    const clinic = await prisma.clinic.findUnique({ where: { id: clinicId }, select: { timezone: true } });
    return clinic?.timezone ?? "Europe/Paris";
}

//qui peut modifier les horaires / congés d'un praticien : un administrateur, ou le praticien lui-même
export function canManageSchedule(user: { id: string; role: RoleName | null }, practitionerId: string) {
    return user.role === "ADMIN" || (user.role === "PRACTITIONER" && user.id === practitionerId);
}

/**
 * Charge tout ce qu'il faut pour juger un créneau du jour `dateStr` (heure locale
 * du cabinet) : plages de travail, congés, rendez-vous du praticien et du patient.
 * `excludeAppointmentId` : le rendez-vous qu'on est en train de déplacer.
 */
export async function loadScheduleContext(params: {
    clinicId: string;
    timezone: string;
    practitionerId: string;
    patientId?: string;
    dateStr: string;
    excludeAppointmentId?: string;
}): Promise<ScheduleContext> {
    const { clinicId, timezone: tz, practitionerId, patientId, dateStr, excludeAppointmentId } = params;
    const dayStart = new Date(localToUtc(dateStr, 0, tz));
    const dayEnd = new Date(localToUtc(addDaysStr(dateStr, 1), 0, tz));
    const notThis = excludeAppointmentId ? { id: { not: excludeAppointmentId } } : {};
    const active = { status: { in: ACTIVE_STATUSES }, startsAt: { lt: dayEnd }, endsAt: { gt: dayStart } };

    const [hours, timeOffs, practitionerAppts, patientAppts] = await Promise.all([
        prisma.workingHours.findMany({
            where: { clinicId, practitionerId, weekday: isoWeekday(dateStr) },
            select: { startMinute: true, endMinute: true },
        }),
        prisma.timeOff.findMany({
            where: {
                clinicId,
                OR: [{ practitionerId }, { practitionerId: null }],
                startsAt: { lt: dayEnd },
                endsAt: { gt: dayStart },
            },
            select: { startsAt: true, endsAt: true },
        }),
        prisma.appointment.findMany({
            where: { clinicId, practitionerId, ...active, ...notThis },
            select: { startsAt: true, endsAt: true },
        }),
        patientId
            ? prisma.appointment.findMany({
                where: { clinicId, patientId, ...active, ...notThis },
                select: { startsAt: true, endsAt: true },
            })
            : Promise.resolve([]),
    ]);

    const toInterval = (r: { startsAt: Date; endsAt: Date }) => ({ start: r.startsAt.getTime(), end: r.endsAt.getTime() });
    return {
        now: Date.now(),
        workingRanges: hours.map((h) => ({
            start: localToUtc(dateStr, h.startMinute, tz),
            end: localToUtc(dateStr, h.endMinute, tz),
        })),
        timeOff: timeOffs.map(toInterval),
        practitionerBusy: practitionerAppts.map(toInterval),
        patientBusy: patientAppts.map(toInterval),
    };
}

//texte de toutes les couches d'une erreur (message, code, meta, cause)
export function errorText(error: unknown, depth = 0): string {
    if (depth > 3 || error === null || error === undefined) return "";
    if (typeof error !== "object") return String(error);
    const e = error as { message?: unknown; code?: unknown; meta?: unknown; cause?: unknown };
    let meta = "";
    try {
        meta = e.meta ? JSON.stringify(e.meta) : "";
    } catch {
        meta = "";
    }
    return [String(e.message ?? ""), String(e.code ?? ""), meta, errorText(e.cause, depth + 1)].join(" ");
}

//vrai si la base a refusé l'écriture à cause de la contrainte anti-chevauchement
//(SQLSTATE 23P01 = exclusion_violation) : deux réservations simultanées sur le même créneau
export function isOverlapViolation(error: unknown): boolean {
    return /23P01|exclusion constraint|no_practitioner_overlap/i.test(errorText(error));
}

/**
 * Charge en 4 requêtes TOUT ce qu'il faut pour plusieurs praticiens sur plusieurs
 * jours, puis renvoie une fonction qui fabrique le contexte d'un (praticien, jour).
 * Évite des centaines de requêtes quand on cherche des créneaux sur des semaines.
 */
export async function loadBulkContext(params: {
    clinicId: string;
    timezone: string;
    practitionerIds: string[];
    patientId?: string;
    fromDate: string;
    toDate: string;
}) {
    const { clinicId, timezone: tz, practitionerIds, patientId, fromDate, toDate } = params;
    const rangeStart = new Date(localToUtc(fromDate, 0, tz));
    const rangeEnd = new Date(localToUtc(addDaysStr(toDate, 1), 0, tz));
    const active = { status: { in: ACTIVE_STATUSES }, startsAt: { lt: rangeEnd }, endsAt: { gt: rangeStart } };

    const [hours, timeOffs, practitionerAppts, patientAppts] = await Promise.all([
        prisma.workingHours.findMany({
            where: { clinicId, practitionerId: { in: practitionerIds } },
            select: { practitionerId: true, weekday: true, startMinute: true, endMinute: true },
        }),
        prisma.timeOff.findMany({
            where: {
                clinicId,
                OR: [{ practitionerId: { in: practitionerIds } }, { practitionerId: null }],
                startsAt: { lt: rangeEnd },
                endsAt: { gt: rangeStart },
            },
            select: { practitionerId: true, startsAt: true, endsAt: true },
        }),
        prisma.appointment.findMany({
            where: { clinicId, practitionerId: { in: practitionerIds }, ...active },
            select: { practitionerId: true, startsAt: true, endsAt: true },
        }),
        patientId
            ? prisma.appointment.findMany({ where: { clinicId, patientId, ...active }, select: { startsAt: true, endsAt: true } })
            : Promise.resolve([]),
    ]);

    const now = Date.now();
    const iv = (r: { startsAt: Date; endsAt: Date }) => ({ start: r.startsAt.getTime(), end: r.endsAt.getTime() });
    return (practitionerId: string, dateStr: string): ScheduleContext => {
        const day = { start: localToUtc(dateStr, 0, tz), end: localToUtc(addDaysStr(dateStr, 1), 0, tz) };
        const touchesDay = (r: { startsAt: Date; endsAt: Date }) => r.startsAt.getTime() < day.end && r.endsAt.getTime() > day.start;
        const weekday = isoWeekday(dateStr);
        return {
            now,
            workingRanges: hours
                .filter((h) => h.practitionerId === practitionerId && h.weekday === weekday)
                .map((h) => ({ start: localToUtc(dateStr, h.startMinute, tz), end: localToUtc(dateStr, h.endMinute, tz) })),
            timeOff: timeOffs.filter((t) => (t.practitionerId === null || t.practitionerId === practitionerId) && touchesDay(t)).map(iv),
            practitionerBusy: practitionerAppts.filter((p) => p.practitionerId === practitionerId && touchesDay(p)).map(iv),
            patientBusy: patientAppts.filter(touchesDay).map(iv),
        };
    };
}

export type SuggestedSlot = { practitionerId: string; date: string; time: string };

/** Premiers créneaux libres d'une fenêtre de dates, tous praticiens confondus (triés par date puis heure). */
export async function suggestSlots(params: {
    clinicId: string;
    timezone: string;
    practitionerIds: string[];
    patientId?: string;
    durationMinutes: number;
    fromDate: string;
    toDate: string;
    limit: number;
}): Promise<SuggestedSlot[]> {
    const { timezone: tz, practitionerIds, durationMinutes, limit } = params;
    if (practitionerIds.length === 0) return [];
    //jamais dans le passé, et fenêtre plafonnée (coût borné)
    const today = todayIn(tz);
    const fromDate = params.fromDate < today ? today : params.fromDate;
    const toDate = params.toDate > addDaysStr(fromDate, 60) ? addDaysStr(fromDate, 60) : params.toDate;
    if (toDate < fromDate) return [];

    const contextFor = await loadBulkContext({ ...params, fromDate, toDate });
    const found: { date: string; minutes: number; practitionerId: string }[] = [];
    for (let day = fromDate; day <= toDate; day = addDaysStr(day, 1)) {
        for (const practitionerId of practitionerIds) {
            for (const start of generateSlots(contextFor(practitionerId, day), durationMinutes)) {
                found.push({ date: day, minutes: utcToLocal(start, tz).minutes, practitionerId });
            }
        }
        //assez de créneaux pour les jours déjà parcourus : inutile d'aller plus loin
        if (found.length >= limit * 3) break;
    }
    found.sort((x, y) => x.date.localeCompare(y.date) || x.minutes - y.minutes);
    return found.slice(0, limit).map((f) => ({ practitionerId: f.practitionerId, date: f.date, time: formatTime(f.minutes) }));
}
