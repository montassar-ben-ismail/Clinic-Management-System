import type { Metadata } from "next";
import AuthShell from "@/components/ui/AuthShell";
import ConfirmBookingButton from "@/components/agenda/ConfirmBookingButton";
import { prisma } from "@/lib/prisma";
import { hashToken } from "@/lib/tokens";
import { formatTime, utcToLocal } from "@/lib/tz";

export const instant=false;

//le jeton est dans l'URL : pas d'indexation, et jamais transmis dans l'en-tête Referer
export const metadata:Metadata={
    title:"Confirmer ma demande",
    robots:{index:false,follow:false},
    referrer:"no-referrer",
};

export default async function ConfirmPage(props:PageProps<"/rdv/confirmer/[token]">){
    const { token }=await props.params;

    const pending=await prisma.publicBookingRequest.findUnique({where:{tokenHash:hashToken(token)}});
    const valid=pending && !pending.confirmedAt && pending.expiresAt>new Date();
    if(!valid){
        return(
            <AuthShell title="Lien invalide" subtitle="Ce lien est invalide, expiré ou déjà utilisé.">
                <p className="text-sm text-muted">Vous pouvez refaire une demande de rendez-vous depuis la page du cabinet.</p>
            </AuthShell>
        );
    }

    const [clinic,type,practitioner]=await Promise.all([
        prisma.clinic.findUnique({where:{id:pending.clinicId},select:{name:true,timezone:true}}),
        prisma.consultationType.findUnique({where:{id:pending.consultationTypeId},select:{name:true}}),
        prisma.user.findUnique({where:{id:pending.practitionerId},select:{name:true}}),
    ]);
    const local=utcToLocal(pending.startsAt.getTime(),clinic?.timezone ?? "Europe/Paris");
    const [y,m,d]=local.dateStr.split("-").map(Number);
    const dateLabel=new Date(Date.UTC(y,m-1,d)).toLocaleDateString("fr-FR",{timeZone:"UTC",weekday:"long",day:"numeric",month:"long",year:"numeric"});

    //on n'affiche AUCUNE donnée personnelle du demandeur : seulement le rendez-vous
    return(
        <AuthShell title="Confirmer ma demande" subtitle={clinic?.name}>
            <dl className="mb-6 grid gap-3 text-sm sm:grid-cols-[7rem_1fr]">
                <dt className="text-muted">Consultation</dt><dd>{type?.name ?? "—"}</dd>
                <dt className="text-muted">Praticien</dt><dd>{practitioner?.name ?? "—"}</dd>
                <dt className="text-muted">Date</dt><dd className="capitalize">{dateLabel}</dd>
                <dt className="text-muted">Heure</dt><dd>{formatTime(local.minutes)}</dd>
            </dl>
            <ConfirmBookingButton token={token} />
        </AuthShell>
    );
}
