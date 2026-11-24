/*
 * Lecteur CSV minimal (RFC 4180) sans dépendance :
 * guillemets, guillemets doublés (""), retours à la ligne dans un champ,
 * séparateur "," ou ";" détecté automatiquement (Excel FR utilise ";").
 */

export type ParsedCsv = { headers: string[]; rows: string[][] };

export function parseCsv(input: string): ParsedCsv {
    //retire le BOM éventuel (fichiers "UTF-8 avec BOM" d'Excel)
    const text = input.replace(/^﻿/, "");

    //séparateur : celui qui apparaît le plus dans la 1re ligne
    const firstLine = text.split(/\r?\n/, 1)[0] ?? "";
    const delimiter = (firstLine.match(/;/g)?.length ?? 0) > (firstLine.match(/,/g)?.length ?? 0) ? ";" : ",";

    const records: string[][] = [];
    let field = "";
    let record: string[] = [];
    let inQuotes = false;

    for (let i = 0; i < text.length; i++) {
        const char = text[i];
        if (inQuotes) {
            if (char === '"') {
                if (text[i + 1] === '"') {
                    field += '"';
                    i++;
                } else {
                    inQuotes = false;
                }
            } else {
                field += char;
            }
            continue;
        }
        if (char === '"') {
            inQuotes = true;
        } else if (char === delimiter) {
            record.push(field);
            field = "";
        } else if (char === "\n" || char === "\r") {
            if (char === "\r" && text[i + 1] === "\n") i++;
            record.push(field);
            records.push(record);
            field = "";
            record = [];
        } else {
            field += char;
        }
    }
    //dernier enregistrement sans retour à la ligne final
    if (field !== "" || record.length > 0) {
        record.push(field);
        records.push(record);
    }

    //on ignore les lignes totalement vides
    const nonEmpty = records.filter((r) => r.some((cell) => cell.trim() !== ""));
    const [headers = [], ...rows] = nonEmpty;
    return { headers: headers.map((h) => h.trim()), rows };
}

/*
 * ÉCRITURE CSV (export)
 * - guillemets doublés, champs entourés de guillemets dès que nécessaire ;
 * - protection contre l'injection de formule : un champ qui commence par
 *   = + - @ (ou tabulation / retour chariot) serait exécuté comme une formule
 *   par Excel/LibreOffice. On le préfixe d'une apostrophe. Les numéros de
 *   téléphone internationaux (+33 6 12…) sont reconnus et laissés intacts.
 */
const SAFE_PHONE = /^\+[\d\s().-]+$/;

export function csvCell(value: unknown): string {
    let text = value === null || value === undefined ? "" : String(value);
    if (/^[=+\-@\t\r]/.test(text) && !SAFE_PHONE.test(text)) {
        text = `'${text}`;
    }
    return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function toCsv(headers: string[], rows: unknown[][]): string {
    //BOM : Excel lit correctement les accents
    return "﻿" + [headers, ...rows].map((row) => row.map(csvCell).join(",")).join("\r\n") + "\r\n";
}
