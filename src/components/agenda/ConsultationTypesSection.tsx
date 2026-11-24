"use client";
import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import Button from "@/components/ui/Button";
import Alert from "@/components/ui/Alert";
import { Field } from "@/components/ui/Field";
import { formatMoney, minorToInput } from "@/lib/money";

type TypeItem = { id: string; name: string; durationMinutes: number; priceMinor: number; active: boolean };

export default function ConsultationTypesSection({ types, canEdit }: { types: TypeItem[]; canEdit: boolean }) {
    const router = useRouter();
    const [editingId, setEditingId] = useState<string | null>(null);
    const [name, setName] = useState("");
    const [duration, setDuration] = useState("30");
    const [price, setPrice] = useState("0");
    const [error, setError] = useState("");
    const [loading, setLoading] = useState(false);

    function startEdit(type: TypeItem | null) {
        setEditingId(type ? type.id : "new");
        setName(type?.name ?? "");
        setDuration(String(type?.durationMinutes ?? 30));
        setPrice(type ? minorToInput(type.priceMinor) : "0.000");
        setError("");
    }

    async function save(event: FormEvent<HTMLFormElement>, active?: boolean) {
        event.preventDefault();
        setError("");
        setLoading(true);
        try {
            const creating = editingId === "new";
            const response = await fetch(creating ? "/api/consultation-types" : `/api/consultation-types/${editingId}`, {
                method: creating ? "POST" : "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    name,
                    durationMinutes: Number(duration),
                    price, //envoyé tel que saisi : le serveur le convertit en millimes sans passer par un flottant
                    ...(active === undefined ? {} : { active }),
                }),
            });
            const data = await response.json();
            if (!response.ok) {
                setError(data.error ?? "Une erreur est survenue");
                return;
            }
            setEditingId(null);
            router.refresh();
        } catch {
            setError("Impossible de contacter le serveur");
        } finally {
            setLoading(false);
        }
    }

    async function toggleActive(type: TypeItem) {
        setError("");
        const response = await fetch(`/api/consultation-types/${type.id}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ name: type.name, durationMinutes: type.durationMinutes, price: minorToInput(type.priceMinor), active: !type.active }),
        });
        if (!response.ok) {
            const data = await response.json().catch(() => ({}));
            setError(data.error ?? "Une erreur est survenue");
            return;
        }
        router.refresh();
    }

    return (
        <div className="flex flex-col gap-4">
            {types.length === 0 ? (
                <p className="text-sm text-muted">Aucun type de consultation. {canEdit ? "Ajoutez-en un pour pouvoir prendre des rendez-vous." : "Un administrateur doit en créer."}</p>
            ) : (
                <ul className="divide-y divide-border rounded-control border border-border">
                    {types.map((t) => (
                        <li key={t.id} className={`flex flex-wrap items-center justify-between gap-3 px-4 py-3 ${t.active ? "" : "opacity-60"}`}>
                            <div>
                                <p className="text-sm font-medium">{t.name}{!t.active && <span className="ml-2 text-xs text-muted">(désactivé)</span>}</p>
                                <p className="text-xs text-muted">{t.durationMinutes} min · {formatMoney(t.priceMinor)}</p>
                            </div>
                            {canEdit && (
                                <div className="flex gap-2">
                                    <Button variant="secondary" onClick={() => startEdit(t)}>Modifier</Button>
                                    <Button variant="ghost" onClick={() => toggleActive(t)}>{t.active ? "Désactiver" : "Réactiver"}</Button>
                                </div>
                            )}
                        </li>
                    ))}
                </ul>
            )}

            {canEdit && editingId === null && <div><Button variant="secondary" onClick={() => startEdit(null)}>+ Ajouter un type</Button></div>}

            {canEdit && editingId !== null && (
                <form onSubmit={(e) => save(e)} className="grid gap-4 rounded-control border border-border bg-surface-muted p-4 sm:grid-cols-3">
                    <Field id="type-name" label="Nom" value={name} onChange={(e) => setName(e.target.value)} required maxLength={100} placeholder="Consultation générale" />
                    <Field id="type-duration" label="Durée (minutes)" type="number" min={5} max={480} step={5} value={duration} onChange={(e) => setDuration(e.target.value)} required />
                    <Field id="type-price" label="Prix (TND)" type="number" min={0} step="0.001" value={price} onChange={(e) => setPrice(e.target.value)} required />
                    <div className="flex gap-3 sm:col-span-3">
                        <Button type="submit" disabled={loading}>{loading ? "Enregistrement..." : "Enregistrer"}</Button>
                        <Button variant="ghost" onClick={() => setEditingId(null)}>Annuler</Button>
                    </div>
                    <p className="text-xs text-muted sm:col-span-3">Les rendez-vous déjà pris gardent le nom et le prix d&apos;origine.</p>
                </form>
            )}
            {error && <Alert variant="error">{error}</Alert>}
        </div>
    );
}
