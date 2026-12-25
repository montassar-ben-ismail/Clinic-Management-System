import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { authorize } from "@/lib/authz";
import { logAudit } from "@/lib/audit";
import { readJsonLimited } from "@/lib/http";
import { templateSchema } from "@/lib/consultation-templates";

//PATCH /api/consultation-templates/:id : modifier ou désactiver un modèle.
//Les comptes rendus DÉJÀ rédigés ne changent pas : un modèle n'est qu'un point de départ.
export async function PATCH(request:Request,ctx:RouteContext<"/api/consultation-templates/[id]">){
    const auth = await authorize("consultations","write");
    if(!auth.ok) return auth.response;
    const clinicId = auth.user.clinicId;
    const { id } = await ctx.params;

    const parsed = templateSchema.safeParse(await readJsonLimited(request,100_000));
    if(!parsed.success){
        return NextResponse.json({error:parsed.error.issues[0].message},{status:400});
    }
    const { active, ...data } = parsed.data;
    //le filtre clinicId empêche de modifier le modèle d'un autre cabinet
    const updated = clinicId
        ? await prisma.consultationTemplate.updateMany({
            where:{id,clinicId},
            data:{...data,...(active === undefined ? {} : {active})},
        })
        : {count:0};
    if(updated.count !== 1){
        return NextResponse.json({error:"Modèle introuvable"},{status:404});
    }
    await logAudit({
        action:"template.update",
        actor:{id:auth.user.id,email:auth.user.email},
        clinicId,
        targetType:"ConsultationTemplate",
        targetId:id,
    });
    return NextResponse.json({ok:true});
}
