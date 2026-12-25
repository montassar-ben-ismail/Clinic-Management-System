/*
 * Permissions par module (RBAC).
 * Fichier sans dépendance serveur : utilisable côté serveur ET côté client.
 *
 * Principe du moindre privilège : tout ce qui n'est pas listé est interdit.
 * La vérification réelle doit TOUJOURS se faire côté serveur (voir authz.ts) ;
 * côté client, ces fonctions ne servent qu'à masquer/afficher l'interface.
 */

export const ROLES = ["ADMIN", "PRACTITIONER", "SECRETARY"] as const;
export type RoleName = (typeof ROLES)[number];

export const ROLE_LABELS: Record<RoleName, string> = {
    ADMIN: "Administrateur",
    PRACTITIONER: "Praticien",
    SECRETARY: "Secrétaire",
};

//un module = une grande partie fonctionnelle de l'application (voir FEATURES.md)
export const MODULES = [
    "clinic",
    "team",
    "patients",
    "appointments",
    "consultations",
    "billing",
    "audit",
] as const;
export type ModuleName = (typeof MODULES)[number];

export const MODULE_LABELS: Record<ModuleName, string> = {
    clinic: "Cabinet",
    team: "Équipe & invitations",
    patients: "Patients",
    appointments: "Rendez-vous",
    consultations: "Consultations",
    billing: "Facturation",
    audit: "Journal d'audit",
};

//"delete" couvre aussi les actions irréversibles (ex. anonymisation d'un patient) ;
//"export" = sortir des données de l'application (droit d'accès / portabilité)
export const ACTIONS = ["read", "write", "delete", "export"] as const;
export type Action = (typeof ACTIONS)[number];

const ALL: readonly Action[] = ["read", "write", "delete", "export"];
const READ_WRITE: readonly Action[] = ["read", "write"];
const READ: readonly Action[] = ["read"];
const NONE: readonly Action[] = [];

export const PERMISSIONS: Record<RoleName, Record<ModuleName, readonly Action[]>> = {
    ADMIN: {
        clinic: ALL,
        team: ALL,
        patients: ALL,
        appointments: ALL,
        consultations: ALL,
        billing: ALL,
        audit: READ, //lecture seule : le journal ne se modifie jamais depuis l'application
    },
    PRACTITIONER: {
        clinic: READ,
        team: READ,
        patients: READ_WRITE,
        appointments: READ_WRITE,
        consultations: READ_WRITE, //dossier médical : réservé aux praticiens (et admin)
        billing: READ,
        audit: NONE,
    },
    SECRETARY: {
        clinic: READ,
        team: READ,
        patients: READ_WRITE,
        appointments: READ_WRITE,
        consultations: NONE, //pas d'accès au contenu médical
        billing: READ_WRITE,
        audit: NONE,
    },
};

export function can(role: RoleName, module: ModuleName, action: Action): boolean {
    return PERMISSIONS[role]?.[module]?.includes(action) ?? false;
}

export function isRoleName(value: unknown): value is RoleName {
    return typeof value === "string" && (ROLES as readonly string[]).includes(value);
}
