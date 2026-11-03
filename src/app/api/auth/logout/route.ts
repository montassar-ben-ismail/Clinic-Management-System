import { NextResponse } from "next/server";
import { deleteSession } from "@/lib/session";

//s'execute quand on envoie une requete POST a api/auth/logout
export async function POST(){
    //on supprime le cookie de session : l'utilisateur est déconnecté
    await deleteSession();

    return NextResponse.json({ok:true})
}