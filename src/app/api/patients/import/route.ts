import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { authorize } from "@/lib/authz";
import { logAudit } from "@/lib/audit";
import { analyzeImport, MAX_IMPORT_CHARS } from "@/lib/patient-import";
import { readLimitedBody } from "@/lib/http";

//POST /api/patients/import  {csv: "...", dryRun: true|false}
//  dryRun=true  : analyse seulement (aperçu), rien n'est écrit ;
//  dryRun=false : importe les lignes valides et non doublons.
export async function POST(request:Request){
    const auth = await authorize("patients","write");
    if(!auth.ok) return auth.response;
    const clinicId = auth.user.clinicId;
    if(!clinicId){
        return NextResponse.json({error:"Aucun cabinet actif"},{status:400});
    }

    //on compte les octets réellement reçus (Content-Length seul peut être omis ou faux)
    const raw = await readLimitedBody(request,MAX_IMPORT_CHARS * 4);
    if(!raw){
        return NextResponse.json({error:"Fichier trop volumineux (1 Mo maximum)"},{status:413});
    }
    let body: { csv?: unknown; dryRun?: unknown } | null = null;
    try{
        body = JSON.parse(new TextDecoder().decode(raw));
    }catch{
        body = null;
    }
    if(typeof body?.csv !== "string"){
        return NextResponse.json({error:"Fichier CSV manquant"},{status:400});
    }

    const analysis = await analyzeImport(clinicId,body.csv);
    if(!analysis.ok){
        return NextResponse.json({error:analysis.error},{status:400});
    }
    if(body.dryRun !== false){
        return NextResponse.json({dryRun:true,report:analysis.report});
    }

    if(analysis.rows.length > 0){
        await prisma.patient.createMany({
            data:analysis.rows.map((row)=>({...row,clinicId})),
        });
    }
    //journal : uniquement des compteurs, aucune donnée de patient
    await logAudit({
        action:"patient.import",
        actor:{id:auth.user.id,email:auth.user.email},
        clinicId,
        metadata:{
            imported:analysis.report.importable,
            duplicates:analysis.report.duplicates,
            rejected:analysis.report.invalid,
        },
    });
    return NextResponse.json({dryRun:false,report:analysis.report},{status:201});
}
