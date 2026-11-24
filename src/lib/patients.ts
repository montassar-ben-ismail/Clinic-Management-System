import { prisma } from "@/lib/prisma";

export const SEX_LABELS = {
    FEMALE: "Femme",
    MALE: "Homme",
    OTHER: "Autre",
} as const;

//champs renvoyés pour une fiche patient
export const patientSelect = {
    id: true,
    firstName: true,
    lastName: true,
    birthDate: true,
    sex: true,
    email: true,
    phone: true,
    address: true,
    postalCode: true,
    city: true,
    emergencyContactName: true,
    emergencyContactPhone: true,
    emergencyContactRelation: true,
    tags: true,
    notes: true,
    archivedAt: true,
    anonymizedAt: true,
    createdAt: true,
    updatedAt: true,
} as const;

//référence minimale d'un patient DU CABINET donné (null s'il n'existe pas ou
//appartient à un autre cabinet : on répond alors 404 sans rien révéler)
export async function findPatientRef(clinicId: string, id: string) {
    return prisma.patient.findFirst({
        where: { id, clinicId },
        select: { id: true, anonymizedAt: true },
    });
}

type Candidate = {
    firstName: string;
    lastName: string;
    birthDate: Date | null;
    email: string | null;
    phoneKey: string | null;
};

export type DuplicateMatch = {
    id: string;
    firstName: string;
    lastName: string;
    birthDate: Date | null;
    archived: boolean;
    reasons: string[];
};

//clé d'identité : prénom + nom (insensibles à la casse) + date de naissance
export function identityKey(c: Pick<Candidate, "firstName" | "lastName" | "birthDate">) {
    if (!c.birthDate) return null;
    return `${c.firstName.trim().toLowerCase()}|${c.lastName.trim().toLowerCase()}|${c.birthDate.toISOString().slice(0, 10)}`;
}

/**
 * Cherche, DANS LE MÊME CABINET, les patients qui ressemblent au candidat :
 * même email, même téléphone, ou même identité (prénom + nom + naissance).
 * Un email ou un téléphone peut légitimement être partagé (famille) :
 * le résultat sert donc à AVERTIR, pas à interdire.
 */
export async function findDuplicates(
    clinicId: string,
    candidate: Candidate,
    excludeId?: string
): Promise<DuplicateMatch[]> {
    const or: object[] = [];
    if (candidate.email) or.push({ email: candidate.email });
    if (candidate.phoneKey) or.push({ phoneKey: candidate.phoneKey });
    if (candidate.birthDate) {
        or.push({
            firstName: { equals: candidate.firstName, mode: "insensitive" },
            lastName: { equals: candidate.lastName, mode: "insensitive" },
            birthDate: candidate.birthDate,
        });
    }
    if (or.length === 0) return [];

    const rows = await prisma.patient.findMany({
        where: { clinicId, ...(excludeId ? { id: { not: excludeId } } : {}), OR: or },
        select: {
            id: true, firstName: true, lastName: true, birthDate: true,
            email: true, phoneKey: true, archivedAt: true,
        },
        take: 5,
    });

    const wantedIdentity = identityKey(candidate);
    return rows.map((row) => {
        const reasons: string[] = [];
        if (candidate.email && row.email === candidate.email) reasons.push("même email");
        if (candidate.phoneKey && row.phoneKey === candidate.phoneKey) reasons.push("même téléphone");
        if (wantedIdentity && identityKey(row) === wantedIdentity) reasons.push("même identité");
        return {
            id: row.id,
            firstName: row.firstName,
            lastName: row.lastName,
            birthDate: row.birthDate,
            archived: row.archivedAt !== null,
            reasons,
        };
    });
}
