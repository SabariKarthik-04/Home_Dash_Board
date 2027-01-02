import { oneAtATime, problem } from "../auth.js";
import { addMonths, isDay, today } from "../dates.js";
import { all, get, run } from "../db.js";
import { editable, ownerOrAdmin, text } from "../routes-home.js";

const CATEGORIES = ["Groceries", "Rent", "Electricity", "Water and gas", "Phone and internet", "Travel", "Health", "School", "Eating out", "Other"];
const currency = /^[A-Z]{3}$/.test(process.env.CURRENCY ?? "") ? process.env.CURRENCY : "INR";

/** Money is kept as whole paise (or cents), so sums are always exact. */
function amount(v) {
  const clean = String(v ?? "").replace(/[,\s]/g, "");
  if (!/^\d{1,9}(\.\d{1,2})?$/.test(clean) || Number(clean) === 0) throw problem("Enter an amount such as 1250 or 99.50.");
  return Math.round(Number(clean) * 100);
}
const category = (v) => (CATEGORIES.includes(v) ? v : "Other");
async function person(v, me) {
  const id = Number(v) || me.id;
  if (!(await get("SELECT id FROM users WHERE id = ?", id))) throw problem("That person no longer has an account.");
  return id;
}
const paying = oneAtATime();
const nextDue = (bill) =>
  bill.repeat === "once" ? null : addMonths(bill.due, bill.repeat === "monthly" ? 1 : 12, bill.due_day);

export function moneyRoutes(app) {
  app.get("/api/money", async (req) => {
    const now = today();
    const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(req.query.m ?? "") ? req.query.m : now.slice(0, 7);
    const first = `${month}-01`;
    const [bills, expenses, people] = await Promise.all([
      all("SELECT * FROM bills WHERE due IS NOT NULL ORDER BY due, id"),
      all(`SELECT e.*, u.username FROM expenses e LEFT JOIN users u ON u.id = e.paid_by
           WHERE e.date >= ? AND e.date < ? ORDER BY e.date DESC, e.id DESC`, first, addMonths(first, 1)),
      all("SELECT id, username FROM users WHERE status = 'approved' ORDER BY username"),
    ]);
    const sum = (key) => {
      const totals = new Map();
      for (const e of expenses) totals.set(e[key] ?? "Former member", (totals.get(e[key] ?? "Former member") ?? 0) + e.amount);
      return [...totals].map(([name, total]) => ({ name, total })).sort((a, b) => b.total - a.total);
    };
    return {
      today: now, month, previous: addMonths(first, -1).slice(0, 7), next: addMonths(first, 1).slice(0, 7),
      currency, categories: CATEGORIES, people, bills, expenses,
      total: expenses.reduce((n, e) => n + e.amount, 0), byPerson: sum("username"), byCategory: sum("category"),
    };
  });

  editable(app, "bills", {
    async save(id, b) {
      const title = text(b.title, 120), cost = amount(b.amount);
      if (!title) throw problem("Give the bill a name.");
      if (!isDay(b.due)) throw problem("Pick the due date.");
      if (!["once", "monthly", "yearly"].includes(b.repeat)) throw problem("Pick how often it repeats.");
      const old = id && (await get("SELECT due, due_day FROM bills WHERE id = ?", id));
      // Saving a bill from the 31st while it shows the 28th shouldn't forget the 31st.
      const day = old && old.due === b.due ? old.due_day : Number(b.due.slice(8));
      const values = [title, cost, category(b.category), b.due, day, b.repeat];
      if (id) await run("UPDATE bills SET title=?, amount=?, category=?, due=?, due_day=?, `repeat`=? WHERE id=?", ...values, id);
      else await run("INSERT INTO bills (title, amount, category, due, due_day, `repeat`) VALUES (?,?,?,?,?,?)", ...values);
    },
  });
  app.post("/api/bills/:id/pay", async (req) => {
    const b = req.body ?? {};
    const cost = amount(b.amount), paidBy = await person(b.paid_by, req.user);
    if (!isDay(b.date)) throw problem("Pick the day it was paid.");
    return paying(async () => {
      const bill = await get("SELECT * FROM bills WHERE id = ?", Number(req.params.id));
      // The page says which due date it is paying, so two people tapping at once can't pay it twice.
      if (!bill?.due || bill.due !== b.due) throw problem("Someone has already marked this bill as paid.", 409);
      await run("UPDATE bills SET due = ? WHERE id = ?", nextDue(bill), bill.id);
      await run("INSERT INTO expenses (title, amount, category, date, paid_by, user_id, bill_id, bill_due) VALUES (?,?,?,?,?,?,?,?)",
        bill.title, cost, bill.category, b.date, paidBy, req.user.id, bill.id, bill.due);
      return { ok: "Paid" };
    });
  });

  editable(app, "expenses", {
    mayChange: ownerOrAdmin("expenses"),
    async save(id, b, me) {
      const title = text(b.title, 120), cost = amount(b.amount), paidBy = await person(b.paid_by, me);
      if (!title) throw problem("Say what it was for.");
      if (!isDay(b.date)) throw problem("Pick a day.");
      if (id) await run("UPDATE expenses SET title=?, amount=?, category=?, date=?, paid_by=? WHERE id=?", title, cost, category(b.category), b.date, paidBy, id);
      else await run("INSERT INTO expenses (title, amount, category, date, paid_by, user_id) VALUES (?,?,?,?,?,?)", title, cost, category(b.category), b.date, paidBy, me.id);
    },
    /** Deleting the latest payment of a bill makes that bill due again. */
    async beforeDelete(id) {
      const e = await get("SELECT bill_id, bill_due FROM expenses WHERE id = ?", id);
      const bill = e?.bill_id && (await get("SELECT * FROM bills WHERE id = ?", e.bill_id));
      if (bill && bill.due === nextDue({ ...bill, due: e.bill_due })) await run("UPDATE bills SET due = ? WHERE id = ?", e.bill_due, bill.id);
    },
  });
}
