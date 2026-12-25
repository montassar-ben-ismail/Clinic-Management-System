import { z } from "zod";
import { isValidDateStr, parseTime } from "@/lib/tz";
import { parseMoney } from "@/lib/money";

const dateStr = z.string().refine(isValidDateStr, "Date invalide");
const timeStr = z.string().refine((v) => parseTime(v) !== null, "Heure invalide (HH:MM)");

//type de consultation : le prix est saisi en TND (3 décimales maximum) et stocké en MILLIMES,
//converti par un analyseur exact (jamais de multiplication flottante)
export const consultationTypeSchema = z.object({
    name: z.string().trim().min(2, "Le nom est obligatoire").max(100, "Nom trop long"),
    durationMinutes: z.number().int("Durée invalide").min(5, "Durée minimale : 5 minutes").max(480, "Durée maximale : 8 heures"),
    price: z.union([z.string(), z.number()])
        .refine((v) => { const minor = parseMoney(v); return minor !== null && minor <= 100_000_000; }, "Prix invalide (3 décimales maximum, 100 000 TND maximum)")
        .transform((v) => parseMoney(v)!),
    active: z.boolean().optional(),
});

//horaires hebdomadaires d'un praticien : on REMPLACE toutes ses plages
export const workingHoursSchema = z.object({
    practitionerId: z.string().min(1).max(100),
    ranges: z.array(z.object({
        weekday: z.number().int().min(1).max(7),
        start: timeStr,
        end: timeStr,
    })).max(70, "Trop de plages"),
}).superRefine((data, ctx) => {
    const byDay = new Map<number, { start: number; end: number }[]>();
    data.ranges.forEach((r, index) => {
        const start = parseTime(r.start)!;
        const end = parseTime(r.end)!;
        if (end <= start) {
            ctx.addIssue({ code: "custom", message: "L'heure de fin doit être après l'heure de début", path: ["ranges", index] });
            return;
        }
        const others = byDay.get(r.weekday) ?? [];
        if (others.some((o) => start < o.end && o.start < end)) {
            ctx.addIssue({ code: "custom", message: "Deux plages d'un même jour se chevauchent", path: ["ranges", index] });
        }
        byDay.set(r.weekday, [...others, { start, end }]);
    });
});

//congé (practitionerId) ou fermeture du cabinet (practitionerId = null)
export const timeOffSchema = z.object({
    practitionerId: z.string().min(1).max(100).nullable(),
    from: dateStr,
    to: dateStr,
    label: z.string().trim().max(100, "Libellé trop long").nullish().transform((v) => (v ? v : null)),
}).refine((d) => d.to >= d.from, { message: "La date de fin doit être après la date de début", path: ["to"] });

export const appointmentSchema = z.object({
    patientId: z.string().min(1).max(100),
    practitionerId: z.string().min(1).max(100),
    consultationTypeId: z.string().min(1).max(100),
    date: dateStr,
    time: timeStr,
    status: z.enum(["REQUESTED", "CONFIRMED"]).default("CONFIRMED"),
    notes: z.string().trim().max(500, "Note trop longue (500 caractères maximum)").nullish().transform((v) => (v ? v : null)),
});

export const moveSchema = z.object({
    date: dateStr,
    time: timeStr,
    practitionerId: z.string().min(1).max(100).optional(),
});

export const statusSchema = z.object({
    status: z.enum(["REQUESTED", "CONFIRMED", "COMPLETED", "CANCELLED", "NO_SHOW"]),
});

/* ───────────── Séries, réservation en ligne, liste d'attente ───────────── */

import { generateOccurrenceDates } from "@/lib/recurrence";
import { addDaysStr } from "@/lib/tz";
import { parseBirthDate } from "@/lib/validations";

