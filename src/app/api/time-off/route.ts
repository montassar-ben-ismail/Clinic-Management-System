import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { authorize } from "@/lib/authz";
import { logAudit } from "@/lib/audit";
import { timeOffSchema } from "@/lib/schedule-validations";
import { addDaysStr, localToUtc, utcToLocal } from "@/lib/tz";
import { ACTIVE_STATUSES } from "@/lib/scheduling-core";
import { canManageSchedule, getClinicTimezone, isPractitionerOf } from "@/lib/appointments";

const MAX_DAYS = 366;

//GET /api/time-off : congés et fermetures à venir (cabinet entier + praticiens)
export async function GET(){
    const auth = await authorize("appointments","read");
    if(!auth.ok) return auth.response;
    const clinicId = auth.user.clinicId;
    if(!clinicId){
        return NextResponse.json({timeOffs:[]});
    }
    const timezone = await getClinicTimezone(clinicId);
    const rows = await prisma.timeOff.findMany({
        where:{clinicId,endsAt:{gt:new Date()}},
        orderBy:{startsAt:"asc"},
        select:{id:true,practitionerId:true,kind:true,startsAt:true,endsAt:true,label:true},
    });
    return NextResponse.json({
        timeOffs:rows.map((r)=>({
            id:r.id,
            practitionerId:r.practitionerId,
            kind:r.kind,
            label:r.label,
            //dates locales de la première et de la dernière journée (incluses)
            from:utcToLocal(r.startsAt.getTime(),timezone).dateStr,
            to:utcToLocal(r.endsAt.getTime()-1,timezone).dateStr,
        })),
    });
}

//POST /api/time-off : ajouter un congé (praticien) ou une fermeture (cabinet, administrateur).
//On ne supprime pas les rendez-vous existants : on renvoie combien sont concernés.
export async function POST(request:Request){
    const auth = await authorize("appointments","read");
    if(!auth.ok) return auth.response;
    const clinicId = auth.user.clinicId;
    if(!clinicId){
        return NextResponse.json({error:"Aucun cabinet actif"},{status:400});
    }
    const body = await request.json().catch(()=>null);
    const result = timeOffSchema.safeParse(body);
    if(!result.success){
        return NextResponse.json({error:result.error.issues[0].message},{status:400});
    }
    const { practitionerId, from, to, label } = result.data;

    if(practitionerId === null){
        //fermeture de tout le cabinet (jour férié) : administrateur seulement
        if(auth.user.role !== "ADMIN"){
            return NextResponse.json({error:"Action non autorisée pour votre rôle"},{status:403});
        }
    }else{
        if(!canManageSchedule(auth.user,practitionerId)){
            return NextResponse.json({error:"Action non autorisée pour votre rôle"},{status:403});
        }
        if(!(await isPractitionerOf(clinicId,practitionerId))){
            return NextResponse.json({error:"Praticien invalide"},{status:400});
        }
    }

    const timezone = await getClinicTimezone(clinicId);
    const startsAt = new Date(localToUtc(from,0,timezone));
    //fin = début du lendemain du dernier jour (journées entières)
    const endsAt = new Date(localToUtc(addDaysStr(to,1),0,timezone));
    if(endsAt.getTime() - startsAt.getTime() > MAX_DAYS * 86_400_000){
        return NextResponse.json({error:`Durée maximale : ${MAX_DAYS} jours`},{status:400});
    }

    const timeOff = await prisma.timeOff.create({
        data:{clinicId,practitionerId,kind:practitionerId === null ? "HOLIDAY" : "LEAVE",startsAt,endsAt,label},
        select:{id:true},
    });
    const conflicts = await prisma.appointment.count({
        where:{
            clinicId,
            ...(practitionerId ? {practitionerId} : {}),
            status:{in:ACTIVE_STATUSES},
            startsAt:{lt:endsAt},
            endsAt:{gt:startsAt},
        },
    });
    await logAudit({
        action:"schedule.timeoff_create",
        actor:{id:auth.user.id,email:auth.user.email},
        clinicId,
        targetType:"TimeOff",
        targetId:timeOff.id,
        metadata:{scope:practitionerId === null ? "clinic" : "practitioner"},
    });
    return NextResponse.json({id:timeOff.id,conflicts},{status:201});
}
