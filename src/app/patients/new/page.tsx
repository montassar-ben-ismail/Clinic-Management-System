import Link from "next/link";
import { redirect } from "next/navigation";
import AppShell from "@/components/AppShell";
import PatientForm from "@/components/patients/PatientForm";
import { getCurrentUser } from "@/lib/session";
import { can } from "@/lib/permissions";

export const instant=false;

export default async function NewPatientPage(){
    const user=await getCurrentUser();
    if(!user){
        redirect("/login");
    }
    if(!user.role || !user.clinicId || !can(user.role,"patients","write")){
        redirect("/patients");
    }
    return(
        <AppShell user={user} active="patients">
            <Link href="/patients" className="text-sm font-medium text-brand-600 hover:underline">← Patients</Link>
            <h1 className="mt-3 text-3xl font-bold tracking-tight">Nouveau patient</h1>
            <section className="mt-8 rounded-card border border-border bg-surface p-6 shadow-card">
                <PatientForm mode="create" canEdit />
            </section>
        </AppShell>
    );
}
