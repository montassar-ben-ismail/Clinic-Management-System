# MonCabinet — Clinic Management System

Clinic management app (Next.js 16, Prisma 7, PostgreSQL, French UI): clinic and team, patients, agenda and online booking, consultations, billing in TND, dashboards.

## Product documentation

- [Analyse et conception du projet](./PROJECT_ANALYSIS.md)
- [Features to build](./FEATURES.md) (checked items are implemented)

## Run the app locally

### Prerequisites

- Node.js 20+ and npm
- Docker Desktop (for PostgreSQL), or any PostgreSQL 14+ you already have (it must allow the `btree_gist` extension, which the standard distribution includes)

### Steps

1. **Install dependencies**

   ```bash
   npm install
   ```

2. **Start PostgreSQL** (skip if you have your own)

   ```bash
   docker run -d --name moncabinet-db \
     -e POSTGRES_PASSWORD=moncabinet -e POSTGRES_DB=moncabinet \
     -p 5432:5432 -v moncabinet-data:/var/lib/postgresql/data postgres:16
   ```

3. **Create the `.env` file**: copy [.env.example](./.env.example) to `.env` and fill the secrets. Each one is a random value you generate yourself:

   ```bash
   node -e "console.log(require('crypto').randomBytes(48).toString('base64'))"   # SESSION_SECRET
   node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"   # RECORD_ENCRYPTION_KEY, then DOCUMENT_ENCRYPTION_KEY
   ```

   If you used the Docker command above, `DATABASE_URL` in the example already matches it.

4. **Create the database tables**

   ```bash
   npx prisma migrate deploy
   ```

5. **Load demo data** (optional but recommended for testing): two clinics, one account per role, patients and appointments.

   ```bash
   npx tsx src/scripts/seed-demo.ts
   ```

   Or create only your own first administrator instead:

   ```bash
   ADMIN_EMAIL=you@example.com ADMIN_PASSWORD='a-long-password' npx tsx src/scripts/create-admin.ts
   ```

   After signing in, that account creates its clinic from the dashboard and becomes its ADMIN.

6. **Start the app**

   ```bash
   npm run dev
   ```

   Open <http://localhost:3000>. For a production-like run: `npm run build` then `npm start`.

### Demo accounts

All demo accounts share the password `Passw0rd!x` (override it with `DEMO_PASSWORD=... npx tsx src/scripts/seed-demo.ts`).

| Role | Email | Notes |
|---|---|---|
| Administrator | `adm@test.fr` | Full access, including team, settings and audit log |
| Practitioner | `dr1@test.fr`, `dr2@test.fr` | Consultations, agenda; read-only billing |
| Secretary | `sec@test.fr` | Patients, agenda, billing; no consultation content |
| Administrator of another clinic | `oth@test.fr` | To check that clinics are isolated from each other |

**Two-factor authentication (2FA).** After a correct password, the app asks for a 6-digit code from an authenticator app (Google Authenticator, Microsoft Authenticator, Authy...). On the first login of an account, a QR code is shown to enroll the app; after that the code is only asked again if the last login is more than 7 days old or the last code check more than 30 days old. So **the first login of each demo account requires scanning a QR code** with an authenticator app. After 5 wrong codes, further attempts are blocked for 15 minutes.

The public booking page of the demo clinic is <http://localhost:3000/rdv/cabinet-test>.

> **Security:** the seed script creates accounts with a known password, so it refuses to run when `NODE_ENV=production` or when the database is not on the local machine. Never use the demo accounts outside local development.

### What to test, by feature

Switching between roles is the best way to test permissions: each role only reaches its own modules.

1. **Access and team** (`adm`, dashboard): clinic profile, invitations, roles, permissions matrix, "sign out of all devices". The audit log is at `/dashboard/audit`.
2. **Patients**: create, search, import, consent, encrypted documents, JSON export, anonymization (admin only).
3. **Agenda**: day and week views, create, slot conflicts, working hours, time off, waiting list, recurring appointments, online booking page.
4. **Consultations** (`dr1`): draft, specialty templates, sign, addendum, printable version. Check that `sec` sees no consultation content.
5. **Billing** (`sec`): TND catalogue, proforma, convert to invoice, discounts and VAT, partial payments, refund, printable receipt.
6. **Indicators** (`adm`, "Indicateurs" tab): period and practitioner filters, chart and table. Today's appointments and pending tasks are on the dashboard.

### Good to know

- **Obesity prediction page** (`/obesity-prediction`, login required) calls a separate ML service at `ML_API_URL` (default `http://127.0.0.1:8000`). That service is not part of this repository: without it the page answers "Service de prédiction indisponible".
- **Emails are not sent without `RESEND_API_KEY`.** Invitations and password-reset codes are sent by email only; without a key the app logs an error and shows no link or code. To test those flows, set `RESEND_API_KEY` and `MAIL_FROM` in `.env`.
- **Stop:** `docker stop moncabinet-db`, then stop the dev server (Ctrl+C). Start again with `docker start moncabinet-db`.
- **Reset everything** (deletes all data): `docker rm -f moncabinet-db && docker volume rm moncabinet-data`, then repeat steps 2 to 5.
- **Next.js security notice:** the installed Next.js version is flagged as vulnerable and the first `npm run dev` or `npm run build` stops once with an upgrade recommendation; running the same command again continues. Review the advisory and upgrade (`npx next upgrade`) before any deployment.

### Useful commands

| Command | Purpose |
|---|---|
| `npm run dev` | Development server |
| `npm run build` / `npm start` | Production build and server |
| `npm run lint` | ESLint |
| `npx tsc --noEmit` | Type check |
| `npx prisma migrate deploy` | Apply database migrations |
| `docker build -f DockerFile -t moncabinet .` | Build the app image (pass the real `.env` values when running the container) |

## Learn more

- [Next.js documentation](https://nextjs.org/docs)
- Continuous integration: [.github/workflows/main.yml](./.github/workflows/main.yml) runs the TypeScript check on every push and pull request.
- [Prisma documentation](https://www.prisma.io/docs)
