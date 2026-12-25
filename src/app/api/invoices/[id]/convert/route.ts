import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { authorize } from "@/lib/authz";
import { logAudit } from "@/lib/audit";
import { computeDocument } from "@/lib/billing-core";
import { billingDbError, issueDraft, patientSnapshot } from "@/lib/billing";

//POST /api/invoices/:id/convert : transforme un proforma ÉMIS en facture ÉMISE.
//Idempotent : si une étape échoue au milieu, on peut relancer sans créer de doublon
//(la facture est liée au proforma par une clé unique ; les étapes reprennent là où elles s'étaient arrêtées).
export async function POST(_request:Request,ctx:RouteContext<"/api/invoices/[id]/convert">){
    const auth = await authorize("billing","write");
    if(!auth.ok) return auth.response;
    const clinicId = auth.user.clinicId;
    const { id } = await ctx.params;

    const proforma = clinicId
        ? await prisma.invoice.findFirst({
            where:{id,clinicId,kind:"PROFORMA"},
            include:{lines:{orderBy:{position:"asc"}}},
        })
        : null;
    if(!clinicId || !proforma){
        return NextResponse.json({error:"Proforma introuvable"},{status:404});
    }
    if(proforma.status === "CONVERTED" && proforma.convertedInvoiceId){
        return NextResponse.json({invoiceId:proforma.convertedInvoiceId,alreadyConverted:true});
    }
    if(proforma.status !== "ISSUED"){
        return NextResponse.json({error:"Seul un proforma émis peut être converti en facture"},{status:409});
    }

    try{
        //1. la facture (brouillon), reprise si une tentative précédente l'avait déjà créée
        let invoice = await prisma.invoice.findFirst({where:{sourceProformaId:id,clinicId},select:{id:true,status:true,patientId:true}});
        if(!invoice){
            //on RECALCULE depuis les lignes du proforma : aucune confiance dans les totaux stockés
            const computed = computeDocument(proforma.lines.map((l)=>({
                description:l.description,quantity:l.quantity,unitPriceMinor:l.unitPriceMinor,
                discountBp:l.discountBp,taxRateBp:l.taxRateBp,serviceId:l.serviceId,
            })));
            if(!computed.ok){
                return NextResponse.json({error:computed.error},{status:400});
            }
            const doc = computed.document;
            const patient = await patientSnapshot(clinicId,proforma.patientId);
            if(!patient){
                return NextResponse.json({error:"Patient introuvable ou anonymisé"},{status:400});
            }
            invoice = await prisma.invoice.create({
                data:{
                    clinicId,
                    patientId:proforma.patientId,
                    kind:"INVOICE",
                    patientName:patient.name,
                    patientAddress:patient.address,
                    appointmentId:proforma.appointmentId,
                    sourceProformaId:proforma.id,
                    dueDate:proforma.dueDate,
                    notes:proforma.notes,
                    grossMinor:doc.grossMinor,
                    discountMinor:doc.discountMinor,
                    taxMinor:doc.taxMinor,
                    totalMinor:doc.totalMinor,
                    createdById:auth.user.id,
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
                select:{id:true,status:true,patientId:true},
            });
        }
        //2. émission de la facture (numéro attribué par la base)
        if(invoice.status === "DRAFT"){
            await issueDraft(clinicId,invoice.id,invoice.patientId);
        }
        //3. le proforma est marqué converti
        await prisma.invoice.updateMany({
            where:{id,clinicId,status:"ISSUED"},
            data:{status:"CONVERTED",convertedInvoiceId:invoice.id},
        });
        const issued = await prisma.invoice.findUnique({where:{id:invoice.id},select:{number:true}});
        await logAudit({
            action:"invoice.convert",
            actor:{id:auth.user.id,email:auth.user.email},
            clinicId,
            targetType:"Patient",
            targetId:proforma.patientId,
            metadata:{proformaId:id,invoiceId:invoice.id,number:issued?.number ?? ""},
        });
        return NextResponse.json({invoiceId:invoice.id,number:issued?.number ?? null},{status:201});
    }catch(error){
        const message = billingDbError(error);
        if(message) return NextResponse.json({error:message},{status:409});
        throw error;
    }
}
