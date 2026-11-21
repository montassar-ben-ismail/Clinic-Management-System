import { NextResponse } from "next/server";
import { createHash } from "crypto";
import { prisma } from "@/lib/prisma";

function hashCode(code:string){
    return createHash("sha256").update(code).digest("hex");
}

export async function POST(request:Request){
    const body = await request.json().catch(()=>null);

    const email = typeof body?.email === "string"?body.email.trim().toLowerCase():"";
    const code = typeof body?.code ==="string"?body.code.trim().toLowerCase():"";

    if (!email || !email.includes("@") || !/^\d{6}$/.test(code)){
        return NextResponse.json(
            {error:"Email ou code invalide"},{status:400}
        );
    }
    const resetCode = await prisma.passwordResetCode.findFirst({
        where : {
            email ,
            verifiedAt : null,
            expireAt :
            {
                gt : new Date(),
                }
        },
        orderBy : {
            createdAt : "desc"
        },

    });
    if( !resetCode || resetCode.codeHash !== hashCode(code)){
        return NextResponse.json(
            {error:"code incorrect ou expiré"},{status:400}
        );
    }

    await prisma.passwordResetCode.update({
        where:{
            id:resetCode.id,
        },
        data:{
            verifiedAt:new Date()
        }
    });
    const response = NextResponse.json({message : "codevérifié avec succés"});

    response.cookies.set(
        "reset_email",
        email,
        {
            httpOnly : true,
            sameSite : "lax",
            secure : process.env.NODE_ENV === "production",
            maxAge : 10*60,
            path : "/"
        }
    );
    return response;
}