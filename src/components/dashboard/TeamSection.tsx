"use client";
import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import Button from "@/components/ui/Button";
import { Field, SelectField } from "@/components/ui/Field";
import Alert from "@/components/ui/Alert";
import { ROLES, ROLE_LABELS, type RoleName } from "@/lib/permissions";

type Member = { id: string; name: string | null; email: string; role: RoleName };
type PendingInvitation = { id: string; email: string; role: RoleName; expiresAt: string };

type TeamSectionProps = {
    currentUserId: string;
    members: Member[];
    invitations: PendingInvitation[];
    //true si l'utilisateur a la permission team:write (admin)
    canManage: boolean;
};

const roleOptions = ROLES.map((role) => (
    <option key={role} value={role}>{ROLE_LABELS[role]}</option>
));

export default function TeamSection({ currentUserId, members, invitations, canManage }: TeamSectionProps) {
    const router = useRouter();
    const [email, setEmail] = useState("");
    const [role, setRole] = useState<RoleName>("SECRETARY");
    const [error, setError] = useState("");
    const [message, setMessage] = useState("");
    const [loading, setLoading] = useState(false);

    async function call(url: string, method: string, body?: unknown) {
        setError("");
        setMessage("");
        try {
            const response = await fetch(url, {
                method,
                headers: { "Content-Type": "application/json" },
                body: body ? JSON.stringify(body) : undefined,
            });
            const data = await response.json();
            if (!response.ok) {
                setError(data.error ?? "Une erreur est survenue");
                return false;
            }
            router.refresh();
            return true;
        } catch {
            setError("Impossible de contacter le serveur");
            return false;
        }
    }

    async function handleInvite(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        setLoading(true);
        const ok = await call("/api/invitations", "POST", { email, role });
        setLoading(false);
        if (ok) {
            setMessage(`Invitation envoyée à ${email}`);
            setEmail("");
        }
    }

    return (
        <div className="flex flex-col gap-6">
            {canManage && (
                <form onSubmit={handleInvite} className="grid gap-4 sm:grid-cols-[1fr_12rem_auto] sm:items-end">
                    <Field id="invite-email" label="Inviter par email" type="email"
                        placeholder="collegue@exemple.com" value={email}
                        onChange={(e) => setEmail(e.target.value)} required />
                    <SelectField id="invite-role" label="Rôle" value={role}
                        onChange={(e) => setRole(e.target.value as RoleName)}>
                        {roleOptions}
                    </SelectField>
                    <Button type="submit" disabled={loading}>
                        {loading ? "Envoi..." : "Inviter"}
                    </Button>
                </form>
            )}
            {error && <Alert variant="error">{error}</Alert>}
            {message && <Alert variant="success">{message}</Alert>}

            <div>
                <h3 className="mb-2 text-sm font-semibold text-muted">Membres ({members.length})</h3>
                <ul className="divide-y divide-border rounded-control border border-border">
                    {members.map((member) => (
                        <li key={member.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                            <div className="min-w-0">
                                <p className="truncate text-sm font-medium">
                                    {member.name ?? member.email}
                                    {member.id === currentUserId && <span className="ml-2 text-xs text-muted">(vous)</span>}
                                </p>
                                <p className="truncate text-xs text-muted">{member.email}</p>
                            </div>
                            {canManage && member.id !== currentUserId ? (
                                <select
                                    aria-label={`Rôle de ${member.email}`}
                                    value={member.role}
                                    onChange={(e) => call(`/api/team/${member.id}`, "PATCH", { role: e.target.value })}
                                    className="rounded-control border border-border bg-surface px-3 py-1.5 text-sm"
                                >
                                    {roleOptions}
                                </select>
                            ) : (
                                <span className="rounded-full bg-brand-100 px-3 py-1 text-xs font-semibold text-brand-800">
                                    {ROLE_LABELS[member.role]}
                                </span>
                            )}
                        </li>
                    ))}
                </ul>
            </div>

            {invitations.length > 0 && (
                <div>
                    <h3 className="mb-2 text-sm font-semibold text-muted">Invitations en attente ({invitations.length})</h3>
                    <ul className="divide-y divide-border rounded-control border border-border">
                        {invitations.map((invitation) => (
                            <li key={invitation.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                                <div className="min-w-0">
                                    <p className="truncate text-sm font-medium">{invitation.email}</p>
                                    <p className="text-xs text-muted">
                                        {ROLE_LABELS[invitation.role]} · expire le{" "}
                                        {new Date(invitation.expiresAt).toLocaleDateString("fr-FR")}
                                    </p>
                                </div>
                                {canManage && (
                                    <Button variant="danger" onClick={() => call(`/api/invitations/${invitation.id}`, "DELETE")}>
                                        Révoquer
                                    </Button>
                                )}
                            </li>
                        ))}
                    </ul>
                </div>
            )}
        </div>
    );
}
