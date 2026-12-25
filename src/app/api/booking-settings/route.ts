import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { authorize } from "@/lib/authz";
import { logAudit } from "@/lib/audit";
import { bookingSettingsSchema } from "@/lib/schedule-validations";
import { PRACTITIONER_ROLES } from "@/lib/appointments";

function isUniqueViolation(error: unknown) {
    return typeof error === "object" && error !== null && "code" in error && error.code === "P2002";
}

//GET /api/booking-settings : réglages actuels de la réservation en ligne (administrateur)
export async function GET(){
    const auth = await authorize("clinic","write");
    if(!auth.ok) return auth.response;
    const clinicId = auth.user.clinicId;
    if(!clinicId){
        return NextResponse.json({error:"Aucun cabinet actif"},{status:400});
    }
    const [clinic,memberships,types] = await Promise.all([
        prisma.clinic.findUnique({
            where:{id:clinicId},
            select:{slug:true,publicBookingEnabled:true,bookingMinNoticeHours:true,bookingHorizonDays:true},
        }),
        prisma.membership.findMany({
            where:{clinicId,role:{in:PRACTITIONER_ROLES}},
            select:{acceptsOnlineBooking:true,user:{select:{id:true,name:true,email:true}}},
        }),
        prisma.consultationType.findMany({
            where:{clinicId,active:true},
            orderBy:{name:"asc"},
            select:{id:true,name:true,publicBookable:true},
        }),
    ]);
    return NextResponse.json({
        settings:clinic,
        practitioners:memberships.map((m)=>({id:m.user.id,name:m.user.name ?? m.user.email,accepts:m.acceptsOnlineBooking})),
        types,
    });
}

//PUT /api/booking-settings : enregistrer les réglages (administrateur)
export async function PUT(request:Request){
    const auth = await authorize("clinic","write");
    if(!auth.ok) return auth.response;
    const clinicId = auth.user.clinicId;
    if(!clinicId){
        return NextResponse.json({error:"Aucun cabinet actif"},{status:400});
    }
    const body = await request.json().catch(()=>null);
    const result = bookingSettingsSchema.safeParse(body);
    if(!result.success){
        return NextResponse.json({error:result.error.issues[0].message},{status:400});
    }
    const { enabled, slug, minNoticeHours, horizonDays, practitionerIds, typeIds } = result.data;

    //les praticiens et types choisis doivent appartenir à CE cabinet
    const [validPractitioners,validTypes] = await Promise.all([
        prisma.membership.findMany({
            where:{clinicId,role:{in:PRACTITIONER_ROLES},userId:{in:practitionerIds}},
            select:{userId:true},
        }),
        prisma.consultationType.findMany({
            where:{clinicId,active:true,id:{in:typeIds}},
            select:{id:true},
        }),
    ]);
    if(validPractitioners.length !== new Set(practitionerIds).size || validTypes.length !== new Set(typeIds).size){
        return NextResponse.json({error:"Sélection invalide"},{status:400});
    }

    //on n'active pas une page vide : il faut de quoi réserver
    if(enabled){
        if(validPractitioners.length === 0 || validTypes.length === 0){
            return NextResponse.json(
                {error:"Choisissez au moins un praticien et un type de consultation à proposer"},{status:400}
            );
        }
        const withHours = await prisma.workingHours.count({
            where:{clinicId,practitionerId:{in:practitionerIds}},
        });
        if(withHours === 0){
            return NextResponse.json(
                {error:"Aucun horaire de travail n'est défini pour les praticiens choisis"},{status:400}
            );
        }
    }

    try{
        await prisma.$transaction([
            prisma.clinic.update({
                where:{id:clinicId},
                data:{slug,publicBookingEnabled:enabled,bookingMinNoticeHours:minNoticeHours,bookingHorizonDays:horizonDays},
            }),
            prisma.membership.updateMany({where:{clinicId},data:{acceptsOnlineBooking:false}}),
            prisma.membership.updateMany({
                where:{clinicId,role:{in:PRACTITIONER_ROLES},userId:{in:practitionerIds}},
                data:{acceptsOnlineBooking:true},
            }),
            prisma.consultationType.updateMany({where:{clinicId},data:{publicBookable:false}}),
            prisma.consultationType.updateMany({where:{clinicId,id:{in:typeIds}},data:{publicBookable:true}}),
        ]);
    }catch(error){
        if(isUniqueViolation(error)){
            return NextResponse.json({error:"Cette adresse est déjà utilisée par un autre cabinet"},{status:409});
        }
        throw error;
    }
    await logAudit({
        action:"booking.settings_update",
        actor:{id:auth.user.id,email:auth.user.email},
        clinicId,
        targetType:"Clinic",
        targetId:clinicId,
        metadata:{enabled,practitioners:practitionerIds.length,types:typeIds.length},
    });
    return NextResponse.json({ok:true});
}
