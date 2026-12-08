"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import Button from "@/components/ui/Button";
import Alert from "@/components/ui/Alert";

export default function ArchiveButton({ patientId, archived }: { patientId: string; archived: boolean }) {
    const router = useRouter();
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");

    async function handleClick() {
        if (!archived && !window.confirm("Archiver ce patient ? Sa fiche sera masquée des listes mais conservée.")) {
            return;
        }
        setError("");
        setLoading(true);
        try {
            const response = await fetch(`/api/patients/${patientId}/archive`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ archived: !archived }),
            });
            if (!response.ok) {
                const data = await response.json().catch(() => ({}));
                setError(data.error ?? "Une erreur est survenue");
                return;
            }
            router.refresh();
        } catch {
            setError("Impossible de contacter le serveur");
        } finally {
            setLoading(false);
        }
    }

    return (
        <div className="flex flex-col gap-2">
            <Button variant={archived ? "secondary" : "danger"} onClick={handleClick} disabled={loading}>
                {loading ? "Un instant..." : archived ? "Réactiver le patient" : "Archiver le patient"}
            </Button>
            {error && <Alert variant="error">{error}</Alert>}
        </div>
    );
}
