import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { authorize } from "@/lib/authz";
import { logAudit } from "@/lib/audit";

//DELETE /api/invitations/:id : révoquer une invitation en attente (admin)
export async function DELETE(_request:Request,ctx:RouteContext<"/api/invitations/[id]">){
    const auth = await authorize("team","write");
    if(!auth.ok) return auth.response;

    const { id } = await ctx.params;
    //l'invitation doit appartenir au cabinet de l'admin
    const deleted = await prisma.invitation.deleteMany({
        where:{id,clinicId:auth.user.clinicId ?? "__none__",acceptedAt:null},
    });
    if(deleted.count !== 1){
        return NextResponse.json({error:"Invitation introuvable"},{status:404});
    }
    await logAudit({
        action:"team.invite_revoke",
        actor:{id:auth.user.id,email:auth.user.email},
        clinicId:auth.user.clinicId,
        targetType:"Invitation",
        targetId:id,
    });
    return NextResponse.json({ok:true});
}
