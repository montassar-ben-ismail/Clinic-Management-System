import { z } from "zod";
import { LIMITS, type ConsultationContent } from "@/lib/consultation-content";

/*
 * Modèles de compte rendu par spécialité. Fichier SANS dépendance serveur.
 *
 * Un modèle est de la STRUCTURE : des titres à compléter, des actes et des libellés de
 * champs suggérés. Il ne contient aucune donnée de patient et aucun conseil médical.
 * Les modèles intégrés ci-dessous sont des points de départ GÉNÉRIQUES : chaque cabinet
 * doit les faire valider et adapter par ses praticiens (copie puis modification).
 */

export type TemplateData = {
    name: string;
    specialty: string | null;
    observations: string;
    followUp: string;
    services: string[];
    customFields: string[];
};

export type BuiltInTemplate = TemplateData & { key: string };

const FOLLOW_UP = "Conduite à tenir :\n\nConsignes données au patient :\n\nProchaine consultation :";

export const BUILT_IN_TEMPLATES: BuiltInTemplate[] = [
    {
        key: "general", name: "Consultation générale", specialty: "Médecine générale",
        observations: "Antécédents / contexte :\n\nExamen général :\n\nExamen par appareil :\n\nImpression clinique :",
        followUp: FOLLOW_UP, services: ["Examen clinique"], customFields: ["Traitement en cours", "Allergies"],
    },
    {
        key: "suivi", name: "Consultation de suivi", specialty: null,
        observations: "Évolution depuis la dernière consultation :\n\nExamen :\n\nConclusion :",
        followUp: FOLLOW_UP, services: ["Examen clinique"], customFields: ["Traitement en cours"],
    },
    {
        key: "pediatrie", name: "Pédiatrie", specialty: "Pédiatrie",
        observations: "Contexte (alimentation, sommeil, développement) :\n\nExamen général :\n\nExamen par appareil :\n\nImpression :",
        followUp: FOLLOW_UP, services: ["Examen clinique", "Vérification du carnet de santé"],
        customFields: ["Périmètre crânien", "Vaccination à jour", "Allergies"],
    },
    {
        key: "cardiologie", name: "Cardiologie", specialty: "Cardiologie",
        observations: "Antécédents cardiovasculaires / facteurs de risque :\n\nSymptômes :\n\nExamen cardiovasculaire :\n\nConclusion :",
        followUp: FOLLOW_UP, services: ["Examen clinique", "ECG"],
        customFields: ["Traitement en cours", "ECG - conclusion", "Facteurs de risque"],
    },
    {
        key: "dermatologie", name: "Dermatologie", specialty: "Dermatologie",
        observations: "Motif / localisation des lésions :\n\nAncienneté et évolution :\n\nExamen dermatologique :\n\nImpression :",
        followUp: FOLLOW_UP, services: ["Examen dermatologique"],
        customFields: ["Localisation", "Photographies au dossier", "Traitement en cours"],
    },
    {
        key: "ophtalmologie", name: "Ophtalmologie", specialty: "Ophtalmologie",
        observations: "Motif / symptômes visuels :\n\nExamen du segment antérieur :\n\nFond d'œil :\n\nConclusion :",
        followUp: FOLLOW_UP, services: ["Mesure de l'acuité visuelle", "Prise de la tension oculaire"],
        customFields: ["Acuité visuelle OD", "Acuité visuelle OG", "Tension oculaire OD", "Tension oculaire OG"],
    },
    {
        key: "gynecologie", name: "Gynécologie", specialty: "Gynécologie",
        observations: "Motif et contexte gynécologique :\n\nExamen :\n\nConclusion :",
        followUp: FOLLOW_UP, services: ["Examen clinique"],
        customFields: ["Date des dernières règles", "Contraception", "Date du dernier frottis"],
    },
];

/* ───────────── Validation (création / modification d'un modèle de cabinet) ───────────── */

export const templateSchema = z.object({
    name: z.string().trim().min(2, "Le nom du modèle est obligatoire").max(100, "Nom trop long"),
    specialty: z.string().trim().max(100, "Spécialité trop longue").nullish().transform((v) => (v ? v : null)),
    observations: z.string().max(LIMITS.observations, `Trame trop longue (${LIMITS.observations} caractères maximum)`).optional().transform((v) => v ?? ""),
    followUp: z.string().max(LIMITS.followUp, `Trame trop longue (${LIMITS.followUp} caractères maximum)`).optional().transform((v) => v ?? ""),
    services: z.array(z.string().trim().min(1).max(LIMITS.service, "Acte trop long")).max(LIMITS.services, `${LIMITS.services} actes maximum`).optional().transform((v) => v ?? []),
    customFields: z.array(z.string().trim().min(1).max(LIMITS.customLabel, "Libellé trop long")).max(LIMITS.customFields, `${LIMITS.customFields} champs maximum`).optional().transform((v) => v ?? []),
    active: z.boolean().optional(),
});

/* ───────────── Application d'un modèle à un brouillon ───────────── */

const sameText = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/**
 * Applique un modèle SANS JAMAIS écraser ce que le praticien a déjà écrit :
 *  - observations / plan de suivi : remplis seulement s'ils sont vides ;
 *  - actes et champs spécifiques : on ajoute ceux qui manquent (sans doublon), dans la limite autorisée.
 * `added` / `kept` décrivent ce qui a été fait, pour l'afficher à l'utilisateur.
 */
export function applyTemplate(content: ConsultationContent, template: TemplateData): { content: ConsultationContent; added: string[]; kept: string[] } {
    const added: string[] = [];
    const kept: string[] = [];
    const next: ConsultationContent = { ...content, services: [...content.services], customFields: content.customFields.map((f) => ({ ...f })) };

    if (next.observations.trim() === "") {
        if (template.observations.trim() !== "") { next.observations = template.observations; added.push("trame des observations"); }
    } else if (template.observations.trim() !== "") {
        kept.push("observations (déjà renseignées)");
    }
    if (next.followUp.trim() === "") {
        if (template.followUp.trim() !== "") { next.followUp = template.followUp; added.push("trame du plan de suivi"); }
    } else if (template.followUp.trim() !== "") {
        kept.push("plan de suivi (déjà renseigné)");
    }

    for (const service of template.services) {
        if (next.services.length >= LIMITS.services) break;
        if (!next.services.some((s) => sameText(s, service))) { next.services.push(service); added.push(`acte : ${service}`); }
    }
    for (const label of template.customFields) {
        if (next.customFields.length >= LIMITS.customFields) break;
        if (!next.customFields.some((f) => sameText(f.label, label))) { next.customFields.push({ label, value: "" }); added.push(`champ : ${label}`); }
    }
    return { content: next, added, kept };
}
