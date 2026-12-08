import { addDaysStr, isValidDateStr } from "@/lib/tz";

export type RecurrenceUnitName = "WEEK" | "MONTH";

export const MAX_OCCURRENCES = 52;

/**
 * Dates ("AAAA-MM-JJ") d'une série : la première, puis toutes les `interval`
 * semaines ou tous les `interval` mois.
 *  - semaines : même jour de la semaine ;
 *  - mois : même jour du mois ; si le mois est plus court (31 -> février),
 *    on prend le DERNIER jour du mois, sans jamais dériver (le 31 janvier donne
 *    le 28 février puis le 31 mars, pas le 28 mars).
 * Seule la DATE est calculée ici : l'heure locale reste identique, et sa
 * conversion en instant UTC (heure d'été/hiver) est faite pour chaque date.
 */
export function generateOccurrenceDates(startDate: string, unit: RecurrenceUnitName, interval: number, count: number): string[] {
    if (!isValidDateStr(startDate)) return [];
    const dates: string[] = [];
    const [y, m, d] = startDate.split("-").map(Number);
    for (let i = 0; i < count; i++) {
        if (unit === "WEEK") {
            dates.push(addDaysStr(startDate, 7 * interval * i));
        } else {
            const monthIndex = (m - 1) + interval * i;
            const year = y + Math.floor(monthIndex / 12);
            const month = monthIndex % 12; //0-11
            const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
            dates.push(`${String(year).padStart(4, "0")}-${String(month + 1).padStart(2, "0")}-${String(Math.min(d, lastDay)).padStart(2, "0")}`);
        }
    }
    return dates;
}
