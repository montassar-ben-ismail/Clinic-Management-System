import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { createSession, deleteMfaPendingSession, getMfaPendingSession } from "@/lib/session";
import { verifyTotpCode } from "@/lib/totp";
import { logAudit } from "@/lib/audit";

//un code TOTP a 6 chiffres (1 million de possibilités) : sans limite, il pourrait être deviné
//pendant les 10 minutes de validité du cookie. On compte les échecs récents dans le journal d'audit.
const MAX_FAILURES = 5;
const WINDOW_MS = 15 * 60_000;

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

    const recentFailures = await prisma.auditLog.count({
        where:{action:"auth.mfa_failed",actorId:user.id,createdAt:{gt:new Date(Date.now() - WINDOW_MS)}},
    });
    if(recentFailures >= MAX_FAILURES){
        return NextResponse.json(
            {error:"Trop de tentatives. Réessayez dans quelques minutes."},
            {status:429}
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
        await logAudit({action:"auth.mfa_failed",actor:{id:user.id,email:user.email}});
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
    await createSession(user);
    await logAudit({action:"auth.login",actor:{id:user.id,email:user.email},metadata:{mfa:true}});
    return NextResponse.json({
        success:true,
        user:{
            id:user.id,
            name:user.name,
            email:user.email
        }
    });
}
