import { NextResponse } from "next/server";

const ML_API_URL= process.env.ML_API_URL ?? "http://127.0.0.1:8000";

export async function POST(request:Request){
    const body = await request.json().catch(()=>null);

    if(!body){
        return NextResponse.json(
            {error:"Corps de requete JSON invalide"},{status:400}
        );
    }
    try{
        //apelle API ML 
        const response= await fetch(`${ML_API_URL}/predict`,{
            method:"POST",
            headers:{"Content-Type":"application/json"},
            body:JSON.stringify(body),
            signal:AbortSignal.timeout(10_000),
        }) ;

        const data = await response.json();
        return NextResponse.json(data,{status:response.status});
    }catch{
        return NextResponse.json(
            {error:"Service de prédiction indisponible"},{status:502}
        );

    }
}