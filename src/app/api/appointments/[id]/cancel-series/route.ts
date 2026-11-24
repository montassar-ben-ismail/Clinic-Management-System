import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { authorize } from "@/lib/authz";
import { logAudit } from "@/lib/audit";

//POST /api/appointments/:id/cancel-series
//Annule ce rendez-vous ET toutes les occurrences suivantes de sa série
//(seulement celles « à confirmer » ou « confirmées » : l'historique reste intact).
export async function POST(_request:Request,ctx:RouteContext<"/api/appointments/[id]/cancel-series">){
    const auth = await authorize("appointments","write");
    if(!auth.ok) return auth.response;
    const clinicId = auth.user.clinicId;
    const { id } = await ctx.params;

    const appointment = clinicId
        ? await prisma.appointment.findFirst({
            where:{id,clinicId},
            select:{seriesId:true,startsAt:true,patientId:true},
        })
        : null;
    if(!clinicId || !appointment){
        return NextResponse.json({error:"Rendez-vous introuvable"},{status:404});
    }
    if(!appointment.seriesId){
        return NextResponse.json({error:"Ce rendez-vous ne fait pas partie d'une série"},{status:409});
    }
    const cancelled = await prisma.appointment.updateMany({
        where:{
            clinicId,
            seriesId:appointment.seriesId,
            startsAt:{gte:appointment.startsAt},
            status:{in:["REQUESTED","CONFIRMED"]},
        },
        data:{status:"CANCELLED"},
    });
    await logAudit({
        action:"appointment.series_cancel",
        actor:{id:auth.user.id,email:auth.user.email},
        clinicId,
        targetType:"Patient",
        targetId:appointment.patientId,
        metadata:{seriesId:appointment.seriesId,cancelled:cancelled.count},
    });
    return NextResponse.json({cancelled:cancelled.count});
}
