import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { authorize } from "@/lib/authz";
import { logAudit } from "@/lib/audit";
import { patientSchema, phoneKeyOf } from "@/lib/validations";
import { findDuplicates, findPatientRef, patientSelect } from "@/lib/patients";

const NOT_FOUND = "Patient introuvable";

//GET /api/patients/:id
export async function GET(_request:Request,ctx:RouteContext<"/api/patients/[id]">){
    const auth = await authorize("patients","read");
    if(!auth.ok) return auth.response;

    const { id } = await ctx.params;
    //le filtre clinicId empêche de lire le patient d'un AUTRE cabinet (404, pas 403)
    const patient = auth.user.clinicId
        ? await prisma.patient.findFirst({where:{id,clinicId:auth.user.clinicId},select:patientSelect})
        : null;
    if(!patient){
        return NextResponse.json({error:NOT_FOUND},{status:404});
    }
    return NextResponse.json({patient});
}

//PATCH /api/patients/:id : modifier la fiche (le formulaire envoie tous les champs)
export async function PATCH(request:Request,ctx:RouteContext<"/api/patients/[id]">){
    const auth = await authorize("patients","write");
    if(!auth.ok) return auth.response;
    const clinicId = auth.user.clinicId;

    const { id } = await ctx.params;
    const existing = clinicId ? await findPatientRef(clinicId,id) : null;
    if(!clinicId || !existing){
        return NextResponse.json({error:NOT_FOUND},{status:404});
    }
    if(existing.anonymizedAt){
        return NextResponse.json({error:"Ce patient est anonymisé : sa fiche n'est plus modifiable"},{status:409});
    }

    const body = await request.json().catch(()=>null);
    const result = patientSchema.safeParse(body);
    if(!result.success){
        return NextResponse.json({error:result.error.issues[0].message},{status:400});
    }
    const data = result.data;
    const phoneKey = phoneKeyOf(data.phone);

    if(body?.force !== true){
        const duplicates = await findDuplicates(clinicId,{...data,phoneKey},id);
        if(duplicates.length > 0){
            return NextResponse.json(
                {error:"Des patients similaires existent déjà",duplicates},
                {status:409}
            );
        }
    }

    //updateMany avec clinicId : double garde-fou d'isolation entre cabinets
    await prisma.patient.updateMany({where:{id,clinicId},data:{...data,phoneKey}});
    const patient = await prisma.patient.findFirst({where:{id,clinicId},select:patientSelect});
    await logAudit({
        action:"patient.update",
        actor:{id:auth.user.id,email:auth.user.email},
        clinicId,
        targetType:"Patient",
        targetId:id,
    });
    return NextResponse.json({patient});
}
