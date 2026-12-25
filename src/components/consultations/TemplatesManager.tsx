"use client";
import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import Button from "@/components/ui/Button";
import Alert from "@/components/ui/Alert";
import { Field, TextAreaField } from "@/components/ui/Field";
import { BUILT_IN_TEMPLATES, type TemplateData } from "@/lib/consultation-templates";

type ClinicTemplate = TemplateData & { id: string; active: boolean };

const lines = (text: string) => text.split("\n").map((l) => l.trim()).filter(Boolean);

export default function TemplatesManager({ templates }: { templates: ClinicTemplate[] }) {
    const router = useRouter();
    const [editingId, setEditingId] = useState<string | null>(null); //"new" = création
    const [name, setName] = useState("");
    const [specialty, setSpecialty] = useState("");
    const [observations, setObservations] = useState("");
    const [followUp, setFollowUp] = useState("");
    const [services, setServices] = useState("");
    const [customFields, setCustomFields] = useState("");
    const [error, setError] = useState("");
    const [loading, setLoading] = useState(false);

    function startEdit(t: (TemplateData & { id?: string }) | null) {
        setEditingId(t?.id ?? "new");
        setName(t?.name ?? "");
        setSpecialty(t?.specialty ?? "");
        setObservations(t?.observations ?? "");
        setFollowUp(t?.followUp ?? "");
        setServices((t?.services ?? []).join("\n"));
        setCustomFields((t?.customFields ?? []).join("\n"));
        setError("");
    }

    async function send(url: string, method: string, body: unknown) {
        setError("");
        setLoading(true);
        try {
            const response = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
            const data = await response.json();
            if (!response.ok) {
                setError(data.error ?? "Une erreur est survenue");
                return false;
            }
            router.refresh();
            return true;
        } catch {
            setError("Impossible de contacter le serveur");
            return false;
        } finally {
            setLoading(false);
        }
    }

    async function handleSave(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        const body = { name, specialty, observations, followUp, services: lines(services), customFields: lines(customFields) };
        const creating = editingId === "new";
        if (await send(creating ? "/api/consultation-templates" : `/api/consultation-templates/${editingId}`, creating ? "POST" : "PATCH", body)) {
            setEditingId(null);
        }
    }

    const toData = (t: TemplateData) => ({ name: t.name, specialty: t.specialty, observations: t.observations, followUp: t.followUp, services: t.services, customFields: t.customFields });

    return (
        <div className="flex flex-col gap-8">
            <section>
                <h2 className="text-lg font-semibold">Modèles de votre cabinet</h2>
                {templates.length === 0 ? (
                    <p className="mt-2 text-sm text-muted">Aucun modèle. Copiez un modèle intégré ci-dessous ou créez le vôtre.</p>
                ) : (
                    <ul className="mt-3 divide-y divide-border rounded-control border border-border">
                        {templates.map((t) => (
                            <li key={t.id} className={`flex flex-wrap items-center justify-between gap-3 px-4 py-3 ${t.active ? "" : "opacity-60"}`}>
                                <div>
                                    <p className="text-sm font-medium">{t.name}{!t.active && <span className="ml-2 text-xs text-muted">(désactivé)</span>}</p>
                                    <p className="text-xs text-muted">{t.specialty ?? "Toutes spécialités"} · {t.services.length} acte(s) · {t.customFields.length} champ(s)</p>
                                </div>
                                <div className="flex gap-2">
                                    <Button variant="secondary" onClick={() => startEdit(t)}>Modifier</Button>
                                    <Button variant="ghost" disabled={loading} onClick={() => send(`/api/consultation-templates/${t.id}`, "PATCH", { ...toData(t), active: !t.active })}>
                                        {t.active ? "Désactiver" : "Réactiver"}
                                    </Button>
                                </div>
                            </li>
                        ))}
                    </ul>
                )}
                {editingId === null && <div className="mt-3"><Button variant="secondary" onClick={() => startEdit(null)}>+ Nouveau modèle</Button></div>}
            </section>

            {editingId !== null && (
                <form onSubmit={handleSave} className="flex flex-col gap-4 rounded-control border border-border bg-surface-muted p-4">
                    <h3 className="text-sm font-semibold">{editingId === "new" ? "Nouveau modèle" : "Modifier le modèle"}</h3>
                    <div className="grid gap-4 sm:grid-cols-2">
                        <Field id="tpl-name" label="Nom" value={name} onChange={(e) => setName(e.target.value)} required maxLength={100} />
                        <Field id="tpl-specialty" label="Spécialité (facultatif)" value={specialty} onChange={(e) => setSpecialty(e.target.value)} maxLength={100} />
                    </div>
                    <TextAreaField id="tpl-observations" label="Trame des observations (titres à compléter)" rows={6} value={observations} onChange={(e) => setObservations(e.target.value)} />
                    <TextAreaField id="tpl-followup" label="Trame du plan de suivi" rows={4} value={followUp} onChange={(e) => setFollowUp(e.target.value)} />
                    <div className="grid gap-4 sm:grid-cols-2">
                        <TextAreaField id="tpl-services" label="Actes suggérés (un par ligne)" rows={4} value={services} onChange={(e) => setServices(e.target.value)} />
                        <TextAreaField id="tpl-fields" label="Champs spécifiques (un libellé par ligne)" rows={4} value={customFields} onChange={(e) => setCustomFields(e.target.value)} />
                    </div>
                    <p className="text-xs text-muted">
                        Un modèle est une structure : titres, actes et libellés. N&apos;y écrivez jamais de donnée de patient ni de consigne médicale individuelle.
                    </p>
                    {error && <Alert variant="error">{error}</Alert>}
                    <div className="flex gap-3">
                        <Button type="submit" disabled={loading}>{loading ? "Enregistrement..." : "Enregistrer"}</Button>
                        <Button variant="ghost" onClick={() => setEditingId(null)}>Annuler</Button>
                    </div>
                </form>
            )}
            {editingId === null && error && <Alert variant="error">{error}</Alert>}

            <section>
                <h2 className="text-lg font-semibold">Modèles intégrés</h2>
                <p className="mt-1 text-sm text-muted">
                    Points de départ génériques. Ils ne remplacent pas l&apos;avis de vos praticiens : copiez-les dans votre cabinet, puis faites-les valider et adapter.
                </p>
                <ul className="mt-3 divide-y divide-border rounded-control border border-border">
                    {BUILT_IN_TEMPLATES.map((t) => (
                        <li key={t.key} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                            <div>
                                <p className="text-sm font-medium">{t.name}</p>
                                <p className="text-xs text-muted">{t.specialty ?? "Toutes spécialités"} · {t.customFields.join(", ")}</p>
                            </div>
                            <Button variant="secondary" disabled={loading} onClick={() => send("/api/consultation-templates", "POST", toData(t))}>
                                Copier dans mon cabinet
                            </Button>
                        </li>
                    ))}
                </ul>
            </section>
        </div>
    );
}
