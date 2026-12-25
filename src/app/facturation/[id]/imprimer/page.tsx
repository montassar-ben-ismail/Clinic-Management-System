import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import PrintShell from "@/components/billing/PrintShell";
import { getCurrentUser } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { can } from "@/lib/permissions";
import { logAudit } from "@/lib/audit";
import { formatMoney } from "@/lib/money";
import { balanceOf, bpToPercentText } from "@/lib/billing-core";

export const instant=false;

export const metadata:Metadata={
    title:"Document de facturation",
    robots:{index:false,follow:false},
    referrer:"no-referrer",
};

export default async function PrintInvoicePage(props:PageProps<"/facturation/[id]/imprimer">){
    const user=await getCurrentUser();
    if(!user){
        redirect("/login");
    }
    if(!user.role || !user.clinicId || !can(user.role,"billing","read")){
        redirect("/dashboard");
    }
    const clinicId=user.clinicId;
    const { id }=await props.params;

    const invoice=await prisma.invoice.findFirst({
        where:{id,clinicId},
        include:{lines:{orderBy:{position:"asc"}},payments:true},
    });
    if(!invoice){
        notFound();
    }
    //un brouillon n'a pas de numéro et n'est pas un document valable : on ne l'imprime pas
    if(invoice.status==="DRAFT" || !invoice.number || !invoice.issuedAt){
        return(
            <main className="mx-auto max-w-xl px-6 py-16">
                <h1 className="text-2xl font-bold">Impression impossible</h1>
                <p className="mt-3 text-sm text-muted" role="alert">Seul un document émis (numéroté) peut être imprimé. Émettez d&apos;abord ce brouillon.</p>
                <Link href={`/facturation/${id}`} className="mt-6 inline-block text-sm font-semibold text-brand-600 hover:underline">← Retour au document</Link>
            </main>
        );
    }

    const clinic=await prisma.clinic.findUnique({
        where:{id:clinicId},
        select:{name:true,specialty:true,address:true,phone:true,taxId:true,invoiceFooter:true},
    });
    await logAudit({
        action:"invoice.print",
        actor:{id:user.id,email:user.email},
        clinicId,
        targetType:"Patient",
        targetId:invoice.patientId,
        metadata:{invoiceId:invoice.id,number:invoice.number},
    });

    const isInvoice=invoice.kind==="INVOICE";
    const balance=balanceOf(invoice.totalMinor,invoice.payments);
    const hasDiscount=invoice.lines.some((l)=>l.discountBp>0);

    return(
        <PrintShell
            backHref={`/facturation/${id}`}
            clinic={clinic}
            title={isInvoice ? "Facture" : "Facture proforma"}
            number={invoice.number}
            dateLabel={`Émise le ${invoice.issuedAt.toLocaleDateString("fr-FR")}`}
            banner={invoice.status==="CANCELLED" ? "Annulé" : undefined}
        >
            <section className="text-sm">
                <p className="text-xs font-bold uppercase tracking-wide text-neutral-600">Patient</p>
                <p className="font-semibold">{invoice.patientName}</p>
                {invoice.patientAddress && <p className="text-neutral-700">{invoice.patientAddress}</p>}
                {invoice.dueDate && <p className="mt-1 text-neutral-700">Échéance : {invoice.dueDate.toLocaleDateString("fr-FR",{timeZone:"UTC"})}</p>}
            </section>

            <table className="w-full text-sm">
                <thead>
                    <tr className="border-b-2 border-neutral-800 text-left text-xs uppercase tracking-wide">
                        <th className="py-2 pr-2">Description</th>
                        <th className="px-2 py-2 text-right">Qté</th>
                        <th className="px-2 py-2 text-right">Prix unitaire</th>
                        {hasDiscount && <th className="px-2 py-2 text-right">Remise</th>}
                        <th className="px-2 py-2 text-right">TVA</th>
                        <th className="py-2 pl-2 text-right">Total</th>
                    </tr>
                </thead>
                <tbody>
                    {invoice.lines.map((l)=>(
                        <tr key={l.id} className="border-b border-neutral-300 align-top">
                            <td className="py-2 pr-2">{l.description}</td>
                            <td className="px-2 py-2 text-right">{l.quantity}</td>
                            <td className="whitespace-nowrap px-2 py-2 text-right">{formatMoney(l.unitPriceMinor)}</td>
                            {hasDiscount && <td className="px-2 py-2 text-right">{l.discountBp ? `${bpToPercentText(l.discountBp)} %` : "—"}</td>}
                            <td className="px-2 py-2 text-right">{bpToPercentText(l.taxRateBp)} %</td>
                            <td className="whitespace-nowrap py-2 pl-2 text-right font-medium">{formatMoney(l.totalMinor)}</td>
                        </tr>
                    ))}
                </tbody>
            </table>

            <dl className="ml-auto grid w-full max-w-xs grid-cols-[1fr_auto] gap-x-6 gap-y-1 text-sm">
                <dt>Montant brut</dt><dd className="text-right">{formatMoney(invoice.grossMinor)}</dd>
                {invoice.discountMinor>0 && (<><dt>Remises</dt><dd className="text-right">− {formatMoney(invoice.discountMinor)}</dd></>)}
                <dt>TVA</dt><dd className="text-right">{formatMoney(invoice.taxMinor)}</dd>
                <dt className="border-t-2 border-neutral-800 pt-1 text-base font-bold">Total à payer</dt>
                <dd className="border-t-2 border-neutral-800 pt-1 text-right text-base font-bold">{formatMoney(invoice.totalMinor)}</dd>
                {isInvoice && invoice.status==="ISSUED" && (
                    <>
                        <dt>Déjà encaissé</dt><dd className="text-right">{formatMoney(balance.paidMinor)}</dd>
                        <dt className="font-bold">Reste dû</dt><dd className="text-right font-bold">{formatMoney(balance.balanceMinor)}</dd>
                    </>
                )}
            </dl>

            {invoice.notes && <p className="whitespace-pre-wrap text-sm text-neutral-700">{invoice.notes}</p>}
            {!isInvoice && <p className="text-xs text-neutral-600">Ce document est un proforma : il ne constitue pas une facture et ne donne lieu à aucun paiement.</p>}
            {invoice.status==="CANCELLED" && invoice.cancelReason && (
                <p className="text-sm font-semibold text-red-700">Annulé : {invoice.cancelReason}</p>
            )}
        </PrintShell>
    );
}
