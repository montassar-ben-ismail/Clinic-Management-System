import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { authorize } from "@/lib/authz";
import { logAudit } from "@/lib/audit";
import { statusSchema } from "@/lib/schedule-validations";
import { STATUS_LABELS, STATUS_TRANSITIONS, requiresStarted } from "@/lib/scheduling-core";
import { getClinicTimezone } from "@/lib/appointments";
import { utcToLocal } from "@/lib/tz";

//POST /api/appointments/:id/status  {status}
//Confirmer, annuler, terminer ou marquer absent. Seules les transitions
//de STATUS_TRANSITIONS sont possibles ; les états finaux ne changent plus.
export async function POST(request:Request,ctx:RouteContext<"/api/appointments/[id]/status">){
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
    const body = await request.json().catch(()=>null);
    const result = statusSchema.safeParse(body);
    if(!result.success){
        return NextResponse.json({error:"Statut invalide"},{status:400});
    }
    const from = appointment.status;
    const to = result.data.status;

    if(!STATUS_TRANSITIONS[from].includes(to)){
        return NextResponse.json(
            {error:`Impossible de passer de « ${STATUS_LABELS[from]} » à « ${STATUS_LABELS[to]} »`},{status:409}
        );
    }
    if(requiresStarted(to) && Date.now() < appointment.startsAt.getTime()){
        return NextResponse.json(
            {error:"Ce rendez-vous n'a pas encore commencé"},{status:409}
        );
    }
    //"status:from" dans le where : si quelqu'un l'a déjà modifié, on n'écrase pas
    const updated = await prisma.appointment.updateMany({
        where:{id,clinicId,status:from},
        data:{status:to},
    });
    if(updated.count !== 1){
        return NextResponse.json({error:"Ce rendez-vous vient d'être modifié, rechargez la page"},{status:409});
    }
    await logAudit({
        action:"appointment.status",
        actor:{id:auth.user.id,email:auth.user.email},
        clinicId,
        targetType:"Patient",
        targetId:appointment.patientId,
        metadata:{appointmentId:id,from,to},
    });
    //un créneau vient de se libérer : combien de personnes en liste d'attente pourraient le prendre ?
    let waitlistMatches = 0;
    if(to === "CANCELLED" || to === "NO_SHOW"){
        const timezone = await getClinicTimezone(clinicId);
        const freedDate = new Date(utcToLocal(appointment.startsAt.getTime(),timezone).dateStr + "T00:00:00Z");
        waitlistMatches = await prisma.waitlistEntry.count({
            where:{
                clinicId,
                status:{in:["WAITING","OFFERED"]},
                dateFrom:{lte:freedDate},
                dateTo:{gte:freedDate},
                OR:[{practitionerId:null},{practitionerId:appointment.practitionerId}],
                //pas le patient qui vient d'annuler
                patientId:{not:appointment.patientId},
            },
        });
    }
    return NextResponse.json({ok:true,waitlistMatches});
}
