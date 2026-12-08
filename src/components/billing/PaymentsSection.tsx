"use client";
import { FormEvent, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Button from "@/components/ui/Button";
import Alert from "@/components/ui/Alert";
import { Field, SelectField } from "@/components/ui/Field";
import { formatMoney, minorToInput } from "@/lib/money";
import { PAYMENT_METHOD_LABELS } from "@/lib/billing-validations";

type Method = keyof typeof PAYMENT_METHOD_LABELS;

export type PaymentRow = {
    id: string;
    kind: "PAYMENT" | "REFUND";
    method: Method;
    amountMinor: number;
    reference: string | null;
    note: string | null;
    receiptNumber: string;
    paidAt: string;
    //reste remboursable de ce paiement (0 pour un remboursement)
    refundableMinor: number;
};

type PaymentsSectionProps = {
    invoiceId: string;
    balanceMinor: number;
    payments: PaymentRow[];
    enabledMethods: Method[];
    canRecord: boolean;
    canRefund: boolean;
};

export default function PaymentsSection({ invoiceId, balanceMinor, payments, enabledMethods, canRecord, canRefund }: PaymentsSectionProps) {
    const router = useRouter();
    const [amount, setAmount] = useState(balanceMinor > 0 ? minorToInput(balanceMinor) : "");
    const [method, setMethod] = useState<Method>(enabledMethods[0] ?? "CASH");
    const [reference, setReference] = useState("");
    const [note, setNote] = useState("");
    const [error, setError] = useState("");
    const [loading, setLoading] = useState(false);

    //remboursement : un seul formulaire ouvert à la fois
    const [refundId, setRefundId] = useState<string | null>(null);
    const [refundAmount, setRefundAmount] = useState("");
    const [refundMethod, setRefundMethod] = useState<Method>(enabledMethods[0] ?? "CASH");
    const [refundReason, setRefundReason] = useState("");

    async function send(url: string, body: unknown) {
        setError("");
        setLoading(true);
        try {
            const response = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
            const data = await response.json();
            if (!response.ok) {
                setError(data.error ?? "Une erreur est survenue");
                return false;
            }
            router.refresh();
            return true;
        } catch {
            setError("Impossible de contacter le serveur");
            return false;
        } finally {
            setLoading(false);
        }
    }

    async function handlePay(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (await send(`/api/invoices/${invoiceId}/payments`, { amount, method, reference, note })) {
            setReference("");
            setNote("");
            setAmount("");
        }
    }
    async function handleRefund(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (refundId && (await send(`/api/payments/${refundId}/refund`, { amount: refundAmount, method: refundMethod, reason: refundReason }))) {
            setRefundId(null);
            setRefundReason("");
        }
    }

    return (
        <div className="flex flex-col gap-6">
            {payments.length === 0 ? (
                <p className="text-sm text-muted">Aucun paiement enregistré.</p>
            ) : (
                <div className="overflow-x-auto">
                    <table className="w-full min-w-[40rem] text-left text-sm">
                        <thead>
                            <tr className="border-b border-border text-muted">
                                <th className="py-2 pr-3 font-medium">Reçu</th>
                                <th className="px-3 py-2 font-medium">Date</th>
                                <th className="px-3 py-2 font-medium">Moyen</th>
                                <th className="px-3 py-2 text-right font-medium">Montant</th>
                                <th className="py-2 pl-3" />
                            </tr>
                        </thead>
                        <tbody>
                            {payments.map((p) => (
                                <tr key={p.id} className="border-b border-border last:border-0">
                                    <td className="py-2.5 pr-3">
                                        <Link href={`/facturation/recus/${p.id}`} className="font-medium text-brand-700 hover:underline dark:text-brand-300">{p.receiptNumber}</Link>
                                        {p.kind === "REFUND" && <span className="ml-2 rounded-full bg-danger-bg px-2 py-0.5 text-xs font-semibold text-danger">Remboursement</span>}
                                        {(p.reference || p.note) && <p className="text-xs text-muted">{[p.reference, p.note].filter(Boolean).join(" · ")}</p>}
                                    </td>
                                    <td className="px-3 py-2.5 text-muted">{new Date(p.paidAt).toLocaleString("fr-FR")}</td>
                                    <td className="px-3 py-2.5">{PAYMENT_METHOD_LABELS[p.method]}</td>
                                    <td className={`px-3 py-2.5 text-right font-medium ${p.kind === "REFUND" ? "text-danger" : ""}`}>
                                        {p.kind === "REFUND" ? "− " : ""}{formatMoney(p.amountMinor)}
                                    </td>
                                    <td className="py-2.5 pl-3 text-right">
                                        {canRefund && p.kind === "PAYMENT" && p.refundableMinor > 0 && (
                                            <button type="button" className="text-sm font-medium text-danger hover:underline"
                                                onClick={() => { setRefundId(p.id); setRefundAmount(minorToInput(p.refundableMinor)); setError(""); }}>
                                                Rembourser
                                            </button>
                                        )}
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}

            {refundId && (
                <form onSubmit={handleRefund} className="flex flex-col gap-4 rounded-control border border-border bg-surface-muted p-4">
                    <h3 className="text-sm font-semibold">Rembourser un paiement</h3>
                    <div className="grid gap-4 sm:grid-cols-3">
                        <Field id="refund-amount" label="Montant (TND)" inputMode="decimal" value={refundAmount} onChange={(e) => setRefundAmount(e.target.value)} required />
                        <SelectField id="refund-method" label="Moyen" value={refundMethod} onChange={(e) => setRefundMethod(e.target.value as Method)}>
                            {enabledMethods.map((m) => <option key={m} value={m}>{PAYMENT_METHOD_LABELS[m]}</option>)}
                        </SelectField>
                        <Field id="refund-reason" label="Motif" value={refundReason} onChange={(e) => setRefundReason(e.target.value)} maxLength={300} required />
                    </div>
                    <div className="flex gap-3">
                        <Button type="submit" variant="danger" disabled={loading}>{loading ? "Enregistrement..." : "Enregistrer le remboursement"}</Button>
                        <Button variant="ghost" onClick={() => setRefundId(null)}>Annuler</Button>
                    </div>
                </form>
            )}

            {canRecord && balanceMinor > 0 && (
                <form onSubmit={handlePay} className="flex flex-col gap-4 rounded-control border border-border p-4">
                    <h3 className="text-sm font-semibold">Enregistrer un paiement</h3>
                    <div className="grid gap-4 sm:grid-cols-3">
                        <Field id="pay-amount" label="Montant (TND)" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} required />
                        <SelectField id="pay-method" label="Moyen de paiement" value={method} onChange={(e) => setMethod(e.target.value as Method)}>
                            {enabledMethods.map((m) => <option key={m} value={m}>{PAYMENT_METHOD_LABELS[m]}</option>)}
                        </SelectField>
                        <Field id="pay-reference" label="Référence (virement, chèque…)" value={reference} onChange={(e) => setReference(e.target.value)} maxLength={100} />
                    </div>
                    <Field id="pay-note" label="Note (facultatif)" value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} />
                    <p className="text-xs text-muted">
                        Paiement partiel possible. Ne saisissez <strong>jamais</strong> un numéro de carte bancaire : il serait refusé.
                    </p>
                    <div><Button type="submit" disabled={loading}>{loading ? "Enregistrement..." : "Enregistrer le paiement"}</Button></div>
                </form>
            )}
            {error && <Alert variant="error">{error}</Alert>}
        </div>
    );
}
