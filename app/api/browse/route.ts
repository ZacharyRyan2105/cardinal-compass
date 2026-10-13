import { department } from "@/lib/browse";

/** One department's courses (A-Z by title) and professors (A-Z by last name), for the Browse pages. */
export async function GET(req: Request) {
  const code = new URL(req.url).searchParams.get("dept") ?? "";
  const d = department(code);
  if (!d) return Response.json({ error: "Unknown department" }, { status: 404 });
  return Response.json(d);
}
