import { NextResponse, type NextRequest } from "next/server";
import { jwtVerify } from "jose";

/*
 * Première barrière devant les pages privées.
 *
 * Sans cookie de session VALIDE (signature + expiration), le visiteur reçoit une vraie
 * redirection HTTP 307 vers /login, avant même que la page soit rendue. Sans ce proxy,
 * Next.js envoie d'abord le squelette de la page (statut 200) puis redirige côté
 * navigateur : aucune donnée ne fuit, mais un client sans JavaScript ne voit qu'une page vide.
 *
 * Ce n'est PAS la seule protection : ici on ne vérifie que la signature du jeton. Chaque
 * page et chaque route API revérifie en base que l'utilisateur existe, que sa session n'a
 * pas été révoquée (« déconnexion de tous les appareils ») et que son rôle l'autorise.
 *
 * Les routes /api/* ne passent pas par ici : elles répondent 401/403 elles-mêmes.
 */
export async function proxy(request: NextRequest) {
    const token = request.cookies.get("session")?.value;
    if (await hasValidSignature(token)) {
        return NextResponse.next();
    }
    return NextResponse.redirect(new URL("/login", request.url));
}

async function hasValidSignature(token: string | undefined): Promise<boolean> {
    const secret = process.env.SESSION_SECRET;
    //pas de secret configuré ou pas de jeton : on refuse (échec « fermé »)
    if (!secret || !token) return false;
    try {
        await jwtVerify(token, new TextEncoder().encode(secret), { algorithms: ["HS256"] });
        return true;
    } catch {
        return false;
    }
}

//les valeurs de « matcher » doivent être des constantes (analysées au build)
export const config = {
    matcher: ["/dashboard/:path*", "/patients/:path*", "/agenda/:path*", "/consultations/:path*", "/facturation/:path*", "/indicateurs/:path*", "/obesity-prediction/:path*"],
};
