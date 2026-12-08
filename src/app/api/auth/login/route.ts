import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { loginSchema } from "@/lib/validations";
import { createMfaPendingSession, createSession } from "@/lib/session";
import { logAudit } from "@/lib/audit";

const DAY_MS=24*60*60*1000;

function isOlderThan(date:Date | null,days:number) : boolean{
    if(!date){
        return true;
    }
    return Date.now()-date.getTime() > days*DAY_MS;
}

//execute quand on envoie une requete POST a api/auth/login
export async function POST(request:Request){
    //1.on lit les données et on les verifier avec Zod
    const body = await request.json().catch(()=>null);
    const result=loginSchema.safeParse(body);
    if(!result.success){
        return NextResponse.json(
            {error : result.error.issues[0].message},
            {status : 400}
        );
    }
    const {email,password} = result.data;
    //2.on cherche l'utilisateur avec ce email(en miniscule)
    const user = await prisma.user.findUnique({
        where : { email : email.toLowerCase()},
    })
    //3.oncompare le mot de passe envoyé avec le hash stocker
    //bcrypt compare fait le calcul et repond par true ou false 
    //si l'utilisateur n'existe pas on obtient false
    const passwordOk = user? await bcrypt.compare(password,user.passwordHash) : false ;

    //meme message dans les deux cas(email inconnu ou mauvais mot de passe )
    if(!user || !passwordOk){
    //on journalise l'échec seulement si le compte existe (pas d'email arbitraire
    //dans le journal) ; la réponse reste identique pour ne rien révéler
    if(user){
        await logAudit({action:"auth.login_failed",actor:{id:user.id,email:user.email}});
    }
    //ainsi un pirate ne peut pas devenir quels emails ont un compte
    //401 = "non autorisé"
    return NextResponse.json(
        { error : "email ou mot de passe incorrect" },
        { status : 401}
    );
    }
    //4.double authentification : exigée si aucun secret TOTP n’est configuré, si la dernière
    //connexion date de plus de 7 jours ou la dernière vérification de plus de 30 jours.
    //On pose alors seulement un cookie TEMPORAIRE : la vraie session n’est créée qu’après le code.
    const mfaRequired=isOlderThan(user.lastLoginAt,7) || isOlderThan(user.lastMfaVerifiedAt,30) || !user.totpSecret;
    if(mfaRequired){
        await createMfaPendingSession(user.id);
        return NextResponse.json({
            mfaRequired:true,
            setupRequired:!user.totpSecret,
        });
    }

    //5.tous est bon: on crée la session (JWT dans le cookie)
    await prisma.user.update({where:{id:user.id},data:{lastLoginAt:new Date()}});
    await createSession(user);
    await logAudit({action:"auth.login",actor:{id:user.id,email:user.email}});

    //on revoie les infos publiques , jamais le passwordHach
    return NextResponse.json({
        mfaRequired:false,
        user : {id : user.id , name : user.name , email : user.email },
    });

}