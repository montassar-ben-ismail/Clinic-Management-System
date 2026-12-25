"use client";
import { useEffect, useState } from "react";

export type PickedPatient = { id: string; label: string };

type SearchResult = { id: string; firstName: string; lastName: string; birthDate: string | null };

type PatientPickerProps = {
    value: PickedPatient | null;
    onChange: (patient: PickedPatient | null) => void;
};

//recherche de patient pendant la réservation (nom, prénom, email, téléphone)
export default function PatientPicker({ value, onChange }: PatientPickerProps) {
    const [query, setQuery] = useState("");
    const [results, setResults] = useState<SearchResult[]>([]);
    const [searching, setSearching] = useState(false);

    useEffect(() => {
        const term = query.trim();
        if (term.length < 2) return;

        //on attend une courte pause dans la frappe, et on ignore les réponses périmées
        const controller = new AbortController();
        const timer = setTimeout(async () => {
            setSearching(true);
            try {
                const response = await fetch(`/api/patients?q=${encodeURIComponent(term)}`, { signal: controller.signal });
                if (response.ok) {
                    const data = await response.json();
                    setResults((data.patients as SearchResult[]).slice(0, 8));
                }
            } catch {
                //requête annulée ou réseau : on garde les résultats précédents
            } finally {
                setSearching(false);
            }
        }, 250);
        return () => {
            clearTimeout(timer);
            controller.abort();
        };
    }, [query]);

    if (value) {
        return (
            <div className="flex items-center justify-between gap-3 rounded-control border border-border bg-surface-muted px-3.5 py-2.5 text-sm">
                <span className="font-medium">{value.label}</span>
                <button type="button" onClick={() => { onChange(null); setQuery(""); setResults([]); }}
                    className="text-xs font-semibold text-brand-600 hover:underline">
                    Changer
                </button>
            </div>
        );
    }

    const visible = query.trim().length >= 2 ? results : [];
    return (
        <div className="relative">
            <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Rechercher un patient : nom, prénom, téléphone…"
                aria-label="Rechercher un patient"
                autoComplete="off"
                className="w-full rounded-control border border-border bg-surface px-3.5 py-2.5 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-ring/30"
            />
            {query.trim().length >= 2 && (
                <ul className="mt-1 max-h-64 overflow-y-auto rounded-control border border-border bg-surface shadow-card" role="listbox">
                    {searching && visible.length === 0 && <li className="px-3.5 py-2.5 text-sm text-muted">Recherche…</li>}
                    {!searching && visible.length === 0 && <li className="px-3.5 py-2.5 text-sm text-muted">Aucun patient trouvé.</li>}
                    {visible.map((p) => (
                        <li key={p.id}>
                            <button type="button" role="option" aria-selected="false"
                                onClick={() => onChange({ id: p.id, label: `${p.lastName.toUpperCase()} ${p.firstName}` })}
                                className="flex w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left text-sm hover:bg-surface-muted">
                                <span className="font-medium">{p.lastName.toUpperCase()} {p.firstName}</span>
                                <span className="text-xs text-muted">
                                    {p.birthDate ? new Date(p.birthDate).toLocaleDateString("fr-FR", { timeZone: "UTC" }) : ""}
                                </span>
                            </button>
                        </li>
                    ))}
                </ul>
            )}
        </div>
    );
}
