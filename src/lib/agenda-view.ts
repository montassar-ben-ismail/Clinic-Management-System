import { prisma } from "@/lib/prisma";
import { addDaysStr, isoWeekday, localToUtc, utcToLocal } from "@/lib/tz";
import { ACTIVE_STATUSES, type StatusName } from "@/lib/scheduling-core";

//plage en minutes locales depuis minuit
export type MinuteRange = { startMin: number; endMin: number };
export type AgendaBlock = MinuteRange & {
    id: string;
    patientName: string;
    typeName: string;
    status: StatusName;
};
export type AgendaColumn = {
    key: string;
    dateStr: string;
    practitionerId: string;
    title: string;
    subtitle?: string;
    working: MinuteRange[];
    timeOff: (MinuteRange & { label: string })[];
    appointments: AgendaBlock[];
};

const DEFAULT_START = 8 * 60;
const DEFAULT_END = 19 * 60;

/**
 * Prépare les colonnes de l'agenda.
 *  - vue "jour"    : une colonne par praticien, pour la date donnée ;
 *  - vue "semaine" : une colonne par jour (lundi → dimanche), pour UN praticien.
 * 3 requêtes au total (horaires, congés, rendez-vous), quel que soit le nombre de colonnes.
 */
export async function buildAgenda(params: {
    clinicId: string;
    timezone: string;
    view: "jour" | "semaine";
    dateStr: string;
    practitioners: { id: string; name: string }[];
    weekStart: string;
}) {
    const { clinicId, timezone: tz, view, dateStr, practitioners, weekStart } = params;

    const slots: { dateStr: string; practitioner: { id: string; name: string } }[] =
        view === "jour"
            ? practitioners.map((practitioner) => ({ dateStr, practitioner }))
            : Array.from({ length: 7 }, (_, i) => ({ dateStr: addDaysStr(weekStart, i), practitioner: practitioners[0] }));

    const firstDay = slots.reduce((min, s) => (s.dateStr < min ? s.dateStr : min), slots[0]?.dateStr ?? dateStr);
    const lastDay = slots.reduce((max, s) => (s.dateStr > max ? s.dateStr : max), slots[0]?.dateStr ?? dateStr);
    const rangeStart = new Date(localToUtc(firstDay, 0, tz));
    const rangeEnd = new Date(localToUtc(addDaysStr(lastDay, 1), 0, tz));
    const ids = practitioners.map((p) => p.id);

    const [hours, timeOffs, appointments] = await Promise.all([
        prisma.workingHours.findMany({
            where: { clinicId, practitionerId: { in: ids } },
            select: { practitionerId: true, weekday: true, startMinute: true, endMinute: true },
        }),
        prisma.timeOff.findMany({
            where: {
                clinicId,
                OR: [{ practitionerId: { in: ids } }, { practitionerId: null }],
                startsAt: { lt: rangeEnd },
                endsAt: { gt: rangeStart },
            },
            select: { practitionerId: true, startsAt: true, endsAt: true, label: true, kind: true },
        }),
        prisma.appointment.findMany({
            where: {
                clinicId,
                practitionerId: { in: ids },
                status: { in: ACTIVE_STATUSES },
                startsAt: { lt: rangeEnd },
                endsAt: { gt: rangeStart },
            },
            select: {
                id: true, practitionerId: true, startsAt: true, endsAt: true, status: true, typeName: true,
                patient: { select: { firstName: true, lastName: true, anonymizedAt: true } },
            },
        }),
    ]);

    const columns: AgendaColumn[] = slots.map(({ dateStr: day, practitioner }) => {
        const dayStart = localToUtc(day, 0, tz);
        const dayEnd = localToUtc(addDaysStr(day, 1), 0, tz);
        const weekday = isoWeekday(day);

        const toLocalMinutes = (ms: number, edge: "start" | "end") =>
            edge === "start" && ms <= dayStart ? 0 : edge === "end" && ms >= dayEnd ? 1440 : utcToLocal(ms, tz).minutes;

        return {
            key: `${practitioner.id}:${day}`,
            dateStr: day,
            practitionerId: practitioner.id,
            title: practitioner.name,
            working: hours
                .filter((h) => h.practitionerId === practitioner.id && h.weekday === weekday)
                .map((h) => ({ startMin: h.startMinute, endMin: h.endMinute })),
            timeOff: timeOffs
                .filter((t) => (t.practitionerId === null || t.practitionerId === practitioner.id)
                    && t.startsAt.getTime() < dayEnd && t.endsAt.getTime() > dayStart)
                .map((t) => ({
                    startMin: toLocalMinutes(t.startsAt.getTime(), "start"),
                    endMin: toLocalMinutes(t.endsAt.getTime(), "end"),
                    label: t.label ?? (t.kind === "HOLIDAY" ? "Fermé" : "Congé"),
                })),
            appointments: appointments
                .filter((a) => a.practitionerId === practitioner.id
                    && a.startsAt.getTime() < dayEnd && a.endsAt.getTime() > dayStart)
                .map((a) => {
                    const startMin = toLocalMinutes(a.startsAt.getTime(), "start");
                    return {
                        id: a.id,
                        startMin,
                        endMin: startMin + Math.round((a.endsAt.getTime() - a.startsAt.getTime()) / 60_000),
                        patientName: a.patient.anonymizedAt
                            ? "Patient anonymisé"
                            : `${a.patient.lastName.toUpperCase()} ${a.patient.firstName}`,
                        typeName: a.typeName,
                        status: a.status,
                    };
                }),
        };
    });

    //hauteur de la grille : englobe horaires de travail ET rendez-vous, arrondie à l'heure
    let min = Infinity;
    let max = -Infinity;
    for (const column of columns) {
        for (const r of [...column.working, ...column.appointments]) {
            min = Math.min(min, r.startMin);
            max = Math.max(max, r.endMin);
        }
    }
    if (!Number.isFinite(min)) {
        min = DEFAULT_START;
        max = DEFAULT_END;
    }
    const gridStart = Math.max(0, Math.floor(Math.min(min, DEFAULT_START) / 60) * 60);
    const gridEnd = Math.min(1440, Math.ceil(Math.max(max, DEFAULT_END) / 60) * 60);

    return { columns, gridStart, gridEnd };
}
