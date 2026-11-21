import "dotenv/config";
import bcrypt from "bcryptjs";
import { prisma } from "../lib/prisma";

async function main() {
    const email = "monta@gmail.com";

    const existingUser = await prisma.user.findUnique({
        where: { email },
    });

    if (existingUser) {
        throw new Error("Un utilisateur existe déjà avec cet email.");
    }

    const passwordHash = await bcrypt.hash("12345678", 10);

    const admin = await prisma.user.create({
        data: {
            name: "montassar",
            email,
            passwordHash,
            role: "ADMIN",
        },
    });

    console.log(`Admin créé : ${admin.email}`);
}

main()
    .catch((error) => {
        console.error("Erreur :", error);
        process.exitCode = 1;
    })
    .finally(async () => {
        await prisma.$disconnect();
    });