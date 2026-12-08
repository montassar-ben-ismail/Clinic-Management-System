import { createCipheriv, createDecipheriv, createHmac, randomBytes, timingSafeEqual } from "crypto";

/*
 * Chiffrement des documents au repos : AES-256-GCM.
 *  - la clé vient de DOCUMENT_ENCRYPTION_KEY (32 octets en base64), à stocker
 *    dans un coffre de secrets, jamais dans le code ni dans git ;
 *  - un IV aléatoire de 12 octets par fichier ;
 *  - le tag GCM garantit l'intégrité : un contenu modifié est refusé ;
 *  - "aad" (données authentifiées) lie le chiffré à son cabinet/patient/document :
 *    copier le contenu d'une ligne vers une autre fait échouer le déchiffrement.
 *
 * Deux clés distinctes (rotation et blast-radius indépendants) :
 *   - DOCUMENT_ENCRYPTION_KEY : documents joints aux patients ;
 *   - RECORD_ENCRYPTION_KEY   : comptes rendus de consultation (dossier médical).
 *
 * Générer une clé :  node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
 */

export class EncryptionKeyError extends Error {
    constructor(message: string) {
        super(message);
        this.name = "EncryptionKeyError";
    }
}

const IV_LENGTH = 12;
const TAG_LENGTH = 16;

export type KeyName = "DOCUMENT_ENCRYPTION_KEY" | "RECORD_ENCRYPTION_KEY";

function getKey(name: KeyName): Buffer {
    const raw = process.env[name];
    if (!raw) {
        throw new EncryptionKeyError(`${name} est manquant`);
    }
    const key = Buffer.from(raw, "base64");
    if (key.length !== 32) {
        throw new EncryptionKeyError(`${name} doit contenir 32 octets (base64)`);
    }
    return key;
}

export function encryptBuffer(plain: Uint8Array, aad: string, keyName: KeyName = "DOCUMENT_ENCRYPTION_KEY"): Buffer {
    const iv = randomBytes(IV_LENGTH);
    const cipher = createCipheriv("aes-256-gcm", getKey(keyName), iv);
    cipher.setAAD(Buffer.from(aad));
    const encrypted = Buffer.concat([cipher.update(plain), cipher.final()]);
    return Buffer.concat([iv, cipher.getAuthTag(), encrypted]);
}

//lève une erreur si la clé est mauvaise, si le contenu a été altéré ou si "aad" ne correspond pas
export function decryptBuffer(blob: Uint8Array, aad: string, keyName: KeyName = "DOCUMENT_ENCRYPTION_KEY"): Buffer {
    const buffer = Buffer.from(blob);
    const iv = buffer.subarray(0, IV_LENGTH);
    const tag = buffer.subarray(IV_LENGTH, IV_LENGTH + TAG_LENGTH);
    const encrypted = buffer.subarray(IV_LENGTH + TAG_LENGTH);
    const decipher = createDecipheriv("aes-256-gcm", getKey(keyName), iv);
    decipher.setAAD(Buffer.from(aad));
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(encrypted), decipher.final()]);
}

/*
 * SIGNATURE (HMAC-SHA256). La clé de signature est DÉRIVÉE de la clé de chiffrement
 * (jamais la même clé pour deux usages). Sans la clé serveur, impossible de fabriquer
 * une signature valide : même avec un accès en écriture à la base, on ne peut pas
 * falsifier un compte rendu signé sans que la vérification le détecte.
 */
function signingKey(name: KeyName): Buffer {
    return createHmac("sha256", getKey(name)).update("signature-v1").digest();
}

export function signHex(data: string, keyName: KeyName): string {
    return createHmac("sha256", signingKey(keyName)).update(data).digest("hex");
}

//comparaison en temps constant
export function verifyHex(data: string, signature: string, keyName: KeyName): boolean {
    const expected = Buffer.from(signHex(data, keyName), "hex");
    const given = Buffer.from(signature, "hex");
    return expected.length === given.length && timingSafeEqual(expected, given);
}
