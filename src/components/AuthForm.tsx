"use client";//ce composant s'exécute dans le navigateur

import { useState,useEffect } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import * as QRCode from "qrcode";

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

    const [mfaRequired,setMfaRequired]=useState(false);
    const [setupRequired,setSetupRequired]=useState(false);
    const [mfaCode,setMfaCode]=useState("");
    const [totpUri,setTotpUri]=useState("");
    const [totpSecret,setTotpSecret]=useState("");
    const [qrCodeUrl,setQrCodeUrl]=useState("");

    const isRegister = mode ==="register";

    useEffect(()=>{
        if(!totpUri){
            setQrCodeUrl("");
            return;
        }
        QRCode.toDataURL(totpUri,{
            width:220,
            margin:2
        }).then((url)=>{
            setQrCodeUrl(url);
        }).catch(()=>setError("Impossible de générer le QR code"));
    },[totpUri]);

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

        if(data.mfaRequired){
            setMfaRequired(true);
            setSetupRequired(data.setupRequired);
            return;
        }

        //succées : le cookie est deja posé par le serveur
        //on va sur le dashboard
        if (data.user.role === "ADMIN") {

            router.push("/dashboard");

        } else {

            router.push("/dashboard-user");
            
        }
        router.refresh();
        }catch{
            setError("Impossible de contacter le serveur");

        }finally{
            setLoading(false);//on réactive le boutton dans tous les cas
        }
    
    }
    async function setupTotp(){
        setError("");
        setLoading(true);
        try{
            const response= await fetch("/api/auth/mfa/setup",{method:"POST"});
            const data=await response.json();
            if(!response.ok){
                setError(data.error??"configuration TOTP impossible");
                return;
            }
            setTotpUri(data.uri);
            setTotpSecret(data.secret);
        }catch{
            setError("Impossible de contacter le serveur");
        } finally {
            setLoading(false);
        }
    }

    async function verifyMfa(){
        setError("");
        setLoading(true);
        try{
            const response=await fetch("/api/auth/mfa/verify",{
                method:"POST",
                headers:{
                    "Content-Type":"application/json"
                },
                body:JSON.stringify({
                    code:mfaCode
                })
            });
            const data=await response.json();
            if(!response.ok){
                setError(data.error??"Code TOTP incorrect");
                return;
            }
            if(data.user.role==="ADMIN"){
                //redirection vers dashboard admin
                router.push("/dashboard");
            }else{
                //redirection vers dashboard user
                router.push("/dashboard-user")
            }
            router.refresh();
        }catch{
            setError("Impossible de contacter le serveur");
        }finally{
            setLoading(false);
        }
    }

    if (mfaRequired) {
    return (
        <div className="mx-auto mt-16 flex w-full max-w-sm flex-col gap-4 rounded-lg border p-6">
            <h1 className="text-2xl font-bold">
                Vérification MFA
            </h1>

            {setupRequired && !totpUri && (
                <>
                    <p>
                        Vous devez configurer votre application
                        d’authentification.
                    </p>

                    <button
                        type="button"
                        onClick={setupTotp}
                        disabled={loading}
                        className="rounded bg-black p-2 text-white disabled:opacity-50"
                    >
                        Configurer le TOTP
                    </button>
                </>
            )}

            {totpUri && (
             <>
                <p> Scannez ce QR Code avec Google Authenticator.</p>

             {qrCodeUrl && (
                    <img
                        src={qrCodeUrl}
                        alt="QR Code TOTP"
                        className="mx-auto h-56 w-56"
                    />
            )}

            <p className="text-sm">
            Si le scan ne fonctionne pas, utilisez la clé manuelle :
        </p>

        <p className="break-all rounded bg-gray-100 p-2 text-xs">
            {totpSecret}
        </p>
    </>
)}

            {(!setupRequired || totpUri) && (
                <>
                    <input
                        type="text"
                        inputMode="numeric"
                        maxLength={6}
                        placeholder="Code à 6 chiffres"
                        value={mfaCode}
                        onChange={(event) =>
                            setMfaCode(event.target.value)
                        }
                        className="rounded border p-2"
                    />

                    <button
                        type="button"
                        onClick={verifyMfa}
                        disabled={loading}
                        className="rounded bg-black p-2 text-white disabled:opacity-50"
                    >
                        Vérifier le code
                    </button>
                </>
            )}

            {error && (
                <p className="text-sm text-red-600">
                    {error}
                </p>
            )}
        </div>
    );
}
    return(
        <form onSubmit={handleSubmit} className="mx-auto mt-16 flex w-full max-w-sm flex-col gap-4 rounded-lg border p-6">
        <h1 className="text-2xl font-bold">{isRegister?"Créer un compte":"Se connecter"}</h1>
        {/* Le champ nom n'apparait qu'a linscription*/ }
        {isRegister&&(<input type="text" placeholder="Nom" value={name} onChange={(e)=>setName(e.target.value)} className="rounded border p-2" required></input>)}
        <input type="email" placeholder="exemple@email.com" value={email} onChange={(e)=>setEmail(e.target.value)} className="rounded border p-2" required></input>
        <input type="password" placeholder="mot de passe" value={password} onChange={(e)=>setPassword(e.target.value)} className="rounded border p-2" required></input>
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