# YC Reach — AI Cold Email Engine for GTM & Growth Internships

**YC Reach** is a local-first Next.js cold outreach workbench built specifically for candidates targeting **GTM Intern**, **Growth Intern**, and **Founder's Associate** roles at **US-based startups — especially Y Combinator companies**.

Most 2–15 person YC startups never publish formal intern job postings on job boards. Reaching founders directly with a crisp, product-specific growth hook and verifiable proof of work is the highest-leverage way in. YC Reach automates startup sourcing, founder discovery, GTM signal scraping, AI pitch drafting, and threaded Gmail sending while keeping **you in the loop before every email goes out**.

---

## Table of Contents

- [Why YC Reach?](#why-yc-reach)
- [End-to-End Workflow](#end-to-end-workflow)
- [Core Features](#core-features)
- [Tech Stack & Architecture Decisions](#tech-stack--architecture-decisions)
- [Prerequisites](#prerequisites)
- [Quick Start](#quick-start)
- [Configuration Guide (Gemini & Gmail SMTP)](#configuration-guide-gemini--gmail-smtp)
- [Available Scripts](#available-scripts)
- [Project Structure](#project-structure)
- [SQLite Database Schema](#sqlite-database-schema)
- [API Reference](#api-reference)
- [Deliverability & Cold Outreach Playbook](#deliverability--cold-outreach-playbook)
- [Security & Privacy Notes](#security--privacy-notes)
- [Troubleshooting](#troubleshooting)

---

## Why YC Reach?

Generic B2B sales tools are designed for blasting thousands of templates. Getting a GTM/Growth internship at an early-stage US startup requires the opposite:

1. **Targeting small, founder-led teams (`1–10` people)** where the CEO or CTO is still handling sales, onboarding, and growth personally.
2. **Knowing whether they actually have GTM gaps** (e.g., hiring 3 engineers on YC with 0 GTM hires, or running a self-serve PLG funnel with no visible changelog/lifecycle loop).
3. **Pitching a concrete Week-1 deliverable** rather than *"I'm passionate about your mission and eager to learn."*
4. **Citing real, quantified proof-of-work metrics** from your own projects (outbound campaigns, campus distribution, activation lifts, content experiments) without hallucinating claims.
5. **Sending directly from your real Gmail / `.edu` address** with safe daily caps and native `In-Reply-To` email threading for Day 3 and Day 7 follow-ups.

---

## End-to-End Workflow

```text
  [1. Discover]                 [2. Research]                  [3. Pitch Studio]
  Sync YC OSS API        ───▶   Scrape YC [data-page]    ───▶  Gemini AI GTM Diagnosis
  Filter US + 1-10 team         Crawl Site + /pricing          3 Week-1 Growth Hooks
  Or add custom US URL          DNS MX + Email Guesses         Cold Email + 2 Follow-ups
                                                                       │
                                                                       ▼
  [5. Pipeline CRM]             [4. Review Queue]
  Track Replied / Interview ◀── Approve & Edit Drafts
  Auto Follow-up Due Flags      Send via Gmail SMTP (In-Reply-To threading)
  Export CSV                    Or Open in Gmail Web Compose
```

---

## Core Features

### 1. US & YC Startup Discovery (`Discover YC & US`)
- **Live YC Directory Sync** (`src/lib/yc-sync.ts`): Pulls active companies from `yc-oss.github.io/api` with three sync presets:
  - **Sync Latest YC Batches** — pulls the 10 newest active batches in parallel (`meta.json` → batch JSONs).
  - **Sync Hiring YC** — pulls companies flagged as actively hiring (`hiring.json`).
  - **Sync All YC** — imports the full YC catalog (`all.json`).
- **US-Only Detection (`detectUsBased`)**: Checks `regions` for `"United States of America"` and parses `all_locations` for `, USA`, US state codes (`CA`, `NY`, `MA`, `TX`, `WA`, etc.), and major US startup hubs (San Francisco, NYC, Boston, Austin, Seattle, Los Angeles, Chicago, Remote US).
- **GTM-Focused Filters**:
  - Team size presets: `1–10 (Founder GTM)`, `11–50 (First Growth)`, `50+ (Scale-up)`, or `Any`.
  - Batch selector, industry/tag filter (`B2B`, `AI`, `Developer Tools`, `Fintech`, `Consumer`, `Healthcare`, `Marketplace`), hiring toggle, and full-text search.
- **Add Any US Startup**: Manually add non-YC US seed/Series A startups (a16z speedrun, Sequoia Arc, Techstars, indie startups) by URL and run the same site scraper and AI pitch workflow.

### 2. Deep Startup Research, Signals & Founder Email Finder (`src/lib/researcher.ts`)
Clicking **Enrich** or **Run Deep Research** runs three parallel/chained steps:
- **YC Company Page Scraper**: Parses `https://www.ycombinator.com/companies/<slug>` (`[data-page]` JSON) to extract:
  - Founder names, titles (`Founder/CEO`, `Founder/CTO`, etc.), full founder bios, LinkedIn URLs, and X/Twitter handles.
  - Open YC job postings (automatically flagging if a company has open engineering roles but `0` GTM/Growth/Sales hires).
  - **Launch YC Posts & YC News**: Extracts Launch YC bodies (including published founder emails), launch dates, and press/funding headlines (`newsItems`).
- **Website, Funding, Launch & Hiring Crawler**: Fetches the startup homepage plus discovered `/pricing`, `/blog`/`/changelog`/`/news`, and `/careers` subpages (`cheerio`) to extract:
  - **Structured Signal Events (`signalEvents`)**: Detects funding rounds/investor mentions (`funding`), product launches/changelogs (`launch`), careers/ATS links & GTM vs. engineering hiring gaps (`hiring`), and pricing motion (`gtm_motion`).
  - Hero headings, title, and meta description.
  - **Pricing Motion Classification**: `plg_self_serve` (transparent pricing / free trial / start free), `book_demo_sales` (demo / talk to sales CTAs), `hybrid`, or `unknown`.
  - Compliance/ICP clues (`SOC2`, `HIPAA`, `GDPR`, `Enterprise`) and any visible `mailto:` or contact emails.
- **DNS MX Lookup & Email Pattern Guesser**:
  - Queries live DNS MX records (`node:dns/promises` `resolveMx`) to verify domain mail deliverability and detect the mail host (`Google Workspace`, `Microsoft 365`, `Proton Mail`, `Zoho Mail`, `Fastmail`, `Email Forwarding`, or `Unverified / No MX`).
  - Generates ranked recipient email candidates (`{first}@domain`, `{first}.{last}@domain`, `{f}{last}@domain`, `{first}{l}@domain`, `founders@domain`), prioritizing emails published in Launch YC posts or scraped from the site and `{first}@domain` for small YC startups.

### 3. Candidate Proof-of-Work Vault (`Profile & Setup`)
- Stores your university, graduation year, US work authorization (`CPT/OPT`, Citizen, etc.), target locations, availability window, LinkedIn, portfolio/GitHub link, and preferred email tone (`YC Direct`, `Scrappy Teardown`, `Metric-First`).
- **Proof-of-Work Vault**: Maintain structured cards for your real projects/experiments (Title, Quantified Metric, Summary). Gemini matches the single most relevant win into each startup's email without inventing metrics.

### 4. Gemini AI GTM Strategist, Evidence Citations & Outreach Memory (`src/lib/ai.ts`)
Powered by the Vercel AI SDK (`ai` + `@ai-sdk/google`) using `generateText` and Zod-validated `Output.object()`:
- **Evidence-Backed GTM Diagnosis (`gtmAnalysis.evidence`)**: Every GTM diagnosis claim cites a concrete source type (`YC Profile`, `Website`, `YC Jobs`, `Launch / Funding`, `MX DNS`), a verbatim quote/clue from scraped data, and a verifiable source URL.
- **3 Categorized Week-1 Growth Hooks**: Each hook includes a standardized `category` (`Outbound Lead Gen`, `PLG Onboarding & Activation`, `Content & Social Distribution`, `Enterprise / Sales Enablement`, `Competitive / Market Teardown`, `Founder Ops & Launch`), hypothesis, Week-1 deliverable, and `evidenceBasis`. Click any hook card to pivot and regenerate around that angle.
- **Closed-Loop Learning (`outreach_learnings`)**: Injects top winning patterns (from `positive` replies), rejection lessons (from rejected drafts or negative replies), and live hook conversion metrics into every Gemini prompt and lists applied lessons on the draft (`learningsApplied`).
- **Complete 3-Touch Sequence**:
  - **Initial Email** (`75–125` words target, Subject A + alternative Subject B, plain text).
  - **Day 3 Follow-up #1** (`< 55` words, adds a concrete micro-asset/insight).
  - **Day 7 Follow-up #2** (`< 45` words, polite close-the-loop bump).
- **Deterministic Quality Scorer (`evaluateEmailQuality`)**:
  - Scores personalization (`10–100`), counts words, checks subject length (`<= 55` chars), and flags AI clichés (`"I hope this email finds you well"`, `"delve"`, `"synergy"`, `"passionate about"`, `"My name is"`, multiple URLs).
- **One-Click & Custom AI Refiners (`refineColdEmail`)**:
  - Presets (`Make it shorter under 85 words`, `Pitch an outbound SDR lead-gen sprint`, `Pitch a PLG onboarding & activation teardown`, `Make tone more direct`) plus a free-form instruction input.

### 5. Human-in-the-Loop Review Queue, Reply Classification & Gmail SMTP (`src/lib/mailer.ts`)
- **Approval-First Workflow**: Drafts land in `Review Queue` as `draft` or `approved`; nothing sends automatically without review. You can also **Reject & Learn** directly on any draft to log what fell short.
- **Reply Outcome Tracking**: Classify replies as `Positive / Chat Booked`, `Referral / Neutral`, `Not Hiring Right Now`, `Hard Rejection / No`, or `Bounced` — keeping **Positive Replies** cleanly separated from total replies.
- **Gmail SMTP Integration**: Uses `nodemailer` over SSL (`smtp.gmail.com:465`) with a Gmail App Password.
- **Reputation Protections**:
  - Configurable **Daily Send Cap** (default: `25` emails/day, tracked in SQLite `send_logs`).
  - Configurable **Batch Delay** (default: `8` seconds between emails during batch sends).
- **Native Gmail Threading**: Captures the `Message-ID` of every sent initial email and attaches `In-Reply-To` and `References` headers with `Re: <subject>` when sending Follow-up #1 or #2.
- **No-Credentials Fallback**: Every draft includes a one-click **Open in Gmail** (`mail.google.com/mail/?view=cm...`) compose link and **Copy** button.

### 6. Insights & Learning Dashboard + Pipeline CRM (`Insights & Learning`, `Pipeline CRM`)
- **Growth Hook Conversion Leaderboard**: Measures drafted, sent, total replies, **positive replies**, positive reply rate, and average quality score per `HookCategory`.
- **Outreach Memory Manager**: Inspect, add, or prune winning patterns and rejection lessons that feed future Gemini generations.
- **8-Stage CRM & CSV Export**: Tracks `Discovered` → `Researched` → `Draft Ready` → `Sent` → `Follow-up Due` → `Replied` → `Interview` → `Archived`, auto-flags due follow-ups, and exports everything (including hook category and reply outcome) via `/api/export`.

---

## Tech Stack & Architecture Decisions

| Layer | Choice | Notes |
| --- | --- | --- |
| **Framework** | Next.js `16.5.3` (App Router) | Uses React `19.3.1`, `cacheComponents: true`, `partialPrefetching: true`, and `connection()` in dynamic SQLite GET routes |
| **Styling & Icons** | Tailwind CSS v4 + `lucide-react` | Dark founder-console UI (`Geist` + `Geist Mono`) |
| **Database** | Node built-in `node:sqlite` (`DatabaseSync`) | Stored in `data/cold_email.db` with WAL mode; zero native `.node` C++ addon compilation needed |
| **AI SDK & LLM** | `ai` (`7.1.14`) + `@ai-sdk/google` (`4.0.145`) + `zod` | Type-safe structured outputs via `Output.object()` |
| **Scraping & DNS** | `fetch` + `cheerio` + `node:dns/promises` | Concurrent website/YC scraping and live MX verification |
| **Email Transport** | `nodemailer` (`10.6.7`) | Direct Gmail SMTP (`smtp.gmail.com:465`) with thread headers |
| **Windows SWC Support** | `scripts/next-run.mjs` + `@next/swc-wasm-nodejs` | Automatically falls back to WASM SWC + `--webpack` if Windows Application Control blocks native `.node` binaries |

---

## Prerequisites

- **Node.js `>= 22`** (uses built-in `node:sqlite`; tested on Node `v24.13.0`)
- **npm** (or compatible package manager)
- **Google Gemini API Key** from [Google AI Studio](https://aistudio.google.com/)
- *(Optional for direct sending)* A **Gmail / Google Workspace account** with 2-Step Verification and a **16-character App Password**

---

## Quick Start

1. **Install dependencies:**
   ```bash
   npm install
   ```

2. **(Optional) Configure environment variables:**
   Copy `.env.example` to `.env.local` if you prefer storing keys in env vars instead of the UI:
   ```bash
   cp .env.example .env.local
   ```
   *(You can skip this step and enter keys directly in the **Profile & Setup** tab inside the app.)*

3. **Start the development server:**
   ```bash
   npm run dev
   ```
   Open [http://localhost:3000](http://localhost:3000).

4. **First-run workflow in the UI:**
   - Go to **Profile & Setup**, fill in your details & **Proof-of-Work Vault**, paste your **Gemini API key**, and click **Test Gemini Connection**.
   - Go to **Discover YC & US** and click **Sync Latest YC Batches** (filters to active US startups by default).
   - Filter to **1–10 (Founder GTM)**, pick a startup, and click **Pitch Studio**.
   - Click **Generate AI Cold Email** (auto-scrapes YC founders, website GTM signals, and DNS MX records on first run).
   - Review/edit the pitch, then click **Approve to Queue**, **Send via Gmail**, or **Open in Gmail**.

---

## Configuration Guide (Gemini & Gmail SMTP)

Credentials resolve in priority order: **SQLite UI settings (`Profile & Setup`) override `.env.local`**.

### `.env.local` variables (optional)
```env
GOOGLE_GENERATIVE_AI_API_KEY=AIza...
GMAIL_USER=you@gmail.com
GMAIL_APP_PASSWORD=xxxx xxxx xxxx xxxx
```

### Supported Gemini Models
Selectable in **Profile & Setup** (plus a `Custom Model ID...` option):
- `gemini-2.5-flash` *(recommended default)*
- `gemini-3.5-flash`
- `gemini-3.8-flash`
- `gemini-2.5-pro`
- `gemini-4-hydrogen`

### Creating a Gmail App Password
1. Enable **2-Step Verification** on your Google Account (`myaccount.google.com/security`).
2. Open **App Passwords** (`myaccount.google.com/apppasswords`).
3. Create a new password (e.g., named `YC Reach`).
4. Paste the 16-character password into **Profile & Setup** (spaces are stripped automatically) and click **Test Gmail SMTP Connection**.

---

## Available Scripts

All Next.js commands run through `scripts/next-run.mjs` so Windows machines with Application Control policies automatically use `@next/swc-wasm-nodejs` + `--webpack`, while other systems run standard `next`:

| Command | Description |
| --- | --- |
| `npm run dev` | Start Next.js development server on port `3000` |
| `npm run build` | Create production build |
| `npm run start` | Start production server |
| `npm run typegen` | Generate Next.js route types |
| `npm run lint` | Run ESLint (`eslint-config-next`) |
| `npx tsc --noEmit` | Run strict TypeScript typecheck |

---

## Project Structure

```text
├── scripts/
│   └── next-run.mjs                  # Cross-platform Next runner (SWC WASM fallback on Windows)
├── src/
│   ├── app/
│   │   ├── api/
│   │   │   ├── analytics/route.ts    # GET reply funnel, hook conversion & learnings
│   │   │   ├── emails/
│   │   │   │   ├── route.ts          # GET queue/history, POST batch send
│   │   │   │   ├── generate/route.ts # POST AI cold email generation & refinement
│   │   │   │   └── [id]/
│   │   │   │       ├── route.ts      # PATCH update/approve/reply outcome/reject, DELETE
│   │   │   │       └── send/route.ts # POST send initial / follow_up_1 / follow_up_2
│   │   │   ├── export/route.ts       # GET CSV export of active outreach CRM
│   │   │   ├── health/route.ts       # GET DB stats & public config readiness
│   │   │   ├── learnings/route.ts    # GET/POST/DELETE Outreach Memory rules
│   │   │   ├── profile/route.ts      # GET/PUT candidate profile & Proof-of-Work vault
│   │   │   ├── settings/route.ts     # GET/PUT keys & limits, POST connection tests
│   │   │   └── startups/
│   │   │       ├── route.ts          # GET filtered startups, POST custom US startup
│   │   │       ├── sync/route.ts     # POST sync YC directory batches
│   │   │       └── [id]/
│   │   │           ├── route.ts      # GET detail+emails, PATCH stage/notes, DELETE
│   │   │           └── research/route.ts # POST YC + website + signal + DNS MX enrichment
│   │   ├── globals.css
│   │   ├── layout.tsx
│   │   └── page.tsx
│   ├── components/
│   │   ├── AppShell.tsx              # Navigation, quota/reply/readiness badges, toast manager
│   │   ├── DiscoverView.tsx          # YC sync, filters, startup cards, custom add modal
│   │   ├── InsightsView.tsx          # Positive vs total replies, hook leaderboard, memory
│   │   ├── PitchStudioView.tsx       # Signals, founders/MX, evidence-backed hooks & composer
│   │   ├── ReviewQueueView.tsx       # Approval queue, reply outcome modal, batch Gmail sender
│   │   ├── PipelineView.tsx          # Funnel metrics, CRM table, notes, CSV export
│   │   ├── ProfileSettingsView.tsx   # Proof-of-Work editor, Gemini & Gmail SMTP settings
│   │   └── ui-helpers.tsx            # Stage/status/reply/signal badges, Gmail compose URL builder
│   ├── lib/
│   │   ├── ai.ts                     # Gemini structured generation, refinement, quality scorer
│   │   ├── db.ts                     # node:sqlite singleton, schema, queries, stats
│   │   ├── mailer.ts                 # Nodemailer Gmail SMTP + In-Reply-To threading
│   │   ├── researcher.ts             # YC page scraper, website crawler, MX & email guesser
│   │   ├── types.ts                  # Shared TypeScript interfaces
│   │   └── yc-sync.ts                # YC OSS API sync + US location/region detector
│   └── types/
│       └── node-sqlite.d.ts          # TypeScript declarations for Node built-in node:sqlite
├── .env.example
├── next.config.ts
└── package.json
```

---

## SQLite Database Schema

Initialized automatically at `data/cold_email.db` on first request:

- **`startups`**: Stores YC/custom startup metadata (`yc_id`, `slug`, `name`, `website`, `domain`, `batch`, `one_liner`, `long_description`, `location`, `is_us_based`, `team_size`, `industry`, `tags_json`, `is_hiring`), research outputs (`founders_json`, `jobs_json`, `signal_events_json`, `website_signals_json`, `gtm_analysis_json`), selected recipient (`selected_contact_name`, `selected_contact_title`, `selected_contact_email`), CRM state (`pipeline_stage`, `notes`, `researched_at`, `last_contacted_at`, `next_follow_up_at`).
- **`outreach_emails`**: Stores generated & edited sequences (`recipient_*`, `subject`, `alt_subject`, `body`, `follow_up_1_body`, `follow_up_2_body`, `matched_proof_of_work`, `personalization_score`, `word_count`, `quality_flags_json`, `angle_used`, `hook_category`, `learnings_applied_json`, `status`, `reply_outcome`, `reply_notes`, `rejection_reason`, `smtp_message_id`, `sent_at`, `follow_up_1_sent_at`, `follow_up_2_sent_at`, `replied_at`, `error_message`).
- **`outreach_learnings`**: Stores winning patterns (`win_pattern`) and rejection takeaways (`rejection_lesson`) with hook category, summary, and example snippets injected into future Gemini prompts.
- **`send_logs`**: Per-send audit log (`email_id`, `step_type`, `recipient_email`, `subject`, `smtp_message_id`, `sent_date`) used to enforce the daily send cap.
- **`app_state`**: Key-value JSON store for `candidate_profile` and `settings`.

---

## API Reference

| Endpoint | Method(s) | Purpose |
| --- | --- | --- |
| `/api/health` | `GET` | Pipeline counts, reply/positive reply stats, daily quota status, and masked readiness flags |
| `/api/analytics` | `GET` | Positive vs. total reply rates, Growth Hook conversion breakdown, and Outreach Memory rules |
| `/api/learnings` | `GET`, `POST`, `DELETE` | List, add, or delete `win_pattern` and `rejection_lesson` rules |
| `/api/profile` | `GET`, `PUT` | Read or update candidate profile and Proof-of-Work vault |
| `/api/settings` | `GET`, `PUT`, `POST` | Read/save Gemini & Gmail SMTP config; `POST` `{ action: "test_gemini" \| "test_gmail" }` |
| `/api/startups` | `GET`, `POST` | Filter startups (`search`, `batch`, `usOnly`, `hiringOnly`, `industry`, `teamSize`, `stage`); add custom startup |
| `/api/startups/sync` | `POST` | Sync YC companies (`preset: "recent_batches" \| "hiring" \| "all"`) |
| `/api/startups/[id]` | `GET`, `PATCH`, `DELETE` | Fetch startup + drafts, update CRM stage/recipient/notes, delete startup |
| `/api/startups/[id]/research` | `POST` | Scrape YC founders/jobs/launches/news, crawl startup site, extract signals, run DNS MX & email guessing |
| `/api/emails/generate` | `POST` | Generate evidence-backed cold outreach sequence or refine an existing `emailId` with `instruction` |
| `/api/emails` | `GET`, `POST` | List drafts/sent emails; batch send `emailIds` sequentially via Gmail SMTP |
| `/api/emails/[id]` | `PATCH`, `DELETE` | Edit draft copy, approve, classify reply outcome (`positive`, `not_now`, `negative`, etc.), reject & learn, or delete |
| `/api/emails/[id]/send` | `POST` | Send `initial`, `follow_up_1`, or `follow_up_2` via Gmail SMTP |
| `/api/export` | `GET` | Download outreach CRM, hook categories, and reply outcomes as `yc-gtm-intern-outreach.csv` |

---

## Deliverability & Cold Outreach Playbook

- **Keep daily volume low & high-conviction**: Start at `10–25` emails/day from an aged Gmail or `.edu` account. Quality beats volume when emailing YC founders.
- **Check MX before sending**: Prefer guesses where MX shows `Google Workspace` or `Microsoft 365`, and verify `{first}@domain` on LinkedIn/X if unsure.
- **Stay under 120 words**: Founders triage cold emails on mobile. One product-specific hook + one Week-1 growth deliverable + one quantified Proof-of-Work metric + a low-friction ask.
- **Avoid spam triggers**: Keep links to at most 1 (your portfolio or GitHub), skip attachments on cold first touches, and use plain text.

---

## Security & Privacy Notes

- **Secrets never leave your machine** (except API calls to Google Gemini and SMTP to `smtp.gmail.com` when triggered by you).
- `GET /api/settings` never returns raw `geminiApiKey` or `gmailAppPassword`; it returns masked previews (`AIza...xxxx`) and source indicators (`db` vs `env`).
- Both `.env*` (except `.env.example`) and `/data` (`data/cold_email.db`) are excluded in `.gitignore`.

---

## Troubleshooting

- **`ExperimentalWarning: SQLite is an experimental feature`**: Expected informational output from Node's built-in `node:sqlite` module; does not affect functionality.
- **Windows Native SWC Blocked (`An Application Control policy has blocked this file`)**: Handled automatically by `scripts/next-run.mjs`, which switches Next.js to `@next/swc-wasm-nodejs` + `--webpack`. Use `npm run dev` / `npm run build` rather than invoking `next` directly.
- **Gmail SMTP Authentication Error (`535-5.7.8`)**: Ensure 2-Step Verification is enabled on the Google account and you are using a 16-character **App Password**, not your regular Google login password.
- **Gemini Model Not Found / Quota Error**: Switch models in **Profile & Setup** (for example `gemini-2.5-flash`) and click **Test Gemini Connection**.
