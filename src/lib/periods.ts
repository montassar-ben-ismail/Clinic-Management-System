import { addDaysStr, isValidDateStr } from "@/lib/tz";

/*
 * Périodes des indicateurs. Fichier PUR (sans dépendance serveur).
 * Toutes les dates sont des jours calendaires "AAAA-MM-JJ" dans le fuseau du CABINET ;
 * "du" et "au" sont tous deux INCLUS. La conversion en instants UTC se fait ailleurs.
 */

export const PERIOD_KEYS = ["today", "7d", "30d", "month", "lastmonth", "year", "custom"] as const;
export type PeriodKey = (typeof PERIOD_KEYS)[number];

export const PERIOD_LABELS: Record<PeriodKey, string> = {
    today: "Aujourd'hui",
    "7d": "7 derniers jours",
    "30d": "30 derniers jours",
    month: "Mois en cours",
    lastmonth: "Mois dernier",
    year: "Année en cours",
    custom: "Période personnalisée",
};

export const MAX_PERIOD_DAYS = 366;

export type Period = {
    key: PeriodKey;
    from: string; //premier jour (inclus)
    to: string; //dernier jour (inclus)
    //message si la saisie a été corrigée (ex. période trop longue)
    notice: string | null;
};

const pad = (n: number) => String(n).padStart(2, "0");

export function lastDayOfMonth(year: number, month: number): number {
    return new Date(Date.UTC(year, month, 0)).getUTCDate(); //month 1-12
}

/** Nombre de jours dans [from, to] (bornes incluses). */
export function dayCount(from: string, to: string): number {
    const f = Date.UTC(...(from.split("-").map(Number) as [number, number, number]).map((v, i) => (i === 1 ? v - 1 : v)) as [number, number, number]);
    const t = Date.UTC(...(to.split("-").map(Number) as [number, number, number]).map((v, i) => (i === 1 ? v - 1 : v)) as [number, number, number]);
    return Math.round((t - f) / 86_400_000) + 1;
}

/**
 * Résout une période depuis les paramètres d'URL. Toute saisie invalide retombe sur
 * « mois en cours » avec un message : on ne plante jamais et on n'invente pas de dates.
 */
export function resolvePeriod(input: { periode?: string; du?: string; au?: string }, today: string): Period {
    const [y, m] = today.split("-").map(Number);
    const monthStart = `${y}-${pad(m)}-01`;
    const monthPeriod = (notice: string | null): Period => ({
        key: "month", from: monthStart, to: `${y}-${pad(m)}-${pad(lastDayOfMonth(y, m))}`, notice,
    });

    const key = (PERIOD_KEYS as readonly string[]).includes(input.periode ?? "") ? (input.periode as PeriodKey) : "month";
    switch (key) {
        case "today":
            return { key, from: today, to: today, notice: null };
        case "7d":
            return { key, from: addDaysStr(today, -6), to: today, notice: null };
        case "30d":
            return { key, from: addDaysStr(today, -29), to: today, notice: null };
        case "month":
            return monthPeriod(null);
        case "lastmonth": {
            const prevYear = m === 1 ? y - 1 : y;
            const prevMonth = m === 1 ? 12 : m - 1;
            return { key, from: `${prevYear}-${pad(prevMonth)}-01`, to: `${prevYear}-${pad(prevMonth)}-${pad(lastDayOfMonth(prevYear, prevMonth))}`, notice: null };
        }
        case "year":
            return { key, from: `${y}-01-01`, to: `${y}-12-31`, notice: null };
        case "custom": {
            const { du, au } = input;
            if (!du || !au || !isValidDateStr(du) || !isValidDateStr(au)) {
                return monthPeriod("Dates invalides : affichage du mois en cours.");
            }
            if (au < du) return monthPeriod("La date de fin précède la date de début : affichage du mois en cours.");
            if (dayCount(du, au) > MAX_PERIOD_DAYS) {
                return monthPeriod(`Période trop longue (${MAX_PERIOD_DAYS} jours maximum) : affichage du mois en cours.`);
            }
            return { key, from: du, to: au, notice: null };
        }
    }
}

export type Granularity = "day" | "month";

//au-delà de 62 jours, un point par jour devient illisible : on regroupe par mois
export function granularityFor(from: string, to: string): Granularity {
    return dayCount(from, to) > 62 ? "month" : "day";
}

/** Clés de tous les « seaux » de la période, dans l'ordre (jours « AAAA-MM-JJ » ou mois « AAAA-MM »). */
export function bucketKeys(from: string, to: string, granularity: Granularity): string[] {
    if (granularity === "day") {
        const keys: string[] = [];
        for (let day = from; day <= to; day = addDaysStr(day, 1)) keys.push(day);
        return keys;
    }
    const keys: string[] = [];
    let [y, m] = from.slice(0, 7).split("-").map(Number);
    const [endY, endM] = to.slice(0, 7).split("-").map(Number);
    while (y < endY || (y === endY && m <= endM)) {
        keys.push(`${y}-${pad(m)}`);
        if (++m > 12) { m = 1; y++; }
    }
    return keys;
}

/** Libellé court d'un seau : « 12/11 » ou « nov. 2026 ». */
export function bucketLabel(key: string, granularity: Granularity): string {
    if (granularity === "day") {
        const [, m, d] = key.split("-");
        return `${d}/${m}`;
    }
    const [y, m] = key.split("-").map(Number);
    return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString("fr-FR", { timeZone: "UTC", month: "short", year: "numeric" });
}

/** Libellé long (infobulle) : « jeudi 12 novembre 2026 » ou « novembre 2026 ». */
export function bucketLongLabel(key: string, granularity: Granularity): string {
    if (granularity === "day") {
        const [y, m, d] = key.split("-").map(Number);
        return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("fr-FR", { timeZone: "UTC", weekday: "long", day: "numeric", month: "long", year: "numeric" });
    }
    const [y, m] = key.split("-").map(Number);
    return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString("fr-FR", { timeZone: "UTC", month: "long", year: "numeric" });
}

/** « du 1 novembre au 30 novembre 2026 » (ou un seul jour). */
export function periodSummary(from: string, to: string): string {
    const fmt = (s: string, withYear: boolean) => {
        const [y, m, d] = s.split("-").map(Number);
        return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("fr-FR", { timeZone: "UTC", day: "numeric", month: "long", ...(withYear ? { year: "numeric" } : {}) });
    };
    return from === to ? fmt(from, true) : `du ${fmt(from, from.slice(0, 4) !== to.slice(0, 4))} au ${fmt(to, true)}`;
}
