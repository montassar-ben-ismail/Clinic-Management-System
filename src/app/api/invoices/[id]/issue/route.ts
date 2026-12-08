import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { authorize } from "@/lib/authz";
import { logAudit } from "@/lib/audit";
import { billingDbError, issueDraft } from "@/lib/billing";

//POST /api/invoices/:id/issue : ÉMET un brouillon (proforma ou facture).
//Le document reçoit son numéro, puis il est verrouillé : il ne pourra plus être modifié ni supprimé.
export async function POST(_request:Request,ctx:RouteContext<"/api/invoices/[id]/issue">){
    const auth = await authorize("billing","write");
    if(!auth.ok) return auth.response;
    const clinicId = auth.user.clinicId;
    const { id } = await ctx.params;

    const invoice = clinicId
        ? await prisma.invoice.findFirst({where:{id,clinicId},select:{status:true,patientId:true,kind:true}})
        : null;
    if(!clinicId || !invoice){
        return NextResponse.json({error:"Document introuvable"},{status:404});
    }
    if(invoice.status !== "DRAFT"){
        return NextResponse.json({error:"Ce document est déjà émis"},{status:409});
    }
    try{
        const count = await issueDraft(clinicId,id,invoice.patientId);
        if(count !== 1){
            return NextResponse.json({error:"Ce document est déjà émis"},{status:409});
        }
    }catch(error){
        if(error instanceof Error && error.message === "PATIENT_UNAVAILABLE"){
            return NextResponse.json({error:"Patient introuvable ou anonymisé"},{status:400});
        }
        const message = billingDbError(error);
        if(message) return NextResponse.json({error:message},{status:409});
        throw error;
    }
    const issued = await prisma.invoice.findUnique({where:{id},select:{number:true}});
    await logAudit({
        action:"invoice.issue",
        actor:{id:auth.user.id,email:auth.user.email},
        clinicId,
        targetType:"Patient",
        targetId:invoice.patientId,
        metadata:{invoiceId:id,number:issued?.number ?? "",kind:invoice.kind},
    });
    return NextResponse.json({ok:true,number:issued?.number ?? ""});
}
