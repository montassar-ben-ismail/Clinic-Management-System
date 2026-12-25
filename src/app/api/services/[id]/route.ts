import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { authorize } from "@/lib/authz";
import { logAudit } from "@/lib/audit";
import { readJsonLimited } from "@/lib/http";
import { serviceSchema } from "@/lib/billing-validations";

//PATCH /api/services/:id : modifier le tarif ou désactiver (administrateur).
//Les documents déjà créés gardent leurs montants : les lignes sont des COPIES, pas des liens vivants.
export async function PATCH(request:Request,ctx:RouteContext<"/api/services/[id]">){
    const auth = await authorize("clinic","write");
    if(!auth.ok) return auth.response;
    const clinicId = auth.user.clinicId;
    const { id } = await ctx.params;

    const parsed = serviceSchema.safeParse(await readJsonLimited(request,10_000));
    if(!parsed.success){
        return NextResponse.json({error:parsed.error.issues[0].message},{status:400});
    }
    const { name, code, price, taxPercent, active } = parsed.data;
    const updated = clinicId
        ? await prisma.service.updateMany({
            where:{id,clinicId},
            data:{name,code,priceMinor:price,taxRateBp:taxPercent,...(active === undefined ? {} : {active})},
        })
        : {count:0};
    if(updated.count !== 1){
        return NextResponse.json({error:"Prestation introuvable"},{status:404});
    }
    await logAudit({
        action:"service.update",
        actor:{id:auth.user.id,email:auth.user.email},
        clinicId,
        targetType:"Service",
        targetId:id,
    });
    return NextResponse.json({ok:true});
}
