"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import Button from "@/components/ui/Button";
import Alert from "@/components/ui/Alert";

const CONFIRMATION = "ANONYMISER";

type PrivacySectionProps = {
    patientId: string;
    canExport: boolean;
    canAnonymize: boolean;
};

//export des données d'un patient et anonymisation (administrateur)
export default function PrivacySection({ patientId, canExport, canAnonymize }: PrivacySectionProps) {
    const router = useRouter();
    const [typed, setTyped] = useState("");
    const [error, setError] = useState("");
    const [loading, setLoading] = useState(false);

    async function handleAnonymize() {
        setError("");
        setLoading(true);
        try {
            const response = await fetch(`/api/patients/${patientId}/anonymize`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ confirm: typed }),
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
        <div className="flex flex-col gap-6">
            {canExport && (
                <div>
                    <h3 className="text-sm font-semibold">Exporter les données</h3>
                    <p className="mt-1 text-sm text-muted">
                        Fichier JSON : fiche, consentements et liste des documents (les fichiers eux-mêmes ne sont pas inclus).
                        Cette action est enregistrée dans le journal d&apos;audit.
                    </p>
                    <a href={`/api/patients/${patientId}/export`}
                        className="mt-3 inline-block rounded-control border border-border bg-surface px-4 py-2 text-sm font-semibold hover:bg-surface-muted">
                        Exporter (JSON)
                    </a>
                </div>
            )}

            {canAnonymize && (
                <div className="rounded-control border border-danger-border bg-danger-bg p-4">
                    <h3 className="text-sm font-semibold text-danger">Anonymiser ce patient</h3>
                    <p className="mt-1 text-sm text-danger">
                        <strong>Irréversible.</strong> L&apos;identité, les coordonnées, les notes, les consentements et tous les documents
                        sont effacés définitivement. Vérifiez vos obligations légales de conservation du dossier avant de continuer.
                    </p>
                    <div className="mt-3 flex flex-wrap items-end gap-3">
                        <label className="flex flex-col gap-1.5 text-sm font-medium text-danger">
                            Tapez {CONFIRMATION} pour confirmer
                            <input value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off"
                                className="rounded-control border border-danger-border bg-surface px-3 py-2 text-sm text-foreground" />
                        </label>
                        <Button variant="danger" disabled={loading || typed !== CONFIRMATION} onClick={handleAnonymize}>
                            {loading ? "Anonymisation..." : "Anonymiser définitivement"}
                        </Button>
                    </div>
                    {error && <div className="mt-3"><Alert variant="error">{error}</Alert></div>}
                </div>
            )}
        </div>
    );
}
