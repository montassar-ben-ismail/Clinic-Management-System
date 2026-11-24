import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { authorize } from "@/lib/authz";
import { logAudit } from "@/lib/audit";
import { EncryptionKeyError } from "@/lib/crypto";
import { readJsonLimited } from "@/lib/http";
import { parseContent } from "@/lib/consultation-content";
import { encryptContent, isAuthor } from "@/lib/consultations";

const LOCKED = "Cette consultation est signée et verrouillée : ajoutez un addendum pour la compléter";

//PUT /api/consultations/:id : enregistrer le BROUILLON (auteur seulement)
export async function PUT(request:Request,ctx:RouteContext<"/api/consultations/[id]">){
    const auth = await authorize("consultations","write");
    if(!auth.ok) return auth.response;
    const clinicId = auth.user.clinicId;
    const { id } = await ctx.params;

    const row = clinicId
        ? await prisma.consultation.findFirst({where:{id,clinicId},select:{patientId:true,authorId:true,status:true}})
        : null;
    //même réponse si elle n'existe pas ou si on n'a pas le droit : on ne révèle pas son existence
    if(!clinicId || !row || !isAuthor(auth.user,row.authorId)){
        return NextResponse.json({error:"Consultation introuvable"},{status:404});
    }
    if(row.status !== "DRAFT"){
        return NextResponse.json({error:LOCKED},{status:409});
    }

    const parsed = parseContent(await readJsonLimited(request,100_000));
    if(!parsed.ok){
        return NextResponse.json({error:parsed.error},{status:400});
    }
    let content: Buffer;
    try{
        content = encryptContent(parsed.content,{clinicId,patientId:row.patientId,consultationId:id});
    }catch(error){
        if(error instanceof EncryptionKeyError){
            console.error("Chiffrement des consultations non configuré :",error.message);
            return NextResponse.json(
                {error:"Le stockage des consultations n'est pas configuré sur ce serveur"},{status:503}
            );
        }
        throw error;
    }
    //"status:DRAFT" dans le where : si elle vient d'être signée dans un autre onglet, rien n'est écrit
    //(et le trigger PostgreSQL refuserait de toute façon)
    const updated = await prisma.consultation.updateMany({
        where:{id,clinicId,authorId:auth.user.id,status:"DRAFT"},
        data:{content:new Uint8Array(content)},
    });
    if(updated.count !== 1){
        return NextResponse.json({error:LOCKED},{status:409});
    }
    return NextResponse.json({ok:true,savedAt:new Date().toISOString()});
}

//DELETE /api/consultations/:id : supprimer un BROUILLON (auteur seulement).
//Une consultation signée ne peut jamais être supprimée (trigger de la base).
export async function DELETE(_request:Request,ctx:RouteContext<"/api/consultations/[id]">){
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
    if(row.status !== "DRAFT"){
        return NextResponse.json({error:"Une consultation signée ne peut pas être supprimée"},{status:409});
    }
    const deleted = await prisma.consultation.deleteMany({
        where:{id,clinicId,authorId:auth.user.id,status:"DRAFT"},
    });
    if(deleted.count !== 1){
        return NextResponse.json({error:"Une consultation signée ne peut pas être supprimée"},{status:409});
    }
    await logAudit({
        action:"consultation.delete",
        actor:{id:auth.user.id,email:auth.user.email},
        clinicId,
        targetType:"Patient",
        targetId:row.patientId,
        metadata:{consultationId:id},
    });
    return NextResponse.json({ok:true});
}
