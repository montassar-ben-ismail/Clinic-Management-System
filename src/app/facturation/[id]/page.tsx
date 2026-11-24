import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import AppShell from "@/components/AppShell";
import InvoiceActions from "@/components/billing/InvoiceActions";
import InvoiceForm, { type LineState } from "@/components/billing/InvoiceForm";
import PaymentsSection, { type PaymentRow } from "@/components/billing/PaymentsSection";
import { getCurrentUser } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { can } from "@/lib/permissions";
import { formatMoney, minorToInput } from "@/lib/money";
import { PAYMENT_STATUS_LABELS, balanceOf, bpToPercentText } from "@/lib/billing-core";

export const instant=false;

const STATUS_LABEL:Record<string,string>={DRAFT:"Brouillon",ISSUED:"Émis",CANCELLED:"Annulé",CONVERTED:"Converti en facture"};
const STATUS_STYLE:Record<string,string>={
    DRAFT:"bg-amber-100 text-amber-900",
    ISSUED:"bg-brand-100 text-brand-900",
    CANCELLED:"bg-slate-100 text-slate-500",
    CONVERTED:"bg-slate-200 text-slate-800",
};

export default async function InvoicePage(props:PageProps<"/facturation/[id]">){
    const user=await getCurrentUser();
    if(!user){
        redirect("/login");
    }
    if(!user.role || !user.clinicId || !can(user.role,"billing","read")){
        redirect("/dashboard");
    }
    const clinicId=user.clinicId;
    const role=user.role;
    const canWrite=can(role,"billing","write");
    const canAdmin=can(role,"billing","delete");

    const { id }=await props.params;
    //le filtre clinicId empêche d'ouvrir le document d'un autre cabinet
    const invoice=await prisma.invoice.findFirst({
        where:{id,clinicId},
        include:{lines:{orderBy:{position:"asc"}},payments:{orderBy:{createdAt:"asc"}}},
    });
    if(!invoice){
        notFound();
    }
    const [clinic,services]=await Promise.all([
        prisma.clinic.findUnique({where:{id:clinicId},select:{enabledPaymentMethods:true}}),
        invoice.status==="DRAFT" && canWrite
            ? prisma.service.findMany({where:{clinicId,active:true},orderBy:{name:"asc"},select:{id:true,name:true,priceMinor:true,taxRateBp:true}})
            : Promise.resolve([]),
    ]);

    const isInvoice=invoice.kind==="INVOICE";
    const balance=balanceOf(invoice.totalMinor,invoice.payments);
    //reste remboursable de chaque paiement
    const refundedBy=new Map<string,number>();
    for(const p of invoice.payments) if(p.kind==="REFUND" && p.refundOfId) refundedBy.set(p.refundOfId,(refundedBy.get(p.refundOfId) ?? 0)+p.amountMinor);
    const paymentRows:PaymentRow[]=invoice.payments.map((p)=>({
        id:p.id,kind:p.kind,method:p.method,amountMinor:p.amountMinor,reference:p.reference,note:p.note,
        receiptNumber:p.receiptNumber,paidAt:p.paidAt.toISOString(),
        refundableMinor:p.kind==="PAYMENT" ? p.amountMinor-(refundedBy.get(p.id) ?? 0) : 0,
    }));

    const title=invoice.number ?? (invoice.kind==="PROFORMA" ? "Proforma (brouillon)" : "Facture (brouillon)");
    const editing=invoice.status==="DRAFT" && canWrite;
    const initialLines:LineState[]=invoice.lines.map((l)=>({
        description:l.description,quantity:String(l.quantity),unitPrice:minorToInput(l.unitPriceMinor),
        discountPercent:l.discountBp===0 ? "" : bpToPercentText(l.discountBp),taxPercent:bpToPercentText(l.taxRateBp),serviceId:l.serviceId,
    }));

    return(
        <AppShell user={user} active="facturation">
            <Link href="/facturation" className="text-sm font-medium text-brand-600 hover:underline">← Facturation</Link>
            <div className="mt-3 flex flex-wrap items-center gap-3">
                <h1 className="text-3xl font-bold tracking-tight">{title}</h1>
                <span className={`rounded-full px-3 py-1 text-xs font-semibold ${STATUS_STYLE[invoice.status]}`}>{STATUS_LABEL[invoice.status]}</span>
                {isInvoice && invoice.status==="ISSUED" && (
                    <span className="rounded-full bg-surface-muted px-3 py-1 text-xs font-semibold">{PAYMENT_STATUS_LABELS[balance.status]}</span>
                )}
            </div>
            <p className="mt-1.5 text-muted">
                {invoice.kind==="PROFORMA" ? "Proforma" : "Facture"} · {invoice.patientName}
                {invoice.issuedAt ? ` · émis le ${invoice.issuedAt.toLocaleDateString("fr-FR")}` : ""}
            </p>

            <div className="mt-8 flex flex-col gap-6">
                {invoice.status==="CANCELLED" && (
                    <Alert text={`Document annulé${invoice.cancelledAt ? ` le ${invoice.cancelledAt.toLocaleDateString("fr-FR")}` : ""} : ${invoice.cancelReason ?? ""}`} />
                )}
                {invoice.status==="CONVERTED" && invoice.convertedInvoiceId && (
                    <p className="rounded-control border border-border bg-surface-muted px-4 py-3 text-sm">
                        Ce proforma a été converti en facture. <Link href={`/facturation/${invoice.convertedInvoiceId}`} className="font-semibold text-brand-600 hover:underline">Ouvrir la facture →</Link>
                    </p>
                )}
                {invoice.sourceProformaId && (
                    <p className="text-sm text-muted">Issue du proforma <Link href={`/facturation/${invoice.sourceProformaId}`} className="font-semibold text-brand-600 hover:underline">voir le proforma</Link>.</p>
                )}

                <section className="rounded-card border border-border bg-surface p-6 shadow-card">
                    <h2 className="mb-4 text-lg font-semibold">{editing ? "Lignes (brouillon modifiable)" : "Lignes"}</h2>
                    {editing ? (
                        <InvoiceForm
                            mode="edit"
                            invoiceId={invoice.id}
                            kind={invoice.kind}
                            initialPatient={null}
                            appointmentId={invoice.appointmentId}
                            initialLines={initialLines}
                            initialDueDate={invoice.dueDate ? invoice.dueDate.toISOString().slice(0,10) : ""}
                            initialNotes={invoice.notes ?? ""}
                            services={services}
                        />
                    ) : (
                        <div className="overflow-x-auto">
                            <table className="w-full min-w-[40rem] text-left text-sm">
                                <thead>
                                    <tr className="border-b border-border text-muted">
                                        <th className="py-2 pr-3 font-medium">Description</th>
                                        <th className="px-3 py-2 text-right font-medium">Qté</th>
                                        <th className="px-3 py-2 text-right font-medium">Prix unitaire</th>
                                        <th className="px-3 py-2 text-right font-medium">Remise</th>
                                        <th className="px-3 py-2 text-right font-medium">TVA</th>
                                        <th className="py-2 pl-3 text-right font-medium">Total</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {invoice.lines.map((l)=>(
                                        <tr key={l.id} className="border-b border-border last:border-0">
                                            <td className="py-2.5 pr-3">{l.description}</td>
                                            <td className="px-3 py-2.5 text-right">{l.quantity}</td>
                                            <td className="px-3 py-2.5 text-right">{formatMoney(l.unitPriceMinor)}</td>
                                            <td className="px-3 py-2.5 text-right">{l.discountBp ? `${bpToPercentText(l.discountBp)} %` : "—"}</td>
                                            <td className="px-3 py-2.5 text-right">{bpToPercentText(l.taxRateBp)} %</td>
                                            <td className="py-2.5 pl-3 text-right font-medium">{formatMoney(l.totalMinor)}</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                            <dl className="mt-4 ml-auto grid max-w-xs grid-cols-[1fr_auto] gap-x-6 gap-y-1 text-sm">
                                <dt className="text-muted">Montant brut</dt><dd className="text-right">{formatMoney(invoice.grossMinor)}</dd>
                                <dt className="text-muted">Remises</dt><dd className="text-right">− {formatMoney(invoice.discountMinor)}</dd>
                                <dt className="text-muted">TVA</dt><dd className="text-right">{formatMoney(invoice.taxMinor)}</dd>
                                <dt className="font-semibold">Total</dt><dd className="text-right text-base font-semibold">{formatMoney(invoice.totalMinor)}</dd>
                                {isInvoice && invoice.status==="ISSUED" && (
                                    <>
                                        <dt className="text-muted">Encaissé</dt><dd className="text-right">{formatMoney(balance.paidMinor)}</dd>
                                        <dt className="font-semibold">Reste dû</dt><dd className={`text-right font-semibold ${balance.balanceMinor>0 ? "text-danger" : "text-success"}`}>{formatMoney(balance.balanceMinor)}</dd>
                                    </>
                                )}
                            </dl>
                        </div>
                    )}
                    {invoice.notes && !editing && <p className="mt-4 whitespace-pre-wrap text-sm text-muted">{invoice.notes}</p>}
                </section>

                <section className="rounded-card border border-border bg-surface p-6 shadow-card">
                    <h2 className="mb-4 text-lg font-semibold">Actions</h2>
                    <div className="flex flex-col gap-4">
                        <InvoiceActions invoiceId={invoice.id} kind={invoice.kind} status={invoice.status} canWrite={canWrite} canAdmin={canAdmin} netPaidMinor={balance.paidMinor} />
                        {invoice.status!=="DRAFT" && (
                            <Link href={`/facturation/${invoice.id}/imprimer`} className="inline-block text-sm font-semibold text-brand-600 hover:underline">
                                Imprimer / enregistrer en PDF →
                            </Link>
                        )}
                        {invoice.status==="DRAFT" && <p className="text-xs text-muted">Émettez le document pour pouvoir l&apos;imprimer.</p>}
                    </div>
                </section>

                {isInvoice && (invoice.status==="ISSUED" || invoice.payments.length>0) && (
                    <section className="rounded-card border border-border bg-surface p-6 shadow-card">
                        <h2 className="mb-4 text-lg font-semibold">Paiements</h2>
                        <PaymentsSection
                            invoiceId={invoice.id}
                            balanceMinor={balance.balanceMinor}
                            payments={paymentRows}
                            enabledMethods={clinic?.enabledPaymentMethods ?? ["CASH"]}
                            canRecord={canWrite && invoice.status==="ISSUED"}
                            canRefund={canAdmin && invoice.status==="ISSUED"}
                        />
                    </section>
                )}
            </div>
        </AppShell>
    );
}

function Alert({text}:{text:string}){
    return <p role="alert" className="rounded-control border border-danger-border bg-danger-bg px-4 py-3 text-sm text-danger">{text}</p>;
}
