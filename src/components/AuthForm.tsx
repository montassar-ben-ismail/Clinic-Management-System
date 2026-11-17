"use client";//ce composant s'exécute dans le navigateur

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";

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
    const [role,setRole]=useState< "USER" | "ADMIN" >("USER");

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
        <form onSubmit={handleSubmit} className="mx-auto mt-16 flex w-full max-w-sm flex-col gap-4 rounded-lg border p-6">
        <h1 className="text-2xl font-bold">{isRegister?"Créer un compte":"Se connecter"}</h1>
        {/* Le champ nom n'apparait qu'a linscription*/ }
        {isRegister&&(<input type="text" placeholder="Nom" value={name} onChange={(e)=>setName(e.target.value)} className="rounded border p-2" required></input>)}
        <input type="email" placeholder="exemple@email.com" value={email} onChange={(e)=>setEmail(e.target.value)} className="rounded border p-2" required></input>
        <input type="password" placeholder="mot de passe" value={password} onChange={(e)=>setPassword(e.target.value)} className="rounded border p-2"></input>
        {isRegister && (<input type="password" placeholder="confirmer le mot de passe" value={confirmPassword} onChange={(e)=> setConfirmPassword(e.target.value)} className="rounded border p-2" required></input>)}
        {isRegister && (
            <select
                value={role}
                onChange={(e)=>setRole(e.target.value as "USER" | "ADMIN")}
                className="rounded border p-2"
            >
                <option value="USER">Utilisateur</option>
                <option value="ADMIN">Administrateur</option>
            </select>
        )}
        {/*le message d'erreur n'apparait que s'il y en a un */}
        {error && <p className="text-sm text-red-600">{error}</p>}
        <button type="submit" disabled={loading} className="rounded bg-black p-2 text-white disabled:opacity-50">{loading ? "Envoi...":isRegister ? "S'inscrire" : "Se connecter"}</button>
        {!isRegister && 
            <Link 
                href="/forgot-password"
                className="text-center text-sm text-blue-600 hover:underline"
            >mot de passe oublié?
            </Link>}
        </form>
    );
}