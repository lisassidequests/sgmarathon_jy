# Jiayou Ledger 加油

A marathon pledge PWA for friends cheering Jasmine (walking against the cut-offs) and Aaron (running against time gates) at the Singapore Marathon on 6 Dec 2026.
- Pledges lock automatically at the 4:30am SGT flag-off.
- Settlement is shown at the end. Nobody's payment is tracked.

## Stack

| Part | What it uses |
|---|---|
| Front end | Vite + React + TypeScript + Tailwind, installable PWA |
| Database | Supabase (Postgres + RLS + Realtime), project `auyrojbqhmctumiagsbd` (Singapore) |
| Sign-in | Supabase anonymous auth (one session per device). Recovery is by name + PIN. |
| Screenshots | The `extract-training` Edge Function reads workout screenshots with Claude vision |
| Business rules | Pure TypeScript in `src/domain/`: settlement, gates, faith line, readiness |

## Run locally

```bash
cp .env.example .env
```

```bash
npm install
```

```bash
npm run dev
```

**Checks:** `npm test` runs the domain tests. `npm run build` type-checks and builds.

## Deploy the site

Import the repo into Vercel or Netlify.
- Framework: Vite. Build: `npm run build`. Output: `dist`.
- Set the three variables from `.env.example`: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_EVENT_CODE`.
- Add an SPA rewrite so client routes such as `/runner/...` serve `index.html`:
  - Vercel: `vercel.json` (included).
  - Netlify: `public/_redirects` (included).

## One-time Supabase dashboard steps

1. **Turn on anonymous sign-in.** Authentication → Sign In / Providers → turn on *Allow anonymous sign-ins*. Nobody can join until this is on.
2. **Turn on screenshot reading.** Edge Functions → Secrets → add `ANTHROPIC_API_KEY`. Without it, "Log training" falls back to manual entry.
3. **Change the admin passphrase.** It was given in chat, not here. Change it in Admin → Setup.

## Database

| File | Purpose |
|---|---|
| `supabase/migrations/0001…0005` | Schema, guard triggers (cap, lock, consent, 50c steps), RLS, RPCs, storage |
| `supabase/seed-prod.sql` | The real event `JNJHJY` (already applied) |
| `supabase/seed-demo.sql` | Practice event `DEMO26` (applied). Re-runnable, and only touches DEMO26. |
| `supabase/tests/db_rules.sql` | Database rule tests. Runs in a transaction that rolls back. |

**Demo event DEMO26:**
- To try it, join with the code `DEMO26`.
- To act as a seeded pledger, pick "I've joined before" with the name `Darren` (or Mei Ling, Priya…) and PIN `1234`.
- The admin passphrase is `demo-admin`.

**Race day:** see [docs/admin-rpc.md](docs/admin-rpc.md) for entering results by token.
