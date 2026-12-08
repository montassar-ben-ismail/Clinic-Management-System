"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import Button from "@/components/ui/Button";
import Alert from "@/components/ui/Alert";

export type WaitlistItem = {
    id: string;
    patientId: string;
    patientName: string;
    typeName: string;
    practitionerLabel: string;
    dateFrom: string;
    dateTo: string;
    status: "WAITING" | "OFFERED";
    notes: string | null;
    suggestions: { practitionerId: string; practitionerName: string; date: string; time: string }[];
};

const fmt = (dateStr: string, long = false) => {
    const [y, m, d] = dateStr.split("-").map(Number);
    return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("fr-FR", {
        timeZone: "UTC", day: "numeric", month: "short", ...(long ? { weekday: "short" } : { year: "numeric" }),
    });
};

export default function WaitlistBoard({ items, canWrite }: { items: WaitlistItem[]; canWrite: boolean }) {
    const router = useRouter();
    const [error, setError] = useState("");
    const [message, setMessage] = useState("");
    const [busy, setBusy] = useState(false);

    async function call(url: string, method: string, body?: unknown, success?: string) {
        setError("");
        setMessage("");
        setBusy(true);
        try {
            const response = await fetch(url, {
                method,
                headers: { "Content-Type": "application/json" },
                body: body ? JSON.stringify(body) : undefined,
            });
            const data = await response.json();
            if (!response.ok) {
                setError(data.error ?? "Une erreur est survenue");
                return;
            }
            if (success) setMessage(success);
            router.refresh();
        } catch {
            setError("Impossible de contacter le serveur");
        } finally {
            setBusy(false);
        }
    }

    if (items.length === 0) {
        return <p className="text-sm text-muted">Personne en liste d&apos;attente.</p>;
    }

    return (
        <div className="flex flex-col gap-4">
            {error && <Alert variant="error">{error}</Alert>}
            {message && <Alert variant="success">{message}</Alert>}
            <ul className="flex flex-col gap-4">
                {items.map((item) => (
                    <li key={item.id} className="rounded-control border border-border p-4">
                        <div className="flex flex-wrap items-start justify-between gap-3">
                            <div>
                                <Link href={`/patients/${item.patientId}`} className="font-medium text-brand-700 hover:underline dark:text-brand-300">
                                    {item.patientName}
                                </Link>
                                <p className="text-xs text-muted">
                                    {item.typeName} · {item.practitionerLabel} · du {fmt(item.dateFrom)} au {fmt(item.dateTo)}
                                </p>
                                {item.notes && <p className="mt-1 text-xs text-muted">{item.notes}</p>}
                            </div>
                            <div className="flex items-center gap-2">
                                {item.status === "OFFERED" && (
                                    <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-900">Créneau proposé</span>
                                )}
                                {canWrite && (
                                    <Button variant="ghost" disabled={busy}
                                        onClick={() => window.confirm("Retirer ce patient de la liste d'attente ?") && call(`/api/waitlist/${item.id}`, "DELETE")}>
                                        Retirer
                                    </Button>
                                )}
                            </div>
                        </div>

                        <div className="mt-3">
                            <p className="mb-2 text-xs font-semibold text-muted">Créneaux libres correspondants</p>
                            {item.suggestions.length === 0 ? (
                                <p className="text-sm text-muted">Aucun créneau libre dans cette fenêtre pour le moment.</p>
                            ) : (
                                <ul className="flex flex-col gap-2">
                                    {item.suggestions.map((s) => (
                                        <li key={`${s.practitionerId}-${s.date}-${s.time}`} className="flex flex-wrap items-center justify-between gap-2 rounded-control bg-surface-muted px-3 py-2 text-sm">
                                            <span><strong>{fmt(s.date, true)} à {s.time}</strong> · {s.practitionerName}</span>
                                            {canWrite && (
                                                <span className="flex gap-2">
                                                    <Button variant="secondary" disabled={busy}
                                                        onClick={() => call(`/api/waitlist/${item.id}/offer`, "POST",
                                                            { practitionerId: s.practitionerId, date: s.date, time: s.time }, "Proposition envoyée par email")}>
                                                        Proposer par email
                                                    </Button>
                                                    <Button disabled={busy}
                                                        onClick={() => call(`/api/waitlist/${item.id}/book`, "POST",
                                                            { practitionerId: s.practitionerId, date: s.date, time: s.time }, "Rendez-vous créé")}>
                                                        Réserver
                                                    </Button>
                                                </span>
                                            )}
                                        </li>
                                    ))}
                                </ul>
                            )}
                        </div>
                    </li>
                ))}
            </ul>
        </div>
    );
}
