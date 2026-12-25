import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { authorize } from "@/lib/authz";
import { logAudit } from "@/lib/audit";
import { readJsonLimited } from "@/lib/http";
import { computeDocument } from "@/lib/billing-core";
import { createDocumentSchema } from "@/lib/billing-validations";
import { billingDbError, patientSnapshot } from "@/lib/billing";

//POST /api/invoices : créer un BROUILLON de proforma ou de facture.
//Les montants sont calculés ICI, côté serveur, à partir de la quantité, du prix, de la remise et de la TVA.
//Rien de ce que le navigateur affiche comme total n'est lu ni cru.
export async function POST(request:Request){
    const auth = await authorize("billing","write");
    if(!auth.ok) return auth.response;
    const clinicId = auth.user.clinicId;
    if(!clinicId){
        return NextResponse.json({error:"Aucun cabinet actif"},{status:400});
    }
    const parsed = createDocumentSchema.safeParse(await readJsonLimited(request,200_000));
    if(!parsed.success){
        return NextResponse.json({error:parsed.error.issues[0].message},{status:400});
    }
    const input = parsed.data;

    const patient = await patientSnapshot(clinicId,input.patientId);
    if(!patient){
        return NextResponse.json({error:"Patient introuvable ou anonymisé"},{status:400});
    }

    let lines = input.lines;
    if(input.appointmentId){
        //depuis un rendez-vous : il doit appartenir à CE cabinet et à CE patient
        const appointment = await prisma.appointment.findFirst({
            where:{id:input.appointmentId,clinicId,patientId:input.patientId},
            select:{typeName:true,priceMinor:true},
        });
        if(!appointment){
            return NextResponse.json({error:"Rendez-vous introuvable pour ce patient"},{status:400});
        }
        //sans ligne fournie : une ligne par défaut = la consultation (nom et tarif copiés au moment de la réservation)
        if(lines.length === 0){
            lines = [{description:appointment.typeName,quantity:1,unitPriceMinor:appointment.priceMinor,discountBp:0,taxRateBp:0,serviceId:null}];
        }
        if(input.kind === "INVOICE"){
            const existing = await prisma.invoice.findFirst({
                where:{clinicId,appointmentId:input.appointmentId,kind:"INVOICE",status:{in:["DRAFT","ISSUED"]}},
                select:{id:true},
            });
            if(existing){
                return NextResponse.json({error:"Ce rendez-vous a déjà une facture",id:existing.id},{status:409});
            }
        }
    }

    const computed = computeDocument(lines);
    if(!computed.ok){
        return NextResponse.json({error:computed.error},{status:400});
    }
    const doc = computed.document;

    try{
        const invoice = await prisma.invoice.create({
            data:{
                clinicId,
                patientId:input.patientId,
                kind:input.kind,
                patientName:patient.name,
                patientAddress:patient.address,
                appointmentId:input.appointmentId,
                dueDate:input.dueDate ? new Date(input.dueDate + "T00:00:00Z") : null,
                notes:input.notes,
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
            select:{id:true,totalMinor:true},
        });
        await logAudit({
            action:"invoice.create",
            actor:{id:auth.user.id,email:auth.user.email},
            clinicId,
            targetType:"Patient",
            targetId:input.patientId,
            metadata:{invoiceId:invoice.id,kind:input.kind},
        });
        return NextResponse.json({invoice},{status:201});
    }catch(error){
        const message = billingDbError(error);
        if(message) return NextResponse.json({error:message},{status:409});
        throw error;
    }
}
