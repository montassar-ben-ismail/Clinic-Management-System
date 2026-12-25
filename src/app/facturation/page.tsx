import Link from "next/link";
import { redirect } from "next/navigation";
import AppShell from "@/components/AppShell";
import { getCurrentUser } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { can } from "@/lib/permissions";
import { formatMoney } from "@/lib/money";
import { PAYMENT_STATUS_LABELS } from "@/lib/billing-core";
import { balancesFor, invoiceListSelect, outstandingTotal } from "@/lib/billing";
import type { Prisma } from "@/generated/prisma/client";

export const instant=false;

const PAGE_SIZE=20;

const STATUS_LABEL:Record<string,string>={DRAFT:"Brouillon",ISSUED:"Émis",CANCELLED:"Annulé",CONVERTED:"Converti"};
const STATUS_STYLE:Record<string,string>={
    DRAFT:"bg-amber-100 text-amber-900",
    ISSUED:"bg-brand-100 text-brand-900",
    CANCELLED:"bg-slate-100 text-slate-500",
    CONVERTED:"bg-slate-200 text-slate-800",
};

function first(value:string|string[]|undefined){
    return Array.isArray(value) ? value[0] : value;
}

export default async function BillingPage(props:PageProps<"/facturation">){
    const user=await getCurrentUser();
    if(!user){
        redirect("/login");
    }
    if(!user.role || !user.clinicId || !can(user.role,"billing","read")){
        redirect("/dashboard");
    }
    const clinicId=user.clinicId;
    const canWrite=can(user.role,"billing","write");
    const isAdmin=can(user.role,"clinic","write");

    const sp=await props.searchParams;
    const type=first(sp.type);
    const state=first(sp.etat);
    const q=first(sp.q)?.trim().slice(0,100);
    const patient=first(sp.patient)?.slice(0,100);
    const page=Math.max(1,Number(first(sp.page)) || 1);

    const where:Prisma.InvoiceWhereInput={
        clinicId,
        ...(type==="proforma" ? {kind:"PROFORMA" as const} : type==="facture" ? {kind:"INVOICE" as const} : {}),
        ...(state==="brouillon" ? {status:"DRAFT" as const} : state==="emis" ? {status:"ISSUED" as const} : state==="annule" ? {status:"CANCELLED" as const} : {}),
        ...(patient ? {patientId:patient} : {}),
        ...(q ? {OR:[{number:{contains:q,mode:"insensitive" as const}},{patientName:{contains:q,mode:"insensitive" as const}}]} : {}),
    };
    const [invoices,total,outstanding]=await Promise.all([
        prisma.invoice.findMany({
            where,
            select:invoiceListSelect,
            orderBy:{createdAt:"desc"},
            skip:(page-1)*PAGE_SIZE,
            take:PAGE_SIZE,
        }),
        prisma.invoice.count({where}),
        outstandingTotal(clinicId),
    ]);
    //soldes de la page en une requête
    const balances=await balancesFor(invoices.map((i)=>i.id),new Map(invoices.map((i)=>[i.id,i.totalMinor])));
    const pages=Math.max(1,Math.ceil(total/PAGE_SIZE));

    const link=(over:Record<string,string|undefined>)=>{
        const query=new URLSearchParams();
        const merged={type,etat:state,q,patient,...over};
        for(const [k,v] of Object.entries(merged)) if(v) query.set(k,v);
        const text=query.toString();
        return text ? `/facturation?${text}` : "/facturation";
    };
    const input="rounded-control border border-border bg-surface px-3.5 py-2.5 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-ring/30";

    return(
        <AppShell user={user} active="facturation">
            <div className="flex flex-wrap items-end justify-between gap-4">
                <div>
                    <h1 className="text-3xl font-bold tracking-tight">Facturation</h1>
                    <p className="mt-1.5 text-muted">Montants en dinars tunisiens (TND).</p>
                </div>
                <div className="flex flex-wrap gap-3">
                    <Link href="/facturation/catalogue" className="rounded-control border border-border bg-surface px-4 py-2.5 text-sm font-semibold hover:bg-surface-muted">Catalogue</Link>
                    {isAdmin && <Link href="/facturation/reglages" className="rounded-control border border-border bg-surface px-4 py-2.5 text-sm font-semibold hover:bg-surface-muted">Réglages</Link>}
                    {canWrite && (
                        <>
                            <Link href="/facturation/nouveau?type=proforma" className="rounded-control border border-border bg-surface px-4 py-2.5 text-sm font-semibold hover:bg-surface-muted">+ Proforma</Link>
                            <Link href="/facturation/nouveau?type=facture" className="bg-brand-gradient rounded-control px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:brightness-105">+ Facture</Link>
                        </>
                    )}
                </div>
            </div>

            <section className="mt-6 grid gap-4 sm:grid-cols-2">
                <div className="rounded-card border border-border bg-surface p-5 shadow-card">
                    <p className="text-sm text-muted">Reste à encaisser (factures émises)</p>
                    <p className="mt-1 text-3xl font-bold tracking-tight">{formatMoney(outstanding)}</p>
                </div>
                <div className="rounded-card border border-border bg-surface p-5 shadow-card">
                    <p className="text-sm text-muted">Documents correspondant aux filtres</p>
                    <p className="mt-1 text-3xl font-bold tracking-tight">{total}</p>
                </div>
            </section>

            <form method="GET" action="/facturation" className="mt-6 grid gap-3 rounded-card border border-border bg-surface p-4 shadow-card sm:grid-cols-[1fr_9rem_9rem_auto]">
                {patient && <input type="hidden" name="patient" value={patient} />}
                <input name="q" defaultValue={q} placeholder="Numéro ou nom du patient…" aria-label="Recherche" className={input} />
                <select name="type" defaultValue={type ?? ""} aria-label="Type" className={input}>
                    <option value="">Tous types</option><option value="facture">Factures</option><option value="proforma">Proformas</option>
                </select>
                <select name="etat" defaultValue={state ?? ""} aria-label="État" className={input}>
                    <option value="">Tous états</option><option value="brouillon">Brouillons</option><option value="emis">Émis</option><option value="annule">Annulés</option>
                </select>
                <button type="submit" className="bg-brand-gradient rounded-control px-5 py-2.5 text-sm font-semibold text-white">Filtrer</button>
            </form>

            <section className="mt-6 overflow-x-auto rounded-card border border-border bg-surface shadow-card">
                <table className="w-full min-w-[44rem] text-left text-sm">
                    <thead>
                        <tr className="border-b border-border text-muted">
                            <th className="px-5 py-3 font-medium">Document</th>
                            <th className="px-3 py-3 font-medium">Patient</th>
                            <th className="px-3 py-3 text-right font-medium">Total</th>
                            <th className="px-3 py-3 text-right font-medium">Reste dû</th>
                            <th className="px-3 py-3 font-medium">État</th>
                        </tr>
                    </thead>
                    <tbody>
                        {invoices.length===0 && <tr><td colSpan={5} className="px-5 py-8 text-center text-muted">Aucun document.</td></tr>}
                        {invoices.map((inv)=>{
                            const balance=balances.get(inv.id);
                            const isInvoice=inv.kind==="INVOICE" && inv.status==="ISSUED";
                            return(
                                <tr key={inv.id} className="border-b border-border last:border-0 hover:bg-surface-muted">
                                    <td className="px-5 py-3">
                                        <Link href={`/facturation/${inv.id}`} className="font-medium text-brand-700 hover:underline dark:text-brand-300">
                                            {inv.number ?? (inv.kind==="PROFORMA" ? "Proforma (brouillon)" : "Facture (brouillon)")}
                                        </Link>
                                        <p className="text-xs text-muted">{inv.kind==="PROFORMA" ? "Proforma" : "Facture"} · {(inv.issuedAt ?? inv.createdAt).toLocaleDateString("fr-FR")}</p>
                                    </td>
                                    <td className="px-3 py-3">{inv.patientName}</td>
                                    <td className="px-3 py-3 text-right font-medium">{formatMoney(inv.totalMinor)}</td>
                                    <td className="px-3 py-3 text-right">
                                        {isInvoice && balance ? (
                                            <span className={balance.balanceMinor>0 ? "font-medium text-danger" : "text-success"}>
                                                {formatMoney(balance.balanceMinor)}
                                            </span>
                                        ) : "—"}
                                    </td>
                                    <td className="px-3 py-3">
                                        <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${STATUS_STYLE[inv.status]}`}>{STATUS_LABEL[inv.status]}</span>
                                        {isInvoice && balance && <span className="ml-2 text-xs text-muted">{PAYMENT_STATUS_LABELS[balance.status]}</span>}
                                    </td>
                                </tr>
                            );
                        })}
                    </tbody>
                </table>
            </section>

            {pages>1 && (
                <nav className="mt-6 flex items-center justify-between text-sm" aria-label="Pagination">
                    {page>1 ? <Link href={link({page:String(page-1)})} className="font-medium text-brand-600 hover:underline">← Précédent</Link> : <span />}
                    <span className="text-muted">Page {page} / {pages}</span>
                    {page<pages ? <Link href={link({page:String(page+1)})} className="font-medium text-brand-600 hover:underline">Suivant →</Link> : <span />}
                </nav>
            )}
        </AppShell>
    );
}
