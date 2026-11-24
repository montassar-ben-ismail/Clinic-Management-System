import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { authorize } from "@/lib/authz";
import { logAudit } from "@/lib/audit";
import { patientSchema, phoneKeyOf } from "@/lib/validations";
import { findDuplicates, patientSelect } from "@/lib/patients";
import { searchPatients } from "@/lib/patient-search";

//GET /api/patients?q=&tag=&statut=actifs|archives|tous&page=1
export async function GET(request:Request){
    const auth = await authorize("patients","read");
    if(!auth.ok) return auth.response;
    if(!auth.user.clinicId){
        return NextResponse.json({patients:[],total:0,page:1,pageSize:20});
    }
    const params = new URL(request.url).searchParams;
    const result = await searchPatients(auth.user.clinicId,{
        q:params.get("q") ?? undefined,
        tag:params.get("tag") ?? undefined,
        statut:params.get("statut") ?? undefined,
        page:Number(params.get("page")) || 1,
    });
    return NextResponse.json(result);
}

//POST /api/patients : créer un patient dans le cabinet ACTIF.
//Si des doublons probables existent, on répond 409 avec la liste ;
//le client peut renvoyer la requête avec "force": true pour confirmer.
export async function POST(request:Request){
    const auth = await authorize("patients","write");
    if(!auth.ok) return auth.response;
    const clinicId = auth.user.clinicId;
    if(!clinicId){
        return NextResponse.json({error:"Aucun cabinet actif"},{status:400});
    }

    const body = await request.json().catch(()=>null);
    const result = patientSchema.safeParse(body);
    if(!result.success){
        return NextResponse.json({error:result.error.issues[0].message},{status:400});
    }
    const data = result.data;
    const phoneKey = phoneKeyOf(data.phone);

    if(body?.force !== true){
        const duplicates = await findDuplicates(clinicId,{...data,phoneKey});
        if(duplicates.length > 0){
            return NextResponse.json(
                {error:"Des patients similaires existent déjà",duplicates},
                {status:409}
            );
        }
    }

    const patient = await prisma.patient.create({
        data:{...data,phoneKey,clinicId},
        select:patientSelect,
    });
    //journal : l'identifiant seulement, jamais le nom ni les coordonnées
    await logAudit({
        action:"patient.create",
        actor:{id:auth.user.id,email:auth.user.email},
        clinicId,
        targetType:"Patient",
        targetId:patient.id,
    });
    return NextResponse.json({patient},{status:201});
}
