"use client";

import { useState } from "react";
import { PERIOD_KEYS, PERIOD_LABELS, type PeriodKey } from "@/lib/periods";

//Filtres en une ligne au-dessus des chiffres. Formulaire GET : l'URL est partageable et le
//serveur revalide chaque paramètre (une valeur inconnue retombe sur le mois en cours).
export default function IndicatorFilters({ period, from, to, practitionerId, practitioners }: {
    period: PeriodKey; from: string; to: string; practitionerId: string; practitioners: { id: string; name: string }[];
}) {
    const [key, setKey] = useState<PeriodKey>(period);
    const field = "rounded-control border border-border bg-surface px-3 py-2 text-sm";
    return (
        <form method="get" className="flex flex-wrap items-end gap-3 rounded-card border border-border bg-surface p-4 shadow-card">
            <label className="flex flex-col gap-1 text-sm font-medium">
                Période
                <select name="periode" value={key} onChange={(e) => setKey(e.target.value as PeriodKey)} className={field}>
                    {PERIOD_KEYS.map((k) => <option key={k} value={k}>{PERIOD_LABELS[k]}</option>)}
                </select>
            </label>
            {key === "custom" && (
                <>
                    <label className="flex flex-col gap-1 text-sm font-medium">Du
                        <input type="date" name="du" defaultValue={from} required className={field} />
                    </label>
                    <label className="flex flex-col gap-1 text-sm font-medium">Au
                        <input type="date" name="au" defaultValue={to} required className={field} />
                    </label>
                </>
            )}
            <label className="flex flex-col gap-1 text-sm font-medium">
                Praticien
                <select name="praticien" defaultValue={practitionerId} className={field}>
                    <option value="">Tous les praticiens</option>
                    {practitioners.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
            </label>
            <button type="submit" className="rounded-control bg-brand-gradient px-4 py-2 text-sm font-semibold text-white shadow-sm">Appliquer</button>
        </form>
    );
}
