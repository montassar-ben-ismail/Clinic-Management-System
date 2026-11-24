"use client";
import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import Button from "@/components/ui/Button";
import Alert from "@/components/ui/Alert";
import { Field, SelectField } from "@/components/ui/Field";

type TimeOffItem = {
    id: string;
    practitionerId: string | null;
    practitionerName: string | null;
    from: string;
    to: string;
    label: string | null;
    canDelete: boolean;
};

type TimeOffSectionProps = {
    items: TimeOffItem[];
    //choix possibles pour "Pour qui ?" ("" = tout le cabinet, réservé aux administrateurs)
    scopes: { value: string; label: string }[];
    today: string;
};

const formatDate = (dateStr: string) => {
    const [y, m, d] = dateStr.split("-").map(Number);
    return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("fr-FR", { timeZone: "UTC", day: "numeric", month: "short", year: "numeric" });
};

export default function TimeOffSection({ items, scopes, today }: TimeOffSectionProps) {
    const router = useRouter();
    const [scope, setScope] = useState(scopes[0]?.value ?? "");
    const [from, setFrom] = useState(today);
    const [to, setTo] = useState(today);
    const [label, setLabel] = useState("");
    const [error, setError] = useState("");
    const [warning, setWarning] = useState("");
    const [loading, setLoading] = useState(false);

    async function handleAdd(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        setError("");
        setWarning("");
        setLoading(true);
        try {
            const response = await fetch("/api/time-off", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ practitionerId: scope === "" ? null : scope, from, to, label }),
            });
            const data = await response.json();
            if (!response.ok) {
                setError(data.error ?? "Une erreur est survenue");
                return;
            }
            if (data.conflicts > 0) {
                setWarning(`Attention : ${data.conflicts} rendez-vous existant(s) tombent pendant cette période. Ils n'ont pas été annulés : pensez à les déplacer ou à les annuler.`);
            }
            setLabel("");
            router.refresh();
        } catch {
            setError("Impossible de contacter le serveur");
        } finally {
            setLoading(false);
        }
    }

    async function handleDelete(id: string) {
        if (!window.confirm("Supprimer cette période ?")) return;
        const response = await fetch(`/api/time-off/${id}`, { method: "DELETE" });
        if (!response.ok) {
            const data = await response.json().catch(() => ({}));
            setError(data.error ?? "Une erreur est survenue");
            return;
        }
        router.refresh();
    }

    return (
        <div className="flex flex-col gap-5">
            {scopes.length > 0 && (
                <form onSubmit={handleAdd} className="grid gap-4 sm:grid-cols-2">
                    <SelectField id="timeoff-scope" label="Pour qui ?" value={scope} onChange={(e) => setScope(e.target.value)}>
                        {scopes.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
                    </SelectField>
                    <Field id="timeoff-label" label="Libellé (facultatif)" placeholder="Vacances, Noël…" maxLength={100} value={label} onChange={(e) => setLabel(e.target.value)} />
                    <Field id="timeoff-from" label="Du" type="date" value={from} onChange={(e) => { setFrom(e.target.value); if (e.target.value > to) setTo(e.target.value); }} required />
                    <Field id="timeoff-to" label="Au (inclus)" type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} required />
                    <div className="sm:col-span-2"><Button type="submit" disabled={loading}>{loading ? "Ajout..." : "Ajouter"}</Button></div>
                </form>
            )}
            {error && <Alert variant="error">{error}</Alert>}
            {warning && <Alert variant="error">{warning}</Alert>}

            {items.length === 0 ? (
                <p className="text-sm text-muted">Aucun congé ni fermeture à venir.</p>
            ) : (
                <ul className="divide-y divide-border rounded-control border border-border">
                    {items.map((item) => (
                        <li key={item.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                            <div>
                                <p className="text-sm font-medium">
                                    {item.from === item.to ? formatDate(item.from) : `${formatDate(item.from)} → ${formatDate(item.to)}`}
                                    {item.label && <span className="ml-2 text-muted">· {item.label}</span>}
                                </p>
                                <p className="text-xs text-muted">{item.practitionerId === null ? "Cabinet fermé" : `Congé · ${item.practitionerName}`}</p>
                            </div>
                            {item.canDelete && <Button variant="danger" onClick={() => handleDelete(item.id)}>Supprimer</Button>}
                        </li>
                    ))}
                </ul>
            )}
        </div>
    );
}
