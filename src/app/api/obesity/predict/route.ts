import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/session";
import { readJsonLimited } from "@/lib/http";


const ML_API_URL=(process.env.NODE_ENV==="production"?process.env.ML_API_URL_PROD:process.env.ML_API_URL_DEV)


export async function POST(request:Request){
    //réservé aux utilisateurs connectés : sans cela, n’importe qui sur Internet pourrait
    //utiliser le service de prédiction (et lui envoyer des données de santé)
    const user = await getCurrentUser();
    if(!user){
        return NextResponse.json({error:"Non connecté"},{status:401});
    }

    //corps limité à 4 Ko
    const body = await readJsonLimited(request,4_000);

    if(!body || typeof body!=="object" || Array.isArray(body)){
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
