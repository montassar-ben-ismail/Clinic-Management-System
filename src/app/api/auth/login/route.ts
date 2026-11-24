import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { loginSchema } from "@/lib/validations";
import { createSession } from "@/lib/session";
import { logAudit } from "@/lib/audit";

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
    //4.tous est bon: on crée la session (JWT dans le cookie)
    await createSession(user);
    await logAudit({action:"auth.login",actor:{id:user.id,email:user.email}});

    //on revoie les infos publiques , jamais le passwordHach
    return NextResponse.json({
        user : {id : user.id , name : user.name , email : user.email },
    });

}