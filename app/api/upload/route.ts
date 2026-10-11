import { z } from "zod";
import { apiUser } from "@/lib/auth";
import { mapUploadedRows } from "@/lib/upload";

const Body = z.object({ rows: z.array(z.array(z.any())).max(2000), classYear: z.number().int().min(1).max(5) });

/** Client parses the .xlsx/.xls/.csv with SheetJS and posts raw rows; we map them to courses. */
export async function POST(req: Request) {
  const u = await apiUser();
  if ("error" in u) return u.error;
  const parsed = Body.safeParse(await req.json());
  if (!parsed.success) return Response.json({ error: "Bad upload payload" }, { status: 400 });
  const rows = parsed.data.rows.map((r) => r.map((c) => (c == null ? "" : String(c))));
  return Response.json(await mapUploadedRows(rows, parsed.data.classYear, u.userId));
}
