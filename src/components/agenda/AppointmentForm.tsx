"use client";
import { FormEvent, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Button from "@/components/ui/Button";
import Alert from "@/components/ui/Alert";
import { Field, SelectField, TextAreaField } from "@/components/ui/Field";
import PatientPicker, { type PickedPatient } from "@/components/agenda/PatientPicker";
import { formatPrice } from "@/lib/money";

type AppointmentFormProps = {
    practitioners: { id: string; name: string }[];
    types: { id: string; name: string; durationMinutes: number; priceMinor: number }[];
    defaultDate: string;
    defaultPractitionerId: string;
    initialPatient: PickedPatient | null;
};

type Occurrence = { date: string; ok: boolean; error?: string };
type Preview = { occurrences: Occurrence[]; bookable: number; time: string };

const formatDate = (dateStr: string) => {
    const [y, m, d] = dateStr.split("-").map(Number);
    return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("fr-FR", { timeZone: "UTC", weekday: "short", day: "numeric", month: "long", year: "numeric" });
};

export default function AppointmentForm({ practitioners, types, defaultDate, defaultPractitionerId, initialPatient }: AppointmentFormProps) {
    const router = useRouter();
    const [patient, setPatient] = useState<PickedPatient | null>(initialPatient);
    const [practitionerId, setPractitionerId] = useState(defaultPractitionerId);
    const [typeId, setTypeId] = useState(types[0]?.id ?? "");
    const [date, setDate] = useState(defaultDate);
    const [time, setTime] = useState("");
    const [status, setStatus] = useState<"CONFIRMED" | "REQUESTED">("CONFIRMED");
    const [notes, setNotes] = useState("");

    //récurrence
    const [repeat, setRepeat] = useState<"NONE" | "WEEK" | "MONTH">("NONE");
    const [interval, setIntervalValue] = useState("1");
    const [count, setCount] = useState("4");
    const [preview, setPreview] = useState<Preview | null>(null);

    const [slots, setSlots] = useState<string[]>([]);
    const [loadingSlots, setLoadingSlots] = useState(false);
    const [reload, setReload] = useState(0);
    const [error, setError] = useState("");
    const [saving, setSaving] = useState(false);

    //créneaux réellement libres, calculés par le serveur (mêmes règles que la création)
    useEffect(() => {
        if (!practitionerId || !typeId || !date) return;
        const controller = new AbortController();
        const params = new URLSearchParams({ practitionerId, consultationTypeId: typeId, date });
        if (patient) params.set("patientId", patient.id);
        (async () => {
            setLoadingSlots(true);
            try {
                const response = await fetch(`/api/agenda/slots?${params}`, { signal: controller.signal });
                const data = await response.json();
                setSlots(response.ok ? data.slots : []);
                //le créneau choisi a peut-être disparu (pris entre-temps)
                setTime((current) => (response.ok && data.slots.includes(current) ? current : ""));
            } catch {
                //annulé : on ignore
            } finally {
                setLoadingSlots(false);
            }
        })();
        return () => controller.abort();
    }, [practitionerId, typeId, date, patient, reload]);

    //toute modification invalide l'aperçu de série déjà calculé
    function invalidatePreview() {
        setPreview(null);
    }

    const base = () => ({ patientId: patient!.id, practitionerId, consultationTypeId: typeId, date, time, status, notes });

    async function handleSubmit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (!patient) return setError("Choisissez un patient");
        if (!time) return setError("Choisissez un créneau");
        setError("");
        setSaving(true);
        try {
            const recurring = repeat !== "NONE";
            //série : 1er envoi = aperçu (rien n'est écrit) ; 2e envoi (après confirmation) = création
            const response = await fetch(recurring ? "/api/appointments/series" : "/api/appointments", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(recurring
                    ? { ...base(), recurrence: { unit: repeat, interval: Number(interval), count: Number(count) }, dryRun: preview === null }
                    : base()),
            });
            const data = await response.json();
            if (recurring && response.ok && data.dryRun) {
                setPreview({ occurrences: data.occurrences, bookable: data.bookable, time: data.time });
                return;
            }
            if (!response.ok) {
                setError(data.error ?? "Une erreur est survenue");
                //conflit : le créneau n'est plus libre, on recalcule la liste
                if (response.status === 409) setReload((n) => n + 1);
                return;
            }
            router.push(`/agenda?vue=jour&date=${date}&praticien=${practitionerId}`);
            router.refresh();
        } catch {
            setError("Impossible de contacter le serveur");
        } finally {
            setSaving(false);
        }
    }

    const selectedType = types.find((t) => t.id === typeId);
    const recurring = repeat !== "NONE";
    const buttonLabel = saving ? "Enregistrement..."
        : !recurring ? "Créer le rendez-vous"
        : preview ? `Confirmer la série (${preview.bookable} rendez-vous)` : "Voir l'aperçu de la série";

    return (
        <form onSubmit={handleSubmit} className="flex flex-col gap-6">
            <div className="flex flex-col gap-1.5">
                <span className="text-sm font-medium">Patient</span>
                <PatientPicker value={patient} onChange={(p) => { setPatient(p); invalidatePreview(); }} />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
                <SelectField id="practitioner" label="Praticien" value={practitionerId} onChange={(e) => { setPractitionerId(e.target.value); invalidatePreview(); }}>
                    {practitioners.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </SelectField>
                <SelectField id="type" label="Type de consultation" value={typeId} onChange={(e) => { setTypeId(e.target.value); invalidatePreview(); }}>
                    {types.map((t) => (
                        <option key={t.id} value={t.id}>{t.name} — {t.durationMinutes} min — {formatPrice(t.priceMinor)}</option>
                    ))}
                </SelectField>
                <Field id="date" label="Date" type="date" value={date} onChange={(e) => { setDate(e.target.value); invalidatePreview(); }} required />
                <SelectField id="status" label="Statut" value={status} onChange={(e) => { setStatus(e.target.value as "CONFIRMED" | "REQUESTED"); invalidatePreview(); }}>
                    <option value="CONFIRMED">Confirmé</option>
                    <option value="REQUESTED">À confirmer</option>
                </SelectField>
            </div>

            <div className="flex flex-col gap-2">
                <span className="text-sm font-medium">
                    Créneau {selectedType ? `(${selectedType.durationMinutes} min)` : ""}
                </span>
                {loadingSlots && slots.length === 0 ? (
                    <p className="text-sm text-muted">Recherche des créneaux…</p>
                ) : slots.length === 0 ? (
                    <p className="rounded-control border border-border bg-surface-muted px-3.5 py-3 text-sm text-muted">
                        Aucun créneau libre ce jour-là (hors horaires, congé, ou complet). Essayez une autre date.
                    </p>
                ) : (
                    <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Créneaux disponibles">
                        {slots.map((slot) => (
                            <button key={slot} type="button" role="radio" aria-checked={time === slot}
                                onClick={() => { setTime(slot); invalidatePreview(); }}
                                className={`rounded-control border px-3.5 py-2 text-sm font-medium transition ${
                                    time === slot ? "border-brand-500 bg-brand-gradient text-white" : "border-border bg-surface hover:bg-surface-muted"}`}>
                                {slot}
                            </button>
                        ))}
                    </div>
                )}
            </div>

            {/* répétition */}
            <fieldset className="flex flex-col gap-4 rounded-control border border-border p-4">
                <legend className="px-1 text-sm font-semibold">Répétition</legend>
                <div className="grid gap-4 sm:grid-cols-3">
                    <SelectField id="repeat" label="Répéter" value={repeat} onChange={(e) => { setRepeat(e.target.value as typeof repeat); invalidatePreview(); }}>
                        <option value="NONE">Ne pas répéter</option>
                        <option value="WEEK">Toutes les N semaines</option>
                        <option value="MONTH">Tous les N mois</option>
                    </SelectField>
                    {recurring && (
                        <>
                            <Field id="interval" label={repeat === "WEEK" ? "N (semaines)" : "N (mois)"} type="number" min={1} max={12}
                                value={interval} onChange={(e) => { setIntervalValue(e.target.value); invalidatePreview(); }} />
                            <Field id="count" label="Nombre de rendez-vous" type="number" min={2} max={52}
                                value={count} onChange={(e) => { setCount(e.target.value); invalidatePreview(); }} />
                        </>
                    )}
                </div>
                {recurring && !preview && (
                    <p className="text-xs text-muted">Vous verrez d&apos;abord un aperçu : les dates impossibles (congé, déjà pris…) seront ignorées.</p>
                )}
                {preview && (
                    <div className="flex flex-col gap-2">
                        <p className="text-sm font-medium">
                            Aperçu à {preview.time} : {preview.bookable} rendez-vous sur {preview.occurrences.length} seront créés.
                        </p>
                        <ul className="max-h-64 overflow-y-auto rounded-control border border-border text-sm">
                            {preview.occurrences.map((o) => (
                                <li key={o.date} className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-3 py-2 last:border-0">
                                    <span className="capitalize">{formatDate(o.date)}</span>
                                    <span className={o.ok ? "text-success" : "text-danger"}>{o.ok ? "OK" : `Ignoré — ${o.error}`}</span>
                                </li>
                            ))}
                        </ul>
                    </div>
                )}
            </fieldset>

            <TextAreaField id="notes" label="Note administrative (facultatif)" maxLength={500} rows={2}
                value={notes} onChange={(e) => setNotes(e.target.value)} />

            {error && <Alert variant="error">{error}</Alert>}
            <div className="flex flex-wrap gap-3">
                <Button type="submit" disabled={saving || !time || !patient || (preview !== null && preview.bookable === 0)}>{buttonLabel}</Button>
                {preview && <Button variant="ghost" onClick={invalidatePreview}>Modifier</Button>}
            </div>
        </form>
    );
}
