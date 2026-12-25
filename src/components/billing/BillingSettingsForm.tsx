"use client";
import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import Button from "@/components/ui/Button";
import Alert from "@/components/ui/Alert";
import { Field, TextAreaField } from "@/components/ui/Field";
import { PAYMENT_METHODS, PAYMENT_METHOD_LABELS } from "@/lib/billing-validations";

type Method = (typeof PAYMENT_METHODS)[number];

type BillingSettingsFormProps = {
    initial: { taxId: string; invoiceFooter: string; enabledPaymentMethods: Method[] };
};

export default function BillingSettingsForm({ initial }: BillingSettingsFormProps) {
    const router = useRouter();
    const [taxId, setTaxId] = useState(initial.taxId);
    const [footer, setFooter] = useState(initial.invoiceFooter);
    const [methods, setMethods] = useState<Set<Method>>(new Set(initial.enabledPaymentMethods));
    const [error, setError] = useState("");
    const [message, setMessage] = useState("");
    const [saving, setSaving] = useState(false);

    function toggle(method: Method) {
        const next = new Set(methods);
        if (next.has(method)) next.delete(method);
        else next.add(method);
        setMethods(next);
        setMessage("");
    }

    async function handleSubmit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        setError("");
        setMessage("");
        setSaving(true);
        try {
            const response = await fetch("/api/billing-settings", {
                method: "PUT",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ taxId, invoiceFooter: footer, enabledPaymentMethods: [...methods] }),
            });
            const data = await response.json();
            if (!response.ok) {
                setError(data.error ?? "Une erreur est survenue");
                return;
            }
            setMessage("Réglages enregistrés");
            router.refresh();
        } catch {
            setError("Impossible de contacter le serveur");
        } finally {
            setSaving(false);
        }
    }

    return (
        <form onSubmit={handleSubmit} className="flex flex-col gap-6">
            <fieldset>
                <legend className="mb-2 text-sm font-semibold">Moyens de paiement acceptés</legend>
                <div className="flex flex-wrap gap-x-6 gap-y-2">
                    {PAYMENT_METHODS.map((m) => (
                        <label key={m} className="flex items-center gap-2 text-sm">
                            <input type="checkbox" checked={methods.has(m)} onChange={() => toggle(m)} className="h-4 w-4" />
                            {PAYMENT_METHOD_LABELS[m]}
                        </label>
                    ))}
                </div>
                <p className="mt-2 text-xs text-muted">
                    L&apos;application enregistre l&apos;encaissement ; elle ne traite aucun paiement par carte et ne conserve jamais de numéro de carte.
                </p>
            </fieldset>

            <div className="max-w-md">
                <Field id="taxId" label="Matricule fiscal (imprimé sur les documents)" value={taxId} onChange={(e) => { setTaxId(e.target.value); setMessage(""); }} maxLength={50} />
            </div>
            <TextAreaField id="footer" label="Pied de page des documents (mentions légales, coordonnées bancaires…)" rows={4} maxLength={500}
                value={footer} onChange={(e) => { setFooter(e.target.value); setMessage(""); }} />
            <p className="-mt-3 text-xs text-muted">
                Vérifiez avec votre comptable les mentions obligatoires sur vos factures. Ces réglages ne modifient pas les documents déjà émis.
            </p>

            {error && <Alert variant="error">{error}</Alert>}
            {message && <Alert variant="success">{message}</Alert>}
            <div><Button type="submit" disabled={saving}>{saving ? "Enregistrement..." : "Enregistrer"}</Button></div>
        </form>
    );
}
