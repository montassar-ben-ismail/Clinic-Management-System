import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { authorize } from "@/lib/authz";
import { getCurrentUser, setActiveClinic } from "@/lib/session";
import { clinicSchema } from "@/lib/validations";
import { logAudit } from "@/lib/audit";

//GET /api/clinic : le cabinet ACTIF de l'utilisateur connecté
export async function GET(){
    const auth = await authorize("clinic","read");
    if(!auth.ok) return auth.response;

    if(!auth.user.clinicId){
        return NextResponse.json({error:"Aucun cabinet"},{status:404});
    }
    const clinic = await prisma.clinic.findUnique({where:{id:auth.user.clinicId}});
    if(!clinic){
        return NextResponse.json({error:"Aucun cabinet"},{status:404});
    }
    return NextResponse.json({clinic});
}

//POST /api/clinic : créer un cabinet / un site.
//Autorisé si le compte n'a encore aucun cabinet (premier cabinet), ou s'il est
//ADMIN d'au moins un cabinet (ajout d'un site). Le créateur en devient ADMIN
//et ce nouveau cabinet devient son cabinet actif.
export async function POST(request:Request){
    const user = await getCurrentUser();
    if(!user){
        return NextResponse.json({error:"Vous devez être connecté"},{status:401});
    }
    const mayCreate = user.memberships.length === 0 || user.memberships.some((m)=>m.role === "ADMIN");
    if(!mayCreate){
        return NextResponse.json({error:"Action non autorisée pour votre rôle"},{status:403});
    }

    const body = await request.json().catch(()=>null);
    const result = clinicSchema.safeParse(body);
    if(!result.success){
        return NextResponse.json({error:result.error.issues[0].message},{status:400});
    }

    //création du cabinet ET de l'adhésion ADMIN en une seule opération
    const clinic = await prisma.clinic.create({
        data:{
            ...result.data,
            memberships:{create:{userId:user.id,role:"ADMIN"}},
        },
    });
    await setActiveClinic(clinic.id);
    await logAudit({
        action:"clinic.create",
        actor:{id:user.id,email:user.email},
        clinicId:clinic.id,
        targetType:"Clinic",
        targetId:clinic.id,
    });
    return NextResponse.json({clinic},{status:201});
}

//PATCH /api/clinic : modifier le profil du cabinet actif
export async function PATCH(request:Request){
    const auth = await authorize("clinic","write");
    if(!auth.ok) return auth.response;

    if(!auth.user.clinicId){
        return NextResponse.json({error:"Aucun cabinet"},{status:404});
    }
    const body = await request.json().catch(()=>null);
    const result = clinicSchema.safeParse(body);
    if(!result.success){
        return NextResponse.json({error:result.error.issues[0].message},{status:400});
    }
    const clinic = await prisma.clinic.update({
        where:{id:auth.user.clinicId},
        data:result.data,
    });
    await logAudit({
        action:"clinic.update",
        actor:{id:auth.user.id,email:auth.user.email},
        clinicId:clinic.id,
        targetType:"Clinic",
        targetId:clinic.id,
    });
    return NextResponse.json({clinic});
}
