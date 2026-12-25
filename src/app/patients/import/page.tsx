import Link from "next/link";
import { redirect } from "next/navigation";
import AppShell from "@/components/AppShell";
import PatientImport from "@/components/patients/PatientImport";
import { getCurrentUser } from "@/lib/session";
import { can } from "@/lib/permissions";
import { CSV_TEMPLATE_HEADERS } from "@/lib/patient-import";

export const instant=false;

export default async function ImportPatientsPage(){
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
            <h1 className="mt-3 text-3xl font-bold tracking-tight">Importer des patients</h1>
            <p className="mt-1.5 text-muted">Le fichier est analysé d&apos;abord : rien n&apos;est enregistré tant que vous n&apos;avez pas confirmé.</p>
            <section className="mt-8 rounded-card border border-border bg-surface p-6 shadow-card">
                <PatientImport templateHeaders={CSV_TEMPLATE_HEADERS} />
            </section>
        </AppShell>
    );
}
