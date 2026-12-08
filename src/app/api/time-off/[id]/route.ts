import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { authorize } from "@/lib/authz";
import { logAudit } from "@/lib/audit";
import { canManageSchedule } from "@/lib/appointments";

//DELETE /api/time-off/:id
export async function DELETE(_request:Request,ctx:RouteContext<"/api/time-off/[id]">){
    const auth = await authorize("appointments","read");
    if(!auth.ok) return auth.response;
    const clinicId = auth.user.clinicId;
    const { id } = await ctx.params;

    const timeOff = clinicId
        ? await prisma.timeOff.findFirst({where:{id,clinicId},select:{id:true,practitionerId:true}})
        : null;
    if(!clinicId || !timeOff){
        return NextResponse.json({error:"Introuvable"},{status:404});
    }
    //fermeture du cabinet : administrateur ; congé : administrateur ou praticien concerné
    const allowed = timeOff.practitionerId === null
        ? auth.user.role === "ADMIN"
        : canManageSchedule(auth.user,timeOff.practitionerId);
    if(!allowed){
        return NextResponse.json({error:"Action non autorisée pour votre rôle"},{status:403});
    }
    await prisma.timeOff.delete({where:{id}});
    await logAudit({
        action:"schedule.timeoff_delete",
        actor:{id:auth.user.id,email:auth.user.email},
        clinicId,
        targetType:"TimeOff",
        targetId:id,
    });
    return NextResponse.json({ok:true});
}
