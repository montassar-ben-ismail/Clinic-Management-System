import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { authorize } from "@/lib/authz";
import { logAudit } from "@/lib/audit";
import { can } from "@/lib/permissions";
import { EncryptionKeyError, decryptBuffer } from "@/lib/crypto";
import { attachmentHeader, moduleForCategory } from "@/lib/documents";

const NOT_FOUND = "Document introuvable";

//GET /api/patients/:id/documents/:docId : télécharger (déchiffré à la volée)
export async function GET(_request:Request,ctx:RouteContext<"/api/patients/[id]/documents/[docId]">){
    const auth = await authorize("patients","read");
    if(!auth.ok) return auth.response;
    const clinicId = auth.user.clinicId;
    const role = auth.user.role;
    const { id, docId } = await ctx.params;

    //le document doit appartenir à CE patient ET à CE cabinet
    const doc = clinicId
        ? await prisma.patientDocument.findFirst({where:{id:docId,patientId:id,clinicId}})
        : null;
    //même réponse 404 si le document existe mais que le rôle n'a pas le droit :
    //on ne révèle pas l'existence d'un résultat médical à qui ne peut pas le voir
    if(!clinicId || !role || !doc || !can(role,moduleForCategory(doc.category),"read")){
        return NextResponse.json({error:NOT_FOUND},{status:404});
    }

    let content: Buffer;
    try{
        content = decryptBuffer(doc.data,`${clinicId}:${id}:${doc.id}`);
    }catch(error){
        if(error instanceof EncryptionKeyError){
            console.error("Chiffrement des documents non configuré :",error.message);
            return NextResponse.json(
                {error:"Le stockage de documents n'est pas configuré sur ce serveur"},{status:503}
            );
        }
        //contenu altéré ou clé différente : on ne renvoie rien
        console.error("Déchiffrement impossible pour le document",doc.id);
        return NextResponse.json({error:"Document illisible"},{status:500});
    }

    //traçabilité : chaque téléchargement est journalisé
    await logAudit({
        action:"document.download",
        actor:{id:auth.user.id,email:auth.user.email},
        clinicId,
        targetType:"Patient",
        targetId:id,
        metadata:{documentId:doc.id,category:doc.category},
    });
    return new NextResponse(new Uint8Array(content),{
        headers:{
            "Content-Type":doc.mimeType,
            //"attachment" : le navigateur télécharge, il n'exécute/n'affiche pas dans le site
            "Content-Disposition":attachmentHeader(doc.fileName),
            "Content-Length":String(content.length),
            "X-Content-Type-Options":"nosniff",
            //données de santé : jamais de cache partagé ni navigateur
            "Cache-Control":"private, no-store",
        },
    });
}

//DELETE /api/patients/:id/documents/:docId (droit "delete" sur la catégorie)
export async function DELETE(_request:Request,ctx:RouteContext<"/api/patients/[id]/documents/[docId]">){
    const auth = await authorize("patients","read");
    if(!auth.ok) return auth.response;
    const clinicId = auth.user.clinicId;
    const role = auth.user.role;
    const { id, docId } = await ctx.params;

    const doc = clinicId
        ? await prisma.patientDocument.findFirst({
            where:{id:docId,patientId:id,clinicId},
            select:{id:true,category:true},
        })
        : null;
    if(!clinicId || !role || !doc || !can(role,moduleForCategory(doc.category),"read")){
        return NextResponse.json({error:NOT_FOUND},{status:404});
    }
    //le document est visible mais le rôle n'a pas le droit de le supprimer
    if(!can(role,moduleForCategory(doc.category),"delete")){
        return NextResponse.json({error:"Action non autorisée pour votre rôle"},{status:403});
    }
    await prisma.patientDocument.delete({where:{id:doc.id}});
    await logAudit({
        action:"document.delete",
        actor:{id:auth.user.id,email:auth.user.email},
        clinicId,
        targetType:"Patient",
        targetId:id,
        metadata:{documentId:doc.id,category:doc.category},
    });
    return NextResponse.json({ok:true});
}
