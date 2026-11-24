import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import PrintButton from "@/components/consultations/PrintButton";
import { getCurrentUser } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { can } from "@/lib/permissions";
import { logAudit } from "@/lib/audit";
import { EncryptionKeyError } from "@/lib/crypto";
import { canReadConsultation, decryptAddendum, decryptContent, verifyConsultation } from "@/lib/consultations";
import { VITAL_FIELDS, bmi, type ConsultationContent } from "@/lib/consultation-content";
import { getClinicTimezone } from "@/lib/appointments";
import { formatTime, utcToLocal } from "@/lib/tz";

export const instant=false;

//document médical : jamais indexé, jamais de Referer
export const metadata:Metadata={
    title:"Compte rendu de consultation",
    robots:{index:false,follow:false},
    referrer:"no-referrer",
};

function Refusal({id,title,message}:{id:string;title:string;message:string}){
    return(
        <main className="mx-auto max-w-xl px-6 py-16">
            <h1 className="text-2xl font-bold">{title}</h1>
            <p className="mt-3 text-sm text-muted" role="alert">{message}</p>
            <Link href={`/consultations/${id}`} className="mt-6 inline-block text-sm font-semibold text-brand-600 hover:underline">← Retour à la consultation</Link>
        </main>
    );
}

function Section({title,children}:{title:string;children:React.ReactNode}){
    return(
        <section className="break-inside-avoid">
            <h2 className="mb-1 border-b border-neutral-300 pb-1 text-sm font-bold uppercase tracking-wide text-neutral-700">{title}</h2>
            <div className="text-sm leading-relaxed">{children}</div>
        </section>
    );
}

