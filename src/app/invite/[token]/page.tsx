import Link from "next/link";
import AuthShell from "@/components/ui/AuthShell";
import AcceptInvitationForm from "@/components/AcceptInvitationForm";
import JoinClinicButton from "@/components/JoinClinicButton";
import { prisma } from "@/lib/prisma";
import { hashToken } from "@/lib/tokens";
import { ROLE_LABELS } from "@/lib/permissions";
import { getCurrentUser } from "@/lib/session";

export const instant=false;

//page publique ouverte depuis le lien reçu par email
export default async function InvitePage(props:PageProps<"/invite/[token]">){
    const { token } = await props.params;

    const invitation = await prisma.invitation.findUnique({
        where:{tokenHash:hashToken(token)},
        include:{clinic:{select:{name:true}}},
    });
    const valid = invitation && !invitation.acceptedAt && invitation.expiresAt > new Date();

    if(!valid){
        return(
            <AuthShell title="Invitation invalide" subtitle="Ce lien est invalide, expiré ou déjà utilisé.">
                <p className="text-sm text-muted">Demandez à un administrateur de vous envoyer une nouvelle invitation.</p>
                <Link href="/login" className="mt-6 block text-center text-sm font-medium text-brand-600 hover:underline">
                    Aller à la connexion
                </Link>
            </AuthShell>
        );
    }

    const title = `Rejoindre ${invitation.clinic.name}`;
    const subtitle = `Invitation pour ${invitation.email} · rôle : ${ROLE_LABELS[invitation.role]}`;

    //cet email a-t-il déjà un compte ?
    const account = await prisma.user.findUnique({
        where:{email:invitation.email},
        select:{id:true},
    });

    if(!account){
        return(
            <AuthShell title={title} subtitle={subtitle}>
                <AcceptInvitationForm token={token} />
            </AuthShell>
        );
    }

    const current = await getCurrentUser();
    if(current?.id === account.id){
        return(
            <AuthShell title={title} subtitle={subtitle}>
                <JoinClinicButton token={token} />
            </AuthShell>
        );
    }
    return(
        <AuthShell title={title} subtitle={subtitle}>
            <p className="text-sm text-muted">
                Un compte existe déjà pour cette adresse. Connectez-vous avec ce compte, puis rouvrez ce lien pour rejoindre le cabinet.
            </p>
            <Link href="/login" className="mt-6 block text-center text-sm font-medium text-brand-600 hover:underline">
                Se connecter
            </Link>
        </AuthShell>
    );
}
