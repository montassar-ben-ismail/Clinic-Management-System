import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { authorize } from "@/lib/authz";
import { logAudit } from "@/lib/audit";
import { waitlistSlotSchema } from "@/lib/schedule-validations";
import { prepareBooking } from "@/lib/booking";
import { getClinicTimezone } from "@/lib/appointments";
import { hasConsent } from "@/lib/consents";
import { escapeHtml, sendMail } from "@/lib/mail";

//POST /api/waitlist/:id/offer  {practitionerId, date, time}
//Propose un créneau libéré au patient PAR EMAIL. Refusé sans adresse email ou
//sans consentement email enregistré : il faut alors téléphoner au patient.
//L'email ne réserve rien : le patient rappelle le cabinet, qui réserve ensuite.
export async function POST(request:Request,ctx:RouteContext<"/api/waitlist/[id]/offer">){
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
    const { practitionerId, date, time } = result.data;
    if(entry.practitionerId && entry.practitionerId !== practitionerId){
        return NextResponse.json({error:"Ce patient attend un autre praticien"},{status:400});
    }

    const timezone = await getClinicTimezone(clinicId);
    //le créneau est-il TOUJOURS libre ? (on ne propose pas ce qui vient d'être pris)
    const check = await prepareBooking({
        clinicId,timezone,practitionerId,patientId:entry.patientId,
        consultationTypeId:entry.consultationTypeId,date,time,status:"CONFIRMED",
    });
    if(!check.ok){
        return NextResponse.json({error:check.error,code:check.code},{status:check.status});
    }

    const [patient,clinic] = await Promise.all([
        prisma.patient.findFirst({where:{id:entry.patientId,clinicId},select:{email:true,firstName:true}}),
        prisma.clinic.findUnique({where:{id:clinicId},select:{name:true,phone:true}}),
    ]);
    if(!patient?.email){
        return NextResponse.json({error:"Ce patient n'a pas d'adresse email : contactez-le par téléphone"},{status:409});
    }
    if(!(await hasConsent(clinicId,entry.patientId,"EMAIL"))){
        return NextResponse.json(
            {error:"Ce patient n'a pas donné son accord pour être contacté par email : contactez-le par téléphone"},
            {status:409}
        );
    }

    const [y,m,d] = date.split("-").map(Number);
    const dateLabel = new Date(Date.UTC(y,m-1,d)).toLocaleDateString("fr-FR",{timeZone:"UTC",weekday:"long",day:"numeric",month:"long"});
    const sent = await sendMail({
        to:patient.email,
        subject:`Un créneau s'est libéré — ${clinic?.name ?? "votre cabinet"}`,
        html:`
            <h2>Un créneau s'est libéré</h2>
            <p>Bonjour ${escapeHtml(patient.firstName)},</p>
            <p>Vous êtes en liste d'attente et un créneau est disponible :
               <strong>${escapeHtml(dateLabel)} à ${escapeHtml(time)}</strong>.</p>
            <p>Pour le réserver, appelez le cabinet${clinic?.phone ? ` au <strong>${escapeHtml(clinic.phone)}</strong>` : ""}.
               Il est proposé sans garantie : il peut être pris par un autre patient d'ici là.</p>`,
    });
    if(!sent){
        return NextResponse.json({error:"Impossible d'envoyer l'email"},{status:502});
    }
    await prisma.waitlistEntry.update({where:{id},data:{status:"OFFERED",offeredAt:new Date()}});
    await logAudit({
        action:"waitlist.offer",
        actor:{id:auth.user.id,email:auth.user.email},
        clinicId,
        targetType:"Patient",
        targetId:entry.patientId,
        metadata:{waitlistEntryId:id},
    });
    return NextResponse.json({ok:true});
}
