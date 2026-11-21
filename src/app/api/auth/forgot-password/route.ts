import { NextResponse } from "next/server";
import { createHash,randomInt } from "crypto";
import { Resend } from "resend";
import { prisma } from "@/lib/prisma";

function hashCode(code: string){
    return createHash("sha256").update(code).digest("hex");
}

export async function POST(request:Request){
    const body = await request.json().catch(()=>null);

    const email= typeof body?.email ==="string"?body.email.trim().toLowerCase():"";

    if(!email || !email.includes("@")){
        return NextResponse.json(
            {error:"Adresse email invalide"},{status:400}
        );
    }

    const user = await prisma.user.findUnique({
        where:{email},
    });

    //ne pas relever si l'adresse existe dans la base
    if(!user){
        return NextResponse.json(
            {message:"Si cette adresse existe , un code a été envoyé"}
        );
    }

    //generer le code 
    const code = randomInt(100000,1000000).toString();

    await prisma.passwordResetCode.deleteMany({
        where: {
            email,
        },
});

    await prisma.passwordResetCode.create({
        data:{
            email,
            codeHash:hashCode(code),
            expireAt: new Date(Date.now()+10*60*1000),
        }
    });
    const resend=new Resend(process.env.RESEND_API_KEY);

    const { error } = await resend.emails.send({
        from: process.env.MAIL_FROM ?? "onboarding@resend.dev",
        to: email,
        subject: "Code de réinitialisation du mot de passe",
        html: `
            <h2>Réinitialisation du mot de passe</h2>
            <p>Votre code de vérification est :</p>
            <h1>${code}</h1>
            <p>Ce code expire dans 10 minutes.</p>`,
    });
    if(error){
        console.log("Erreur Resend :",error);
        await prisma.passwordResetCode.deleteMany({
            where : {email},
        });
        return NextResponse.json(
            {error:"Impossible d'envoyer l'email"},{status:500}
        );
    }
    return NextResponse.json({
        message:"Si cette adresse existe , un code a été envoyé"
    })
}