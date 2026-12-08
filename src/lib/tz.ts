/*
 * Fuseaux horaires sans dépendance (API Intl).
 *
 * Règle d'or : en base, un rendez-vous est un INSTANT UTC. Les horaires de
 * travail sont des HEURES LOCALES du cabinet ("9h00 à Paris"). Ce fichier fait
 * la conversion dans les deux sens en tenant compte de l'heure d'été/d'hiver.
 *
 * Les dates "calendaires" sont des chaînes "AAAA-MM-JJ".
 */

export function isValidTimeZone(tz: string): boolean {
    try {
        new Intl.DateTimeFormat("en-US", { timeZone: tz });
        return true;
    } catch {
        return false;
    }
}

const formatters = new Map<string, Intl.DateTimeFormat>();
function formatterFor(tz: string) {
    let f = formatters.get(tz);
    if (!f) {
        f = new Intl.DateTimeFormat("en-US", {
            timeZone: tz,
            hourCycle: "h23",
            year: "numeric", month: "2-digit", day: "2-digit",
            hour: "2-digit", minute: "2-digit", second: "2-digit",
        });
        formatters.set(tz, f);
    }
    return f;
}

//heure locale d'un instant UTC : {y, m (1-12), d, minutes depuis minuit}
function localParts(utcMs: number, tz: string) {
    const parts: Record<string, number> = {};
    for (const p of formatterFor(tz).formatToParts(new Date(utcMs))) {
        if (p.type !== "literal") parts[p.type] = Number(p.value);
    }
    return { y: parts.year, m: parts.month, d: parts.day, minutes: parts.hour * 60 + parts.minute };
}

//décalage (ms) du fuseau par rapport à UTC à un instant donné (ex. Paris en été = +2h)
function offsetMs(utcMs: number, tz: string): number {
    const p = localParts(utcMs, tz);
    const asUtc = Date.UTC(p.y, p.m - 1, p.d, 0, p.minutes);
    //on ignore les secondes (le décalage est toujours en minutes entières)
    return asUtc - Math.floor(utcMs / 60000) * 60000;
}

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function isValidDateStr(value: string): boolean {
    const m = DATE_RE.exec(value);
    if (!m) return false;
    const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
    const date = new Date(Date.UTC(y, mo - 1, d));
    return date.getUTCFullYear() === y && date.getUTCMonth() === mo - 1 && date.getUTCDate() === d;
}

export function addDaysStr(dateStr: string, days: number): string {
    const m = DATE_RE.exec(dateStr)!;
    const date = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + days));
    return date.toISOString().slice(0, 10);
}

//1 = lundi … 7 = dimanche
export function isoWeekday(dateStr: string): number {
    const m = DATE_RE.exec(dateStr)!;
    const day = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]))).getUTCDay();
    return day === 0 ? 7 : day;
}

//lundi de la semaine qui contient cette date
export function mondayOf(dateStr: string): string {
    return addDaysStr(dateStr, 1 - isoWeekday(dateStr));
}

/** Instant UTC (ms) correspondant à "dateStr à `minutes` minutes après minuit, heure locale du fuseau". */
export function localToUtc(dateStr: string, minutes: number, tz: string): number {
    const m = DATE_RE.exec(dateStr)!;
    const naive = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 0, minutes);
    const first = naive - offsetMs(naive, tz);
    //le décalage peut changer entre l'estimation et le résultat (passage d'heure)
    const second = naive - offsetMs(first, tz);
    return second;
}

/** Date et heure locales d'un instant UTC. */
export function utcToLocal(utcMs: number, tz: string): { dateStr: string; minutes: number; weekday: number } {
    const p = localParts(utcMs, tz);
    const dateStr = `${String(p.y).padStart(4, "0")}-${String(p.m).padStart(2, "0")}-${String(p.d).padStart(2, "0")}`;
    return { dateStr, minutes: p.minutes, weekday: isoWeekday(dateStr) };
}

//"HH:MM" ⇄ minutes
export function parseTime(value: string): number | null {
    const m = /^(\d{2}):(\d{2})$/.exec(value);
    if (!m) return null;
    const h = Number(m[1]);
    const mi = Number(m[2]);
    if (h > 23 || mi > 59) return null;
    return h * 60 + mi;
}

export function formatTime(minutes: number): string {
    return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
}

/** Date d'aujourd'hui ("AAAA-MM-JJ") dans le fuseau donné : lue au moment de la requête. */
export function todayIn(tz: string): string {
    return utcToLocal(Date.now(), tz).dateStr;
}

/** Vrai si cet instant est déjà passé (lu au moment de la requête). */
export function hasStarted(instant: Date): boolean {
    return instant.getTime() <= Date.now();
}
