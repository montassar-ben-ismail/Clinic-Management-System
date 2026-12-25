import Link from "next/link";
import { redirect } from "next/navigation";
import AppShell from "@/components/AppShell";
import InvoiceForm, { type LineState } from "@/components/billing/InvoiceForm";
import { getCurrentUser } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { can } from "@/lib/permissions";
import { minorToInput } from "@/lib/money";

export const instant=false;

function first(value:string|string[]|undefined){
    return Array.isArray(value) ? value[0] : value;
}

export default async function NewInvoicePage(props:PageProps<"/facturation/nouveau">){
    const user=await getCurrentUser();
    if(!user){
        redirect("/login");
    }
    if(!user.role || !user.clinicId || !can(user.role,"billing","write")){
        redirect("/facturation");
    }
    const clinicId=user.clinicId;
    const sp=await props.searchParams;
    const kind=first(sp.type)==="proforma" ? "PROFORMA" as const : "INVOICE" as const;

    const services=await prisma.service.findMany({
        where:{clinicId,active:true},
        orderBy:{name:"asc"},
        select:{id:true,name:true,priceMinor:true,taxRateBp:true},
    });

    //depuis un rendez-vous : patient et première ligne pré-remplis (vérifiés dans CE cabinet)
    let initialPatient=null as {id:string;label:string}|null;
    let initialLines:LineState[]=[];
    let appointmentId:string|null=null;
    const rdv=first(sp.rdv);
    if(rdv){
        const appointment=await prisma.appointment.findFirst({
            where:{id:rdv,clinicId},
            select:{id:true,typeName:true,priceMinor:true,patient:{select:{id:true,firstName:true,lastName:true,anonymizedAt:true}}},
        });
        if(appointment && !appointment.patient.anonymizedAt){
            appointmentId=appointment.id;
            initialPatient={id:appointment.patient.id,label:`${appointment.patient.lastName.toUpperCase()} ${appointment.patient.firstName}`};
            initialLines=[{description:appointment.typeName,quantity:"1",unitPrice:minorToInput(appointment.priceMinor),discountPercent:"",taxPercent:"0",serviceId:null}];
        }
    }
    const patientId=first(sp.patient);
    if(!initialPatient && patientId){
        const patient=await prisma.patient.findFirst({
            where:{id:patientId,clinicId,anonymizedAt:null},
            select:{id:true,firstName:true,lastName:true},
        });
        if(patient) initialPatient={id:patient.id,label:`${patient.lastName.toUpperCase()} ${patient.firstName}`};
    }

    return(
        <AppShell user={user} active="facturation">
            <Link href="/facturation" className="text-sm font-medium text-brand-600 hover:underline">← Facturation</Link>
            <h1 className="mt-3 text-3xl font-bold tracking-tight">{kind==="PROFORMA" ? "Nouveau proforma" : "Nouvelle facture"}</h1>
            <p className="mt-1.5 text-muted">Le document est créé en brouillon : vous pourrez le modifier jusqu&apos;à son émission.</p>
            <section className="mt-8 rounded-card border border-border bg-surface p-6 shadow-card">
                <InvoiceForm
                    mode="create"
                    kind={kind}
                    initialPatient={initialPatient}
                    appointmentId={appointmentId}
                    initialLines={initialLines}
                    initialDueDate=""
                    initialNotes=""
                    services={services}
                />
            </section>
        </AppShell>
    );
}
