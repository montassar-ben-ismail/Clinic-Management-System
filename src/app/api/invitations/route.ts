import { NextResponse } from "next/server";
import { randomBytes } from "crypto";
import { hashToken } from "@/lib/tokens";
import { logAudit } from "@/lib/audit";
import { prisma } from "@/lib/prisma";
import { authorize } from "@/lib/authz";
import { inviteSchema } from "@/lib/validations";
import { ROLE_LABELS } from "@/lib/permissions";
import { escapeHtml, getAppUrl, sendMail } from "@/lib/mail";

const INVITATION_DURATION_MS = 7 * 24 * 60 * 60 * 1000; //7 jours

//POST /api/invitations : inviter quelqu'un dans le cabinet (admin)
export async function POST(request:Request){
    const auth = await authorize("team","write");
    if(!auth.ok) return auth.response;

    const clinicId = auth.user.clinicId;
    if(!clinicId){
        return NextResponse.json(
            {error:"Créez d'abord le profil de votre cabinet"},{status:400}
        );
    }
    const body = await request.json().catch(()=>null);
    const result = inviteSchema.safeParse(body);
    if(!result.success){
        return NextResponse.json({error:result.error.issues[0].message},{status:400});
    }
    const { email, role } = result.data;

    //un compte existant peut être invité dans un AUTRE cabinet ;
    //on refuse seulement s'il est déjà membre de celui-ci
    const alreadyMember = await prisma.membership.findFirst({
        where:{clinicId,user:{email}},
        select:{id:true},
    });
    if(alreadyMember){
        return NextResponse.json(
            {error:"Cette personne est déjà membre du cabinet"},{status:409}
        );
    }
    const clinic = await prisma.clinic.findUnique({where:{id:clinicId}});
    if(!clinic){
        return NextResponse.json({error:"Cabinet introuvable"},{status:404});
    }

    //jeton aléatoire de 256 bits ; seul son hash est conservé en base.
    //une seule invitation en attente par email et par cabinet
    const token = randomBytes(32).toString("base64url");
    await prisma.invitation.deleteMany({where:{clinicId,email,acceptedAt:null}});
    const invitation = await prisma.invitation.create({
        data:{
            email,
            role,
            tokenHash:hashToken(token),
            expiresAt:new Date(Date.now()+INVITATION_DURATION_MS),
            clinicId,
            invitedById:auth.user.id,
        },
    });

    const link = `${getAppUrl()}/invite/${token}`;
    const sent = await sendMail({
        to:email,
        subject:`Invitation à rejoindre ${clinic.name}`,
        html:`
            <h2>Vous êtes invité(e) à rejoindre ${escapeHtml(clinic.name)}</h2>
            <p>Rôle proposé : <strong>${escapeHtml(ROLE_LABELS[role])}</strong></p>
            <p><a href="${link}">Accepter l'invitation et créer mon compte</a></p>
            <p>Ce lien est personnel et expire dans 7 jours.</p>`,
    });
    if(!sent){
        //l'email n'est pas parti : on annule l'invitation
        await prisma.invitation.delete({where:{id:invitation.id}});
        return NextResponse.json(
            {error:"Impossible d'envoyer l'email d'invitation"},{status:502}
        );
    }
    await logAudit({
        action:"team.invite",
        actor:{id:auth.user.id,email:auth.user.email},
        clinicId,
        targetType:"Invitation",
        targetId:invitation.id,
        metadata:{email,role},
    });
    return NextResponse.json(
        {invitation:{id:invitation.id,email,role,expiresAt:invitation.expiresAt}},
        {status:201}
    );
}
