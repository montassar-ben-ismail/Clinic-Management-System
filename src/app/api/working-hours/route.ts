import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { authorize } from "@/lib/authz";
import { logAudit } from "@/lib/audit";
import { workingHoursSchema } from "@/lib/schedule-validations";
import { formatTime, parseTime } from "@/lib/tz";
import { canManageSchedule, isPractitionerOf } from "@/lib/appointments";

//GET /api/working-hours?practitionerId= : plages hebdomadaires (heure locale du cabinet)
export async function GET(request:Request){
    const auth = await authorize("appointments","read");
    if(!auth.ok) return auth.response;
    const clinicId = auth.user.clinicId;
    const practitionerId = new URL(request.url).searchParams.get("practitionerId") ?? "";
    if(!clinicId || !practitionerId){
        return NextResponse.json({ranges:[]});
    }
    const rows = await prisma.workingHours.findMany({
        where:{clinicId,practitionerId},
        orderBy:[{weekday:"asc"},{startMinute:"asc"}],
        select:{weekday:true,startMinute:true,endMinute:true},
    });
    return NextResponse.json({
        ranges:rows.map((r)=>({weekday:r.weekday,start:formatTime(r.startMinute),end:formatTime(r.endMinute)})),
    });
}

//PUT /api/working-hours : REMPLACE toutes les plages d'un praticien.
//Autorisé : un administrateur (pour n'importe quel praticien), ou le praticien pour lui-même.
//Les rendez-vous déjà pris ne sont pas touchés ; seuls les futurs créneaux changent.
export async function PUT(request:Request){
    const auth = await authorize("appointments","read");
    if(!auth.ok) return auth.response;
    const clinicId = auth.user.clinicId;
    if(!clinicId){
        return NextResponse.json({error:"Aucun cabinet actif"},{status:400});
    }
    const body = await request.json().catch(()=>null);
    const result = workingHoursSchema.safeParse(body);
    if(!result.success){
        return NextResponse.json({error:result.error.issues[0].message},{status:400});
    }
    const { practitionerId, ranges } = result.data;

    if(!canManageSchedule(auth.user,practitionerId)){
        return NextResponse.json({error:"Action non autorisée pour votre rôle"},{status:403});
    }
    if(!(await isPractitionerOf(clinicId,practitionerId))){
        return NextResponse.json({error:"Praticien invalide"},{status:400});
    }

    await prisma.$transaction([
        prisma.workingHours.deleteMany({where:{clinicId,practitionerId}}),
        prisma.workingHours.createMany({
            data:ranges.map((r)=>({
                clinicId,
                practitionerId,
                weekday:r.weekday,
                startMinute:parseTime(r.start)!,
                endMinute:parseTime(r.end)!,
            })),
        }),
    ]);
    await logAudit({
        action:"schedule.hours_update",
        actor:{id:auth.user.id,email:auth.user.email},
        clinicId,
        targetType:"User",
        targetId:practitionerId,
        metadata:{ranges:ranges.length},
    });
    return NextResponse.json({ok:true});
}
