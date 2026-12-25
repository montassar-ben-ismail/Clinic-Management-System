import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { authorize } from "@/lib/authz";
import { updateRoleSchema } from "@/lib/validations";
import { logAudit } from "@/lib/audit";

//PATCH /api/team/:id : changer le rôle d'un membre du cabinet actif (admin)
export async function PATCH(request:Request,ctx:RouteContext<"/api/team/[id]">){
    const auth = await authorize("team","write");
    if(!auth.ok) return auth.response;

    const { id } = await ctx.params;
    const clinicId = auth.user.clinicId;

    //on ne peut pas changer son propre rôle : cela garantit qu'il reste
    //toujours au moins un administrateur dans le cabinet
    if(id === auth.user.id){
        return NextResponse.json(
            {error:"Vous ne pouvez pas modifier votre propre rôle"},{status:400}
        );
    }
    const body = await request.json().catch(()=>null);
    const result = updateRoleSchema.safeParse(body);
    if(!result.success){
        return NextResponse.json({error:result.error.issues[0].message},{status:400});
    }
    //la cible doit être membre du MÊME cabinet (sinon 404, on ne révèle rien)
    const membership = clinicId
        ? await prisma.membership.findUnique({
            where:{userId_clinicId:{userId:id,clinicId}},
            select:{id:true,role:true},
        })
        : null;
    if(!membership){
        return NextResponse.json({error:"Membre introuvable"},{status:404});
    }
    await prisma.membership.update({
        where:{id:membership.id},
        data:{role:result.data.role},
    });
    await logAudit({
        action:"team.role_change",
        actor:{id:auth.user.id,email:auth.user.email},
        clinicId,
        targetType:"User",
        targetId:id,
        metadata:{from:membership.role,to:result.data.role},
    });
    return NextResponse.json({ok:true});
}
