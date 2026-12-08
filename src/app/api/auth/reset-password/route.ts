import { NextResponse,NextRequest } from "next/server";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { resetPasswordSchema } from "@/lib/validations";
import { logAudit } from "@/lib/audit";

export async function POST(request:NextRequest){
    const body = await request.json().catch(()=>null);
    const result= resetPasswordSchema.safeParse(body);


    //si les regles de validation sur le nouveau mot de passe et le confirmNewPassword
    //  sont invalide ou newPassword !== confirmNewPassword
    if(!result.success){
        return NextResponse.json(
            {error:result.error.issues[0].message},{status:400}
        );
    }

    const { newPassword } = result.data;

    const email = request.cookies.get("reset_email")?.value;

    if(!email){
        return NextResponse.json(
            {error:"Session de réinitialisation invalide"},{status:401}
        );
    }

    const resetRequest = await prisma.passwordResetCode.findFirst({
        where : {
            email : email,
            verifiedAt:{
                not : null,
            },
            expireAt:{
                gt : new Date()
            }
        }
    });
    if(!resetRequest){
        return NextResponse.json(
            {error:"Session expiré"},{status:400}
        );
    }
    const passwordHash = await bcrypt.hash(newPassword,10);

    const [updatedUser] = await prisma.$transaction([
        prisma.user.update({
            where :{ email : email},
            //sessionVersion+1 : toutes les sessions ouvertes sont déconnectées
            data:{ passwordHash, sessionVersion:{ increment:1 } }
        }),
        prisma.passwordResetCode.delete({
            where : { id: resetRequest.id }
        })
    ]);
    await logAudit({action:"auth.password_reset",actor:{id:updatedUser.id,email:updatedUser.email}});
    const response = NextResponse.json({
        message : "Mot de passe réinitialisé avec succés"
    })
    response.cookies.delete("reset_email");
    return response;
}