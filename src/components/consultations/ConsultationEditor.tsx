"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Button from "@/components/ui/Button";
import Alert from "@/components/ui/Alert";
import { Field, TextAreaField } from "@/components/ui/Field";
import {
    LIMITS,
    VITAL_FIELDS,
    bmi,
    type ConsultationContent,
    type VitalKey,
} from "@/lib/consultation-content";
import { applyTemplate, type TemplateData } from "@/lib/consultation-templates";

export type TemplateOption = { id: string; label: string; group: "cabinet" | "integre"; data: TemplateData };

type ConsultationEditorProps = {
    consultationId: string;
    initial: ConsultationContent;
    templates: TemplateOption[];
};

//suggestions de champs propres à une spécialité (le praticien peut écrire n'importe quel libellé)
const FIELD_SUGGESTIONS = [
    "Antécédents", "Traitement en cours", "Allergies", "Glycémie capillaire", "Périmètre crânien",
    "Acuité visuelle OD", "Acuité visuelle OG", "Tension oculaire", "Score de douleur (EVA)",
    "Date des dernières règles", "ECG", "Débit expiratoire de pointe",
];

export default function ConsultationEditor({ consultationId, initial, templates }: ConsultationEditorProps) {
    const router = useRouter();
    const [content, setContent] = useState<ConsultationContent>(initial);
    const [dirty, setDirty] = useState(false);
    const [savedAt, setSavedAt] = useState<string | null>(null);
    const [error, setError] = useState("");
    const [busy, setBusy] = useState(false);
    const [signing, setSigning] = useState(false);
    const [password, setPassword] = useState("");
    const [templateId, setTemplateId] = useState("");
    const [templateMessage, setTemplateMessage] = useState("");

    //avertit avant de quitter avec des modifications non enregistrées
    useEffect(() => {
        if (!dirty) return;
        const handler = (event: BeforeUnloadEvent) => { event.preventDefault(); };
        window.addEventListener("beforeunload", handler);
        return () => window.removeEventListener("beforeunload", handler);
    }, [dirty]);

    function change(patch: Partial<ConsultationContent>) {
        setContent((current) => ({ ...current, ...patch }));
        setDirty(true);
        setSigning(false);
    }
    //un modèle ne remplace JAMAIS ce qui est déjà écrit : il complète les parties vides
    function applySelectedTemplate() {
        const template = templates.find((t) => t.id === templateId);
        if (!template) return;
        const result = applyTemplate(content, template.data);
        setContent(result.content);
        setDirty(true);
        setSigning(false);
        setTemplateMessage(
            [result.added.length ? `Ajouté : ${result.added.join(", ")}.` : "Rien à ajouter.", result.kept.length ? `Conservé : ${result.kept.join(", ")}.` : ""].filter(Boolean).join(" ")
        );
    }
    function setVital(key: VitalKey, raw: string) {
        const value = raw.trim() === "" ? null : Number(raw.replace(",", "."));
        change({ vitals: { ...content.vitals, [key]: value !== null && Number.isFinite(value) ? value : null } });
    }

    async function save(): Promise<boolean> {
        setError("");
        setBusy(true);
        try {
            const response = await fetch(`/api/consultations/${consultationId}`, {
                method: "PUT",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(content),
            });
            const data = await response.json();
            if (!response.ok) {
                setError(data.error ?? "Une erreur est survenue");
                return false;
            }
            setDirty(false);
            setSavedAt(new Date(data.savedAt).toLocaleTimeString("fr-FR"));
            return true;
        } catch {
            setError("Impossible de contacter le serveur");
            return false;
        } finally {
            setBusy(false);
        }
    }

    async function sign() {
        setError("");
        setBusy(true);
        try {
            //on enregistre d'abord : on signe exactement ce qui est affiché
            if (dirty && !(await save())) return;
            setBusy(true);
            const response = await fetch(`/api/consultations/${consultationId}/sign`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ password }),
            });
            const data = await response.json();
            if (!response.ok) {
                setError(data.error ?? "Une erreur est survenue");
                setPassword("");
                return;
            }
            router.refresh();
        } catch {
            setError("Impossible de contacter le serveur");
        } finally {
            setBusy(false);
        }
    }

    async function remove() {
        if (!window.confirm("Supprimer définitivement ce brouillon ?")) return;
        setBusy(true);
        const response = await fetch(`/api/consultations/${consultationId}`, { method: "DELETE" });
        if (!response.ok) {
            const data = await response.json().catch(() => ({}));
            setError(data.error ?? "Une erreur est survenue");
            setBusy(false);
            return;
        }
        setDirty(false);
        router.push("/agenda");
        router.refresh();
    }

    const imc = bmi(content);
    const input = "w-full rounded-control border border-border bg-surface px-3 py-2 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-ring/30";

    return (
        <div className="flex flex-col gap-6">
            <div className="flex flex-wrap items-end gap-3 rounded-control border border-border bg-surface-muted p-4">
                <label className="flex flex-col gap-1.5 text-sm font-medium">
                    Modèle de consultation
                    <select value={templateId} onChange={(e) => { setTemplateId(e.target.value); setTemplateMessage(""); }}
                        className="rounded-control border border-border bg-surface px-3 py-2 text-sm">
                        <option value="">Choisir un modèle…</option>
                        {(["cabinet", "integre"] as const).map((group) => {
                            const options = templates.filter((t) => t.group === group);
                            return options.length === 0 ? null : (
                                <optgroup key={group} label={group === "cabinet" ? "Votre cabinet" : "Modèles intégrés"}>
                                    {options.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
                                </optgroup>
                            );
                        })}
                    </select>
                </label>
                <Button variant="secondary" disabled={!templateId} onClick={applySelectedTemplate}>Appliquer</Button>
                <Link href="/consultations/modeles" className="text-sm font-medium text-brand-600 hover:underline">Gérer les modèles</Link>
                {templateMessage && <p className="w-full text-xs text-muted">{templateMessage}</p>}
            </div>

            <TextAreaField id="reason" label="Motif de consultation" rows={2} maxLength={LIMITS.reason}
                value={content.reason} onChange={(e) => change({ reason: e.target.value })} />

            <fieldset className="rounded-control border border-border p-4">
                <legend className="px-1 text-sm font-semibold">Constantes</legend>
                <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                    {VITAL_FIELDS.map((f) => (
                        <label key={f.key} className="flex flex-col gap-1.5 text-sm font-medium">
                            <span>{f.label} <span className="font-normal text-muted">({f.unit})</span></span>
                            <input type="number" inputMode="decimal" min={f.min} max={f.max} step={f.step} className={input}
                                value={content.vitals[f.key] ?? ""} onChange={(e) => setVital(f.key, e.target.value)} />
                        </label>
                    ))}
                </div>
                {imc !== null && <p className="mt-3 text-sm text-muted">IMC calculé : <strong className="text-foreground">{imc} kg/m²</strong></p>}
            </fieldset>

            <TextAreaField id="observations" label="Observations / examen clinique" rows={8} maxLength={LIMITS.observations}
                value={content.observations} onChange={(e) => change({ observations: e.target.value })} />

            {/* actes réalisés */}
            <fieldset className="flex flex-col gap-3 rounded-control border border-border p-4">
                <legend className="px-1 text-sm font-semibold">Actes réalisés</legend>
                {content.services.map((service, i) => (
                    <div key={i} className="flex gap-2">
                        <input aria-label={`Acte ${i + 1}`} className={input} maxLength={LIMITS.service} value={service}
                            onChange={(e) => change({ services: content.services.map((s, k) => (k === i ? e.target.value : s)) })} />
                        <button type="button" className="px-2 text-sm text-danger hover:underline"
                            onClick={() => change({ services: content.services.filter((_, k) => k !== i) })}>Retirer</button>
                    </div>
                ))}
                {content.services.length < LIMITS.services && (
                    <div><Button variant="secondary" onClick={() => change({ services: [...content.services, ""] })}>+ Ajouter un acte</Button></div>
                )}
            </fieldset>

            {/* champs de spécialité */}
            <fieldset className="flex flex-col gap-3 rounded-control border border-border p-4">
                <legend className="px-1 text-sm font-semibold">Champs spécifiques à la spécialité</legend>
                <datalist id="field-suggestions">{FIELD_SUGGESTIONS.map((s) => <option key={s} value={s} />)}</datalist>
                {content.customFields.map((field, i) => (
                    <div key={i} className="grid gap-2 sm:grid-cols-[1fr_2fr_auto]">
                        <input aria-label={`Libellé du champ ${i + 1}`} list="field-suggestions" placeholder="Libellé" className={input}
                            maxLength={LIMITS.customLabel} value={field.label}
                            onChange={(e) => change({ customFields: content.customFields.map((c, k) => (k === i ? { ...c, label: e.target.value } : c)) })} />
                        <input aria-label={`Valeur du champ ${i + 1}`} placeholder="Valeur" className={input}
                            maxLength={LIMITS.customValue} value={field.value}
                            onChange={(e) => change({ customFields: content.customFields.map((c, k) => (k === i ? { ...c, value: e.target.value } : c)) })} />
                        <button type="button" className="px-2 text-sm text-danger hover:underline"
                            onClick={() => change({ customFields: content.customFields.filter((_, k) => k !== i) })}>Retirer</button>
                    </div>
                ))}
                {content.customFields.length < LIMITS.customFields && (
                    <div><Button variant="secondary" onClick={() => change({ customFields: [...content.customFields, { label: "", value: "" }] })}>+ Ajouter un champ</Button></div>
                )}
            </fieldset>

            <TextAreaField id="followUp" label="Plan de suivi / conduite à tenir" rows={4} maxLength={LIMITS.followUp}
                value={content.followUp} onChange={(e) => change({ followUp: e.target.value })} />

            {error && <Alert variant="error">{error}</Alert>}

            <div className="flex flex-wrap items-center gap-3">
                <Button disabled={busy || !dirty} onClick={save}>{busy ? "Enregistrement..." : "Enregistrer le brouillon"}</Button>
                {dirty ? <span className="text-xs text-danger">Modifications non enregistrées</span>
                    : savedAt && <span className="text-xs text-muted">Enregistré à {savedAt}</span>}
                <span className="flex-1" />
                {!signing && <Button variant="secondary" disabled={busy} onClick={() => setSigning(true)}>Signer et verrouiller…</Button>}
                <Button variant="danger" disabled={busy} onClick={remove}>Supprimer le brouillon</Button>
            </div>

            {signing && (
                <div className="flex flex-col gap-3 rounded-control border border-border bg-surface-muted p-4">
                    <p className="text-sm">
                        <strong>La signature est définitive.</strong> Le compte rendu ne pourra plus être modifié ni supprimé ;
                        seuls des addenda pourront être ajoutés. Saisissez votre mot de passe pour confirmer.
                    </p>
                    <div className="flex flex-wrap items-end gap-3">
                        <div className="w-64">
                            <Field id="sign-password" label="Mot de passe" type="password" autoComplete="current-password"
                                value={password} onChange={(e) => setPassword(e.target.value)} />
                        </div>
                        <Button disabled={busy || password === ""} onClick={sign}>{busy ? "Signature..." : "Signer définitivement"}</Button>
                        <Button variant="ghost" onClick={() => { setSigning(false); setPassword(""); }}>Annuler</Button>
                    </div>
                </div>
            )}
        </div>
    );
}
