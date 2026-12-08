import Link from "next/link";
import { redirect } from "next/navigation";
import AppShell from "@/components/AppShell";
import LogoutAllButton from "@/components/LogoutAllButton";
import ClinicForm from "@/components/dashboard/ClinicForm";
import TeamSection from "@/components/dashboard/TeamSection";
import PermissionsMatrix from "@/components/dashboard/PermissionsMatrix";
import { getCurrentUser } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { can } from "@/lib/permissions";
import { todayIn } from "@/lib/tz";
import TodaySection from "@/components/indicateurs/TodaySection";

export const instant=false;

function Card({title,subtitle,children}:{title:string;subtitle?:string;children:React.ReactNode}){
    return(
        <section className="rounded-card border border-border bg-surface p-6 shadow-card">
            <h2 className="text-lg font-semibold">{title}</h2>
            {subtitle && <p className="mt-1 text-sm text-muted">{subtitle}</p>}
            <div className="mt-5">{children}</div>
        </section>
    );
}

export default async function DashboardPage(){
    const user=await getCurrentUser();

    if(!user){
        redirect("/login");
    }

    //rôle du cabinet ACTIF (null si le compte n'a encore aucun cabinet)
    const role=user.role;
    const canEditClinic=role ? can(role,"clinic","write") : false;
    const canManageTeam=role ? can(role,"team","write") : false;
    const canReadAudit=role ? can(role,"audit","read") : false;
    //créer un cabinet : premier cabinet, ou ajout d'un site par un admin
    const canCreateClinic=user.memberships.length===0 || user.memberships.some((m)=>m.role==="ADMIN");

    const clinic=user.clinicId
        ? await prisma.clinic.findUnique({where:{id:user.clinicId}})
        : null;

    const [memberships,invitations]=clinic
        ? await Promise.all([
            prisma.membership.findMany({
                where:{clinicId:clinic.id},
                select:{role:true,user:{select:{id:true,name:true,email:true}}},
                orderBy:{createdAt:"asc"},
            }),
            prisma.invitation.findMany({
                where:{clinicId:clinic.id,acceptedAt:null,expiresAt:{gt:new Date()}},
                select:{id:true,email:true,role:true,expiresAt:true},
                orderBy:{createdAt:"desc"},
            }),
        ])
        : [[],[]];
    const members=memberships.map((m)=>({...m.user,role:m.role}));

    return(
        <AppShell user={user} active="dashboard">
            <div className="flex flex-col gap-6">
                <div>
                    <h1 className="text-3xl font-bold tracking-tight">Tableau de bord</h1>
                    <p className="mt-1.5 text-muted">Bienvenue{user.name ? `, ${user.name}` : ""}.</p>
                </div>

                {clinic && role && (can(role,"appointments","read") || can(role,"billing","read")) && (
                    <TodaySection clinicId={clinic.id} timezone={clinic.timezone} today={todayIn(clinic.timezone)} user={{id:user.id,role}} />
                )}

                {!clinic ? (
                    canCreateClinic ? (
                        <Card title="Créez votre cabinet" subtitle="Renseignez le profil de votre cabinet pour commencer à inviter votre équipe.">
                            <ClinicForm mode="create" canEdit />
                        </Card>
                    ) : (
                        <Card title="Aucun cabinet">
                            <p className="text-sm text-muted">Votre compte n&apos;est rattaché à aucun cabinet. Contactez un administrateur.</p>
                        </Card>
                    )
                ) : (
                    <>
                        <Card title="Profil du cabinet">
                            <ClinicForm
                                key={clinic.id}
                                mode="edit"
                                canEdit={canEditClinic}
                                initial={{name:clinic.name,address:clinic.address,phone:clinic.phone,specialty:clinic.specialty,timezone:clinic.timezone}}
                            />
                        </Card>
                        <Card title="Équipe" subtitle="Membres du cabinet, rôles et invitations.">
                            <TeamSection
                                key={clinic.id}
                                currentUserId={user.id}
                                canManage={canManageTeam}
                                members={members}
                                invitations={invitations.map((i)=>({...i,expiresAt:i.expiresAt.toISOString()}))}
                            />
                        </Card>
                        {canCreateClinic && (
                            <Card title="Cabinets et sites" subtitle="Gérez plusieurs cabinets ou sites avec le même compte.">
                                <details className="group">
                                    <summary className="cursor-pointer text-sm font-semibold text-brand-600 hover:underline">
                                        + Ajouter un cabinet / un site
                                    </summary>
                                    <div className="mt-4">
                                        <ClinicForm mode="create" canEdit />
                                    </div>
                                </details>
                            </Card>
                        )}
                    </>
                )}

                {clinic && role && can(role,"patients","read") && (
                    <Card title="Patients" subtitle="Dossiers administratifs, recherche et import.">
                        <Link href="/patients" className="text-sm font-semibold text-brand-600 hover:underline">
                            Ouvrir la liste des patients →
                        </Link>
                    </Card>
                )}

                {clinic && role && can(role,"appointments","read") && (
                    <Card title="Agenda" subtitle="Rendez-vous par jour, semaine et praticien ; horaires, congés et types de consultation.">
                        <Link href="/agenda" className="text-sm font-semibold text-brand-600 hover:underline">
                            Ouvrir l&apos;agenda →
                        </Link>
                    </Card>
                )}

                {clinic && role && (can(role,"appointments","read") || can(role,"billing","read")) && (
                    <Card title="Indicateurs" subtitle="Rendez-vous, absences, annulations, facturé, encaissé et reste à encaisser, par période et par praticien.">
                        <Link href="/indicateurs" className="text-sm font-semibold text-brand-600 hover:underline">
                            Ouvrir les indicateurs →
                        </Link>
                    </Card>
                )}

                <Card title="Catégorie de poids" subtitle="Estimation indicative d'une catégorie de poids à partir des habitudes de vie (modèle de prédiction).">
                    <Link href="/obesity-prediction" className="text-sm font-semibold text-brand-600 hover:underline">
                        Ouvrir la prédiction →
                    </Link>
                </Card>

                {role && can(role,"billing","read") && (
                    <Card title="Facturation" subtitle="Proformas, factures, paiements et reçus en TND.">
                        <Link href="/facturation" className="text-sm font-semibold text-brand-600 hover:underline">
                            Ouvrir la facturation →
                        </Link>
                    </Card>
                )}

                {role && can(role,"consultations","write") && (
                    <Card title="Modèles de consultation" subtitle="Trames de compte rendu par spécialité, à appliquer à vos brouillons.">
                        <Link href="/consultations/modeles" className="text-sm font-semibold text-brand-600 hover:underline">
                            Gérer les modèles →
                        </Link>
                    </Card>
                )}

                {canReadAudit && (
                    <Card title="Journal d'audit" subtitle="Historique des actions sensibles de ce cabinet.">
                        <Link href="/dashboard/audit" className="text-sm font-semibold text-brand-600 hover:underline">
                            Consulter le journal →
                        </Link>
                    </Card>
                )}

                <Card title="Permissions par module" subtitle="Ce que chaque rôle peut faire dans l'application.">
                    <PermissionsMatrix />
                </Card>

                <Card title="Sécurité de la session" subtitle="Si vous avez perdu un appareil ou suspectez un accès non autorisé.">
                    <LogoutAllButton />
                </Card>
            </div>
        </AppShell>
    );
}
