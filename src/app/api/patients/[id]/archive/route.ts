import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { authorize } from "@/lib/authz";
import { logAudit } from "@/lib/audit";
import { findPatientRef } from "@/lib/patients";

const archiveSchema = z.object({ archived: z.boolean() });

//POST /api/patients/:id/archive  {archived:true|false}
//Archivage LOGIQUE : la fiche est masquée des listes mais conservée
//(obligations de conservation du dossier ; l'effacement/anonymisation
//relève d'une fonction dédiée et plus restreinte).
export async function POST(request:Request,ctx:RouteContext<"/api/patients/[id]/archive">){
    const auth = await authorize("patients","write");
    if(!auth.ok) return auth.response;
    const clinicId = auth.user.clinicId;

    const { id } = await ctx.params;
    const body = await request.json().catch(()=>null);
    const result = archiveSchema.safeParse(body);
    if(!result.success){
        return NextResponse.json({error:"Requête invalide"},{status:400});
    }
    const { archived } = result.data;

    const patient = clinicId ? await findPatientRef(clinicId,id) : null;
    if(!clinicId || !patient){
        return NextResponse.json({error:"Patient introuvable"},{status:404});
    }
    //un patient anonymisé reste archivé définitivement
    if(patient.anonymizedAt){
        return NextResponse.json({error:"Ce patient est anonymisé"},{status:409});
    }
    await prisma.patient.updateMany({
        where:{id,clinicId},
        data:{archivedAt:archived ? new Date() : null},
    });
    await logAudit({
        action:archived ? "patient.archive" : "patient.restore",
        actor:{id:auth.user.id,email:auth.user.email},
        clinicId,
        targetType:"Patient",
        targetId:id,
    });
    return NextResponse.json({ok:true});
}
