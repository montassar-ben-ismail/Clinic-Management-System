import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/session";

//s'execute quand on envoie une requete GET a api/auth/me
export async function GET(){
    //1. on lit le cookie et vérifie le JWT
    const session = await getSession();
    if(!session){
        return NextResponse.json({error : "Non connecté"},{status:401});
    }
    //2. on cherche l'utilisateur dans la base avec l'identifiant du JWT
    //"select" choisit les champs a renvoyer : srtout pass passwordHash
    const user = await prisma.user.findUnique({
        where: {id :session.userId},
        select:{ id : true , name : true , email : true , role:true ,createdAt : true ,lastLoginAt:true},
    });
    //cas rare : le JWT est valide mais l'utilisateur a été supprimé
    if(!user){
        return NextResponse.json({ error : "Non connecté"},{ status:401});
    }
    return NextResponse.json({user});
}