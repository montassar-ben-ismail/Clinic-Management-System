//constantes des consentements : fichier SANS dépendance serveur,
//utilisable depuis les composants client (ne jamais y importer prisma)

export const CONSENT_CHANNELS = ["EMAIL", "SMS", "PHONE", "POST"] as const;
export type ConsentChannelName = (typeof CONSENT_CHANNELS)[number];

export const CONSENT_CHANNEL_LABELS: Record<ConsentChannelName, string> = {
    EMAIL: "Email",
    SMS: "SMS",
    PHONE: "Appel téléphonique",
    POST: "Courrier postal",
};

export const CONSENT_METHODS = ["ORAL", "WRITTEN", "ELECTRONIC"] as const;
export type ConsentMethodName = (typeof CONSENT_METHODS)[number];

export const CONSENT_METHOD_LABELS: Record<ConsentMethodName, string> = {
    ORAL: "Oral",
    WRITTEN: "Écrit (papier)",
    ELECTRONIC: "Électronique",
};
