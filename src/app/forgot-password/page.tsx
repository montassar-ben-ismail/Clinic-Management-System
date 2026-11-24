"use client";
import { FormEvent,useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import AuthShell from "@/components/ui/AuthShell";
import Button from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import Alert from "@/components/ui/Alert";

export default function ForgotPasswordPage(){
    const router = useRouter();

    const [email,setEmail]=useState("");
    const [code,setCode]=useState("");
    const [codeSent,setCodeSent]=useState(false);
    const [message,setMessage]=useState("");
    const [error,setError]=useState("")
    const [loading,setLoading]=useState(false);

    async function handleSendCode(event: FormEvent<HTMLFormElement>){
        event.preventDefault();
        setError("");
        setMessage("");
        setLoading(true);

        try{
            const response = await fetch("/api/auth/forgot-password",{
                method: "POST",
                headers:{
                    "Content-Type":"application/json",
                },
                body: JSON.stringify({email}),
            });

            const data = await response.json();

            if (!response.ok){
                setError(data.error ?? "Une erreur est survenue");
                return;
            }
            setCodeSent(true);
            setMessage("Le code a été envoye a votre adresse email");

        } catch{
            setError("Impossible de contacter le serveur");
        }finally{
            setLoading(false);
        }
    }

    async function handleVerifyCode(event:FormEvent<HTMLFormElement>){
        event.preventDefault();;
        setError("");
        setLoading(true);
        try{
            const response = await fetch("/api/auth/verify-reset-code",{
                method: "POST",
                headers:{
                    "Content-Type":"application/json",
                },
                body: JSON.stringify({
                    email,
                    code,
                }),
            });
            const data= await response.json();

            if(!response.ok){
                setError(data.error ?? "Code incorrect ou expiré");;
                return;
            }
            router.push(`/reset-password?email=${encodeURIComponent(email)}&code=${encodeURIComponent(code)}`);

        }catch{
            setError("Impossible de contacter le serveur");
        }finally{
            setLoading(false);
        }
    }


    return(
        <AuthShell
            title="Mot de passe oublié"
            subtitle={codeSent ? "Saisissez le code à 6 chiffres reçu par email." : "Nous vous enverrons un code de vérification."}
        >
            { !codeSent ? (
                //si codeSent est false en affiche que le formulaire pour ajouter adresse pour recevoir le code
                <form onSubmit={handleSendCode} className="flex flex-col gap-4">
                    <Field
                        id="email"
                        label="Votre adresse email"
                        type="email"
                        placeholder="exemple@email.com"
                        value={email}
                        onChange={(e)=>setEmail(e.target.value)}
                        required
                    />
                    <Button type="submit" fullWidth disabled={loading}>
                        {loading ? "Envoi ..." : "Envoyer le code"}
                    </Button>
                </form>
            ) : (
                //si codeSent est true donc il faut afficher le formulaire pour taper le code recu sur email
                <form onSubmit={handleVerifyCode} className="flex flex-col gap-4">
                    {message && <Alert variant="success">{message}</Alert>}
                    <Field
                        id="code"
                        label="Code reçu par email"
                        type="text"
                        inputMode="numeric"
                        maxLength={6}
                        placeholder="123456"
                        value={code}
                        onChange={(e)=>setCode(e.target.value.replace(/\D/g, ""))}
                        className="text-center text-lg font-semibold tracking-[0.5em]"
                        required
                    />
                    <Button type="submit" fullWidth disabled={loading || code.length != 6}>
                        {loading ? "Vérification ..." : "Vérifier le code"}
                    </Button>
                    <Button
                        variant="ghost"
                        onClick={()=>{
                            setCodeSent(false);
                            setCode("");
                            setMessage("");
                            setError("");
                        }}
                    >
                        Modifier l&apos;adresse email
                    </Button>
                </form>
            )}
            {error && (
                <div className="mt-4"><Alert variant="error">{error}</Alert></div>
            )}
            <Link href="/login" className="mt-6 block text-center text-sm font-medium text-muted hover:text-brand-600">
                ← Retour à la connexion
            </Link>
        </AuthShell>
    )
}
