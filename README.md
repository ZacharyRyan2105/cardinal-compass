# Cardinal Compass: AI Degree Planner for Stanford Undergrads

**Live app:** https://cardinal-compass.vercel.app · **Repo:** https://github.com/ZacharyRyan2105/cardinal-compass (private; shared with `henryrobbins`)

An AI degree planner built as an **MS&E 203 individual prototype**. A student picks a major and a target career, adds the courses they've taken (or uploads their planning spreadsheet), and saves the classes they want. The app then builds a quarter-by-quarter 4- or 5-year plan that:

- satisfies every major, WAYS, PWR, COLLEGE, and Language requirement,
- keeps every quarter under the student's weekly-hours limit, using real OnCourse workload data where it exists,
- respects prerequisites, the quarters each course is offered, and frosh/sophomore timing for COLLEGE and PWR, and
- is organized around the target career and its internship recruiting timeline.

Students then refine the plan by dragging classes, browsing the catalog, or asking the assistant in plain English ("make my winter lighter"). The assistant edits the plan through validated tools, so every change is checked.

![The Plan page: progress figures, how-to, and the quarter grid with suggested courses marked](docs/images/plan.png)

| Browse courses by department | Requirements board |
|---|---|
| ![Browse Courses: saved courses and the Economics department list](docs/images/browse-courses.png) | ![Requirements: each requirement with the courses that fill it](docs/images/requirements.png) |
| **Career fit** | **Landing page** |
| ![Career Fit: skill coverage, internship timing, and core courses](docs/images/career.png) | ![Landing page with a sample plan preview](docs/images/landing.png) |

## At a glance

