import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { authorize } from "@/lib/authz";
import { logAudit } from "@/lib/audit";
import { consultationTypeSchema } from "@/lib/schedule-validations";

//PATCH /api/consultation-types/:id : modifier ou désactiver (administrateur).
//Les rendez-vous existants gardent le nom et le prix d'origine (copie à la réservation).
export async function PATCH(request:Request,ctx:RouteContext<"/api/consultation-types/[id]">){
    const auth = await authorize("clinic","write");
    if(!auth.ok) return auth.response;
    const clinicId = auth.user.clinicId;
    const { id } = await ctx.params;

    const body = await request.json().catch(()=>null);
    const result = consultationTypeSchema.safeParse(body);
    if(!result.success){
        return NextResponse.json({error:result.error.issues[0].message},{status:400});
    }
    const { name, durationMinutes, price, active } = result.data;
    //le filtre clinicId empêche de modifier le type d'un autre cabinet
    const updated = clinicId
        ? await prisma.consultationType.updateMany({
            where:{id,clinicId},
            data:{name,durationMinutes,priceMinor:price,...(active===undefined ? {} : {active})},
        })
        : {count:0};
    if(updated.count !== 1){
        return NextResponse.json({error:"Type introuvable"},{status:404});
    }
    await logAudit({
        action:"schedule.type_update",
        actor:{id:auth.user.id,email:auth.user.email},
        clinicId,
        targetType:"ConsultationType",
        targetId:id,
    });
    return NextResponse.json({ok:true});
}
