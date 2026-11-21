//nextResponse sert a fabriquer lma réponse renvoyée au navigateur
import { NextResponse } from "next/server";

import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { registerSchema } from "@/lib/validations";
import { getSession } from "@/lib/session"


//cette fonction s'execute quand quelqu'un envoie une requete POST
//a l'adresse /api/auth/register
export async function POST(request:Request){
    //verifier la session 
    const session = await getSession();
    if (!session){
        return NextResponse.json(
            {error:"vous devez etre connecté"},{status:401}
        );
    }
    //verifier l'utilisateur connecter est admin
    const currentUser=await prisma.user.findUnique({
        where: {id:session.userId},
        select:{role:true},
    });
    if(!currentUser || currentUser.role !== "ADMIN"){
        return NextResponse.json(
            {error:"Seuls les administrateurs peuvent crier un compte"},
            {status:403}
        );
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
    //5.on crée l'utilisateur dans la base
    const user = await prisma.user.create({
        data: {name,email:normalizedEmail,passwordHash,role},
    });
    //201 ="créé" on revoie les infos au utilisateur et sur tt pas le passwordHash
    return NextResponse.json(
        {user:{id:user.id,name:user.name,email:user.email,role:user.role}},
        {status:201});
}