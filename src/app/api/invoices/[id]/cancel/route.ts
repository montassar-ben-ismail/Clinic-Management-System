import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { authorize } from "@/lib/authz";
import { logAudit } from "@/lib/audit";
import { readJsonLimited } from "@/lib/http";
import { cancelSchema } from "@/lib/billing-validations";
import { billingDbError } from "@/lib/billing";

//POST /api/invoices/:id/cancel  {reason}
//Annule un document ÉMIS (administrateur : séparation des tâches avec la caisse). Le numéro n'est jamais
//réutilisé. Une facture déjà payée doit d'abord être entièrement remboursée (la base le vérifie).
export async function POST(request:Request,ctx:RouteContext<"/api/invoices/[id]/cancel">){
    const auth = await authorize("billing","delete");
    if(!auth.ok) return auth.response;
    const clinicId = auth.user.clinicId;
    const { id } = await ctx.params;

    const parsed = cancelSchema.safeParse(await readJsonLimited(request,5_000));
    if(!parsed.success){
        return NextResponse.json({error:parsed.error.issues[0].message},{status:400});
    }
    const invoice = clinicId
        ? await prisma.invoice.findFirst({where:{id,clinicId},select:{status:true,patientId:true}})
        : null;
    if(!clinicId || !invoice){
        return NextResponse.json({error:"Document introuvable"},{status:404});
    }
    if(invoice.status !== "ISSUED"){
        return NextResponse.json({error:"Seul un document émis peut être annulé"},{status:409});
    }
    try{
        const updated = await prisma.invoice.updateMany({
            where:{id,clinicId,status:"ISSUED"},
            data:{status:"CANCELLED",cancelReason:parsed.data.reason,cancelledAt:new Date()},
        });
        if(updated.count !== 1){
            return NextResponse.json({error:"Seul un document émis peut être annulé"},{status:409});
        }
    }catch(error){
        const message = billingDbError(error);
        if(message) return NextResponse.json({error:message},{status:409});
        throw error;
    }
    await logAudit({
        action:"invoice.cancel",
        actor:{id:auth.user.id,email:auth.user.email},
        clinicId,
        targetType:"Patient",
        targetId:invoice.patientId,
        metadata:{invoiceId:id},
    });
    return NextResponse.json({ok:true});
}
