"use client";//ce composant s'exécute dans le navigateur

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import AuthShell from "@/components/ui/AuthShell";
import Button from "@/components/ui/Button";
import { Field, SelectField } from "@/components/ui/Field";
import Alert from "@/components/ui/Alert";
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
    const [role,setRole]=useState< "ADMIN" | "PRACTITIONER" | "SECRETARY" >("SECRETARY");

    //le message d'erreur a afficher (vide = aucune erreur)
    const [error , setError] = useState("");

    // "true" pendant l'envoi , pour desactiver le boutton
    const [loading,setLoading] = useState(false);
    const isRegister = mode ==="register";

    //double authentification (TOTP) : étape affichée après un mot de passe correct
    const [mfaRequired,setMfaRequired]=useState(false);
    const [setupRequired,setSetupRequired]=useState(false);
    const [mfaCode,setMfaCode]=useState("");
    const [totpUri,setTotpUri]=useState("");
    const [totpSecret,setTotpSecret]=useState("");
    const [qrCodeUrl,setQrCodeUrl]=useState("");

    useEffect(()=>{
        if(!totpUri){
            return;
        }
        let cancelled=false;
        QRCode.toDataURL(totpUri,{width:220,margin:2})
            .then((url)=>{ if(!cancelled) setQrCodeUrl(url); })
            .catch(()=>{ if(!cancelled) setError("Impossible de générer le QR code"); });
        return ()=>{ cancelled=true; };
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
        //mot de passe correct mais double authentification exigée : on affiche l’étape du code
        if(data.mfaRequired){
            setMfaRequired(true);
            setSetupRequired(Boolean(data.setupRequired));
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
    async function setupTotp(){
        setError("");
        setLoading(true);
        try{
            const response=await fetch("/api/auth/mfa/setup",{method:"POST"});
            const data=await response.json();
            if(!response.ok){
                setError(data.error??"Configuration impossible");
                return;
            }
            setTotpUri(data.uri);
            setTotpSecret(data.secret);
        }catch{
            setError("Impossible de contacter le serveur");
        }finally{
            setLoading(false);
        }
    }

    async function verifyMfa(event: React.FormEvent<HTMLFormElement>){
        event.preventDefault();
        setError("");
        setLoading(true);
        try{
            const response=await fetch("/api/auth/mfa/verify",{
                method:"POST",
                headers:{"Content-Type":"application/json"},
                body:JSON.stringify({code:mfaCode}),
            });
            const data=await response.json();
            if(!response.ok){
                setError(data.error??"Code incorrect");
                return;
            }
            router.push("/dashboard");
            router.refresh();
        }catch{
            setError("Impossible de contacter le serveur");
        }finally{
            setLoading(false);
        }
    }

    if(mfaRequired){
        const showCodeField=!setupRequired || Boolean(totpUri);
        return(
            <AuthShell
                title="Vérification en deux étapes"
                subtitle={setupRequired ? "Configurez votre application d’authentification pour sécuriser votre compte." : "Saisissez le code de votre application d’authentification."}
            >
                <div className="flex flex-col gap-4">
                    {setupRequired && !totpUri && (
                        <Button type="button" fullWidth onClick={setupTotp} disabled={loading}>
                            {loading ? "Préparation..." : "Configurer l’application d’authentification"}
                        </Button>
                    )}
                    {totpUri && (
                        <div className="flex flex-col items-center gap-3">
                            <p className="text-sm text-muted">Scannez ce QR code avec Google Authenticator, Microsoft Authenticator ou une application équivalente.</p>
                            {qrCodeUrl && (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img src={qrCodeUrl} alt="QR code à scanner avec votre application d’authentification" width={220} height={220} className="rounded-control border border-border bg-white" />
                            )}
                            <p className="text-xs text-muted">Si le scan ne fonctionne pas, saisissez cette clé manuellement :</p>
                            <p className="w-full break-all rounded-control bg-surface-muted p-2 text-center font-mono text-xs">{totpSecret}</p>
                        </div>
                    )}
                    {showCodeField && (
                        <form onSubmit={verifyMfa} className="flex flex-col gap-4">
                            <Field
                                id="mfaCode" label="Code à 6 chiffres" type="text" inputMode="numeric" autoComplete="one-time-code"
                                placeholder="123456" maxLength={6} value={mfaCode}
                                onChange={(e)=>setMfaCode(e.target.value.replace(/D/g,""))} required
                            />
                            {error && <Alert variant="error">{error}</Alert>}
                            <Button type="submit" fullWidth disabled={loading || mfaCode.length!==6}>
                                {loading ? "Vérification..." : "Vérifier le code"}
                            </Button>
                        </form>
                    )}
                    {!showCodeField && error && <Alert variant="error">{error}</Alert>}
                </div>
            </AuthShell>
        );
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
