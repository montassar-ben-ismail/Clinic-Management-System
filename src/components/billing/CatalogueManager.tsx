"use client";
import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import Button from "@/components/ui/Button";
import Alert from "@/components/ui/Alert";
import { Field } from "@/components/ui/Field";
import { COMMON_TAX_RATES_BP, bpToPercentText } from "@/lib/billing-core";
import { formatMoney, minorToInput } from "@/lib/money";

type ServiceItem = { id: string; name: string; code: string | null; priceMinor: number; taxRateBp: number; active: boolean };

export default function CatalogueManager({ services, canEdit }: { services: ServiceItem[]; canEdit: boolean }) {
    const router = useRouter();
    const [editingId, setEditingId] = useState<string | null>(null); //"new" = création
    const [name, setName] = useState("");
    const [code, setCode] = useState("");
    const [price, setPrice] = useState("");
    const [taxPercent, setTaxPercent] = useState("0");
    const [error, setError] = useState("");
    const [loading, setLoading] = useState(false);

    function startEdit(s: ServiceItem | null) {
        setEditingId(s?.id ?? "new");
        setName(s?.name ?? "");
        setCode(s?.code ?? "");
        setPrice(s ? minorToInput(s.priceMinor) : "");
        setTaxPercent(s ? bpToPercentText(s.taxRateBp) : "0");
        setError("");
    }

    async function send(url: string, method: string, body: unknown) {
        setError("");
        setLoading(true);
        try {
            const response = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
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

    async function handleSave(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        const creating = editingId === "new";
        if (await send(creating ? "/api/services" : `/api/services/${editingId}`, creating ? "POST" : "PATCH", { name, code, price, taxPercent })) {
            setEditingId(null);
        }
    }

    return (
        <div className="flex flex-col gap-4">
            {services.length === 0 ? (
                <p className="text-sm text-muted">Aucune prestation. {canEdit ? "Ajoutez vos actes et tarifs." : "Un administrateur doit les créer."}</p>
            ) : (
                <ul className="divide-y divide-border rounded-control border border-border">
                    {services.map((s) => (
                        <li key={s.id} className={`flex flex-wrap items-center justify-between gap-3 px-4 py-3 ${s.active ? "" : "opacity-60"}`}>
                            <div>
                                <p className="text-sm font-medium">{s.name}{s.code && <span className="ml-2 text-xs text-muted">({s.code})</span>}{!s.active && <span className="ml-2 text-xs text-muted">(désactivée)</span>}</p>
                                <p className="text-xs text-muted">{formatMoney(s.priceMinor)} · TVA {bpToPercentText(s.taxRateBp)} %</p>
                            </div>
                            {canEdit && (
                                <div className="flex gap-2">
                                    <Button variant="secondary" onClick={() => startEdit(s)}>Modifier</Button>
                                    <Button variant="ghost" disabled={loading}
                                        onClick={() => send(`/api/services/${s.id}`, "PATCH", { name: s.name, code: s.code, price: minorToInput(s.priceMinor), taxPercent: bpToPercentText(s.taxRateBp), active: !s.active })}>
                                        {s.active ? "Désactiver" : "Réactiver"}
                                    </Button>
                                </div>
                            )}
                        </li>
                    ))}
                </ul>
            )}
            {canEdit && editingId === null && <div><Button variant="secondary" onClick={() => startEdit(null)}>+ Ajouter une prestation</Button></div>}

            {canEdit && editingId !== null && (
                <form onSubmit={handleSave} className="grid gap-4 rounded-control border border-border bg-surface-muted p-4 sm:grid-cols-4">
                    <div className="sm:col-span-2"><Field id="svc-name" label="Nom" value={name} onChange={(e) => setName(e.target.value)} required maxLength={100} /></div>
                    <Field id="svc-code" label="Code (facultatif)" value={code} onChange={(e) => setCode(e.target.value)} maxLength={30} />
                    <Field id="svc-price" label="Prix (TND)" inputMode="decimal" placeholder="0.000" value={price} onChange={(e) => setPrice(e.target.value)} required />
                    <Field id="svc-tax" label="TVA (%)" inputMode="decimal" list="svc-tax-rates" value={taxPercent} onChange={(e) => setTaxPercent(e.target.value)} />
                    <datalist id="svc-tax-rates">{COMMON_TAX_RATES_BP.map((bp) => <option key={bp} value={bpToPercentText(bp)} />)}</datalist>
                    <div className="flex gap-3 sm:col-span-4">
                        <Button type="submit" disabled={loading}>{loading ? "Enregistrement..." : "Enregistrer"}</Button>
                        <Button variant="ghost" onClick={() => setEditingId(null)}>Annuler</Button>
                    </div>
                    <p className="text-xs text-muted sm:col-span-4">Les documents déjà créés gardent leurs montants : un changement de tarif ne s&apos;applique qu&apos;aux nouveaux documents.</p>
                </form>
            )}
            {error && <Alert variant="error">{error}</Alert>}
        </div>
    );
}
