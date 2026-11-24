import Link from "next/link";
import { redirect } from "next/navigation";
import AppShell from "@/components/AppShell";
import { getCurrentUser } from "@/lib/session";
import { can } from "@/lib/permissions";
import { searchPatients } from "@/lib/patient-search";

export const instant=false;

//construit un lien en conservant les filtres
function href(params:Record<string,string|undefined>){
    const query=new URLSearchParams();
    for(const [key,value] of Object.entries(params)){
        if(value) query.set(key,value);
    }
    const text=query.toString();
    return text ? `/patients?${text}` : "/patients";
}

function first(value:string|string[]|undefined){
    return Array.isArray(value) ? value[0] : value;
}

export default async function PatientsPage(props:PageProps<"/patients">){
    const user=await getCurrentUser();
    if(!user){
        redirect("/login");
    }
    if(!user.role || !user.clinicId || !can(user.role,"patients","read")){
        redirect("/dashboard");
    }
    const canWrite=can(user.role,"patients","write");
    const canExport=can(user.role,"patients","export");

    const sp=await props.searchParams;
    const q=first(sp.q)?.slice(0,100);
    const tag=first(sp.tag)?.slice(0,30);
    const statut=first(sp.statut);
    const page=Math.max(1,Number(first(sp.page)) || 1);

    const {patients,total,pageSize}=await searchPatients(user.clinicId,{q,tag,statut,page});
    const pages=Math.max(1,Math.ceil(total/pageSize));
    const filters={q,tag,statut};

    return(
        <AppShell user={user} active="patients">
            <div className="flex flex-wrap items-end justify-between gap-4">
                <div>
                    <h1 className="text-3xl font-bold tracking-tight">Patients</h1>
                    <p className="mt-1.5 text-muted">{total} résultat{total>1?"s":""}</p>
                </div>
                {(canWrite || canExport) && (
                    <div className="flex flex-wrap gap-3">
                        {canExport && (
                            // téléchargement de fichier (route API) : une balise <a> est voulue, pas <Link>
                            // eslint-disable-next-line @next/next/no-html-link-for-pages
                            <a href="/api/patients/export" className="rounded-control border border-border bg-surface px-4 py-2.5 text-sm font-semibold hover:bg-surface-muted">
                                Exporter (CSV)
                            </a>
                        )}
                        <Link href="/patients/import" className="rounded-control border border-border bg-surface px-4 py-2.5 text-sm font-semibold hover:bg-surface-muted">
                            Importer (CSV)
                        </Link>
                        <Link href="/patients/new" className="bg-brand-gradient rounded-control px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:brightness-105">
                            + Nouveau patient
                        </Link>
                    </div>
                )}
            </div>

            <form method="GET" action="/patients" className="mt-6 grid gap-3 rounded-card border border-border bg-surface p-4 shadow-card sm:grid-cols-[1fr_12rem_10rem_auto]">
                <input name="q" defaultValue={q} placeholder="Rechercher : nom, prénom, email, téléphone…" aria-label="Recherche"
                    className="rounded-control border border-border bg-surface px-3.5 py-2.5 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-ring/30" />
                <input name="tag" defaultValue={tag} placeholder="Étiquette" aria-label="Étiquette"
                    className="rounded-control border border-border bg-surface px-3.5 py-2.5 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-ring/30" />
                <select name="statut" defaultValue={statut ?? "actifs"} aria-label="Statut"
                    className="rounded-control border border-border bg-surface px-3.5 py-2.5 text-sm">
                    <option value="actifs">Actifs</option>
                    <option value="archives">Archivés</option>
                    <option value="tous">Tous</option>
                </select>
                <button type="submit" className="bg-brand-gradient rounded-control px-5 py-2.5 text-sm font-semibold text-white">Filtrer</button>
            </form>

            <section className="mt-6 overflow-x-auto rounded-card border border-border bg-surface shadow-card">
                <table className="w-full min-w-[36rem] text-left text-sm">
                    <thead>
                        <tr className="border-b border-border text-muted">
                            <th className="px-5 py-3 font-medium">Patient</th>
                            <th className="px-3 py-3 font-medium">Naissance</th>
                            <th className="px-3 py-3 font-medium">Contact</th>
                            <th className="px-3 py-3 font-medium">Étiquettes</th>
                        </tr>
                    </thead>
                    <tbody>
                        {patients.length===0 && (
                            <tr><td colSpan={4} className="px-5 py-8 text-center text-muted">Aucun patient trouvé.</td></tr>
                        )}
                        {patients.map((p)=>(
                            <tr key={p.id} className="border-b border-border last:border-0 hover:bg-surface-muted">
                                <td className="px-5 py-3">
                                    <Link href={`/patients/${p.id}`} className="font-medium text-brand-700 hover:underline dark:text-brand-300">
                                        {p.lastName.toUpperCase()} {p.firstName}
                                    </Link>
                                    {p.archivedAt && <span className="ml-2 rounded-full bg-surface-muted px-2 py-0.5 text-xs text-muted">archivé</span>}
                                </td>
                                <td className="px-3 py-3 text-muted">
                                    {p.birthDate ? p.birthDate.toLocaleDateString("fr-FR",{timeZone:"UTC"}) : "—"}
                                </td>
                                <td className="px-3 py-3 text-muted">
                                    <div>{p.phone ?? "—"}</div>
                                    <div className="text-xs">{p.email ?? ""}</div>
                                </td>
                                <td className="px-3 py-3">
                                    <div className="flex flex-wrap gap-1.5">
                                        {p.tags.map((t)=>(
                                            <Link key={t} href={href({...filters,tag:t})} className="rounded-full bg-brand-100 px-2.5 py-0.5 text-xs font-medium text-brand-800">
                                                {t}
                                            </Link>
                                        ))}
                                    </div>
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </section>

            {pages>1 && (
                <nav className="mt-6 flex items-center justify-between text-sm" aria-label="Pagination">
                    {page>1
                        ? <Link href={href({...filters,page:String(page-1)})} className="font-medium text-brand-600 hover:underline">← Précédent</Link>
                        : <span />}
                    <span className="text-muted">Page {page} / {pages}</span>
                    {page<pages
                        ? <Link href={href({...filters,page:String(page+1)})} className="font-medium text-brand-600 hover:underline">Suivant →</Link>
                        : <span />}
                </nav>
            )}
        </AppShell>
    );
}
