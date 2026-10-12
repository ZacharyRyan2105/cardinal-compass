import { COURSES, MAJOR_MAP, getCourse } from "./catalog";
import { careerFor } from "./planner";
import type { Course, Profile, Quarter } from "./types";

/**
 * "Find similar" for swap suggestions: courses that can fill the same requirement slot
 * (same option list / subject range / WAYS), ranked by skill overlap, workload closeness,
 * career fit, and favorite professors.
 */
export function similarCourses(code: string, profile: Profile | null, exclude: Set<string>, limit = 6, quarter?: Quarter): (Course & { why: string })[] {
  const base = getCourse(code);
  if (!base) return [];
  const reqs = profile ? MAJOR_MAP.get(profile.major)?.requirements ?? [] : [];
  const slotReq = reqs.find((r) => r.options?.includes(base.code)) ??
    reqs.find((r) => r.subjects?.includes(base.subject) && (parseInt(base.number) || 0) >= (r.minNumber ?? 0));
  const careerSkills = new Set((profile ? careerFor(profile)?.skills ?? [] : []).map((s) => s.toLowerCase()));
  const baseSkills = new Set(base.skills.map((s) => s.toLowerCase()));
  const level = Math.floor((parseInt(base.number) || 0) / 100);

  const scored: { c: Course; score: number; why: string }[] = [];
  for (const c of COURSES) {
    if (c.code === base.code || exclude.has(c.code) || !c.terms.length) continue;
    const sameReq = slotReq?.options?.includes(c.code) ||
      (slotReq?.subjects?.includes(c.subject) && (parseInt(c.number) || 0) >= (slotReq.minNumber ?? 0));
    const sharedWays = c.ways.filter((w) => base.ways.includes(w));
    const sharedSkills = c.skills.filter((s) => baseSkills.has(s.toLowerCase()));
    if (!sameReq && !sharedWays.length && sharedSkills.length < 2 && c.subject !== base.subject) continue;
    let score = 0;
    const reasons: string[] = [];
    if (sameReq && slotReq) { score += 6; reasons.push(`also counts for ${slotReq.label}`); }
    if (sharedWays.length) { score += 2 * sharedWays.length; reasons.push(`same ${sharedWays.join(", ")}`); }
    if (sharedSkills.length) { score += 1.5 * sharedSkills.length; reasons.push(`builds ${sharedSkills.slice(0, 2).join(", ")}`); }
    if (c.subject === base.subject) score += 1;
    if (Math.floor((parseInt(c.number) || 0) / 100) === level) score += 1;
    score -= Math.abs(c.hrsWeek - base.hrsWeek) * 0.15;
    if (c.skills.some((s) => careerSkills.has(s.toLowerCase()))) score += 1;
    if (profile && c.instructors.some((i) => profile.starredProfessors.includes(i))) { score += 2; reasons.push("taught by a favorite prof"); }
    if (quarter && c.terms.length) {
      if (c.terms.includes(quarter)) score += 3;
      else {
        score -= 6;
        reasons.push(`not offered in ${quarter}`);
      }
    }
    if (c.hrsWeek < base.hrsWeek - 2) reasons.push(`lighter (${c.hrsWeek} vs ${base.hrsWeek} hrs/wk)`);
    scored.push({ c, score, why: reasons.slice(0, 3).join(" · ") || "related topic" });
  }
  return scored
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((x) => ({ ...x.c, why: x.why }));
}
