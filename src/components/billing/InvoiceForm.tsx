"use client";
import { FormEvent, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Button from "@/components/ui/Button";
import Alert from "@/components/ui/Alert";
import { Field, TextAreaField } from "@/components/ui/Field";
import PatientPicker, { type PickedPatient } from "@/components/agenda/PatientPicker";
import { COMMON_TAX_RATES_BP, bpToPercentText, computeDocument, parsePercentToBp, type LineInput } from "@/lib/billing-core";
import { formatMoney, minorToInput, parseMoney } from "@/lib/money";

export type LineState = {
    description: string;
    quantity: string;
    unitPrice: string; //TND saisi
    discountPercent: string;
    taxPercent: string;
    serviceId: string | null;
};

type InvoiceFormProps = {
    mode: "create" | "edit";
    invoiceId?: string;
    kind: "PROFORMA" | "INVOICE";
    initialPatient: PickedPatient | null;
    appointmentId: string | null;
    initialLines: LineState[];
    initialDueDate: string;
    initialNotes: string;
    services: { id: string; name: string; priceMinor: number; taxRateBp: number }[];
};

const emptyLine = (): LineState => ({ description: "", quantity: "1", unitPrice: "", discountPercent: "", taxPercent: "0", serviceId: null });

export function lineFromService(s: { id: string; name: string; priceMinor: number; taxRateBp: number }): LineState {
    return { description: s.name, quantity: "1", unitPrice: minorToInput(s.priceMinor), discountPercent: "", taxPercent: bpToPercentText(s.taxRateBp), serviceId: s.id };
}

export default function InvoiceForm(props: InvoiceFormProps) {
    const { mode, invoiceId, kind, appointmentId, services } = props;
    const router = useRouter();
    const [patient, setPatient] = useState<PickedPatient | null>(props.initialPatient);
    const [lines, setLines] = useState<LineState[]>(props.initialLines.length ? props.initialLines : [emptyLine()]);
    const [dueDate, setDueDate] = useState(props.initialDueDate);
    const [notes, setNotes] = useState(props.initialNotes);
    const [error, setError] = useState("");
    const [existingId, setExistingId] = useState("");
    const [saving, setSaving] = useState(false);

    function update(index: number, patch: Partial<LineState>) {
        setLines((current) => current.map((l, i) => (i === index ? { ...l, ...patch } : l)));
    }

    //APERÇU seulement : même code de calcul que le serveur, mais le total enregistré est celui du serveur
    const preview = useMemo(() => {
        const inputs: LineInput[] = [];
        for (const l of lines) {
            const unitPriceMinor = parseMoney(l.unitPrice);
            const discountBp = parsePercentToBp(l.discountPercent === "" ? "0" : l.discountPercent);
            const taxRateBp = parsePercentToBp(l.taxPercent === "" ? "0" : l.taxPercent);
            if (unitPriceMinor === null || discountBp === null || taxRateBp === null || l.description.trim() === "") return null;
            inputs.push({ description: l.description, quantity: Number(l.quantity), unitPriceMinor, discountBp, taxRateBp });
        }
        const result = computeDocument(inputs);
        return result.ok ? result.document : null;
    }, [lines]);

    async function handleSubmit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (mode === "create" && !patient) return setError("Choisissez un patient");
        setError("");
        setExistingId("");
        setSaving(true);
        try {
            const body = {
                ...(mode === "create" ? { kind, patientId: patient!.id, appointmentId } : {}),
                dueDate: dueDate || null,
                notes,
                lines: lines.map((l) => ({
                    description: l.description, quantity: Number(l.quantity), unitPrice: l.unitPrice,
                    discountPercent: l.discountPercent, taxPercent: l.taxPercent, serviceId: l.serviceId,
                })),
            };
            const response = await fetch(mode === "create" ? "/api/invoices" : `/api/invoices/${invoiceId}`, {
                method: mode === "create" ? "POST" : "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(body),
            });
            const data = await response.json();
            if (!response.ok) {
                setError(data.error ?? "Une erreur est survenue");
                if (data.id) setExistingId(data.id);
                return;
            }
            if (mode === "create") router.push(`/facturation/${data.invoice.id}`);
            router.refresh();
        } catch {
            setError("Impossible de contacter le serveur");
        } finally {
            setSaving(false);
        }
    }

    const cell = "w-full rounded-control border border-border bg-surface px-2.5 py-2 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-ring/30";

    return (
        <form onSubmit={handleSubmit} className="flex flex-col gap-6">
            {mode === "create" && (
                <div className="flex flex-col gap-1.5">
                    <span className="text-sm font-medium">Patient</span>
                    <PatientPicker value={patient} onChange={setPatient} />
                </div>
            )}

            <div className="flex flex-col gap-3">
                <span className="text-sm font-medium">Lignes</span>
                <div className="overflow-x-auto">
                    <table className="w-full min-w-[46rem] text-sm">
                        <thead>
                            <tr className="text-left text-xs text-muted">
                                <th className="pb-2 pr-2 font-medium">Description</th>
                                <th className="pb-2 pr-2 font-medium">Qté</th>
                                <th className="pb-2 pr-2 font-medium">Prix unitaire (TND)</th>
                                <th className="pb-2 pr-2 font-medium">Remise %</th>
                                <th className="pb-2 pr-2 font-medium">TVA %</th>
                                <th className="pb-2" />
                            </tr>
                        </thead>
                        <tbody>
                            {lines.map((l, i) => (
                                <tr key={i}>
                                    <td className="pb-2 pr-2"><input aria-label={`Description ${i + 1}`} className={cell} value={l.description} maxLength={200} onChange={(e) => update(i, { description: e.target.value })} /></td>
                                    <td className="w-20 pb-2 pr-2"><input aria-label={`Quantité ${i + 1}`} className={cell} type="number" min={1} max={1000} step={1} value={l.quantity} onChange={(e) => update(i, { quantity: e.target.value })} /></td>
                                    <td className="w-36 pb-2 pr-2"><input aria-label={`Prix unitaire ${i + 1}`} className={cell} inputMode="decimal" placeholder="0.000" value={l.unitPrice} onChange={(e) => update(i, { unitPrice: e.target.value })} /></td>
                                    <td className="w-24 pb-2 pr-2"><input aria-label={`Remise ${i + 1}`} className={cell} inputMode="decimal" placeholder="0" value={l.discountPercent} onChange={(e) => update(i, { discountPercent: e.target.value })} /></td>
                                    <td className="w-28 pb-2 pr-2">
                                        <input aria-label={`TVA ${i + 1}`} className={cell} inputMode="decimal" list="tax-rates" value={l.taxPercent} onChange={(e) => update(i, { taxPercent: e.target.value })} />
                                    </td>
                                    <td className="pb-2 text-right">
                                        {lines.length > 1 && (
                                            <button type="button" className="px-2 text-sm text-danger hover:underline" onClick={() => setLines((c) => c.filter((_, k) => k !== i))}>Retirer</button>
                                        )}
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                    <datalist id="tax-rates">{COMMON_TAX_RATES_BP.map((bp) => <option key={bp} value={bpToPercentText(bp)} />)}</datalist>
                </div>
                <div className="flex flex-wrap items-center gap-3">
                    <Button variant="secondary" onClick={() => setLines((c) => [...c, emptyLine()])}>+ Ligne libre</Button>
                    {services.length > 0 && (
                        <select aria-label="Ajouter depuis le catalogue" value="" className="rounded-control border border-border bg-surface px-3 py-2 text-sm"
                            onChange={(e) => {
                                const service = services.find((s) => s.id === e.target.value);
                                if (service) setLines((c) => [...c.filter((l) => l.description !== "" || l.unitPrice !== ""), lineFromService(service)]);
                            }}>
                            <option value="">+ Depuis le catalogue…</option>
                            {services.map((s) => <option key={s.id} value={s.id}>{s.name} — {formatMoney(s.priceMinor)}</option>)}
                        </select>
                    )}
                </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
                <Field id="dueDate" label="Date d'échéance (facultatif)" type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
            </div>
            <TextAreaField id="notes" label="Notes (facultatif)" rows={2} maxLength={1000} value={notes} onChange={(e) => setNotes(e.target.value)} />

            <div className="rounded-control border border-border bg-surface-muted p-4 text-sm">
                {preview ? (
                    <dl className="ml-auto grid max-w-xs grid-cols-[1fr_auto] gap-x-6 gap-y-1">
                        <dt className="text-muted">Montant brut</dt><dd className="text-right">{formatMoney(preview.grossMinor)}</dd>
                        <dt className="text-muted">Remises</dt><dd className="text-right">− {formatMoney(preview.discountMinor)}</dd>
                        <dt className="text-muted">TVA</dt><dd className="text-right">{formatMoney(preview.taxMinor)}</dd>
                        <dt className="font-semibold">Total</dt><dd className="text-right font-semibold">{formatMoney(preview.totalMinor)}</dd>
                    </dl>
                ) : (
                    <p className="text-muted">Complétez les lignes (description, prix, pourcentages valides) pour voir le total.</p>
                )}
                <p className="mt-2 text-xs text-muted">Aperçu : les montants officiels sont recalculés et enregistrés par le serveur.</p>
            </div>

            {error && (
                <Alert variant="error">
                    {error} {existingId && <Link href={`/facturation/${existingId}`} className="font-semibold underline">Ouvrir la facture existante</Link>}
                </Alert>
            )}
            <div>
                <Button type="submit" disabled={saving}>
                    {saving ? "Enregistrement..." : mode === "create" ? "Créer le brouillon" : "Enregistrer les modifications"}
                </Button>
            </div>
        </form>
    );
}