export default async function PrintConsultationPage(props:PageProps<"/consultations/[id]/imprimer">){
    const user=await getCurrentUser();
    if(!user){
        redirect("/login");
    }
    if(!user.role || !user.clinicId || !can(user.role,"consultations","read")){
        redirect("/dashboard");
    }
    const clinicId=user.clinicId;
    const { id }=await props.params;

    const row=await prisma.consultation.findFirst({
        where:{id,clinicId},
        include:{addenda:{orderBy:{createdAt:"asc"}}},
    });
    //même « introuvable » si elle existe mais que cet utilisateur n'a pas le droit de la lire
    if(!row || !canReadConsultation(user,row.authorId)){
        notFound();
    }

    //un document « validé » = un compte rendu SIGNÉ. On n'imprime jamais un brouillon.
    if(row.status!=="SIGNED" || !row.signedAt || !row.signature){
        return <Refusal id={id} title="Impression impossible" message="Seul un compte rendu signé peut être imprimé : le document imprimé doit être validé. Signez d'abord la consultation." />;
    }

    let content:ConsultationContent;
    try{
        content=decryptContent(row.content,{clinicId,patientId:row.patientId,consultationId:row.id});
    }catch(error){
        return <Refusal id={id} title="Impression impossible" message={error instanceof EncryptionKeyError
            ? "Le stockage des consultations n'est pas configuré sur ce serveur."
            : "Ce contenu est illisible : impression refusée."} />;
    }
    //l'intégrité est revérifiée AU MOMENT de l'impression : un contenu altéré n'est jamais imprimé
    if(!verifyConsultation(row,content)){
        return <Refusal id={id} title="Impression refusée" message="Le contenu ne correspond plus à la signature : ce compte rendu a pu être altéré. Il ne peut pas être imprimé comme document validé. Alertez l'administrateur." />;
    }

    const [clinic,patient,author,appointment,timezone]=await Promise.all([
        prisma.clinic.findUnique({where:{id:clinicId},select:{name:true,specialty:true,address:true,phone:true}}),
        prisma.patient.findFirst({where:{id:row.patientId,clinicId},select:{firstName:true,lastName:true,birthDate:true}}),
        prisma.user.findUnique({where:{id:row.authorId},select:{name:true,email:true}}),
        row.appointmentId
            ? prisma.appointment.findFirst({where:{id:row.appointmentId,clinicId},select:{startsAt:true,typeName:true}})
            : Promise.resolve(null),
        getClinicTimezone(clinicId),
    ]);

    //traçabilité : sortir un dossier médical sur papier / PDF est journalisé
    await logAudit({
        action:"consultation.print",
        actor:{id:user.id,email:user.email},
        clinicId,
        targetType:"Patient",
        targetId:row.patientId,
        metadata:{consultationId:row.id},
    });

    const when=appointment ? utcToLocal(appointment.startsAt.getTime(),timezone) : null;
    const dateLabel=when
        ? (()=>{
            const [y,m,d]=when.dateStr.split("-").map(Number);
            return `${new Date(Date.UTC(y,m-1,d)).toLocaleDateString("fr-FR",{timeZone:"UTC",day:"numeric",month:"long",year:"numeric"})} à ${formatTime(when.minutes)}`;
        })()
        : row.createdAt.toLocaleDateString("fr-FR");
    const authorName=author?.name ?? author?.email ?? "—";
    const vitals=VITAL_FIELDS.filter((f)=>content.vitals[f.key]!==null);
    const imc=bmi(content);
    const addenda=row.addenda.map((a)=>{
        try{
            return {id:a.id,at:a.createdAt,text:decryptAddendum(a.content,clinicId,row.id,a.id)};
        }catch{
            return {id:a.id,at:a.createdAt,text:null};
        }
    });
    //référence courte de la signature (début de l'empreinte HMAC), groupée pour la lecture
    const reference=(row.signature.slice(0,16).match(/.{4}/g) ?? []).join(" ").toUpperCase();

    return(
        <div className="min-h-screen bg-white text-black">
            <style>{"@page { size: A4; margin: 16mm; }"}</style>

            {/* barre d'outils : jamais imprimée */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-neutral-200 bg-neutral-50 px-6 py-3 print:hidden">
                <Link href={`/consultations/${id}`} className="text-sm font-medium text-brand-700 hover:underline">← Retour à la consultation</Link>
                <PrintButton />
            </div>

            <article className="mx-auto flex max-w-[210mm] flex-col gap-5 px-8 py-8 print:max-w-none print:px-0 print:py-0">
                <header className="flex flex-wrap items-start justify-between gap-4 border-b-2 border-neutral-800 pb-4">
                    <div>
                        <p className="text-lg font-bold">{clinic?.name}</p>
                        <p className="text-sm text-neutral-700">{clinic?.specialty}</p>
                        <p className="text-sm text-neutral-700">{clinic?.address}</p>
                        {clinic?.phone && <p className="text-sm text-neutral-700">Tél. : {clinic.phone}</p>}
                    </div>
                    <div className="text-right text-sm">
                        <p className="font-semibold">{authorName}</p>
                        <p className="text-neutral-700">{dateLabel}</p>
                    </div>
                </header>

                <div>
                    <h1 className="text-xl font-bold uppercase tracking-wide">Compte rendu de consultation</h1>
                    <p className="mt-1 text-sm text-neutral-700">
                        Patient : <strong>{patient ? `${patient.lastName.toUpperCase()} ${patient.firstName}` : "—"}</strong>
                        {patient?.birthDate ? ` · né(e) le ${patient.birthDate.toLocaleDateString("fr-FR",{timeZone:"UTC"})}` : ""}
                        {appointment ? ` · ${appointment.typeName}` : ""}
                    </p>
                </div>

                {content.reason && <Section title="Motif de consultation"><p className="whitespace-pre-wrap">{content.reason}</p></Section>}

                {vitals.length>0 && (
                    <Section title="Constantes">
                        <p>
                            {vitals.map((f)=>`${f.label} : ${content.vitals[f.key]} ${f.unit}`).join(" · ")}
                            {imc!==null ? ` · IMC : ${imc} kg/m²` : ""}
                        </p>
                    </Section>
                )}

                {content.observations && <Section title="Observations / examen clinique"><p className="whitespace-pre-wrap">{content.observations}</p></Section>}

                {content.services.length>0 && (
                    <Section title="Actes réalisés"><ul className="list-disc pl-5">{content.services.map((s,i)=><li key={i}>{s}</li>)}</ul></Section>
                )}

                {content.customFields.some((f)=>f.value!=="") && (
                    <Section title="Informations complémentaires">
                        <ul>{content.customFields.filter((f)=>f.value!=="").map((f,i)=><li key={i}><strong>{f.label} :</strong> {f.value}</li>)}</ul>
                    </Section>
                )}

                {content.followUp && <Section title="Plan de suivi / conduite à tenir"><p className="whitespace-pre-wrap">{content.followUp}</p></Section>}

                {addenda.length>0 && (
                    <Section title="Addenda (ajoutés après la signature)">
                        <ol className="flex flex-col gap-2">
                            {addenda.map((a)=>(
                                <li key={a.id}><span className="text-xs text-neutral-600">{a.at.toLocaleString("fr-FR")} — </span>{a.text ?? "contenu illisible"}</li>
                            ))}
                        </ol>
                    </Section>
                )}

                <footer className="mt-4 break-inside-avoid rounded border border-neutral-400 p-3 text-xs leading-relaxed text-neutral-800">
                    <p><strong>Document validé.</strong> Compte rendu signé électroniquement le {row.signedAt.toLocaleString("fr-FR")} par {authorName}.</p>
                    <p>Référence de signature : <span className="font-mono">{reference}</span> · intégrité du contenu vérifiée à l&apos;impression.</p>
                    <p>Imprimé le {new Date().toLocaleString("fr-FR")} par {user.name ?? user.email}.</p>
                    <p className="mt-1 text-neutral-600">
                        La signature est une signature électronique propre au logiciel (non qualifiée) : elle garantit que le contenu n&apos;a pas été modifié depuis la signature.
                    </p>
                </footer>
            </article>
        </div>
    );
}
