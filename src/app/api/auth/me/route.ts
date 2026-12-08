import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/session";
import { PERMISSIONS } from "@/lib/permissions";

//s'execute quand on envoie une requete GET a api/auth/me
export async function GET(){
    //on lit le cookie, on vérifie le JWT et l'utilisateur en base
    //(getCurrentUser ne renvoie jamais passwordHash)
    const user = await getCurrentUser();
    if(!user){
        return NextResponse.json({error : "Non connecté"},{status:401});
    }
    return NextResponse.json({
        user:{
            id:user.id,
            name:user.name,
            email:user.email,
            //rôle et cabinet ACTIFS ; "memberships" liste tous les cabinets du compte
            role:user.role,
            clinicId:user.clinicId,
            memberships:user.memberships,
            createdAt:user.createdAt,
        },
        permissions: user.role ? PERMISSIONS[user.role] : null,
    });
}
