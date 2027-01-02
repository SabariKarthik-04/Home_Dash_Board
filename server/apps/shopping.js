import { problem } from "../auth.js";
import { all, get, run } from "../db.js";
import { text } from "../routes-home.js";

export function shoppingRoutes(app) {
  app.get("/api/shopping", () => all(
    `SELECT s.id, s.name, s.bought, s.updated_at, u.username FROM shopping s LEFT JOIN users u ON u.id = s.user_id
     ORDER BY s.bought, CASE WHEN s.bought = 1 THEN -s.updated_at ELSE s.id END`));

  app.post("/api/shopping", async (req) => {
    const name = text(req.body?.name, 120);
    if (!name) throw problem("Write what you need.");
    const same = await get("SELECT id, bought FROM shopping WHERE LOWER(name) = LOWER(?) ORDER BY bought LIMIT 1", name);
    if (same && !same.bought) throw problem(`${name} is already on the list.`);
    if (same) await run("UPDATE shopping SET bought = 0, user_id = ?, updated_at = ? WHERE id = ?", req.user.id, Date.now(), same.id);
    else await run("INSERT INTO shopping (name, user_id, updated_at) VALUES (?,?,?)", name, req.user.id, Date.now());
    return { ok: "Added" };
  });
  app.put("/api/shopping/:id", async (req) => {
    await run("UPDATE shopping SET bought = ?, user_id = ?, updated_at = ? WHERE id = ?",
      req.body?.bought === true ? 1 : 0, req.user.id, Date.now(), Number(req.params.id));
    return { ok: "Saved" };
  });
  app.delete("/api/shopping/bought", async () => {
    await run("DELETE FROM shopping WHERE bought = 1");
    return { ok: "Cleared" };
  });
  app.delete("/api/shopping/:id", async (req) => {
    await run("DELETE FROM shopping WHERE id = ?", Number(req.params.id));
    return { ok: "Removed" };
  });
}
