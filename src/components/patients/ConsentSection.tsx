"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import Button from "@/components/ui/Button";
import Alert from "@/components/ui/Alert";
import {
    CONSENT_CHANNEL_LABELS,
    CONSENT_METHODS,
    CONSENT_METHOD_LABELS,
    type ConsentChannelName,
    type ConsentMethodName,
} from "@/lib/consent-labels";

type Current = {
    channel: ConsentChannelName;
    granted: boolean | null;
    method: ConsentMethodName | null;
    recordedAt: string | null;
};
type HistoryItem = {
    id: string;
    channel: ConsentChannelName;
    granted: boolean;
    method: ConsentMethodName;
    recordedAt: string;
};

type ConsentSectionProps = {
    patientId: string;
    current: Current[];
    history: HistoryItem[];
    canEdit: boolean;
};

const fmt = (iso: string) => new Date(iso).toLocaleString("fr-FR");

export default function ConsentSection({ patientId, current, history, canEdit }: ConsentSectionProps) {
    const router = useRouter();
    //comment le consentement a été recueilli (conservé dans l'historique comme preuve)
    const [method, setMethod] = useState<ConsentMethodName>("ORAL");
    const [error, setError] = useState("");
    const [loading, setLoading] = useState(false);

    async function record(channel: ConsentChannelName, granted: boolean) {
        setError("");
        setLoading(true);
        try {
            const response = await fetch(`/api/patients/${patientId}/consents`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ channel, granted, method }),
            });
            if (!response.ok) {
                const data = await response.json().catch(() => ({}));
                setError(data.error ?? "Une erreur est survenue");
                return;
            }
            router.refresh();
        } catch {
            setError("Impossible de contacter le serveur");
        } finally {
            setLoading(false);
        }
    }

    return (
        <div className="flex flex-col gap-5">
            <p className="text-sm text-muted">
                Sans accord explicite, aucune communication ne doit être envoyée au patient sur ce canal.
            </p>

            {canEdit && (
                <label className="flex flex-wrap items-center gap-3 text-sm font-medium">
                    Recueilli par voie
                    <select
                        value={method}
                        onChange={(e) => setMethod(e.target.value as ConsentMethodName)}
                        className="rounded-control border border-border bg-surface px-3 py-1.5 text-sm"
                    >
                        {CONSENT_METHODS.map((m) => <option key={m} value={m}>{CONSENT_METHOD_LABELS[m]}</option>)}
                    </select>
                </label>
            )}

            <ul className="divide-y divide-border rounded-control border border-border">
                {current.map((c) => (
                    <li key={c.channel} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                        <div>
                            <p className="text-sm font-medium">{CONSENT_CHANNEL_LABELS[c.channel]}</p>
                            <p className="text-xs text-muted">
                                {c.granted === null
                                    ? "Jamais renseigné"
                                    : `${c.granted ? "Accord" : "Refus / retrait"} · ${CONSENT_METHOD_LABELS[c.method!]} · ${fmt(c.recordedAt!)}`}
                            </p>
                        </div>
                        <div className="flex items-center gap-2">
                            <span className={`rounded-full px-3 py-1 text-xs font-semibold ${
                                c.granted === true ? "bg-success-bg text-success" : c.granted === false ? "bg-danger-bg text-danger" : "bg-surface-muted text-muted"}`}>
                                {c.granted === true ? "Autorisé" : c.granted === false ? "Non autorisé" : "À renseigner"}
                            </span>
                            {canEdit && (
                                c.granted === true
                                    ? <Button variant="danger" disabled={loading} onClick={() => record(c.channel, false)}>Retirer</Button>
                                    : <Button variant="secondary" disabled={loading} onClick={() => record(c.channel, true)}>Recueillir l&apos;accord</Button>
                            )}
                        </div>
                    </li>
                ))}
            </ul>
            {error && <Alert variant="error">{error}</Alert>}

            {history.length > 0 && (
                <details>
                    <summary className="cursor-pointer text-sm font-semibold">Historique ({history.length})</summary>
                    <ul className="mt-2 list-disc pl-5 text-xs text-muted">
                        {history.map((h) => (
                            <li key={h.id}>
                                {fmt(h.recordedAt)} — {CONSENT_CHANNEL_LABELS[h.channel]} : {h.granted ? "accord" : "retrait"} ({CONSENT_METHOD_LABELS[h.method]})
                            </li>
                        ))}
                    </ul>
                </details>
            )}
        </div>
    );
}
