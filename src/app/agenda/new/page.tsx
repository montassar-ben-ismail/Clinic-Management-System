import Link from "next/link";
import { redirect } from "next/navigation";
import AppShell from "@/components/AppShell";
import AppointmentForm from "@/components/agenda/AppointmentForm";
import { getCurrentUser } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { can } from "@/lib/permissions";
import { getClinicTimezone, listPractitioners } from "@/lib/appointments";
import { isValidDateStr, todayIn } from "@/lib/tz";

export const instant=false;

function first(value:string|string[]|undefined){
    return Array.isArray(value) ? value[0] : value;
}

export default async function NewAppointmentPage(props:PageProps<"/agenda/new">){
    const user=await getCurrentUser();
    if(!user){
        redirect("/login");
    }
    if(!user.role || !user.clinicId || !can(user.role,"appointments","write")){
        redirect("/agenda");
    }
    const clinicId=user.clinicId;
    const sp=await props.searchParams;

    const [timezone,practitioners,types]=await Promise.all([
        getClinicTimezone(clinicId),
        listPractitioners(clinicId),
        prisma.consultationType.findMany({
            where:{clinicId,active:true},
            orderBy:{name:"asc"},
            select:{id:true,name:true,durationMinutes:true,priceMinor:true},
        }),
    ]);

    const rawDate=first(sp.date);
    const defaultDate=rawDate && isValidDateStr(rawDate) ? rawDate : todayIn(timezone);
    const wanted=first(sp.praticien);
    const defaultPractitionerId=
        practitioners.find((p)=>p.id===wanted)?.id
        ?? practitioners.find((p)=>p.id===user.id)?.id
        ?? practitioners[0]?.id
        ?? "";

    //patient pré-sélectionné (lien "Prendre rendez-vous" depuis sa fiche) : vérifié dans CE cabinet
    const patientId=first(sp.patient);
    const patient=patientId
        ? await prisma.patient.findFirst({
            where:{id:patientId,clinicId,archivedAt:null,anonymizedAt:null},
            select:{id:true,firstName:true,lastName:true},
        })
        : null;

    const ready=practitioners.length>0 && types.length>0;

    return(
        <AppShell user={user} active="agenda">
            <Link href="/agenda" className="text-sm font-medium text-brand-600 hover:underline">← Agenda</Link>
            <h1 className="mt-3 text-3xl font-bold tracking-tight">Nouveau rendez-vous</h1>
            <section className="mt-8 rounded-card border border-border bg-surface p-6 shadow-card">
                {!ready ? (
                    <div className="text-sm text-muted">
                        <p>Avant de prendre un rendez-vous, il faut :</p>
                        <ul className="mt-2 list-disc pl-5">
                            {types.length===0 && <li>au moins un <strong>type de consultation</strong> (durée et tarif) ;</li>}
                            {practitioners.length===0 && <li>au moins un <strong>praticien</strong> dans le cabinet ;</li>}
                            <li>des <strong>horaires de travail</strong> pour le praticien.</li>
                        </ul>
                        <Link href="/agenda/reglages" className="mt-4 inline-block font-semibold text-brand-600 hover:underline">
                            Ouvrir les réglages de l&apos;agenda →
                        </Link>
                    </div>
                ) : (
                    <AppointmentForm
                        practitioners={practitioners}
                        types={types}
                        defaultDate={defaultDate}
                        defaultPractitionerId={defaultPractitionerId}
                        initialPatient={patient ? {id:patient.id,label:`${patient.lastName.toUpperCase()} ${patient.firstName}`} : null}
                    />
                )}
            </section>
        </AppShell>
    );
}
