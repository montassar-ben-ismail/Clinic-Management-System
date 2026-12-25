import { prisma } from "@/lib/prisma";
import { parseCsv } from "@/lib/csv";
import { identityKey } from "@/lib/patients";
import { patientSchema, phoneKeyOf, type PatientInput } from "@/lib/validations";

//limites : un import "contrôlé" ne doit pas pouvoir saturer le serveur
export const MAX_IMPORT_CHARS = 1_000_000; //≈ 1 Mo
export const MAX_IMPORT_ROWS = 1000;
const MAX_REPORTED = 50;

//colonnes autorisées (en-têtes normalisés : minuscules, sans espaces ni "_")
const COLUMN_ALIASES: Record<string, keyof PatientInput> = {
    firstname: "firstName", prenom: "firstName", "prénom": "firstName",
    lastname: "lastName", nom: "lastName",
    birthdate: "birthDate", datenaissance: "birthDate", datedenaissance: "birthDate", naissance: "birthDate",
    sex: "sex", sexe: "sex",
    email: "email", "e-mail": "email", courriel: "email",
    phone: "phone", telephone: "phone", "téléphone": "phone", tel: "phone",
    address: "address", adresse: "address",
    postalcode: "postalCode", codepostal: "postalCode",
    city: "city", ville: "city",
    emergencycontactname: "emergencyContactName",
    emergencycontactphone: "emergencyContactPhone",
    emergencycontactrelation: "emergencyContactRelation",
    tags: "tags", etiquettes: "tags", "étiquettes": "tags",
    notes: "notes",
};

export const CSV_TEMPLATE_HEADERS =
    "firstName,lastName,birthDate,sex,email,phone,address,postalCode,city," +
    "emergencyContactName,emergencyContactPhone,emergencyContactRelation,tags,notes";

const SEX_VALUES: Record<string, "FEMALE" | "MALE" | "OTHER"> = {
    f: "FEMALE", femme: "FEMALE", female: "FEMALE",
    m: "MALE", h: "MALE", homme: "MALE", male: "MALE",
    autre: "OTHER", other: "OTHER",
};

export type ImportReport = {
    total: number;
    importable: number;
    duplicates: number;
    invalid: number;
    //détails limités aux 50 premiers ; numéros de ligne du fichier (1 = en-têtes)
    errors: { line: number; message: string }[];
    skipped: { line: number; message: string }[];
};

type ImportRow = PatientInput & { phoneKey: string | null };

export type ImportAnalysis =
    | { ok: false; error: string }
    | { ok: true; report: ImportReport; rows: ImportRow[] };

export async function analyzeImport(clinicId: string, csv: string): Promise<ImportAnalysis> {
    if (csv.length > MAX_IMPORT_CHARS) {
        return { ok: false, error: "Fichier trop volumineux (1 Mo maximum)" };
    }
    const { headers, rows } = parseCsv(csv);
    if (headers.length === 0) {
        return { ok: false, error: "Le fichier est vide" };
    }
    if (rows.length === 0) {
        return { ok: false, error: "Le fichier ne contient aucune ligne de données" };
    }
    if (rows.length > MAX_IMPORT_ROWS) {
        return { ok: false, error: `Trop de lignes (${MAX_IMPORT_ROWS} maximum par import)` };
    }

    //en-têtes : tout ce qui n'est pas reconnu est refusé (import contrôlé)
    const columns: (keyof PatientInput)[] = [];
    const unknown: string[] = [];
    for (const header of headers) {
        const field = COLUMN_ALIASES[header.toLowerCase().replace(/[\s_]/g, "")];
        if (field) columns.push(field);
        else unknown.push(header);
    }
    if (unknown.length > 0) {
        return { ok: false, error: `Colonnes non reconnues : ${unknown.slice(0, 5).join(", ")}` };
    }
    if (new Set(columns).size !== columns.length) {
        return { ok: false, error: "Une colonne apparaît plusieurs fois" };
    }
    if (!columns.includes("firstName") || !columns.includes("lastName")) {
        return { ok: false, error: "Les colonnes prénom (firstName) et nom (lastName) sont obligatoires" };
    }

    //patients existants du cabinet : pour repérer les doublons
    const existing = await prisma.patient.findMany({
        where: { clinicId },
        select: { firstName: true, lastName: true, birthDate: true, email: true, phoneKey: true },
    });
    const seenEmail = new Set(existing.flatMap((p) => (p.email ? [p.email] : [])));
    const seenPhone = new Set(existing.flatMap((p) => (p.phoneKey ? [p.phoneKey] : [])));
    const seenIdentity = new Set(existing.flatMap((p) => { const k = identityKey(p); return k ? [k] : []; }));

    const report: ImportReport = { total: rows.length, importable: 0, duplicates: 0, invalid: 0, errors: [], skipped: [] };
    const valid: ImportRow[] = [];

    rows.forEach((cells, index) => {
        const line = index + 2; //+1 pour l'en-tête, +1 car les lignes commencent à 1
        const raw: Record<string, unknown> = {};
        columns.forEach((field, i) => {
            const value = (cells[i] ?? "").trim();
            if (field === "tags") raw.tags = value ? value.split("|").map((t) => t.trim()).filter(Boolean) : [];
            else if (field === "sex") raw.sex = value ? (SEX_VALUES[value.toLowerCase()] ?? "INVALID") : null;
            else raw[field] = value;
        });

        const parsed = patientSchema.safeParse(raw);
        if (!parsed.success) {
            report.invalid++;
            if (report.errors.length < MAX_REPORTED) {
                const issue = parsed.error.issues[0];
                report.errors.push({ line, message: issue.path[0] === "sex" ? "Sexe invalide (F, M ou Autre)" : issue.message });
            }
            return;
        }
        const row: ImportRow = { ...parsed.data, phoneKey: phoneKeyOf(parsed.data.phone) };

        //doublon : même email, même téléphone ou même identité (en base OU plus haut dans le fichier)
        const identity = identityKey(row);
        const reason = row.email && seenEmail.has(row.email) ? "email déjà connu"
            : row.phoneKey && seenPhone.has(row.phoneKey) ? "téléphone déjà connu"
            : identity && seenIdentity.has(identity) ? "identité déjà connue"
            : null;
        if (reason) {
            report.duplicates++;
            if (report.skipped.length < MAX_REPORTED) report.skipped.push({ line, message: `Doublon ignoré (${reason})` });
            return;
        }
        if (row.email) seenEmail.add(row.email);
        if (row.phoneKey) seenPhone.add(row.phoneKey);
        if (identity) seenIdentity.add(identity);
        valid.push(row);
    });

    report.importable = valid.length;
    return { ok: true, report, rows: valid };
}
