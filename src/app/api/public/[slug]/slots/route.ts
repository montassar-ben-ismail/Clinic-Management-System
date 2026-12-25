import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { addDaysStr, formatTime, isValidDateStr, todayIn, utcToLocal } from "@/lib/tz";
import { generateSlots } from "@/lib/scheduling-core";
import { loadScheduleContext, PRACTITIONER_ROLES } from "@/lib/appointments";
import { getPublicClinic } from "@/lib/public-booking";

const NO_STORE = { "Cache-Control": "no-store" };

//GET /api/public/:slug/slots?practitionerId=&consultationTypeId=&date=AAAA-MM-JJ   (PUBLIC)
//Renvoie uniquement des heures de début libres : aucune donnée de patient ni de rendez-vous.
export async function GET(request:Request,ctx:RouteContext<"/api/public/[slug]/slots">){
    const { slug } = await ctx.params;
    const clinic = await getPublicClinic(slug);
    if(!clinic){
        return NextResponse.json({error:"Page introuvable"},{status:404,headers:NO_STORE});
    }
    const params = new URL(request.url).searchParams;
    const practitionerId = params.get("practitionerId") ?? "";
    const typeId = params.get("consultationTypeId") ?? "";
    const date = params.get("date") ?? "";
    if(!practitionerId || !typeId || !isValidDateStr(date)){
        return NextResponse.json({error:"Paramètres invalides"},{status:400,headers:NO_STORE});
    }

    //seuls les praticiens et types ouverts à la réservation en ligne
    const [practitioner,type] = await Promise.all([
        prisma.membership.findFirst({
            where:{clinicId:clinic.id,userId:practitionerId,role:{in:PRACTITIONER_ROLES},acceptsOnlineBooking:true},
            select:{id:true},
        }),
        prisma.consultationType.findFirst({
            where:{id:typeId,clinicId:clinic.id,active:true,publicBookable:true},
            select:{durationMinutes:true},
        }),
    ]);
    if(!practitioner || !type){
        return NextResponse.json({error:"Paramètres invalides"},{status:400,headers:NO_STORE});
    }

    //fenêtre autorisée : de aujourd'hui à l'horizon fixé par le cabinet
    const today = todayIn(clinic.timezone);
    if(date < today || date > addDaysStr(today,clinic.bookingHorizonDays)){
        return NextResponse.json({slots:[]},{headers:NO_STORE});
    }

    const context = await loadScheduleContext({
        clinicId:clinic.id,timezone:clinic.timezone,practitionerId,dateStr:date,
    });
    //délai minimum : pas de réservation de dernière minute
    context.now += clinic.bookingMinNoticeHours * 3_600_000;
    const slots = generateSlots(context,type.durationMinutes)
        .map((ms)=>formatTime(utcToLocal(ms,clinic.timezone).minutes));
    return NextResponse.json({slots},{headers:NO_STORE});
}
