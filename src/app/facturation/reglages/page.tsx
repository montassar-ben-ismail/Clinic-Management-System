import Link from "next/link";
import { redirect } from "next/navigation";
import AppShell from "@/components/AppShell";
import BillingSettingsForm from "@/components/billing/BillingSettingsForm";
import { getCurrentUser } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { can } from "@/lib/permissions";

export const instant=false;

export default async function BillingSettingsPage(){
    const user=await getCurrentUser();
    if(!user){
        redirect("/login");
    }
    //administrateur seulement
    if(!user.role || !user.clinicId || !can(user.role,"clinic","write")){
        redirect("/facturation");
    }
    const clinic=await prisma.clinic.findUnique({
        where:{id:user.clinicId},
        select:{taxId:true,invoiceFooter:true,enabledPaymentMethods:true},
    });
    return(
        <AppShell user={user} active="facturation">
            <Link href="/facturation" className="text-sm font-medium text-brand-600 hover:underline">← Facturation</Link>
            <h1 className="mt-3 text-3xl font-bold tracking-tight">Réglages de facturation</h1>
            <section className="mt-8 rounded-card border border-border bg-surface p-6 shadow-card">
                <BillingSettingsForm initial={{
                    taxId:clinic?.taxId ?? "",
                    invoiceFooter:clinic?.invoiceFooter ?? "",
                    enabledPaymentMethods:clinic?.enabledPaymentMethods ?? ["CASH"],
                }} />
            </section>
        </AppShell>
    );
}
