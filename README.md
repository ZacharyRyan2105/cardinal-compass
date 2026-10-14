# 🌲 Cardinal Compass: AI Degree Planner for Stanford Undergrads

🔗 **Live app:** https://cardinal-compass.vercel.app · **Repo:** https://github.com/ZacharyRyan2105/cardinal-compass (private; shared with `henryrobbins`)

An AI degree planner built as an **MS&E 203 individual prototype**. A student creates a profile, uploads the courses they've taken, and lists their must-take classes. **Google Gemini** then builds a quarter-by-quarter 4- or 5-year plan that:

- satisfies major, WAYS, PWR, COLLEGE, and Language requirements,
- keeps every quarter under the student's hours/week budget,
- respects prerequisites and the quarters each course is offered, and
- is organized around their target career and its internship recruiting timeline.

The dashboard shows the plan as a colorful grid. Hover any class to see hours/week, key skills, prerequisites, and professors; swap it for a similar course; or drag it to another quarter. A chat sidebar lets the student make changes in plain English ("make sophomore winter lighter"), and Gemini edits the plan live through function calling.

| | |
|---|---|
| **Design** | Stanford warm neutrals with Cardinal red (#8C1515) accents, Inter, muted per-department course tints, light and dark themes (tokens in `app/globals.css`) |
| **Stack** | Next.js 16 (App Router, TypeScript) · Tailwind CSS 4 · Clerk (auth) · Supabase Postgres (database) · Google Gemini via `@google/genai`, or any model on the **Stanford AI API Gateway** (OpenAI-compatible) · Vercel (hosting) |
| **Data** | Stanford ExploreCourses (2,616 courses scraped from 35 departments) · reference courseload table (74 popular courses) · O\*NET / NCES CIP–SOC / Lightcast-style career and skills mapping |
| **AI** | Live (Gemini): plan generation (structured JSON), chat with 8 plan-editing tools (function calling), fallback spreadsheet → course mapping. One-time prep (offline): hours/difficulty/skills estimates for 2,542 courses |

---

## Contents
1. [Features](#1-features)
2. [Architecture](#2-architecture)
3. [Data sources & methodology](#3-data-sources--methodology) (including **how hours/week is calculated**)
4. [How the AI is used](#4-how-the-ai-is-used)
5. [Database schema](#5-database-schema)
6. [Setup: accounts, keys, running locally, deploying](#6-setup)
7. [Usage walkthrough](#7-usage-walkthrough)
8. [Weaknesses & future work](#8-weaknesses--future-work)
9. [Build log](#9-build-log)

---

## 1. Features

| Feature | Where |
|---|---|
| Required sign-up/login (Clerk). Onboarding is forced on first login | `proxy.ts`, `lib/auth.ts`, `app/onboarding` |
| 5-step onboarding: year, major, 4/5-year and summer toggles, industry → career, hours/week budget, courses taken, must-take courses | `components/OnboardingWizard.tsx` |
| **Upload `.xlsx` / `.xls` / `.csv`**: four-year grid planners (quarter columns × year blocks, e.g. the common "Graduation Plan – 4 Year Course Planner" sheet) are read instantly by a layout parser; transcript/list exports by a regex parser; any other layout by the **AI table reader**, which sees the sheet cell by cell (`r12c3: ECON 50`) so it can follow 2-D layouts. The review step sorts courses into completed / in progress / planned from your current year, imports planned courses as fixed parts of your plan, applies the sheet's WAYS choices, optionally adds a "classes to take" wishlist as priority courses, and keeps off-catalog courses as custom courses | `lib/uploadGrid.ts`, `lib/upload.ts`, `OnboardingWizard.tsx` |
| AI-generated 4/5-year plan with a per-course **"why this quarter"** rationale (requirement, prerequisite chain, internship timing) | `lib/planGen.ts`, `app/api/plan/generate` |
| **Completed / in progress / planned** states on every page (completed courses muted with a check; current-quarter courses outlined; `lib/progress.ts`), plus a **progress tracker**: completed units and % of the degree, in-progress units, planned total and planned % of the degree, and requirements done vs. planned | `lib/progress.ts`, `components/Progress.tsx` |
| Dashboard grid (year rows × Aut/Win/Spr/[Sum] columns) with pastel department colors, **workload bars** (green → red by hrs/week vs. target), units per quarter and year | `components/dashboard/*` |
| **Hover card** per course: hrs/week (with range and data source), difficulty, units, quarters offered, key skills, prerequisites, professors (star them), WAYS, rationale | `CourseHoverCard.tsx` |
| **Find similar → Swap** suggestions (same requirement slot / WAYS / skills, ranked by workload closeness, career fit, favorite professors) | `lib/similar.ts` |
| Drag-and-drop between quarters with validation (offered? prereqs in order? units ≤ 20?) | `Dashboard.tsx`, `lib/planTools.ts` |
| **Chatbot** that edits the plan in real time through Gemini function calling | `lib/chat.ts`, `app/api/chat`, `ChatPanel.tsx` |
| **Requirements page**: every major + general-ed requirement as a drop target; drag courses between requirements, **General electives** (units only) and **Not yet applied** (excluded), and choose which WAYS a course counts toward (eligible targets only, max 2 WAYS); manual choices are marked and can be reset; "ask the assistant" for unmet ones | `app/requirements`, `components/RequirementsBoard.tsx`, `lib/requirements.ts`, `app/api/requirements` |
| **Career-fit page**: skill coverage %, which courses build each employer skill, gap-filling suggestions, internship recruiting timeline, fit against other careers | `app/career`, `lib/careerFit.ts` |
| **Saved professors**: search and star professors; the planner and chat favor their courses | `app/professors`, `lib/professors.ts` |
| **Export** the plan as CSV or PDF | `app/api/export` |
| Profile and plan persisted in Supabase, so you see your info whenever you log in | `lib/db.ts`, `supabase/migrations/001_init.sql` |

**Supported majors (6):** Computer Science (BS, AI track), Management Science & Engineering (BS), Economics (BA), Economics (BS), Mechanical Engineering (BS), Human Biology (BA).

---

## 2. Architecture

```
 Browser (React client components)
   │  onboarding wizard · plan grid (dnd-kit) · hover cards · chat · SheetJS (xlsx parsing)
   ▼
 Next.js 16 on Vercel ── proxy.ts (Clerk session) ──────────────────────────┐
   │  Server components: /dashboard /career /professors /onboarding           │
   │  Route handlers:                                                         │
   │   /api/profile        save onboarding answers + taken courses            │
   │   /api/upload         spreadsheet rows ──► Gemini ──► course codes       │
   │   /api/plan/generate  profile + gaps + candidates ──► Gemini ──► plan    │
   │   /api/plan           manual edits (move/add/remove/swap)                │
   │   /api/chat           Gemini + function-calling tools ──► plan edits     │
   │   /api/courses/...    catalog search, similar courses                    │
   │   /api/professors     search / star                                      │
   │   /api/export         CSV / PDF                                          │
   ▼                                                                          ▼
 lib/ (shared, server-side)                                            Clerk (auth)
   catalog.ts      bundled course catalog + majors + careers
   requirements.ts deterministic requirement checker
   planner.ts      scheduling engine (offered terms, prereqs, units/hours caps)
   planGen.ts      Gemini plan generation + deterministic gap-fill
   planTools.ts    edit operations shared by UI and chat tools
   chat.ts         Gemini tool declarations + tool-call loop
   hours.ts        hours/week formula + calibration
   prompts.ts      every Gemini system prompt and JSON schema
   db.ts           Supabase (or local JSON fallback)
   ▼
 Supabase Postgres: profiles · plan_items · chat_messages · courses
```

**Division of labor between the AI and the code.** Gemini decides *what* to take, *when* it would ideally go, and *why*. Deterministic code (`lib/planner.ts`, `lib/requirements.ts`) enforces the hard constraints: a course must be offered that quarter, in-plan prerequisites must come earlier, a quarter holds at most 20 units and 5 courses, and the hours/week budget applies. After Gemini's plan is placed, any requirement still unmet is filled automatically. This makes the AI's output reliable: it can't invent courses, double-book, or silently miss a requirement.

### Folder map
```
app/                    pages + API route handlers (see above)
components/             OnboardingWizard, RequirementsBoard, CourseSearch, NavBar, AuthBits, ProfessorsClient, AddCourseButton
components/dashboard/   Dashboard, PlanGrid, CourseCard, CourseHoverCard, ChatPanel, WorkloadBar
lib/                    all business logic (see diagram)
data/
  raw-courses.json      scraped ExploreCourses catalog (npm run scrape)
  courses.json          enriched catalog used by the app (npm run enrich)
  ai-estimates.json     offline AI estimates (hrs/week, difficulty, skills) for the 2,542 non-reference courses
  course-hours.json     ★ reference courseload table: hrs/week for 74 popular courses
  prereq-overrides.json prerequisite chains that descriptions don't state parseably
  majors/*.json         6 major requirement specs
  ways.json             WAYS / PWR / COLLEGE / Language requirements
  careers.json          major → career (SOC) → key skills, signature courses, internship timing
scripts/                scrape, enrich, seed, eval:hours, make-sample
supabase/migrations/    SQL schema
samples/                sample-coursework.xlsx (messy Axess-style export to test upload)
```

---

## 3. Data sources & methodology

### 3.1 Course catalog: Stanford ExploreCourses
`scripts/scrape-explorecourses.ts` pulls the public ExploreCourses XML feed (`explorecourses.stanford.edu/search?view=xml-20200810`) for **146 departments**: every department in Humanities & Sciences, Engineering, Sustainability and Education, plus undergraduate programs (COLLEGE, PWR, Oral Communication, SLE, ...), athletics/kinesiology, BUSGEN, and six undergraduate-friendly Medicine departments. The department list is read from ExploreCourses itself (`fetchSubjects()`), so new departments appear on the next `npm run scrape`. That gives about 5,400 courses. For each course it keeps the title, description, units, WAYS/GER tags, quarters offered **this academic year**, instructors (PI role), and prerequisites (regex-parsed from the description). Filters:
- courses numbered 300 and above (grad-only) are dropped,
- courses with no sections this year are dropped,
- independent study and research courses are dropped,
- the dozens of themed PWR sections are collapsed into generic **PWR 1** and **PWR 2**.
- `npm run add-courses -- "CODE" ...` adds courses the filters drop (e.g. a capstone titled "Research..."); `--alternatives` adds requirement options that aren't offered this year or are graduate-level. Those carry an `offeredNote`, are shown with that note, and are never scheduled by the planner or assistant (a student can still place one by hand, with a warning).

**Prerequisites** combine three sources:
- codes parsed from course descriptions,
- `data/prereq-overrides.json`, a curated file for chains that descriptions don't state parseably (e.g. PHYSICS 41 → 43). An entry can be a group of alternatives (ECON 102B needs ECON 102A *or* STATS 117), and a missing prerequisite is auto-added only when no alternative is planned,
- automatic sequence rules (ME 170A → 170B → 170C; SPANLANG 1 → 2 → 3).

Prerequisites only constrain order when both courses are in the plan.

> OnCourse and Stanford Navigator have no public API (they require SUNet login), so they're not scraped. The prototype covers what they provide with ExploreCourses (descriptions, offerings, instructors) plus the reference courseload table below (workload).

### 3.2 ★ How hours/week is calculated
"Hours/week" means **total weekly time: lecture + section + homework + studying**, the way students report it on course-review sites.

**Step 1: Reference courseload table** (`data/course-hours.json`). This holds projected hours/week for **122 popular Stanford courses** (74 from 2026-10-10 plus 48 core courses of the new majors from 2026-10-12/13) across all five majors plus common WAYS and intro courses (CS 106A/B, 107, 161, 229; MATH 51/52/53; ECON 1/50/51/102B; MS&E 120/121; ME 80/102/104; HUMBIO 2A–4B; CHEM 31A/33; PHYSICS 41/43; PWR 1/2; …). Each row has hours/week, a typical low–high range, a difficulty (1–5), key skills, and a `source`. **All 122 rows are verified against OnCourse course evaluations** (`oncourse.college`, retrieved 2026-10-10 and 2026-10-12). Each row uses OnCourse's *mean* weekly hours, rounded, and also stores `oncourseMedian` and `oncourseMean`. OnCourse's medians are 5-hour bin midpoints (2.5, 7.5, 12.5, …), so the mean is more precise. PWR 1 and PWR 2 have no single OnCourse page, so they average three themed sections each. Low/high ranges are scaled from the earlier estimates, not taken from OnCourse. **Edit or extend this file**; it is the single source of truth. These courses display their values directly with a green **"Reference data"** badge.

**Step 2: Calibrated formula** (`lib/hours.ts`):
```
hrs/week ≈ units × rate
rate = 2.9  base (fit to 31 OnCourse-verified courses)
     + 0.8  programming assignments
     + 0.7  lab / design / build / project
     + 0.3  proofs / theory
     + 0.2  100-level   (+0.4 for 200-level)
     − 0.3  intro (< 50)
     − 0.6  seminar / discussion / reading
     + per-department offset learned from the reference table
       (mean residual, shrunk toward 0 when a department has few anchors)
```
The base rate (2.9) was fit to the OnCourse data; my original unverified guesses had been about **2.5 hrs/week too low on average**. On 10 held-out courses, the formula alone is off by **2.2 hrs/week on average** (`npm run eval:hours`). Its largest misses are courses that are harder than their units and description suggest (CS 103, ME 103, ECON 51), which is what the Gemini step below is for.

**Step 3: Offline AI estimate** (`data/ai-estimates.json`, consumed by `scripts/enrich-courses.ts`). Every non-reference course was estimated **once, offline, with Claude** while building the prototype, so no Gemini credits are spent on catalog enrichment. For each course the estimator saw:
- the whole OnCourse-verified reference table as calibration anchors,
- the formula as a prior,
- the course's units, level, and description.

It estimated hrs/week (with a range), difficulty, and 3–5 employer-recognizable skills by analogy to the 1–3 closest anchors, and recorded which anchors it used (shown in the hover card). These courses show a purple **"AI estimate"** badge. Courses without an offline estimate fall back to the formula, labeled **"Formula estimate"**. `npm run enrich -- --use-gemini` can fill gaps with Gemini instead (cached in `data/.enrich-cache.json`), but that spends credits.

**Step 4: In planning and chat.** The same method text (`HOURS_METHOD_PROMPT`) goes into the planner and chat prompts, so Gemini explains workload consistently ("CS 107 ≈ 18 h, similar to CS 111"). A quarter's load is compared to the student's target: under 55% is *light*, up to 92% *balanced*, up to 115% *heavy*, and above that *overloaded*. The planner may exceed the target by at most 20%, and only when a requirement can't fit anywhere else.

### 3.3 Degree requirements
`data/majors/*.json` encodes **18 majors** as checkable rules, transcribed and simplified from the Stanford Bulletin (a `sourceUrl` is in each file): Computer Science, MS&E, Economics (BA and BS), Mechanical Engineering, Human Biology, Symbolic Systems, Data Science, Mathematics, Electrical Engineering, Biology, Bioengineering, Psychology, Design, Political Science, International Relations, Public Policy and English. Majors with tracks use one default track (listed in each description); [docs/new-majors-review.md](docs/new-majors-review.md) lists the 12 added on 2026-10-12. Math & Computational Science isn't offered: it stopped admitting majors in 2022. There are three rule types:
- "N of these options",
- "N courses in subject X numbered ≥ Y",
- "N courses tagged WAYS-Z".

`data/ways.json` adds PWR 1/2, COLLEGE (2), the 11 WAYS, and one year of Language. The checker (`lib/requirements.ts`) works as follows:
- Major requirements consume courses, so there's no double counting within the major. Specific option lists are matched before open electives.
- A course can count toward at most 2 WAYS.
- Major courses may also satisfy WAYS.

AP/transfer credit is entered as taken courses.

**COLLEGE and PWR timing.** COLLEGE courses and PWR 1/2 belong in frosh or sophomore year (`earlyOnlyIssue()` in `lib/planner.ts`). The planner and assistant never place them later, except for a junior or older student who still needs that requirement. A student's own drag-and-drop may override it; the course then shows an "Outside frosh/soph year" warning on the plan and Requirements page. The planner places COLLEGE/PWR courses first so they always get early slots. `npm run check:plans` builds a no-AI frosh plan for every major and reports requirement coverage, units, hours, and any late COLLEGE/PWR.

### 3.4 Careers: O\*NET, NCES CIP–SOC crosswalk, Lightcast
`data/careers.json` maps each major's CIP code (e.g. CS = 11.0701, Economics BS = 45.0603) to occupations using SOC codes in the style of the NCES CIP–SOC crosswalk (e.g. Software Engineer 15-1252, Management Analyst 13-1111, Mechanical Engineer 17-2141). Each occupation has employer key skills in the style of O\*NET and Lightcast, signature courses, and internship-timing guidance. There are **59 careers across 12 industries** (Tech & Software, Product & Design, Finance & Consulting, Healthcare & Biotech, Hardware & Robotics, Entrepreneurship, Policy & Research, Law & Government, Education & Nonprofit, Media & Communications, Energy & Environment, Science & Academia); every major has 15–27. Skills are written in the course catalog's own skill vocabulary, so coverage and suggestions work, and `npm run check:careers` enforces the rules (3+ careers per industry, 10+ per major, every skill taught by 3+ courses, every signature course real and schedulable). Onboarding sorts careers by fit with the major (`majorCareerFit()`), and the assistant sees the major's best-fit careers with their courses' real titles. This is a hand-curated static mapping for the prototype; a production version would call the O\*NET Web Services and Lightcast Skills APIs.

---

## 4. How the AI is used

All prompts and JSON schemas live in **`lib/prompts.ts`**. The model is set by `GEMINI_MODEL` (default `gemini-flash-latest`). The client is in `lib/gemini.ts`.

| # | Call | Input | Output | Code |
|---|---|---|---|---|
| 1 | **Catalog enrichment**: *done offline with Claude, not Gemini* (optional `--use-gemini`) | reference anchors + formula prior + course descriptions | hrs/week, range, difficulty, skills, anchors | `data/ai-estimates.json`, `scripts/enrich-courses.ts` |
| 2 | **Plan generation** | profile, career skills and timing, taken courses, requirement gaps, plannable quarters, and a filtered pool of candidate courses (options for every unmet requirement, career courses, favorite professors' courses) with hours/prereqs/WAYS/skills/professors | `{summary, items:[{code, year, quarter, rationale}]}` (JSON schema) | `lib/planGen.ts` → `PLANNER_SYSTEM` |
| 3 | **Chat with function calling** (up to 4 tool rounds per message) | system prompt + live plan + requirement status + last 8 messages | text reply + tool calls | `lib/chat.ts` → `CHAT_SYSTEM` |
| 4 | **Upload mapping**, only when the free regex parser's result looks unreliable | raw spreadsheet rows | `{courses:[{code, term, academicYear, confident}]}` | `lib/upload.ts` → `UPLOAD_SYSTEM` |

**Chat tools** (`lib/chat.ts`):
- `clear_courses` (bulk: a year or quarter, with exceptions)
- `undo_last_change` (restores the snapshot saved before the last change; also an **Undo last change** button that costs no AI)
- `move_course`
- `add_course`
- `remove_course`
- `swap_course`
- `set_target_hours`
- `search_courses`
- `find_similar_courses`
- `get_course_details`

Every edit tool runs through the same validated operations as drag-and-drop (`lib/planTools.ts`). The tool result returns the new quarter load and any unmet requirements, so Gemini can self-correct. Edits are saved, and the grid updates live.

**Why AI rather than a rules-only planner?** The hard constraints are deterministic, but the valuable judgment calls aren't:
- picking *which* of 100+ eligible electives best builds the skills a target career wants,
- timing classes so interview-relevant material lands before recruiting season,
- balancing a hard theory course with a lighter WAYS course,
- explaining all of this in plain language,
- turning free-form requests ("lighter winter", "something more fun") into concrete edits,
- reading messy spreadsheets,
- estimating workload for 2,500+ courses without review data.

### 4.1 Gemini budget: making $10 last
The live app is the only thing that spends Gemini credits; all one-time prep (scraping, catalog estimates, calibration) was done offline. Cost controls:

| Control | Where | Default |
|---|---|---|
| Thinking minimized (thinking tokens bill as output) | `lib/gemini.ts`, `GEMINI_THINKING` | `minimal` |
| Output caps per call | plan 6,000 / chat 1,024 / upload 4,000 tokens | |
| Prompt trimming | plan: at most 120 candidate courses, one-sentence rationales; chat: last 8 messages, details only for planned courses, at most 4 tool rounds | |
| Upload: regex first | Gemini only if the regex finds < 3 courses, > 20% unknown codes, or > 30% guessed terms | |
| Per-user / daily limits | none (removed 2026-10-12 so nobody runs out mid-session) | |
| All-time $ cap | `GEMINI_TOTAL_BUDGET_USD` | $9 (keeps $1 of headroom) |
| Fallback when the all-time cap is hit | plan → built-in scheduler; upload → regex parser; chat → friendly pause message | |

Every AI action is logged to the `ai_usage` table (`supabase/migrations/002_ai_usage.sql`) with input/output tokens and cost, computed from `GEMINI_PRICE_INPUT_PER_M` / `GEMINI_PRICE_OUTPUT_PER_M`. The defaults ($0.50 / $3.00 per 1M) are deliberately conservative, so **set them to your model's current list price**. Check spending in Supabase with `select sum(cost_usd) from ai_usage;`. Every action is still logged; the chat box only shows a notice if the all-time budget runs out.

**Rough cost per action**, from measured prompt sizes at the default prices:
- **Plan build:** about 5.5k input + 2–3k output tokens, roughly $0.01.
- **Chat message:** 1–3 rounds of about 4k input + 300 output tokens each, roughly $0.003–0.01.

So $9 covers on the order of 700+ plan builds or 1,000+ chat messages. These are estimates; the `ai_usage` table has the real numbers.

**Graceful degradation:** with no `GEMINI_API_KEY`, the app still works. A deterministic scheduler builds the plan, a regex parser reads uploads, and formula estimates supply hours; the chat explains that it needs a key.

---

## 5. Database schema
`supabase/migrations/001_init.sql`

| Table | Purpose |
|---|---|
| `profiles` | Clerk `user_id` (PK), `assignments` (manual requirement/WAYS choices, jsonb), name, class year, major, industry, career, `target_hours`, 5-year and summer flags, `priority_courses[]`, `starred_professors[]`, `onboarded`, AI `plan_summary` |
| `plan_items` | one row per course in a student's plan: `course_code`, `year` (1–5), `quarter`, `status` (`taken` or `planned`), Gemini `rationale` |
| `chat_messages` | chat history per user |
| `ai_usage` | one row per Gemini action (user, kind, day, input/output tokens, cost), used for cost tracking and the all-time $ cap |
| `courses` | mirror of the enriched catalog for SQL analysis (`npm run seed`). The app reads the bundled `data/courses.json` for speed |

Security: all database access happens on the server with the service-role key, scoped to the Clerk user id from `auth()`. RLS is enabled with no public policies, so the anon key can't read anything.

---

## 6. Setup

### 6.1 Prerequisites
Node 20+ and npm.

```bash
npm install
cp .env.example .env.local
npm run dev           # http://localhost:3000
```
**It runs with zero keys** in demo mode: a single local "Demo Student" user, data in `.data/db.json`, the built-in scheduler instead of Gemini, and chat disabled. Add keys one at a time.

### 6.2 AI backend: Stanford AI API Gateway or Google Gemini
Set **one** of these. If both are set, the Stanford gateway is used. Either way, the rest of the app is unchanged: `lib/gemini.ts` routes every call, and `lib/stanfordGateway.ts` translates the Gemini-style requests (system prompt, JSON schema output, function-calling tools, token usage) to and from the gateway's OpenAI-compatible `/chat/completions` format.

**Option A: Stanford AI API Gateway** (https://uit.stanford.edu/service/ai-api-gateway)
1. In `.env.local`, set `STANFORD_AI_API_KEY=...`. The base URL defaults to `https://aiapi-prod.stanford.edu/v1`.
2. Set `STANFORD_AI_MODEL` to a model ID your key is approved for, exactly as the gateway names it. A fast, inexpensive model with tool-calling support (e.g. a Gemini Flash model) is the right choice. To list the IDs your key can use (free, no tokens spent), run:
   ```bash
   source .env.local && curl -s "$STANFORD_AI_BASE_URL/models" -H "Authorization: Bearer $STANFORD_AI_API_KEY"
   ```
   If that endpoint isn't available, use the model list from your gateway key request or UIT's AI API Gateway rates page.
3. **Model in use: `gemini-2.5-flash` for every AI feature** (`STANFORD_AI_MODEL` and `STANFORD_AI_CHAT_MODEL`). Flash-Lite was cheaper but unreliable at multi-step tool use (empty replies, tool calls written as text). Measured cost on 2.5 Flash: about $0.002–0.007 per plan build (more for a first-time plan with ~40 courses to schedule) and $0.002–0.004 per chat message. Thinking is turned off through the gateway (`reasoning_effort: none`), since it otherwise adds ~150 billed output tokens even to one-line answers. The cost log uses each model's list price (`MODEL_PRICES` in `lib/aiBudget.ts`).
4. Keys have their own monthly budget on the gateway side. The app's guardrails (§4.1) apply on top. Set `GEMINI_PRICE_*` to the gateway's rates for your model so the `ai_usage` cost log is accurate.

**Option B: Google Gemini API directly**
1. Go to https://aistudio.google.com/apikey → **Create API key**.
2. Set `GEMINI_API_KEY=...` (and optionally `GEMINI_MODEL`, default `gemini-flash-latest`).

For either option, run `supabase/migrations/002_ai_usage.sql` too (budget logging), and review the budget variables in `.env.example` (§4.1). Catalog estimates are already committed, so there's **no need to spend credits on `npm run enrich`**.

### 6.3 Clerk (login)
1. Go to https://dashboard.clerk.com → **Create application** (enable Email and/or Google).
2. Under **API Keys**, copy `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` and `CLERK_SECRET_KEY` into `.env.local`.
3. Restart `npm run dev`. The app now requires sign-up, and new users are sent to onboarding.

### 6.4 Supabase (database)
1. Go to https://supabase.com → **New project**.
2. Open the **SQL Editor**, paste in `supabase/migrations/001_init.sql`, click **Run**, then do the same for `002_ai_usage.sql` and `003_assignments.sql`.
3. Under **Project Settings → API**, copy the **Project URL** into `SUPABASE_URL` and the **service_role** key into `SUPABASE_SERVICE_ROLE_KEY`. The service-role key is server-only and must never be committed or used in client code.
4. Optional: `npm run seed` uploads the catalog to the `courses` table.

### 6.5 GitHub (private repo, shared with the TA)
```bash
gh repo create cardinal-compass --private --source=. --push
gh api -X PUT repos/<your-username>/cardinal-compass/collaborators/henryrobbins -f permission=pull
```

### 6.6 Vercel (public deployment)
1. Go to https://vercel.com/new → import the GitHub repo (framework: Next.js, defaults are fine).
2. Under **Settings → Environment Variables**, add every variable from `.env.local`.
3. Click **Deploy**. In Clerk, add the Vercel domain under **Domains**, or use Clerk's production instance keys.
4. Without Supabase keys on Vercel, demo data lives in ephemeral `/tmp`, so **set the Supabase keys for the public deployment**.

### 6.7 Scripts
| Command | What it does |
|---|---|
| `npm run dev` / `build` / `start` / `lint` | Next.js |
| `npm run scrape` | ExploreCourses → `data/raw-courses.json` (≈2 min) |
| `npm run enrich` | raw → `data/courses.json` (OnCourse reference data, then offline AI estimates, then formula). No API calls unless `-- --use-gemini` |
| `npm run data` | scrape + enrich |
| `npm run eval:hours` | hold-out calibration check (formula; `-- --use-gemini` also scores Gemini with one call) |
| `npm run seed` | upload the catalog to Supabase |
| `npm run add-courses -- "SUBJ NUM" …` | add specific courses (grad-level, not offered this year, other departments) from ExploreCourses; recorded in `data/catalog-additions.json` so re-scrapes keep them |
| `npx tsx scripts/make-sample.ts` | regenerate the sample upload spreadsheet |

---

## 7. Usage walkthrough
1. **Sign up**, then complete the 5 onboarding steps:
   - About you: your year and major.
   - Career goals: industry, career, and an hours/week slider.
   - Courses so far: upload `samples/sample-coursework.xlsx` (also downloadable in-app). It's a deliberately messy Axess-style export with term header rows, `CS106B`, `math 20`, and so on. Review the parsed rows, then add them.
   - Must-takes: e.g. CS 147.
   - Build my plan.
2. On the **dashboard**:
   - Hover a course for details, and click a card to pin its hover card. From there, **Find similar → Swap**, or ⭐ a professor.
   - Drag a card to another quarter. Invalid moves (not offered, prerequisite order) are rejected with a reason.
   - Open **Requirements** and use **✨ Ask AI to fill this** on anything unmet.
3. **Chat** examples:
   - "move CS 161 to junior autumn"
   - "make my heaviest quarter lighter"
   - "swap ECON 102B for something similar"
   - "which classes should I take before internship recruiting?"
   - "set my max to 40 hours"
4. **Career fit**: see skill coverage, add gap-filling courses with **+ Add**, and check the recruiting timeline.
5. **Export** the plan as CSV or PDF. Log out and back in, and everything is still there.

---

## 8. Weaknesses & future work
- **Catalog drift.** Courses change every year: CS 110 became CS 111, STATS 116 became 116X, and ME 101/112/113 aren't offered this year. The scraper reflects the *current* year only. Re-run `npm run data` each year; a cron job could automate it.
- **Workload accuracy.** The 74 reference courses are verified against OnCourse, but the other ~2,500 courses are estimates. Each value's source is always labeled, and the calibration eval measures the error. Live Carta/OnCourse integration would need Stanford's cooperation.
- **Requirements are simplified.** Tracks, petitions, AP rules, and cross-listing equivalences aren't fully modeled. Each major links to the official Bulletin, and the planner is a starting point to bring to an advisor, not a replacement for one.
- **Prerequisites are parsed heuristically** and treated as "must come first if planned"; OR-logic and corequisites aren't modeled.
- **Switching cost from OnCourse.** This is mitigated by spreadsheet upload with AI column mapping and a review step.
- **Future work:**
  - streaming chat responses,
  - multiple saved plan versions to compare,
  - live O\*NET and Lightcast APIs,
  - more majors via AI-assisted Bulletin parsing,
  - schedule-conflict checks using section times (already in the ExploreCourses feed).

---

## 9. Build log
Updated after each build step.

| Date | Step | What was added |
|---|---|---|
| 2026-10-10 | 0. Planning | Clarifying Q&A on data sources, majors, chat autonomy, upload, visual style (colorful and playful), grid layout, extras; added the plan to include a reference courseload table |
| 2026-10-10 | 1. Scaffold | Next.js 16 + Tailwind 4 + Clerk + Supabase + Gemini deps; `proxy.ts` (Next 16's renamed middleware); Supabase schema; `.env.example`; playful theme (Nunito/Fredoka, pastel cards, dotted background); landing page; **demo mode** so the app runs before any keys exist |
| 2026-10-10 | 2. Data | ExploreCourses scraper (35 departments, pagination, PWR collapsing) → 2,616 courses; **reference courseload table** (74 courses); calibrated hours formula with per-department offsets; Gemini enrichment script with caching; hold-out eval; Supabase seed script |
| 2026-10-10 | 3. Requirements | 5 major specs + WAYS/PWR/COLLEGE/Language; deterministic checker (no double counting, max 2 WAYS per course); careers mapping (17 careers, SOC/CIP codes, skills, internship timing); curated prerequisite overrides + automatic sequence rules |
| 2026-10-10 | 4. Onboarding | 5-step wizard; course search; spreadsheet upload (SheetJS in the browser → Gemini or regex mapping → review table); sample messy Axess export |
| 2026-10-10 | 5. Plan + dashboard | Scheduling engine (offered terms, prereq-first placement, units/hours caps, overflow ≤ 120%); Gemini plan generation + deterministic gap-fill; dashboard grid, drag-and-drop, hover cards, workload bars, Find similar → Swap, requirements panel, toasts |
| 2026-10-10 | 6. Chat | Gemini function calling with 8 tools sharing validated edit operations; persisted chat history; suggestion chips; "Ask AI to fill this" from the requirements panel |
| 2026-10-10 | 7. Extras | Career-fit page (skill coverage, gap suggestions, recruiting timeline, other-career fit); saved professors (search, star, AI favors them); CSV and PDF export |
| 2026-10-10 | 8. Polish + deploy prep | Fixed static prerendering of per-user pages; production build passes; lint clean; README |
| 2026-10-10 | 9. Hours calibration | Pulled real weekly hours from OnCourse for 31 core courses (CS, MS&E, ECON, ME, HUMBIO) into `data/course-hours.json` (old guesses averaged 2.7 h/wk low); refit formula base rate 2.4 → 2.9; eval now uses only OnCourse-verified holdouts |
| 2026-10-10 | 10. Hours calibration (all) | Verified the remaining 43 reference courses against OnCourse (PWR 1/2 averaged over 3 themed sections each); all 74 now OnCourse-sourced; base rate 2.9 confirmed (mean residual −0.04); formula hold-out MAE 2.2 h/wk |
| 2026-10-10 | 11. Gemini budget | One-time catalog estimates for all 2,542 non-reference courses done offline with Claude (`data/ai-estimates.json`) instead of Gemini; scripts call Gemini only with `--use-gemini`; `lib/aiBudget.ts` per-user daily limits + daily/total $ caps with token logging (`ai_usage` table); minimal thinking, output caps, trimmed prompts, regex-first uploads; "AI messages left today" in chat; variable-unit courses (theses, research) count as ≤4 units |
| 2026-10-11 | 12. Stanford AI Gateway | Added an OpenAI-compatible adapter (`lib/stanfordGateway.ts`) so the app can run on a Stanford AI API Gateway key (`STANFORD_AI_API_KEY`, `STANFORD_AI_MODEL`) instead of a Gemini key; translates system prompts, JSON-schema output (with json_object fallback), tool calls and token usage; tested against a local mock gateway; user-facing text made provider-neutral |
| 2026-10-11 | 13. First live AI run | Real plan build on gemini-2.5-flash-lite via the gateway: 7.1k in / 2.0k out tokens, $0.0015, 41 courses with rationales. Chat reply looped narrating its reasoning, so I added a "talk to the student, no narration" prompt rule, `lib/replyClean.ts` (drops repeated sentences / meta-narration), a 600-token chat cap, and optional `STANFORD_AI_CHAT_MODEL` |
| 2026-10-11 | 14. Chat reliability | Live test: 11 chat messages for $0.0097 total (~$0.0009 each; plan build $0.0015). Added: one corrective round when the model claims an edit without calling a tool; action summaries instead of a bare "Done!"; auto-adding missing curated prerequisites in plan generation (Gemini had picked CS 106B without CS 106A); a prerequisite warning on `add_course` |
| 2026-10-11 | 15. Deploy | Private GitHub repo (collaborator: henryrobbins); Vercel production deploy at https://cardinal-compass.vercel.app with all env vars; GitHub ↔ Vercel auto-deploy on push |
| 2026-10-11 | 16. Visual redesign | Production look: removed emojis app-wide; Inter typeface; Stanford warm-neutral surfaces with Cardinal red replacing purple; muted department-tinted course cards; compact plan grid; CC monogram logo; neutral product copy; SVG icon set; automatic dark mode via design tokens |
| 2026-10-11 | 17. Econ BS + PM | Added the Economics BS (85 units: BA core plus STATS 117, ECON 102C, ECON 160/180, MATH 115, non-econ electives, per the department's 2026-27 requirements); Product Manager career opened to all majors with non-CS-friendly courses (CS 106A, STATS 191) and APM timing; prerequisite overrides support any-of groups |
| 2026-10-11 | 18. Requirements page | Requirements moved out of the chat sidebar into their own page (top nav). Drag-and-drop board: move courses between requirements, General electives, and Not yet applied, and reassign WAYS (eligibility enforced, max 2 WAYS). Overrides stored per course in `profiles.assignments` (migration 003) and honored by the checker, planner, and assistant. Unmet requirements link to the assistant on the dashboard |
| 2026-10-11 | 19. Completed vs. planned | Courses classified as completed (past quarters / taken), in progress (current quarter of the student's class year), or planned. Completed courses are muted with a check, and in-progress courses are outlined with a half-filled marker, consistently on the plan grid, Requirements board, career page, professors page, and course details. Progress tracker on the Plan and Requirements pages (completed units + % of degree, in-progress units, planned total + %, requirements done vs. planned with a stacked bar); requirement boxes show Done / In progress / Planned / Incomplete |
| 2026-10-11 | 20. Smarter uploads | Grid-planner parser for four-year planning sheets (quarter columns, year blocks ending in Total rows, units columns, tentative entries in parentheses, wishlist column, WAYS table), regex parser for transcripts, and an AI table reader with cell-coordinate input for anything else. New review step: current-year picker sorting courses into completed / in progress / planned; planned imports stored as `pinned` plan items the planner keeps; sheet WAYS choices applied as assignments; wishlist as priority courses. Off-catalog courses kept as custom courses. `npm run add-courses` added 16 courses from a student's plan (e.g. MS&E 338, BUSGEN 101/115, DATASCI 112, GERMAN 97, ECON 185) with estimated workloads; HTML entities in 866 catalog fields decoded; Language requirement corrected to first-year proficiency (third-quarter course or placement) |
| 2026-10-11 | 21. Chat reliability II | Diagnosed a failed conversation: the model removed the student's own senior-winter courses instead of 5th-year ones, then wrote tool calls as text (`print(default_api.add_course(...))`), then returned an empty reply. Fixes: undo (snapshot before every assistant change, `undo_last_change` tool + free Undo button, `/api/chat/undo`); student-placed (`pinned`) courses can only be moved/removed when named; `clear_courses` bulk tool; text-written tool calls are parsed and executed, raw tool code stripped from replies; one retry on empty replies; removal messages say where the course was; planner never auto-fills the 5th year (graduate by senior spring, year 5 only for courses the student adds); prompt rules for year numbers and multi-part requests |
| 2026-10-12 | 22. Silent replies | Diagnosed "Replace COLLEGE 103 with English 125A" → generic error: gemini-2.5-flash-lite returned `content: null` with 0 output tokens (finish_reason stop) on both the request and the retry. The retry now forces a tool call (`tool_choice: required`, mapped from Gemini's ANY mode), which makes the model call `swap_course`. Placement failures now explain the real reason (e.g. only offered in Autumn with no Autumn quarter left before graduation, and 5th-year Autumn as an option) instead of "no room"; Find similar ranks courses offered in the replaced course's quarter first; the last-resort message points to the course details panel. `DEBUG_AI=1` logs raw gateway responses |
| 2026-10-12 | 23. Chat on 2.5 Flash | Assistant switched to gemini-2.5-flash (`STANFORD_AI_CHAT_MODEL`); plans/uploads stay on 2.5 Flash-Lite. Gateway requests send `reasoning_effort: none` (measured: 145 → 0 thinking tokens on a one-line answer). Per-model pricing in the usage log. Live test: a two-part request (swap COLLEGE 103 for a spring EDP course + a workload question) completed correctly in 3.4 s for $0.0034 |
| 2026-10-12 | 24. All AI on 2.5 Flash | Plan builds and AI table reading moved to gemini-2.5-flash too (`STANFORD_AI_MODEL`; default prices $0.30/$2.50 per 1M). Dry-run plan build for a senior: correct structured output, $0.0014. Prompt label for student-placed courses renamed to `[fixed]` so it doesn't leak into rationales |
| 2026-10-12 | 25. Chat evaluation | 35-case test plan ([docs/chat-test-plan.md](docs/chat-test-plan.md)) covering questions, plan edits, multi-turn requests and requests to decline; harness `npm run eval:chat` runs each case on a copy of the plan and records reply, tool calls and exact plan diff. Run 1: 21 pass / 9 partial / 5 fail; final: 35/35 ([docs/chat-eval-grades.md](docs/chat-eval-grades.md)). Fixes: richer chat context (DONE / IN PROGRESS / PLANNED / MISSING requirements, NOT YET DONE list, graduation-by-senior-spring check, exact titles), `find_courses` tool, `clear_courses(only_suggested)`, clearer tool errors (current quarter, offerings, missing prereqs, options when a requirement breaks, quarters over a new limit, loads after undo), prompt rules + worked examples, nudge when a command gets only an offer, temperature 0.2. Scope rules decline coursework (Honor Code), off-topic, others' info, registrar actions, official determinations, grading gossip, prompt injection, falsified records, visa/aid; a crisis pre-check answers with 988 / 911 / CAPS without calling the AI. Requirement checker now prefers completed courses; Requirements page warns when migration 003 hasn't run |
| 2026-10-12 | 26. No usage limits | Removed the per-user daily limits (5 plans / 40 chats / 5 uploads) and the $0.75/day cap so no one is cut off mid-session; usage is still logged per action, and the only stop is the all-time $9 cap (`GEMINI_TOTAL_BUDGET_USD`). Chat box no longer shows "messages left today" |
| 2026-10-12 | 27. Chat safety pass | Migration 003 verified: Requirements-page moves now save; the uploaded sheet's 9 WAYS choices saved as assignments. `lighten_quarter` tool (deterministic best move, never drops a course); guard against the assistant removing an unnamed course that a requirement needs; already-covered note on `add_course`; quarter loads in every edit result; catalog data for any course the student names; undergraduate-first `find_courses`; fixed non-AI replies for "mark X completed". Eval 35/35 ([docs/chat-eval-grades.md](docs/chat-eval-grades.md)) |
| 2026-10-12 | 28. Fifth year = graduate in year 5 | "Graduate in a fifth year (5-year plan)" now moves graduation to 5th Year Spring: the planner, `lighten_quarter` and auto-placement use every quarter through the graduation year (`gradYear()` in `lib/planner.ts`), and 5-year plans are paced evenly (rebuilt at the average load +10%, raised until nothing more is skipped; e.g. CS: 34–39 h/quarter across five years instead of 50 h for four). The assistant sees "GRADUATION: N-year plan, graduates … Spring" plus the earliest quarter by which every requirement and unit is met. Coterm wording removed app-wide (the app is for undergraduates) |
| 2026-10-12 | 29. More majors, broader catalog | 12 new majors (18 total) researched from the 2026-27 Bulletin and checked against the catalog; Mathematics replaces the discontinued Math & Computational Science. Catalog 2,632 → ~5,400 courses from 146 departments (department list read from ExploreCourses); requirement alternatives not offered this year are kept but view-only. 47 new OnCourse anchors (121 total) and 103 Claude estimates for the new majors' courses. COLLEGE/PWR limited to frosh/sophomore year for the planner and assistant (student override with warning). 6 new careers. `npm run check:plans`: all 18 majors meet every requirement in a no-AI frosh plan; AI plans for Psychology, EE and Symbolic Systems likewise |
| 2026-10-13 | 30. Repeatable courses | ATHLETIC 10 can be taken once per quarter, repeatedly, up to 8 units toward graduation (`lib/repeatable.ts`). Plan cards, drag-and-drop, remove/swap and undo now work per plan item (not per course code); units are capped at 8; per-item completed/planned state; uploads keep one copy per quarter (Zack's sheet had ATHLETIC 10 in Sophomore Winter and Spring; the lost Spring copy was restored). The course card says "Repeatable for credit, up to 8 units" |
| 2026-10-13 | 31. Completed quarters in chat | Diagnosed a conversation where "make my fall of year 2 lighter" got an offer to swap courses, and only two turns later "those are completed". Now: `lockedReason()` marks quarters before the current one as completed and the current one as in progress; the assistant's lighten/move/remove/swap/clear tools refuse them up front with that reason; the chat context labels every quarter (COMPLETED / IN PROGRESS / upcoming) and every course with its quarter and status; a prompt rule says so in the first reply. Eval cases E5–E7; 42/42 pass |
| 2026-10-13 | 32. Usability pass + Browse tabs | Reviewed every page as a student. Fixed: workload slider said "per quarter"; rebuild dialog mentioned removed daily limits; "Done · 1/2 done" requirement status; duplicate Policy Analyst career; loose career-skill suggestions (now exact matches + synonyms). Plain-language rewrite of landing, onboarding, Plan, Requirements, Career fit and assistant copy (no CIP/SOC/O*NET jargon); landing plan preview; one-line progress summary; legend and how-to at the top of the plan plus a first-visit tip; dashed "Suggested" cards for planner/assistant picks; alphabetical, searchable major picker; table headers; "You are here" recruiting timeline; phone layout (scrolling nav, stacked quarters). New tabs: Plan, Browse courses, Browse professors, Requirements, Career fit, Profile. Browse pages: search, saved items, and all 150 departments A–Z with a filter, each opening alphabetical course and professor lists (`lib/browse.ts`, `/api/browse`). Saved courses and onboarding's must-take courses are one list (`priorityCourses`, `/api/courses/saved`) that the planner always schedules. 7 new careers (29 total) so every major has 7+ |
| 2026-10-13 | 33. Polish | Title Case for every title and heading (`lib/text.ts` `titleCase()` for requirement and skill names from data); the plan's progress line split into four labeled figures (Units Completed, In Progress, Plan Total, Requirements); the how-to box rewritten as labeled instructions (Move / Details / Edit); Browse pages: subtitle fixed, and each step (department list, a department, its courses or professors) is a browser history entry with a Back arrow, so Back works and reloads keep your place (`?dept=ECON&view=professors`) |
| 2026-10-14 | 34. More careers and industries | 29 → 59 careers and 7 → 12 industries (new: Law & Government, Education & Nonprofit, Media & Communications, Energy & Environment, Science & Academia; 7 existing careers moved). New careers include Data Engineer, Cybersecurity Analyst, AI Research Scientist, Industrial Designer, Financial Analyst, Biomedical Engineer, Genetic Counselor, Clinical Psychologist, Electrical and Aerospace Engineer, VC Analyst, Urban Planner, Legislative Staffer, Editor, PR Specialist, Sustainability Consultant, Statistician and Research Psychologist, each with an O*NET-SOC code, skills in the catalog's vocabulary, real courses and recruiting timing. Fixed 8 weak skills on existing careers (e.g. "Problem structuring" matched no course). `npm run check:careers`; careers sorted by fit in onboarding; top 10 + Show all on Career Fit; the assistant names several careers with real course titles |
