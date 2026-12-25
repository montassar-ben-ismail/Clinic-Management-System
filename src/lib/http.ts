/*
 * Lit le corps d'une requête en s'arrêtant dès que la limite est dépassée.
 * Vérifier seulement l'en-tête Content-Length ne suffit pas (un client peut
 * l'omettre ou mentir) : on compte les octets réellement reçus.
 * Renvoie null si le corps dépasse maxBytes.
 */
export async function readLimitedBody(request: Request, maxBytes: number): Promise<Uint8Array | null> {
    const declared = Number(request.headers.get("content-length") ?? 0);
    if (declared > maxBytes) return null;
    if (!request.body) return new Uint8Array();

    const reader = request.body.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        total += value.length;
        if (total > maxBytes) {
            await reader.cancel();
            return null;
        }
        chunks.push(value);
    }
    const body = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
        body.set(chunk, offset);
        offset += chunk.length;
    }
    return body;
}

//lit un formulaire multipart avec limite de taille (null si trop gros ou invalide)
export async function readLimitedFormData(request: Request, maxBytes: number): Promise<FormData | null> {
    const contentType = request.headers.get("content-type") ?? "";
    if (!contentType.toLowerCase().startsWith("multipart/form-data")) return null;
    const body = await readLimitedBody(request, maxBytes);
    if (!body) return null;
    try {
        return await new Response(new Blob([body as BlobPart]), { headers: { "content-type": contentType } }).formData();
    } catch {
        return null;
    }
}

//lit un corps JSON avec limite de taille réelle ; null si trop gros ou invalide
export async function readJsonLimited(request: Request, maxBytes: number): Promise<unknown> {
    const raw = await readLimitedBody(request, maxBytes);
    if (!raw) return null;
    try {
        return JSON.parse(new TextDecoder().decode(raw));
    } catch {
        return null;
    }
}
