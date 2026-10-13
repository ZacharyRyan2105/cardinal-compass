/**
 * Deterministic (no AI) check: build a frosh plan for every major and report requirement coverage, units,
 * per-quarter hours, skipped courses, and any COLLEGE/PWR course placed after sophomore year.
 *   npm run check:plans
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
(async () => {
  const { generatePlan } = await import("../lib/planGen");
  const { checkRequirements } = await import("../lib/requirements");
  const { slotLoad } = await import("../lib/planner");
  const { MAJORS } = await import("../lib/catalog");
  for (const m of MAJORS) {
    const p: any = { userId: "dry", name: "T", classYear: 1, major: m.id, industry: "", career: "", targetHours: 50, fiveYear: false, includeSummer: false, priorityCourses: [], starredProfessors: [], onboarded: true, assignments: {} };
    const g = await generatePlan(p, []);
    const r = checkRequirements(m.id, g.items, {});
    const loads = [1, 2, 3, 4].flatMap((y) => (["Aut", "Win", "Spr"] as const).map((q) => slotLoad(g.items, { year: y, quarter: q }).hours));
    const early = g.items.filter((i) => (i.courseCode.startsWith("COLLEGE ") || /^PWR [12]/.test(i.courseCode)) && i.year > 2).map((i) => i.courseCode);
    console.log(`${m.id.padEnd(8)} reqs ${r.satisfiedCount}/${r.totalCount} units ${r.units.planned}/180 hrs ${Math.min(...loads)}-${Math.max(...loads)} skipped ${g.skipped.length} COLLEGE/PWR late: ${early.join(",") || "none"}${r.missing.length ? " | MISSING: " + r.missing.map((x: any) => x.requirement.label).join("; ") : ""}${g.skipped.length ? " | skipped: " + g.skipped.map((s: any) => `${s.code} (${s.reason})`).join("; ") : ""}`);
  }
})();
