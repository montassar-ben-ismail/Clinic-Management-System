"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import Button from "@/components/ui/Button";
import Alert from "@/components/ui/Alert";

//ouvre (ou crée en brouillon) le compte rendu du rendez-vous, puis y va
export default function OpenConsultationButton({ appointmentId, label }: { appointmentId: string; label: string }) {
    const router = useRouter();
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");

    async function handleOpen() {
        setError("");
        setLoading(true);
        try {
            const response = await fetch(`/api/appointments/${appointmentId}/consultation`, { method: "POST" });
            const data = await response.json();
            if (!response.ok) {
                setError(data.error ?? "Une erreur est survenue");
                return;
            }
            router.push(`/consultations/${data.id}`);
        } catch {
            setError("Impossible de contacter le serveur");
        } finally {
            setLoading(false);
        }
    }

    return (
        <div className="flex flex-col gap-2">
            <Button onClick={handleOpen} disabled={loading}>{loading ? "Ouverture..." : label}</Button>
            {error && <Alert variant="error">{error}</Alert>}
        </div>
    );
}
