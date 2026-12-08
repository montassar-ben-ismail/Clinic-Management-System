import Link from "next/link";
import { redirect } from "next/navigation";
import AppShell from "@/components/AppShell";
import WaitlistAddForm from "@/components/agenda/WaitlistAddForm";
import WaitlistBoard, { type WaitlistItem } from "@/components/agenda/WaitlistBoard";
import { getCurrentUser } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { can } from "@/lib/permissions";
import { getClinicTimezone, listPractitioners, suggestSlots } from "@/lib/appointments";
import { addDaysStr, todayIn } from "@/lib/tz";

export const instant=false;

const MAX_ENTRIES=30;

export default async function WaitlistPage(){
    const user=await getCurrentUser();
    if(!user){
        redirect("/login");
    }
    if(!user.role || !user.clinicId || !can(user.role,"appointments","read")){
        redirect("/dashboard");
    }
    const clinicId=user.clinicId;
    const canWrite=can(user.role,"appointments","write");

    const [timezone,practitioners,types,entries]=await Promise.all([
        getClinicTimezone(clinicId),
        listPractitioners(clinicId),
        prisma.consultationType.findMany({
            where:{clinicId},
            select:{id:true,name:true,durationMinutes:true,active:true},
        }),
        prisma.waitlistEntry.findMany({
            where:{clinicId,status:{in:["WAITING","OFFERED"]}},
            orderBy:{createdAt:"asc"},
            take:MAX_ENTRIES,
            include:{patient:{select:{firstName:true,lastName:true,anonymizedAt:true}}},
        }),
    ]);
    const typeById=new Map(types.map((t)=>[t.id,t]));
    const practitionerName=new Map(practitioners.map((p)=>[p.id,p.name]));
    const iso=(d:Date)=>d.toISOString().slice(0,10);

    //créneaux libres qui correspondent à chaque demande (calculés avec les règles de planning)
    const items:WaitlistItem[]=await Promise.all(entries.map(async (entry)=>{
        const type=typeById.get(entry.consultationTypeId);
        const suggestions=type
            ? await suggestSlots({
                clinicId,timezone,
                practitionerIds:entry.practitionerId ? [entry.practitionerId] : practitioners.map((p)=>p.id),
                patientId:entry.patientId,
                durationMinutes:type.durationMinutes,
                fromDate:iso(entry.dateFrom),
                toDate:iso(entry.dateTo),
                limit:4,
            })
            : [];
        return {
            id:entry.id,
            patientId:entry.patientId,
            patientName:`${entry.patient.lastName.toUpperCase()} ${entry.patient.firstName}`,
            typeName:type?.name ?? "—",
            practitionerLabel:entry.practitionerId ? practitionerName.get(entry.practitionerId) ?? "—" : "Tous les praticiens",
            dateFrom:iso(entry.dateFrom),
            dateTo:iso(entry.dateTo),
            status:entry.status as "WAITING" | "OFFERED",
            notes:entry.notes,
            suggestions:suggestions.map((s)=>({...s,practitionerName:practitionerName.get(s.practitionerId) ?? "—"})),
        };
    }));

    const today=todayIn(timezone);
    const activeTypes=types.filter((t)=>t.active);

    return(
        <AppShell user={user} active="agenda">
            <Link href="/agenda" className="text-sm font-medium text-brand-600 hover:underline">← Agenda</Link>
            <h1 className="mt-3 text-3xl font-bold tracking-tight">Liste d&apos;attente</h1>
            <p className="mt-1.5 text-muted">Patients qui souhaitent un créneau plus tôt. Quand une place se libère, elle apparaît ici.</p>

            <div className="mt-8 flex flex-col gap-6">
                <section className="rounded-card border border-border bg-surface p-6 shadow-card">
                    <WaitlistBoard items={items} canWrite={canWrite} />
                    {entries.length>=MAX_ENTRIES && (
                        <p className="mt-4 text-xs text-muted">Seules les {MAX_ENTRIES} premières demandes sont affichées.</p>
                    )}
                </section>

                {canWrite && (
                    <section className="rounded-card border border-border bg-surface p-6 shadow-card">
                        <h2 className="mb-5 text-lg font-semibold">Ajouter un patient</h2>
                        {activeTypes.length===0 || practitioners.length===0 ? (
                            <p className="text-sm text-muted">Créez d&apos;abord un type de consultation et un praticien dans les réglages de l&apos;agenda.</p>
                        ) : (
                            <WaitlistAddForm
                                practitioners={practitioners}
                                types={activeTypes.map((t)=>({id:t.id,name:t.name}))}
                                today={today}
                                defaultTo={addDaysStr(today,30)}
                            />
                        )}
                    </section>
                )}
            </div>
        </AppShell>
    );
}
