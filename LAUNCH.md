# Launch checklist

Everything to do when ExploreTime goes live. The app runs locally without
most of these; this is what changes when it gets a real address.

## 1. Deploy

- [ ] Create the project on Vercel from the GitHub repo (`cadebullen/exploretime-web`).
- [ ] Add every variable from `.env.example` under Vercel → Project →
      Settings → Environment Variables, **before the first build**. Variables
      starting with `NEXT_PUBLIC_` are baked in at build time, so changing them
      later needs a redeploy.
  - Google: `PLACES_KEY`
  - Weather: `WEATHER_API_KEY`
  - Currency: `FXRATES_CURRENCY_CONVERTOR_API_KEY`
  - Supabase: `NEXT_PUBLIC_SUPABASE_URL` (the project address only, no
    `/rest/v1/`), `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`
    (the secret key is required: guest share links and the shared rate
    limits use it on the server; never in a `NEXT_PUBLIC_` variable)
  - Sign-in buttons: `NEXT_PUBLIC_AUTH_PROVIDERS`
  - Flights (see step 5): `TRAVELPAYOUTS_TOKEN`, `NEXT_PUBLIC_TRAVELPAYOUTS_MARKER`
- [ ] Add the custom domain in Vercel → Domains.
- [ ] In Google Cloud, restrict `PLACES_KEY` to the APIs it uses (Places,
      Routes) and set a budget alert.

## 2. Supabase

- [ ] Authentication → URL Configuration: set **Site URL** to the live
      address, and add `https://<domain>/auth/callback` to **Redirect URLs**
      (keep the localhost ones for development).
- [ ] Database → Migrations: check that every file in `supabase/migrations/`
      has been applied (the GitHub integration applies them when they land on
      master).
- [ ] Settings → JWT Keys: make sure the project signs with the new
      asymmetric keys (ECC/RSA), not the legacy shared secret. With them, the
      check on every page load happens on the server itself; with the legacy
      secret it's an extra trip to Supabase on every page.
- [ ] Run the Security and Performance advisors (Database → Advisors) and
      fix anything red.
- [ ] Check the plan's limits (database size, monthly active users) against
      expected traffic.

## 3. Sign-in

- [ ] Google Cloud → Google Auth Platform → Clients: add the live address to
      **Authorized JavaScript origins**.
- [ ] Google Auth Platform → Audience: click **Publish app**, so anyone can
      sign in (in testing mode only listed test users can).
- [ ] Optional: turn on Apple, GitHub, etc. in Supabase → Authentication →
      Sign In / Providers, and add them to `NEXT_PUBLIC_AUTH_PROVIDERS`.

## 4. Email

- [ ] Set up a real email sender (e.g. Resend) under Supabase → Authentication
      → SMTP Settings. Supabase's built-in sender only sends a few emails an
      hour, which isn't enough for magic-link sign-ins.
- [ ] Customize the sign-in email template (Authentication → Email Templates).
- [ ] Notification emails (someone suggested a change, joined your trip, …):
      in Resend, verify your domain, create an API key, then set
      `RESEND_API_KEY` and `EMAIL_FROM` (e.g. `ExploreTime
      <notifications@yourdomain.com>`) in Vercel. Until then, notifications
      only show in the app.
- [ ] Set `CRON_SECRET` (any long random string) in Vercel. The daily job in
      `vercel.json` uses it to send any emails that were missed and to clear
      out old data (year-old notifications, old error reports, expired view
      links).
- [ ] Set `NEXT_PUBLIC_SITE_URL` to the live address, so links in emails
      point to it.

## 5. Flights: fares

Airport search and booking-site links already work without this.

- [ ] Sign up at travelpayouts.com with the live URL and join the
      **Aviasales** program.
- [ ] Copy the **API token** (Profile → API token) into `TRAVELPAYOUTS_TOKEN`.
- [ ] Copy the **partner ID** (lower-left of the dashboard) into
      `NEXT_PUBLIC_TRAVELPAYOUTS_MARKER`, then redeploy.
- [ ] Open the flights page for a real route and check that "from $X" fares
      and the month chart show up.

## 6. Before announcing

- [ ] Try the whole flow on the live site in a private window: sign up,
      create a trip, plan a day, open it on a second device, share it, sign
      out.
- [ ] Privacy policy and terms: drafts are in `legal/`. Fill in every
      [bracket] (your name or company, contact email, where the database is
      hosted, governing law), have a lawyer review them, and check that
      /privacy and /terms show them. Link both from the sign-up page and the
      Google Auth Platform → Branding page.
- [ ] Errors: after launch, look at Supabase → Table editor → `app_errors`
      (sort by `count`) now and then. Nothing to set up.
- [ ] GitHub → the repo → Actions: check the CI run on master is green.
- [ ] Confirm `SUPABASE_SECRET_KEY` is set in Vercel, so the expensive
      routes' rate limits count across all servers (otherwise each server
      counts on its own).
