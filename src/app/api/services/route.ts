import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { authorize } from "@/lib/authz";
import { logAudit } from "@/lib/audit";
import { readJsonLimited } from "@/lib/http";
import { serviceSchema } from "@/lib/billing-validations";

const select = { id: true, name: true, code: true, priceMinor: true, taxRateBp: true, active: true } as const;

//GET /api/services : catalogue de prestations du cabinet (lecture : tous les rôles de facturation)
export async function GET(){
    const auth = await authorize("billing","read");
    if(!auth.ok) return auth.response;
    if(!auth.user.clinicId){
        return NextResponse.json({services:[]});
    }
    const services = await prisma.service.findMany({
        where:{clinicId:auth.user.clinicId},
        orderBy:[{active:"desc"},{name:"asc"}],
        select,
    });
    return NextResponse.json({services});
}

//POST /api/services : ajouter une prestation (les TARIFS sont fixés par un administrateur)
export async function POST(request:Request){
    const auth = await authorize("clinic","write");
    if(!auth.ok) return auth.response;
    const clinicId = auth.user.clinicId;
    if(!clinicId){
        return NextResponse.json({error:"Aucun cabinet actif"},{status:400});
    }
    const parsed = serviceSchema.safeParse(await readJsonLimited(request,10_000));
    if(!parsed.success){
        return NextResponse.json({error:parsed.error.issues[0].message},{status:400});
    }
    const { name, code, price, taxPercent } = parsed.data;
    const service = await prisma.service.create({
        data:{clinicId,name,code,priceMinor:price,taxRateBp:taxPercent},
        select,
    });
    await logAudit({
        action:"service.create",
        actor:{id:auth.user.id,email:auth.user.email},
        clinicId,
        targetType:"Service",
        targetId:service.id,
    });
    return NextResponse.json({service},{status:201});
}
