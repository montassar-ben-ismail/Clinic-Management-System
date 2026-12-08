import Link from "next/link";
import { redirect } from "next/navigation";
import { Logo } from "@/components/ui/AuthShell";
import { getCurrentUser } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { can } from "@/lib/permissions";
import { AUDIT_LABELS } from "@/lib/audit";

export const instant=false;

const PAGE_SIZE=100;

//affiche les détails (metadata) sous forme "clé : valeur" ; React échappe le texte
function formatMetadata(metadata:unknown){
    if(!metadata || typeof metadata!=="object") return "";
    return Object.entries(metadata as Record<string,unknown>)
        .map(([key,value])=>`${key} : ${String(value)}`)
        .join(" · ");
}

export default async function AuditPage(){
    const user=await getCurrentUser();
    if(!user){
        redirect("/login");
    }
    //lecture réservée aux rôles ayant la permission audit:read (admin)
    if(!user.role || !can(user.role,"audit","read") || !user.clinicId){
        redirect("/dashboard");
    }

    //on ne montre que les événements du cabinet ACTIF
    const logs=await prisma.auditLog.findMany({
        where:{clinicId:user.clinicId},
        orderBy:{createdAt:"desc"},
        take:PAGE_SIZE,
    });

    return(
        <div className="bg-aurora min-h-screen">
            <header className="border-b border-border bg-surface/80 backdrop-blur">
                <div className="mx-auto flex max-w-5xl items-center justify-between px-6 py-4">
                    <div className="flex items-center gap-3">
                        <Logo size={36} />
                        <span className="text-lg font-semibold tracking-tight">
                            Mon<span className="text-brand-600">Cabinet</span>
                        </span>
                    </div>
                    <Link href="/dashboard" className="text-sm font-medium text-brand-600 hover:underline">
                        ← Tableau de bord
                    </Link>
                </div>
            </header>

            <main className="mx-auto max-w-5xl px-6 py-10">
                <h1 className="text-3xl font-bold tracking-tight">Journal d&apos;audit</h1>
                <p className="mt-1.5 text-muted">
                    Les {PAGE_SIZE} dernières actions sensibles de ce cabinet. Le journal est en lecture seule.
                </p>

                <section className="mt-8 overflow-x-auto rounded-card border border-border bg-surface shadow-card">
                    <table className="w-full min-w-[40rem] text-left text-sm">
                        <thead>
                            <tr className="border-b border-border text-muted">
                                <th className="px-5 py-3 font-medium">Date</th>
                                <th className="px-3 py-3 font-medium">Action</th>
                                <th className="px-3 py-3 font-medium">Auteur</th>
                                <th className="px-3 py-3 font-medium">Détails</th>
                            </tr>
                        </thead>
                        <tbody>
                            {logs.length===0 && (
                                <tr><td colSpan={4} className="px-5 py-6 text-center text-muted">Aucune entrée pour le moment.</td></tr>
                            )}
                            {logs.map((log)=>(
                                <tr key={log.id} className="border-b border-border last:border-0">
                                    <td className="whitespace-nowrap px-5 py-3 text-xs text-muted">
                                        {log.createdAt.toLocaleString("fr-FR")}
                                    </td>
                                    <td className="px-3 py-3 font-medium">{AUDIT_LABELS[log.action] ?? log.action}</td>
                                    <td className="px-3 py-3">{log.actorEmail ?? "—"}</td>
                                    <td className="px-3 py-3 text-xs text-muted">{formatMetadata(log.metadata)}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </section>
            </main>
        </div>
    );
}
