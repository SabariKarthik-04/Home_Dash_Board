import { currentUser } from "@/lib/auth";
import { readStats } from "@/lib/stats";

export async function GET() {
  const user = await currentUser();
  if (!user) return Response.json({ error: "Signed out" }, { status: 401 });
  return Response.json(await readStats(user), { headers: { "Cache-Control": "no-store" } });
}
