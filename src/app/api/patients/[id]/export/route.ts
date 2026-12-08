import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { authorize } from "@/lib/authz";
import { logAudit } from "@/lib/audit";
import { patientSelect } from "@/lib/patients";

//GET /api/patients/:id/export : toutes les données d'un patient au format JSON
//(droit d'accès / portabilité). Réservé aux rôles ayant la permission "export".
//Les fichiers eux-mêmes ne sont pas inclus : seules leurs métadonnées le sont.
export async function GET(_request:Request,ctx:RouteContext<"/api/patients/[id]/export">){
    const auth = await authorize("patients","export");
    if(!auth.ok) return auth.response;
    const clinicId = auth.user.clinicId;
    const { id } = await ctx.params;

    const patient = clinicId
        ? await prisma.patient.findFirst({where:{id,clinicId},select:patientSelect})
        : null;
    if(!clinicId || !patient){
        return NextResponse.json({error:"Patient introuvable"},{status:404});
    }
    const [consents,documents,appointments,waitlist,consultations,billing] = await Promise.all([
        prisma.consentRecord.findMany({
            where:{clinicId,patientId:id},
            orderBy:{recordedAt:"asc"},
            select:{channel:true,granted:true,method:true,recordedAt:true},
        }),
        prisma.patientDocument.findMany({
            where:{clinicId,patientId:id},
            orderBy:{createdAt:"asc"},
            select:{id:true,category:true,fileName:true,mimeType:true,size:true,createdAt:true},
        }),
        prisma.appointment.findMany({
            where:{clinicId,patientId:id},
            orderBy:{startsAt:"asc"},
            select:{startsAt:true,endsAt:true,typeName:true,priceMinor:true,status:true,notes:true,bookedOnline:true},
        }),
        prisma.waitlistEntry.findMany({
            where:{clinicId,patientId:id},
            orderBy:{createdAt:"asc"},
            select:{dateFrom:true,dateTo:true,status:true,notes:true,createdAt:true},
        }),
        //métadonnées seulement : le contenu clinique est chiffré et réservé aux praticiens
        //(accès du patient à son dossier médical : via le praticien, selon la procédure légale)
        prisma.consultation.findMany({
            where:{clinicId,patientId:id},
            orderBy:{createdAt:"asc"},
            select:{status:true,createdAt:true,signedAt:true},
        }),
        prisma.invoice.findMany({
            where:{clinicId,patientId:id},
            orderBy:{createdAt:"asc"},
            select:{kind:true,status:true,number:true,issuedAt:true,totalMinor:true,currency:true},
        }),
    ]);

    await logAudit({
        action:"patient.export",
        actor:{id:auth.user.id,email:auth.user.email},
        clinicId,
        targetType:"Patient",
        targetId:id,
    });
    const payload = {exportedAt:new Date().toISOString(),patient,consents,documents,appointments,waitlist,consultations,billing};
    return new NextResponse(JSON.stringify(payload,null,2),{
        headers:{
            "Content-Type":"application/json; charset=utf-8",
            "Content-Disposition":`attachment; filename="patient-${id}.json"`,
            "X-Content-Type-Options":"nosniff",
            "Cache-Control":"private, no-store",
        },
    });
}
