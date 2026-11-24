import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { authorize } from "@/lib/authz";
import { logAudit } from "@/lib/audit";
import { readJsonLimited } from "@/lib/http";
import { paymentSchema } from "@/lib/billing-validations";
import { billingDbError, currentFiscalYear } from "@/lib/billing";

//POST /api/invoices/:id/payments  {amount, method, reference?, note?}
//Enregistre un paiement (total ou PARTIEL). La base refuse tout ce qui dépasse le solde, y compris
//deux encaissements simultanés (la facture est verrouillée le temps du contrôle).
//Le reçu reçoit son numéro de la base, sans trou. La date est celle du serveur : pas d'antidatage.
export async function POST(request:Request,ctx:RouteContext<"/api/invoices/[id]/payments">){
    const auth = await authorize("billing","write");
    if(!auth.ok) return auth.response;
    const clinicId = auth.user.clinicId;
    const { id } = await ctx.params;

    const parsed = paymentSchema.safeParse(await readJsonLimited(request,5_000));
    if(!parsed.success){
        return NextResponse.json({error:parsed.error.issues[0].message},{status:400});
    }
    const { amount, method, reference, note } = parsed.data;

    const [invoice,clinic] = await Promise.all([
        clinicId ? prisma.invoice.findFirst({where:{id,clinicId},select:{kind:true,status:true,patientId:true}}) : null,
        clinicId ? prisma.clinic.findUnique({where:{id:clinicId},select:{enabledPaymentMethods:true}}) : null,
    ]);
    if(!clinicId || !invoice || !clinic){
        return NextResponse.json({error:"Facture introuvable"},{status:404});
    }
    if(invoice.kind !== "INVOICE" || invoice.status !== "ISSUED"){
        return NextResponse.json({error:"Seule une facture émise peut recevoir des paiements"},{status:409});
    }
    //seuls les moyens de paiement activés par le cabinet sont acceptés
    if(!clinic.enabledPaymentMethods.includes(method)){
        return NextResponse.json({error:"Ce moyen de paiement n'est pas activé pour votre cabinet"},{status:400});
    }

    try{
        const payment = await prisma.payment.create({
            data:{
                clinicId,
                invoiceId:id,
                kind:"PAYMENT",
                method,
                amountMinor:amount,
                reference,
                note,
                fiscalYear:await currentFiscalYear(clinicId),
                recordedById:auth.user.id,
            },
            select:{id:true,receiptNumber:true,amountMinor:true},
        });
        await logAudit({
            action:"payment.record",
            actor:{id:auth.user.id,email:auth.user.email},
            clinicId,
            targetType:"Patient",
            targetId:invoice.patientId,
            metadata:{invoiceId:id,paymentId:payment.id,method,amountMinor:payment.amountMinor},
        });
        return NextResponse.json({payment},{status:201});
    }catch(error){
        const message = billingDbError(error);
        if(message) return NextResponse.json({error:message},{status:409});
        throw error;
    }
}
