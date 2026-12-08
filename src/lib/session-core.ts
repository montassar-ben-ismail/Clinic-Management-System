//SignJWT sert a fabriquer un jwt,jwtVerify sert a le verifier
import { SignJWT,jwtVerify } from "jose";

//le nom du coockie dans lequel on rangera le jwt
export const SESSION_COOKIE="session";

//durée de vie d'une session : 7 jours(en secondes)
export const SESSION_DURATION_SECONDS=60 * 60 * 24 * 7;

//on lit la clé secrète dans le fichier .env
//si elle est absente , on arrète tout avec un message clair
const secret=process.env.SESSION_SECRET;
if(!secret){
    throw new Error("SESSION_SECRET est manquant dans le fichier .env");
}
//jose veut la clé sous forme de suite d'octets,pas de texte
const key = new TextEncoder().encode(secret);
//ce que contiendra notre JWT :
//- userId : l'identifiant de l'utilisateur
//- sv     : "session version" ; si elle ne correspond plus a celle en base,
//           le jwt est refusé (déconnexion de tous les appareils)
export type SessionPayLoad={
    userId:string;
    sv:number;
};

export const MFA_PENDING_COOKIE = "mfa_pending";
export type MfaPendingPayload = {
    userId : string;
    purpose : "mfa";
};


//fabriquer un jwt a partir de l'identifiant d'un utilisateur
export async function createSessionToken(payload:SessionPayLoad){
    return new SignJWT(payload)
        .setProtectedHeader({alg:"HS256"})//algo de signature
        .setIssuedAt()//date de création
        .setExpirationTime("7d")//expire dans 7 jours
        .sign(key);//signature avec la clé secrète
}

//verifier un jwt reçu . renvoi le contenu s'il est valide
//ou null s'il est absent,falsifié ou expiré
export async function verifySessionToken(token:string|undefined):Promise<SessionPayLoad|null>{
    if(!token){
        return null
    }
    try{
        const { payload } = await jwtVerify(token,key,{algorithms:["HS256"]});
        //un ancien jwt (sans "sv") est refusé : l'utilisateur devra se reconnecter
        if(typeof payload.userId !== "string" || typeof payload.sv !== "number"){
            return null;
        }
        return { userId: payload.userId, sv: payload.sv };
    }catch{
        //signature incorrecte ou jwt expiré: on refuse
        return null;
    }
}

export async function createMfaPendingToken(payload: MfaPendingPayload){
    return new SignJWT(payload)
                .setProtectedHeader({alg:"HS256"})
                .setIssuedAt()
                .setExpirationTime("10m")
                .sign(key);
};

export async function verifyMfaPendingToken(token:string | undefined){
    if(!token){
        return null;
    }
    try{
        const {payload}=await jwtVerify(token,key,{algorithms:["HS256"]});
        if (payload.purpose !== "mfa"){
            return null;
        }
        return payload as MfaPendingPayload;
    }catch{
        return null;
    }
}

