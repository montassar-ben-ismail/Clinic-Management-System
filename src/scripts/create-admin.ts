import "dotenv/config";
import bcrypt from "bcryptjs";
import { prisma } from "../lib/prisma";

//Crée le PREMIER compte. Aucun identifiant n'est écrit dans le code :
//ADMIN_EMAIL, ADMIN_PASSWORD (et ADMIN_NAME) sont lus dans l'environnement.
//Exemple :  ADMIN_EMAIL=moi@exemple.com ADMIN_PASSWORD='un-long-mot-de-passe' npx tsx src/scripts/create-admin.ts
//Le compte n'a pas encore de cabinet : après connexion, il crée le sien
//depuis le tableau de bord et en devient automatiquement ADMIN.
async function main() {
    const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
    const password = process.env.ADMIN_PASSWORD;
    const name = process.env.ADMIN_NAME?.trim() || "Administrateur";

    if (!email || !password) {
        throw new Error("ADMIN_EMAIL et ADMIN_PASSWORD sont obligatoires.");
    }
    if (password.length < 8 || password.length > 72) {
        throw new Error("ADMIN_PASSWORD doit contenir entre 8 et 72 caractères.");
    }

    const existingUser = await prisma.user.findUnique({
        where: { email },
    });

    if (existingUser) {
        throw new Error("Un utilisateur existe déjà avec cet email.");
    }

    const passwordHash = await bcrypt.hash(password, 10);

    const admin = await prisma.user.create({
        data: { name, email, passwordHash },
    });

    console.log(`Compte créé : ${admin.email}`);
}

main()
    .catch((error) => {
        console.error("Erreur :", error);
        process.exitCode = 1;
    })
    .finally(async () => {
        await prisma.$disconnect();
    });
