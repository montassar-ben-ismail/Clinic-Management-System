import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { authorize } from "@/lib/authz";
import { logAudit } from "@/lib/audit";

//DELETE /api/waitlist/:id : retirer un patient de la liste d'attente
export async function DELETE(_request:Request,ctx:RouteContext<"/api/waitlist/[id]">){
    const auth = await authorize("appointments","write");
    if(!auth.ok) return auth.response;
    const clinicId = auth.user.clinicId;
    const { id } = await ctx.params;

    const entry = clinicId
        ? await prisma.waitlistEntry.findFirst({where:{id,clinicId,status:{in:["WAITING","OFFERED"]}},select:{patientId:true}})
        : null;
    if(!clinicId || !entry){
        return NextResponse.json({error:"Entrée introuvable"},{status:404});
    }
    await prisma.waitlistEntry.update({where:{id},data:{status:"CANCELLED"}});
    await logAudit({
        action:"waitlist.remove",
        actor:{id:auth.user.id,email:auth.user.email},
        clinicId,
        targetType:"Patient",
        targetId:entry.patientId,
        metadata:{waitlistEntryId:id},
    });
    return NextResponse.json({ok:true});
}
