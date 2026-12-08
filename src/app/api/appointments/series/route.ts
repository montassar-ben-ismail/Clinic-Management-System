import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { authorize } from "@/lib/authz";
import { logAudit } from "@/lib/audit";
import { seriesSchema } from "@/lib/schedule-validations";
import { bookAppointment, prepareBooking } from "@/lib/booking";
import { generateOccurrenceDates } from "@/lib/recurrence";
import { getClinicTimezone } from "@/lib/appointments";

type Occurrence = { date: string; ok: boolean; error?: string };

//POST /api/appointments/series
//  dryRun=true (défaut) : APERÇU, rien n'est écrit — liste les dates réservables et celles refusées.
//  dryRun=false         : crée les dates réservables ; les autres sont ignorées et signalées.
//Chaque occurrence obéit aux mêmes règles qu'un rendez-vous isolé (lib/booking.ts) ;
//l'heure locale reste la même d'une date à l'autre, même à travers un changement d'heure.
export async function POST(request:Request){
    const auth = await authorize("appointments","write");
    if(!auth.ok) return auth.response;
    const clinicId = auth.user.clinicId;
    if(!clinicId){
        return NextResponse.json({error:"Aucun cabinet actif"},{status:400});
    }
    const body = await request.json().catch(()=>null);
    const result = seriesSchema.safeParse(body);
    if(!result.success){
        return NextResponse.json({error:result.error.issues[0].message},{status:400});
    }
    const { recurrence, dryRun, ...appointment } = result.data;
    const timezone = await getClinicTimezone(clinicId);
    const dates = generateOccurrenceDates(appointment.date,recurrence.unit,recurrence.interval,recurrence.count);

    //1. aperçu : on vérifie chaque date sans rien écrire
    const occurrences: Occurrence[] = [];
    for(const date of dates){
        const check = await prepareBooking({...appointment,date,clinicId,timezone});
        occurrences.push(check.ok ? {date,ok:true} : {date,ok:false,error:check.error});
    }
    const bookable = occurrences.filter((o)=>o.ok).length;
    if(dryRun){
        return NextResponse.json({dryRun:true,time:appointment.time,occurrences,bookable});
    }
    if(bookable === 0){
        return NextResponse.json(
            {error:"Aucune date de la série n'est réservable",occurrences},{status:409}
        );
    }

    //2. création : la série, puis chaque occurrence réservable
    const series = await prisma.appointmentSeries.create({
        data:{
            clinicId,
            patientId:appointment.patientId,
            practitionerId:appointment.practitionerId,
            consultationTypeId:appointment.consultationTypeId,
            unit:recurrence.unit,
            interval:recurrence.interval,
            occurrences:recurrence.count,
            createdById:auth.user.id,
        },
        select:{id:true},
    });
    const results: Occurrence[] = [];
    for(const occurrence of occurrences){
        if(!occurrence.ok){
            results.push(occurrence);
            continue;
        }
        //re-vérifié à la création (un autre utilisateur a pu réserver entre l'aperçu et maintenant)
        const booking = await bookAppointment({
            ...appointment,date:occurrence.date,clinicId,timezone,
            createdById:auth.user.id,seriesId:series.id,
        });
        results.push(booking.ok ? {date:occurrence.date,ok:true} : {date:occurrence.date,ok:false,error:booking.error});
    }
    const created = results.filter((o)=>o.ok).length;
    if(created === 0){
        await prisma.appointmentSeries.delete({where:{id:series.id}});
        return NextResponse.json({error:"Aucune date de la série n'est réservable",occurrences:results},{status:409});
    }
    await logAudit({
        action:"appointment.series_create",
        actor:{id:auth.user.id,email:auth.user.email},
        clinicId,
        targetType:"Patient",
        targetId:appointment.patientId,
        metadata:{seriesId:series.id,created,skipped:results.length-created},
    });
    return NextResponse.json({dryRun:false,seriesId:series.id,time:appointment.time,occurrences:results,created},{status:201});
}
