//nextResponse sert a fabriquer lma réponse renvoyée au navigateur
import { NextResponse } from "next/server";

import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { registerSchema } from "@/lib/validations";
import { authorize } from "@/lib/authz";
import { logAudit } from "@/lib/audit";


//cette fonction s'execute quand quelqu'un envoie une requete POST
//a l'adresse /api/auth/register
//(création directe d'un compte par un administrateur ; la méthode
//recommandée reste l'invitation : /api/invitations)
export async function POST(request:Request){
    //verifier la session et que l'utilisateur peut gérer l'équipe (admin)
    const auth = await authorize("team","write");
    if(!auth.ok){
        return auth.response;
    }
    //1.on lit les données envoyer(en JSON)
    //si le JSON est invalide , ".catch(()=>null);" donne null au lieu de planter
    const body=await request.json().catch(()=>null);

    //2. on verifie les données avec les regles de Zod
    const result= registerSchema.safeParse(body);
    if(!result.success){
        //400 = "requete incorrecte " on renvoie le premier message d'erreur
        return NextResponse.json(
            {error:result.error.issues[0].message},
            {status:400}
        );
    }

    const {name , email , password ,role } = result.data;

    //on mais email on minuscule pour eviter les doublons
    //du type "Ali@mail.com" et "ali@mail.com"
    const normalizedEmail = email.toLowerCase();

    //3.on cherche si un utilisateur avec ce email existe déja dans DB
    const existing=await prisma.user.findUnique({
        where:{email:normalizedEmail},
    });

    if (existing){
        //409 = "conflit" : cette resource deja existe
        return NextResponse.json(
            {error:"Un compte existe déja avec cet email"},
            {status: 409}
        );
    }

    //4.on hach le mot de passe si l'utilisateur deja n'exste pas donc il s'agit d'un nouveau utilisateur
    const passwordHash = await bcrypt.hash(password,10);//le 10 règle la force du hash:plus il est grand plus c'est sur
    //5.on crée l'utilisateur dans la base, rattaché au cabinet de l'admin
    //(si l'admin n'a pas encore de cabinet, auth.user.clinicId est null : on
    //refuse, car on ne pourrait pas donner de rôle au nouveau compte)
    if(!auth.user.clinicId){
        return NextResponse.json(
            {error:"Créez d'abord le profil de votre cabinet"},{status:400}
        );
    }
    const user = await prisma.user.create({
        data: {
            name,
            email:normalizedEmail,
            passwordHash,
            memberships:{create:{role,clinicId:auth.user.clinicId}},
        },
    });
    await logAudit({
        action:"team.user_create",
        actor:{id:auth.user.id,email:auth.user.email},
        clinicId:auth.user.clinicId,
        targetType:"User",
        targetId:user.id,
        metadata:{role},
    });
    //201 ="créé" on revoie les infos au utilisateur et sur tt pas le passwordHash
    return NextResponse.json(
        {user:{id:user.id,name:user.name,email:user.email,role}},
        {status:201});
}
