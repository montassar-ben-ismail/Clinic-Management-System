import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { createSession,deleteMfaPendingSession,getMfaPendingSession } from "@/lib/session";
import { verifyTotpCode } from "@/lib/totp";

export async function POST(request:Request){
    const pendingSession = await getMfaPendingSession();
    if(!pendingSession){
        return NextResponse.json(
            {error:"Session MFA expiré"},{status:401}
        );
    }

    const body=await request.json().catch(()=>null);

    const code=typeof body?.code=="string"?body.code.trim():"";

    if(!/^\d{6}$/.test(code)){
        return NextResponse.json(
            {error:"Le code doit contenir 6 chiffres"},
            {status:400}
        );
    }
    const user=await prisma.user.findUnique({
        where:{id:pendingSession.userId}
    });
    if(!user){
        return NextResponse.json(
            {error:"Utilisateur introuvable"},{status:404}
        );
    }
    const secret=user.totpPendingSecret??user.totpSecret;
    if(!secret){
        return NextResponse.json(
            {error:"Configuration TOTP obligatoire"},{status:400}
        );
    }

    const valid = await verifyTotpCode(code,secret);
    if(!valid){
        return NextResponse.json(
            {error:"code TOTP incorrect"},{status:401}
        );
    }
    const now=new Date();
    await prisma.user.update({
        where:{id:user.id},
        data:{
            totpSecret:secret,
            totpPendingSecret:null,
            lastMfaVerifiedAt:now,
            lastLoginAt:now

        }
    });
    await deleteMfaPendingSession();
    await createSession(user.id);
    return NextResponse.json({
        success:true,
        user:{
            id:user.id,
            name:user.name,
            email:user.email,
            role:user.role
        }
    });



}