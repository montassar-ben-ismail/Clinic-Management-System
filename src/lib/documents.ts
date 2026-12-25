import type { ModuleName } from "@/lib/permissions";

export const MAX_DOCUMENT_BYTES = 5 * 1024 * 1024; //5 Mo

export const DOCUMENT_CATEGORIES = ["ADMINISTRATIVE", "MEDICAL"] as const;
export type DocumentCategoryName = (typeof DOCUMENT_CATEGORIES)[number];

export const DOCUMENT_CATEGORY_LABELS: Record<DocumentCategoryName, string> = {
    ADMINISTRATIVE: "Document administratif",
    MEDICAL: "Résultat / document médical",
};

/*
 * Contrôle d'accès par catégorie :
 *   - ADMINISTRATIVE (pièce d'identité, mutuelle…) → droits du module "patients"
 *   - MEDICAL (résultats, comptes rendus…)         → droits du module "consultations"
 *     (la secrétaire n'y a pas accès)
 */
export function moduleForCategory(category: DocumentCategoryName): ModuleName {
    return category === "MEDICAL" ? "consultations" : "patients";
}

export function isDocumentCategory(value: unknown): value is DocumentCategoryName {
    return typeof value === "string" && (DOCUMENT_CATEGORIES as readonly string[]).includes(value);
}

//détecte le VRAI type d'après les premiers octets (le nom ou le type MIME
//envoyés par le client ne sont jamais crus). Seuls PDF, PNG et JPEG sont acceptés.
export function sniffFileType(bytes: Uint8Array): "application/pdf" | "image/png" | "image/jpeg" | null {
    const startsWith = (sig: number[]) => sig.every((b, i) => bytes[i] === b);
    if (startsWith([0x25, 0x50, 0x44, 0x46, 0x2d])) return "application/pdf"; //%PDF-
    if (startsWith([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "image/png";
    if (startsWith([0xff, 0xd8, 0xff])) return "image/jpeg";
    return null;
}

//nom de fichier "affichable" : sans chemin, sans caractères de contrôle
export function sanitizeFileName(name: string): string {
    const base = name.split(/[\\/]/).pop() ?? "";
    const cleaned = base.replace(/[\u0000-\u001f\u007f"<>|:*?]/g, "").trim().slice(0, 120);
    return cleaned || "document";
}

//en-tête Content-Disposition sûr (nom encodé selon la RFC 5987)
export function attachmentHeader(fileName: string): string {
    const ascii = fileName.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_");
    return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(fileName)}`;
}
