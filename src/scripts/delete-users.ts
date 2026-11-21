import "dotenv/config";
import { prisma } from "@/lib/prisma";

async function main() {
    const result = await prisma.user.deleteMany();

    console.log(`${result.count} utilisateur(s) supprimé(s).`);
}

main()
    .catch((error) => {
        console.error("Erreur lors de la suppression :", error);
        process.exitCode = 1;
    })
    .finally(async () => {
        await prisma.$disconnect();
    });