"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import LogoutButton from "@/components/LogoutButton";
import RegisterButton from "@/components/RegisterButton";

export default function DashboardPage() {
    const router = useRouter();
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        async function checkAuthentication() {
            const response = await fetch("/api/auth/me", {
                cache: "no-store",
            });

            const data = await response.json();

            if (!response.ok) {
                router.replace("/login");
                return;
            }

            if (data.user.role !== "ADMIN") {
                router.replace("/dashboard-user");
                return;
            }

            setLoading(false);
        }

        checkAuthentication();
    }, [router]);

    if (loading) {
        return (
            <main className="flex min-h-screen items-center justify-center">
                <p>Chargement...</p>
            </main>
        );
    }

    return (
        <main className="flex min-h-screen flex-col items-center justify-center gap-6 p-8">
            <h1 className="text-3xl font-bold">Dashboard</h1>
            <p>Bienvenue dans l’espace administrateur</p>

            <LogoutButton />
            <RegisterButton />
        </main>
    );
}