# Manas Hospital — appointment and patient management

Manas Hospital is a mobile-friendly single-provider appointment app built with Next.js, TypeScript, Tailwind CSS, and open-source libraries. Without Supabase credentials it runs as a **synthetic, in-memory demo**. When Supabase is configured, email magic-link authentication, an attendee portal, RLS-protected booking/payment/record APIs, private file uploads, and short-lived signed file links are enabled. The host dashboard remains a preview and is not connected to persisted host workflows.

> **Do not use the host dashboard to manage real patients.** Its schedule and actions still use synthetic in-memory data. The attendee portal and API use Supabase when configured, but this MVP has not had an independent security audit or production privacy/compliance review.

## Run locally

Requirements: Node.js 20.9 or later and npm.

```powershell
npm install
npm run dev
```

Open http://localhost:3000. No account or payment credentials are needed for the demo.

## Included

- Responsive provider dashboard preview and attendee portal.
- Email magic-link authentication, role-aware routing, and per-request authorization checks when Supabase is configured.
- RLS-protected attendee slot lookup, concurrency-safe booking RPC, UTR submission, host payment confirmation, and cancellation endpoints.
- Attendee portal with per-booking UPI QR, UTR submission, WhatsApp click-to-chat, visit history, and 60-second signed file links.
- Host-only versioned consultation-record creation and private image/PDF uploads with size/MIME/signature checks and image re-encoding.
- Unit-tested slot generation and deterministic follow-up recommendations in `lib/appointments.ts`.
- Initial Supabase schema, RLS policies, transactional booking/payment functions, private storage bucket policy, and hold-expiry `pg_cron` job in `supabase/migrations`.

The host dashboard data is synthetic and resets when the page reloads. The dashboard's host-side actions are not wired to the APIs; attendees can book and manage their own appointments in the connected portal. Email notifications, WhatsApp automation, reminders, availability-template editing, data export/deletion, and automated notification retries are not implemented.

## Supabase foundation

1. Create a Supabase project on its free tier and copy `.env.example` to `.env.local`.
2. Set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` from the project API settings. Keep `SUPABASE_SERVICE_ROLE_KEY` server-only; never prefix it with `NEXT_PUBLIC_`.
3. Apply `supabase/migrations/202611290001_initial_schema.sql` and `supabase/migrations/202611290002_single_host.sql` in order in the SQL editor, then apply `supabase/seed.sql` for placeholder host settings. Before applying the second migration to an existing project, ensure no more than one profile already has the `host` role; the index enforces a maximum of one host.
4. Enable email OTP in Supabase Auth and add your local and deployed `/auth/callback` URLs to the allowed redirect URLs.
5. Sign in once with `ipvikas@gmail.com` to create the host's Supabase Auth account and profile. Promote that profile to `host` from a trusted SQL editor/admin session; never expose role editing to attendees. New profiles default to `attendee`, and the single-host index prevents a second host profile. For example: `update public.profiles set role = 'host' where id = (select id from auth.users where email = 'ipvikas@gmail.com');`
6. Replace the placeholder VPA, provider name, phone, and consultation fee before using the UPI deep link.

The migrations use RLS, a unique UTC slot start, a partial unique active-booking index, an atomic `book_slot` RPC, unique UTRs, owner-scoped record policies, a private Storage bucket, a one-minute hold expiry job, and a single-host index. Audit triggers record clinical-record, file, and payment writes; authenticated record endpoints audit reads and issue 60-second signed URLs. **The initial migration requires Supabase's `pg_cron` extension.** Review the SQL and run isolated RLS and concurrency tests against your own project before use.

## API routes

- `GET /api/slots?date=YYYY-MM-DD` — attendee-visible free slots in the provider timezone.
- `POST /api/bookings` / `DELETE /api/bookings/{bookingId}` — reserve or cancel through database RPCs.
- `POST /api/payments` — submit a UPI UTR for manual verification.
- `POST /api/host/payments/{bookingId}/confirm` — host-only payment confirmation.
- `GET /api/records/{bookingId}` — authorized record read, read/download audit entries, and expiring private links.
- `POST /api/records/{bookingId}` — host-only versioned record creation for completed visits.
- `POST /api/records/{recordId}/files` — host-only validated upload to the private bucket.

## Free-tier deployment direction

The intended free-tier deployment is Supabase (database, Auth, private Storage) plus Vercel Hobby (Next.js). A daily GitHub Actions workflow can serve as a fallback for scheduled work; do not rely on per-minute Vercel Hobby cron jobs. Supabase free-tier limits and current provider terms can change, so verify them before deployment. Email, when implemented, should use an adapter for a free provider tier; WhatsApp remains click-to-chat by default. No payment gateway is included.

## Checks

```powershell
npm run lint
npm run typecheck
npm test
npm run build
```

### Latest local test report

- ESLint: passed.
- TypeScript: passed.
- Vitest: 5 unit tests passed.
- Production build: passed.
- `npm audit`: 0 vulnerabilities.
- Supabase RLS, concurrent database booking, and private Storage tests: not run; they require a configured Supabase project.

This repository is an MVP UI and database foundation, not a completed or audited medical-records product. The attendee API and portal require live Supabase integration tests; run explicit Attendee A vs. Attendee B RLS tests, concurrent booking tests, storage direct-URL tests, and expiry-job tests before using real patient data. Rate limiting, automated notifications, data export/deletion, and full host-side workflow integration remain outstanding.
