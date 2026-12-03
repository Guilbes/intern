# Architecture

## Overview

```mermaid
flowchart LR
  subgraph Browser
    UI[React UI<br/>server-rendered pages + small client components]
  end
  subgraph Vercel["Next.js on Vercel"]
    Pages[Server Components<br/>read through the user's session]
    Actions[Server Actions and API routes<br/>validation, rate limits, authorization]
    Worker[Queue worker<br/>/api/cron/process-jobs]
    Cron[Vercel Cron<br/>weekly, daily, every 10 min]
  end
  subgraph Supabase
    Auth[Auth]
    DB[(PostgreSQL<br/>row-level security)]
    Storage[(Storage<br/>private resumes bucket)]
  end
  subgraph External["External services (server side only)"]
    ATS[Greenhouse / Lever / Ashby<br/>official job feeds]
    USA[USAJOBS API]
    Search[Tavily or Brave search]
    OpenAI[OpenAI API]
    Archive[Internet Archive]
  end
  UI --> Pages
  UI --> Actions
  Pages --> DB
  Actions --> DB
  Actions --> Storage
  Actions --> Auth
  Cron --> Worker
  Actions -- enqueue --> DB
  Worker -- claim jobs --> DB
  Worker --> ATS & USA & Search & OpenAI & Archive
```

The browser only ever talks to the Next.js app. Supabase, OpenAI and the search and job-feed APIs are called from the server, so no API key reaches frontend code and the Content-Security-Policy can restrict `connect-src` to the app's own origin.

There are two database identities:

- **The signed-in user's session** (anon key + their cookie). Every page, server action and API route that serves a user reads and writes through it, so PostgreSQL row-level security decides what is visible. Authorization is not left to application code alone.
- **The service role**, used only by the research worker, scheduled jobs, account deletion and saving reports. It is never used to read data on behalf of a user request.

## Code layout

```
src/
  app/
    (auth)/            sign in, sign up, password reset
    (app)/             the signed-in app: one folder per screen, each with its own server actions
    api/               upload, research runs, assistant, AI drafts, cron endpoints, health
  components/          UI kit (ui/), layout, and per-feature components
  lib/                 shared, framework-free code: domain enums and schemas, skill taxonomy, dates, env
  server/              server-only logic, grouped by domain
    research/          sources (ATS feeds, USAJOBS, search), normalisation, dedupe, ingest, pipeline
    verification/      link classification, warning flags, evidence rules, scoring, verify
    matching/          candidate profile, match scoring
    resume/            file parsing, extraction, analysis, version diff
    roadmap/ reports/ assistant/ applications/ notifications/ maintenance/
    queue/             job queue and worker
    ai/                OpenAI client, structured extractors, drafts
    http/safe-fetch.ts outbound requests with SSRF protection
supabase/migrations/   schema, policies, functions, storage bucket, skill seed
tests/                 unit/, db/ (integration, real Postgres), e2e/ (Playwright)
```

Scoring, classification and parsing are pure functions with no I/O, which is why they can be unit tested exhaustively and why their results are reproducible.

## Database structure

All tables are in `public` with row-level security enabled.

```mermaid
erDiagram
  profiles ||--o{ resumes : owns
  resumes ||--o{ resume_versions : "has versions"
  resume_versions ||--o{ resume_skills : lists
  companies ||--o{ internship_listings : posts
  companies ||--o{ hiring_evidence : "has evidence"
  internship_listings ||--o{ listing_sources : "seen at"
  internship_listings ||--o{ verification_checks : "checked by"
  internship_listings ||--o{ listing_skills : requests
  skills ||--o{ listing_skills : ""
  skills ||--o{ resume_skills : ""
  skills ||--o{ user_skill_progress : ""
  profiles ||--o{ resume_matches : "scored against"
  internship_listings ||--o{ resume_matches : ""
  profiles ||--o{ applications : tracks
  applications ||--o{ application_events : "has history"
  internship_listings |o--o{ applications : "may link to"
  profiles ||--o{ learning_goals : sets
  profiles ||--o{ user_certifications : holds
  profiles ||--o{ progress_snapshots : "weekly"
  profiles ||--o{ notifications : receives
  profiles ||--o{ weekly_reports : receives
  profiles ||--o{ assistant_messages : writes
  profiles ||--o{ user_company_watchlist : follows
  companies ||--o{ user_company_watchlist : ""
  research_runs ||--o{ research_run_events : logs
  research_runs ||--o{ jobs : "split into"
```

### Shared research data (readable by every signed-in user, writable only by the worker)

