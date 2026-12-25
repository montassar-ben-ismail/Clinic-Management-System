import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser, setActiveClinic } from "@/lib/session";

const switchSchema = z.object({ clinicId: z.string().min(1).max(100) });

//POST /api/clinic/switch : choisir le cabinet actif parmi ceux du compte
export async function POST(request:Request){
    const user = await getCurrentUser();
    if(!user){
        return NextResponse.json({error:"Vous devez être connecté"},{status:401});
    }
    const body = await request.json().catch(()=>null);
    const result = switchSchema.safeParse(body);
    if(!result.success){
        return NextResponse.json({error:"Cabinet invalide"},{status:400});
    }
    //le cabinet demandé doit faire partie des adhésions du compte
    const membership = user.memberships.find((m)=>m.clinicId === result.data.clinicId);
    if(!membership){
        return NextResponse.json({error:"Cabinet introuvable"},{status:404});
    }
    await setActiveClinic(membership.clinicId);
    return NextResponse.json({ok:true});
}
