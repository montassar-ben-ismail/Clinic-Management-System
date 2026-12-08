"use client";

import { useId, useState } from "react";
import { bucketLabel, bucketLongLabel, type Granularity } from "@/lib/periods";
import { formatMoney } from "@/lib/money";

type Point = { key: string; invoicedMinor: number; collectedMinor: number };

const W = 720, H = 260, PAD = { top: 16, right: 16, bottom: 28, left: 64 };
const PLOT_W = W - PAD.left - PAD.right, PLOT_H = H - PAD.top - PAD.bottom;

//échelle « jolie » : un maximum rond et 4 graduations
function niceScale(min: number, max: number) {
    const span = Math.max(max - Math.min(min, 0), 1000);
    const rough = span / 4;
    const mag = Math.pow(10, Math.floor(Math.log10(rough)));
    const step = ([1, 2, 2.5, 5, 10].find((m) => m * mag >= rough) ?? 10) * mag;
    const lo = Math.min(0, Math.floor(min / step) * step);
    const hi = Math.max(step * 4 + lo, Math.ceil(max / step) * step);
    const ticks: number[] = [];
    for (let v = lo; v <= hi + 1e-6; v += step) ticks.push(v);
    return { lo, hi, ticks };
}

const compact = (minor: number) => {
    const v = minor / 1000;
    return Math.abs(v) >= 1000 ? `${(v / 1000).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} k` : v.toLocaleString("fr-FR", { maximumFractionDigits: 0 });
};

