import Link from "next/link";
import { redirect } from "next/navigation";
import AppShell from "@/components/AppShell";
import AgendaGrid from "@/components/agenda/AgendaGrid";
import { getCurrentUser } from "@/lib/session";
import { can } from "@/lib/permissions";
import { buildAgenda } from "@/lib/agenda-view";
import { getClinicTimezone, listPractitioners } from "@/lib/appointments";
import { addDaysStr, isValidDateStr, mondayOf, todayIn } from "@/lib/tz";

export const instant=false;

function first(value:string|string[]|undefined){
    return Array.isArray(value) ? value[0] : value;
}

//date "AAAA-MM-JJ" -> "jeudi 26 novembre" (la date est calendaire, pas un instant : timeZone UTC)
function longDate(dateStr:string,options:Intl.DateTimeFormatOptions){
    const [y,m,d]=dateStr.split("-").map(Number);
    return new Date(Date.UTC(y,m-1,d)).toLocaleDateString("fr-FR",{timeZone:"UTC",...options});
}

export default async function AgendaPage(props:PageProps<"/agenda">){
    const user=await getCurrentUser();
    if(!user){
        redirect("/login");
    }
    if(!user.role || !user.clinicId || !can(user.role,"appointments","read")){
        redirect("/dashboard");
    }
    const clinicId=user.clinicId;
    const canWrite=can(user.role,"appointments","write");

    const [timezone,practitioners]=await Promise.all([
        getClinicTimezone(clinicId),
        listPractitioners(clinicId),
    ]);

    const sp=await props.searchParams;
    const today=todayIn(timezone);
    const rawDate=first(sp.date);
    const dateStr=rawDate && isValidDateStr(rawDate) ? rawDate : today;
    const view=first(sp.vue)==="semaine" ? "semaine" : "jour";

    //praticien affiché : celui choisi, sinon soi-même si on est praticien, sinon tous (vue jour)
    const wanted=first(sp.praticien);
    const own=practitioners.find((p)=>p.id===user.id);
    let selected:string="tous";
    if(wanted && practitioners.some((p)=>p.id===wanted)) selected=wanted;
    else if(!wanted && own) selected=own.id;
    //la vue semaine montre UN praticien
    if(view==="semaine" && selected==="tous") selected=own?.id ?? practitioners[0]?.id ?? "tous";

    const shown=selected==="tous" ? practitioners : practitioners.filter((p)=>p.id===selected);
    const weekStart=mondayOf(dateStr);

    const {columns,gridStart,gridEnd}=shown.length>0
        ? await buildAgenda({clinicId,timezone,view,dateStr,practitioners:shown,weekStart})
        : {columns:[],gridStart:480,gridEnd:1140};

    const link=(overrides:{vue?:string;date?:string;praticien?:string})=>{
        const query=new URLSearchParams({
            vue:overrides.vue ?? view,
            date:overrides.date ?? dateStr,
            praticien:overrides.praticien ?? selected,
        });
        return `/agenda?${query.toString()}`;
    };
    const step=view==="jour" ? 1 : 7;
    const title=view==="jour"
        ? longDate(dateStr,{weekday:"long",day:"numeric",month:"long",year:"numeric"})
        : `Semaine du ${longDate(weekStart,{day:"numeric",month:"long"})} au ${longDate(addDaysStr(weekStart,6),{day:"numeric",month:"long",year:"numeric"})}`;

    const pill=(active:boolean)=>`rounded-full px-3 py-1.5 text-sm font-medium transition ${active ? "bg-brand-gradient text-white shadow-sm" : "border border-border bg-surface hover:bg-surface-muted"}`;
    const newHref=`/agenda/new?date=${dateStr}${selected!=="tous" ? `&praticien=${selected}` : ""}`;

    return(
        <AppShell user={user} active="agenda">
            <div className="flex flex-wrap items-end justify-between gap-4">
                <div>
                    <h1 className="text-3xl font-bold tracking-tight">Agenda</h1>
                    <p className="mt-1.5 capitalize text-muted">{title}</p>
                </div>
                <div className="flex flex-wrap gap-3">
                    <Link href="/agenda/attente" className="rounded-control border border-border bg-surface px-4 py-2.5 text-sm font-semibold hover:bg-surface-muted">
                        Liste d&apos;attente
                    </Link>
                    <Link href="/agenda/reglages" className="rounded-control border border-border bg-surface px-4 py-2.5 text-sm font-semibold hover:bg-surface-muted">
                        Horaires &amp; réglages
                    </Link>
                    {canWrite && (
                        <Link href={newHref} className="bg-brand-gradient rounded-control px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:brightness-105">
                            + Nouveau rendez-vous
                        </Link>
                    )}
                </div>
            </div>

            <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
                <nav className="flex items-center gap-2" aria-label="Navigation de date">
                    <Link href={link({date:addDaysStr(dateStr,-step)})} className={pill(false)} aria-label="Précédent">←</Link>
                    <Link href={link({date:today})} className={pill(false)}>Aujourd&apos;hui</Link>
                    <Link href={link({date:addDaysStr(dateStr,step)})} className={pill(false)} aria-label="Suivant">→</Link>
                </nav>
                <nav className="flex items-center gap-2" aria-label="Vue">
                    <Link href={link({vue:"jour"})} className={pill(view==="jour")}>Jour</Link>
                    <Link href={link({vue:"semaine"})} className={pill(view==="semaine")}>Semaine</Link>
                </nav>
            </div>

            {practitioners.length>1 && (
                <nav className="mt-4 flex flex-wrap items-center gap-2" aria-label="Praticien">
                    {view==="jour" && <Link href={link({praticien:"tous"})} className={pill(selected==="tous")}>Tous</Link>}
                    {practitioners.map((p)=>(
                        <Link key={p.id} href={link({praticien:p.id})} className={pill(selected===p.id)}>{p.name}</Link>
                    ))}
                </nav>
            )}

            <div className="mt-6">
                {shown.length===0 ? (
                    <p className="rounded-card border border-border bg-surface p-8 text-center text-muted shadow-card">
                        Aucun praticien dans ce cabinet.
                    </p>
                ) : (
                    <AgendaGrid
                        columns={columns}
                        gridStart={gridStart}
                        gridEnd={gridEnd}
                        headerLabel={(c)=>view==="jour" ? c.title : longDate(c.dateStr,{weekday:"short",day:"numeric"})}
                        headerHref={view==="semaine" ? (c)=>link({vue:"jour",date:c.dateStr}) : undefined}
                    />
                )}
            </div>

            <ul className="mt-4 flex flex-wrap gap-x-5 gap-y-1 text-xs text-muted">
                <li><span className="mr-1.5 inline-block h-2.5 w-2.5 rounded-sm bg-amber-300" />À confirmer</li>
                <li><span className="mr-1.5 inline-block h-2.5 w-2.5 rounded-sm bg-brand-400" />Confirmé</li>
                <li><span className="mr-1.5 inline-block h-2.5 w-2.5 rounded-sm bg-slate-400" />Terminé</li>
                <li>Zone grisée : hors horaires · zone hachurée : congé ou fermeture</li>
                <li>Les rendez-vous annulés ou « absent » n&apos;apparaissent pas.</li>
            </ul>
        </AppShell>
    );
}
