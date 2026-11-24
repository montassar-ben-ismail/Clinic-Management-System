"use client";//ce composant s'exécute dans le navigateur

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import AuthShell from "@/components/ui/AuthShell";
import Button from "@/components/ui/Button";
import { Field, SelectField } from "@/components/ui/Field";
import Alert from "@/components/ui/Alert";

//le composant recoit une propriété "mode" : "login" ou "register"
type AuthFormProps={
    mode: "login" | "register";
};

export default function AuthForm({mode}:AuthFormProps){
    const router=useRouter();//sert a changer de page par le code

    //les valeurs tapées dans les champs
    const [name ,setName] = useState("");
    const [email,setEmail] = useState("");
    const [password,setPassword] = useState("");
    const [confirmPassword,setConfirmPassword] = useState("");
    const [role,setRole]=useState< "ADMIN" | "PRACTITIONER" | "SECRETARY" >("SECRETARY");

    //le message d'erreur a afficher (vide = aucune erreur)
    const [error , setError] = useState("");

    // "true" pendant l'envoi , pour desactiver le boutton
    const [loading,setLoading] = useState(false);
    const isRegister = mode ==="register";

    //s'exécute quand on clique sur le boutton du formulaire
    async function handleSubmit(event: React.FormEvent<HTMLFormElement>){
        event.preventDefault();//empeche le rechargement de la page
        setError("");
        setLoading(true);
        try{
        //on envoie les données a la bonne route API
        const response = await fetch(`/api/auth/${mode}`,
            {
                method:"POST",
                headers:{"Content-Type": "application/json"},
                //le nom n'est envoyer qu'a l'inscription
                body: JSON.stringify(
                    isRegister? {name,email,password,confirmPassword,role} : {email,password}
                ),
            });
        const data=await response.json();
        //si la reponse n'est pas un succés , on affiche le message du serveur
        if( !response.ok){
            setError(data.error??"Une erreur est survenue");
            return;
        }
        //succées : le cookie est deja posé par le serveur
        //on va sur le dashboard
        router.push("/dashboard");
        router.refresh();
        }catch{
            setError("Impossible de contacter le serveur");

        }finally{
            setLoading(false);//on réactive le boutton dans tous les cas
        }

    }
    return(
        <AuthShell
            title={isRegister ? "Créer un compte" : "Bon retour parmi nous"}
            subtitle={isRegister ? "Ajoutez un nouveau membre à l'équipe." : "Connectez-vous pour accéder à votre espace."}
        >
            <form onSubmit={handleSubmit} className="flex flex-col gap-4">
                {/* Le champ nom n'apparait qu'a linscription*/ }
                {isRegister && (<Field id="name" label="Nom" type="text" placeholder="Nom complet" value={name} onChange={(e)=>setName(e.target.value)} required />)}
                <Field id="email" label="Adresse email" type="email" placeholder="exemple@email.com" value={email} onChange={(e)=>setEmail(e.target.value)} required />
                <Field id="password" label="Mot de passe" type="password" placeholder="••••••••" value={password} onChange={(e)=>setPassword(e.target.value)} required />
                {isRegister && (<Field id="confirmPassword" label="Confirmer le mot de passe" type="password" placeholder="••••••••" value={confirmPassword} onChange={(e)=> setConfirmPassword(e.target.value)} required />)}
                {isRegister && (
                    <SelectField
                        id="role"
                        label="Rôle"
                        value={role}
                        onChange={(e)=>setRole(e.target.value as "ADMIN" | "PRACTITIONER" | "SECRETARY")}
                    >
                        <option value="SECRETARY">Secrétaire</option>
                        <option value="PRACTITIONER">Praticien</option>
                        <option value="ADMIN">Administrateur</option>
                    </SelectField>
                )}
                {/*le message d'erreur n'apparait que s'il y en a un */}
                {error && <Alert variant="error">{error}</Alert>}
                <Button type="submit" fullWidth disabled={loading}>
                    {loading ? "Envoi..." : isRegister ? "S'inscrire" : "Se connecter"}
                </Button>
                {!isRegister && (
                    <Link
                        href="/forgot-password"
                        className="text-center text-sm font-medium text-brand-600 hover:underline"
                    >
                        Mot de passe oublié ?
                    </Link>
                )}
            </form>
        </AuthShell>
    );
}
