import { prisma } from "@/lib/prisma";
import type { Prisma } from "@/generated/prisma/client";
import { patientSelect } from "@/lib/patients";

export const PAGE_SIZE = 20;

export type PatientSearchParams = {
    q?: string;
    tag?: string;
    statut?: string; //"actifs" (défaut) | "archives" | "tous"
    page?: number;
};

//recherche dans UN cabinet. Chaque mot saisi doit correspondre au prénom,
//au nom, à l'email ou au téléphone (requêtes paramétrées : pas d'injection SQL).
export async function searchPatients(clinicId: string, params: PatientSearchParams) {
    const page = Math.max(1, Math.floor(params.page ?? 1));
    const terms = (params.q ?? "").trim().split(/\s+/).filter(Boolean).slice(0, 5);

    const where: Prisma.PatientWhereInput = {
        clinicId,
        ...(params.statut === "archives"
            ? { archivedAt: { not: null } }
            : params.statut === "tous"
              ? {}
              : { archivedAt: null }),
        ...(params.tag ? { tags: { has: params.tag } } : {}),
        AND: terms.map((term) => {
            //phoneKey ne garde pas le 0 initial (06… = +33 6…) : on le retire aussi de la recherche
            const digits = term.replace(/\D/g, "").replace(/^0+/, "");
            const or: Prisma.PatientWhereInput[] = [
                { firstName: { contains: term, mode: "insensitive" } },
                { lastName: { contains: term, mode: "insensitive" } },
                { email: { contains: term, mode: "insensitive" } },
            ];
            if (digits.length >= 3) or.push({ phoneKey: { contains: digits } });
            return { OR: or };
        }),
    };

    const [patients, total] = await Promise.all([
        prisma.patient.findMany({
            where,
            select: patientSelect,
            orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
            skip: (page - 1) * PAGE_SIZE,
            take: PAGE_SIZE,
        }),
        prisma.patient.count({ where }),
    ]);
    return { patients, total, page, pageSize: PAGE_SIZE };
}
