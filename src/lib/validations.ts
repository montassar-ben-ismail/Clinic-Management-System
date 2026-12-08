//on importe Zod , l'outil qui vérifie les données
import { z } from "zod"
import { ROLES } from "@/lib/permissions";
import { isValidTimeZone } from "@/lib/tz";

const role=z.enum(ROLES)
//Règles pour l'inscription : un nom, un email et un mot de passe et le role
export const registerSchema = z.object({
    //le nom : au moins 2 caractères
    name: z.string().min(2,"le nom doit contenir au moins deux caractères"),
    //email doit avoir la forme d'une adresse mail valide
    email: z.string().email("Adresse email invalide"),
    //le mot de passe  : au moins 8 caractères
    password: z.string().min(8,"Le mot de passe doit contenir au moins 8 caractères").max(72,"Le mot de passe est trop long (72 caractères maximum)"),
    //
    confirmPassword: z.string().min(8,"La confirmation est obligatoire"),
    //
    role: role.default("SECRETARY")
}).refine((data)=> data.password === data.confirmPassword ,{
    message:"Le mot de passe ne correspondent pas",
    path:["confirmPassword"],
});
//règles pour la connection : un email et un password
export const loginSchema=z.object({
    email: z.string().email("Adresse email invalide"),
    password: z.string().min(1,"Le mot de passe est obligatoire"),

});

//les regles pour reset password
export const resetPasswordSchema = z.object({
    newPassword:z.string().min(8,"Le mot de passe doit contenir au moin 8 caractères"),
    confirmNewPassword:z.string().min(8,"La confirmation est obligatoire"),
}).refine(
    (data)=> data.newPassword === data.confirmNewPassword,
    {
        message: "Les mots de passe ne correspondent pas",
        path:["confirmNewPassword"]
    }
);

//profil du cabinet : nom, adresse, téléphone, spécialité
export const clinicSchema = z.object({
    name: z.string().trim().min(2,"Le nom du cabinet est obligatoire").max(120,"Nom trop long"),
    address: z.string().trim().min(5,"L'adresse est obligatoire").max(250,"Adresse trop longue"),
    phone: z.string().trim().regex(/^[+()\d\s.-]{6,20}$/,"Numéro de téléphone invalide"),
    specialty: z.string().trim().min(2,"La spécialité est obligatoire").max(100,"Spécialité trop longue"),
    //fuseau horaire (ex. "Europe/Paris") ; absent = inchangé
    timezone: z.string().refine(isValidTimeZone,"Fuseau horaire invalide").optional(),
});

//inviter quelqu'un dans le cabinet
export const inviteSchema = z.object({
    email: z.string().trim().toLowerCase().email("Adresse email invalide"),
    role,
});

//changer le rôle d'un membre
export const updateRoleSchema = z.object({ role });

//accepter une invitation : le jeton + les infos du nouveau compte
//(72 = limite de bcrypt : au-delà, le mot de passe serait tronqué)
export const acceptInvitationSchema = z.object({
    token: z.string().min(20,"Invitation invalide").max(200,"Invitation invalide"),
    name: z.string().trim().min(2,"Le nom doit contenir au moins deux caractères").max(100,"Nom trop long"),
    password: z.string().min(8,"Le mot de passe doit contenir au moins 8 caractères").max(72,"Le mot de passe est trop long (72 caractères maximum)"),
    confirmPassword: z.string().min(1,"La confirmation est obligatoire"),
}).refine((data)=> data.password === data.confirmPassword,{
    message:"Les mots de passe ne correspondent pas",
    path:["confirmPassword"],
});

//on fabrique les types TypeScript a partir des règles ci-dessus
//pour que l'éditeur sache a quoi ressemble les données valides
export type RegisterInput=z.infer<typeof registerSchema>;
export type LoginInput=z.infer<typeof loginSchema>;
/* ───────────── Patients ───────────── */

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PHONE_RE = /^[+()\d\s.-]{6,20}$/;

//texte optionnel : "" ou absent devient null
const optText = (max: number) =>
    z.string().trim().max(max, `Texte trop long (${max} caractères maximum)`)
        .nullish().transform((v) => (v ? v : null));

//accepte AAAA-MM-JJ ou JJ/MM/AAAA ; refuse les dates impossibles ou futures
export function parseBirthDate(value: string): Date | undefined {
    const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
    const fr = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(value);
    const parts = iso ? [iso[1], iso[2], iso[3]] : fr ? [fr[3], fr[2], fr[1]] : null;
    if (!parts) return undefined;
    const [y, m, d] = parts.map(Number);
    const date = new Date(Date.UTC(y, m - 1, d));
    const sameDay = date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
    if (!sameDay || y < 1900 || date.getTime() > Date.now()) return undefined;
    return date;
}

//9 derniers chiffres du téléphone : "+33 6 12 34 56 78" et "06 12 34 56 78" ont la même clé
export function phoneKeyOf(phone: string | null | undefined): string | null {
    if (!phone) return null;
    const digits = phone.replace(/\D/g, "");
    if (digits.length < 6) return null;
    return digits.length > 9 ? digits.slice(-9) : digits;
}

const optPhone = z.string().trim().nullish()
    .refine((v) => !v || PHONE_RE.test(v), "Numéro de téléphone invalide")
    .transform((v) => (v ? v : null));

const tagList = z.array(z.string().trim().min(1).max(30, "Étiquette trop longue (30 caractères maximum)"))
    .max(10, "10 étiquettes maximum")
    .nullish()
    .transform((list) => {
        const seen = new Set<string>();
        return (list ?? []).filter((tag) => {
            const key = tag.toLowerCase();
            if (seen.has(key)) return false;
            seen.add(key);
            return true;
        });
    });

//fiche patient (création et modification)
export const patientSchema = z.object({
    firstName: z.string().trim().min(1, "Le prénom est obligatoire").max(80, "Prénom trop long"),
    lastName: z.string().trim().min(1, "Le nom est obligatoire").max(80, "Nom trop long"),
    birthDate: z.string().trim().nullish()
        .refine((v) => !v || parseBirthDate(v) !== undefined, "Date de naissance invalide")
        .transform((v) => (v ? parseBirthDate(v)! : null)),
    sex: z.enum(["FEMALE", "MALE", "OTHER"]).nullish().transform((v) => v ?? null),
    email: z.string().trim().toLowerCase().max(200, "Email trop long").nullish()
        .refine((v) => !v || EMAIL_RE.test(v), "Adresse email invalide")
        .transform((v) => (v ? v : null)),
    phone: optPhone,
    address: optText(250),
    postalCode: optText(12),
    city: optText(100),
    emergencyContactName: optText(120),
    emergencyContactPhone: optPhone,
    emergencyContactRelation: optText(60),
    tags: tagList,
    notes: optText(2000),
});
export type PatientInput = z.infer<typeof patientSchema>;
