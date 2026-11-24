import { prisma } from "@/lib/prisma";
import {
    CONSENT_CHANNELS,
    type ConsentChannelName,
    type ConsentMethodName,
} from "@/lib/consent-labels";

export type CurrentConsent = {
    channel: ConsentChannelName;
    granted: boolean | null; //null = jamais renseigné
    method: ConsentMethodName | null;
    recordedAt: Date | null;
};

//état actuel de chaque canal = ligne la plus récente de ce canal
export async function getCurrentConsents(clinicId: string, patientId: string): Promise<CurrentConsent[]> {
    const records = await prisma.consentRecord.findMany({
        where: { clinicId, patientId },
        orderBy: { recordedAt: "desc" },
        select: { channel: true, granted: true, method: true, recordedAt: true },
    });
    return CONSENT_CHANNELS.map((channel) => {
        const latest = records.find((r) => r.channel === channel);
        return {
            channel,
            granted: latest?.granted ?? null,
            method: latest?.method ?? null,
            recordedAt: latest?.recordedAt ?? null,
        };
    });
}

/**
 * À utiliser par les futurs modules de notification (rappels de rendez-vous,
 * etc.) AVANT tout envoi : sans consentement explicite, on n'envoie rien.
 */
export async function hasConsent(clinicId: string, patientId: string, channel: ConsentChannelName) {
    const latest = await prisma.consentRecord.findFirst({
        where: { clinicId, patientId, channel },
        orderBy: { recordedAt: "desc" },
        select: { granted: true },
    });
    return latest?.granted === true;
}
