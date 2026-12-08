import { prisma } from "@/lib/prisma";
import type { InputJsonValue } from "@/generated/prisma/internal/prismaNamespace";

/*
 * Journal d'audit des actions sensibles.
 *
 * Règles :
 *  - on ne fait qu'AJOUTER des lignes (aucune route ne modifie/supprime) ;
 *  - jamais de mot de passe, code, jeton ou cookie dans "metadata" ;
 *  - pas d'adresse IP stockée (minimisation des données, RGPD) ;
 *  - l'écriture est "au mieux" : si elle échoue on journalise l'erreur
 *    côté serveur mais on ne bloque pas l'action de l'utilisateur.
 *
 * Conservation : prévoir une purge/archivage périodique selon la politique
 * de rétention de l'organisation.
 */

export const AUDIT_LABELS: Record<string, string> = {
    "auth.login": "Connexion",
    "auth.login_failed": "Échec de connexion",
    "auth.mfa_failed": "Échec de la double authentification",
    "auth.logout_all": "Déconnexion de tous les appareils",
    "auth.password_reset": "Mot de passe réinitialisé",
    "clinic.create": "Cabinet créé",
    "clinic.update": "Profil du cabinet modifié",
    "team.invite": "Invitation envoyée",
    "team.invite_revoke": "Invitation révoquée",
    "team.invite_accept": "Invitation acceptée",
    "team.role_change": "Rôle modifié",
    "team.user_create": "Compte créé par un administrateur",
    "patient.create": "Patient créé",
    "patient.update": "Fiche patient modifiée",
    "patient.archive": "Patient archivé",
    "patient.restore": "Patient réactivé",
    "patient.import": "Import de patients (CSV)",
    "patient.export": "Export des données d'un patient",
    "patient.export_list": "Export de la liste des patients (CSV)",
    "patient.anonymize": "Patient anonymisé",
    "consent.update": "Consentement modifié",
    "document.upload": "Document ajouté",
    "document.download": "Document téléchargé",
    "document.delete": "Document supprimé",
    "appointment.create": "Rendez-vous créé",
    "appointment.move": "Rendez-vous déplacé",
    "appointment.status": "Statut de rendez-vous modifié",
    "appointment.series_create": "Série de rendez-vous créée",
    "appointment.series_cancel": "Série de rendez-vous annulée",
    "waitlist.add": "Ajouté à la liste d'attente",
    "waitlist.remove": "Retiré de la liste d'attente",
    "waitlist.offer": "Créneau proposé par email",
    "waitlist.book": "Rendez-vous pris depuis la liste d'attente",
    "booking.settings_update": "Réglages de réservation en ligne modifiés",
    "booking.public_confirm": "Rendez-vous demandé en ligne",
    "consultation.open": "Consultation ouverte",
    "consultation.view": "Consultation consultée",
    "consultation.history_view": "Historique de consultations consulté",
    "consultation.delete": "Brouillon de consultation supprimé",
    "consultation.sign": "Consultation signée et verrouillée",
    "consultation.sign_failed": "Échec de signature (mot de passe incorrect)",
    "consultation.addendum": "Addendum ajouté à une consultation",
    "service.create": "Prestation ajoutée au catalogue",
    "service.update": "Prestation modifiée",
    "invoice.create": "Document de facturation créé",
    "invoice.update": "Brouillon de facturation modifié",
    "invoice.delete": "Brouillon de facturation supprimé",
    "invoice.issue": "Document de facturation émis",
    "invoice.convert": "Proforma converti en facture",
    "invoice.cancel": "Document de facturation annulé",
    "invoice.print": "Facture / proforma imprimé",
    "payment.record": "Paiement enregistré",
    "payment.refund": "Remboursement enregistré",
    "receipt.print": "Reçu imprimé",
    "billing.settings_update": "Réglages de facturation modifiés",
    "template.create": "Modèle de consultation créé",
    "template.update": "Modèle de consultation modifié",
    "consultation.print": "Compte rendu imprimé / exporté en PDF",
    "schedule.type_create": "Type de consultation créé",
    "schedule.type_update": "Type de consultation modifié",
    "schedule.hours_update": "Horaires de travail modifiés",
    "schedule.timeoff_create": "Congé / fermeture ajouté",
    "schedule.timeoff_delete": "Congé / fermeture supprimé",
};

export type AuditAction = keyof typeof AUDIT_LABELS;

type AuditEntry = {
    action: AuditAction;
    actor?: { id: string; email: string } | null;
    clinicId?: string | null;
    targetType?: string;
    targetId?: string;
    metadata?: Record<string, InputJsonValue>;
};

export async function logAudit(entry: AuditEntry) {
    try {
        await prisma.auditLog.create({
            data: {
                action: entry.action,
                actorId: entry.actor?.id ?? null,
                actorEmail: entry.actor?.email ?? null,
                clinicId: entry.clinicId ?? null,
                targetType: entry.targetType ?? null,
                targetId: entry.targetId ?? null,
                metadata: entry.metadata,
            },
        });
    } catch (error) {
        console.error("Écriture du journal d'audit impossible :", error instanceof Error ? error.name : "erreur");
    }
}
