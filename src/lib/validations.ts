//on importe Zod , l'outil qui vérifie les données
import { z } from "zod"

const role=z.enum(["USER","ADMIN"])
//Règles pour l'inscription : un nom, un email et un mot de passe et le role
export const registerSchema = z.object({
    //le nom : au moins 2 caractères
    name: z.string().min(2,"le nom doit contenir au moins deux caractères"),
    //email doit avoir la forme d'une adresse mail valide
    email: z.string().email("Adresse email invalide"),
    //le mot de passe  : au moins 8 caractères
    password: z.string().min(8,"Le mot de passe doit contenir au moins 8 caractères"),
    //
    confirmPassword: z.string().min(8,"La confirmation est obligatoire"),
    //
    role: role.default("USER")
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

//on fabrique les types TypeScript a partir des règles ci-dessus
//pour que l'éditeur sache a quoi ressemble les données valides
export type RegisterInput=z.infer<typeof registerSchema>;
export type LoginInput=z.infer<typeof loginSchema>;