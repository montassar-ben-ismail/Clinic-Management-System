import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { authorize } from "@/lib/authz";
import { logAudit } from "@/lib/audit";
import { toCsv } from "@/lib/csv";
import { CSV_TEMPLATE_HEADERS } from "@/lib/patient-import";

const MAX_ROWS = 50_000;

//GET /api/patients/export : liste des patients du cabinet actif au format CSV.
//Mêmes colonnes que le modèle d'import. Réservé à la permission "export".
export async function GET(){
    const auth = await authorize("patients","export");
    if(!auth.ok) return auth.response;
    const clinicId = auth.user.clinicId;
    if(!clinicId){
        return NextResponse.json({error:"Aucun cabinet actif"},{status:400});
    }

    //les patients anonymisés n'ont plus de données : on les exclut
    const patients = await prisma.patient.findMany({
        where:{clinicId,anonymizedAt:null},
        orderBy:[{lastName:"asc"},{firstName:"asc"}],
        take:MAX_ROWS,
    });
    const csv = toCsv(
        CSV_TEMPLATE_HEADERS.split(","),
        patients.map((p)=>[
            p.firstName,p.lastName,p.birthDate ? p.birthDate.toISOString().slice(0,10) : "",
            p.sex ?? "",p.email,p.phone,p.address,p.postalCode,p.city,
            p.emergencyContactName,p.emergencyContactPhone,p.emergencyContactRelation,
            p.tags.join("|"),p.notes,
        ])
    );
    await logAudit({
        action:"patient.export_list",
        actor:{id:auth.user.id,email:auth.user.email},
        clinicId,
        metadata:{count:patients.length},
    });
    return new NextResponse(csv,{
        headers:{
            "Content-Type":"text/csv; charset=utf-8",
            "Content-Disposition":`attachment; filename="patients-${new Date().toISOString().slice(0,10)}.csv"`,
            "X-Content-Type-Options":"nosniff",
            "Cache-Control":"private, no-store",
        },
    });
}
