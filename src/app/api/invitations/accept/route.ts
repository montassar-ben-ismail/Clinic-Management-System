import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { createSession, getCurrentUser, setActiveClinic } from "@/lib/session";
import { hashToken } from "@/lib/tokens";
import { acceptInvitationSchema } from "@/lib/validations";
import { logAudit } from "@/lib/audit";

const INVALID = "Invitation invalide ou expirée";

function isUniqueViolation(error: unknown) {
    //P2002 = violation d'unicité Prisma
    return typeof error === "object" && error !== null && "code" in error && error.code === "P2002";
}

//POST /api/invitations/accept : le jeton fait office de preuve.
//  - l'email n'a PAS de compte : on crée le compte (nom + mot de passe) ;
//  - l'email a déjà un compte  : il faut être connecté avec CE compte,
//    et le cabinet est simplement ajouté à ses cabinets.
export async function POST(request:Request){
    const body = await request.json().catch(()=>null);
    const token = typeof body?.token === "string" ? body.token : "";
    if(token.length < 20 || token.length > 200){
        return NextResponse.json({error:INVALID},{status:400});
    }

    const invitation = await prisma.invitation.findUnique({
        where:{tokenHash:hashToken(token)},
    });
    //même message si le jeton est inconnu, déjà utilisé ou expiré
    if(!invitation || invitation.acceptedAt || invitation.expiresAt <= new Date()){
        return NextResponse.json({error:INVALID},{status:400});
    }

    const existingUser = await prisma.user.findUnique({where:{email:invitation.email}});

    try{
        if(existingUser){
            const current = await getCurrentUser();
            if(!current || current.id !== existingUser.id){
                return NextResponse.json(
                    {error:`Connectez-vous avec ${invitation.email} puis rouvrez le lien d'invitation`},
                    {status:401}
                );
            }
            await prisma.$transaction(async (tx)=>{
                const consumed = await tx.invitation.updateMany({
                    where:{id:invitation.id,acceptedAt:null},
                    data:{acceptedAt:new Date()},
                });
                if(consumed.count !== 1) throw new Error("INVITATION_USED");
                await tx.membership.create({
                    data:{userId:existingUser.id,clinicId:invitation.clinicId,role:invitation.role},
                });
            });
            await setActiveClinic(invitation.clinicId);
            await logAudit({
                action:"team.invite_accept",
                actor:{id:existingUser.id,email:existingUser.email},
                clinicId:invitation.clinicId,
                targetType:"Invitation",
                targetId:invitation.id,
                metadata:{role:invitation.role},
            });
            return NextResponse.json({user:{id:existingUser.id,email:existingUser.email,role:invitation.role}});
        }

        //nouveau compte : on valide nom + mot de passe
        const result = acceptInvitationSchema.safeParse(body);
        if(!result.success){
            return NextResponse.json({error:result.error.issues[0].message},{status:400});
        }
        const { name, password } = result.data;
        const passwordHash = await bcrypt.hash(password,10);

        //création du compte + invitation consommée, ou rien du tout.
        //le "updateMany ... acceptedAt:null" garantit un usage unique du jeton
        const user = await prisma.$transaction(async (tx)=>{
            const consumed = await tx.invitation.updateMany({
                where:{id:invitation.id,acceptedAt:null},
                data:{acceptedAt:new Date()},
            });
            if(consumed.count !== 1) throw new Error("INVITATION_USED");
            return tx.user.create({
                data:{
                    name,
                    email:invitation.email,
                    passwordHash,
                    memberships:{create:{clinicId:invitation.clinicId,role:invitation.role}},
                },
            });
        });
        await createSession(user);
        await setActiveClinic(invitation.clinicId);
        await logAudit({
            action:"team.invite_accept",
            actor:{id:user.id,email:user.email},
            clinicId:invitation.clinicId,
            targetType:"Invitation",
            targetId:invitation.id,
            metadata:{role:invitation.role},
        });
        return NextResponse.json(
            {user:{id:user.id,name:user.name,email:user.email,role:invitation.role}},
            {status:201}
        );
    }catch(error){
        if(error instanceof Error && error.message === "INVITATION_USED"){
            return NextResponse.json({error:INVALID},{status:400});
        }
        if(isUniqueViolation(error)){
            return NextResponse.json(
                {error:"Ce compte existe déjà ou fait déjà partie de ce cabinet"},{status:409}
            );
        }
        throw error;
    }
}
