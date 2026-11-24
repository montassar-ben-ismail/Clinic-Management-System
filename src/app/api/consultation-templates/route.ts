import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { authorize } from "@/lib/authz";
import { logAudit } from "@/lib/audit";
import { readJsonLimited } from "@/lib/http";
import { templateSchema } from "@/lib/consultation-templates";

const select = {
    id:true,name:true,specialty:true,observations:true,followUp:true,services:true,customFields:true,active:true,
} as const;

//GET /api/consultation-templates : modèles du cabinet (praticiens et administrateurs)
export async function GET(){
    const auth = await authorize("consultations","write");
    if(!auth.ok) return auth.response;
    if(!auth.user.clinicId){
        return NextResponse.json({templates:[]});
    }
    const templates = await prisma.consultationTemplate.findMany({
        where:{clinicId:auth.user.clinicId},
        orderBy:[{active:"desc"},{name:"asc"}],
        select,
    });
    return NextResponse.json({templates});
}

//POST /api/consultation-templates : créer un modèle.
//Un modèle est de la STRUCTURE (titres, actes, libellés) : jamais de donnée de patient.
export async function POST(request:Request){
    const auth = await authorize("consultations","write");
    if(!auth.ok) return auth.response;
    const clinicId = auth.user.clinicId;
    if(!clinicId){
        return NextResponse.json({error:"Aucun cabinet actif"},{status:400});
    }
    const parsed = templateSchema.safeParse(await readJsonLimited(request,100_000));
    if(!parsed.success){
        return NextResponse.json({error:parsed.error.issues[0].message},{status:400});
    }
    const { active, ...data } = parsed.data;
    void active;
    const template = await prisma.consultationTemplate.create({
        data:{...data,clinicId,createdById:auth.user.id},
        select,
    });
    await logAudit({
        action:"template.create",
        actor:{id:auth.user.id,email:auth.user.email},
        clinicId,
        targetType:"ConsultationTemplate",
        targetId:template.id,
    });
    return NextResponse.json({template},{status:201});
}
