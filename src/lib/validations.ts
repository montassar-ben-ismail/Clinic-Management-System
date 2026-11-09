//on importe Zod , l'outil qui vérifie les données
import { z } from "zod"

//Règles pour l'inscription : un nom, un email et un mot de passe
export const registerSchema = z.object({
    //le nom : au moins 2 caractères
    name: z.string().min(2,"le nom doit contenir au moins deux caractères"),
    //email doit avoir la forme d'une adresse mail valide
    email: z.string().email("Adresse email invalide"),
    //le mot de passe  : au moins 8 caractères
    password: z.string().min(8,"Le mot de passe doit contenir au moins 8 caractères"),
});
//règles pour la connection : un email et un password
export const loginSchema=z.object({
    email: z.string().email("Adresse email invalide"),
    password: z.string().min(1,"Le mot de passe est obligatoire"),

});

export const clinicSchema = z.object({
    name: z.string().trim().min(2, "Clinic name must contain at least 2 characters"),
    address: z.string().trim().min(2, "Clinic address must contain at least 2 characters"),
    phone: z.string().trim().min(7, "Clinic phone must contain at least 7 characters"),
    specialty: z.string().trim().min(2, "Clinic specialty must contain at least 2 characters"),
});

export const updateClinicSchema = clinicSchema.partial().refine(
    (clinic) => Object.keys(clinic).length > 0,
    "At least one clinic field is required",
);
//on fabrique les types TypeScript a partir des règles ci-dessus
//pour que l'éditeur sache a quoi ressemble les données valides
export type RegisterInput=z.infer<typeof registerSchema>;
export type LoginInput=z.infer<typeof loginSchema>;
export type ClinicInput=z.infer<typeof clinicSchema>;