| | |
|---|---|
| **Courses** | **5,405** from **150 departments** (Stanford ExploreCourses, 2026-27), taught by **2,291** instructors; 1,709 carry a WAYS tag |
| **Majors** | **18** (11 BS, 7 BA) with **213** major requirements, plus 12 general-education requirements |
| **Workload data** | **122** courses with OnCourse-verified hours/week; 2,618 estimated from similar courses; 2,665 from a calibrated formula |
| **Careers** | **59** careers in **12** industries (48 SOC occupation codes, 87 key skills, 116 signature courses); every major has 15–27 |
| **AI** | `gemini-2.5-flash` via the Stanford AI API Gateway: plan building, a chat assistant with **12 plan-editing tools**, and spreadsheet reading. About $0.003 per plan build or chat message |
| **Quality checks** | `check:plans` (a complete no-AI plan for all 18 majors), `check:careers` (career data rules), and a **43-case** chat evaluation |
| **Stack** | Next.js 16 (App Router, TypeScript) · Tailwind CSS 4 · Clerk (auth) · Supabase Postgres · Vercel |
| **Design** | Stanford warm neutrals with Cardinal red (#8C1515), Inter, per-department course tints, light and dark themes, phone layout |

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
| Sign-up and login (Clerk); onboarding is required on first login | `proxy.ts`, `lib/auth.ts`, `app/onboarding` |
| **5-step onboarding**: About You (name, year, searchable A–Z major list, 5-year and summer options), Career Goals (12 fields, careers sorted by fit with the major, weekly-hours slider), Courses So Far, Saved Courses, Review | `components/OnboardingWizard.tsx` |
| **Spreadsheet upload** (`.xlsx`, `.xls`, `.csv`): a layout parser reads four-year grid planners instantly, a regex parser reads transcript-style lists, and an **AI table reader** handles anything else by seeing the sheet cell by cell. A review step sorts courses into completed / in progress / planned and keeps off-catalog courses as custom courses | `lib/uploadGrid.ts`, `lib/upload.ts` |
| **Plan page**: progress figures (units completed, in progress, plan total, requirements), a year × quarter grid with workload bars, completed / in-progress / planned states, and dashed **Suggested** cards for the planner's picks | `components/dashboard/*`, `components/Progress.tsx` |
| **Course details card**: hours/week with its source (OnCourse, estimate, or formula), difficulty, units, quarters offered, skills, prerequisites, instructors, WAYS, "why this quarter", and similar courses to swap in | `CourseHoverCard.tsx`, `lib/similar.ts` |
| Drag and drop between quarters, validated (offered? prerequisites in order? 20-unit cap? COLLEGE/PWR timing?) | `Dashboard.tsx`, `lib/planTools.ts` |
| **Chat assistant** that edits the plan through 12 tools, with free Undo | `lib/chat.ts`, `app/api/chat`, `ChatPanel.tsx` |
| **Browse Courses / Browse Professors**: search, saved items, and all 150 departments A–Z with a filter; each department lists its courses and professors alphabetically. A back arrow and the browser's back button step through views | `components/BrowseClient.tsx`, `lib/browse.ts`, `app/api/browse` |
| **Saved courses** (the same list as onboarding's saved courses): the planner always schedules them. **Saved professors**: the planner favors their classes | `app/api/courses/saved`, `app/api/professors` |
| **Requirements page**: drag courses between requirements, General Electives, and Not Yet Applied; choose WAYS (max 2 per course); manual choices can be undone | `components/RequirementsBoard.tsx`, `lib/requirements.ts` |
| **Career Fit page**: skill coverage, which classes build each skill, suggestions for gaps, an internship timeline with "You are here", and fit with other careers | `app/career`, `lib/careerFit.ts` |
| **Repeatable courses**: ATHLETIC 10 can be taken once per quarter, up to 8 units | `lib/repeatable.ts` |
| **Export** as CSV or PDF; everything is saved per user in Supabase | `app/api/export`, `lib/db.ts` |

**Majors (18):** Bioengineering, Biology, Computer Science, Data Science, Design, Economics (BA and BS), Electrical Engineering, English, Human Biology, International Relations, Management Science & Engineering, Mathematics, Mechanical Engineering, Political Science, Psychology, Public Policy, Symbolic Systems.

---

## 2. Architecture

```
 Browser (React client components)
   │  onboarding · plan grid (dnd-kit) · course details · chat · browse · SheetJS (xlsx parsing)
   ▼
 Next.js 16 on Vercel ── proxy.ts (Clerk session) ──────────────────────────────┐
   │  Pages: / /onboarding /dashboard /courses /professors /requirements /career │
   │  API routes:                                                                 │
   │   /api/profile          save onboarding answers + courses                    │
   │   /api/upload           spreadsheet ──► parsers / AI table reader            │
   │   /api/plan/generate    profile + gaps + candidates ──► AI ──► scheduler     │
   │   /api/plan             manual edits (move / add / remove / swap / limit)    │
   │   /api/chat (+ /undo)   AI with 12 tools ──► validated plan edits            │
   │   /api/requirements     manual requirement / WAYS assignments                │
   │   /api/browse           a department's courses and professors                │
   │   /api/courses/...      search, similar courses, saved courses               │
   │   /api/professors       search / star                                        │
   │   /api/export, /usage   CSV / PDF, AI availability                           │
   ▼                                                                              ▼
 lib/ (server-side)                                                         Clerk (auth)
   catalog.ts      bundled catalog + majors + careers
   requirements.ts deterministic requirement checker
   planner.ts      scheduler (offerings, prerequisites, units/hours caps, COLLEGE/PWR timing)
   planGen.ts      AI plan generation + deterministic gap-fill and pacing
   planTools.ts    edit operations shared by the UI and chat tools
   chat.ts         chat context, tool definitions, tool-call loop, guards
   careerFit.ts    skill coverage, suggestions, career–major fit
   stanfordGateway.ts  adapter to the Stanford AI API Gateway (OpenAI-compatible)
   aiBudget.ts     per-call cost metering and the all-time cap
   db.ts           Supabase (or a local JSON file in demo mode)
   ▼
 Supabase Postgres: profiles · plan_items · chat_messages · ai_usage
```

**Division of labor.** The AI decides *what* to take, *when* it would ideally go, and *why*. Deterministic code enforces the hard rules: offered quarters, prerequisite order, at most 20 units and 5 courses per quarter, the hours limit, COLLEGE/PWR timing, and graduation by the final plan year. Requirements still unmet after the AI's plan are filled automatically, so the AI can't invent courses, double-book, or miss a requirement.

### Folder map
```
app/                    pages + API route handlers (see above)
components/             OnboardingWizard, RequirementsBoard, BrowseClient, CourseSearch, NavBar, Progress, ...
components/dashboard/   Dashboard, PlanGrid, CourseCard, CourseHoverCard, ChatPanel, WorkloadBar
lib/                    all business logic (see diagram)
data/
  raw-courses.json      scraped ExploreCourses catalog (npm run scrape)
  courses.json          enriched catalog used by the app (npm run enrich)
  departments.json      department names (150)
  course-hours.json     ★ OnCourse-verified hours/week for 122 courses
  ai-estimates.json     offline estimates (hours, difficulty, skills) for the other courses
  catalog-additions.json courses added by hand, and view-only requirement alternatives
  prereq-overrides.json prerequisite chains that descriptions don't state parseably
  majors/*.json         18 major requirement specs
  ways.json             WAYS / PWR / COLLEGE / Language requirements
  careers.json          59 careers: SOC code, industry, majors, skills, courses, timing
scripts/                scrape, enrich, add-courses, check-plans, check-careers, chat-eval, eval-hours, seed
supabase/migrations/    SQL schema (001–003)
docs/                   chat test plan and grades, new-majors review, README images
```

---

## 3. Data sources & methodology

### 3.1 Course catalog: Stanford ExploreCourses
`scripts/scrape-explorecourses.ts` pulls the public ExploreCourses XML feed for **150 departments**: every department in Humanities & Sciences, Engineering, Sustainability and Education, plus undergraduate programs (COLLEGE, PWR, Oral Communication, SLE, …), athletics, BUSGEN, and six undergraduate-friendly Medicine departments. The department list is read from ExploreCourses itself, so new departments appear on the next `npm run scrape`.

**Result: 5,405 courses**: 1,039 numbered below 100, 2,204 in the 100s, 2,129 in the 200s, and 33 at 300+ (hand-added). There are 2,037 Autumn, 2,313 Winter and 2,250 Spring offerings. For each course the scraper keeps the title, description, units, WAYS tags, quarters offered **this academic year**, instructors, and prerequisites (parsed from the description). Filters:
- courses numbered 300+ (graduate) are dropped,
- courses with no sections this year are dropped,
- independent study and research courses are dropped,
- the dozens of themed PWR sections are collapsed into **PWR 1** and **PWR 2**.

`npm run add-courses -- "CODE" …` adds courses the filters drop (34 so far, e.g. capstones and courses from a student's sheet). `--alternatives` adds requirement options that aren't offered this year or are graduate-level (166). Those are shown with a note and never scheduled automatically.

**Prerequisites** combine codes parsed from descriptions (608 courses), 53 hand-checked entries in `data/prereq-overrides.json` (including "any one of" groups), and sequence rules (ME 170A → 170B; SPANLANG 1 → 2 → 3). They only constrain order when both courses are in the plan.

> OnCourse and Stanford Navigator have no public API, so they aren't scraped. OnCourse workload figures were read by hand (§3.2).

### 3.2 ★ How hours/week is calculated
"Hours/week" means **total weekly time: lecture + section + homework + studying**, the way students report it on OnCourse.

| Source | Courses | How |
|---|---|---|
| **OnCourse course evaluations** | **122** (27 departments) | The mean weekly hours students reported, read from oncourse.college on 2026-10-10 (74 courses) and 2026-10-12/13 (48 core courses of the new majors). Stored in `data/course-hours.json` with OnCourse's median and mean. Shown with a green **"From OnCourse reviews"** badge |
| **Estimated from similar courses** | **2,618** | Prepared offline with Claude (no live AI credits), by analogy to the 1–3 closest OnCourse courses, which are listed on the course card |
| **Calibrated formula** | **2,665** | `lib/hours.ts`, below |

```
hrs/week ≈ units × rate
rate = 2.9  base (fit to OnCourse data)
     + 0.8  programming   + 0.7 lab / design / project   + 0.3 proofs / theory
     + 0.2  100-level (+0.4 200-level)   − 0.3 intro   − 0.6 seminar / discussion
     + a per-department offset learned from the OnCourse courses (shrunk toward 0 with few anchors)
```
The typical course is 10 hours/week (median). A quarter's load is compared to the student's limit: under 55% is *light*, up to 92% *balanced*, up to 115% *heavy*, and above that *overloaded*.

### 3.3 Degree requirements
`data/majors/*.json` encodes **18 majors** as checkable rules from the 2026-27 Stanford Bulletin and department pages (each file has a `sourceUrl`). There are **213 major requirements**, from 6 (Human Biology) to 22 (Symbolic Systems), and majors span 60 (Public Policy) to 116 (Mechanical Engineering) units. Majors with tracks use one default track. [docs/new-majors-review.md](docs/new-majors-review.md) documents the 12 majors added on 2026-10-12. Rules are "N of these courses", "N courses in department X numbered Y or higher", or "N courses tagged WAYS-Z".

`data/ways.json` adds 12 general requirements: PWR 1 and 2, COLLEGE (2 courses), 8 WAYS areas, and Language. The checker (`lib/requirements.ts`) never double-counts within the major, counts a course toward at most 2 WAYS, matches completed courses first, and honors the student's manual reassignments.

**COLLEGE and PWR timing.** COLLEGE courses and PWR 1/2 belong in frosh or sophomore year. The planner and assistant never place them later, unless a junior or older student still needs that requirement. A student's own drag-and-drop may override this, with a warning.

### 3.4 Careers: modeled on O\*NET, NCES CIP–SOC, and Lightcast
`data/careers.json` is a **hand-curated** mapping modeled on the NCES CIP 2020 to O\*NET-SOC 2019 crosswalk (majors to occupations), O\*NET skill and technology profiles, and Lightcast-style skill names.

| | |
|---|---|
| Careers | **59** (48 distinct SOC codes) |
| Industries | **12**: Healthcare & Biotech 8 · Tech & Software 7 · Product & Design 6 · Finance & Consulting 6 · Hardware & Robotics 5 · Law & Government 5 · Media & Communications 5 · Energy & Environment 4 · Science & Academia 4 · Policy & Research 3 · Entrepreneurship 3 · Education & Nonprofit 3 |
| Careers per major | 15 (Design) to 27 (Psychology, Public Policy); average 20.8 |
| Skills / courses | 87 distinct key skills; 116 signature courses from 30 departments |

Each career has key skills (written in the course catalog's skill vocabulary so coverage can be measured), 4–6 real courses, and recruiting timing. `npm run check:careers` enforces the rules: 3+ careers per industry, 10+ per major, every skill taught by 3+ courses, every course real and schedulable. Onboarding sorts careers by fit with the major (`majorCareerFit()`). A production version would call the O\*NET Web Services and Lightcast Skills APIs.

---

## 4. How the AI is used

All prompts and JSON schemas are in **`lib/prompts.ts`**. Every AI feature runs on **`gemini-2.5-flash`** through the **Stanford AI API Gateway** (`lib/stanfordGateway.ts` adapts the app's Gemini-style calls to the gateway's OpenAI-compatible API). The direct Gemini API also works as a fallback (`lib/gemini.ts`).

| # | Call | Input | Output | Code |
|---|---|---|---|---|
| 1 | **Plan generation** | profile, career skills and timing, completed courses, unmet requirements, plannable quarters, a filtered pool of candidate courses | `{summary, items: [{code, year, quarter, rationale}]}` (JSON schema) | `lib/planGen.ts` |
| 2 | **Chat with tools** (up to 4 tool rounds per message) | system prompt + a structured view of the plan (quarter status, requirement status, every course with its quarter, best-fit careers with real course titles) + recent messages | reply + tool calls | `lib/chat.ts` |
| 3 | **Spreadsheet reading**, only when the built-in parsers can't read a layout | the sheet cell by cell (`r12c3: ECON 50`) | courses with year/quarter/units, wishlist, WAYS | `lib/upload.ts` |
| — | **Catalog estimates**: done offline with Claude, not live AI | OnCourse anchors + formula + descriptions | hours, difficulty, skills | `data/ai-estimates.json` |

**Chat tools (12):** `lighten_quarter`, `move_course`, `add_course`, `remove_course`, `swap_course`, `clear_courses`, `undo_last_change`, `set_target_hours`, `find_courses`, `search_courses`, `find_similar_courses`, `get_course_details`.

Every edit tool runs through the same validated operations as drag-and-drop (`lib/planTools.ts`), and returns the new loads of the quarters it touched. Code-level guards also refuse three kinds of change:
- changes to completed or in-progress quarters,
- removing a course that a requirement needs, unless the student named it,
- moving or removing the student's own courses without being asked.

The assistant declines out-of-scope requests (coursework, visa or financial-aid advice, falsified records, prompt injection). A crisis message gets a fixed reply with 988, 911 and CAPS, without calling the AI.

**Why AI rather than a rules-only planner?** The hard constraints are deterministic, but the valuable judgment calls aren't: picking *which* electives build a career's skills, timing courses before recruiting season, balancing heavy and light courses, explaining the plan, turning free-form requests into concrete edits, and reading messy spreadsheets.

### 4.1 AI cost controls
| Control | Setting |
|---|---|
| Thinking turned off on the gateway (`reasoning_effort: none`) | saves ~150 billed tokens per answer |
| Output caps | plan 6,000 / chat 600 / upload 6,000 tokens |
| Prompt trimming | at most 120 candidate courses per plan; last 8 chat messages; at most 4 tool rounds |
| Parsers first | the AI reads a spreadsheet only when the built-in parsers fail |
| Per-user or daily limits | none, so nobody is cut off mid-session |
| All-time cap | `GEMINI_TOTAL_BUDGET_USD`, default $9 |
| When the cap is hit | plans use the built-in scheduler; uploads use the parsers; chat shows a notice |

Every AI call is logged to `ai_usage` with tokens and cost (`MODEL_PRICES` in `lib/aiBudget.ts`). Measured on gemini-2.5-flash: about **$0.002–0.007 per plan build** and **$0.002–0.004 per chat message**. Without any AI key the app still works: the scheduler builds plans, parsers read uploads, and the chat explains that it needs a key.

---

## 5. Database schema
`supabase/migrations/001_init.sql`, `002_ai_usage.sql`, `003_assignments.sql`

| Table | Purpose |
|---|---|
| `profiles` | Clerk `user_id` (PK), name, class year, major, industry, career, `target_hours`, 5-year and summer flags, `priority_courses[]` (saved courses), `starred_professors[]`, `assignments` (manual requirement/WAYS choices, jsonb), `onboarded`, `plan_summary` |
| `plan_items` | one row per course in a plan: `course_code`, `year` (1–5), `quarter`, `status` (`taken` / `pinned` = placed by the student / `planned` = suggestion), `units`, `rationale` |
| `chat_messages` | chat history per user, plus undo snapshots (`role = snapshot`) |
| `ai_usage` | one row per AI action: user, kind, day, input/output tokens, cost |
| `courses` | optional mirror of the catalog for SQL analysis (`npm run seed`); the app reads the bundled `data/courses.json` |

All database access is server-side with the service-role key, scoped to the Clerk user id. Row-level security is on with no public policies.

---

## 6. Setup

### 6.1 Prerequisites
Node 20+ and npm.

```bash
npm install
cp .env.example .env.local
npm run dev           # http://localhost:3000
```
**It runs with zero keys** in demo mode: one local "Demo Student", data in `.data/db.json`, the built-in scheduler instead of the AI, and chat disabled. Add keys one at a time.

### 6.2 AI backend: Stanford AI API Gateway or Google Gemini
Set **one**; if both are set, the gateway is used.

**Option A: Stanford AI API Gateway** (https://uit.stanford.edu/service/ai-api-gateway)
1. Set `STANFORD_AI_API_KEY=...` (base URL defaults to `https://aiapi-prod.stanford.edu/v1`).
2. Set `STANFORD_AI_MODEL` and `STANFORD_AI_CHAT_MODEL` to a model your key can use. This deployment uses **`gemini-2.5-flash`** for both. Flash-Lite was cheaper but unreliable at multi-step tool use.
3. List the models your key can use (free):
   ```bash
   source .env.local && curl -s "$STANFORD_AI_BASE_URL/models" -H "Authorization: Bearer $STANFORD_AI_API_KEY"
   ```

**Option B: Google Gemini API directly.** Create a key at https://aistudio.google.com/apikey and set `GEMINI_API_KEY` (optionally `GEMINI_MODEL`).

Catalog estimates are already committed, so there's no need to spend credits on `npm run enrich`.

### 6.3 Clerk (login)
1. Go to https://dashboard.clerk.com → **Create application** (Email and/or Google).
2. Copy `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` and `CLERK_SECRET_KEY` into `.env.local`, then restart.

### 6.4 Supabase (database)
1. Create a project at https://supabase.com.
2. In the **SQL Editor**, run `supabase/migrations/001_init.sql`, `002_ai_usage.sql`, and `003_assignments.sql`.
3. Under **Project Settings → API**, copy the **Project URL** into `SUPABASE_URL` and the **service_role** key into `SUPABASE_SERVICE_ROLE_KEY` (server-only; never commit it).

### 6.5 GitHub (private repo, shared with the TA)
```bash
gh repo create cardinal-compass --private --source=. --push
gh api -X PUT repos/<your-username>/cardinal-compass/collaborators/henryrobbins -f permission=pull
```

### 6.6 Vercel (public deployment)
1. Import the GitHub repo at https://vercel.com/new (Next.js defaults).
2. Add every variable from `.env.local` under **Settings → Environment Variables**, then deploy. Pushing to `main` redeploys automatically.
3. Add the Vercel domain in Clerk under **Domains**.

### 6.7 Scripts
| Command | What it does |
|---|---|
| `npm run dev` / `build` / `start` / `lint` | Next.js |
| `npm run scrape` | ExploreCourses → `data/raw-courses.json` and `data/departments.json` (a few minutes) |
| `npm run enrich` | raw → `data/courses.json` (OnCourse data, then offline estimates, then formula); no API calls |
| `npm run add-courses -- "SUBJ NUM" …` | add specific courses; `--alternatives` adds view-only requirement options |
| `npm run check:plans` | build a no-AI frosh plan for every major and report coverage, units, hours, and COLLEGE/PWR timing |
| `npm run check:careers` | validate `data/careers.json` |
| `npm run eval:chat [-- A1 B6 …]` | run the chat evaluation (43 cases) on a copy of a plan; writes `docs/chat-eval-results.md` |
| `npm run eval:hours` | hold-out check of the hours formula |
| `npm run seed` | upload the catalog to Supabase |

---

## 7. Usage walkthrough
1. **Sign up** and complete onboarding: pick your year and major, a field and career, your weekly-hours limit, add courses you've taken (or upload `samples/sample-coursework.xlsx`), save classes you want, then **Build My Plan**.
2. On the **Plan** page, drag a class to another quarter, click one for details and similar courses, or use **Rebuild plan**. Dashed cards are suggestions; solid ones are yours.
3. Ask the **assistant**, for example:
   - "Make my heaviest quarter lighter"
   - "Swap COLLEGE 103 for a spring course that covers EDP"
   - "Which classes should I take before internship recruiting?"
   - "Set my max to 40 hours"
   - "Undo that"
4. **Browse Courses / Browse Professors**: search, open a department, star courses or professors, and **Add to plan**.
5. **Requirements**: see what each class counts for and drag to reassign. **Career Fit**: see skill coverage and add suggested classes.
6. **Export** as CSV or PDF. Everything is still there when you log back in.

---

## 8. Weaknesses & future work
- **Catalog drift.** Only the current year's offerings are scraped. Re-run `npm run data` each year.
- **Workload accuracy.** 122 courses use OnCourse data; the other ~5,300 are estimates, always labeled with their source.
- **Requirements are simplified.** One default track per major. Petitions, AP rules, and cross-listing equivalences aren't fully modeled. The plan is a starting point to bring to an advisor.
- **Skill tags are partly automatic.** Course skill tags come from descriptions, so career-skill matching can include a loosely related course.
- **Careers are hand-curated**, with no live O\*NET/Lightcast data or labor-market statistics (pay, growth).
- **Future work:** streaming chat responses, saved plan versions to compare, live O\*NET and Lightcast APIs, schedule-conflict checks using section times, and per-student track selection.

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
| 2026-10-14 | 35. README refresh | Rewrote sections 1–8 with current figures (5,405 courses, 150 departments, 18 majors, 122 OnCourse courses, 59 careers / 12 industries, 12 chat tools, 43 eval cases) and added screenshots of the Plan, Browse Courses, Requirements, Career Fit and landing pages (`docs/images/`) |
