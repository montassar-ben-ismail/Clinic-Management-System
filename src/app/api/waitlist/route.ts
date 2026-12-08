import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { authorize } from "@/lib/authz";
import { logAudit } from "@/lib/audit";
import { waitlistSchema } from "@/lib/schedule-validations";
import { isPractitionerOf } from "@/lib/appointments";

//POST /api/waitlist : mettre un patient en liste d'attente
export async function POST(request:Request){
    const auth = await authorize("appointments","write");
    if(!auth.ok) return auth.response;
    const clinicId = auth.user.clinicId;
    if(!clinicId){
        return NextResponse.json({error:"Aucun cabinet actif"},{status:400});
    }
    const body = await request.json().catch(()=>null);
    const result = waitlistSchema.safeParse(body);
    if(!result.success){
        return NextResponse.json({error:result.error.issues[0].message},{status:400});
    }
    const input = result.data;

    //patient, type et praticien doivent appartenir à CE cabinet
    const [patient,type,practitionerOk] = await Promise.all([
        prisma.patient.findFirst({
            where:{id:input.patientId,clinicId,archivedAt:null,anonymizedAt:null},
            select:{id:true},
        }),
        prisma.consultationType.findFirst({where:{id:input.consultationTypeId,clinicId,active:true},select:{id:true}}),
        input.practitionerId ? isPractitionerOf(clinicId,input.practitionerId) : Promise.resolve(true),
    ]);
    if(!patient) return NextResponse.json({error:"Patient introuvable ou archivé"},{status:400});
    if(!type) return NextResponse.json({error:"Type de consultation invalide"},{status:400});
    if(!practitionerOk) return NextResponse.json({error:"Praticien invalide"},{status:400});

    //un patient n'a qu'une demande active par type de consultation
    const existing = await prisma.waitlistEntry.findFirst({
        where:{clinicId,patientId:input.patientId,consultationTypeId:input.consultationTypeId,status:{in:["WAITING","OFFERED"]}},
        select:{id:true},
    });
    if(existing){
        return NextResponse.json({error:"Ce patient est déjà en liste d'attente pour cette consultation"},{status:409});
    }

    const entry = await prisma.waitlistEntry.create({
        data:{
            clinicId,
            patientId:input.patientId,
            consultationTypeId:input.consultationTypeId,
            practitionerId:input.practitionerId,
            dateFrom:new Date(input.dateFrom + "T00:00:00Z"),
            dateTo:new Date(input.dateTo + "T00:00:00Z"),
            notes:input.notes,
        },
        select:{id:true},
    });
    await logAudit({
        action:"waitlist.add",
        actor:{id:auth.user.id,email:auth.user.email},
        clinicId,
        targetType:"Patient",
        targetId:input.patientId,
        metadata:{waitlistEntryId:entry.id},
    });
    return NextResponse.json({id:entry.id},{status:201});
}
