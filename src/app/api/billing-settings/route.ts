import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { authorize } from "@/lib/authz";
import { logAudit } from "@/lib/audit";
import { readJsonLimited } from "@/lib/http";
import { billingSettingsSchema } from "@/lib/billing-validations";

//GET /api/billing-settings : mentions légales et moyens de paiement du cabinet (administrateur)
export async function GET(){
    const auth = await authorize("clinic","write");
    if(!auth.ok) return auth.response;
    if(!auth.user.clinicId){
        return NextResponse.json({error:"Aucun cabinet actif"},{status:400});
    }
    const settings = await prisma.clinic.findUnique({
        where:{id:auth.user.clinicId},
        select:{taxId:true,invoiceFooter:true,enabledPaymentMethods:true},
    });
    return NextResponse.json({settings});
}

//PUT /api/billing-settings : enregistrer (administrateur). Ne change aucun document déjà émis.
export async function PUT(request:Request){
    const auth = await authorize("clinic","write");
    if(!auth.ok) return auth.response;
    const clinicId = auth.user.clinicId;
    if(!clinicId){
        return NextResponse.json({error:"Aucun cabinet actif"},{status:400});
    }
    const parsed = billingSettingsSchema.safeParse(await readJsonLimited(request,10_000));
    if(!parsed.success){
        return NextResponse.json({error:parsed.error.issues[0].message},{status:400});
    }
    await prisma.clinic.update({where:{id:clinicId},data:parsed.data});
    await logAudit({
        action:"billing.settings_update",
        actor:{id:auth.user.id,email:auth.user.email},
        clinicId,
        targetType:"Clinic",
        targetId:clinicId,
        metadata:{methods:parsed.data.enabledPaymentMethods.length},
    });
    return NextResponse.json({ok:true});
}
