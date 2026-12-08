import Link from "next/link";
import { redirect } from "next/navigation";
import AppShell from "@/components/AppShell";
import ConsultationTypesSection from "@/components/agenda/ConsultationTypesSection";
import TimeOffSection from "@/components/agenda/TimeOffSection";
import WorkingHoursSection from "@/components/agenda/WorkingHoursSection";
import BookingSettingsSection from "@/components/agenda/BookingSettingsSection";
import { getAppUrl } from "@/lib/mail";
import { getCurrentUser } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { can } from "@/lib/permissions";
import { canManageSchedule, getClinicTimezone, listPractitioners } from "@/lib/appointments";
import { formatTime, todayIn, utcToLocal } from "@/lib/tz";

export const instant=false;

function Card({title,subtitle,children}:{title:string;subtitle?:string;children:React.ReactNode}){
    return(
        <section className="rounded-card border border-border bg-surface p-6 shadow-card">
            <h2 className="text-lg font-semibold">{title}</h2>
            {subtitle && <p className="mt-1 text-sm text-muted">{subtitle}</p>}
            <div className="mt-5">{children}</div>
        </section>
    );
}

export default async function AgendaSettingsPage(){
    const user=await getCurrentUser();
    if(!user){
        redirect("/login");
    }
    if(!user.role || !user.clinicId || !can(user.role,"appointments","read")){
        redirect("/dashboard");
    }
    const clinicId=user.clinicId;
    const role=user.role;
    const isAdmin=role==="ADMIN";

    const [timezone,practitioners,types,hours,timeOffs]=await Promise.all([
        getClinicTimezone(clinicId),
        listPractitioners(clinicId),
        prisma.consultationType.findMany({
            where:{clinicId},
            orderBy:[{active:"desc"},{name:"asc"}],
            select:{id:true,name:true,durationMinutes:true,priceMinor:true,active:true},
        }),
        prisma.workingHours.findMany({
            where:{clinicId},
            orderBy:[{weekday:"asc"},{startMinute:"asc"}],
            select:{practitionerId:true,weekday:true,startMinute:true,endMinute:true},
        }),
        prisma.timeOff.findMany({
            where:{clinicId,endsAt:{gt:new Date()}},
            orderBy:{startsAt:"asc"},
            select:{id:true,practitionerId:true,startsAt:true,endsAt:true,label:true},
        }),
    ]);

    //réglages de la réservation en ligne : réservés aux administrateurs
    const booking=isAdmin
        ? await Promise.all([
            prisma.clinic.findUnique({
                where:{id:clinicId},
                select:{name:true,slug:true,publicBookingEnabled:true,bookingMinNoticeHours:true,bookingHorizonDays:true},
            }),
            prisma.membership.findMany({
                where:{clinicId,role:{in:["PRACTITIONER","ADMIN"]}},
                select:{acceptsOnlineBooking:true,user:{select:{id:true,name:true,email:true}}},
                orderBy:{createdAt:"asc"},
            }),
        ])
        : null;
    let appUrl="";
    try{
        appUrl=getAppUrl();
    }catch{
        appUrl="";
    }

    //praticiens dont CET utilisateur peut modifier les horaires et congés
    const manageable=practitioners.filter((p)=>canManageSchedule({id:user.id,role},p.id)).map((p)=>p.id);

    const hoursByPractitioner:Record<string,{weekday:number;start:string;end:string}[]>={};
    for(const h of hours){
        (hoursByPractitioner[h.practitionerId] ??= []).push({weekday:h.weekday,start:formatTime(h.startMinute),end:formatTime(h.endMinute)});
    }

    const bookable=new Set(
        isAdmin
            ? (await prisma.consultationType.findMany({where:{clinicId,publicBookable:true},select:{id:true}})).map((t)=>t.id)
            : []
    );
    const names=new Map(practitioners.map((p)=>[p.id,p.name]));
    const items=timeOffs.map((t)=>({
        id:t.id,
        practitionerId:t.practitionerId,
        practitionerName:t.practitionerId ? names.get(t.practitionerId) ?? null : null,
        from:utcToLocal(t.startsAt.getTime(),timezone).dateStr,
        to:utcToLocal(t.endsAt.getTime()-1,timezone).dateStr,
        label:t.label,
        canDelete:t.practitionerId===null ? isAdmin : canManageSchedule({id:user.id,role},t.practitionerId),
    }));
    const scopes=[
        ...practitioners.filter((p)=>manageable.includes(p.id)).map((p)=>({value:p.id,label:`Congé · ${p.name}`})),
        ...(isAdmin ? [{value:"",label:"Tout le cabinet (jour férié / fermeture)"}] : []),
    ];

    return(
        <AppShell user={user} active="agenda">
            <Link href="/agenda" className="text-sm font-medium text-brand-600 hover:underline">← Agenda</Link>
            <h1 className="mt-3 text-3xl font-bold tracking-tight">Horaires &amp; réglages</h1>
            <p className="mt-1.5 text-muted">Fuseau horaire du cabinet : {timezone}</p>

            <div className="mt-8 flex flex-col gap-6">
                <Card title="Types de consultation" subtitle="Durée et tarif proposés à la prise de rendez-vous.">
                    <ConsultationTypesSection types={types} canEdit={isAdmin} />
                </Card>
                <Card title="Horaires de travail">
                    <WorkingHoursSection practitioners={practitioners} manageable={manageable} hours={hoursByPractitioner} />
                </Card>
                <Card title="Congés et jours fériés" subtitle="Aucun créneau n'est proposé pendant ces périodes. Les jours fériés ne sont pas pré-remplis : ils varient selon le pays.">
                    <TimeOffSection items={items} scopes={scopes} today={todayIn(timezone)} />
                </Card>
                {isAdmin && booking && booking[0] && (
                    <Card title="Réservation en ligne" subtitle="Page publique où les patients demandent un rendez-vous. Désactivée tant que vous ne l'activez pas.">
                        <BookingSettingsSection
                            clinicName={booking[0].name}
                            appUrl={appUrl}
                            initial={{
                                enabled:booking[0].publicBookingEnabled,
                                slug:booking[0].slug,
                                minNoticeHours:booking[0].bookingMinNoticeHours,
                                horizonDays:booking[0].bookingHorizonDays,
                            }}
                            practitioners={booking[1].map((m)=>({id:m.user.id,name:m.user.name ?? m.user.email,accepts:m.acceptsOnlineBooking}))}
                            types={types.filter((t)=>t.active).map((t)=>({id:t.id,name:t.name,publicBookable:bookable.has(t.id)}))}
                        />
                    </Card>
                )}
            </div>
        </AppShell>
    );
}
