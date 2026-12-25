"use client";
import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import Button from "@/components/ui/Button";
import Alert from "@/components/ui/Alert";
import { Field } from "@/components/ui/Field";

type BookingSettingsSectionProps = {
    clinicName: string;
    appUrl: string;
    initial: {
        enabled: boolean;
        slug: string | null;
        minNoticeHours: number;
        horizonDays: number;
    };
    practitioners: { id: string; name: string; accepts: boolean }[];
    types: { id: string; name: string; publicBookable: boolean }[];
};

//"Cabinet du Dr Müller" -> "cabinet-du-dr-muller"
function slugify(text: string) {
    return text.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()
        .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 50);
}

export default function BookingSettingsSection({ clinicName, appUrl, initial, practitioners, types }: BookingSettingsSectionProps) {
    const router = useRouter();
    const [enabled, setEnabled] = useState(initial.enabled);
    const [slug, setSlug] = useState(initial.slug ?? slugify(clinicName));
    const [minNotice, setMinNotice] = useState(String(initial.minNoticeHours));
    const [horizon, setHorizon] = useState(String(initial.horizonDays));
    const [practitionerIds, setPractitionerIds] = useState(new Set(practitioners.filter((p) => p.accepts).map((p) => p.id)));
    const [typeIds, setTypeIds] = useState(new Set(types.filter((t) => t.publicBookable).map((t) => t.id)));
    const [error, setError] = useState("");
    const [message, setMessage] = useState("");
    const [saving, setSaving] = useState(false);

    function toggle(set: Set<string>, id: string, apply: (next: Set<string>) => void) {
        const next = new Set(set);
        if (next.has(id)) next.delete(id);
        else next.add(id);
        apply(next);
        setMessage("");
    }

    async function handleSubmit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        setError("");
        setMessage("");
        setSaving(true);
        try {
            const response = await fetch("/api/booking-settings", {
                method: "PUT",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    enabled,
                    slug: slug.trim() === "" ? null : slug,
                    minNoticeHours: Number(minNotice),
                    horizonDays: Number(horizon),
                    practitionerIds: [...practitionerIds],
                    typeIds: [...typeIds],
                }),
            });
            const data = await response.json();
            if (!response.ok) {
                setError(data.error ?? "Une erreur est survenue");
                return;
            }
            setMessage("Réglages enregistrés");
            router.refresh();
        } catch {
            setError("Impossible de contacter le serveur");
        } finally {
            setSaving(false);
        }
    }

    const publicUrl = `${appUrl}/rdv/${slug}`;

    return (
        <form onSubmit={handleSubmit} className="flex flex-col gap-5">
            <label className="flex items-start gap-3 text-sm">
                <input type="checkbox" checked={enabled} onChange={(e) => { setEnabled(e.target.checked); setMessage(""); }} className="mt-1 h-4 w-4" />
                <span>
                    <strong>Activer la réservation en ligne</strong>
                    <span className="block text-muted">
                        Désactivée par défaut. Une fois activée, n&apos;importe qui disposant du lien peut demander un rendez-vous ;
                        le patient confirme par email puis votre équipe valide.
                    </span>
                </span>
            </label>

            <div className="grid gap-4 sm:grid-cols-3">
                <div className="sm:col-span-3">
                    <Field id="booking-slug" label="Adresse de la page publique" value={slug} maxLength={50}
                        onChange={(e) => { setSlug(e.target.value.toLowerCase()); setMessage(""); }}
                        placeholder="cabinet-dupont" />
                    {enabled && slug && <p className="mt-1.5 break-all text-xs text-muted">Lien à partager : <span className="font-medium text-foreground">{publicUrl}</span></p>}
                </div>
                <Field id="booking-notice" label="Délai minimum (heures)" type="number" min={0} max={720} value={minNotice} onChange={(e) => setMinNotice(e.target.value)} />
                <Field id="booking-horizon" label="Réservable jusqu'à (jours)" type="number" min={1} max={365} value={horizon} onChange={(e) => setHorizon(e.target.value)} />
            </div>

            <div className="grid gap-5 sm:grid-cols-2">
                <fieldset>
                    <legend className="mb-2 text-sm font-semibold">Praticiens proposés</legend>
                    <div className="flex flex-col gap-2">
                        {practitioners.length === 0 && <p className="text-sm text-muted">Aucun praticien.</p>}
                        {practitioners.map((p) => (
                            <label key={p.id} className="flex items-center gap-2 text-sm">
                                <input type="checkbox" checked={practitionerIds.has(p.id)} onChange={() => toggle(practitionerIds, p.id, setPractitionerIds)} className="h-4 w-4" />
                                {p.name}
                            </label>
                        ))}
                    </div>
                </fieldset>
                <fieldset>
                    <legend className="mb-2 text-sm font-semibold">Consultations proposées</legend>
                    <div className="flex flex-col gap-2">
                        {types.length === 0 && <p className="text-sm text-muted">Aucun type actif.</p>}
                        {types.map((t) => (
                            <label key={t.id} className="flex items-center gap-2 text-sm">
                                <input type="checkbox" checked={typeIds.has(t.id)} onChange={() => toggle(typeIds, t.id, setTypeIds)} className="h-4 w-4" />
                                {t.name}
                            </label>
                        ))}
                    </div>
                </fieldset>
            </div>

            <p className="text-xs text-muted">
                Les visiteurs ne voient que les praticiens et consultations cochés, et seulement les créneaux réellement libres.
                Complétez votre information RGPD (responsable de traitement, durée de conservation) selon votre politique.
            </p>
            {error && <Alert variant="error">{error}</Alert>}
            {message && <Alert variant="success">{message}</Alert>}
            <div><Button type="submit" disabled={saving}>{saving ? "Enregistrement..." : "Enregistrer"}</Button></div>
        </form>
    );
}
