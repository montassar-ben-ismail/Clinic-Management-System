import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { authorize } from "@/lib/authz";

//GET /api/team : membres du cabinet actif + invitations en attente
export async function GET(){
    const auth = await authorize("team","read");
    if(!auth.ok) return auth.response;

    const clinicId = auth.user.clinicId;
    if(!clinicId){
        return NextResponse.json({members:[],invitations:[]});
    }
    const [memberships,invitations] = await Promise.all([
        prisma.membership.findMany({
            where:{clinicId},
            select:{role:true,createdAt:true,user:{select:{id:true,name:true,email:true}}},
            orderBy:{createdAt:"asc"},
        }),
        prisma.invitation.findMany({
            where:{clinicId,acceptedAt:null,expiresAt:{gt:new Date()}},
            select:{id:true,email:true,role:true,expiresAt:true,createdAt:true},
            orderBy:{createdAt:"desc"},
        }),
    ]);
    const members = memberships.map((m)=>({...m.user,role:m.role,createdAt:m.createdAt}));
    return NextResponse.json({members,invitations});
}
