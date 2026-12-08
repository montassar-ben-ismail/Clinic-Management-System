import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { authorize } from "@/lib/authz";
import { logAudit } from "@/lib/audit";
import { findPatientRef } from "@/lib/patients";
import { CONSENT_CHANNELS, CONSENT_METHODS } from "@/lib/consent-labels";
import { getCurrentConsents } from "@/lib/consents";

const consentSchema = z.object({
    channel: z.enum(CONSENT_CHANNELS),
    granted: z.boolean(),
    method: z.enum(CONSENT_METHODS),
});

//GET /api/patients/:id/consents : état actuel + historique récent
export async function GET(_request:Request,ctx:RouteContext<"/api/patients/[id]/consents">){
    const auth = await authorize("patients","read");
    if(!auth.ok) return auth.response;
    const clinicId = auth.user.clinicId;
    const { id } = await ctx.params;

    const patient = clinicId ? await findPatientRef(clinicId,id) : null;
    if(!clinicId || !patient){
        return NextResponse.json({error:"Patient introuvable"},{status:404});
    }
    const [current,history] = await Promise.all([
        getCurrentConsents(clinicId,id),
        prisma.consentRecord.findMany({
            where:{clinicId,patientId:id},
            orderBy:{recordedAt:"desc"},
            take:50,
            select:{id:true,channel:true,granted:true,method:true,recordedAt:true,recordedById:true},
        }),
    ]);
    return NextResponse.json({current,history});
}

//POST /api/patients/:id/consents : enregistrer un accord ou un retrait.
//On AJOUTE une ligne d'historique ; on ne modifie jamais l'existant.
export async function POST(request:Request,ctx:RouteContext<"/api/patients/[id]/consents">){
    const auth = await authorize("patients","write");
    if(!auth.ok) return auth.response;
    const clinicId = auth.user.clinicId;
    const { id } = await ctx.params;

    const patient = clinicId ? await findPatientRef(clinicId,id) : null;
    if(!clinicId || !patient){
        return NextResponse.json({error:"Patient introuvable"},{status:404});
    }
    if(patient.anonymizedAt){
        return NextResponse.json({error:"Ce patient est anonymisé"},{status:409});
    }
    const body = await request.json().catch(()=>null);
    const result = consentSchema.safeParse(body);
    if(!result.success){
        return NextResponse.json({error:"Consentement invalide"},{status:400});
    }
    await prisma.consentRecord.create({
        data:{...result.data,clinicId,patientId:id,recordedById:auth.user.id},
    });
    await logAudit({
        action:"consent.update",
        actor:{id:auth.user.id,email:auth.user.email},
        clinicId,
        targetType:"Patient",
        targetId:id,
        metadata:{channel:result.data.channel,granted:result.data.granted,method:result.data.method},
    });
    return NextResponse.json({ok:true},{status:201});
}
