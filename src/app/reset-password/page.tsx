"use client";
import { FormEvent,useState } from "react";
import { useRouter } from "next/navigation";

export default function ResetPasswordPage(){
    const router = useRouter();

    const [newPassword,setNewPassword]=useState("");
    const [confirmNewPassword,setConfirmNewPassword]=useState("");
    const [error,setError]=useState("");
    const [message,setMessage]=useState("");
    const [loading,setLoading]=useState(false);

    async function handleSubmit(event: FormEvent<HTMLFormElement>){
        event.preventDefault();
        setError("");
        setMessage("");
        setLoading(true);


        try{
            const response= await fetch("/api/auth/reset-password",{
                method :"POST",
                headers:{
                    "Content-Type":"application/json",
                },
                body: JSON.stringify({newPassword,confirmNewPassword})
            });

            const data = await response.json();
            if (!response.ok){
                setError(data.error ?? "Impossible de réinitialiser le mot de passe");
                return;
            }
            setMessage(data.message);
            setNewPassword("");
            setConfirmNewPassword("");

            //redirection vers la page login
            setTimeout( () => { router.push("/login") } , 1500)


        } catch {
            setError("Impossible de contacter le serveur");
        } finally {
            setLoading(false);
        }
    }

    return (
        <main className="flex min-h-screen items-center justify-center p-6">
            <div className="w-full max-w-sm rounded-lg border p-6">
                <h1 className="mb-6 text-2xl font-bold">Réinitialiser le mot de passe</h1>
                <form onSubmit={handleSubmit} className="flex flex-col gap-4">
                    <label htmlFor="newPassword">Nouveau mot de passe</label>
                    <input
                        id="newPassword"
                        type="password"
                        value={newPassword}
                        onChange={(e)=>setNewPassword(e.target.value)}
                        className="rounded border p-2"
                        minLength={8}
                        required
                    />
                    <label htmlFor="confirmNewPassword">Confirmer le nouveau mot de passe</label>
                    <input
                        id="confirmNewPassword"
                        type="password"
                        value={confirmNewPassword}
                        onChange={(e)=>setConfirmNewPassword(e.target.value)}
                        className="rounded border p-2"
                        minLength={8}
                        required
                    />
                    <button
                        type="submit"
                        disabled={loading}
                        className="rounded bg-black p-2 text-white disabled:opacity-50"
                    >
                        { loading ? "Modification ..." : "Modifier le mot de passe" }
                    </button>
                </form>
                { message && <p className="mt-4 text-sm text-green-600">{message}</p>}
                { error && <p className="mt-4 text-sm text-red-600">{error}</p> }

            </div>

        </main>
    );
}
