import Link from "next/link";
import { Logo } from "@/components/ui/AuthShell";

export default function Home() {
  return (
    <main className="bg-aurora flex min-h-screen flex-col items-center justify-center gap-6 px-6 text-center">
      <Logo size={56} />
      <h1 className="text-4xl font-bold tracking-tight sm:text-5xl">
        Mon<span className="text-brand-600">Cabinet</span>
      </h1>
      <p className="max-w-md text-muted">
        La gestion de votre cabinet médical, simple, rapide et sécurisée.
      </p>
      <Link
        href="/login"
        className="bg-brand-gradient rounded-control px-6 py-3 text-sm font-semibold text-white shadow-sm transition hover:brightness-105"
      >
        Se connecter
      </Link>
    </main>
  );
}
