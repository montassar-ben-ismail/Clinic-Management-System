"use client";
import { useState } from "react";
import Button from "@/components/ui/Button";
import Alert from "@/components/ui/Alert";

//la confirmation est un POST déclenché par ce bouton (jamais par la simple ouverture du lien)
export default function ConfirmBookingButton({ token }: { token: string }) {
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");
    const [done, setDone] = useState("");

    async function handleConfirm() {
        setError("");
        setLoading(true);
        try {
            const response = await fetch("/api/public/confirm", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ token }),
            });
            const data = await response.json();
            if (!response.ok) {
                setError(data.error ?? "Une erreur est survenue");
                return;
            }
            setDone(data.message);
        } catch {
            setError("Impossible de contacter le serveur");
        } finally {
            setLoading(false);
        }
    }

    if (done) return <Alert variant="success">{done}</Alert>;
    return (
        <div className="flex flex-col gap-4">
            {error && <Alert variant="error">{error}</Alert>}
            <Button fullWidth onClick={handleConfirm} disabled={loading}>
                {loading ? "Confirmation..." : "Confirmer ma demande"}
            </Button>
        </div>
    );
}
