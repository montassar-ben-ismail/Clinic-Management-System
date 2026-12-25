import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { authorize } from "@/lib/authz";
import { formatTime, isValidDateStr, utcToLocal } from "@/lib/tz";
import { generateSlots } from "@/lib/scheduling-core";
import { getClinicTimezone, isPractitionerOf, loadScheduleContext } from "@/lib/appointments";

//GET /api/agenda/slots?practitionerId=&date=AAAA-MM-JJ&consultationTypeId=
//   (ou &appointmentId= pour proposer des créneaux de déplacement)
//Renvoie les heures de début réellement réservables : c'est la MÊME règle
//(checkInterval) que celle appliquée à la création, donc aucun écart possible.
export async function GET(request:Request){
    const auth = await authorize("appointments","read");
    if(!auth.ok) return auth.response;
    const clinicId = auth.user.clinicId;
    if(!clinicId){
        return NextResponse.json({slots:[]});
    }
    const params = new URL(request.url).searchParams;
    const practitionerId = params.get("practitionerId") ?? "";
    const date = params.get("date") ?? "";
    const typeId = params.get("consultationTypeId");
    const appointmentId = params.get("appointmentId");

    if(!isValidDateStr(date) || !practitionerId){
        return NextResponse.json({error:"Paramètres invalides"},{status:400});
    }
    if(!(await isPractitionerOf(clinicId,practitionerId))){
        return NextResponse.json({error:"Praticien invalide"},{status:400});
    }

    let durationMinutes: number | null = null;
    let patientId: string | undefined;
    if(appointmentId){
        const appointment = await prisma.appointment.findFirst({
            where:{id:appointmentId,clinicId},
            select:{startsAt:true,endsAt:true,patientId:true},
        });
        if(!appointment) return NextResponse.json({error:"Rendez-vous introuvable"},{status:404});
        durationMinutes = (appointment.endsAt.getTime() - appointment.startsAt.getTime()) / 60_000;
        patientId = appointment.patientId;
    }else if(typeId){
        const type = await prisma.consultationType.findFirst({
            where:{id:typeId,clinicId,active:true},
            select:{durationMinutes:true},
        });
        if(!type) return NextResponse.json({error:"Type de consultation invalide"},{status:400});
        durationMinutes = type.durationMinutes;
        //si le patient est connu, on évite aussi de lui proposer un créneau où il est déjà pris
        const candidate = params.get("patientId");
        if(candidate) patientId = candidate;
    }
    if(!durationMinutes){
        return NextResponse.json({error:"Type de consultation manquant"},{status:400});
    }

    const timezone = await getClinicTimezone(clinicId);
    const context = await loadScheduleContext({
        clinicId,timezone,practitionerId,patientId,dateStr:date,
        excludeAppointmentId:appointmentId ?? undefined,
    });
    const slots = generateSlots(context,durationMinutes).map((ms)=>formatTime(utcToLocal(ms,timezone).minutes));
    return NextResponse.json({slots});
}
