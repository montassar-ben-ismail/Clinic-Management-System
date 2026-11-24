import { NextResponse } from "next/server";
import { authorize } from "@/lib/authz";
import { logAudit } from "@/lib/audit";
import { appointmentSchema } from "@/lib/schedule-validations";
import { bookAppointment } from "@/lib/booking";
import { getClinicTimezone } from "@/lib/appointments";

//POST /api/appointments : créer un rendez-vous.
//Toutes les règles sont vérifiées côté serveur (voir lib/booking.ts) : horaires
//de travail, congés, chevauchement du praticien et du patient. Rien n'est cru du client.
export async function POST(request:Request){
    const auth = await authorize("appointments","write");
    if(!auth.ok) return auth.response;
    const clinicId = auth.user.clinicId;
    if(!clinicId){
        return NextResponse.json({error:"Aucun cabinet actif"},{status:400});
    }

    const body = await request.json().catch(()=>null);
    const result = appointmentSchema.safeParse(body);
    if(!result.success){
        return NextResponse.json({error:result.error.issues[0].message},{status:400});
    }

    const booking = await bookAppointment({
        ...result.data,
        clinicId,
        timezone:await getClinicTimezone(clinicId),
        createdById:auth.user.id,
    });
    if(!booking.ok){
        return NextResponse.json({error:booking.error,code:booking.code},{status:booking.status});
    }
    await logAudit({
        action:"appointment.create",
        actor:{id:auth.user.id,email:auth.user.email},
        clinicId,
        targetType:"Patient",
        targetId:result.data.patientId,
        metadata:{appointmentId:booking.appointment.id,status:booking.appointment.status},
    });
    return NextResponse.json({appointment:booking.appointment},{status:201});
}
