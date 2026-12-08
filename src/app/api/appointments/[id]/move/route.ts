import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { authorize } from "@/lib/authz";
import { logAudit } from "@/lib/audit";
import { moveSchema } from "@/lib/schedule-validations";
import { localToUtc, parseTime, utcToLocal } from "@/lib/tz";
import { CONFLICT_MESSAGES, canMove, checkInterval } from "@/lib/scheduling-core";
import {
    getClinicTimezone,
    isOverlapViolation,
    isPractitionerOf,
    loadScheduleContext,
} from "@/lib/appointments";

//POST /api/appointments/:id/move  {date, time, practitionerId?}
//Déplace un rendez-vous (même durée). Mêmes règles qu'une création,
//sauf que le rendez-vous déplacé ne se bloque pas lui-même.
export async function POST(request:Request,ctx:RouteContext<"/api/appointments/[id]/move">){
    const auth = await authorize("appointments","write");
    if(!auth.ok) return auth.response;
    const clinicId = auth.user.clinicId;
    const { id } = await ctx.params;

    const appointment = clinicId
        ? await prisma.appointment.findFirst({where:{id,clinicId}})
        : null;
    if(!clinicId || !appointment){
        return NextResponse.json({error:"Rendez-vous introuvable"},{status:404});
    }
    if(!canMove(appointment.status)){
        return NextResponse.json(
            {error:"Seuls les rendez-vous à confirmer ou confirmés peuvent être déplacés"},{status:409}
        );
    }

    const body = await request.json().catch(()=>null);
    const result = moveSchema.safeParse(body);
    if(!result.success){
        return NextResponse.json({error:result.error.issues[0].message},{status:400});
    }
    const practitionerId = result.data.practitionerId ?? appointment.practitionerId;
    if(practitionerId !== appointment.practitionerId && !(await isPractitionerOf(clinicId,practitionerId))){
        return NextResponse.json({error:"Praticien invalide"},{status:400});
    }

    const timezone = await getClinicTimezone(clinicId);
    const minutes = parseTime(result.data.time)!;
    const start = localToUtc(result.data.date,minutes,timezone);
    const local = utcToLocal(start,timezone);
    if(local.dateStr !== result.data.date || local.minutes !== minutes){
        return NextResponse.json({error:"Cette heure n'existe pas (changement d'heure)"},{status:400});
    }
    const end = start + (appointment.endsAt.getTime() - appointment.startsAt.getTime());

    const context = await loadScheduleContext({
        clinicId,timezone,practitionerId,patientId:appointment.patientId,
        dateStr:result.data.date,excludeAppointmentId:id,
    });
    const conflict = checkInterval(context,{start,end});
    if(conflict){
        return NextResponse.json({error:CONFLICT_MESSAGES[conflict],code:conflict},{status:409});
    }

    try{
        //"status" dans le where : si le statut a changé entre-temps (annulation simultanée), on n'écrit rien
        const updated = await prisma.appointment.updateMany({
            where:{id,clinicId,status:appointment.status},
            data:{practitionerId,startsAt:new Date(start),endsAt:new Date(end)},
        });
        if(updated.count !== 1){
            return NextResponse.json({error:"Ce rendez-vous vient d'être modifié, rechargez la page"},{status:409});
        }
    }catch(error){
        if(isOverlapViolation(error)){
            return NextResponse.json(
                {error:CONFLICT_MESSAGES.PRACTITIONER_BUSY,code:"PRACTITIONER_BUSY"},{status:409}
            );
        }
        throw error;
    }
    await logAudit({
        action:"appointment.move",
        actor:{id:auth.user.id,email:auth.user.email},
        clinicId,
        targetType:"Patient",
        targetId:appointment.patientId,
        metadata:{appointmentId:id},
    });
    return NextResponse.json({ok:true});
}
