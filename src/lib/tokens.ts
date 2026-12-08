import { createHash } from "crypto";

//hash (sha256) d'un jeton d'invitation : on ne stocke jamais le jeton en clair
export function hashToken(token: string) {
    return createHash("sha256").update(token).digest("hex");
}
