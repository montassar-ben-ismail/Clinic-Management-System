import { Resend } from "resend";

//échappe le texte saisi par un utilisateur avant de l'insérer dans un email HTML
export function escapeHtml(value: string) {
    return value
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}

//URL publique de l'application, utilisée pour construire les liens des emails.
//On ne la déduit JAMAIS de l'en-tête Host de la requête (risque d'injection
//d'en-tête Host : un lien d'invitation pointant vers un site pirate).
export function getAppUrl() {
    // En développement : toujours localhost
    if (process.env.NODE_ENV !== "production") {
        return "http://localhost:3000";
    }

    // En production : le lien d'hébergement, défini sur Vercel
    const url = process.env.APP_URL;
    if (!url) {
        throw new Error("APP_URL est manquant dans les variables d'environnement");
    }
    return url.replace(/\/$/, "");
}

//envoie un email ; renvoie true en cas de succès, false sinon
export async function sendMail(options: { to: string; subject: string; html: string }) {
    const apiKey = process.env.RESEND_API_KEY;
    if (!apiKey) {
        console.error("RESEND_API_KEY est manquant : email non envoyé");
        return false;
    }
    const resend = new Resend(apiKey);
    const { error } = await resend.emails.send({
        from: process.env.MAIL_FROM ?? "onboarding@resend.dev",
        ...options,
    });
    if (error) {
        //on ne journalise que le nom de l'erreur, pas le contenu (données perso)
        console.error("Erreur Resend :", error.name);
        return false;
    }
    return true;
}
