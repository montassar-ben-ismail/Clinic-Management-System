import { NextResponse } from "next/server";
import { randomUUID } from "crypto";
import { prisma } from "@/lib/prisma";
import { authorize } from "@/lib/authz";
import { logAudit } from "@/lib/audit";
import { EncryptionKeyError } from "@/lib/crypto";
import { EMPTY_CONTENT } from "@/lib/consultation-content";
import { encryptContent } from "@/lib/consultations";

//POST /api/appointments/:id/consultation
//Ouvre le compte rendu de ce rendez-vous (le crée en BROUILLON s'il n'existe pas encore).
//Seul le praticien du rendez-vous peut l'ouvrir : c'est lui l'auteur du dossier.
export async function POST(_request:Request,ctx:RouteContext<"/api/appointments/[id]/consultation">){
    const auth = await authorize("consultations","write");
    if(!auth.ok) return auth.response;
    const clinicId = auth.user.clinicId;
    const { id } = await ctx.params;

    const appointment = clinicId
        ? await prisma.appointment.findFirst({
            where:{id,clinicId},
            select:{id:true,patientId:true,practitionerId:true,status:true},
        })
        : null;
    if(!clinicId || !appointment){
        return NextResponse.json({error:"Rendez-vous introuvable"},{status:404});
    }
    if(appointment.practitionerId !== auth.user.id){
        return NextResponse.json(
            {error:"Seul le praticien de ce rendez-vous peut ouvrir la consultation"},{status:403}
        );
    }

    //déjà ouverte : on renvoie simplement vers elle
    const existing = await prisma.consultation.findFirst({where:{appointmentId:id,clinicId},select:{id:true}});
    if(existing){
        return NextResponse.json({id:existing.id,existing:true});
    }
    if(appointment.status !== "CONFIRMED" && appointment.status !== "COMPLETED"){
        return NextResponse.json(
            {error:"Le rendez-vous doit être confirmé pour ouvrir une consultation"},{status:409}
        );
    }
    const patient = await prisma.patient.findFirst({
        where:{id:appointment.patientId,clinicId,anonymizedAt:null},
        select:{id:true},
    });
    if(!patient){
        return NextResponse.json({error:"Patient introuvable ou anonymisé"},{status:409});
    }

    //l'identifiant est choisi AVANT : il fait partie des données liées au chiffrement
    const consultationId = randomUUID();
    let content: Buffer;
    try{
        content = encryptContent(EMPTY_CONTENT,{clinicId,patientId:appointment.patientId,consultationId});
    }catch(error){
        if(error instanceof EncryptionKeyError){
            console.error("Chiffrement des consultations non configuré :",error.message);
            return NextResponse.json(
                {error:"Le stockage des consultations n'est pas configuré sur ce serveur"},{status:503}
            );
        }
        throw error;
    }
    try{
        await prisma.consultation.create({
            data:{
                id:consultationId,
                clinicId,
                patientId:appointment.patientId,
                appointmentId:id,
                authorId:auth.user.id,
                content:new Uint8Array(content),
            },
        });
    }catch(error){
        //deux clics simultanés : la contrainte d'unicité du rendez-vous a déjà fait son travail
        if(typeof error === "object" && error !== null && "code" in error && error.code === "P2002"){
            const raced = await prisma.consultation.findFirst({where:{appointmentId:id,clinicId},select:{id:true}});
            if(raced) return NextResponse.json({id:raced.id,existing:true});
        }
        throw error;
    }
    await logAudit({
        action:"consultation.open",
        actor:{id:auth.user.id,email:auth.user.email},
        clinicId,
        targetType:"Patient",
        targetId:appointment.patientId,
        metadata:{consultationId},
    });
    return NextResponse.json({id:consultationId},{status:201});
}
