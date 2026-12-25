"use client";
import { FormEvent, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Button from "@/components/ui/Button";
import Alert from "@/components/ui/Alert";
import { DOCUMENT_CATEGORY_LABELS, type DocumentCategoryName } from "@/lib/documents";

type DocumentItem = {
    id: string;
    category: DocumentCategoryName;
    fileName: string;
    size: number;
    createdAt: string;
};

type DocumentsSectionProps = {
    patientId: string;
    documents: DocumentItem[];
    //catégories dans lesquelles ce rôle peut AJOUTER / SUPPRIMER
    writableCategories: DocumentCategoryName[];
    deletableCategories: DocumentCategoryName[];
};

const formatSize = (bytes: number) =>
    bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} Ko` : `${(bytes / 1024 / 1024).toFixed(1)} Mo`;

export default function DocumentsSection({ patientId, documents, writableCategories, deletableCategories }: DocumentsSectionProps) {
    const router = useRouter();
    const fileInput = useRef<HTMLInputElement>(null);
    const [category, setCategory] = useState<DocumentCategoryName>(writableCategories[0] ?? "ADMINISTRATIVE");
    const [error, setError] = useState("");
    const [message, setMessage] = useState("");
    const [loading, setLoading] = useState(false);

    async function handleUpload(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        const file = fileInput.current?.files?.[0];
        if (!file) {
            setError("Choisissez un fichier");
            return;
        }
        setError("");
        setMessage("");
        setLoading(true);
        try {
            const form = new FormData();
            form.set("file", file);
            form.set("category", category);
            const response = await fetch(`/api/patients/${patientId}/documents`, { method: "POST", body: form });
            const data = await response.json();
            if (!response.ok) {
                setError(data.error ?? "Une erreur est survenue");
                return;
            }
            setMessage("Document ajouté (chiffré)");
            if (fileInput.current) fileInput.current.value = "";
            router.refresh();
        } catch {
            setError("Impossible de contacter le serveur");
        } finally {
            setLoading(false);
        }
    }

    async function handleDelete(doc: DocumentItem) {
        if (!window.confirm(`Supprimer définitivement « ${doc.fileName} » ?`)) return;
        setError("");
        setMessage("");
        const response = await fetch(`/api/patients/${patientId}/documents/${doc.id}`, { method: "DELETE" });
        if (!response.ok) {
            const data = await response.json().catch(() => ({}));
            setError(data.error ?? "Une erreur est survenue");
            return;
        }
        router.refresh();
    }

    return (
        <div className="flex flex-col gap-5">
            {writableCategories.length > 0 && (
                <form onSubmit={handleUpload} className="grid gap-3 sm:grid-cols-[1fr_14rem_auto] sm:items-end">
                    <label className="flex flex-col gap-1.5 text-sm font-medium">
                        Fichier (PDF, PNG ou JPEG, 5 Mo max)
                        <input ref={fileInput} type="file" accept="application/pdf,image/png,image/jpeg"
                            className="text-sm file:mr-3 file:rounded-control file:border-0 file:bg-brand-100 file:px-4 file:py-2 file:font-semibold file:text-brand-800" />
                    </label>
                    <label className="flex flex-col gap-1.5 text-sm font-medium">
                        Catégorie
                        <select value={category} onChange={(e) => setCategory(e.target.value as DocumentCategoryName)}
                            className="rounded-control border border-border bg-surface px-3 py-2 text-sm">
                            {writableCategories.map((c) => <option key={c} value={c}>{DOCUMENT_CATEGORY_LABELS[c]}</option>)}
                        </select>
                    </label>
                    <Button type="submit" disabled={loading}>{loading ? "Envoi..." : "Ajouter"}</Button>
                </form>
            )}
            {error && <Alert variant="error">{error}</Alert>}
            {message && <Alert variant="success">{message}</Alert>}

            {documents.length === 0 ? (
                <p className="text-sm text-muted">Aucun document.</p>
            ) : (
                <ul className="divide-y divide-border rounded-control border border-border">
                    {documents.map((doc) => (
                        <li key={doc.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                            <div className="min-w-0">
                                <p className="truncate text-sm font-medium">{doc.fileName}</p>
                                <p className="text-xs text-muted">
                                    {DOCUMENT_CATEGORY_LABELS[doc.category]} · {formatSize(doc.size)} · {new Date(doc.createdAt).toLocaleDateString("fr-FR")}
                                </p>
                            </div>
                            <div className="flex items-center gap-2">
                                {/* téléchargement via la route protégée : vérifie les droits et journalise */}
                                <a href={`/api/patients/${patientId}/documents/${doc.id}`}
                                    className="rounded-control border border-border bg-surface px-4 py-2 text-sm font-semibold hover:bg-surface-muted">
                                    Télécharger
                                </a>
                                {deletableCategories.includes(doc.category) && (
                                    <Button variant="danger" onClick={() => handleDelete(doc)}>Supprimer</Button>
                                )}
                            </div>
                        </li>
                    ))}
                </ul>
            )}
        </div>
    );
}
