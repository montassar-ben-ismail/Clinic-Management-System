import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import AppShell from "@/components/AppShell";
import ArchiveButton from "@/components/patients/ArchiveButton";
import ConsentSection from "@/components/patients/ConsentSection";
import DocumentsSection from "@/components/patients/DocumentsSection";
import PatientForm, { type PatientValues } from "@/components/patients/PatientForm";
import PatientTimeline from "@/components/patients/PatientTimeline";
import PrivacySection from "@/components/patients/PrivacySection";
import ConsultationHistory from "@/components/consultations/ConsultationHistory";
import { getCurrentUser } from "@/lib/session";
import { logAudit } from "@/lib/audit";
import { listPatientHistory } from "@/lib/consultations";
import { prisma } from "@/lib/prisma";
import { can } from "@/lib/permissions";
import { patientSelect } from "@/lib/patients";
import { getPatientTimeline } from "@/lib/patient-timeline";
import { getCurrentConsents } from "@/lib/consents";
import { DOCUMENT_CATEGORIES, moduleForCategory } from "@/lib/documents";

export const instant=false;

function Card({title,children}:{title:string;children:React.ReactNode}){
    return(
        <section className="rounded-card border border-border bg-surface p-6 shadow-card">
            <h2 className="mb-5 text-lg font-semibold">{title}</h2>
            {children}
        </section>
    );
}

