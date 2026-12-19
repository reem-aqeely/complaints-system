# Beneficiary Complaints Management System — نظام إدارة شكاوى المستفيدين

A training project for the Communications, Space & Technology Commission (CST) "Digital Transformation" track:
an electronic system that lets citizens, residents and visitors file complaints against service providers,
and lets the Commission screen, distribute, study, decide and follow up every complaint until it is closed.

> Training prototype. All people and complaints in the seed data are fictional. Service providers carry the
> names of the licensed telecom operators as reference data only; every complaint and figure about them is invented.
> Nafath is **simulated**, as the assignment allows ("يجوز محاكاة الخدمات الخارجية"). SMS codes are sent through
> **Twilio Verify** (with an on-screen simulation only when Twilio is not configured).

## Tech stack

| Layer | Technology |
|---|---|
| Front end | React 19 + JavaScript, Vite, Tailwind CSS v4, React Router, lucide-react icons, Recharts, Sonner |
| Back end | Supabase: PostgreSQL, Auth, Storage, Realtime, Edge Functions (Deno) |
| AI | Google Gemini (Interactions API, `gemini-3.8-flash`) via the `ai-similar` Edge Function, with a rule-based template as fallback (server and browser) |
| Security | Row Level Security on every table; all workflow changes go through `SECURITY DEFINER` database functions that check role and status |
| Tests | Vitest (validation rules, i18n coverage of every UI key, error code, event and notification) |

## Setup

Everything the hosted project needs lives in this repository and is applied with the Supabase CLI
(installed as a dev dependency):

| What | Where |
|---|---|
| Database schema, RLS, workflow functions | `supabase/migrations/` |
| Demo data | `supabase/seed.sql` |
| Auth settings (email confirmation off, site/redirect URLs, password rules) | `supabase/config.jsonc` |
| Edge Functions | `supabase/functions/` |

### 1. Install and link
```bash
npm install
npx supabase login                                   # opens the browser once
npx supabase link --project-ref <project-ref>        # asks for the database password
```

### 2. Push to the hosted project
```bash
npx supabase db push --dry-run --include-seed        # preview
npx supabase db push --include-seed --yes            # tables, functions, RLS, storage bucket, demo data
npx supabase config push --yes                       # auth settings from config.jsonc
npx supabase functions deploy --yes                  # auth-sim, admin-users and ai-similar
```
*(Optional)* **Database → Extensions**: enable `pg_cron`; then re-run the last block of
`20261218000003_workflow.sql` to schedule the hourly SLA escalation.

### 3. (Optional) Turn on the AI analysis
Add the secret **`GEMINI_API_KEY`** under **Edge Functions → Secrets** in the Supabase dashboard
(get a key in Google AI Studio). Optional: `GEMINI_MODEL` to use another Gemini model.
Without a key, the similar-complaints analysis uses the built-in template.

### 4. (Optional) Real SMS codes with Twilio
In the Twilio Console create a **Verify service** (code length 6), then add three secrets under
**Edge Functions → Secrets**: `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_VERIFY_SERVICE_SID`.
In Twilio, allow SMS to Saudi Arabia under Verify → Settings → Geo permissions.
Without these secrets the phone login shows the code on screen (simulation).

### 5. Run the app
```bash
cp .env.example .env.local     # URL + publishable key (Project Settings → API Keys)
npm run dev                    # http://localhost:5173
npm test                       # unit tests
npm run build                  # production build in dist/
```

## Demo accounts

Password for every account: **`Demo@12345`**

| Account | Role |
|---|---|
| beneficiary@demo.test | Citizen complainant (also Nafath ID `1012345678`) |
| visitor@demo.test | Visitor complainant |
| supervisor@demo.test | Complaints supervisor — screening & distribution |
| researcher.billing@demo.test | Researcher, Billing & Contracts team |
| researcher.mobile@demo.test | Researcher, Mobile Services team |
| researcher.fixed@demo.test | Researcher, Fixed & Internet team |
| researcher.tech@demo.test | Researcher, Technology & Space team |
| committee@demo.test | Deciding committee |
| legal@demo.test / qos@demo.test | Internal departments |
| provider.stc@demo.test / provider.mobily@demo.test | Service-provider representatives (stc, Mobily) |
| admin@demo.test | System administrator |

Simulated Nafath IDs: `1012345678`, `1098765432`, `1056781234`, `2123456789`, `2198765432`.
Phone login sends a real SMS through Twilio Verify. Without the Twilio secrets, the code is shown on screen instead.

## Complaint lifecycle

```
submitted ──accept──▶ in_study ──recommend──▶ pending_committee ──decide──▶ in_execution ──close──▶ closed
   │  ▲                  ▲                              │          (no actions) ─────────────────▶ closed
return │ resubmit        └──────── committee returns ───┘
   ▼  │
returned            submitted ──reject──▶ rejected
```

Business rules enforced in the database (`03_workflow.sql`):
- The complainant must have contacted the provider first and give the provider's ticket number.
- One open complaint per complainant + provider + category (duplicate prevention).
- Each category has a target time (SLA); overdue complaints are escalated automatically.
- Automatic distribution to the least-loaded researcher of the category's team.
- A recommendation can't go to the committee while clarification requests are unanswered.
- A complaint can't be closed until every decision action is done **and** verified.
- Separation of duties: the supervisor screens and distributes; only the case researcher submits the study & recommendation.
- Every step writes an audit event; public events are shown to the complainant, internal ones only to staff.

## AI-assisted analysis of similar complaints

On a complaint's page, staff see **similar complaints** ranked by a similarity score computed in the database
(same category 30%, same provider 20%, text overlap 40% with Arabic normalisation, time proximity 10%).
Selecting one opens the **AI analysis**, built by the `ai-similar` Edge Function:

1. `ai_case_context()` gathers both complaints, the earlier study, decision and actions, and the provider's
   statistics, checking the caller's permissions. No personal data of the complainant is included.
2. Gemini compares them and returns structured JSON output: similarities, differences, how the earlier complaint was
   handled, the provider's recurring patterns, recommendations for the investigation, and a wider-issue indicator.
3. If no API key is set or the call fails, the rule-based template (`supabase/functions/_shared/ai-template.js`) produces
   the same sections. If the Edge Function itself is unreachable, the browser runs the same template, so the
   analysis is never unavailable.
4. Results are cached per complaint pair and language until the case data changes.

The researcher can add the analysis to the study draft. The output is advisory; the researcher and the committee decide.

## Project structure

```
src/
  lib/          supabase client, auth, i18n, data API, validation, constants
  i18n/         ar.js (default, RTL) and en.js
  components/   UI kit, layouts, complaint widgets, detail panels
  pages/        one file per screen
supabase/
  migrations/   schema → security (RLS) → workflow functions
  functions/    auth-sim (simulated Nafath + Twilio SMS codes), admin-users (create staff), ai-similar (AI analysis)
  seed.sql      demo data
tests/          Vitest suites
```
