import Link from "next/link";
import { redirect } from "next/navigation";
import AppShell from "@/components/AppShell";
import TemplatesManager from "@/components/consultations/TemplatesManager";
import { getCurrentUser } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { can } from "@/lib/permissions";

export const instant=false;

export default async function TemplatesPage(){
    const user=await getCurrentUser();
    if(!user){
        redirect("/login");
    }
    //praticiens et administrateurs seulement (les secrétaires n'ont pas accès au dossier médical)
    if(!user.role || !user.clinicId || !can(user.role,"consultations","write")){
        redirect("/dashboard");
    }
    const templates=await prisma.consultationTemplate.findMany({
        where:{clinicId:user.clinicId},
        orderBy:[{active:"desc"},{name:"asc"}],
        select:{id:true,name:true,specialty:true,observations:true,followUp:true,services:true,customFields:true,active:true},
    });
    return(
        <AppShell user={user} active="patients">
            <Link href="/dashboard" className="text-sm font-medium text-brand-600 hover:underline">← Tableau de bord</Link>
            <h1 className="mt-3 text-3xl font-bold tracking-tight">Modèles de consultation</h1>
            <p className="mt-1.5 text-muted">
                Gagnez du temps : appliquez un modèle à un brouillon de compte rendu. Il ne remplace jamais ce que vous avez déjà écrit.
            </p>
            <section className="mt-8 rounded-card border border-border bg-surface p-6 shadow-card">
                <TemplatesManager templates={templates} />
            </section>
        </AppShell>
    );
}
