import { prisma } from "@/lib/prisma";
import { PRACTITIONER_ROLES } from "@/lib/appointments";

/*
 * Réservation en ligne : accès PUBLIC (sans compte). Règles de prudence :
 *  - le cabinet n'est joignable que par son adresse publique (slug), et seulement
 *    si l'administrateur a activé la réservation ;
 *  - on n'expose JAMAIS d'email ni d'identifiant interne autre que ceux dont
 *    le formulaire a besoin (id de praticien et de type) ;
 *  - un cabinet inexistant et un cabinet désactivé donnent la même réponse.
 */

//limites anti-abus (sans infrastructure : comptées en base)
export const MAX_REQUESTS_PER_EMAIL_PER_HOUR = 3;
export const MAX_REQUESTS_PER_CLINIC_PER_HOUR = 60;
export const PENDING_LIFETIME_MINUTES = 30;

export async function getPublicClinic(slug: string) {
    if (!/^[a-z0-9][a-z0-9-]{1,48}[a-z0-9]$/.test(slug)) return null;
    const clinic = await prisma.clinic.findFirst({
        where: { slug, publicBookingEnabled: true },
        select: {
            id: true, name: true, specialty: true, address: true, phone: true, timezone: true,
            bookingMinNoticeHours: true, bookingHorizonDays: true,
        },
    });
    return clinic;
}

export async function getPublicOptions(clinicId: string) {
    const [memberships, types] = await Promise.all([
        prisma.membership.findMany({
            where: { clinicId, role: { in: PRACTITIONER_ROLES }, acceptsOnlineBooking: true },
            select: { user: { select: { id: true, name: true } } },
            orderBy: { createdAt: "asc" },
        }),
        prisma.consultationType.findMany({
            where: { clinicId, active: true, publicBookable: true },
            orderBy: { name: "asc" },
            select: { id: true, name: true, durationMinutes: true, priceMinor: true },
        }),
    ]);
    return {
        //jamais l'email : seulement le nom d'affichage
        practitioners: memberships.map((m) => ({ id: m.user.id, name: m.user.name ?? "Praticien" })),
        types,
    };
}
