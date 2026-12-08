"use client";
import { ChangeEvent, useState } from "react";
import Link from "next/link";
import Button from "@/components/ui/Button";
import Alert from "@/components/ui/Alert";

type Report = {
    total: number;
    importable: number;
    duplicates: number;
    invalid: number;
    errors: { line: number; message: string }[];
    skipped: { line: number; message: string }[];
};

const MAX_BYTES = 1_000_000;

//import en 2 étapes : 1) analyse (aperçu, rien n'est écrit)  2) confirmation
export default function PatientImport({ templateHeaders }: { templateHeaders: string }) {
    const [csv, setCsv] = useState("");
    const [fileName, setFileName] = useState("");
    const [report, setReport] = useState<Report | null>(null);
    const [done, setDone] = useState(false);
    const [error, setError] = useState("");
    const [loading, setLoading] = useState(false);

    async function handleFile(event: ChangeEvent<HTMLInputElement>) {
        const file = event.target.files?.[0];
        setReport(null);
        setDone(false);
        setError("");
        if (!file) return;
        if (!file.name.toLowerCase().endsWith(".csv")) {
            setError("Choisissez un fichier .csv");
            return;
        }
        if (file.size > MAX_BYTES) {
            setError("Fichier trop volumineux (1 Mo maximum)");
            return;
        }
        const text = await file.text();
        setCsv(text);
        setFileName(file.name);
        await send(text, true);
    }

    async function send(text: string, dryRun: boolean) {
        setError("");
        setLoading(true);
        try {
            const response = await fetch("/api/patients/import", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ csv: text, dryRun }),
            });
            const data = await response.json();
            if (!response.ok) {
                setError(data.error ?? "Une erreur est survenue");
                setReport(null);
                return;
            }
            setReport(data.report);
            if (!dryRun) setDone(true);
        } catch {
            setError("Impossible de contacter le serveur");
        } finally {
            setLoading(false);
        }
    }

    const templateHref = `data:text/csv;charset=utf-8,${encodeURIComponent(templateHeaders + "\n")}`;

    return (
        <div className="flex flex-col gap-6">
            <div className="rounded-control border border-border bg-surface-muted p-4 text-sm text-muted">
                <p>Format : fichier <strong>.csv</strong> (séparateur « , » ou « ; »), 1 Mo et 1000 lignes maximum.</p>
                <p className="mt-1">Colonnes obligatoires : <code>firstName</code>, <code>lastName</code>. Dates : AAAA-MM-JJ ou JJ/MM/AAAA. Étiquettes séparées par « | ».</p>
                <a href={templateHref} download="modele-patients.csv" className="mt-2 inline-block font-medium text-brand-600 hover:underline">
                    Télécharger le modèle
                </a>
            </div>

            {!done && (
                <label className="flex cursor-pointer flex-col gap-2 text-sm font-medium">
                    Fichier CSV
                    <input type="file" accept=".csv,text/csv" onChange={handleFile} disabled={loading}
                        className="text-sm file:mr-3 file:rounded-control file:border-0 file:bg-brand-100 file:px-4 file:py-2 file:font-semibold file:text-brand-800" />
                </label>
            )}

            {error && <Alert variant="error">{error}</Alert>}

            {report && (
                <div className="flex flex-col gap-4">
                    <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                        {[
                            ["Lignes lues", report.total],
                            [done ? "Importés" : "À importer", report.importable],
                            ["Doublons ignorés", report.duplicates],
                            ["Lignes invalides", report.invalid],
                        ].map(([label, value]) => (
                            <div key={label as string} className="rounded-control border border-border bg-surface p-3">
                                <dt className="text-xs text-muted">{label}</dt>
                                <dd className="text-2xl font-bold">{value}</dd>
                            </div>
                        ))}
                    </dl>

                    {report.errors.length > 0 && (
                        <details open>
                            <summary className="cursor-pointer text-sm font-semibold">Lignes invalides (non importées)</summary>
                            <ul className="mt-2 list-disc pl-5 text-sm text-muted">
                                {report.errors.map((e, i) => <li key={i}>Ligne {e.line} : {e.message}</li>)}
                            </ul>
                        </details>
                    )}
                    {report.skipped.length > 0 && (
                        <details>
                            <summary className="cursor-pointer text-sm font-semibold">Doublons ignorés</summary>
                            <ul className="mt-2 list-disc pl-5 text-sm text-muted">
                                {report.skipped.map((e, i) => <li key={i}>Ligne {e.line} : {e.message}</li>)}
                            </ul>
                        </details>
                    )}

                    {done ? (
                        <>
                            <Alert variant="success">Import terminé : {report.importable} patient(s) ajouté(s).</Alert>
                            <Link href="/patients" className="font-semibold text-brand-600 hover:underline">Voir les patients →</Link>
                        </>
                    ) : report.importable > 0 ? (
                        <div className="flex flex-wrap items-center gap-3">
                            <Button disabled={loading} onClick={() => send(csv, false)}>
                                {loading ? "Import..." : `Importer ${report.importable} patient(s)`}
                            </Button>
                            <span className="text-xs text-muted">{fileName}</span>
                        </div>
                    ) : (
                        <Alert variant="error">Aucune ligne importable dans ce fichier.</Alert>
                    )}
                </div>
            )}
        </div>
    );
}
