import { z } from "zod";

/*
 * Contenu clinique d'une consultation. Fichier SANS dépendance serveur :
 * partagé entre l'éditeur (navigateur) et les routes (serveur).
 * Ce contenu est chiffré avant d'être stocké (voir lib/consultations.ts).
 */

//constantes vitales : bornes de PLAUSIBILITÉ (détectent une faute de frappe, pas un diagnostic)
export const VITAL_FIELDS = [
    { key: "weightKg", label: "Poids", unit: "kg", min: 0.3, max: 500, step: 0.1 },
    { key: "heightCm", label: "Taille", unit: "cm", min: 20, max: 260, step: 1 },
    { key: "temperatureC", label: "Température", unit: "°C", min: 30, max: 45, step: 0.1 },
    { key: "systolic", label: "Tension systolique", unit: "mmHg", min: 40, max: 300, step: 1 },
    { key: "diastolic", label: "Tension diastolique", unit: "mmHg", min: 20, max: 200, step: 1 },
    { key: "heartRate", label: "Fréquence cardiaque", unit: "/min", min: 20, max: 300, step: 1 },
    { key: "spo2", label: "Saturation en O₂", unit: "%", min: 50, max: 100, step: 1 },
    { key: "respiratoryRate", label: "Fréquence respiratoire", unit: "/min", min: 4, max: 80, step: 1 },
] as const;

export type VitalKey = (typeof VITAL_FIELDS)[number]["key"];

export type ConsultationContent = {
    reason: string;
    observations: string;
    services: string[];
    followUp: string;
    vitals: Record<VitalKey, number | null>;
    //champs propres à la spécialité (libellé + valeur)
    customFields: { label: string; value: string }[];
};

export const LIMITS = {
    reason: 500,
    observations: 10_000,
    followUp: 5_000,
    service: 100,
    services: 20,
    customLabel: 60,
    customValue: 300,
    customFields: 20,
    addendum: 5_000,
} as const;

const vital = (f: (typeof VITAL_FIELDS)[number]) =>
    z.number({ message: `${f.label} invalide` })
        .finite()
        .min(f.min, `${f.label} : minimum ${f.min} ${f.unit}`)
        .max(f.max, `${f.label} : maximum ${f.max} ${f.unit}`)
        .nullable()
        .optional();

const [w, h, t, sys, dia, hr, o2, rr] = VITAL_FIELDS;

//tous les champs sont facultatifs à l'enregistrement du BROUILLON ; la signature exige plus (voir completenessError)
const inputSchema = z.object({
    reason: z.string().trim().max(LIMITS.reason, `Motif trop long (${LIMITS.reason} caractères maximum)`).optional(),
    observations: z.string().trim().max(LIMITS.observations, `Observations trop longues (${LIMITS.observations} caractères maximum)`).optional(),
    services: z.array(z.string().trim().min(1).max(LIMITS.service, `Acte trop long (${LIMITS.service} caractères maximum)`))
        .max(LIMITS.services, `${LIMITS.services} actes maximum`).optional(),
    followUp: z.string().trim().max(LIMITS.followUp, `Plan de suivi trop long (${LIMITS.followUp} caractères maximum)`).optional(),
    vitals: z.object({
        weightKg: vital(w), heightCm: vital(h), temperatureC: vital(t), systolic: vital(sys),
        diastolic: vital(dia), heartRate: vital(hr), spo2: vital(o2), respiratoryRate: vital(rr),
    }).optional(),
    customFields: z.array(z.object({
        label: z.string().trim().min(1, "Libellé du champ obligatoire").max(LIMITS.customLabel, "Libellé trop long"),
        value: z.string().trim().max(LIMITS.customValue, "Valeur trop longue"),
    })).max(LIMITS.customFields, `${LIMITS.customFields} champs maximum`).optional(),
});

export const EMPTY_CONTENT: ConsultationContent = {
    reason: "",
    observations: "",
    services: [],
    followUp: "",
    vitals: { weightKg: null, heightCm: null, temperatureC: null, systolic: null, diastolic: null, heartRate: null, spo2: null, respiratoryRate: null },
    customFields: [],
};

/** Valide une saisie et la ramène à une forme COMPLÈTE et stable (clés toujours présentes). */
export function parseContent(input: unknown): { ok: true; content: ConsultationContent } | { ok: false; error: string } {
    const result = inputSchema.safeParse(input);
    if (!result.success) return { ok: false, error: result.error.issues[0].message };
    const v = result.data;
    return {
        ok: true,
        content: {
            reason: v.reason ?? "",
            observations: v.observations ?? "",
            services: v.services ?? [],
            followUp: v.followUp ?? "",
            vitals: { ...EMPTY_CONTENT.vitals, ...Object.fromEntries(Object.entries(v.vitals ?? {}).map(([k, n]) => [k, n ?? null])) },
            customFields: v.customFields ?? [],
        },
    };
}

//texte réellement écrit : on ignore les lignes qui ne sont que des TITRES (« Examen général : »),
//pour qu'une trame de modèle laissée vide ne passe pas pour des observations
export function meaningfulText(text: string): string {
    return text.split("\n").map((l) => l.trim()).filter((l) => l !== "" && !/[:：]\s*$/.test(l)).join(" ");
}

//une consultation ne peut être signée que si l'essentiel est renseigné
export function completenessError(content: ConsultationContent): string | null {
    if (content.reason.length < 3) return "Le motif de consultation est obligatoire pour signer";
    if (meaningfulText(content.observations).length < 3) return "Les observations sont obligatoires pour signer (une trame de modèle non complétée ne suffit pas)";
    return null;
}

//IMC (kg/m²) si poids et taille sont connus
export function bmi(content: Pick<ConsultationContent, "vitals">): number | null {
    const { weightKg, heightCm } = content.vitals;
    if (!weightKg || !heightCm) return null;
    const meters = heightCm / 100;
    return Math.round((weightKg / (meters * meters)) * 10) / 10;
}

/**
 * Représentation CANONIQUE : clés triées récursivement, sans espaces. Deux contenus
 * identiques donnent toujours exactement la même chaîne : c'est ce qui est signé.
 */
export function canonicalize(value: unknown): string {
    if (Array.isArray(value)) return `[${value.map(canonicalize).join(",")}]`;
    if (value !== null && typeof value === "object") {
        const entries = Object.entries(value as Record<string, unknown>)
            .filter(([, v]) => v !== undefined)
            .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
        return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalize(v)}`).join(",")}}`;
    }
    return JSON.stringify(value);
}