export default function RevenueChart({ series, granularity }: { series: Point[]; granularity: Granularity }) {
    const [active, setActive] = useState<number | null>(null);
    const id = useId();
    const empty = series.every((p) => p.invoicedMinor === 0 && p.collectedMinor === 0);

    const values = series.flatMap((p) => [p.invoicedMinor, p.collectedMinor]);
    const { lo, hi, ticks } = niceScale(Math.min(0, ...values), Math.max(0, ...values));
    const x = (i: number) => PAD.left + (series.length === 1 ? PLOT_W / 2 : (i / (series.length - 1)) * PLOT_W);
    const y = (v: number) => PAD.top + PLOT_H - ((v - lo) / (hi - lo)) * PLOT_H;
    const line = (pick: (p: Point) => number) => series.map((p, i) => `${i === 0 ? "M" : "L"}${x(i).toFixed(1)},${y(pick(p)).toFixed(1)}`).join(" ");

    const labelEvery = Math.max(1, Math.ceil(series.length / 8));
    const last = series.length - 1;
    const point = (clientX: number, rect: DOMRect) => {
        const px = ((clientX - rect.left) / rect.width) * W;
        const i = Math.round(((px - PAD.left) / PLOT_W) * last);
        return Math.min(last, Math.max(0, i));
    };
    const onKey = (e: React.KeyboardEvent) => {
        if (e.key === "ArrowRight") { e.preventDefault(); setActive((a) => Math.min(last, (a ?? -1) + 1)); }
        else if (e.key === "ArrowLeft") { e.preventDefault(); setActive((a) => Math.max(0, (a ?? 1) - 1)); }
        else if (e.key === "Escape") setActive(null);
    };
    const current = active !== null ? series[active] : null;
    const tipLeft = active !== null ? (x(active) / W) * 100 : 0;

    return (
        <div className="viz-root">
            <div className="mb-3 flex flex-wrap items-center gap-x-5 gap-y-1 text-sm text-muted" aria-hidden="true">
                <span className="inline-flex items-center gap-2"><span className="inline-block h-0.5 w-5 rounded" style={{ background: "var(--viz-invoiced)" }} />Facturé</span>
                <span className="inline-flex items-center gap-2"><span className="inline-block h-0.5 w-5 rounded" style={{ background: "var(--viz-collected)" }} />Encaissé (net des remboursements)</span>
            </div>

            {empty ? (
                <p className="rounded-control border border-dashed border-border p-6 text-center text-sm text-muted">Aucune facture ni aucun paiement sur cette période.</p>
            ) : (
                <div className="relative">
                    <svg
                        viewBox={`0 0 ${W} ${H}`} className="w-full touch-pan-y" role="img" tabIndex={0}
                        aria-labelledby={`${id}-t`} aria-describedby={`${id}-d`}
                        onKeyDown={onKey} onBlur={() => setActive(null)}
                        onMouseMove={(e) => setActive(point(e.clientX, e.currentTarget.getBoundingClientRect()))}
                        onMouseLeave={() => setActive(null)}
                        onTouchStart={(e) => setActive(point(e.touches[0].clientX, e.currentTarget.getBoundingClientRect()))}
                        onTouchMove={(e) => setActive(point(e.touches[0].clientX, e.currentTarget.getBoundingClientRect()))}
                    >
                        <title id={`${id}-t`}>Facturé et encaissé par {granularity === "day" ? "jour" : "mois"}</title>
                        <desc id={`${id}-d`}>Courbes du facturé et de l&apos;encaissé. Flèches gauche et droite pour parcourir ; le tableau ci-dessous donne toutes les valeurs.</desc>
                        {ticks.map((t) => (
                            <g key={t}>
                                <line x1={PAD.left} x2={W - PAD.right} y1={y(t)} y2={y(t)} stroke={t === 0 ? "var(--viz-axis)" : "var(--viz-grid)"} strokeWidth={1} />
                                <text x={PAD.left - 8} y={y(t) + 4} textAnchor="end" fontSize={11} fill="var(--muted)">{compact(t)}</text>
                            </g>
                        ))}
                        {series.map((p, i) => i % labelEvery === 0 ? (
                            <text key={p.key} x={x(i)} y={H - 8} textAnchor="middle" fontSize={11} fill="var(--muted)">{bucketLabel(p.key, granularity)}</text>
                        ) : null)}
                        {active !== null && <line x1={x(active)} x2={x(active)} y1={PAD.top} y2={PAD.top + PLOT_H} stroke="var(--viz-axis)" strokeWidth={1} />}
                        <path d={line((p) => p.invoicedMinor)} fill="none" stroke="var(--viz-invoiced)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
                        <path d={line((p) => p.collectedMinor)} fill="none" stroke="var(--viz-collected)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
                        {(active !== null ? [active] : [last]).map((i) => (
                            <g key={i}>
                                <circle cx={x(i)} cy={y(series[i].invoicedMinor)} r={4} fill="var(--viz-invoiced)" stroke="var(--surface)" strokeWidth={2} />
                                <circle cx={x(i)} cy={y(series[i].collectedMinor)} r={4} fill="var(--viz-collected)" stroke="var(--surface)" strokeWidth={2} />
                            </g>
                        ))}
                    </svg>
                    {current && (
                        <div
                            className="pointer-events-none absolute top-2 z-10 min-w-48 rounded-control border border-border bg-surface px-3 py-2 text-sm shadow-card"
                            style={{ left: `${tipLeft}%`, transform: `translateX(${tipLeft > 60 ? "calc(-100% - 12px)" : "12px"})` }}
                            role="status"
                        >
                            <p className="font-semibold">{bucketLongLabel(current.key, granularity)}</p>
                            <p className="mt-1 flex items-center justify-between gap-4 text-muted">
                                <span className="inline-flex items-center gap-2"><span className="inline-block h-0.5 w-3 rounded" style={{ background: "var(--viz-invoiced)" }} />Facturé</span>
                                <strong className="font-semibold text-foreground">{formatMoney(current.invoicedMinor)}</strong>
                            </p>
                            <p className="flex items-center justify-between gap-4 text-muted">
                                <span className="inline-flex items-center gap-2"><span className="inline-block h-0.5 w-3 rounded" style={{ background: "var(--viz-collected)" }} />Encaissé</span>
                                <strong className="font-semibold text-foreground">{formatMoney(current.collectedMinor)}</strong>
                            </p>
                        </div>
                    )}
                </div>
            )}

            <details className="mt-3">
                <summary className="cursor-pointer text-sm font-semibold text-brand-600 hover:underline">Afficher les valeurs en tableau</summary>
                <div className="mt-2 max-h-72 overflow-auto rounded-control border border-border">
                    <table className="w-full text-sm">
                        <thead className="sticky top-0 bg-surface-muted text-left text-muted">
                            <tr><th className="px-3 py-2 font-medium">{granularity === "day" ? "Jour" : "Mois"}</th><th className="px-3 py-2 text-right font-medium">Facturé</th><th className="px-3 py-2 text-right font-medium">Encaissé net</th></tr>
                        </thead>
                        <tbody>
                            {series.map((p) => (
                                <tr key={p.key} className="border-t border-border">
                                    <td className="px-3 py-1.5">{bucketLongLabel(p.key, granularity)}</td>
                                    <td className="px-3 py-1.5 text-right tabular-nums">{formatMoney(p.invoicedMinor)}</td>
                                    <td className="px-3 py-1.5 text-right tabular-nums">{formatMoney(p.collectedMinor)}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            </details>
        </div>
    );
}
