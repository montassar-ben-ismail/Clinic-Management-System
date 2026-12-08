"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Button from "@/components/ui/Button";
import Alert from "@/components/ui/Alert";
import { Field, SelectField } from "@/components/ui/Field";
import {
    STATUS_LABELS,
    STATUS_TRANSITIONS,
    canMove,
    requiresStarted,
    type StatusName,
} from "@/lib/scheduling-core";

type AppointmentActionsProps = {
    appointmentId: string;
    status: StatusName;
    //le rendez-vous a-t-il déjà commencé ? (pour « Terminé » / « Absent »)
    started: boolean;
    practitioners: { id: string; name: string }[];
    practitionerId: string;
    date: string;
    //ce rendez-vous fait partie d'une série récurrente
    inSeries: boolean;
};

const ACTION_LABEL: Partial<Record<StatusName, string>> = {
    CONFIRMED: "Confirmer",
    COMPLETED: "Marquer comme terminé",
    CANCELLED: "Annuler le rendez-vous",
    NO_SHOW: "Patient absent",
};

export default function AppointmentActions({ appointmentId, status, started, practitioners, practitionerId, date, inSeries }: AppointmentActionsProps) {
    const router = useRouter();
    const [error, setError] = useState("");
    const [notice, setNotice] = useState("");
    const [busy, setBusy] = useState(false);

    //déplacement
    const [moving, setMoving] = useState(false);
    const [newPractitioner, setNewPractitioner] = useState(practitionerId);
    const [newDate, setNewDate] = useState(date);
    const [slots, setSlots] = useState<string[]>([]);
    const [time, setTime] = useState("");

    useEffect(() => {
        if (!moving || !newDate) return;
        const controller = new AbortController();
        const params = new URLSearchParams({ practitionerId: newPractitioner, date: newDate, appointmentId });
        (async () => {
            try {
                const response = await fetch(`/api/agenda/slots?${params}`, { signal: controller.signal });
                const data = await response.json();
                setSlots(response.ok ? data.slots : []);
                setTime((current) => (response.ok && data.slots.includes(current) ? current : ""));
            } catch {
                //annulé
            }
        })();
        return () => controller.abort();
    }, [moving, newPractitioner, newDate, appointmentId]);

    async function post(path: string, body: unknown) {
        setError("");
        setBusy(true);
        try {
            const response = await fetch(`/api/appointments/${appointmentId}/${path}`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(body),
            });
            const data = await response.json();
            if (!response.ok) {
                setError(data.error ?? "Une erreur est survenue");
                return false;
            }
            //un créneau libéré : y a-t-il des patients en liste d'attente ?
            if (data.waitlistMatches > 0) {
                setNotice(`${data.waitlistMatches} patient(s) en liste d'attente pourraient prendre ce créneau.`);
            }
            if (typeof data.cancelled === "number") {
                setNotice(`${data.cancelled} rendez-vous annulé(s).`);
            }
            router.refresh();
            return true;
        } catch {
            setError("Impossible de contacter le serveur");
            return false;
        } finally {
            setBusy(false);
        }
    }

    function changeStatus(next: StatusName) {
        if (next === "CANCELLED" && !window.confirm("Annuler ce rendez-vous ? Le créneau sera libéré.")) return;
        return post("status", { status: next });
    }

    async function cancelSeries() {
        if (!window.confirm("Annuler ce rendez-vous ET tous les suivants de la série ?")) return;
        await post("cancel-series", {});
    }

    async function handleMove() {
        if (await post("move", { date: newDate, time, practitionerId: newPractitioner })) {
            setMoving(false);
        }
    }

    const transitions = STATUS_TRANSITIONS[status];
    if (transitions.length === 0 && !canMove(status)) {
        return (
            <div className="flex flex-col gap-3">
                <p className="text-sm text-muted">
                    Ce rendez-vous est « {STATUS_LABELS[status]} » : il n&apos;est plus modifiable.
                </p>
                {notice && <Alert variant="success">{notice} <Link href="/agenda/attente" className="font-semibold underline">Voir la liste d&apos;attente</Link></Alert>}
            </div>
        );
    }

    return (
        <div className="flex flex-col gap-4">
            <div className="flex flex-wrap gap-3">
                {transitions.map((next) => {
                    const blocked = requiresStarted(next) && !started;
                    return (
                        <Button key={next}
                            variant={next === "CANCELLED" || next === "NO_SHOW" ? "danger" : next === "CONFIRMED" ? "primary" : "secondary"}
                            disabled={busy || blocked}
                            title={blocked ? "Disponible une fois le rendez-vous commencé" : undefined}
                            onClick={() => changeStatus(next)}>
                            {ACTION_LABEL[next] ?? STATUS_LABELS[next]}
                        </Button>
                    );
                })}
                {inSeries && (
                    <Button variant="danger" disabled={busy} onClick={cancelSeries}>Annuler cette série</Button>
                )}
                {canMove(status) && (
                    <Button variant="secondary" disabled={busy} onClick={() => setMoving((v) => !v)}>
                        {moving ? "Fermer le déplacement" : "Déplacer"}
                    </Button>
                )}
            </div>

            {moving && (
                <div className="flex flex-col gap-4 rounded-control border border-border bg-surface-muted p-4">
                    <div className="grid gap-4 sm:grid-cols-2">
                        <SelectField id="move-practitioner" label="Praticien" value={newPractitioner} onChange={(e) => setNewPractitioner(e.target.value)}>
                            {practitioners.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                        </SelectField>
                        <Field id="move-date" label="Nouvelle date" type="date" value={newDate} onChange={(e) => setNewDate(e.target.value)} />
                    </div>
                    {slots.length === 0 ? (
                        <p className="text-sm text-muted">Aucun créneau libre ce jour-là.</p>
                    ) : (
                        <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Créneaux disponibles">
                            {slots.map((slot) => (
                                <button key={slot} type="button" role="radio" aria-checked={time === slot} onClick={() => setTime(slot)}
                                    className={`rounded-control border px-3.5 py-2 text-sm font-medium transition ${
                                        time === slot ? "border-brand-500 bg-brand-gradient text-white" : "border-border bg-surface hover:bg-surface-muted"}`}>
                                    {slot}
                                </button>
                            ))}
                        </div>
                    )}
                    <div>
                        <Button disabled={busy || !time} onClick={handleMove}>Confirmer le déplacement</Button>
                    </div>
                </div>
            )}
            {error && <Alert variant="error">{error}</Alert>}
            {notice && <Alert variant="success">{notice} <Link href="/agenda/attente" className="font-semibold underline">Voir la liste d&apos;attente</Link></Alert>}
        </div>
    );
}
