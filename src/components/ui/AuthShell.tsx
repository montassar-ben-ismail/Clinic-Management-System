type AuthShellProps = {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
};

/** Logo MonCabinet : croix médicale sur dégradé de marque */
export function Logo({ size = 40 }: { size?: number }) {
  return (
    <span
      className="bg-brand-gradient inline-flex items-center justify-center rounded-xl text-white shadow-sm"
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      <svg
        width={size * 0.55}
        height={size * 0.55}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
      >
        <path d="M12 5v14M5 12h14" />
      </svg>
    </span>
  );
}

/** Page d'authentification : fond aurora + carte centrée */
export default function AuthShell({ title, subtitle, children }: AuthShellProps) {
  return (
    <main className="bg-aurora flex min-h-screen items-center justify-center px-4 py-10">
      <div className="w-full max-w-md">
        <div className="mb-6 flex items-center justify-center gap-3">
          <Logo />
          <span className="text-xl font-semibold tracking-tight text-foreground">
            Mon<span className="text-brand-600">Cabinet</span>
          </span>
        </div>

        <section className="rounded-card border border-border bg-surface p-7 shadow-card sm:p-8">
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            {title}
          </h1>
          {subtitle && <p className="mt-1.5 text-sm text-muted">{subtitle}</p>}
          <div className="mt-6">{children}</div>
        </section>
      </div>
    </main>
  );
}