| Table                                  | Purpose                                                                                                                                                                                                                                       |
| -------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `companies`                            | Company catalogue with its official job-board identity (`ats_provider`, `ats_board_token`) and the result of the last attempt to read it.                                                                                                     |
| `internship_listings`                  | One row per distinct internship. Holds the official and apply URLs, original posting date and where that date came from, deadline, extracted requirements, `dedupe_key`, `repost_count`, status, and the current verification score and tier. |
| `listing_sources`                      | Every place a listing was seen (official feed, job board, university board), with first and last seen times.                                                                                                                                  |
| `verification_checks`                  | Append-only history. Each check stores the link result, open status, warning flags and the full score breakdown, so a score can always be explained after the fact.                                                                           |
| `hiring_evidence`                      | One row per piece of evidence: type, source name, source URL, publication date, date collected, what it demonstrates, confidence, how it was classified, and whether the source link still works.                                             |
| `skills`, `listing_skills`             | Skill catalogue in eight categories with learning resources, and which listings require or prefer each skill.                                                                                                                                 |
| `research_runs`, `research_run_events` | Each run with its trigger, status, statistics and a readable log.                                                                                                                                                                             |

### Private data (each row belongs to one user and only that user can reach it)

| Table                                                                                | Purpose                                                                                                                                                                                  |
| ------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `profiles`                                                                           | Education, location, work authorization, search preferences, notification preferences. Created by a trigger when the auth user is created.                                               |
| `resumes`, `resume_versions`, `resume_skills`                                        | Uploaded resumes. A version stores the storage path, SHA-256, extracted text, the structured profile (with the user's corrections), the analysis, and whether it is the primary version. |
| `resume_matches`                                                                     | Match score and full breakdown for a user and a listing, tied to the resume version it was calculated from.                                                                              |
| `applications`, `application_events`                                                 | The tracker. Status changes are logged by a database trigger.                                                                                                                            |
| `user_skill_progress`, `learning_goals`, `user_certifications`, `progress_snapshots` | The roadmap and its weekly history.                                                                                                                                                      |
| `dismissed_listings`, `user_company_watchlist`                                       | Hidden listings and followed companies.                                                                                                                                                  |
| `notifications`, `weekly_reports`, `assistant_messages`                              | Users can read them; only `read_at` on a notification is user-writable.                                                                                                                  |

### Internal (no access for users at all)

| Table         | Purpose                                           |
| ------------- | ------------------------------------------------- |
| `jobs`        | The work queue.                                   |
| `rate_limits` | Fixed-window counters used by `check_rate_limit`. |

Resume files live in the private `resumes` storage bucket under `<user id>/<version id>.pdf|docx`. Storage policies allow a user to read, upload and delete only inside their own folder, and there is deliberately **no update policy**, so an uploaded file can never be modified. Downloads use signed links that expire after 60 seconds.

## The research pipeline

A run is split into small jobs in the `jobs` table. A job belongs to a stage, and `claim_next_job` (a `FOR UPDATE SKIP LOCKED` function) only hands out a job when every lower stage of the same run has finished. That gives fan-out and fan-in without a message broker.

| Stage      | Jobs                                                  | What happens                                                                                                                                                                                                                                                                                                                                                                    |
| ---------- | ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0 Discover | `discover_ats`, `discover_search`, `discover_usajobs` | Read official company feeds (followed companies first), USAJOBS, and search results. Search results that point at an official board become feed lookups; other results are kept only if they look like a single posting. Postings are filtered to internships, classified into a category, deduplicated and stored. Listings that disappeared from an official feed are closed. |
| 1 Evidence | `collect_evidence`                                    | For companies with listings, search for public hiring evidence, classify it, check each source link, and record that the company has live official postings.                                                                                                                                                                                                                    |
| 2 Verify   | `verify_listings`                                     | Check each application link, detect warning signs, summarise evidence, compute the score and tier, append a `verification_checks` row.                                                                                                                                                                                                                                          |
| 3 Users    | `update_users`                                        | Recalculate each user's matches, write progress snapshots, build weekly reports (scheduled runs) and create notifications.                                                                                                                                                                                                                                                      |
| 4 Finalize | `finalize`                                            | Close the run and record its statistics.                                                                                                                                                                                                                                                                                                                                        |

Reliability: failed jobs are retried with exponential backoff up to their attempt limit; a job whose worker died is released after a lock timeout; the worker works to a time budget below the function limit and then calls itself to continue; the ten-minute cron picks up anything left over. A failing source (for example a feed returning an error) is logged on the run and does not stop the rest.

### Deduplication and reposts

Every posting gets a `dedupe_key`. Postings from an official feed use the board and its job id. Others use the normalised company name, title and location. A unique index on the key makes duplicates impossible even with concurrent workers. A second sighting of the same key updates `last_seen_at` and adds a `listing_sources` row. A role that reopens after being closed, that reappears under a new id after an earlier copy closed, or whose official posting date jumps forward by weeks is counted as a repost: `repost_count` goes up, which lowers the score and can raise a warning flag.

### Outbound requests

Everything fetched on the server goes through `safeFetch`: http(s) only, standard ports, no credentials in URLs, hostnames resolved and rejected if they point at private, loopback, link-local or metadata addresses, redirects followed manually with the same checks, and response size and time limits.

## Verification

### Score (0 to 100)

The score is a sum of seven components minus penalties. Every listing page shows this table with the points earned and the reason for each line.

| Component                       | Max | Full points when                                                                                                                          |
| ------------------------------- | --- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| Official company posting        | 25  | Read directly from the employer's own feed (20 if found elsewhere and then confirmed on the company site; 4 if seen only on a job board). |
| Confirmed open for applications | 20  | Currently present in the live official feed (12 if the page shows an active apply option; 0 if closed or removed).                        |
| Working application link        | 15  | The link loads the posting (less if it redirects to a generic page or could not be checked; 0 if broken).                                 |
| Recent posting date             | 15  | Posted within 14 days, tapering to 0 after 90 days (4 if the date is not available).                                                      |
| Supporting hiring evidence      | 15  | At least one verified recent-hire record (7 to 10 for recruiting activity; 0 if none was found).                                          |
| Reposting history               | 5   | No reposts observed.                                                                                                                      |
| Consistency across sources      | 5   | Copies on other sites agree with the official one.                                                                                        |

Penalties come from warning flags: 15 points for a high-severity flag, 7 for medium, 3 for low, capped at 40 in total. Flags include requests for payment or sensitive personal information, contact through chat apps or personal email addresses, unrealistic pay, commission-only pay, an invalid or generic application link, a vague description, a very old posting and repeated reposting.

### Tier

The tier is decided by rules, not by the score, so it cannot drift:

| Tier                                        | Rule                                                                                                                                                                            |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Potentially stale or suspicious listing** | Closed or removed from the official feed, broken link, any high-severity warning flag, or older than 150 days and not confirmed open. Checked first.                            |
| **Verified recent hire**                    | Confirmed live on the company's own system **and** at least one high-confidence, dated (within a year) evidence record of the company bringing on interns or entry-level staff. |
| **Verified active job posting**             | Confirmed live on the company's own system.                                                                                                                                     |
| **Evidence of recent recruiting activity**  | Not confirmed on the official site, but medium- or high-confidence recruiting evidence exists.                                                                                  |
| **Unconfirmed hiring activity**             | None of the above.                                                                                                                                                              |

### Evidence confidence

Confidence is assigned by fixed rules from stated facts, so a model cannot talk it up:

- **High** requires all of: an official source (the company's own domain or careers system), published within a year, an explicit statement that people joined, a mention of interns or entry-level staff, and classification by a model that read the text. Keyword-only classification can never be high.
- A **public profile update** is at most medium, because it does not show how or through which listing the person was hired.
- **Live official postings** count as recruiting activity (medium), never as a hire.
- Undated or old material is low. Evidence whose source link has stopped working is not counted.

When nothing is found, the listing says evidence is unavailable.

## Matching (0 to 100)

A match compares the user's primary resume (plus profile fields such as degree and graduation date) with a listing's extracted requirements.

| Criterion                                    | Weight |
| -------------------------------------------- | ------ |
| Required skills                              | 35     |
| Education                                    | 15     |
| Preferred skills                             | 10     |
| Experience                                   | 10     |
| Certifications                               | 8      |
| Projects                                     | 7      |
| Coursework                                   | 5      |
| Eligibility (work authorization, enrollment) | 5      |
| Location and work arrangement                | 5      |

Criteria a posting does not mention are left out and the remaining weights are rescaled, so a short posting is not scored as a poor match. Required and preferred qualifications are reported separately. Missing preferred qualifications cost at most their small weight and never exclude a listing. Every match stores what matched, what is missing and specific suggestions.

Skill names are compared through a taxonomy with aliases ("AD" and "Active Directory" are the same skill), not by exact text.

## Resume handling

Upload is checked by size, extension and file signature (magic bytes), hashed to detect an exact duplicate, stored in the private bucket, and parsed (`unpdf` for PDF, `mammoth` for DOCX). Structured data is extracted by the AI model when configured, otherwise by a rule-based extractor. The user can correct any extracted field; corrections are stored separately from the model's output and can be reset. The original file is never rewritten.

## AI use

AI is used for extraction and classification with strict JSON schemas, for the assistant's free-form answers, and for application drafts. In every prompt, outside text (postings, search snippets, resume text) is passed as data and the model is told it is not an instruction. The assistant receives only a snapshot built from the user's own stored rows through their session, and is instructed to say when something is not in that data, never to claim a hire without an evidence record, never to present a score as a prediction, and never to offer to apply or contact anyone. Model output is rendered as text, never as HTML.

The six built-in assistant questions have deterministic answers assembled from stored rows, used when no AI key is configured.

## Security summary

- Row-level security on every table; internal tables have no user grants; privileged functions are not executable by users.
- Private storage bucket with per-user folder policies and immutable objects; short-lived signed download links.
- Service-role key and all API keys only in server code; `server-only` imports prevent accidental bundling.
- Input validation with Zod on every server action and API route.
- Per-user rate limits on actions, uploads, research runs and AI calls; per-address limits on sign-in and sign-up.
- Cron endpoints require a secret compared in constant time.
- SSRF protection on all outbound fetches.
- Open-redirect protection on post-sign-in redirects; notification links are restricted to in-app paths; external links are http(s) only and open with `noopener noreferrer`.
- Security headers: Content-Security-Policy, `X-Frame-Options: DENY`, `nosniff`, Referrer-Policy, Permissions-Policy, HSTS.
- Account deletion removes stored files, then the auth user; every owned row is removed by cascading foreign keys.
