"use client";

import { FormEvent, useEffect, useState } from "react";

type Clinic = {
    id: string;
    name: string;
    address: string;
    phone: string;
    specialty: string;
};

type ClinicForm = Omit<Clinic, "id">;

const emptyForm: ClinicForm = {
    name: "",
    address: "",
    phone: "",
    specialty: "",
};

async function readResponse(response: Response) {
    const text = await response.text();
    if (!text) {
        throw new Error(`Request failed with status ${response.status}`);
    }

    try {
        return JSON.parse(text) as { clinic?: Clinic; error?: string };
    } catch {
        throw new Error(`Request failed with status ${response.status}`);
    }
}

export default function ClinicPage() {
    const [form, setForm] = useState<ClinicForm>(emptyForm);
    const [clinic, setClinic] = useState<Clinic | null>(null);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState("");
    const [success, setSuccess] = useState("");

    useEffect(() => {
        async function loadClinic() {
            try {
                const response = await fetch("/api/clinic", { credentials: "include" });
                const data = await readResponse(response);

                if (response.status === 404) {
                    return;
                }

                if (!response.ok) {
                    throw new Error(data.error ?? "Unable to load the clinic profile");
                }
                if (!data.clinic) {
                    throw new Error("Clinic profile response is missing clinic data");
                }

                setClinic(data.clinic);
                setForm({
                    name: data.clinic.name,
                    address: data.clinic.address,
                    phone: data.clinic.phone,
                    specialty: data.clinic.specialty,
                });
            } catch (loadError) {
                setError(loadError instanceof Error ? loadError.message : "Unable to load the clinic profile");
            } finally {
                setLoading(false);
            }
        }

        void loadClinic();
    }, []);

    function updateField(field: keyof ClinicForm, value: string) {
        setForm((current) => ({ ...current, [field]: value }));
        setError("");
        setSuccess("");
    }

    async function handleSubmit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        setSaving(true);
        setError("");
        setSuccess("");

        try {
            const response = await fetch("/api/clinic", {
                method: clinic ? "PATCH" : "POST",
                headers: { "Content-Type": "application/json" },
                credentials: "include",
                body: JSON.stringify(form),
            });
            const data = await readResponse(response);

            if (!response.ok) {
                throw new Error(data.error ?? "Unable to save the clinic profile");
            }
            if (!data.clinic) {
                throw new Error("Clinic profile response is missing clinic data");
            }

            setClinic(data.clinic);
            setForm({
                name: data.clinic.name,
                address: data.clinic.address,
                phone: data.clinic.phone,
                specialty: data.clinic.specialty,
            });
            setSuccess(clinic ? "Clinic profile updated successfully." : "Clinic profile created successfully.");
        } catch (saveError) {
            setError(saveError instanceof Error ? saveError.message : "Unable to save the clinic profile");
        } finally {
            setSaving(false);
        }
    }

    if (loading) {
        return <main className="min-h-screen bg-slate-50 p-8 text-slate-600">Loading clinic profile...</main>;
    }

    return (
        <main className="min-h-screen bg-slate-50 px-4 py-10 text-slate-900 sm:px-8">
            <section className="mx-auto max-w-3xl">
                <div className="mb-8">
                    <p className="text-sm font-semibold uppercase tracking-wide text-emerald-700">MonCabinet</p>
                    <h1 className="mt-2 text-3xl font-bold tracking-tight">Clinic profile</h1>
                    <p className="mt-2 text-slate-600">
                        Add the information your team and patients will use to identify your clinic.
                    </p>
                </div>

                <form onSubmit={handleSubmit} className="rounded-2xl bg-white p-6 shadow-sm ring-1 ring-slate-200 sm:p-8">
                    <div className="grid gap-5 sm:grid-cols-2">
                        <label className="sm:col-span-2">
                            <span className="text-sm font-medium">Clinic name</span>
                            <input
                                required
                                minLength={2}
                                value={form.name}
                                onChange={(event) => updateField("name", event.target.value)}
                                className="mt-2 w-full rounded-lg border border-slate-300 px-3 py-2.5 outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100"
                                placeholder="MonCabinet Tunis"
                            />
                        </label>

                        <label className="sm:col-span-2">
                            <span className="text-sm font-medium">Address</span>
                            <input
                                required
                                minLength={2}
                                value={form.address}
                                onChange={(event) => updateField("address", event.target.value)}
                                className="mt-2 w-full rounded-lg border border-slate-300 px-3 py-2.5 outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100"
                                placeholder="12 Avenue Habib Bourguiba, Tunis"
                            />
                        </label>

                        <label>
                            <span className="text-sm font-medium">Phone</span>
                            <input
                                required
                                minLength={7}
                                value={form.phone}
                                onChange={(event) => updateField("phone", event.target.value)}
                                className="mt-2 w-full rounded-lg border border-slate-300 px-3 py-2.5 outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100"
                                placeholder="71234567"
                            />
                        </label>

                        <label>
                            <span className="text-sm font-medium">Specialty</span>
                            <input
                                required
                                minLength={2}
                                value={form.specialty}
                                onChange={(event) => updateField("specialty", event.target.value)}
                                className="mt-2 w-full rounded-lg border border-slate-300 px-3 py-2.5 outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100"
                                placeholder="General medicine"
                            />
                        </label>
                    </div>

                    {error && (
                        <p role="alert" className="mt-5 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">
                            {error}
                        </p>
                    )}
                    {success && (
                        <p role="status" className="mt-5 rounded-lg bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
                            {success}
                        </p>
                    )}

                    <button
                        type="submit"
                        disabled={saving}
                        className="mt-6 rounded-lg bg-emerald-700 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-60"
                    >
                        {saving ? "Saving..." : clinic ? "Update clinic profile" : "Create clinic profile"}
                    </button>
                </form>
            </section>
        </main>
    );
}
