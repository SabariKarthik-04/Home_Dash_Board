import { currentUser } from "@/lib/auth";
import { all } from "@/lib/db";
import type { App } from "@/lib/types";

/** Any answer counts as running, including a login page or a self-signed certificate. */
async function isUp(url: string) {
  try {
    const res = await fetch(url, { redirect: "manual", signal: AbortSignal.timeout(3000), cache: "no-store" });
    await res.body?.cancel();
    return true;
  } catch (e) {
    const code = String((e as { cause?: { code?: string } }).cause?.code ?? "");
    return /CERT|SIGNATURE/.test(code);
  }
}

let cached: { key: string; at: number; result: Promise<Record<number, boolean>> } | undefined;
export async function GET() {
  if (!(await currentUser())) return Response.json({ error: "Signed out" }, { status: 401 });
  const apps = await all<App>("SELECT * FROM apps");
  const key = apps.map((a) => `${a.id} ${a.url}`).join("|");
  if (cached?.key !== key || Date.now() - cached.at > 15_000) {
    cached = {
      key,
      at: Date.now(),
      result: Promise.all(apps.map(async (a) => [a.id, await isUp(a.url)] as const)).then(Object.fromEntries),
    };
  }
  return Response.json(await cached.result, { headers: { "Cache-Control": "no-store" } });
}
