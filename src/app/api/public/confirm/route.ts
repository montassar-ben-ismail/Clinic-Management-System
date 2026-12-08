import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { readJsonLimited } from "@/lib/http";
import { confirmBookingSchema } from "@/lib/schedule-validations";
import { bookAppointment, prepareBooking } from "@/lib/booking";
import { hashToken } from "@/lib/tokens";
import { logAudit } from "@/lib/audit";
import { phoneKeyOf } from "@/lib/validations";
import { escapeHtml, sendMail } from "@/lib/mail";
import { formatTime, utcToLocal } from "@/lib/tz";

const NO_STORE = { "Cache-Control": "no-store" };
const INVALID = "Ce lien est invalide ou a expiré. Vous pouvez refaire une demande.";

//POST /api/public/confirm  {token}   (PUBLIC)
//Étape 2 sur 2 : le patient a cliqué sur le lien reçu par email (donc il contrôle bien cette boîte).
//On crée alors (ou retrouve) son dossier et un rendez-vous « À confirmer » que l'équipe validera.
//C'est un POST déclenché par un bouton, pas un simple GET : les analyseurs de liens des
//messageries qui ouvrent automatiquement les URL ne peuvent donc pas confirmer à sa place.
export async function POST(request:Request){
    const body = await readJsonLimited(request,2_000);
    const parsed = confirmBookingSchema.safeParse(body);
    if(!parsed.success){
        return NextResponse.json({error:INVALID},{status:400,headers:NO_STORE});
    }

    const pending = await prisma.publicBookingRequest.findUnique({where:{tokenHash:hashToken(parsed.data.token)}});
    if(!pending || pending.confirmedAt || pending.expiresAt <= new Date()){
        return NextResponse.json({error:INVALID},{status:400,headers:NO_STORE});
    }
    const clinic = await prisma.clinic.findFirst({
        where:{id:pending.clinicId,publicBookingEnabled:true},
        select:{id:true,name:true,phone:true,timezone:true,bookingMinNoticeHours:true,bookingHorizonDays:true},
    });
    if(!clinic){
        return NextResponse.json({error:INVALID},{status:400,headers:NO_STORE});
    }

    //1. on « consomme » le jeton d'abord et de façon atomique : un double clic ou deux
    //   onglets ne peuvent pas créer deux rendez-vous
    const claimed = await prisma.publicBookingRequest.updateMany({
        where:{id:pending.id,confirmedAt:null},
        data:{confirmedAt:new Date()},
    });
    if(claimed.count !== 1){
        return NextResponse.json({error:INVALID},{status:400,headers:NO_STORE});
    }

    const online = {minNoticeHours:0,horizonDays:clinic.bookingHorizonDays};
    const local = utcToLocal(pending.startsAt.getTime(),clinic.timezone);
    const slot = {
        clinicId:clinic.id,
        timezone:clinic.timezone,
        practitionerId:pending.practitionerId,
        consultationTypeId:pending.consultationTypeId,
        date:local.dateStr,
        time:formatTime(local.minutes),
        status:"REQUESTED" as const,
        notes:"Demande en ligne",
        online,
    };

    //2. le créneau est-il encore libre ? (il a pu être pris pendant que le patient lisait son email)
    const check = await prepareBooking(slot);
    if(!check.ok){
        return NextResponse.json(
            {error:"Ce créneau n'est plus disponible. Merci de refaire une demande sur un autre horaire."},
            {status:409,headers:NO_STORE}
        );
    }

    //3. dossier patient : on réutilise un dossier existant SEULEMENT si l'email (vérifié à l'instant)
    //   ET le prénom ET le nom correspondent ; sinon on en crée un. La réponse ne dit jamais lequel :
    //   on ne révèle donc à personne si une personne est déjà patiente.
    const existing = await prisma.patient.findFirst({
        where:{
            clinicId:clinic.id,
            email:pending.email,
            firstName:{equals:pending.firstName,mode:"insensitive"},
            lastName:{equals:pending.lastName,mode:"insensitive"},
            archivedAt:null,
            anonymizedAt:null,
        },
        select:{id:true},
    });
    const patient = existing ?? await prisma.patient.create({
        data:{
            clinicId:clinic.id,
            firstName:pending.firstName,
            lastName:pending.lastName,
            birthDate:pending.birthDate,
            email:pending.email,
            phone:pending.phone,
            phoneKey:phoneKeyOf(pending.phone),
            tags:["réservation en ligne"],
        },
        select:{id:true},
    });

    //4. réservation (revérifiée, avec la contrainte anti-chevauchement de la base)
    const booking = await bookAppointment({...slot,patientId:patient.id});
    if(!booking.ok){
        //on ne laisse pas un dossier orphelin que cette demande vient de créer
        if(!existing) await prisma.patient.delete({where:{id:patient.id}});
        return NextResponse.json(
            {error:"Ce créneau n'est plus disponible. Merci de refaire une demande sur un autre horaire."},
            {status:409,headers:NO_STORE}
        );
    }

    //5. consentement aux rappels par email, s'il a coché la case (preuve : électronique, horodatée)
    if(pending.emailReminderConsent){
        await prisma.consentRecord.create({
            data:{clinicId:clinic.id,patientId:patient.id,channel:"EMAIL",granted:true,method:"ELECTRONIC"},
        });
    }
    await logAudit({
        action:"booking.public_confirm",
        clinicId:clinic.id,
        targetType:"Patient",
        targetId:patient.id,
        metadata:{appointmentId:booking.appointment.id,newPatient:!existing},
    });
    //6. email d'accusé de réception (au mieux : un échec n'annule rien)
    await sendMail({
        to:pending.email,
        subject:`Demande enregistrée — ${clinic.name}`,
        html:`
            <h2>Votre demande est enregistrée</h2>
            <p>Bonjour ${escapeHtml(pending.firstName)},</p>
            <p><strong>${escapeHtml(clinic.name)}</strong> a bien reçu votre demande de rendez-vous et va la valider.
               ${clinic.phone ? `Pour toute question : <strong>${escapeHtml(clinic.phone)}</strong>.` : ""}</p>`,
    });
    return NextResponse.json({ok:true,message:"Votre demande est confirmée. Le cabinet va la valider."},{status:201,headers:NO_STORE});
}
