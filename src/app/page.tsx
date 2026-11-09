import Link from "next/link";

export default function Home() {
  return (
    <main className="min-h-screen bg-slate-50 p-8 text-slate-900">
      <div className="mx-auto max-w-3xl">
        <p className="text-sm font-semibold uppercase tracking-wide text-emerald-700">MonCabinet</p>
        <h1 className="mt-2 text-3xl font-bold">Clinic management workspace</h1>
        <p className="mt-3 text-slate-600">Set up your clinic profile to start building your workspace.</p>
        <Link
          href="/clinic"
          className="mt-6 inline-block rounded-lg bg-emerald-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800"
        >
          Open clinic profile
        </Link>
      </div>
    </main>
  );
}