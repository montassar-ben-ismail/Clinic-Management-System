"use client";
import { FormEvent,useState } from "react";
import { useRouter } from "next/navigation";
import AuthShell from "@/components/ui/AuthShell";
import Button from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import Alert from "@/components/ui/Alert";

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
        <AuthShell
            title="Nouveau mot de passe"
            subtitle="Choisissez un mot de passe d'au moins 8 caractères."
        >
            <form onSubmit={handleSubmit} className="flex flex-col gap-4">
                <Field
                    id="newPassword"
                    label="Nouveau mot de passe"
                    type="password"
                    value={newPassword}
                    onChange={(e)=>setNewPassword(e.target.value)}
                    minLength={8}
                    required
                />
                <Field
                    id="confirmNewPassword"
                    label="Confirmer le nouveau mot de passe"
                    type="password"
                    value={confirmNewPassword}
                    onChange={(e)=>setConfirmNewPassword(e.target.value)}
                    minLength={8}
                    required
                />
                { message && <Alert variant="success">{message}</Alert> }
                { error && <Alert variant="error">{error}</Alert> }
                <Button type="submit" fullWidth disabled={loading}>
                    { loading ? "Modification ..." : "Modifier le mot de passe" }
                </Button>
            </form>
        </AuthShell>
    );
}
