"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import Button from "@/components/ui/Button";
import Alert from "@/components/ui/Alert";
import { SelectField } from "@/components/ui/Field";

type Range = { weekday: number; start: string; end: string };

type WorkingHoursSectionProps = {
    practitioners: { id: string; name: string }[];
    //praticiens dont l'utilisateur peut modifier les horaires
    manageable: string[];
    hours: Record<string, Range[]>;
};

const DAYS = ["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi", "Dimanche"];

const timeInput = "rounded-control border border-border bg-surface px-2.5 py-1.5 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-ring/30 disabled:opacity-60";

export default function WorkingHoursSection({ practitioners, manageable, hours }: WorkingHoursSectionProps) {
    const router = useRouter();
    const [practitionerId, setPractitionerId] = useState(practitioners[0]?.id ?? "");
    //plages modifiées localement, par praticien (jusqu'à l'enregistrement)
    const [draft, setDraft] = useState<Record<string, Range[]>>(hours);
    const [error, setError] = useState("");
    const [message, setMessage] = useState("");
    const [saving, setSaving] = useState(false);

    const ranges = draft[practitionerId] ?? [];
    const editable = manageable.includes(practitionerId);

    function setRanges(next: Range[]) {
        setDraft((current) => ({ ...current, [practitionerId]: next }));
        setMessage("");
    }
    function update(index: number, patch: Partial<Range>) {
        setRanges(ranges.map((r, i) => (i === index ? { ...r, ...patch } : r)));
    }

    async function save() {
        setError("");
        setMessage("");
        setSaving(true);
        try {
            const response = await fetch("/api/working-hours", {
                method: "PUT",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ practitionerId, ranges }),
            });
            const data = await response.json();
            if (!response.ok) {
                setError(data.error ?? "Une erreur est survenue");
                return;
            }
            setMessage("Horaires enregistrés");
            router.refresh();
        } catch {
            setError("Impossible de contacter le serveur");
        } finally {
            setSaving(false);
        }
    }

    if (practitioners.length === 0) {
        return <p className="text-sm text-muted">Aucun praticien dans ce cabinet.</p>;
    }

    return (
        <div className="flex flex-col gap-5">
            {practitioners.length > 1 && (
                <div className="max-w-xs">
                    <SelectField id="hours-practitioner" label="Praticien" value={practitionerId}
                        onChange={(e) => { setPractitionerId(e.target.value); setMessage(""); setError(""); }}>
                        {practitioners.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                    </SelectField>
                </div>
            )}
            <p className="text-sm text-muted">
                Heures locales du cabinet. Pour une pause déjeuner, créez deux plages le même jour (ex. 09:00–12:30 puis 14:00–18:00) :
                l&apos;espace entre les deux est la pause.
            </p>

            <div className="flex flex-col divide-y divide-border rounded-control border border-border">
                {DAYS.map((day, index) => {
                    const weekday = index + 1;
                    const dayRanges = ranges.map((r, i) => ({ r, i })).filter(({ r }) => r.weekday === weekday);
                    return (
                        <div key={day} className="flex flex-wrap items-start gap-x-6 gap-y-2 px-4 py-3">
                            <span className="w-24 pt-1.5 text-sm font-medium">{day}</span>
                            <div className="flex flex-1 flex-col gap-2">
                                {dayRanges.length === 0 && <span className="pt-1.5 text-sm text-muted">Fermé</span>}
                                {dayRanges.map(({ r, i }) => (
                                    <div key={i} className="flex flex-wrap items-center gap-2">
                                        <input type="time" aria-label={`${day} début`} className={timeInput} value={r.start} disabled={!editable}
                                            onChange={(e) => update(i, { start: e.target.value })} />
                                        <span className="text-muted">→</span>
                                        <input type="time" aria-label={`${day} fin`} className={timeInput} value={r.end} disabled={!editable}
                                            onChange={(e) => update(i, { end: e.target.value })} />
                                        {editable && (
                                            <button type="button" aria-label="Supprimer cette plage" className="px-2 text-sm text-danger hover:underline"
                                                onClick={() => setRanges(ranges.filter((_, k) => k !== i))}>
                                                Retirer
                                            </button>
                                        )}
                                    </div>
                                ))}
                            </div>
                            {editable && (
                                <button type="button" className="pt-1.5 text-sm font-semibold text-brand-600 hover:underline"
                                    onClick={() => setRanges([...ranges, { weekday, start: dayRanges.length ? "14:00" : "09:00", end: dayRanges.length ? "18:00" : "12:30" }])}>
                                    + Plage
                                </button>
                            )}
                        </div>
                    );
                })}
            </div>

            {error && <Alert variant="error">{error}</Alert>}
            {message && <Alert variant="success">{message}</Alert>}
            {editable ? (
                <div>
                    <Button disabled={saving} onClick={save}>{saving ? "Enregistrement..." : "Enregistrer les horaires"}</Button>
                    <p className="mt-2 text-xs text-muted">Les rendez-vous déjà pris ne sont pas modifiés.</p>
                </div>
            ) : (
                <p className="text-sm text-muted">Seuls un administrateur ou le praticien lui-même peuvent modifier ces horaires.</p>
            )}
        </div>
    );
}
