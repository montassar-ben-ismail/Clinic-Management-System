"use client";
import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import Button from "@/components/ui/Button";
import Alert from "@/components/ui/Alert";
import { Field, SelectField, TextAreaField } from "@/components/ui/Field";
import PatientPicker, { type PickedPatient } from "@/components/agenda/PatientPicker";

type WaitlistAddFormProps = {
    practitioners: { id: string; name: string }[];
    types: { id: string; name: string }[];
    today: string;
    defaultTo: string;
};

export default function WaitlistAddForm({ practitioners, types, today, defaultTo }: WaitlistAddFormProps) {
    const router = useRouter();
    const [patient, setPatient] = useState<PickedPatient | null>(null);
    const [typeId, setTypeId] = useState(types[0]?.id ?? "");
    const [practitionerId, setPractitionerId] = useState("");
    const [dateFrom, setDateFrom] = useState(today);
    const [dateTo, setDateTo] = useState(defaultTo);
    const [notes, setNotes] = useState("");
    const [error, setError] = useState("");
    const [loading, setLoading] = useState(false);

    async function handleSubmit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (!patient) return setError("Choisissez un patient");
        setError("");
        setLoading(true);
        try {
            const response = await fetch("/api/waitlist", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    patientId: patient.id, consultationTypeId: typeId,
                    practitionerId: practitionerId === "" ? null : practitionerId,
                    dateFrom, dateTo, notes,
                }),
            });
            const data = await response.json();
            if (!response.ok) {
                setError(data.error ?? "Une erreur est survenue");
                return;
            }
            setPatient(null);
            setNotes("");
            router.refresh();
        } catch {
            setError("Impossible de contacter le serveur");
        } finally {
            setLoading(false);
        }
    }

    return (
        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
                <span className="text-sm font-medium">Patient</span>
                <PatientPicker value={patient} onChange={setPatient} />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
                <SelectField id="wl-type" label="Type de consultation" value={typeId} onChange={(e) => setTypeId(e.target.value)}>
                    {types.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                </SelectField>
                <SelectField id="wl-practitioner" label="Praticien" value={practitionerId} onChange={(e) => setPractitionerId(e.target.value)}>
                    <option value="">Peu importe</option>
                    {practitioners.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </SelectField>
                <Field id="wl-from" label="À partir du" type="date" min={today} value={dateFrom}
                    onChange={(e) => { setDateFrom(e.target.value); if (e.target.value > dateTo) setDateTo(e.target.value); }} required />
                <Field id="wl-to" label="Jusqu'au" type="date" min={dateFrom} value={dateTo} onChange={(e) => setDateTo(e.target.value)} required />
            </div>
            <TextAreaField id="wl-notes" label="Note (facultatif)" rows={2} maxLength={300} value={notes} onChange={(e) => setNotes(e.target.value)} />
            {error && <Alert variant="error">{error}</Alert>}
            <div><Button type="submit" disabled={loading || !patient}>{loading ? "Ajout..." : "Ajouter à la liste d'attente"}</Button></div>
        </form>
    );
}
