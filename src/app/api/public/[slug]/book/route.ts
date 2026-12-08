import { NextResponse } from "next/server";
import { randomBytes } from "crypto";
import { prisma } from "@/lib/prisma";
import { readJsonLimited } from "@/lib/http";
import { publicBookingSchema } from "@/lib/schedule-validations";
import { prepareBooking } from "@/lib/booking";
import { hashToken } from "@/lib/tokens";
import { escapeHtml, getAppUrl, sendMail } from "@/lib/mail";
import { formatTime, utcToLocal } from "@/lib/tz";
import {
    MAX_REQUESTS_PER_CLINIC_PER_HOUR,
    MAX_REQUESTS_PER_EMAIL_PER_HOUR,
    PENDING_LIFETIME_MINUTES,
    getPublicClinic,
} from "@/lib/public-booking";

const NO_STORE = { "Cache-Control": "no-store" };
const OK = { ok: true, message: "Consultez votre boîte email pour confirmer votre demande." };

//POST /api/public/:slug/book   (PUBLIC, sans compte)
//Étape 1 sur 2 : on enregistre une demande EN ATTENTE et on envoie un lien par email.
//Rien n'est réservé et aucun dossier patient n'est créé tant que le lien n'est pas confirmé.
export async function POST(request:Request,ctx:RouteContext<"/api/public/[slug]/book">){
    const { slug } = await ctx.params;
    const clinic = await getPublicClinic(slug);
    if(!clinic){
        return NextResponse.json({error:"Page introuvable"},{status:404,headers:NO_STORE});
    }

    //corps limité à 10 Ko : ce point d'entrée est public
    const body = await readJsonLimited(request,10_000) as {website?:unknown}|null;
    //pot de miel : un humain ne voit pas ce champ ; un robot le remplit.
    //On répond « succès » sans rien faire pour ne pas l'aider à s'adapter.
    if(typeof body?.website === "string" && body.website.trim() !== ""){
        return NextResponse.json(OK,{headers:NO_STORE});
    }
    const result = publicBookingSchema.safeParse(body);
    if(!result.success){
        return NextResponse.json({error:result.error.issues[0].message},{status:400,headers:NO_STORE});
    }
    const input = result.data;

    //limites anti-abus : par adresse email (évite d'inonder la boîte de quelqu'un)
    //et par cabinet (évite de saturer la base)
    const since = new Date(Date.now() - 3_600_000);
    const [perEmail,perClinic] = await Promise.all([
        prisma.publicBookingRequest.count({where:{email:input.email,createdAt:{gt:since}}}),
        prisma.publicBookingRequest.count({where:{clinicId:clinic.id,createdAt:{gt:since}}}),
    ]);
    if(perEmail >= MAX_REQUESTS_PER_EMAIL_PER_HOUR || perClinic >= MAX_REQUESTS_PER_CLINIC_PER_HOUR){
        return NextResponse.json(
            {error:"Trop de demandes. Réessayez dans une heure ou appelez le cabinet."},
            {status:429,headers:NO_STORE}
        );
    }
    //ménage : les demandes périmées (données personnelles) ne sont pas conservées
    await prisma.publicBookingRequest.deleteMany({
        where:{expiresAt:{lt:new Date(Date.now() - 24 * 3_600_000)}},
    });

    //le créneau est-il réellement réservable en ligne ? (mêmes règles que le personnel + restrictions publiques)
    const check = await prepareBooking({
        clinicId:clinic.id,
        timezone:clinic.timezone,
        practitionerId:input.practitionerId,
        consultationTypeId:input.consultationTypeId,
        date:input.date,
        time:input.time,
        status:"REQUESTED",
        online:{minNoticeHours:clinic.bookingMinNoticeHours,horizonDays:clinic.bookingHorizonDays},
    });
    if(!check.ok){
        return NextResponse.json({error:check.error},{status:check.status === 400 ? 400 : 409,headers:NO_STORE});
    }

    //jeton aléatoire de 256 bits ; seul son hash est conservé
    const token = randomBytes(32).toString("base64url");
    const pending = await prisma.publicBookingRequest.create({
        data:{
            clinicId:clinic.id,
            practitionerId:input.practitionerId,
            consultationTypeId:input.consultationTypeId,
            startsAt:new Date(check.start),
            firstName:input.firstName,
            lastName:input.lastName,
            email:input.email,
            phone:input.phone,
            birthDate:input.birthDate,
            emailReminderConsent:input.emailReminderConsent,
            tokenHash:hashToken(token),
            expiresAt:new Date(Date.now() + PENDING_LIFETIME_MINUTES * 60_000),
        },
        select:{id:true},
    });

    const [y,m,d] = input.date.split("-").map(Number);
    const dateLabel = new Date(Date.UTC(y,m-1,d)).toLocaleDateString("fr-FR",{timeZone:"UTC",weekday:"long",day:"numeric",month:"long",year:"numeric"});
    const timeLabel = formatTime(utcToLocal(check.start,clinic.timezone).minutes);
    const sent = await sendMail({
        to:input.email,
        subject:`Confirmez votre demande de rendez-vous — ${clinic.name}`,
        html:`
            <h2>Confirmez votre demande de rendez-vous</h2>
            <p>Bonjour ${escapeHtml(input.firstName)},</p>
            <p>Vous avez demandé un rendez-vous (${escapeHtml(check.type.name)}) chez <strong>${escapeHtml(clinic.name)}</strong> :
               <strong>${escapeHtml(dateLabel)} à ${escapeHtml(timeLabel)}</strong>.</p>
            <p><a href="${getAppUrl()}/rdv/confirmer/${token}">Confirmer ma demande</a></p>
            <p>Ce lien est valable ${PENDING_LIFETIME_MINUTES} minutes. Le cabinet validera ensuite votre rendez-vous.
               Si vous n'êtes pas à l'origine de cette demande, ignorez simplement ce message.</p>`,
    });
    if(!sent){
        await prisma.publicBookingRequest.delete({where:{id:pending.id}});
        return NextResponse.json({error:"Impossible d'envoyer l'email de confirmation"},{status:502,headers:NO_STORE});
    }
    return NextResponse.json(OK,{status:201,headers:NO_STORE});
}
