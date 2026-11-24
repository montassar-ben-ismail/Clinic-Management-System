"use client";
import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import Button from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import Alert from "@/components/ui/Alert";

export default function AcceptInvitationForm({ token }: { token: string }) {
    const router = useRouter();
    const [name, setName] = useState("");
    const [password, setPassword] = useState("");
    const [confirmPassword, setConfirmPassword] = useState("");
    const [error, setError] = useState("");
    const [loading, setLoading] = useState(false);

    async function handleSubmit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        setError("");
        setLoading(true);
        try {
            const response = await fetch("/api/invitations/accept", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ token, name, password, confirmPassword }),
            });
            const data = await response.json();
            if (!response.ok) {
                setError(data.error ?? "Une erreur est survenue");
                return;
            }
            //le compte est créé et la session ouverte par le serveur
            router.push("/dashboard");
            router.refresh();
        } catch {
            setError("Impossible de contacter le serveur");
        } finally {
            setLoading(false);
        }
    }

    return (
        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
            <Field id="name" label="Nom" placeholder="Nom complet" value={name}
                onChange={(e) => setName(e.target.value)} required />
            <Field id="password" label="Mot de passe" type="password" value={password}
                onChange={(e) => setPassword(e.target.value)} minLength={8} maxLength={72} required />
            <Field id="confirmPassword" label="Confirmer le mot de passe" type="password"
                value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)}
                minLength={8} maxLength={72} required />
            {error && <Alert variant="error">{error}</Alert>}
            <Button type="submit" fullWidth disabled={loading}>
                {loading ? "Création..." : "Créer mon compte"}
            </Button>
        </form>
    );
}
