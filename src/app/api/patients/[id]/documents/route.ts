import { NextResponse } from "next/server";
import { randomUUID } from "crypto";
import { prisma } from "@/lib/prisma";
import { authorize } from "@/lib/authz";
import { logAudit } from "@/lib/audit";
import { can } from "@/lib/permissions";
import { EncryptionKeyError, encryptBuffer } from "@/lib/crypto";
import { readLimitedFormData } from "@/lib/http";
import { findPatientRef } from "@/lib/patients";
import {
    DOCUMENT_CATEGORIES,
    MAX_DOCUMENT_BYTES,
    isDocumentCategory,
    moduleForCategory,
    sanitizeFileName,
    sniffFileType,
} from "@/lib/documents";

//GET /api/patients/:id/documents : liste (SANS le contenu), filtrée par droits
export async function GET(_request:Request,ctx:RouteContext<"/api/patients/[id]/documents">){
    const auth = await authorize("patients","read");
    if(!auth.ok) return auth.response;
    const clinicId = auth.user.clinicId;
    const { id } = await ctx.params;

    const patient = clinicId ? await findPatientRef(clinicId,id) : null;
    if(!clinicId || !patient || !auth.user.role){
        return NextResponse.json({error:"Patient introuvable"},{status:404});
    }
    //on ne liste que les catégories que le rôle a le droit de lire
    const role = auth.user.role;
    const categories = DOCUMENT_CATEGORIES.filter((c)=>can(role,moduleForCategory(c),"read"));
    const documents = await prisma.patientDocument.findMany({
        where:{clinicId,patientId:id,category:{in:categories}},
        orderBy:{createdAt:"desc"},
        select:{id:true,category:true,fileName:true,mimeType:true,size:true,createdAt:true},
    });
    return NextResponse.json({documents});
}

//POST /api/patients/:id/documents (multipart : file + category)
export async function POST(request:Request,ctx:RouteContext<"/api/patients/[id]/documents">){
    //1. connecté ? peut écrire sur les patients ?
    const auth = await authorize("patients","write");
    if(!auth.ok) return auth.response;
    const clinicId = auth.user.clinicId;
    const role = auth.user.role;
    const { id } = await ctx.params;

    //2. le patient appartient-il bien à CE cabinet ?
    const patient = clinicId ? await findPatientRef(clinicId,id) : null;
    if(!clinicId || !role || !patient){
        return NextResponse.json({error:"Patient introuvable"},{status:404});
    }
    if(patient.anonymizedAt){
        return NextResponse.json({error:"Ce patient est anonymisé"},{status:409});
    }

    //3. lecture du fichier avec limite RÉELLE de taille (marge pour l'enveloppe multipart)
    const form = await readLimitedFormData(request,MAX_DOCUMENT_BYTES + 64 * 1024);
    if(!form){
        return NextResponse.json({error:"Fichier invalide ou trop volumineux (5 Mo maximum)"},{status:400});
    }
    const file = form.get("file");
    const category = form.get("category");
    if(!(file instanceof File) || !isDocumentCategory(category)){
        return NextResponse.json({error:"Fichier ou catégorie manquant"},{status:400});
    }

    //4. droit d'écriture sur la catégorie (résultats médicaux : pas de secrétaire)
    if(!can(role,moduleForCategory(category),"write")){
        return NextResponse.json({error:"Action non autorisée pour votre rôle"},{status:403});
    }

    //5. contenu : taille et VRAI type d'après les octets (PDF, PNG, JPEG uniquement)
    if(file.size === 0 || file.size > MAX_DOCUMENT_BYTES){
        return NextResponse.json({error:"Fichier vide ou trop volumineux (5 Mo maximum)"},{status:400});
    }
    const bytes = new Uint8Array(await file.arrayBuffer());
    const mimeType = sniffFileType(bytes);
    if(!mimeType){
        return NextResponse.json({error:"Format non accepté (PDF, PNG ou JPEG uniquement)"},{status:400});
    }

    //6. chiffrement puis stockage
    const docId = randomUUID();
    let encrypted: Buffer;
    try{
        encrypted = encryptBuffer(bytes,`${clinicId}:${id}:${docId}`);
    }catch(error){
        if(error instanceof EncryptionKeyError){
            console.error("Chiffrement des documents non configuré :",error.message);
            return NextResponse.json(
                {error:"Le stockage de documents n'est pas configuré sur ce serveur"},{status:503}
            );
        }
        throw error;
    }
    const fileName = sanitizeFileName(file.name);
    await prisma.patientDocument.create({
        data:{
            id:docId,
            clinicId,
            patientId:id,
            category,
            fileName,
            mimeType,
            size:file.size,
            data:new Uint8Array(encrypted),
            uploadedById:auth.user.id,
        },
    });
    await logAudit({
        action:"document.upload",
        actor:{id:auth.user.id,email:auth.user.email},
        clinicId,
        targetType:"Patient",
        targetId:id,
        metadata:{documentId:docId,category},
    });
    return NextResponse.json(
        {document:{id:docId,category,fileName,mimeType,size:file.size}},
        {status:201}
    );
}
