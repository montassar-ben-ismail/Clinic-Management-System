import { generateSecret,generateURI,verify } from "otplib";


const ISSUER="Clinic Management System";

export function generateTotpSecret() : string {
    return generateSecret();
}

export function createTotpUri(email:string,secret:string):string{
    return generateURI({
        issuer:ISSUER,
        label:email,
        secret
    });
}

export async function verifyTotpCode(code:string,secret:string):Promise<boolean>{
    const result = await verify({
        token:code,
        secret
    });
    return result.valid;
}