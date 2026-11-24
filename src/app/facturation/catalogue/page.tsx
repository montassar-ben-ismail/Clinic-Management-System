import Link from "next/link";
import { redirect } from "next/navigation";
import AppShell from "@/components/AppShell";
import CatalogueManager from "@/components/billing/CatalogueManager";
import { getCurrentUser } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { can } from "@/lib/permissions";

export const instant=false;

export default async function CataloguePage(){
    const user=await getCurrentUser();
    if(!user){
        redirect("/login");
    }
    if(!user.role || !user.clinicId || !can(user.role,"billing","read")){
        redirect("/dashboard");
    }
    const services=await prisma.service.findMany({
        where:{clinicId:user.clinicId},
        orderBy:[{active:"desc"},{name:"asc"}],
        select:{id:true,name:true,code:true,priceMinor:true,taxRateBp:true,active:true},
    });
    return(
        <AppShell user={user} active="facturation">
            <Link href="/facturation" className="text-sm font-medium text-brand-600 hover:underline">← Facturation</Link>
            <h1 className="mt-3 text-3xl font-bold tracking-tight">Catalogue de prestations</h1>
            <p className="mt-1.5 text-muted">Actes, produits et tarifs en dinars tunisiens (TND). Les tarifs sont fixés par un administrateur.</p>
            <section className="mt-8 rounded-card border border-border bg-surface p-6 shadow-card">
                <CatalogueManager services={services} canEdit={can(user.role,"clinic","write")} />
            </section>
        </AppShell>
    );
}
