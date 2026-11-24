import { prisma } from "@/lib/prisma";
import { addDaysStr, localToUtc, parseTime, todayIn, utcToLocal } from "@/lib/tz";
import { CONFLICT_MESSAGES, checkInterval } from "@/lib/scheduling-core";
import { isOverlapViolation, loadScheduleContext, PRACTITIONER_ROLES } from "@/lib/appointments";

/*
 * UNIQUE point d'entrée pour réserver un créneau. Utilisé par :
 *   - la prise de rendez-vous du personnel,
 *   - la confirmation d'une demande venue de la page publique,
 *   - la réservation depuis la liste d'attente,
 *   - chaque occurrence d'une série récurrente.
 * Les quatre obéissent donc exactement aux mêmes règles.
 */

export type BookingInput = {
    clinicId: string;
    timezone: string;
    practitionerId: string;
    //absent = simple vérification de disponibilité (demande publique : pas encore de dossier patient)
    patientId?: string;
    consultationTypeId: string;
    date: string; //AAAA-MM-JJ (heure locale du cabinet)
    time: string; //HH:MM
    status: "REQUESTED" | "CONFIRMED";
    notes?: string | null;
    createdById?: string | null;
    seriesId?: string | null;
    //réservation publique : restrictions supplémentaires
    online?: { minNoticeHours: number; horizonDays: number };
};

type Failure = { ok: false; status: number; error: string; code?: string };
type Prepared = {
    ok: true;
    start: number;
    end: number;
    type: { id: string; name: string; priceMinor: number; durationMinutes: number };
};

export type BookingResult =
    | { ok: true; appointment: { id: string; startsAt: Date; endsAt: Date; status: string; patientId: string } }
    | Failure;

const fail = (status: number, error: string, code?: string): Failure => ({ ok: false, status, error, code });

/** Vérifie TOUTES les règles sans rien écrire (sert aussi à l'aperçu d'une série). */
export async function prepareBooking(input: BookingInput): Promise<Prepared | Failure> {
    const { clinicId, timezone, online } = input;

    const [practitioner, patient, type] = await Promise.all([
        prisma.membership.findFirst({
            where: {
                clinicId,
                userId: input.practitionerId,
                role: { in: PRACTITIONER_ROLES },
                ...(online ? { acceptsOnlineBooking: true } : {}),
            },
            select: { id: true },
        }),
        input.patientId
            ? prisma.patient.findFirst({
                where: { id: input.patientId, clinicId, archivedAt: null, anonymizedAt: null },
                select: { id: true },
            })
            : Promise.resolve({ id: "" }),
        prisma.consultationType.findFirst({
            where: { id: input.consultationTypeId, clinicId, active: true, ...(online ? { publicBookable: true } : {}) },
            select: { id: true, name: true, priceMinor: true, durationMinutes: true },
        }),
    ]);
    if (!practitioner) return fail(400, "Praticien invalide");
    if (!patient) return fail(400, "Patient introuvable ou archivé");
    if (!type) return fail(400, "Type de consultation invalide");

    //date + heure LOCALES du cabinet -> instant UTC
    const minutes = parseTime(input.time);
    if (minutes === null) return fail(400, "Heure invalide");
    const start = localToUtc(input.date, minutes, timezone);
    const local = utcToLocal(start, timezone);
    if (local.dateStr !== input.date || local.minutes !== minutes) {
        //ex. 02h30 le jour du passage à l'heure d'été : cette heure n'existe pas
        return fail(400, "Cette heure n'existe pas (changement d'heure)");
    }
    const end = start + type.durationMinutes * 60_000;

    if (online) {
        const lastDay = addDaysStr(todayIn(timezone), online.horizonDays);
        if (input.date > lastDay) return fail(409, "Ce jour est trop éloigné pour une réservation en ligne", "TOO_FAR");
    }

    const context = await loadScheduleContext({
        clinicId, timezone, practitionerId: input.practitionerId, patientId: input.patientId, dateStr: input.date,
    });
    //délai minimum de réservation en ligne : on avance "maintenant"
    if (online) context.now += online.minNoticeHours * 3_600_000;

    const conflict = checkInterval(context, { start, end });
    if (conflict) {
        const message = conflict === "PAST" && online
            ? "Ce créneau n'est plus réservable en ligne (délai minimum)"
            : CONFLICT_MESSAGES[conflict];
        return fail(409, message, conflict);
    }
    return { ok: true, start, end, type };
}

/** Vérifie puis crée le rendez-vous. */
export async function bookAppointment(input: BookingInput): Promise<BookingResult> {
    if (!input.patientId) return fail(400, "Patient manquant");
    const patientId = input.patientId;
    const prepared = await prepareBooking(input);
    if (!prepared.ok) return prepared;

    try {
        const appointment = await prisma.appointment.create({
            data: {
                clinicId: input.clinicId,
                patientId,
                practitionerId: input.practitionerId,
                consultationTypeId: prepared.type.id,
                typeName: prepared.type.name,
                priceMinor: prepared.type.priceMinor,
                startsAt: new Date(prepared.start),
                endsAt: new Date(prepared.end),
                status: input.status,
                notes: input.notes ?? null,
                createdById: input.createdById ?? null,
                seriesId: input.seriesId ?? null,
                bookedOnline: input.online !== undefined,
            },
            select: { id: true, startsAt: true, endsAt: true, status: true, patientId: true },
        });
        return { ok: true, appointment };
    } catch (error) {
        //filet de sécurité : deux réservations simultanées -> la base en refuse une
        if (isOverlapViolation(error)) {
            return fail(409, CONFLICT_MESSAGES.PRACTITIONER_BUSY, "PRACTITIONER_BUSY");
        }
        throw error;
    }
}
