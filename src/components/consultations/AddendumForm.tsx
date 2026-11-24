"use client";
import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import Button from "@/components/ui/Button";
import Alert from "@/components/ui/Alert";
import { TextAreaField } from "@/components/ui/Field";
import { LIMITS } from "@/lib/consultation-content";

export default function AddendumForm({ consultationId }: { consultationId: string }) {
    const router = useRouter();
    const [text, setText] = useState("");
    const [error, setError] = useState("");
    const [loading, setLoading] = useState(false);

    async function handleSubmit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (!window.confirm("Ajouter cet addendum ? Il sera définitif (non modifiable, non supprimable).")) return;
        setError("");
        setLoading(true);
        try {
            const response = await fetch(`/api/consultations/${consultationId}/addenda`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ text }),
            });
            const data = await response.json();
            if (!response.ok) {
                setError(data.error ?? "Une erreur est survenue");
                return;
            }
            setText("");
            router.refresh();
        } catch {
            setError("Impossible de contacter le serveur");
        } finally {
            setLoading(false);
        }
    }

    return (
        <form onSubmit={handleSubmit} className="flex flex-col gap-3">
            <TextAreaField id="addendum" label="Nouvel addendum" rows={3} maxLength={LIMITS.addendum}
                value={text} onChange={(e) => setText(e.target.value)} />
            {error && <Alert variant="error">{error}</Alert>}
            <div><Button type="submit" variant="secondary" disabled={loading || text.trim().length < 3}>{loading ? "Ajout..." : "Ajouter l'addendum"}</Button></div>
        </form>
    );
}
