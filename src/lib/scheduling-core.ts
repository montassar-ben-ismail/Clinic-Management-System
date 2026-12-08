/*
 * RÈGLES DE PLANNING : fonctions PURES (aucun accès base de données).
 * Tout est en millisecondes UTC. C'est l'unique source de vérité utilisée par
 * la création, le déplacement ET la liste des créneaux libres : les trois ne
 * peuvent donc jamais se contredire.
 */

export type Interval = { start: number; end: number };

//pas entre deux créneaux proposés
export const SLOT_STEP_MINUTES = 15;

export type Conflict =
    | "PAST"
    | "OUTSIDE_HOURS"
    | "TIME_OFF"
    | "PRACTITIONER_BUSY"
    | "PATIENT_BUSY";

export const CONFLICT_MESSAGES: Record<Conflict, string> = {
    PAST: "Ce créneau est déjà passé",
    OUTSIDE_HOURS: "Ce créneau est en dehors des horaires de travail du praticien",
    TIME_OFF: "Le praticien est en congé ou le cabinet est fermé à cette date",
    PRACTITIONER_BUSY: "Le praticien a déjà un rendez-vous sur ce créneau",
    PATIENT_BUSY: "Ce patient a déjà un rendez-vous sur ce créneau",
};

export type ScheduleContext = {
    now: number;
    //plages de travail du jour (déjà converties en UTC)
    workingRanges: Interval[];
    //congés du praticien + fermetures du cabinet
    timeOff: Interval[];
    //rendez-vous ACTIFS du praticien et du patient (hors rendez-vous en cours de déplacement)
    practitionerBusy: Interval[];
    patientBusy: Interval[];
};

//vrai si les deux plages [début, fin[ se recouvrent (9h-10h et 10h-11h ne se recouvrent PAS)
export function overlaps(a: Interval, b: Interval): boolean {
    return a.start < b.end && b.start < a.end;
}

/** Null si le créneau est réservable, sinon la première raison qui l'empêche. */
export function checkInterval(ctx: ScheduleContext, slot: Interval): Conflict | null {
    if (slot.end <= slot.start) return "OUTSIDE_HOURS";
    if (slot.start < ctx.now) return "PAST";
    //le rendez-vous doit tenir ENTIÈREMENT dans une plage (sinon il chevauche une pause ou la nuit)
    if (!ctx.workingRanges.some((r) => r.start <= slot.start && slot.end <= r.end)) return "OUTSIDE_HOURS";
    if (ctx.timeOff.some((t) => overlaps(t, slot))) return "TIME_OFF";
    if (ctx.practitionerBusy.some((b) => overlaps(b, slot))) return "PRACTITIONER_BUSY";
    if (ctx.patientBusy.some((b) => overlaps(b, slot))) return "PATIENT_BUSY";
    return null;
}

/** Débuts (ms UTC) des créneaux libres d'une durée donnée. */
export function generateSlots(ctx: ScheduleContext, durationMinutes: number): number[] {
    const durationMs = durationMinutes * 60_000;
    const stepMs = SLOT_STEP_MINUTES * 60_000;
    const slots: number[] = [];
    for (const range of ctx.workingRanges) {
        for (let start = range.start; start + durationMs <= range.end; start += stepMs) {
            if (checkInterval(ctx, { start, end: start + durationMs }) === null) {
                slots.push(start);
            }
        }
    }
    return slots.sort((a, b) => a - b);
}

/* ───────────── États d'un rendez-vous ───────────── */

export type StatusName = "REQUESTED" | "CONFIRMED" | "COMPLETED" | "CANCELLED" | "NO_SHOW";

//ces statuts occupent le créneau ; CANCELLED et NO_SHOW le libèrent
export const ACTIVE_STATUSES: StatusName[] = ["REQUESTED", "CONFIRMED", "COMPLETED"];

export const STATUS_LABELS: Record<StatusName, string> = {
    REQUESTED: "À confirmer",
    CONFIRMED: "Confirmé",
    COMPLETED: "Terminé",
    CANCELLED: "Annulé",
    NO_SHOW: "Absent",
};

//transitions autorisées (COMPLETED, CANCELLED et NO_SHOW sont définitifs)
export const STATUS_TRANSITIONS: Record<StatusName, StatusName[]> = {
    REQUESTED: ["CONFIRMED", "CANCELLED"],
    CONFIRMED: ["COMPLETED", "CANCELLED", "NO_SHOW"],
    COMPLETED: [],
    CANCELLED: [],
    NO_SHOW: [],
};

//on ne peut "terminer" ou déclarer "absent" qu'un rendez-vous déjà commencé
export function requiresStarted(status: StatusName): boolean {
    return status === "COMPLETED" || status === "NO_SHOW";
}

//seuls ces statuts peuvent être déplacés
export function canMove(status: StatusName): boolean {
    return status === "REQUESTED" || status === "CONFIRMED";
}
