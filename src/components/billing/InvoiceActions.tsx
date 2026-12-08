"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import Button from "@/components/ui/Button";
import Alert from "@/components/ui/Alert";
import { Field } from "@/components/ui/Field";

type InvoiceActionsProps = {
    invoiceId: string;
    kind: "PROFORMA" | "INVOICE";
    status: "DRAFT" | "ISSUED" | "CANCELLED" | "CONVERTED";
    canWrite: boolean;
    //administrateur : peut annuler
    canAdmin: boolean;
    netPaidMinor: number;
};

export default function InvoiceActions({ invoiceId, kind, status, canWrite, canAdmin, netPaidMinor }: InvoiceActionsProps) {
    const router = useRouter();
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const [cancelling, setCancelling] = useState(false);
    const [reason, setReason] = useState("");

    async function call(path: string, method: string, body?: unknown) {
        setError("");
        setBusy(true);
        try {
            const response = await fetch(`/api/invoices/${invoiceId}${path}`, {
                method,
                headers: { "Content-Type": "application/json" },
                body: body ? JSON.stringify(body) : undefined,
            });
            const data = await response.json();
            if (!response.ok) {
                setError(data.error ?? "Une erreur est survenue");
                return null;
            }
            return data;
        } catch {
            setError("Impossible de contacter le serveur");
            return null;
        } finally {
            setBusy(false);
        }
    }

    async function issue() {
        if (!window.confirm("Émettre ce document ? Il recevra son numéro définitif et ne pourra plus être modifié ni supprimé.")) return;
        if (await call("/issue", "POST")) router.refresh();
    }
    async function convert() {
        if (!window.confirm("Convertir ce proforma en facture ? La facture sera émise immédiatement (numérotée et verrouillée).")) return;
        const data = await call("/convert", "POST");
        if (data) {
            router.push(`/facturation/${data.invoiceId}`);
            router.refresh();
        }
    }
    async function remove() {
        if (!window.confirm("Supprimer définitivement ce brouillon ?")) return;
        if (await call("", "DELETE")) {
            router.push("/facturation");
            router.refresh();
        }
    }
    async function cancel() {
        if (await call("/cancel", "POST", { reason })) {
            setCancelling(false);
            setReason("");
            router.refresh();
        }
    }

    const hasActions = (status === "DRAFT" && canWrite) || (status === "ISSUED" && (canWrite || canAdmin));
    if (!hasActions) return null;

    return (
        <div className="flex flex-col gap-4">
            <div className="flex flex-wrap gap-3">
                {status === "DRAFT" && canWrite && (
                    <>
                        <Button disabled={busy} onClick={issue}>Émettre</Button>
                        <Button variant="danger" disabled={busy} onClick={remove}>Supprimer le brouillon</Button>
                    </>
                )}
                {status === "ISSUED" && kind === "PROFORMA" && canWrite && (
                    <Button disabled={busy} onClick={convert}>Convertir en facture</Button>
                )}
                {status === "ISSUED" && canAdmin && !cancelling && (
                    <Button variant="danger" disabled={busy || netPaidMinor !== 0} title={netPaidMinor !== 0 ? "Remboursez d'abord les paiements" : undefined} onClick={() => setCancelling(true)}>
                        Annuler le document
                    </Button>
                )}
            </div>
            {status === "ISSUED" && canAdmin && netPaidMinor !== 0 && (
                <p className="text-xs text-muted">Pour annuler cette facture, remboursez d&apos;abord l&apos;intégralité des paiements encaissés.</p>
            )}
            {cancelling && (
                <div className="flex flex-col gap-3 rounded-control border border-border bg-surface-muted p-4">
                    <p className="text-sm">L&apos;annulation est définitive. Le numéro du document reste attribué (il n&apos;est jamais réutilisé).</p>
                    <div className="max-w-md">
                        <Field id="cancel-reason" label="Motif d'annulation" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} />
                    </div>
                    <div className="flex gap-3">
                        <Button variant="danger" disabled={busy || reason.trim().length < 3} onClick={cancel}>Confirmer l&apos;annulation</Button>
                        <Button variant="ghost" onClick={() => setCancelling(false)}>Retour</Button>
                    </div>
                </div>
            )}
            {error && <Alert variant="error">{error}</Alert>}
        </div>
    );
}
