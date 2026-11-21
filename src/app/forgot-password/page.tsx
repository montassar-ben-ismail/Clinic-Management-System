"use client";
import { FormEvent,useState } from "react";
import { useRouter } from "next/navigation";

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
        <main className="flex min-h-screen items-center justify-center p-6">
            <div className="w-full max-w-sm rounded-lg border p-6">
                <h1 className="mb-6 text-2xl font-bold">
                    Mot de passe oublié
                </h1>
                { !codeSent ? (
                    //si codeSent est false en affiche que le formulaire pour ajouter adresse pour recevoir le code 
                    <form onSubmit={handleSendCode} className="flex flex-col gap-4">
                        <label htmlFor="email"> Votre adresse email</label>
                        <input 
                            id="email"
                            type="email"
                            placeholder="exemple@email.com"
                            value={email}
                            onChange={(e)=>setEmail(e.target.value)}
                            className="rounded border p-2"
                            required
                        />    
                        <button
                            type="submit"
                            disabled={loading}
                            className="rounded bg-black p-2 text-white disabled:opacity-50"        
                        >{loading? "Envoi ...":"Envoyer le code à cet email"}</button>                    
                    </form>):(
                        //si codeSent est true donc il faut afficher le formulaire pour taper le code recu sur email
                        <form
                            onSubmit={handleVerifyCode}
                            className="flex flex-col gap-4"
                        >
                            <p className="text-sm text-green-600">{message}</p>
                            <label htmlFor="code">Entrer le code reçu par email</label>
                            <input
                                id="code"
                                type="text"
                                inputMode="numeric"
                                maxLength={6}
                                placeholder="Exemlpe : 123456"
                                value={code}
                                onChange={(e)=>setCode(e.target.value.replace(/\D/g, ""))}
                                className="rounded border p-2 text-center tracking-widest"
                                required
                            />
                            <button
                                type="submit"
                                disabled={loading || code.length != 6}
                                className="rounded bg-black p-2 text-white disabled:opacity-50"
                            >{loading?"Vérification ...":"vérifier le code"}</button>
                            <button
                                type="button"
                                onClick={()=>{
                                    setCodeSent(false);
                                    setCode("");
                                    setMessage("");
                                    setError("");
                                }}
                                className="text-sm text-blue-600 hover:underline"
                            >modifier l'adresse email</button>

                        </form>
                    )
                }
                {error && (
                    <p className="mt-4 text-sm text-red-600">{error}</p>
                )}

            </div>

        </main>
    )
}