export default async function PatientPage(props:PageProps<"/patients/[id]">){
    const user=await getCurrentUser();
    if(!user){
        redirect("/login");
    }
    if(!user.role || !user.clinicId || !can(user.role,"patients","read")){
        redirect("/dashboard");
    }
    const role=user.role;
    const clinicId=user.clinicId;

    const { id }=await props.params;
    //le filtre clinicId garantit qu'on ne peut pas ouvrir le patient d'un autre cabinet
    const patient=await prisma.patient.findFirst({
        where:{id,clinicId},
        select:patientSelect,
    });
    if(!patient){
        notFound();
    }
    const anonymized=patient.anonymizedAt!==null;
    //un patient anonymisé est en lecture seule
    const canWrite=can(role,"patients","write") && !anonymized;
    const canBook=can(role,"appointments","write") && !anonymized;

    //droits par catégorie de document (administratif / médical)
    const readable=DOCUMENT_CATEGORIES.filter((c)=>can(role,moduleForCategory(c),"read"));
    const writable=anonymized ? [] : DOCUMENT_CATEGORIES.filter((c)=>can(role,moduleForCategory(c),"write"));
    const deletable=DOCUMENT_CATEGORIES.filter((c)=>can(role,moduleForCategory(c),"delete"));

    //historique médical : seulement pour qui a le droit de lire les consultations
    const canReadClinical=can(role,"consultations","read") && !anonymized;
    const actor={id:user.id,role};

    const [timeline,consents,consentHistory,documents,history]=await Promise.all([
        getPatientTimeline(clinicId,patient.id,canReadClinical ? {actor} : undefined),
        anonymized ? Promise.resolve([]) : getCurrentConsents(clinicId,patient.id),
        anonymized ? Promise.resolve([]) : prisma.consentRecord.findMany({
            where:{clinicId,patientId:patient.id},
            orderBy:{recordedAt:"desc"},
            take:50,
            select:{id:true,channel:true,granted:true,method:true,recordedAt:true},
        }),
        //jamais le contenu (data) dans la liste : uniquement les métadonnées
        prisma.patientDocument.findMany({
            where:{clinicId,patientId:patient.id,category:{in:readable}},
            orderBy:{createdAt:"desc"},
            select:{id:true,category:true,fileName:true,size:true,createdAt:true},
        }),
        canReadClinical ? listPatientHistory(clinicId,patient.id,actor) : Promise.resolve(null),
    ]);

    //traçabilité : la consultation de l'historique médical d'un patient est journalisée
    if(history){
        await logAudit({
            action:"consultation.history_view",
            actor:{id:user.id,email:user.email},
            clinicId,
            targetType:"Patient",
            targetId:patient.id,
            metadata:{count:history.entries.length},
        });
    }

    const initial:PatientValues={
        firstName:patient.firstName,
        lastName:patient.lastName,
        birthDate:patient.birthDate ? patient.birthDate.toISOString().slice(0,10) : "",
        sex:patient.sex ?? "",
        email:patient.email ?? "",
        phone:patient.phone ?? "",
        address:patient.address ?? "",
        postalCode:patient.postalCode ?? "",
        city:patient.city ?? "",
        emergencyContactName:patient.emergencyContactName ?? "",
        emergencyContactPhone:patient.emergencyContactPhone ?? "",
        emergencyContactRelation:patient.emergencyContactRelation ?? "",
        tags:patient.tags.join(", "),
        notes:patient.notes ?? "",
    };

    const canExport=can(role,"patients","export") && !anonymized;
    const canAnonymize=can(role,"patients","delete") && !anonymized;

    return(
        <AppShell user={user} active="patients">
            <Link href="/patients" className="text-sm font-medium text-brand-600 hover:underline">← Patients</Link>
            <div className="mt-3 flex flex-wrap items-start justify-between gap-4">
                <div>
                    <h1 className="text-3xl font-bold tracking-tight">
                        {anonymized ? "Patient anonymisé" : `${patient.lastName.toUpperCase()} ${patient.firstName}`}
                    </h1>
                    {anonymized ? (
                        <p className="mt-1.5 text-sm text-muted">
                            Anonymisé le {patient.anonymizedAt!.toLocaleDateString("fr-FR")} — les données d&apos;identité ont été effacées définitivement.
                        </p>
                    ) : patient.archivedAt && (
                        <p className="mt-1.5 text-sm text-muted">
                            Archivé le {patient.archivedAt.toLocaleDateString("fr-FR")}
                        </p>
                    )}
                </div>
                <div className="flex flex-wrap items-start gap-3">
                    {canBook && patient.archivedAt===null && (
                        <Link href={`/agenda/new?patient=${patient.id}`} className="bg-brand-gradient rounded-control px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:brightness-105">
                            Prendre rendez-vous
                        </Link>
                    )}
                    {canWrite && <ArchiveButton patientId={patient.id} archived={patient.archivedAt!==null} />}
                </div>
            </div>

            <div className="mt-8 flex flex-col gap-6">
                {!anonymized && (
                    <Card title="Fiche patient">
                        <PatientForm key={patient.id} mode="edit" patientId={patient.id} initial={initial} canEdit={canWrite} />
                    </Card>
                )}

                {!anonymized && (
                    <Card title="Consentements de communication">
                        <ConsentSection
                            patientId={patient.id}
                            canEdit={canWrite}
                            current={consents.map((c)=>({...c,recordedAt:c.recordedAt ? c.recordedAt.toISOString() : null}))}
                            history={consentHistory.map((h)=>({...h,recordedAt:h.recordedAt.toISOString()}))}
                        />
                    </Card>
                )}

                {!anonymized && readable.length>0 && (
                    <Card title="Documents et résultats">
                        <DocumentsSection
                            patientId={patient.id}
                            writableCategories={writable}
                            deletableCategories={deletable}
                            documents={documents.map((d)=>({...d,createdAt:d.createdAt.toISOString()}))}
                        />
                    </Card>
                )}

                {can(role,"billing","read") && !anonymized && (
                    <Card title="Facturation">
                        <Link href={`/facturation?patient=${patient.id}`} className="text-sm font-semibold text-brand-600 hover:underline">
                            Voir les factures et paiements de ce patient →
                        </Link>
                    </Card>
                )}

                {history && (
                    <Card title="Historique des consultations">
                        <ConsultationHistory entries={history.entries} unreadable={history.unreadable} />
                    </Card>
                )}

                <Card title="Chronologie">
                    <PatientTimeline events={timeline} />
                </Card>

                {(canExport || canAnonymize) && (
                    <Card title="Données personnelles (RGPD)">
                        <PrivacySection patientId={patient.id} canExport={canExport} canAnonymize={canAnonymize} />
                    </Card>
                )}
            </div>
        </AppShell>
    );
}
