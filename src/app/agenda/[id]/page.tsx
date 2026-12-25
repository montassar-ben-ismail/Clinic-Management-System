import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import AppShell from "@/components/AppShell";
import AppointmentActions from "@/components/agenda/AppointmentActions";
import OpenConsultationButton from "@/components/consultations/OpenConsultationButton";
import { canReadConsultation } from "@/lib/consultations";
import { getCurrentUser } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { can } from "@/lib/permissions";
import { getClinicTimezone, listPractitioners } from "@/lib/appointments";
import { STATUS_LABELS, type StatusName } from "@/lib/scheduling-core";
import { formatTime, hasStarted, utcToLocal } from "@/lib/tz";
import { formatPrice } from "@/lib/money";

export const instant=false;

const BADGE:Record<StatusName,string>={
    REQUESTED:"bg-amber-100 text-amber-900",
    CONFIRMED:"bg-brand-100 text-brand-900",
    COMPLETED:"bg-slate-200 text-slate-800",
    CANCELLED:"bg-slate-100 text-slate-500",
    NO_SHOW:"bg-slate-100 text-slate-500",
};

export default async function AppointmentPage(props:PageProps<"/agenda/[id]">){
    const user=await getCurrentUser();
    if(!user){
        redirect("/login");
    }
    if(!user.role || !user.clinicId || !can(user.role,"appointments","read")){
        redirect("/dashboard");
    }
    const clinicId=user.clinicId;
    const canWrite=can(user.role,"appointments","write");

    const { id }=await props.params;
    //le filtre clinicId empêche d'ouvrir le rendez-vous d'un autre cabinet
    const appointment=await prisma.appointment.findFirst({
        where:{id,clinicId},
        include:{
            patient:{select:{id:true,firstName:true,lastName:true,anonymizedAt:true}},
            practitioner:{select:{name:true,email:true}},
        },
    });
    if(!appointment){
        notFound();
    }

    //consultation liée : visible seulement si l'utilisateur a le droit de la lire
    const consultation=can(user.role,"consultations","read")
        ? await prisma.consultation.findFirst({where:{appointmentId:appointment.id,clinicId},select:{id:true,status:true,authorId:true}})
        : null;
    const visibleConsultation=consultation && canReadConsultation(user,consultation.authorId) ? consultation : null;
    //seul le praticien du rendez-vous peut ouvrir le compte rendu
    const mayOpenConsultation=!visibleConsultation
        && can(user.role,"consultations","write")
        && appointment.practitionerId===user.id
        && (appointment.status==="CONFIRMED" || appointment.status==="COMPLETED");

    const [timezone,practitioners]=await Promise.all([
        getClinicTimezone(clinicId),
        listPractitioners(clinicId),
    ]);
    const start=utcToLocal(appointment.startsAt.getTime(),timezone);
    const end=utcToLocal(appointment.endsAt.getTime(),timezone);
    const [y,m,d]=start.dateStr.split("-").map(Number);
    const dateLabel=new Date(Date.UTC(y,m-1,d)).toLocaleDateString("fr-FR",{timeZone:"UTC",weekday:"long",day:"numeric",month:"long",year:"numeric"});
    const patientName=appointment.patient.anonymizedAt
        ? "Patient anonymisé"
        : `${appointment.patient.lastName.toUpperCase()} ${appointment.patient.firstName}`;

    const rows:[string,React.ReactNode][]=[
        ["Patient",appointment.patient.anonymizedAt
            ? patientName
            : <Link key="p" href={`/patients/${appointment.patient.id}`} className="font-medium text-brand-600 hover:underline">{patientName}</Link>],
        ["Praticien",appointment.practitioner.name ?? appointment.practitioner.email],
        ["Date",<span key="d" className="capitalize">{dateLabel}</span>],
        ["Horaire",`${formatTime(start.minutes)} – ${formatTime(end.minutes)}`],
        ["Consultation",`${appointment.typeName} · ${formatPrice(appointment.priceMinor)}`],
        ...(appointment.seriesId ? [["Récurrence","Fait partie d'une série de rendez-vous"] as [string,React.ReactNode]] : []),
        ...(appointment.bookedOnline ? [["Origine","Demande faite en ligne par le patient"] as [string,React.ReactNode]] : []),
        ...(appointment.notes ? [["Note",appointment.notes] as [string,React.ReactNode]] : []),
    ];

    return(
        <AppShell user={user} active="agenda">
            <Link href={`/agenda?vue=jour&date=${start.dateStr}&praticien=${appointment.practitionerId}`} className="text-sm font-medium text-brand-600 hover:underline">← Agenda</Link>
            <div className="mt-3 flex flex-wrap items-center gap-3">
                <h1 className="text-3xl font-bold tracking-tight">Rendez-vous</h1>
                <span className={`rounded-full px-3 py-1 text-xs font-semibold ${BADGE[appointment.status]}`}>
                    {STATUS_LABELS[appointment.status]}
                </span>
            </div>

            <div className="mt-8 flex flex-col gap-6">
                <section className="rounded-card border border-border bg-surface p-6 shadow-card">
                    <dl className="grid gap-4 sm:grid-cols-[10rem_1fr]">
                        {rows.map(([label,value])=>(
                            <div key={label} className="contents">
                                <dt className="text-sm text-muted">{label}</dt>
                                <dd className="text-sm">{value}</dd>
                            </div>
                        ))}
                    </dl>
                </section>

                {(visibleConsultation || mayOpenConsultation) && (
                    <section className="rounded-card border border-border bg-surface p-6 shadow-card">
                        <h2 className="mb-4 text-lg font-semibold">Consultation</h2>
                        {visibleConsultation ? (
                            <Link href={`/consultations/${visibleConsultation.id}`} className="text-sm font-semibold text-brand-600 hover:underline">
                                {visibleConsultation.status==="SIGNED" ? "Voir le compte rendu signé →" : "Reprendre le brouillon de compte rendu →"}
                            </Link>
                        ) : (
                            <OpenConsultationButton appointmentId={appointment.id} label="Ouvrir la consultation" />
                        )}
                    </section>
                )}

                {can(user.role,"billing","write") && appointment.status!=="CANCELLED" && appointment.status!=="NO_SHOW" && !appointment.patient.anonymizedAt && (
                    <section className="rounded-card border border-border bg-surface p-6 shadow-card">
                        <h2 className="mb-4 text-lg font-semibold">Facturation</h2>
                        <div className="flex flex-wrap gap-4 text-sm font-semibold">
                            <Link href={`/facturation/nouveau?type=facture&rdv=${appointment.id}`} className="text-brand-600 hover:underline">Facturer ce rendez-vous →</Link>
                            <Link href={`/facturation/nouveau?type=proforma&rdv=${appointment.id}`} className="text-brand-600 hover:underline">Établir un proforma →</Link>
                        </div>
                    </section>
                )}

                {canWrite && (
                    <section className="rounded-card border border-border bg-surface p-6 shadow-card">
                        <h2 className="mb-4 text-lg font-semibold">Actions</h2>
                        <AppointmentActions
                            appointmentId={appointment.id}
                            status={appointment.status}
                            started={hasStarted(appointment.startsAt)}
                            practitioners={practitioners}
                            practitionerId={appointment.practitionerId}
                            date={start.dateStr}
                            inSeries={appointment.seriesId!==null}
                        />
                    </section>
                )}
            </div>
        </AppShell>
    );
}