//série : le premier rendez-vous + la règle de répétition
export const seriesSchema = appointmentSchema.extend({
    recurrence: z.object({
        unit: z.enum(["WEEK", "MONTH"]),
        interval: z.number().int().min(1, "Intervalle invalide").max(12, "Intervalle trop grand"),
        count: z.number().int().min(2, "Au moins 2 rendez-vous").max(52, "52 rendez-vous maximum"),
    }),
    //aperçu par défaut : on n'écrit rien tant que ce n'est pas demandé explicitement
    dryRun: z.boolean().default(true),
}).refine((data) => {
    const dates = generateOccurrenceDates(data.date, data.recurrence.unit, data.recurrence.interval, data.recurrence.count);
    //la série doit tenir dans environ 2 ans
    return dates.length > 0 && dates[dates.length - 1] <= addDaysStr(data.date, 800);
}, { message: "La série est trop longue (2 ans maximum)", path: ["recurrence"] });

//mots qui ne peuvent pas servir d'adresse publique (ils entreraient en collision avec des routes)
const RESERVED_SLUGS = ["confirmer", "api", "admin", "login", "agenda", "patients", "dashboard", "invite", "register"];

export const bookingSettingsSchema = z.object({
    enabled: z.boolean(),
    slug: z.string().trim().toLowerCase()
        .regex(/^[a-z0-9][a-z0-9-]{1,48}[a-z0-9]$/, "Adresse : 3 à 50 caractères (lettres minuscules, chiffres, tirets)")
        .refine((v) => !RESERVED_SLUGS.includes(v), "Cette adresse est réservée")
        .nullable(),
    minNoticeHours: z.number().int().min(0, "Délai invalide").max(720, "Délai maximum : 30 jours"),
    horizonDays: z.number().int().min(1, "Horizon invalide").max(365, "Horizon maximum : 1 an"),
    practitionerIds: z.array(z.string().min(1).max(100)).max(200),
    typeIds: z.array(z.string().min(1).max(100)).max(200),
}).refine((d) => !d.enabled || d.slug !== null, { message: "Choisissez une adresse pour activer la réservation", path: ["slug"] });

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

//demande venue de la page PUBLIQUE : on ne fait confiance à rien
export const publicBookingSchema = z.object({
    practitionerId: z.string().min(1).max(100),
    consultationTypeId: z.string().min(1).max(100),
    date: dateStr,
    time: timeStr,
    firstName: z.string().trim().min(1, "Le prénom est obligatoire").max(80, "Prénom trop long"),
    lastName: z.string().trim().min(1, "Le nom est obligatoire").max(80, "Nom trop long"),
    email: z.string().trim().toLowerCase().max(200, "Email trop long").refine((v) => EMAIL.test(v), "Adresse email invalide"),
    phone: z.string().trim().max(20).nullish()
        .refine((v) => !v || /^[+()\d\s.-]{6,20}$/.test(v), "Numéro de téléphone invalide")
        .transform((v) => (v ? v : null)),
    birthDate: z.string().trim().nullish()
        .refine((v) => !v || parseBirthDate(v) !== undefined, "Date de naissance invalide")
        .transform((v) => (v ? parseBirthDate(v)! : null)),
    emailReminderConsent: z.boolean().default(false),
    //l'utilisateur doit avoir pris connaissance de l'information sur ses données
    acceptTerms: z.literal(true, { message: "Vous devez accepter le traitement de vos données pour réserver" }),
    //pot de miel : champ invisible, seuls les robots le remplissent
    website: z.string().max(500).optional(),
});

export const confirmBookingSchema = z.object({
    token: z.string().min(20, "Lien invalide").max(200, "Lien invalide"),
});

export const waitlistSchema = z.object({
    patientId: z.string().min(1).max(100),
    consultationTypeId: z.string().min(1).max(100),
    practitionerId: z.string().min(1).max(100).nullable(),
    dateFrom: dateStr,
    dateTo: dateStr,
    notes: z.string().trim().max(300, "Note trop longue").nullish().transform((v) => (v ? v : null)),
}).refine((d) => d.dateTo >= d.dateFrom, { message: "La date de fin doit être après la date de début", path: ["dateTo"] })
  .refine((d) => d.dateTo <= addDaysStr(d.dateFrom, 90), { message: "Fenêtre maximale : 90 jours", path: ["dateTo"] });

//créneau choisi pour une entrée de liste d'attente (réserver ou proposer)
export const waitlistSlotSchema = z.object({
    practitionerId: z.string().min(1).max(100),
    date: dateStr,
    time: timeStr,
});
