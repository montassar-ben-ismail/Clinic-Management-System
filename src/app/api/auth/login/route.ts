import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { loginSchema } from "@/lib/validations";
import { createMfaPendingSession,createSession } from "@/lib/session";


const DAY_MS=24*60*60*1000;

function isOlderThan(date:Date | null,days:number) : boolean{
    if(!date){
        return true;
    }
    return Date.now()-date.getTime() >days* DAY_MS;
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
    //ainsi un pirate ne peut pas devenir quels emails ont un compte
    //401 = "non autorisé"
    return NextResponse.json(
        { error : "email ou mot de passe incorrect" },
        { status : 401}
    );
    }
    const mfaRequired= isOlderThan(user.lastLoginAt,7) || isOlderThan(user.lastMfaVerifiedAt,30) || !user.totpSecret;
    if (mfaRequired){
        await createMfaPendingSession(user.id);
        return NextResponse.json({
            mfaRequired:true,
            setupRequired:!user.totpSecret
        });
    }
    const lastLoginAt=new Date();
    await prisma.user.update({
        where:{id:user.id},
        data:{lastLoginAt}
    });
    await createSession(user.id);

    //on revoie les infos publiques , jamais le passwordHach
    return NextResponse.json({
        mfaRequired:false,
        user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
    },
    });

}