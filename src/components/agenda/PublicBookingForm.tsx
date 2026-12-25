"use client";
import { FormEvent, useEffect, useState } from "react";
import Button from "@/components/ui/Button";
import Alert from "@/components/ui/Alert";
import { Field, SelectField } from "@/components/ui/Field";
import { formatPrice } from "@/lib/money";

type PublicBookingFormProps = {
    slug: string;
    clinicName: string;
    clinicPhone: string;
    practitioners: { id: string; name: string }[];
    types: { id: string; name: string; durationMinutes: number; priceMinor: number }[];
    minDate: string;
    maxDate: string;
};

export default function PublicBookingForm({ slug, clinicName, clinicPhone, practitioners, types, minDate, maxDate }: PublicBookingFormProps) {
    const [typeId, setTypeId] = useState(types[0]?.id ?? "");
    const [practitionerId, setPractitionerId] = useState(practitioners[0]?.id ?? "");
    const [date, setDate] = useState(minDate);
    const [time, setTime] = useState("");
    const [slots, setSlots] = useState<string[]>([]);
    const [loadingSlots, setLoadingSlots] = useState(false);

    const [firstName, setFirstName] = useState("");
    const [lastName, setLastName] = useState("");
    const [email, setEmail] = useState("");
    const [phone, setPhone] = useState("");
    const [birthDate, setBirthDate] = useState("");
    const [reminders, setReminders] = useState(false);
    const [acceptTerms, setAcceptTerms] = useState(false);
    const [website, setWebsite] = useState(""); //pot de miel : doit rester vide

    const [error, setError] = useState("");
    const [sending, setSending] = useState(false);
    const [sent, setSent] = useState(false);

    useEffect(() => {
        if (!practitionerId || !typeId || !date || date < minDate || date > maxDate) return;
        const controller = new AbortController();
        const params = new URLSearchParams({ practitionerId, consultationTypeId: typeId, date });
        (async () => {
            setLoadingSlots(true);
            try {
                const response = await fetch(`/api/public/${slug}/slots?${params}`, { signal: controller.signal });
                const data = await response.json();
                setSlots(response.ok ? data.slots : []);
                setTime((current) => (response.ok && data.slots.includes(current) ? current : ""));
            } catch {
                //annulé
            } finally {
                setLoadingSlots(false);
            }
        })();
        return () => controller.abort();
    }, [slug, practitionerId, typeId, date, minDate, maxDate]);

    async function handleSubmit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (!time) return setError("Choisissez un créneau");
        setError("");
        setSending(true);
        try {
            const response = await fetch(`/api/public/${slug}/book`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    practitionerId, consultationTypeId: typeId, date, time,
                    firstName, lastName, email, phone, birthDate,
                    emailReminderConsent: reminders, acceptTerms, website,
                }),
            });
            const data = await response.json();
            if (!response.ok) {
                setError(data.error ?? "Une erreur est survenue");
                return;
            }
            setSent(true);
        } catch {
            setError("Impossible de contacter le serveur");
        } finally {
            setSending(false);
        }
    }

    if (sent) {
        return (
            <div className="flex flex-col gap-3">
                <Alert variant="success">
                    Un email vient de vous être envoyé à <strong>{email}</strong>. Cliquez sur le lien qu&apos;il contient pour confirmer votre demande
                    (valable 30 minutes). Pensez à vérifier vos courriers indésirables.
                </Alert>
                <p className="text-sm text-muted">Votre rendez-vous ne sera enregistré qu&apos;après cette confirmation, puis validé par le cabinet.</p>
            </div>
        );
    }

    const selectedType = types.find((t) => t.id === typeId);

    return (
        <form onSubmit={handleSubmit} className="flex flex-col gap-6">
            <section className="flex flex-col gap-4">
                <h2 className="text-lg font-semibold">1. Votre rendez-vous</h2>
                <SelectField id="type" label="Motif de consultation" value={typeId} onChange={(e) => setTypeId(e.target.value)}>
                    {types.map((t) => <option key={t.id} value={t.id}>{t.name} — {t.durationMinutes} min — {formatPrice(t.priceMinor)}</option>)}
                </SelectField>
                {practitioners.length > 1 ? (
                    <SelectField id="practitioner" label="Praticien" value={practitionerId} onChange={(e) => setPractitionerId(e.target.value)}>
                        {practitioners.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                    </SelectField>
                ) : (
                    <p className="text-sm text-muted">Praticien : <strong className="text-foreground">{practitioners[0]?.name}</strong></p>
                )}
                <Field id="date" label="Date" type="date" min={minDate} max={maxDate} value={date} onChange={(e) => setDate(e.target.value)} required />

                <div className="flex flex-col gap-2">
                    <span className="text-sm font-medium">Créneau {selectedType ? `(${selectedType.durationMinutes} min)` : ""}</span>
                    {loadingSlots && slots.length === 0 ? (
                        <p className="text-sm text-muted">Recherche des créneaux…</p>
                    ) : slots.length === 0 ? (
                        <p className="rounded-control border border-border bg-surface-muted px-3.5 py-3 text-sm text-muted">
                            Aucun créneau disponible ce jour-là. Essayez une autre date{clinicPhone ? ` ou appelez le ${clinicPhone}` : ""}.
                        </p>
                    ) : (
                        <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Créneaux disponibles">
                            {slots.map((slot) => (
                                <button key={slot} type="button" role="radio" aria-checked={time === slot} onClick={() => setTime(slot)}
                                    className={`rounded-control border px-3.5 py-2 text-sm font-medium transition ${
                                        time === slot ? "border-brand-500 bg-brand-gradient text-white" : "border-border bg-surface hover:bg-surface-muted"}`}>
                                    {slot}
                                </button>
                            ))}
                        </div>
                    )}
                </div>
            </section>

            <section className="grid gap-4 sm:grid-cols-2">
                <h2 className="text-lg font-semibold sm:col-span-2">2. Vos coordonnées</h2>
                <Field id="firstName" label="Prénom" value={firstName} onChange={(e) => setFirstName(e.target.value)} required maxLength={80} autoComplete="given-name" />
                <Field id="lastName" label="Nom" value={lastName} onChange={(e) => setLastName(e.target.value)} required maxLength={80} autoComplete="family-name" />
                <Field id="email" label="Email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required maxLength={200} autoComplete="email" />
                <Field id="phone" label="Téléphone (facultatif)" type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} autoComplete="tel" />
                <Field id="birthDate" label="Date de naissance (facultatif)" type="date" value={birthDate} onChange={(e) => setBirthDate(e.target.value)} />

                {/* pot de miel : invisible pour un humain, rempli par les robots */}
                <div aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
                    <label htmlFor="website">Ne pas remplir</label>
                    <input id="website" name="website" tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)} />
                </div>
            </section>

            <section className="flex flex-col gap-3 rounded-control border border-border bg-surface-muted p-4 text-sm">
                <label className="flex items-start gap-3">
                    <input type="checkbox" checked={acceptTerms} onChange={(e) => setAcceptTerms(e.target.checked)} required className="mt-1 h-4 w-4" />
                    <span>
                        J&apos;accepte que <strong>{clinicName}</strong> traite ces informations pour gérer ma demande de rendez-vous.
                        <span className="mt-1 block text-xs text-muted">
                            Sans confirmation par email, elles sont effacées au bout de 30 minutes. Une fois la demande confirmée, un dossier
                            administratif est créé au cabinet. Vous pouvez demander l&apos;accès, la rectification ou la suppression de vos données
                            en contactant le cabinet{clinicPhone ? ` au ${clinicPhone}` : ""}.
                        </span>
                    </span>
                </label>
                <label className="flex items-start gap-3">
                    <input type="checkbox" checked={reminders} onChange={(e) => setReminders(e.target.checked)} className="mt-1 h-4 w-4" />
                    <span>Je souhaite recevoir des rappels de rendez-vous par email <span className="text-muted">(facultatif)</span>.</span>
                </label>
            </section>

            {error && <Alert variant="error">{error}</Alert>}
            <div>
                <Button type="submit" fullWidth disabled={sending || !time || !acceptTerms}>
                    {sending ? "Envoi..." : "Demander ce rendez-vous"}
                </Button>
            </div>
        </form>
    );
}
