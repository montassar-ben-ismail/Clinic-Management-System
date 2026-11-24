import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { authorize } from "@/lib/authz";
import { logAudit } from "@/lib/audit";
import { consultationTypeSchema } from "@/lib/schedule-validations";

//GET /api/consultation-types : types du cabinet actif (actifs et désactivés)
export async function GET(){
    const auth = await authorize("appointments","read");
    if(!auth.ok) return auth.response;
    if(!auth.user.clinicId){
        return NextResponse.json({types:[]});
    }
    const types = await prisma.consultationType.findMany({
        where:{clinicId:auth.user.clinicId},
        orderBy:[{active:"desc"},{name:"asc"}],
        select:{id:true,name:true,durationMinutes:true,priceMinor:true,active:true},
    });
    return NextResponse.json({types});
}

//POST /api/consultation-types : créer un type (administrateur)
export async function POST(request:Request){
    const auth = await authorize("clinic","write");
    if(!auth.ok) return auth.response;
    const clinicId = auth.user.clinicId;
    if(!clinicId){
        return NextResponse.json({error:"Aucun cabinet actif"},{status:400});
    }
    const body = await request.json().catch(()=>null);
    const result = consultationTypeSchema.safeParse(body);
    if(!result.success){
        return NextResponse.json({error:result.error.issues[0].message},{status:400});
    }
    const { name, durationMinutes, price } = result.data;
    const type = await prisma.consultationType.create({
        data:{clinicId,name,durationMinutes,priceMinor:price},
        select:{id:true,name:true,durationMinutes:true,priceMinor:true,active:true},
    });
    await logAudit({
        action:"schedule.type_create",
        actor:{id:auth.user.id,email:auth.user.email},
        clinicId,
        targetType:"ConsultationType",
        targetId:type.id,
    });
    return NextResponse.json({type},{status:201});
}
