import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { authorize } from "@/lib/authz";
import { logAudit } from "@/lib/audit";
import { readJsonLimited } from "@/lib/http";
import { refundSchema } from "@/lib/billing-validations";
import { billingDbError, currentFiscalYear } from "@/lib/billing";

//POST /api/payments/:id/refund  {amount, method, reason}
//Rembourse (tout ou partie d')un paiement. Réservé aux administrateurs : celui qui encaisse n'est pas
//celui qui rembourse. Un remboursement est une NOUVELLE ligne avec son propre reçu ; on ne modifie jamais le paiement.
export async function POST(request:Request,ctx:RouteContext<"/api/payments/[id]/refund">){
    const auth = await authorize("billing","delete");
    if(!auth.ok) return auth.response;
    const clinicId = auth.user.clinicId;
    const { id } = await ctx.params;

    const parsed = refundSchema.safeParse(await readJsonLimited(request,5_000));
    if(!parsed.success){
        return NextResponse.json({error:parsed.error.issues[0].message},{status:400});
    }
    const { amount, method, reason } = parsed.data;

    const [original,clinic] = await Promise.all([
        clinicId
            ? prisma.payment.findFirst({where:{id,clinicId,kind:"PAYMENT"},select:{invoiceId:true,invoice:{select:{patientId:true}}}})
            : null,
        clinicId ? prisma.clinic.findUnique({where:{id:clinicId},select:{enabledPaymentMethods:true}}) : null,
    ]);
    if(!clinicId || !original || !clinic){
        return NextResponse.json({error:"Paiement introuvable"},{status:404});
    }
    if(!clinic.enabledPaymentMethods.includes(method)){
        return NextResponse.json({error:"Ce moyen de paiement n'est pas activé pour votre cabinet"},{status:400});
    }

    try{
        const refund = await prisma.payment.create({
            data:{
                clinicId,
                invoiceId:original.invoiceId,
                kind:"REFUND",
                method,
                amountMinor:amount,
                note:reason,
                refundOfId:id,
                fiscalYear:await currentFiscalYear(clinicId),
                recordedById:auth.user.id,
            },
            select:{id:true,receiptNumber:true,amountMinor:true},
        });
        await logAudit({
            action:"payment.refund",
            actor:{id:auth.user.id,email:auth.user.email},
            clinicId,
            targetType:"Patient",
            targetId:original.invoice.patientId,
            metadata:{invoiceId:original.invoiceId,paymentId:id,refundId:refund.id,method,amountMinor:refund.amountMinor},
        });
        return NextResponse.json({refund},{status:201});
    }catch(error){
        const message = billingDbError(error);
        if(message) return NextResponse.json({error:message},{status:409});
        throw error;
    }
}
