import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { authorize } from "@/lib/authz";
import { logAudit } from "@/lib/audit";
import { readJsonLimited } from "@/lib/http";
import { computeDocument } from "@/lib/billing-core";
import { updateDocumentSchema } from "@/lib/billing-validations";
import { billingDbError, patientSnapshot } from "@/lib/billing";

const LOCKED = "Ce document est émis : il n'est plus modifiable";

//PATCH /api/invoices/:id : modifier un BROUILLON (lignes, échéance, notes). Totaux recalculés par le serveur.
export async function PATCH(request:Request,ctx:RouteContext<"/api/invoices/[id]">){
    const auth = await authorize("billing","write");
    if(!auth.ok) return auth.response;
    const clinicId = auth.user.clinicId;
    const { id } = await ctx.params;

    const invoice = clinicId
        ? await prisma.invoice.findFirst({where:{id,clinicId},select:{status:true,patientId:true}})
        : null;
    if(!clinicId || !invoice){
        return NextResponse.json({error:"Document introuvable"},{status:404});
    }
    if(invoice.status !== "DRAFT"){
        return NextResponse.json({error:LOCKED},{status:409});
    }
    const parsed = updateDocumentSchema.safeParse(await readJsonLimited(request,200_000));
    if(!parsed.success){
        return NextResponse.json({error:parsed.error.issues[0].message},{status:400});
    }
    const computed = computeDocument(parsed.data.lines);
    if(!computed.ok){
        return NextResponse.json({error:computed.error},{status:400});
    }
    const doc = computed.document;
    //identité du patient rafraîchie tant que le document est un brouillon
    const patient = await patientSnapshot(clinicId,invoice.patientId);
    if(!patient){
        return NextResponse.json({error:"Patient introuvable ou anonymisé"},{status:400});
    }

    try{
        //remplacement des lignes + nouveaux totaux : tout ou rien
        await prisma.$transaction([
            prisma.invoiceLine.deleteMany({where:{invoiceId:id}}),
            prisma.invoice.update({
                where:{id},
                data:{
                    patientName:patient.name,
                    patientAddress:patient.address,
                    dueDate:parsed.data.dueDate ? new Date(parsed.data.dueDate + "T00:00:00Z") : null,
                    notes:parsed.data.notes,
                    grossMinor:doc.grossMinor,
                    discountMinor:doc.discountMinor,
                    taxMinor:doc.taxMinor,
                    totalMinor:doc.totalMinor,
                    lines:{create:doc.lines.map((line,index)=>({
                        position:index + 1,
                        description:line.description,
                        quantity:line.quantity,
                        unitPriceMinor:line.unitPriceMinor,
                        discountBp:line.discountBp,
                        taxRateBp:line.taxRateBp,
                        grossMinor:line.grossMinor,
                        discountMinor:line.discountMinor,
                        netMinor:line.netMinor,
                        taxMinor:line.taxMinor,
                        totalMinor:line.totalMinor,
                        serviceId:line.serviceId,
                    }))},
                },
            }),
        ]);
    }catch(error){
        //émis entre-temps dans un autre onglet : la base refuse, on explique
        const message = billingDbError(error);
        if(message) return NextResponse.json({error:message},{status:409});
        throw error;
    }
    await logAudit({
        action:"invoice.update",
        actor:{id:auth.user.id,email:auth.user.email},
        clinicId,
        targetType:"Patient",
        targetId:invoice.patientId,
        metadata:{invoiceId:id},
    });
    return NextResponse.json({ok:true,totalMinor:doc.totalMinor});
}

//DELETE /api/invoices/:id : supprimer un BROUILLON. Un document émis ne se supprime jamais (annulation seulement).
export async function DELETE(_request:Request,ctx:RouteContext<"/api/invoices/[id]">){
    const auth = await authorize("billing","write");
    if(!auth.ok) return auth.response;
    const clinicId = auth.user.clinicId;
    const { id } = await ctx.params;

    const invoice = clinicId
        ? await prisma.invoice.findFirst({where:{id,clinicId},select:{status:true,patientId:true}})
        : null;
    if(!clinicId || !invoice){
        return NextResponse.json({error:"Document introuvable"},{status:404});
    }
    if(invoice.status !== "DRAFT"){
        return NextResponse.json({error:"Un document émis ne peut pas être supprimé : annulez-le"},{status:409});
    }
    const deleted = await prisma.invoice.deleteMany({where:{id,clinicId,status:"DRAFT"}});
    if(deleted.count !== 1){
        return NextResponse.json({error:"Un document émis ne peut pas être supprimé : annulez-le"},{status:409});
    }
    await logAudit({
        action:"invoice.delete",
        actor:{id:auth.user.id,email:auth.user.email},
        clinicId,
        targetType:"Patient",
        targetId:invoice.patientId,
        metadata:{invoiceId:id},
    });
    return NextResponse.json({ok:true});
}
