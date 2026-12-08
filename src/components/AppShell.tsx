import Link from "next/link";
import LogoutButton from "@/components/LogoutButton";
import ClinicSwitcher from "@/components/dashboard/ClinicSwitcher";
import { Logo } from "@/components/ui/AuthShell";
import { ROLE_LABELS, can, type RoleName } from "@/lib/permissions";
import type { Membership } from "@/lib/session";

type AppShellProps = {
    user: {
        name: string | null;
        email: string;
        role: RoleName | null;
        clinicId: string | null;
        memberships: Membership[];
    };
    active: "dashboard" | "patients" | "agenda" | "facturation" | "indicateurs";
    children: React.ReactNode;
};

//en-tête commun des pages connectées : logo, navigation, cabinet actif, déconnexion
export default function AppShell({ user, active, children }: AppShellProps) {
    const canSeePatients = user.role ? can(user.role, "patients", "read") : false;
    const canSeeAgenda = user.role ? can(user.role, "appointments", "read") : false;
    const canSeeBilling = user.role ? can(user.role, "billing", "read") : false;
    const canSeeIndicators = canSeeAgenda || canSeeBilling;
    const linkClass = (name: AppShellProps["active"]) =>
        `rounded-control px-3 py-2 text-sm font-medium transition ${
            active === name ? "bg-brand-100 text-brand-800" : "text-muted hover:text-foreground"
        }`;

    return (
        <div className="bg-aurora min-h-screen">
            <header className="border-b border-border bg-surface/80 backdrop-blur">
                <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-6 py-4">
                    <div className="flex items-center gap-6">
                        <Link href="/dashboard" className="flex items-center gap-3">
                            <Logo size={36} />
                            <span className="text-lg font-semibold tracking-tight">
                                Mon<span className="text-brand-600">Cabinet</span>
                            </span>
                        </Link>
                        <nav className="flex items-center gap-1">
                            <Link href="/dashboard" className={linkClass("dashboard")}>Tableau de bord</Link>
                            {canSeePatients && <Link href="/patients" className={linkClass("patients")}>Patients</Link>}
                            {canSeeAgenda && <Link href="/agenda" className={linkClass("agenda")}>Agenda</Link>}
                            {canSeeBilling && <Link href="/facturation" className={linkClass("facturation")}>Facturation</Link>}
                            {canSeeIndicators && <Link href="/indicateurs" className={linkClass("indicateurs")}>Indicateurs</Link>}
                        </nav>
                    </div>
                    <div className="flex flex-wrap items-center gap-3">
                        {user.clinicId && user.memberships.length > 1 && (
                            <ClinicSwitcher activeClinicId={user.clinicId} clinics={user.memberships} />
                        )}
                        <span className="hidden text-sm text-muted sm:inline">
                            {user.name ?? user.email}{user.role ? ` · ${ROLE_LABELS[user.role]}` : ""}
                        </span>
                        <LogoutButton />
                    </div>
                </div>
            </header>
            <main className="mx-auto max-w-5xl px-6 py-10">{children}</main>
        </div>
    );
}
