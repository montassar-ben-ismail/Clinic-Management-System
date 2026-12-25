import { NextResponse } from "next/server";
import { randomUUID } from "crypto";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { authorize } from "@/lib/authz";
import { logAudit } from "@/lib/audit";
import { EncryptionKeyError } from "@/lib/crypto";
import { readJsonLimited } from "@/lib/http";
import { LIMITS } from "@/lib/consultation-content";
import { encryptAddendum, isAuthor } from "@/lib/consultations";

const bodySchema = z.object({
    text: z.string().trim().min(3, "L'addendum est trop court").max(LIMITS.addendum, `Addendum trop long (${LIMITS.addendum} caractères maximum)`),
});

//POST /api/consultations/:id/addenda  {text}
//Complète ou corrige une consultation SIGNÉE sans toucher à l'original : on AJOUTE un
//addendum daté et chiffré (jamais modifiable ni supprimable). Auteur seulement.
export async function POST(request:Request,ctx:RouteContext<"/api/consultations/[id]/addenda">){
    const auth = await authorize("consultations","write");
    if(!auth.ok) return auth.response;
    const clinicId = auth.user.clinicId;
    const { id } = await ctx.params;

    const row = clinicId
        ? await prisma.consultation.findFirst({where:{id,clinicId},select:{patientId:true,authorId:true,status:true}})
        : null;
    if(!clinicId || !row || !isAuthor(auth.user,row.authorId)){
        return NextResponse.json({error:"Consultation introuvable"},{status:404});
    }
    if(row.status !== "SIGNED"){
        return NextResponse.json(
            {error:"Un addendum se rattache à une consultation signée : modifiez directement le brouillon"},{status:409}
        );
    }
    const body = bodySchema.safeParse(await readJsonLimited(request,20_000));
    if(!body.success){
        return NextResponse.json({error:body.error.issues[0].message},{status:400});
    }

    const addendumId = randomUUID();
    let content: Buffer;
    try{
        content = encryptAddendum(body.data.text,clinicId,id,addendumId);
    }catch(error){
        if(error instanceof EncryptionKeyError){
            console.error("Chiffrement des consultations non configuré :",error.message);
            return NextResponse.json(
                {error:"Le stockage des consultations n'est pas configuré sur ce serveur"},{status:503}
            );
        }
        throw error;
    }
    await prisma.consultationAddendum.create({
        data:{id:addendumId,consultationId:id,clinicId,authorId:auth.user.id,content:new Uint8Array(content)},
    });
    await logAudit({
        action:"consultation.addendum",
        actor:{id:auth.user.id,email:auth.user.email},
        clinicId,
        targetType:"Patient",
        targetId:row.patientId,
        metadata:{consultationId:id,addendumId},
    });
    return NextResponse.json({id:addendumId},{status:201});
}
