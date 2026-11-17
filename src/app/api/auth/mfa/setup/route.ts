import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getMfaPendingSession } from "@/lib/session";
import { createTotpUri,generateTotpSecret } from "@/lib/totp";

export async function POST(){
    const pendingSession=await getMfaPendingSession();
    if(!pendingSession){
        return NextResponse.json(
            {error:"Session MFA expiré"},{status:401}
        );
    }
    const user=await prisma.user.findUnique({
        where: { id: pendingSession.userId}
    });

    if (!user){
        return NextResponse.json(
            {error:"Utilisateur introuvable"},{status:404}
        );
    }
    if (user.totpSecret){
        return NextResponse.json(
            {error:"TOTP déja configuré"},{status:409}
        );
    }
    const secret=generateTotpSecret();
    await prisma.user.update({
        where: {id:user.id},
        data:{totpPendingSecret:secret}
    });

    const uri = createTotpUri(user.email,secret);
    return NextResponse.json({
        uri,
        secret
    });
}