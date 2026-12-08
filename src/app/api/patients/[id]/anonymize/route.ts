import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { authorize } from "@/lib/authz";
import { logAudit } from "@/lib/audit";
import { findPatientRef } from "@/lib/patients";

const ANONYMIZE_CONFIRMATION = "ANONYMISER";
const schema = z.object({ confirm: z.literal(ANONYMIZE_CONFIRMATION) });

//POST /api/patients/:id/anonymize  {confirm:"ANONYMISER"}
//IRRÉVERSIBLE. Efface l'identité, les coordonnées, les notes, les étiquettes,
//les consentements et TOUS les documents du patient. La ligne est conservée
//(vide) pour ne pas casser les statistiques ni les futures liaisons.
//Réservé à la permission "delete" sur les patients (administrateur).
export async function POST(request:Request,ctx:RouteContext<"/api/patients/[id]/anonymize">){
    const auth = await authorize("patients","delete");
    if(!auth.ok) return auth.response;
    const clinicId = auth.user.clinicId;
    const { id } = await ctx.params;

    const patient = clinicId ? await findPatientRef(clinicId,id) : null;
    if(!clinicId || !patient){
        return NextResponse.json({error:"Patient introuvable"},{status:404});
    }
    if(patient.anonymizedAt){
        return NextResponse.json({error:"Ce patient est déjà anonymisé"},{status:409});
    }
    //un dossier médical SIGNÉ est soumis à une durée de conservation légale et protégé en base :
    //l'anonymiser détruirait la valeur probante du compte rendu. On refuse (archiver reste possible).
    const signed = await prisma.consultation.count({where:{patientId:id,clinicId,status:"SIGNED"}});
    if(signed > 0){
        return NextResponse.json(
            {error:"Ce patient a des consultations signées : le dossier médical doit être conservé (obligation légale). Archivez le patient plutôt que de l'anonymiser."},
            {status:409}
        );
    }
    //les documents de facturation ÉMIS sont des pièces comptables : on les conserve. Archiver reste possible.
    const issuedDocuments = await prisma.invoice.count({where:{patientId:id,clinicId,status:{not:"DRAFT"}}});
    if(issuedDocuments > 0){
        return NextResponse.json(
            {error:"Ce patient a des documents de facturation émis : ils doivent être conservés (obligation comptable). Archivez le patient plutôt que de l'anonymiser."},
            {status:409}
        );
    }
    const body = await request.json().catch(()=>null);
    if(!schema.safeParse(body).success){
        return NextResponse.json(
            {error:`Confirmation requise : envoyez confirm = "${ANONYMIZE_CONFIRMATION}"`},{status:400}
        );
    }

    const now = new Date();
    //tout ou rien : si une étape échoue, rien n'est modifié
    await prisma.$transaction([
        prisma.patientDocument.deleteMany({where:{patientId:id,clinicId}}),
        prisma.consentRecord.deleteMany({where:{patientId:id,clinicId}}),
        //liste d'attente : supprimée ; rendez-vous : notes effacées, rendez-vous à venir annulés
        //(l'historique passé reste pour la comptabilité, sans notes)
        prisma.waitlistEntry.deleteMany({where:{patientId:id,clinicId}}),
        //brouillons de consultation (non signés) : supprimés avec l'identité
        prisma.consultation.deleteMany({where:{patientId:id,clinicId,status:"DRAFT"}}),
        //brouillons de facturation : supprimés avec l'identité
        prisma.invoice.deleteMany({where:{patientId:id,clinicId,status:"DRAFT"}}),
        prisma.appointment.updateMany({where:{patientId:id,clinicId},data:{notes:null}}),
        prisma.appointment.updateMany({
            where:{patientId:id,clinicId,status:{in:["REQUESTED","CONFIRMED"]},startsAt:{gt:now}},
            data:{status:"CANCELLED"},
        }),
        prisma.patient.updateMany({
            where:{id,clinicId},
            data:{
                firstName:"Anonymisé",
                lastName:"Anonymisé",
                birthDate:null,
                sex:null,
                email:null,
                phone:null,
                phoneKey:null,
                address:null,
                postalCode:null,
                city:null,
                emergencyContactName:null,
                emergencyContactPhone:null,
                emergencyContactRelation:null,
                tags:[],
                notes:null,
                archivedAt:now,
                anonymizedAt:now,
            },
        }),
    ]);
    await logAudit({
        action:"patient.anonymize",
        actor:{id:auth.user.id,email:auth.user.email},
        clinicId,
        targetType:"Patient",
        targetId:id,
    });
    return NextResponse.json({ok:true});
}
