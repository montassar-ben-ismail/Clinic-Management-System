import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import AppShell from "@/components/AppShell";
import AddendumForm from "@/components/consultations/AddendumForm";
import ConsultationEditor from "@/components/consultations/ConsultationEditor";
import ConsultationView from "@/components/consultations/ConsultationView";
import type { TemplateOption } from "@/components/consultations/ConsultationEditor";
import { BUILT_IN_TEMPLATES } from "@/lib/consultation-templates";
import { getCurrentUser } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { can } from "@/lib/permissions";
import { logAudit } from "@/lib/audit";
import { EncryptionKeyError } from "@/lib/crypto";
import { canReadConsultation, decryptAddendum, decryptContent, isAuthor, verifyConsultation } from "@/lib/consultations";
import { getClinicTimezone } from "@/lib/appointments";
import { formatTime, utcToLocal } from "@/lib/tz";
import type { ConsultationContent } from "@/lib/consultation-content";

export const instant=false;

//dossier médical : jamais indexé, jamais de Referer
export const metadata:Metadata={
    title:"Consultation",
    robots:{index:false,follow:false},
    referrer:"no-referrer",
};

export default async function ConsultationPage(props:PageProps<"/consultations/[id]">){
    const user=await getCurrentUser();
    if(!user){
        redirect("/login");
    }
    if(!user.role || !user.clinicId || !can(user.role,"consultations","read")){
        redirect("/dashboard");
    }
    const clinicId=user.clinicId;
    const { id }=await props.params;

    //le filtre clinicId empêche d'ouvrir la consultation d'un autre cabinet
    const row=await prisma.consultation.findFirst({
        where:{id,clinicId},
        include:{addenda:{orderBy:{createdAt:"asc"}}},
    });
    //même « introuvable » si elle existe mais que cet utilisateur n'a pas le droit de la lire
    if(!row || !canReadConsultation(user,row.authorId)){
        notFound();
    }

    const [patient,author,appointment,timezone]=await Promise.all([
        prisma.patient.findFirst({where:{id:row.patientId,clinicId},select:{id:true,firstName:true,lastName:true,anonymizedAt:true}}),
        prisma.user.findUnique({where:{id:row.authorId},select:{name:true,email:true}}),
        row.appointmentId
            ? prisma.appointment.findFirst({where:{id:row.appointmentId,clinicId},select:{startsAt:true,typeName:true}})
            : Promise.resolve(null),
        getClinicTimezone(clinicId),
    ]);

    //déchiffrement : on distingue « clé non configurée » de « contenu illisible »
    let content:ConsultationContent|null=null;
    let problem="";
    try{
        content=decryptContent(row.content,{clinicId,patientId:row.patientId,consultationId:row.id});
    }catch(error){
        problem=error instanceof EncryptionKeyError
            ? "Le stockage des consultations n'est pas configuré sur ce serveur."
            : "Ce contenu est illisible (clé différente ou données altérées). N'écrasez rien : contactez l'administrateur système.";
    }

    //traçabilité : chaque ouverture d'un dossier médical est journalisée
    await logAudit({
        action:"consultation.view",
        actor:{id:user.id,email:user.email},
        clinicId,
        targetType:"Patient",
        targetId:row.patientId,
        metadata:{consultationId:row.id},
    });

    const signed=row.status==="SIGNED";
    //intégrité : la signature correspond-elle toujours au contenu ?
    const intact=signed && content ? verifyConsultation(row,content) : null;
    const editable=!signed && isAuthor(user,row.authorId);

    //modèles proposés à l'auteur d'un brouillon : ceux du cabinet, puis les modèles intégrés
    const clinicTemplates=editable
        ? await prisma.consultationTemplate.findMany({
            where:{clinicId,active:true},
            orderBy:{name:"asc"},
            select:{id:true,name:true,specialty:true,observations:true,followUp:true,services:true,customFields:true},
        })
        : [];
    const templateOptions:TemplateOption[]=[
        ...clinicTemplates.map((t)=>({id:t.id,label:t.name,group:"cabinet" as const,data:{name:t.name,specialty:t.specialty,observations:t.observations,followUp:t.followUp,services:t.services,customFields:t.customFields}})),
        ...BUILT_IN_TEMPLATES.map((t)=>({id:`builtin:${t.key}`,label:t.name,group:"integre" as const,data:t})),
    ];

    const addenda=row.addenda.map((a)=>{
        try{
            return {id:a.id,createdAt:a.createdAt,text:decryptAddendum(a.content,clinicId,row.id,a.id)};
        }catch{
            return {id:a.id,createdAt:a.createdAt,text:null};
        }
    });

    const when=appointment ? utcToLocal(appointment.startsAt.getTime(),timezone) : null;
    const dateLabel=when
        ? (()=>{
            const [y,m,d]=when.dateStr.split("-").map(Number);
            return `${new Date(Date.UTC(y,m-1,d)).toLocaleDateString("fr-FR",{timeZone:"UTC",weekday:"long",day:"numeric",month:"long",year:"numeric"})} à ${formatTime(when.minutes)}`;
        })()
        : row.createdAt.toLocaleDateString("fr-FR");
    const patientName=patient && !patient.anonymizedAt ? `${patient.lastName.toUpperCase()} ${patient.firstName}` : "Patient anonymisé";

    return(
        <AppShell user={user} active="patients">
            <Link href={patient ? `/patients/${patient.id}` : "/patients"} className="text-sm font-medium text-brand-600 hover:underline">← Dossier patient</Link>
            <div className="mt-3 flex flex-wrap items-center gap-3">
                <h1 className="text-3xl font-bold tracking-tight">Consultation</h1>
                <span className={`rounded-full px-3 py-1 text-xs font-semibold ${signed ? "bg-slate-200 text-slate-800" : "bg-amber-100 text-amber-900"}`}>
                    {signed ? "Signée et verrouillée" : "Brouillon"}
                </span>
            </div>
            <p className="mt-1.5 text-muted">
                <span className="capitalize">{dateLabel}</span> · {patientName} · {author?.name ?? author?.email ?? "—"}
                {appointment ? ` · ${appointment.typeName}` : ""}
            </p>

            {signed && content && (
                <div className="mt-4">
                    <Link href={`/consultations/${row.id}/imprimer`} className="inline-block rounded-control border border-border bg-surface px-4 py-2.5 text-sm font-semibold hover:bg-surface-muted">
                        Imprimer / enregistrer en PDF
                    </Link>
                </div>
            )}

            <div className="mt-8 flex flex-col gap-6">
                {signed && row.signedAt && (
                    <div className={`rounded-control border px-4 py-3 text-sm ${intact===false ? "border-danger-border bg-danger-bg text-danger" : "border-success-border bg-success-bg text-success"}`} role={intact===false ? "alert" : "status"}>
                        {intact===false
                            ? "⚠ ATTENTION : le contenu ne correspond plus à la signature. Ce compte rendu a pu être altéré. Ne vous y fiez pas et alertez l'administrateur."
                            : intact===true
                                ? `✓ Signé le ${row.signedAt.toLocaleString("fr-FR")} — intégrité vérifiée : le contenu n'a pas été modifié depuis la signature.`
                                : `Signé le ${row.signedAt.toLocaleString("fr-FR")}.`}
                    </div>
                )}

                <section className="rounded-card border border-border bg-surface p-6 shadow-card">
                    {!content ? (
                        <p className="text-sm text-danger" role="alert">{problem}</p>
                    ) : editable ? (
                        <ConsultationEditor consultationId={row.id} initial={content} templates={templateOptions} />
                    ) : (
                        <ConsultationView content={content} />
                    )}
                </section>

                {signed && (addenda.length>0 || isAuthor(user,row.authorId)) && (
                    <section className="rounded-card border border-border bg-surface p-6 shadow-card">
                        <h2 className="mb-1 text-lg font-semibold">Addenda</h2>
                        <p className="mb-4 text-sm text-muted">Compléments ajoutés après la signature. L&apos;original n&apos;est jamais modifié.</p>
                        {addenda.length>0 && (
                            <ol className="mb-5 flex flex-col gap-3">
                                {addenda.map((a)=>(
                                    <li key={a.id} className="rounded-control border border-border bg-surface-muted p-3">
                                        <p className="mb-1 text-xs text-muted">{a.createdAt.toLocaleString("fr-FR")}</p>
                                        <p className="whitespace-pre-wrap text-sm">{a.text ?? "Contenu illisible"}</p>
                                    </li>
                                ))}
                            </ol>
                        )}
                        {isAuthor(user,row.authorId) && <AddendumForm consultationId={row.id} />}
                    </section>
                )}
            </div>
        </AppShell>
    );
}
