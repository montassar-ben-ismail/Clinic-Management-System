import Link from "next/link";
import type { HistoryEntry } from "@/lib/consultations";

//historique des consultations d'un patient (rendu côté serveur, réservé aux rôles autorisés)
export default function ConsultationHistory({ entries, unreadable }: { entries: HistoryEntry[]; unreadable: number }) {
    if (entries.length === 0) {
        return <p className="text-sm text-muted">Aucune consultation enregistrée.</p>;
    }
    return (
        <div className="flex flex-col gap-3">
            {unreadable > 0 && (
                <p role="alert" className="rounded-control border border-danger-border bg-danger-bg px-3.5 py-2.5 text-sm text-danger">
                    {unreadable} consultation(s) illisible(s) : clé de chiffrement absente ou données altérées. Contactez l&apos;administrateur système.
                </p>
            )}
            <ul className="divide-y divide-border rounded-control border border-border">
                {entries.map((entry) => (
                    <li key={entry.id}>
                        <Link href={`/consultations/${entry.id}`} className="flex flex-wrap items-start justify-between gap-3 px-4 py-3 hover:bg-surface-muted">
                            <div className="min-w-0">
                                <p className="text-sm font-medium">
                                    {entry.date.toLocaleDateString("fr-FR")}
                                    {entry.typeName ? ` · ${entry.typeName}` : ""}
                                </p>
                                <p className="truncate text-xs text-muted">
                                    {entry.authorName}{entry.reason ? ` — ${entry.reason.slice(0, 120)}` : entry.reason === null ? " — contenu illisible" : ""}
                                </p>
                            </div>
                            <span className={`rounded-full px-3 py-1 text-xs font-semibold ${entry.status === "SIGNED" ? "bg-slate-200 text-slate-800" : "bg-amber-100 text-amber-900"}`}>
                                {entry.status === "SIGNED" ? "Signée" : "Brouillon"}
                            </span>
                        </Link>
                    </li>
                ))}
            </ul>
        </div>
    );
}
