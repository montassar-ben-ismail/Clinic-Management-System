//cookies est l'outil de nextjs pour lire et ecrire les cookies
//coté serveur
import { cache } from "react";
import { cookies } from "next/headers";
import { prisma } from "@/lib/prisma";
import type { RoleName } from "@/lib/permissions";

import {
    SESSION_COOKIE ,
    SESSION_DURATION_SECONDS ,
    createSessionToken ,
    verifySessionToken,
    MFA_PENDING_COOKIE,
    createMfaPendingToken,
    verifyMfaPendingToken
} from "@/lib/session-core";

//cookie qui mémorise le cabinet actif (pour les comptes multi-cabinets).
//Il n'est jamais cru sur parole : il est revérifié contre les adhésions en base.
export const ACTIVE_CLINIC_COOKIE="clinic";

const cookieOptions={
    httpOnly : true, //le javaScript du navigateur ne peut pas lire ce cookie
    secure : process.env.NODE_ENV === "production", //https uniquement en production
    sameSite : "lax" as const,//protège contre certaines attaques(CSRF)
    path : "/",//le cookie est valable sur tout le site
    maxAge : SESSION_DURATION_SECONDS//durée de vie de session
};

//créer une session : on fabrique un jwt et on le range dans un cookie
export async function createSession(user:{id:string;sessionVersion:number}){
    const token = await createSessionToken({userId:user.id,sv:user.sessionVersion});
    //dans nextjs 16 cookies() est asynchrone il faut ajouter await
    const cookieStore=await cookies();
    cookieStore.set(SESSION_COOKIE,token,cookieOptions);
}

//choisir le cabinet actif (a appeler seulement après avoir vérifié l'adhésion)
export async function setActiveClinic(clinicId:string){
    const cookieStore=await cookies();
    cookieStore.set(ACTIVE_CLINIC_COOKIE,clinicId,cookieOptions);
}

export type Membership={clinicId:string;clinicName:string;role:RoleName};

//lire l'utilisateur connecté : on relit le cookie, on verifie le jwt,
//puis on verifie en base que l'utilisateur existe toujours et que sa
//"sessionVersion" correspond (sinon la session a été révoquée).
//"role" et "clinicId" sont ceux du CABINET ACTIF (null si aucun cabinet).
//renvoie l'utilisateur (sans passwordHash) ou null.
//"cache" évite de refaire la requête plusieurs fois pendant la même requête HTTP
export const getCurrentUser = cache(async () => {
    const cookieStore=await cookies();
    const token=cookieStore.get(SESSION_COOKIE)?.value;
    const payload=await verifySessionToken(token);
    if(!payload){
        return null;
    }
    const user=await prisma.user.findUnique({
        where:{id:payload.userId},
        select:{
            id:true,
            name:true,
            email:true,
            sessionVersion:true,
            createdAt:true,
            memberships:{
                select:{role:true,clinicId:true,clinic:{select:{name:true}}},
                orderBy:{createdAt:"asc"},
            },
        },
    });
    if(!user || user.sessionVersion !== payload.sv){
        return null;
    }
    const memberships:Membership[]=user.memberships.map((m)=>({
        clinicId:m.clinicId,
        clinicName:m.clinic.name,
        role:m.role,
    }));
    //cabinet actif : celui du cookie s'il est valide, sinon le premier
    const wanted=cookieStore.get(ACTIVE_CLINIC_COOKIE)?.value;
    const active=memberships.find((m)=>m.clinicId===wanted) ?? memberships[0] ?? null;

    return {
        id:user.id,
        name:user.name,
        email:user.email,
        sessionVersion:user.sessionVersion,
        createdAt:user.createdAt,
        memberships,
        clinicId:active?.clinicId ?? null,
        role:active?.role ?? null,
    };
});

//lire la session : renvoie {userId} si l'utilisateur est connecté sinon null
export async function getSession(){
    const user=await getCurrentUser();
    return user ? { userId: user.id } : null;
}


//supprimer la session : on efface le cookie (deconnexion)
export async function deleteSession(){
    const cookieStore=await cookies();
    cookieStore.delete(SESSION_COOKIE);
    cookieStore.delete(ACTIVE_CLINIC_COOKIE);
}

//2FA : après un mot de passe correct, on pose un cookie TEMPORAIRE (10 min) qui prouve seulement
//que l’étape « mot de passe » est faite. Ce n’est PAS une session : il ne donne accès à aucune page.
export async function createMfaPendingSession(userId:string){
    const token=await createMfaPendingToken({userId,purpose:"mfa"});
    const cookieStore=await cookies();
    cookieStore.set(MFA_PENDING_COOKIE,token,{...cookieOptions,maxAge:60 * 10});
}

export async function getMfaPendingSession(){
    const cookieStore=await cookies();
    return verifyMfaPendingToken(cookieStore.get(MFA_PENDING_COOKIE)?.value);
}

export async function deleteMfaPendingSession(){
    const cookieStore=await cookies();
    cookieStore.delete(MFA_PENDING_COOKIE);
}
