import { currentUser } from "@/lib/auth";
import { all } from "@/lib/db";
import type { Message } from "@/lib/types";

export async function GET() {
  if (!(await currentUser())) return Response.json({ error: "Signed out" }, { status: 401 });
  const messages = (await all<Message>(
    `SELECT m.*, u.username FROM messages m LEFT JOIN users u ON u.id = m.user_id
     ORDER BY m.id DESC LIMIT 200`,
  )).reverse();
  return Response.json(messages, { headers: { "Cache-Control": "no-store" } });
}
