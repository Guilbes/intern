# Internship Finder

A full-stack web app that helps students find **legitimate, currently open** internships in IT support, help desk, cybersecurity, GRC, IT risk, systems and network administration and related fields, then compare them with their resume, build the skills employers ask for, and keep track of applications.

It is built around three rules:

1. **Evidence, not assumptions.** A listing is not treated as real because it appears on a popular job board. Each one is checked against the employer's own careers system, and every claim shown to the user links to the source it came from.
2. **Say when something is unknown.** If hiring evidence cannot be found, the app says it is unavailable. It never invents proof, and no score is presented as a prediction of being hired.
3. **The user stays in control.** The app never submits applications, never contacts employers and never changes an uploaded resume.

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the design, the database structure and how scores are calculated.

## What is in the app

| Area                        | What it does                                                                                                                                                                                                                                             |
| --------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Dashboard**               | Counts of discovered, verified and matching internships and submitted applications, upcoming deadlines, skills in progress, next steps and "Your Weekly Opportunities".                                                                                  |
| **Find Internships**        | Search and filter stored listings by category, verification tier, work arrangement and skill. Each listing has a verification profile (score breakdown, evidence records with sources, check history) and a match breakdown.                             |
| **AI Research Agent**       | Start a research run by hand or let the weekly schedule do it. Reads official company job boards (Greenhouse, Lever, Ashby), USAJOBS, and web search results for job boards and .edu/.gov boards; deduplicates, verifies and scores what it finds.       |
| **Resume Center**           | Upload PDF or DOCX, keep versions, rename, set a primary version, compare versions, review and correct the extracted data, and read an analysis report. The uploaded file is immutable.                                                                  |
| **Skills Roadmap**          | "My Career Roadmap": skills ranked by how many real listings request them, your level, learning resources, goals, certifications and weekly progress charts.                                                                                             |
| **Application Tracker**     | Statuses from Interested to Accepted, notes, contacts, deadlines, interviews and follow-up reminders, a month calendar and full history. Optional AI drafts (cover letter, likely interview questions, follow-up email) that you copy and send yourself. |
| **Career Assistant**        | Answers questions from your stored data. Six built-in questions work without any AI key; free-form questions need one.                                                                                                                                   |
| **Weekly Reports**          | Seven sections: new internships, best verified, best matches, companies with hiring evidence, most requested skills, skills to learn next, and applications to consider.                                                                                 |
| **Notifications, Settings** | In-app notifications (optional email), profile and search preferences, followed companies, integration status, account deletion.                                                                                                                         |

## Tech stack

Next.js 16 (App Router, React 19, TypeScript strict) · Tailwind CSS 4 with shadcn-style components on Radix · Supabase (PostgreSQL with row-level security, Auth, Storage) · OpenAI API (optional) · Tavily or Brave search API (optional) · Postgres-backed job queue driven by Vercel Cron · Vitest and Playwright.

## Run it locally

Requirements: Node.js 22.9 or newer, Docker.

```bash
npm install
```

Start a local Supabase-compatible stack (Postgres, Auth, REST, Storage) and a small gateway that puts them on one port. The keys in these files are throwaway local values.

```bash
cp supabase/local/env.local.example .env.local
```

```bash
npm run local:up
```

```bash
npm run local:gateway
```

In another terminal, apply the database migrations and start the app:

```bash
npm run db:migrate
```

```bash
npm run dev
```

Open http://127.0.0.1:3000 and create an account (the local auth server confirms email addresses automatically).

If you use the Supabase CLI instead, `supabase start` followed by `supabase db push` is equivalent; put the URL and keys it prints into `.env.local`.

## Configuration

All secrets are server-side environment variables. Nothing with a key in it is sent to the browser: the only `NEXT_PUBLIC_` values are the Supabase URL, the Supabase anon key (safe by design; row-level security protects the data) and the app's own URL. Copy `.env.example` and fill it in.

