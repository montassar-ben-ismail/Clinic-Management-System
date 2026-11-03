//cookies est l'outil de nextjs pour lire et ecrire les cookies
//coté serveur
import { cookies } from "next/headers";

import { 
    SESSION_COOKIE ,
    SESSION_DURATION_SECONDS ,
    createSessionToken ,
    verifySessionToken
} from "@/lib/session-core";
//créer une session : on fabrique un jwt et on le range dans un cookie
export async function createSession(userId:string){
    const token = await createSessionToken({userId});
    //dans nextjs 16 cookies() est asynchrone il faut ajouter await
    const cookieStore=await cookies();
    cookieStore.set(SESSION_COOKIE,token,{
        httpOnly : true, //le javaScript du navigateur ne peut pas lire ce cookie
        secure : process.env.NODE_ENV === "production", //https uniquement en production
        sameSite : "lax",//protège contre certaines attaques(CSRF)
        path : "/",//le cookie est valable sur tout le site
        maxAge : SESSION_DURATION_SECONDS//durée de vie de session
    });
}

//lire la session : on relit le cookie et on verifie le jwt
//revoie {userId} si l'utilisateur est connecté si non null
export async function getSession(){
    const cookieStore=await cookies();
    const token=cookieStore.get(SESSION_COOKIE)?.value;
    return verifySessionToken(token);
}


//supprimer la session : on efface le cookie (deconnexion)
export async function deleteSession(){
    const cookieStore=await cookies();
    cookieStore.delete(SESSION_COOKIE);
}
