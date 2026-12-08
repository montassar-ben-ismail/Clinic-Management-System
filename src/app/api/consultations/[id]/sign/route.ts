import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { authorize } from "@/lib/authz";
import { logAudit } from "@/lib/audit";
import { EncryptionKeyError } from "@/lib/crypto";
import { readJsonLimited } from "@/lib/http";
import { completenessError } from "@/lib/consultation-content";
import { decryptContent, isAuthor, signConsultation } from "@/lib/consultations";

const bodySchema = z.object({ password: z.string().min(1).max(200) });

const MAX_FAILURES = 5;
const WINDOW_MS = 15 * 60_000;

//POST /api/consultations/:id/sign  {password}
//Signe et VERROUILLE la consultation. Il faut ressaisir son mot de passe : on s'assure
//que c'est bien le praticien (et non une session laissée ouverte) qui engage sa signature.
export async function POST(request:Request,ctx:RouteContext<"/api/consultations/[id]/sign">){
    const auth = await authorize("consultations","write");
    if(!auth.ok) return auth.response;
    const clinicId = auth.user.clinicId;
    const { id } = await ctx.params;

    const row = clinicId
        ? await prisma.consultation.findFirst({where:{id,clinicId}})
        : null;
    if(!clinicId || !row || !isAuthor(auth.user,row.authorId)){
        return NextResponse.json({error:"Consultation introuvable"},{status:404});
    }
    if(row.status !== "DRAFT"){
        return NextResponse.json({error:"Cette consultation est déjà signée"},{status:409});
    }
    const body = bodySchema.safeParse(await readJsonLimited(request,2_000));
    if(!body.success){
        return NextResponse.json({error:"Mot de passe requis pour signer"},{status:400});
    }

    //limite les essais : 5 échecs en 15 minutes -> blocage (compté dans le journal d'audit)
    const failures = await prisma.auditLog.count({
        where:{action:"consultation.sign_failed",actorId:auth.user.id,createdAt:{gt:new Date(Date.now() - WINDOW_MS)}},
    });
    if(failures >= MAX_FAILURES){
        return NextResponse.json(
            {error:"Trop de tentatives. Réessayez dans quelques minutes."},{status:429}
        );
    }
    const account = await prisma.user.findUnique({where:{id:auth.user.id},select:{passwordHash:true}});
    const passwordOk = account ? await bcrypt.compare(body.data.password,account.passwordHash) : false;
    if(!passwordOk){
        await logAudit({
            action:"consultation.sign_failed",
            actor:{id:auth.user.id,email:auth.user.email},
            clinicId,
            targetType:"Patient",
            targetId:row.patientId,
        });
        return NextResponse.json({error:"Mot de passe incorrect"},{status:403});
    }

    //on signe ce qui est RÉELLEMENT enregistré (relu et déchiffré), jamais ce que le client enverrait
    let content;
    try{
        content = decryptContent(row.content,{clinicId,patientId:row.patientId,consultationId:id});
    }catch(error){
        if(error instanceof EncryptionKeyError){
            console.error("Chiffrement des consultations non configuré :",error.message);
            return NextResponse.json(
                {error:"Le stockage des consultations n'est pas configuré sur ce serveur"},{status:503}
            );
        }
        console.error("Consultation illisible :",id);
        return NextResponse.json({error:"Consultation illisible : signature impossible"},{status:500});
    }
    const incomplete = completenessError(content);
    if(incomplete){
        return NextResponse.json({error:incomplete},{status:400});
    }

    const signedAt = new Date();
    const signature = signConsultation({
        consultationId:id,clinicId,patientId:row.patientId,authorId:row.authorId,signedAt,content,
    });
    //brouillon -> signé, en une seule écriture conditionnelle (deux signatures simultanées : une seule passe)
    const updated = await prisma.consultation.updateMany({
        where:{id,clinicId,authorId:auth.user.id,status:"DRAFT"},
        data:{status:"SIGNED",signedAt,signature},
    });
    if(updated.count !== 1){
        return NextResponse.json({error:"Cette consultation est déjà signée"},{status:409});
    }

    //le rendez-vous associé passe à « Terminé » (s'il est confirmé et déjà commencé)
    if(row.appointmentId){
        await prisma.appointment.updateMany({
            where:{id:row.appointmentId,clinicId,status:"CONFIRMED",startsAt:{lte:signedAt}},
            data:{status:"COMPLETED"},
        });
    }
    await logAudit({
        action:"consultation.sign",
        actor:{id:auth.user.id,email:auth.user.email},
        clinicId,
        targetType:"Patient",
        targetId:row.patientId,
        metadata:{consultationId:id},
    });
    return NextResponse.json({ok:true,signedAt:signedAt.toISOString()});
}
