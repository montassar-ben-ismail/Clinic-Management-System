import Link from "next/link";
import type { AgendaColumn } from "@/lib/agenda-view";
import { STATUS_LABELS, type StatusName } from "@/lib/scheduling-core";
import { formatTime } from "@/lib/tz";

const PX_PER_MIN = 0.9;

//couleurs explicites (texte foncé sur fond clair) : lisibles en mode clair comme sombre
const STATUS_STYLE: Record<StatusName, string> = {
    REQUESTED: "border-amber-400 bg-amber-100 text-amber-950",
    CONFIRMED: "border-brand-500 bg-brand-100 text-brand-900",
    COMPLETED: "border-slate-400 bg-slate-200 text-slate-800",
    CANCELLED: "border-slate-300 bg-slate-100 text-slate-500",
    NO_SHOW: "border-slate-300 bg-slate-100 text-slate-500",
};

type AgendaGridProps = {
    columns: AgendaColumn[];
    gridStart: number;
    gridEnd: number;
    //en vue semaine, l'en-tête d'une colonne mène à la vue jour de cette date
    headerHref?: (column: AgendaColumn) => string;
    headerLabel: (column: AgendaColumn) => string;
};

export default function AgendaGrid({ columns, gridStart, gridEnd, headerHref, headerLabel }: AgendaGridProps) {
    const height = (gridEnd - gridStart) * PX_PER_MIN;
    const top = (min: number) => (min - gridStart) * PX_PER_MIN;
    const hours: number[] = [];
    for (let m = gridStart; m <= gridEnd; m += 60) hours.push(m);

    return (
        <div className="overflow-x-auto rounded-card border border-border bg-surface shadow-card">
            <div className="flex min-w-[40rem]">
                {/* axe des heures */}
                <div className="w-14 shrink-0 border-r border-border">
                    <div className="h-12 border-b border-border" />
                    <div className="relative" style={{ height }}>
                        {hours.map((m) => (
                            <span key={m} className="absolute right-2 -translate-y-1/2 text-xs text-muted" style={{ top: top(m) }}>
                                {formatTime(m)}
                            </span>
                        ))}
                    </div>
                </div>

                {columns.map((column) => (
                    <div key={column.key} className="min-w-[9rem] flex-1 border-r border-border last:border-r-0">
                        <div className="flex h-12 flex-col items-center justify-center border-b border-border px-2 text-center">
                            {headerHref ? (
                                <Link href={headerHref(column)} className="text-sm font-semibold text-brand-700 hover:underline dark:text-brand-300">
                                    {headerLabel(column)}
                                </Link>
                            ) : (
                                <span className="truncate text-sm font-semibold">{headerLabel(column)}</span>
                            )}
                        </div>

                        {/* fond grisé = hors horaires ; zones blanches = plages de travail */}
                        <div className="relative bg-surface-muted" style={{ height }}>
                            {column.working.map((r, i) => (
                                <div key={i} className="absolute inset-x-0 bg-surface"
                                    style={{ top: top(Math.max(r.startMin, gridStart)), height: (Math.min(r.endMin, gridEnd) - Math.max(r.startMin, gridStart)) * PX_PER_MIN }} />
                            ))}
                            {hours.map((m) => (
                                <div key={m} className="absolute inset-x-0 border-t border-border/70" style={{ top: top(m) }} />
                            ))}

                            {/* congés / fermetures : hachuré */}
                            {column.timeOff.map((t, i) => (
                                <div key={i} className="absolute inset-x-0 z-10 flex items-start justify-center overflow-hidden border-y border-dashed border-border pt-1 text-xs font-medium text-muted"
                                    style={{
                                        top: top(Math.max(t.startMin, gridStart)),
                                        height: (Math.min(t.endMin, gridEnd) - Math.max(t.startMin, gridStart)) * PX_PER_MIN,
                                        backgroundImage: "repeating-linear-gradient(135deg, transparent 0 8px, rgb(128 128 128 / 0.18) 8px 9px)",
                                    }}>
                                    {t.label}
                                </div>
                            ))}

                            {column.appointments.map((a) => {
                                const blockHeight = Math.max((a.endMin - a.startMin) * PX_PER_MIN, 20);
                                return (
                                    <Link key={a.id} href={`/agenda/${a.id}`}
                                        title={`${formatTime(a.startMin)} – ${formatTime(a.endMin)} · ${a.patientName} · ${a.typeName} (${STATUS_LABELS[a.status]})`}
                                        className={`absolute inset-x-1 z-20 overflow-hidden rounded-md border-l-4 px-2 py-0.5 text-xs leading-tight shadow-sm hover:brightness-95 ${STATUS_STYLE[a.status]}`}
                                        style={{ top: top(a.startMin), height: blockHeight }}>
                                        <span className="font-semibold">{formatTime(a.startMin)}</span>{" "}
                                        <span className="font-medium">{a.patientName}</span>
                                        {blockHeight >= 40 && <div className="truncate opacity-80">{a.typeName}</div>}
                                    </Link>
                                );
                            })}
                        </div>
                    </div>
                ))}
            </div>
        </div>
    );
}
