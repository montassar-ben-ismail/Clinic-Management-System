"use client";
import { FormEvent, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Button from "@/components/ui/Button";
import { Field, SelectField, TextAreaField } from "@/components/ui/Field";
import Alert from "@/components/ui/Alert";

export type PatientValues = {
    firstName: string;
    lastName: string;
    birthDate: string; //AAAA-MM-JJ
    sex: string;
    email: string;
    phone: string;
    address: string;
    postalCode: string;
    city: string;
    emergencyContactName: string;
    emergencyContactPhone: string;
    emergencyContactRelation: string;
    tags: string; //séparées par des virgules
    notes: string;
};

export const EMPTY_PATIENT: PatientValues = {
    firstName: "", lastName: "", birthDate: "", sex: "", email: "", phone: "",
    address: "", postalCode: "", city: "", emergencyContactName: "",
    emergencyContactPhone: "", emergencyContactRelation: "", tags: "", notes: "",
};

type Duplicate = {
    id: string;
    firstName: string;
    lastName: string;
    birthDate: string | null;
    archived: boolean;
    reasons: string[];
};

type PatientFormProps = {
    mode: "create" | "edit";
    patientId?: string;
    initial?: PatientValues;
    canEdit: boolean;
};

export default function PatientForm({ mode, patientId, initial, canEdit }: PatientFormProps) {
    const router = useRouter();
    const [values, setValues] = useState<PatientValues>(initial ?? EMPTY_PATIENT);
    const [error, setError] = useState("");
    const [message, setMessage] = useState("");
    const [duplicates, setDuplicates] = useState<Duplicate[]>([]);
    const [loading, setLoading] = useState(false);

    function set(key: keyof PatientValues, value: string) {
        setValues((current) => ({ ...current, [key]: value }));
    }

    async function submit(force: boolean) {
        setError("");
        setMessage("");
        setLoading(true);
        try {
            const response = await fetch(mode === "create" ? "/api/patients" : `/api/patients/${patientId}`, {
                method: mode === "create" ? "POST" : "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    ...values,
                    tags: values.tags.split(",").map((t) => t.trim()).filter(Boolean),
                    force,
                }),
            });
            const data = await response.json();
            if (response.status === 409 && data.duplicates) {
                setDuplicates(data.duplicates);
                return;
            }
            if (!response.ok) {
                setError(data.error ?? "Une erreur est survenue");
                return;
            }
            setDuplicates([]);
            if (mode === "create") {
                router.push(`/patients/${data.patient.id}`);
            } else {
                setMessage("Modifications enregistrées");
            }
            router.refresh();
        } catch {
            setError("Impossible de contacter le serveur");
        } finally {
            setLoading(false);
        }
    }

    function handleSubmit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        submit(false);
    }

    const f = (key: keyof PatientValues) => ({
        value: values[key],
        onChange: (e: { target: { value: string } }) => set(key, e.target.value),
        disabled: !canEdit,
    });

    return (
        <form onSubmit={handleSubmit} className="flex flex-col gap-8">
            <fieldset className="grid gap-4 sm:grid-cols-2" disabled={!canEdit}>
                <legend className="mb-3 text-sm font-semibold text-muted">Identité</legend>
                <Field id="firstName" label="Prénom" required maxLength={80} {...f("firstName")} />
                <Field id="lastName" label="Nom" required maxLength={80} {...f("lastName")} />
                <Field id="birthDate" label="Date de naissance" type="date" {...f("birthDate")} />
                <SelectField id="sex" label="Sexe" {...f("sex")}>
                    <option value="">Non renseigné</option>
                    <option value="FEMALE">Femme</option>
                    <option value="MALE">Homme</option>
                    <option value="OTHER">Autre</option>
                </SelectField>
            </fieldset>

            <fieldset className="grid gap-4 sm:grid-cols-2" disabled={!canEdit}>
                <legend className="mb-3 text-sm font-semibold text-muted">Coordonnées</legend>
                <Field id="email" label="Email" type="email" {...f("email")} />
                <Field id="phone" label="Téléphone" type="tel" placeholder="+33 6 12 34 56 78" {...f("phone")} />
                <div className="sm:col-span-2"><Field id="address" label="Adresse" {...f("address")} /></div>
                <Field id="postalCode" label="Code postal" {...f("postalCode")} />
                <Field id="city" label="Ville" {...f("city")} />
            </fieldset>

            <fieldset className="grid gap-4 sm:grid-cols-3" disabled={!canEdit}>
                <legend className="mb-3 text-sm font-semibold text-muted">Personne à prévenir en cas d&apos;urgence</legend>
                <Field id="emergencyContactName" label="Nom" {...f("emergencyContactName")} />
                <Field id="emergencyContactPhone" label="Téléphone" type="tel" {...f("emergencyContactPhone")} />
                <Field id="emergencyContactRelation" label="Lien (conjoint, parent…)" {...f("emergencyContactRelation")} />
            </fieldset>

            <fieldset className="grid gap-4" disabled={!canEdit}>
                <legend className="mb-3 text-sm font-semibold text-muted">Organisation</legend>
                <Field id="tags" label="Étiquettes (séparées par des virgules)" placeholder="diabète, prioritaire" {...f("tags")} />
                <TextAreaField
                    id="notes"
                    label="Notes administratives"
                    maxLength={2000}
                    {...f("notes")}
                />
                <p className="-mt-2 text-xs text-muted">
                    Notes administratives uniquement : n&apos;écrivez ici aucune information médicale.
                </p>
            </fieldset>

            {duplicates.length > 0 && (
                <div role="alert" className="rounded-control border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-200">
                    <p className="font-semibold">Des patients similaires existent déjà :</p>
                    <ul className="mt-2 list-disc pl-5">
                        {duplicates.map((d) => (
                            <li key={d.id}>
                                <Link href={`/patients/${d.id}`} className="font-medium underline" target="_blank">
                                    {d.lastName.toUpperCase()} {d.firstName}
                                </Link>
                                {d.archived ? " (archivé)" : ""} — {d.reasons.join(", ")}
                            </li>
                        ))}
                    </ul>
                    <div className="mt-3 flex flex-wrap gap-3">
                        <Button variant="secondary" disabled={loading} onClick={() => submit(true)}>
                            {mode === "create" ? "Créer quand même" : "Enregistrer quand même"}
                        </Button>
                        <Button variant="ghost" onClick={() => setDuplicates([])}>Corriger la fiche</Button>
                    </div>
                </div>
            )}
            {error && <Alert variant="error">{error}</Alert>}
            {message && <Alert variant="success">{message}</Alert>}

            {canEdit && (
                <div>
                    <Button type="submit" disabled={loading}>
                        {loading ? "Enregistrement..." : mode === "create" ? "Créer le patient" : "Enregistrer"}
                    </Button>
                </div>
            )}
        </form>
    );
}
