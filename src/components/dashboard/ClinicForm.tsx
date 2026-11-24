"use client";
import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import Button from "@/components/ui/Button";
import { Field, SelectField } from "@/components/ui/Field";
import Alert from "@/components/ui/Alert";

type ClinicValues = {
    name: string;
    address: string;
    phone: string;
    specialty: string;
    timezone: string;
};

//fuseaux proposés (l'agenda convertit les horaires locales du cabinet dans ce fuseau)
const TIMEZONES = [
    ["Europe/Paris", "France (Paris)"],
    ["Europe/Brussels", "Belgique (Bruxelles)"],
    ["Europe/Zurich", "Suisse (Zurich)"],
    ["Europe/Luxembourg", "Luxembourg"],
    ["Africa/Tunis", "Tunisie (Tunis)"],
    ["Africa/Algiers", "Algérie (Alger)"],
    ["Africa/Casablanca", "Maroc (Casablanca)"],
    ["America/Montreal", "Canada (Montréal)"],
    ["Indian/Reunion", "La Réunion"],
    ["America/Martinique", "Antilles (Martinique)"],
];

type ClinicFormProps = {
    //"create" : l'admin n'a pas encore de cabinet ; "edit" : il modifie le sien
    mode: "create" | "edit";
    initial?: ClinicValues;
    //false = lecture seule (praticien / secrétaire)
    canEdit: boolean;
};

export default function ClinicForm({ mode, initial, canEdit }: ClinicFormProps) {
    const router = useRouter();
    const [values, setValues] = useState<ClinicValues>(
        initial ?? { name: "", address: "", phone: "", specialty: "", timezone: "Europe/Paris" }
    );
    const [error, setError] = useState("");
    const [message, setMessage] = useState("");
    const [loading, setLoading] = useState(false);

    function update(key: keyof ClinicValues, value: string) {
        setValues((current) => ({ ...current, [key]: value }));
    }

    async function handleSubmit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        setError("");
        setMessage("");
        setLoading(true);
        try {
            const response = await fetch("/api/clinic", {
                method: mode === "create" ? "POST" : "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(values),
            });
            const data = await response.json();
            if (!response.ok) {
                setError(data.error ?? "Une erreur est survenue");
                return;
            }
            setMessage(mode === "create" ? "Cabinet créé" : "Modifications enregistrées");
            router.refresh();
        } catch {
            setError("Impossible de contacter le serveur");
        } finally {
            setLoading(false);
        }
    }

    return (
        <form onSubmit={handleSubmit} className="grid gap-4 sm:grid-cols-2">
            <Field id="clinic-name" label="Nom du cabinet" value={values.name}
                onChange={(e) => update("name", e.target.value)} disabled={!canEdit} required />
            <Field id="clinic-specialty" label="Spécialité" placeholder="Médecine générale"
                value={values.specialty} onChange={(e) => update("specialty", e.target.value)}
                disabled={!canEdit} required />
            <Field id="clinic-address" label="Adresse" value={values.address}
                onChange={(e) => update("address", e.target.value)} disabled={!canEdit} required />
            <Field id="clinic-phone" label="Téléphone" type="tel" placeholder="+33 1 23 45 67 89"
                value={values.phone} onChange={(e) => update("phone", e.target.value)}
                disabled={!canEdit} required />
            <div className="sm:col-span-2">
                <SelectField id="clinic-timezone" label="Fuseau horaire (agenda)" value={values.timezone}
                    onChange={(e) => update("timezone", e.target.value)} disabled={!canEdit}>
                    {/* si le fuseau enregistré n'est pas dans la liste, on le conserve quand même */}
                    {!TIMEZONES.some(([tz]) => tz === values.timezone) && (
                        <option value={values.timezone}>{values.timezone}</option>
                    )}
                    {TIMEZONES.map(([tz, label]) => <option key={tz} value={tz}>{label}</option>)}
                </SelectField>
            </div>
            {error && <div className="sm:col-span-2"><Alert variant="error">{error}</Alert></div>}
            {message && <div className="sm:col-span-2"><Alert variant="success">{message}</Alert></div>}
            {canEdit && (
                <div className="sm:col-span-2">
                    <Button type="submit" disabled={loading}>
                        {loading ? "Enregistrement..." : mode === "create" ? "Créer le cabinet" : "Enregistrer"}
                    </Button>
                </div>
            )}
        </form>
    );
}
