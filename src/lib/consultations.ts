import { prisma } from "@/lib/prisma";
import { decryptBuffer, encryptBuffer, signHex, verifyHex } from "@/lib/crypto";
import { canonicalize, parseContent, type ConsultationContent } from "@/lib/consultation-content";
import { can, type RoleName } from "@/lib/permissions";

/*
 * Consultations : chiffrement, signature, règles d'accès. Serveur uniquement.
 *
 * - Le contenu clinique est chiffré (RECORD_ENCRYPTION_KEY), lié à son cabinet, son
 *   patient et son identifiant : copier un contenu vers une autre ligne le rend illisible.
 * - À la signature, un HMAC du contenu + des identifiants + de la date est calculé.
 *   Toute altération ultérieure (même par quelqu'un qui écrirait en base) est détectée.
 */

const KEY = "RECORD_ENCRYPTION_KEY" as const;

type Ids = { clinicId: string; patientId: string; consultationId: string };

const aad = (ids: Ids) => `consultation:${ids.clinicId}:${ids.patientId}:${ids.consultationId}`;
const addendumAad = (clinicId: string, consultationId: string, addendumId: string) =>
    `addendum:${clinicId}:${consultationId}:${addendumId}`;

export function encryptContent(content: ConsultationContent, ids: Ids): Buffer {
    return encryptBuffer(Buffer.from(JSON.stringify(content), "utf8"), aad(ids), KEY);
}

export function decryptContent(blob: Uint8Array, ids: Ids): ConsultationContent {
    const json = JSON.parse(decryptBuffer(blob, aad(ids), KEY).toString("utf8"));
    const parsed = parseContent(json);
    if (!parsed.ok) throw new Error("Contenu de consultation invalide");
    return parsed.content;
}

export function encryptAddendum(text: string, clinicId: string, consultationId: string, addendumId: string): Buffer {
    return encryptBuffer(Buffer.from(text, "utf8"), addendumAad(clinicId, consultationId, addendumId), KEY);
}

export function decryptAddendum(blob: Uint8Array, clinicId: string, consultationId: string, addendumId: string): string {
    return decryptBuffer(blob, addendumAad(clinicId, consultationId, addendumId), KEY).toString("utf8");
}

//ce qui est signé : identifiants, auteur, date de signature et contenu canonique
function signaturePayload(args: { consultationId: string; clinicId: string; patientId: string; authorId: string; signedAt: Date; content: ConsultationContent }) {
    return [
        "consultation-v1", args.consultationId, args.clinicId, args.patientId, args.authorId,
        args.signedAt.toISOString(), canonicalize(args.content),
    ].join("|");
}

export function signConsultation(args: Parameters<typeof signaturePayload>[0]): string {
    return signHex(signaturePayload(args), KEY);
}

/** Vrai si la consultation signée n'a pas été altérée depuis sa signature. */
export function verifyConsultation(
    row: { id: string; clinicId: string; patientId: string; authorId: string; signedAt: Date | null; signature: string | null },
    content: ConsultationContent
): boolean {
    if (!row.signedAt || !row.signature) return false;
    try {
        return verifyHex(
            signaturePayload({ consultationId: row.id, clinicId: row.clinicId, patientId: row.patientId, authorId: row.authorId, signedAt: row.signedAt, content }),
            row.signature,
            KEY
        );
    } catch {
        return false;
    }
}

/* ───────────── Règles d'accès ───────────── */

type Actor = { id: string; role: RoleName | null };

/**
 * Qui peut LIRE un compte rendu : besoin d'en connaître.
 *  - praticien : tous les comptes rendus du cabinet (continuité des soins) ;
 *  - administrateur : seulement les siens (s'il est lui-même praticien) ;
 *  - secrétaire : aucun.
 */
export function canReadConsultation(actor: Actor, authorId: string): boolean {
    if (!actor.role || !can(actor.role, "consultations", "read")) return false;
    return actor.role === "PRACTITIONER" || authorId === actor.id;
}

/** Modifier le brouillon / signer / ajouter un addendum : l'auteur seulement. */
export function isAuthor(actor: Actor, authorId: string): boolean {
    return !!actor.role && can(actor.role, "consultations", "write") && authorId === actor.id;
}

//filtre Prisma équivalent à canReadConsultation (pour les listes)
export function readableFilter(actor: Actor) {
    return actor.role === "ADMIN" ? { authorId: actor.id } : {};
}

/* ───────────── Historique d'un patient ───────────── */

export type HistoryEntry = {
    id: string;
    status: "DRAFT" | "SIGNED";
    date: Date;
    typeName: string | null;
    authorName: string;
    reason: string | null; //null = illisible (clé absente ou contenu altéré)
};

export async function listPatientHistory(clinicId: string, patientId: string, actor: Actor): Promise<{ entries: HistoryEntry[]; unreadable: number }> {
    const rows = await prisma.consultation.findMany({
        where: { clinicId, patientId, ...readableFilter(actor) },
        orderBy: { createdAt: "desc" },
        take: 50,
        select: { id: true, status: true, createdAt: true, signedAt: true, authorId: true, appointmentId: true, content: true },
    });
    const [appointments, authors] = await Promise.all([
        prisma.appointment.findMany({
            where: { clinicId, id: { in: rows.flatMap((r) => (r.appointmentId ? [r.appointmentId] : [])) } },
            select: { id: true, startsAt: true, typeName: true },
        }),
        prisma.user.findMany({
            where: { id: { in: [...new Set(rows.map((r) => r.authorId))] } },
            select: { id: true, name: true, email: true },
        }),
    ]);
    let unreadable = 0;
    const entries = rows.map((row) => {
        const appointment = appointments.find((a) => a.id === row.appointmentId);
        const author = authors.find((a) => a.id === row.authorId);
        let reason: string | null = null;
        try {
            reason = decryptContent(row.content, { clinicId, patientId, consultationId: row.id }).reason;
        } catch {
            unreadable++;
        }
        return {
            id: row.id,
            status: row.status,
            date: appointment?.startsAt ?? row.createdAt,
            typeName: appointment?.typeName ?? null,
            authorName: author?.name ?? author?.email ?? "—",
            reason,
        };
    });
    return { entries, unreadable };
}
