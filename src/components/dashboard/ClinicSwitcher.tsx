"use client";
import { useRouter } from "next/navigation";
import { ROLE_LABELS, type RoleName } from "@/lib/permissions";

type ClinicSwitcherProps = {
    activeClinicId: string;
    clinics: { clinicId: string; clinicName: string; role: RoleName }[];
};

//menu pour changer de cabinet / de site (affiché si le compte en a plusieurs)
export default function ClinicSwitcher({ activeClinicId, clinics }: ClinicSwitcherProps) {
    const router = useRouter();

    async function handleChange(clinicId: string) {
        const response = await fetch("/api/clinic/switch", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ clinicId }),
        });
        if (response.ok) {
            router.refresh();
        }
    }

    return (
        <select
            aria-label="Cabinet actif"
            value={activeClinicId}
            onChange={(e) => handleChange(e.target.value)}
            className="max-w-[14rem] rounded-control border border-border bg-surface px-3 py-2 text-sm font-medium"
        >
            {clinics.map((c) => (
                <option key={c.clinicId} value={c.clinicId}>
                    {c.clinicName} · {ROLE_LABELS[c.role]}
                </option>
            ))}
        </select>
    );
}
