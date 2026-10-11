import { jsPDF } from "jspdf";
import { autoTable } from "jspdf-autotable";
import { apiUser } from "@/lib/auth";
import { MAJOR_MAP, getCourse } from "@/lib/catalog";
import { careerFor } from "@/lib/planner";
import { typicalUnits } from "@/lib/hours";
import { loadState, viewModel } from "@/lib/planTools";
import { QUARTER_NAMES, YEAR_NAMES, type PlanItem } from "@/lib/types";

const Q_ORDER = { Aut: 0, Win: 1, Spr: 2, Sum: 3 };
const sortItems = (a: PlanItem, b: PlanItem) => a.year - b.year || Q_ORDER[a.quarter] - Q_ORDER[b.quarter] || a.courseCode.localeCompare(b.courseCode);

/** Download the plan as CSV or PDF: /api/export?format=csv|pdf */
export async function GET(req: Request) {
  const u = await apiUser();
  if ("error" in u) return u.error;
  const state = await loadState(u.userId);
  if (!state) return Response.json({ error: "No plan yet" }, { status: 404 });
  const format = new URL(req.url).searchParams.get("format") ?? "csv";
  const items = [...state.items].sort(sortItems);
  const rows = items.map((i) => {
    const c = getCourse(i.courseCode);
    return [YEAR_NAMES[i.year - 1], QUARTER_NAMES[i.quarter], i.courseCode, c?.title ?? "", String(i.units ?? (c ? typicalUnits(c) : "")), String(c?.hrsWeek ?? ""), i.status, (c?.ways ?? []).join(" "), i.rationale ?? ""];
  });
  const header = ["Year", "Quarter", "Course", "Title", "Units", "Hrs/week", "Status", "WAYS", "Why"];

  if (format === "csv") {
    const esc = (s: string) => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
    const csv = [header, ...rows].map((r) => r.map(esc).join(",")).join("\n");
    return new Response(csv, {
      headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": 'attachment; filename="cardinal-compass-plan.csv"' },
    });
  }

  const vm = viewModel(state);
  const p = state.profile;
  const doc = new jsPDF({ orientation: "landscape", unit: "pt", format: "letter" });
  doc.setFontSize(18);
  doc.text(`Cardinal Compass: ${p.name || "My"} 4-year plan`, 40, 44);
  doc.setFontSize(10);
  doc.text(
    `${MAJOR_MAP.get(p.major)?.name ?? p.major} · Career: ${careerFor(p)?.title ?? "-"} · Max ${p.targetHours} hrs/week · Requirements ${vm.report.satisfiedCount}/${vm.report.totalCount} · Units ${vm.report.units.planned}/${vm.report.units.required}`,
    40,
    62,
  );
  autoTable(doc, {
    startY: 76,
    head: [header.slice(0, 8)],
    body: rows.map((r) => r.slice(0, 8)),
    styles: { fontSize: 8, cellPadding: 3 },
    headStyles: { fillColor: [124, 92, 255] },
    alternateRowStyles: { fillColor: [248, 244, 255] },
  });
  const unmet = vm.report.missing.map((m) => m.requirement.label);
  if (unmet.length) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const y = (doc as any).lastAutoTable.finalY + 20;
    doc.setFontSize(10);
    doc.text(`Still unmet: ${unmet.join("; ")}`, 40, y, { maxWidth: 700 });
  }
  return new Response(doc.output("arraybuffer"), {
    headers: { "Content-Type": "application/pdf", "Content-Disposition": 'attachment; filename="cardinal-compass-plan.pdf"' },
  });
}
