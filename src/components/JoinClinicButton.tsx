"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import Button from "@/components/ui/Button";
import Alert from "@/components/ui/Alert";

//pour un compte DÉJÀ existant et connecté : rejoindre le cabinet en un clic
export default function JoinClinicButton({ token }: { token: string }) {
    const router = useRouter();
    const [error, setError] = useState("");
    const [loading, setLoading] = useState(false);

    async function handleJoin() {
        setError("");
        setLoading(true);
        try {
            const response = await fetch("/api/invitations/accept", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ token }),
            });
            const data = await response.json();
            if (!response.ok) {
                setError(data.error ?? "Une erreur est survenue");
                return;
            }
            router.push("/dashboard");
            router.refresh();
        } catch {
            setError("Impossible de contacter le serveur");
        } finally {
            setLoading(false);
        }
    }

    return (
        <div className="flex flex-col gap-4">
            {error && <Alert variant="error">{error}</Alert>}
            <Button fullWidth onClick={handleJoin} disabled={loading}>
                {loading ? "Un instant..." : "Rejoindre le cabinet"}
            </Button>
        </div>
    );
}
