// On importe la connexion qu'on vient de créer.
import { prisma } from "./src/lib/prisma";

async function main() {
  // On compte les lignes de la table User.
  const count = await prisma.user.count();
  console.log("Nombre d'utilisateurs :", count);
}

// On lance la fonction, puis on ferme proprement la connexion.
main().finally(() => prisma.$disconnect());