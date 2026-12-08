import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import PrintShell from "@/components/billing/PrintShell";
import { getCurrentUser } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { can } from "@/lib/permissions";
import { logAudit } from "@/lib/audit";
import { formatMoney } from "@/lib/money";
import { balanceOf } from "@/lib/billing-core";
import { PAYMENT_METHOD_LABELS } from "@/lib/billing-validations";

export const instant=false;

export const metadata:Metadata={
    title:"Reçu",
    robots:{index:false,follow:false},
    referrer:"no-referrer",
};

//reçu imprimable d'un paiement OU d'un remboursement (numéro attribué par la base, sans trou)
export default async function ReceiptPage(props:PageProps<"/facturation/recus/[id]">){
    const user=await getCurrentUser();
    if(!user){
        redirect("/login");
    }
    if(!user.role || !user.clinicId || !can(user.role,"billing","read")){
        redirect("/dashboard");
    }
    const clinicId=user.clinicId;
    const { id }=await props.params;

    const payment=await prisma.payment.findFirst({
        where:{id,clinicId},
        include:{invoice:{include:{payments:{orderBy:{createdAt:"asc"}}}}},
    });
    if(!payment){
        notFound();
    }
    const clinic=await prisma.clinic.findUnique({
        where:{id:clinicId},
        select:{name:true,specialty:true,address:true,phone:true,taxId:true,invoiceFooter:true},
    });
    await logAudit({
        action:"receipt.print",
        actor:{id:user.id,email:user.email},
        clinicId,
        targetType:"Patient",
        targetId:payment.invoice.patientId,
        metadata:{paymentId:payment.id,receiptNumber:payment.receiptNumber},
    });

    //solde de la facture APRÈS ce paiement (paiements enregistrés jusqu'à celui-ci inclus)
    const upToHere=payment.invoice.payments.filter((p)=>p.createdAt<=payment.createdAt);
    const after=balanceOf(payment.invoice.totalMinor,upToHere);
    const isRefund=payment.kind==="REFUND";

    return(
        <PrintShell
            backHref={`/facturation/${payment.invoiceId}`}
            clinic={clinic}
            title={isRefund ? "Reçu de remboursement" : "Reçu de paiement"}
            number={payment.receiptNumber}
            dateLabel={payment.paidAt.toLocaleString("fr-FR")}
        >
            <section className="grid gap-4 text-sm sm:grid-cols-2">
                <div>
                    <p className="text-xs font-bold uppercase tracking-wide text-neutral-600">{isRefund ? "Remboursé à" : "Reçu de"}</p>
                    <p className="font-semibold">{payment.invoice.patientName}</p>
                </div>
                <div>
                    <p className="text-xs font-bold uppercase tracking-wide text-neutral-600">Facture concernée</p>
                    <p className="font-semibold">{payment.invoice.number ?? "—"}</p>
                </div>
            </section>

            <section className="rounded border-2 border-neutral-800 p-5 text-center">
                <p className="text-xs font-bold uppercase tracking-wide text-neutral-600">{isRefund ? "Montant remboursé" : "Montant reçu"}</p>
                <p className="mt-1 text-3xl font-bold">{formatMoney(payment.amountMinor)}</p>
                <p className="mt-2 text-sm text-neutral-700">Moyen : {PAYMENT_METHOD_LABELS[payment.method]}{payment.reference ? ` · Réf. ${payment.reference}` : ""}</p>
                {isRefund && payment.note && <p className="mt-1 text-sm text-neutral-700">Motif : {payment.note}</p>}
            </section>

            <dl className="ml-auto grid w-full max-w-xs grid-cols-[1fr_auto] gap-x-6 gap-y-1 text-sm">
                <dt>Total de la facture</dt><dd className="text-right">{formatMoney(payment.invoice.totalMinor)}</dd>
                <dt>Total encaissé (net)</dt><dd className="text-right">{formatMoney(after.paidMinor)}</dd>
                <dt className="font-bold">Reste dû</dt><dd className="text-right font-bold">{formatMoney(after.balanceMinor)}</dd>
            </dl>

            <p className="text-xs text-neutral-600">Ce reçu atteste de l&apos;opération ci-dessus. Il ne remplace pas la facture.</p>
        </PrintShell>
    );
}