| Variable                                                      | Required       | Purpose                                                                                                                                                                    |
| ------------------------------------------------------------- | -------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`   | Yes            | Supabase project.                                                                                                                                                          |
| `SUPABASE_SERVICE_ROLE_KEY`                                   | Yes            | Server only. Used by the research worker and scheduled jobs. Bypasses row-level security, so never expose it.                                                              |
| `NEXT_PUBLIC_APP_URL`                                         | Yes            | Public origin of the app (auth redirects, worker self-calls).                                                                                                              |
| `CRON_SECRET`                                                 | Yes            | Long random string protecting `/api/cron/*`. Vercel Cron sends it as a Bearer token.                                                                                       |
| `DATABASE_URL`                                                | For migrations | Postgres connection string used by `npm run db:migrate`.                                                                                                                   |
| `OPENAI_API_KEY`, `OPENAI_MODEL`                              | Optional       | AI extraction of resumes and requirements, evidence classification, free-form assistant questions, application drafts. Set `OPENAI_MODEL` to a model your account can use. |
| `SEARCH_PROVIDER`, `TAVILY_API_KEY` or `BRAVE_SEARCH_API_KEY` | Optional       | Web search for discovering postings on job boards and for public hiring evidence.                                                                                          |
| `USAJOBS_API_KEY`, `USAJOBS_USER_AGENT`                       | Optional       | Federal internships from the official USAJOBS API.                                                                                                                         |
| `RESEND_API_KEY`, `EMAIL_FROM`                                | Optional       | Email delivery of notification summaries.                                                                                                                                  |

### What works without the optional keys

The app is usable with only Supabase configured, and it tells the user what is switched off (Settings → Integrations):

- **No OpenAI key:** resumes and posting requirements are parsed by built-in rule-based extractors; the assistant answers its six built-in questions directly from stored data; free-form assistant questions and application drafts show a clear "not configured" message instead of a control that does nothing. Keyword-classified evidence can never be rated high confidence.
- **No search key:** research reads official company job boards only. No job-board discovery or outside hiring-evidence search happens, and listings say that such evidence is unavailable.
- **No USAJOBS key:** government listings are not searched.
- **No email key:** notifications are in-app only.

## Sources and their limits

| Source                                           | How it is read                                        | Notes                                                                                                                                                                                                         |
| ------------------------------------------------ | ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Company career sites on Greenhouse, Lever, Ashby | Official public JSON feeds published by the employer  | Treated as the authoritative record that a posting exists and is open. No key needed.                                                                                                                         |
| USAJOBS                                          | Official API                                          | Needs a free key.                                                                                                                                                                                             |
| LinkedIn, Indeed, Wellfound                      | Through the search API only (titles, links, snippets) | These sites forbid scraping and block automated readers, so the app does not fetch their pages. A job-board result is a _lead_: it scores low until the same role is confirmed on the employer's own site.    |
| University and government boards                 | Search results restricted to .edu / .gov              | Same lead treatment.                                                                                                                                                                                          |
| **Handshake**                                    | **Not supported**                                     | Handshake requires a student login through the university and has no public API, so the app cannot read it. Internships found there can be added to the tracker by hand. The Research page says this plainly. |

## Tests and checks

```bash
npm run check
```

runs type checking, ESLint, Prettier and the unit tests. The other suites need the local stack running:

```bash
npm run test:db
```

runs integration tests against the real local database: row-level security for every table, storage privacy, the research pipeline end to end with a stubbed company feed, the job queue and the rate limiter.

```bash
npm run build
```

```bash
npm run test:e2e
```

runs Playwright against the built app (it starts `npm run start` if nothing is listening on port 3000): sign-up and sign-in, resume upload and matching, the tracker, assistant, reports, notifications, settings, account deletion, and checks that one user cannot open another user's data.

The database and browser tests create and delete users, so `tests/support/env.ts` refuses to run them against anything but a local Supabase URL.

## Deploying to Vercel and Supabase

1. **Supabase:** create a project. Apply the migrations with `DATABASE_URL=<connection string> npm run db:migrate` (or `supabase db push`). They create every table, policy, function, the private `resumes` storage bucket and the skill catalogue.
2. **Supabase Auth:** set the Site URL to your deployed origin and add `https://<your-domain>/auth/callback` to the redirect URLs. Keep email confirmation on.
3. **Vercel:** import the repository and set the environment variables from the table above. `NEXT_PUBLIC_APP_URL` must be the deployed origin.
4. **Scheduling:** `vercel.json` registers three cron jobs, which Vercel calls with `Authorization: Bearer $CRON_SECRET`:

   | Path                        | Schedule (UTC)   | What it does                                                                                                       |
   | --------------------------- | ---------------- | ------------------------------------------------------------------------------------------------------------------ |
   | `/api/cron/weekly-research` | Mondays 10:00    | Starts the weekly research run for everyone who has it turned on.                                                  |
   | `/api/cron/daily`           | Daily 12:00      | Expires listings past their deadline, sends deadline, interview and follow-up reminders, cleans up old queue rows. |
   | `/api/cron/process-jobs`    | Every 10 minutes | Drains the job queue. It is a safety net: a run normally drives itself.                                            |

   The ten-minute schedule needs a Vercel plan that allows sub-daily cron jobs; check the cron limits of your plan before deploying. On a plan limited to daily jobs, remove the `process-jobs` entry and trigger the three endpoints from Supabase instead (`pg_cron` with `pg_net`, sending the same Bearer header), or from any external scheduler.

5. Add companies you care about in Settings → Followed companies, then start a research run.

## Things to know

- **A verification score is not a hiring prediction.** It summarises what could be confirmed about a posting. The exact calculation is shown on every listing and described in the architecture document.
- **"Verified recent hire" is about the company, not the listing.** It requires a live official posting _and_ medium- or high-confidence public evidence that the company recently brought on interns or entry-level staff. A personal profile update can never be rated high confidence, because it does not show how someone was hired.
- **Posting dates** come from the employer's feed where available. Where a source does not publish one, the app shows "Not available" instead of guessing.
- **No company list is bundled.** Companies enter the catalogue when a user follows one (the board is read once to confirm it exists) or when web search finds a posting on an official board.
- **Rate limits** apply per user to uploads, research runs, AI calls and actions, and per address to sign-in and sign-up.
