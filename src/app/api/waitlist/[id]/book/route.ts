import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { authorize } from "@/lib/authz";
import { logAudit } from "@/lib/audit";
import { waitlistSlotSchema } from "@/lib/schedule-validations";
import { bookAppointment } from "@/lib/booking";
import { getClinicTimezone } from "@/lib/appointments";

//POST /api/waitlist/:id/book  {practitionerId, date, time}
//Réserve le créneau pour le patient en attente (mêmes règles que toute réservation)
//puis marque la demande comme satisfaite.
export async function POST(request:Request,ctx:RouteContext<"/api/waitlist/[id]/book">){
    const auth = await authorize("appointments","write");
    if(!auth.ok) return auth.response;
    const clinicId = auth.user.clinicId;
    const { id } = await ctx.params;

    const entry = clinicId
        ? await prisma.waitlistEntry.findFirst({where:{id,clinicId,status:{in:["WAITING","OFFERED"]}}})
        : null;
    if(!clinicId || !entry){
        return NextResponse.json({error:"Entrée introuvable"},{status:404});
    }
    const body = await request.json().catch(()=>null);
    const result = waitlistSlotSchema.safeParse(body);
    if(!result.success){
        return NextResponse.json({error:result.error.issues[0].message},{status:400});
    }
    if(entry.practitionerId && entry.practitionerId !== result.data.practitionerId){
        return NextResponse.json({error:"Ce patient attend un autre praticien"},{status:400});
    }

    const booking = await bookAppointment({
        clinicId,
        timezone:await getClinicTimezone(clinicId),
        practitionerId:result.data.practitionerId,
        patientId:entry.patientId,
        consultationTypeId:entry.consultationTypeId,
        date:result.data.date,
        time:result.data.time,
        status:"CONFIRMED",
        createdById:auth.user.id,
    });
    if(!booking.ok){
        return NextResponse.json({error:booking.error,code:booking.code},{status:booking.status});
    }
    //"status" dans le where : si l'entrée a été retirée entre-temps, on n'écrase rien
    await prisma.waitlistEntry.updateMany({
        where:{id,clinicId,status:{in:["WAITING","OFFERED"]}},
        data:{status:"BOOKED"},
    });
    await logAudit({
        action:"waitlist.book",
        actor:{id:auth.user.id,email:auth.user.email},
        clinicId,
        targetType:"Patient",
        targetId:entry.patientId,
        metadata:{waitlistEntryId:id,appointmentId:booking.appointment.id},
    });
    return NextResponse.json({appointmentId:booking.appointment.id},{status:201});
}
