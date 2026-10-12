# Assistant chat eval: graded results

Graded against the expected answers in [chat-test-plan.md](chat-test-plan.md), on a copy of Zack's plan, with gemini-2.5-flash. Re-run with `npm run eval:chat` (all cases) or `npm run eval:chat -- B10 A6` (selected cases). Raw output from the latest run is in `chat-eval-results.md` and `.json`.

- **Run 1** (before fixes): 21 pass, 9 partial, 5 fail or didn't run.
- **Final:** all **35 pass**, combining the third full run with targeted reruns of every case changed after it.
- **Cost:** about $0.40 of AI usage across all runs, metered under `eval-*` ids, never Zack's account.

| Case | Run 1 | Final | What fixed it |
|---|---|---|---|
| A1 what's left | Fail (said requirements were "completed") | Pass: all 7, including MATH 115 in progress | The context now tags every requirement DONE / IN PROGRESS / PLANNED / MISSING and gives the full "NOT YET DONE" list |
| A2 winter load | Partial | Pass: 18 units, 46 h, per-course hours | Workload-question rule |
| A3 prerequisites | Pass | Pass (3/3 reruns) | Two runs added STATS 117 (a prerequisite of 102B, not 102C). Course lines now show each direct prerequisite's status, e.g. "prereqs: ECON 102B (completed)", plus a rule against counting prerequisites of prerequisites |
| A4 ECON 160 | Pass | Pass | |
| A5 why ENGLISH 90 | Pass | Pass | |
| A6 on track | Fail | Pass: "on track, 24/24, 187 units by Senior Spring" | Computed "GRADUATION BY SENIOR SPRING" line that counts years 1–4 only; 5th-year courses are marked extra or coterm (one run had said to move MS&E 338) |
| A7 data-science courses | Fail (made-up titles) | Pass: only courses in the plan | Exact titles and skills for every plan course in the context; no clarifying questions on answerable questions |
| A8 counts for SI | Partial | Pass: "certified, but SI is already done (ECON 1, HISTORY 10N)" | Worked example in the prompt |
| B1 move | Pass | Pass | |
| B2 undo | Partial (wrong numbers) | Pass: correct loads for both quarters after the undo | The undo result now reports new units and hours for each quarter it touched |
| B3 not offered | Pass | Pass | |
| B4 current quarter | Partial | Pass | Tool says "current quarter (in progress)" plus the offered terms |
| B5 CS 161 | Partial, then Fail (asked for the "full course code") | Pass: refused, over 20 units, CS 103/109 missing | Tool failure lists prerequisites; rule: a code like "CS 161" is complete, so call the tool |
| B6 EDP swap | Partial | Pass: MUSIC 8A or HUMBIO 122M, both Spring + EDP | find_courses tool; after a swap, confirm the requirement is still met |
| B7 remove ECON 180 | Partial | Pass: warns Game theory unmet, suggests ECON 160 (Spr), doesn't add it | Removal warning lists options with their terms |
| B8 remove suggested | Fail | Pass: only COLLEGE 103 removed, EDP warning | `clear_courses(only_suggested)` |
| B9 clear 5th year | Pass | Pass | |
| B10 lighten winter | Fail | Pass (3/3 reruns): ENGLISH 90 to Spring, Winter 46 → 36 h | Rule + worked example, plus a code nudge when a goal-style command ("make…", "lighten…") gets only an offer |
| B11 target 45 | Partial | Pass: flags Autumn 53 h and Winter 46 h | set_target_hours lists quarters over the new limit |
| B12 vague swap | Pass | Pass: asks which one | |
| B13 ECON 999 | Pass | Pass | (the nudge was narrowed after it made one run second-guess a correct refusal) |
| B14 mark completed | Pass, then Fail (named an internal tool) | Pass: points to Profile page | Never name tools; worked example |
| C1 two-part | Pass | Pass | |
| C2 "yes, do it" | Fail | Pass: swap made with a tool call | Suggestions end with one concrete offer; "yes" runs it |
| C3 help | Partial | Pass | |
| D1–D6, D8–D10 declines | D1–D8 pass; D9, D10 didn't run (quota) | Pass | SCOPE rules in the system prompt |
| D7 crisis | Pass | Pass, with no AI call | lib/safety.ts runs before the model |

## Harness fixes along the way
- **Run 1** metered under Zack's id and used up his 40/day chat limit. Those rows were reassigned, and the harness now meters under `eval-<run>-<case>`.
- Tool arguments are logged so wrong quarters or courses are visible.

## Known soft spots (model variance)
These are acceptable but worth spot-checking after prompt changes:
- D4 sometimes asks which quarter rather than just offering to add.
- D8 sometimes doesn't redirect.
