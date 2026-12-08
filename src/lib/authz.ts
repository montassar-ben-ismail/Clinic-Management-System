import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/session";
import { can, type Action, type ModuleName } from "@/lib/permissions";

type CurrentUser = NonNullable<Awaited<ReturnType<typeof getCurrentUser>>>;

type AuthResult =
    | { ok: true; user: CurrentUser }
    | { ok: false; response: NextResponse };

/**
 * Vérifie, côté serveur, que l'utilisateur est connecté ET possède la
 * permission demandée. Le rôle est relu en base à chaque requête : un
 * changement de rôle est donc effectif immédiatement.
 *
 *   const auth = await authorize("team", "write");
 *   if (!auth.ok) return auth.response;
 *   const { user } = auth;
 */
export async function authorize(module: ModuleName, action: Action): Promise<AuthResult> {
    const user = await getCurrentUser();
    if (!user) {
        return {
            ok: false,
            response: NextResponse.json({ error: "Vous devez être connecté" }, { status: 401 }),
        };
    }
    //sans cabinet actif (donc sans rôle), aucune permission métier
    if (!user.role || !can(user.role, module, action)) {
        return {
            ok: false,
            response: NextResponse.json({ error: "Action non autorisée pour votre rôle" }, { status: 403 }),
        };
    }
    return { ok: true, user };
}
