## How the app is organized

The app is called **Wellnest**. Start the demo with `npm install` and `npm run dev`, then open `http://localhost:3000`. Without Supabase credentials, it shows synthetic demo data only—**don’t enter real patient details**.

### Main screens

- `app/page.tsx` is the server entry point. When Supabase is configured, it checks the signed-in user’s role and sends attendees to their portal.
- `app/dashboard.tsx` contains the provider dashboard, calendar, patient/payment views, sample appointments, and demo interactions. **This dashboard still uses in-memory sample data; its host-side actions are not connected to the database.**
- `app/portal/page.tsx` is the attendee portal. With Supabase configured, it displays the attendee’s bookings, payment QR codes, consultation records, and short-lived private file links.
- `app/portal/portal-actions.tsx` handles attendee actions: finding slots, booking, submitting a UTR, and requesting cancellation.
- `app/login/page.tsx` is the email sign-in screen.

### Authentication and API

- `proxy.ts` refreshes Supabase sessions and redirects signed-out visitors to sign-in. It’s an initial gate—not the only authorization check.
- `lib/supabase/server.ts` creates the server-side Supabase client and checks whether a request belongs to a signed-in user or the Host.
- `app/api/auth/login/route.ts` sends the one-time email link; `app/auth/callback/route.ts` exchanges it for a session.
- The API routes in `app/api/` provide slot lookup, booking, payment submission/confirmation, record access, and private-file uploads. Database permissions are also enforced by RLS, rather than relying on the UI alone.

### Data, tests, and setup

- `supabase/migrations/202611290001_initial_schema.sql` defines the tables, RLS policies, booking/payment/record functions, private Storage bucket, and hold-expiry job. `supabase/seed.sql` adds placeholder provider settings.
- `lib/appointments.ts` generates 10-minute slots and ranks follow-up recommendations; `lib/appointments.test.ts` tests those helpers.
- `app/globals.css` contains the responsive styling; `app/layout.tsx` sets the app-wide metadata.
- `README.md` has setup instructions and limitations; `.env.example` lists configuration variables. `.github/workflows/ci.yml` runs CI checks.

**Current limitations:** the provider dashboard is still a preview, and automated email/WhatsApp notifications, reminders, availability-template management, and host-side workflow integration are not complete. Supabase RLS, concurrency, and Storage tests also need to be run against a configured project before using real patient data.

**Checks passed:** lint, TypeScript, production build, and 5 unit tests. `npm audit` reported 0 vulnerabilities.