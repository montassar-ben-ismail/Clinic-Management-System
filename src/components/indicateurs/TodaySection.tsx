import Link from "next/link";
import { getToday, TODAY_APPOINTMENTS_LIMIT } from "@/lib/today";
import { STATUS_LABELS } from "@/lib/scheduling-core";
import { can, type RoleName } from "@/lib/permissions";

//rendez-vous du jour et tâches en attente (composant serveur : tout est calculé en base)
export default async function TodaySection({ clinicId, timezone, today, user }: {
    clinicId: string; timezone: string; today: string; user: { id: string; role: RoleName };
}) {
    const data = await getToday({ clinicId, timezone, today, actor: { id: user.id, role: user.role } });
    const canAgenda = can(user.role, "appointments", "read");
    if (!canAgenda && data.tasks.length === 0) return null;

    return (
        <div className="grid gap-6 md:grid-cols-2">
            {canAgenda && (
                <section className="rounded-card border border-border bg-surface p-6 shadow-card" aria-labelledby="today-appts">
                    <h2 id="today-appts" className="text-lg font-semibold">Rendez-vous du jour</h2>
                    <p className="mt-1 text-sm text-muted">
                        {user.role === "PRACTITIONER" ? "Vos rendez-vous" : "Tout le cabinet"} · {data.totalToday} aujourd&apos;hui (hors annulés)
                    </p>
                    {data.appointments.length === 0 ? (
                        <p className="mt-4 text-sm text-muted">Aucun rendez-vous aujourd&apos;hui.</p>
                    ) : (
                        <ul className="mt-4 divide-y divide-border">
                            {data.appointments.map((a) => (
                                <li key={a.id}>
                                    <Link href={`/agenda/${a.id}`} className="flex items-baseline gap-3 py-2 text-sm hover:bg-surface-muted">
                                        <span className="w-12 shrink-0 font-semibold tabular-nums">{a.time}</span>
                                        <span className="min-w-0 flex-1">
                                            <span className="block truncate font-medium">{a.patientName}</span>
                                            <span className="block truncate text-muted">{a.typeName}{user.role !== "PRACTITIONER" ? ` · ${a.practitionerName}` : ""}</span>
                                        </span>
                                        <span className="shrink-0 text-muted">{STATUS_LABELS[a.status]}</span>
                                    </Link>
                                </li>
                            ))}
                        </ul>
                    )}
                    {data.totalToday > TODAY_APPOINTMENTS_LIMIT && (
                        <p className="mt-3 text-sm text-muted">
                            Les {TODAY_APPOINTMENTS_LIMIT} premiers sont affichés. <Link href="/agenda" className="font-semibold text-brand-600 hover:underline">Voir tout l&apos;agenda →</Link>
                        </p>
                    )}
                </section>
            )}

            <section className="rounded-card border border-border bg-surface p-6 shadow-card" aria-labelledby="today-tasks">
                <h2 id="today-tasks" className="text-lg font-semibold">Tâches en attente</h2>
                {data.tasks.length === 0 ? (
                    <p className="mt-4 text-sm text-muted">Rien en attente. Tout est à jour.</p>
                ) : (
                    <ul className="mt-4 divide-y divide-border">
                        {data.tasks.map((t) => (
                            <li key={t.key}>
                                <Link href={t.href} className="flex items-center justify-between gap-3 py-2 text-sm hover:bg-surface-muted">
                                    <span>{t.label}</span>
                                    <span className="rounded-full bg-brand-100 px-2.5 py-0.5 font-semibold tabular-nums text-brand-800">{t.count}</span>
                                </Link>
                            </li>
                        ))}
                    </ul>
                )}
            </section>
        </div>
    );
}
