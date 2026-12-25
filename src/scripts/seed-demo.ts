import "dotenv/config";
import { createHash } from "node:crypto";
import bcrypt from "bcryptjs";
import { prisma } from "../lib/prisma";
import { addDaysStr, localToUtc, todayIn } from "../lib/tz";

/*
 * Données de DÉMONSTRATION pour tester l'application en local : 2 cabinets, 5 comptes
 * (un par rôle), quelques patients et rendez-vous (hier, pour pouvoir ouvrir/terminer des consultations).
 *
 *   npx tsx src/scripts/seed-demo.ts
 *
 * Sécurité : les comptes de démo ont un mot de passe CONNU. Le script refuse donc de tourner si
 * NODE_ENV=production ou si la base n'est pas sur la machine locale. Mot de passe : DEMO_PASSWORD
 * (par défaut « Passw0rd!x »). Il ne s'exécute qu'une fois (refuse si les données existent déjà).
 */

const hash = (text: string) => createHash("sha256").update(text).digest("hex");

function assertLocalDatabase() {
    if (process.env.NODE_ENV === "production") {
        throw new Error("Refus : NODE_ENV=production. Ce script crée des comptes à mot de passe connu.");
    }
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("DATABASE_URL est manquant (fichier .env).");
    const host = new URL(url).hostname;
    if (!["localhost", "127.0.0.1", "::1", "[::1]"].includes(host)) {
        throw new Error(`Refus : la base (${host}) n'est pas locale.`);
    }
}

async function main() {
    assertLocalDatabase();
    if (await prisma.clinic.findUnique({ where: { id: "demo-c1" } })) {
        throw new Error("Les données de démo existent déjà. Pour repartir de zéro : voir « Réinitialiser » dans le README.");
    }

    const password = process.env.DEMO_PASSWORD || "Passw0rd!x";
    const passwordHash = await bcrypt.hash(password, 10);
    const TZ = "Europe/Paris";

    await prisma.clinic.createMany({ data: [
        { id: "demo-c1", name: "Cabinet Test", address: "1 rue de Test", phone: "0102030405", specialty: "Généraliste", timezone: TZ, slug: "cabinet-test", publicBookingEnabled: true },
        { id: "demo-c2", name: "Autre Cabinet", address: "2 rue Autre", phone: "0600000000", specialty: "Dentiste", timezone: TZ },
    ] });
    await prisma.user.createMany({ data: [
        { id: "demo-dr1", email: "dr1@test.fr", name: "Dr Un", passwordHash },
        { id: "demo-dr2", email: "dr2@test.fr", name: "Dr Deux", passwordHash },
        { id: "demo-adm", email: "adm@test.fr", name: "Admin", passwordHash },
        { id: "demo-sec", email: "sec@test.fr", name: "Secrétaire", passwordHash },
        { id: "demo-oth", email: "oth@test.fr", name: "Autre Admin", passwordHash },
    ] });
    await prisma.membership.createMany({ data: [
        { userId: "demo-dr1", clinicId: "demo-c1", role: "PRACTITIONER", acceptsOnlineBooking: true },
        { userId: "demo-dr2", clinicId: "demo-c1", role: "PRACTITIONER" },
        { userId: "demo-adm", clinicId: "demo-c1", role: "ADMIN" },
        { userId: "demo-sec", clinicId: "demo-c1", role: "SECRETARY" },
        { userId: "demo-oth", clinicId: "demo-c2", role: "ADMIN" },
    ] });
    await prisma.consultationType.create({
        data: { id: "demo-t1", clinicId: "demo-c1", name: "Consultation", durationMinutes: 30, priceMinor: 25000, publicBookable: true },
    });

    //horaires : tous les jours 8h-12h et 14h-19h pour les 3 praticiens
    const hours = [];
    for (const practitionerId of ["demo-dr1", "demo-dr2", "demo-adm"]) {
        for (let weekday = 1; weekday <= 7; weekday++) {
            hours.push({ clinicId: "demo-c1", practitionerId, weekday, startMinute: 8 * 60, endMinute: 12 * 60 });
            hours.push({ clinicId: "demo-c1", practitionerId, weekday, startMinute: 14 * 60, endMinute: 19 * 60 });
        }
    }
    await prisma.workingHours.createMany({ data: hours });

    await prisma.patient.createMany({ data: [
        { id: "demo-p1", clinicId: "demo-c1", firstName: "Jean", lastName: "Dupont", email: "jean@example.com" },
        { id: "demo-p2", clinicId: "demo-c1", firstName: "Lea", lastName: "Martin" },
        { id: "demo-p3", clinicId: "demo-c1", firstName: "Paul", lastName: "Durand" },
        { id: "demo-x1", clinicId: "demo-c2", firstName: "Etranger", lastName: "Autre" },
    ] });

    //rendez-vous d'HIER (confirmés) : on peut les terminer, ouvrir une consultation, facturer
    const yesterday = addDaysStr(todayIn(TZ), -1);
    const at = (hour: number) => new Date(localToUtc(yesterday, hour * 60, TZ));
    const appointment = (id: string, practitionerId: string, patientId: string, start: Date) => ({
        id, clinicId: "demo-c1", patientId, practitionerId, consultationTypeId: "demo-t1", typeName: "Consultation", priceMinor: 25000,
        startsAt: start, endsAt: new Date(start.getTime() + 30 * 60_000), status: "CONFIRMED" as const,
    });
    await prisma.appointment.createMany({ data: [
        appointment("demo-a1", "demo-dr1", "demo-p1", at(9)),
        appointment("demo-a2", "demo-dr1", "demo-p2", at(10)),
        appointment("demo-a3", "demo-dr1", "demo-p3", at(11)),
        appointment("demo-a4", "demo-dr2", "demo-p3", at(9)),
    ] });

    //invitation en attente (le lien n'est pas affiché : en créer une depuis le tableau de bord pour la tester)
    await prisma.invitation.create({ data: {
        clinicId: "demo-c1", email: "nouveau@example.com", role: "SECRETARY", invitedById: "demo-adm",
        tokenHash: hash(`demo-invitation-${Date.now()}`), expiresAt: new Date(Date.now() + 86_400_000),
    } });

    console.log("Données de démo créées. Comptes : adm@test.fr, dr1@test.fr, dr2@test.fr, sec@test.fr, oth@test.fr");
    console.log(process.env.DEMO_PASSWORD ? "Mot de passe : celui de DEMO_PASSWORD." : "Mot de passe par défaut : Passw0rd!x");
}

main()
    .catch((error) => { console.error("Échec :", error instanceof Error ? error.message : error); process.exitCode = 1; })
    .finally(() => prisma.$disconnect());
