import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser, deleteSession } from "@/lib/session";
import { logAudit } from "@/lib/audit";

//s'execute quand on envoie une requete POST a api/auth/logout-all
//déconnecte l'utilisateur de TOUS ses appareils
export async function POST(){
    const user = await getCurrentUser();
    if(!user){
        return NextResponse.json({error:"Vous devez être connecté"},{status:401});
    }
    //sessionVersion+1 : tous les JWT déjà émis (autres appareils inclus)
    //ne correspondent plus et sont refusés
    await prisma.user.update({
        where:{id:user.id},
        data:{sessionVersion:{increment:1}},
    });
    await logAudit({action:"auth.logout_all",actor:{id:user.id,email:user.email},clinicId:user.clinicId});
    await deleteSession();
    return NextResponse.json({ok:true});
}
