import { send, useData } from "../../api";
import { format, relativeDay } from "../../dates";
import { Icon } from "../../icon";
import { Link, useLocation } from "../../router";
import type { Me, Person } from "../../types";
import { ActionButton, AddLabel, FormDialog, Loading, PageHead, useTitle } from "../../ui";

type Bill = { id: number; title: string; amount: number; category: string; due: string; repeat: "once" | "monthly" | "yearly" };
type Expense = { id: number; title: string; amount: number; category: string; date: string; paid_by: number | null; user_id: number | null; username: string | null; bill_id: number | null };
type Total = { name: string; total: number };
type Data = {
  today: string; month: string; previous: string; next: string; currency: string; categories: string[]; people: Person[];
  bills: Bill[]; expenses: Expense[]; total: number; byPerson: Total[]; byCategory: Total[];
};
const plain = (amount?: number) => (amount === undefined ? "" : (amount / 100).toFixed(amount % 100 ? 2 : 0));

function Shared({ item, categories }: { item?: Bill | Expense; categories: string[] }) {
  return (
    <div className="pair">
      <label>Amount<input name="amount" required inputMode="decimal" autoComplete="off" defaultValue={plain(item?.amount)} /></label>
      <label>Category<select name="category" defaultValue={item?.category ?? "Other"}>{categories.map((c) => <option key={c}>{c}</option>)}</select></label>
    </div>
  );
}
function PaidBy({ people, value }: { people: Person[]; value: number }) {
  return <label>Paid by<select name="paid_by" defaultValue={value}>{people.map((p) => <option key={p.id} value={p.id}>{p.username}</option>)}</select></label>;
}
function BillForm({ bill, d }: { bill?: Bill; d: Data }) {
  return (
    <FormDialog action={(v) => (bill ? send("PUT", `/api/bills/${bill.id}`, v) : send("POST", "/api/bills", v))}
      title={bill ? "Edit bill" : "Add a bill"} submit="Save bill" className={bill ? "text-button" : "button"} trigger={bill ? "Edit" : <AddLabel>Add bill</AddLabel>}>
      <label>Bill<input name="title" required maxLength={120} placeholder="Electricity" defaultValue={bill?.title} /></label>
      <Shared item={bill} categories={d.categories} />
      <div className="pair">
        <label>Due<input type="date" name="due" required defaultValue={bill?.due ?? d.today} /></label>
        <label>Repeats<select name="repeat" defaultValue={bill?.repeat ?? "monthly"}>
          <option value="monthly">Every month</option><option value="yearly">Every year</option><option value="once">Doesn’t repeat</option></select></label>
      </div>
    </FormDialog>
  );
}
function ExpenseForm({ expense, d, me }: { expense?: Expense; d: Data; me: Me }) {
  return (
    <FormDialog action={(v) => (expense ? send("PUT", `/api/expenses/${expense.id}`, v) : send("POST", "/api/expenses", v))}
      title={expense ? "Edit expense" : "Add an expense"} submit="Save expense"
      className={expense ? "text-button" : "button primary"} trigger={expense ? "Edit" : <AddLabel>Add expense</AddLabel>}>
      <label>What for<input name="title" required maxLength={120} defaultValue={expense?.title} /></label>
      <Shared item={expense} categories={d.categories} />
      <div className="pair">
        <label>Day<input type="date" name="date" required defaultValue={expense?.date ?? d.today} /></label>
        <PaidBy people={d.people} value={expense?.paid_by ?? me.id} />
      </div>
    </FormDialog>
  );
}
function Totals({ title, rows, of, money }: { title: string; rows: Total[]; of: number; money: (n: number) => string }) {
  return (
    <div>
      <h3>{title}</h3>
      <ul className="bars">
        {rows.map((r) => (
          <li key={r.name}>
            <div className="row between"><span className="ellipsis">{r.name}</span><span className="money">{money(r.total)}</span></div>
            <div className="meter" aria-hidden="true"><i style={{ width: `${(100 * r.total) / of}%` }} /></div>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function Money({ me }: { me: Me }) {
  useTitle("Bills and expenses");
  const month = useLocation().query.get("m") ?? "";
  const { data: d, failed } = useData<Data>(`/api/money?m=${encodeURIComponent(month)}`);
  if (!d) return <Loading failed={failed} />;
  const format2 = new Intl.NumberFormat(d.currency === "INR" ? "en-IN" : undefined, { style: "currency", currency: d.currency });
  const money = (n: number) => format2.format(n / 100);
  return (
    <>
      <PageHead back="/apps" title="Bills and expenses" />
      <section className="card">
        <header className="row between"><h2>Bills to pay</h2><BillForm d={d} /></header>
        {d.bills.length ? (
          <ul className="list">
            {d.bills.map((b) => (
              <li key={b.id} className="row wrap user">
                <div className="grow">
                  {b.title} · <span className="money">{money(b.amount)}</span>
                  <span className="small block muted">
                    {b.due < d.today ? <b className="late">Overdue since {format(b.due, { day: "numeric", month: "short" })}</b> : `Due ${relativeDay(b.due, d.today).replace(/^To(day|morrow)/, "to$1")}`}
                    {b.repeat !== "once" && (b.repeat === "monthly" ? " · every month" : " · every year")}
                  </span>
                </div>
                <div className="row actions">
                  <FormDialog trigger="Mark as paid" title={`Pay ${b.title}`} submit="Mark as paid"
                    action={(v) => send("POST", `/api/bills/${b.id}/pay`, { ...v, due: b.due })}>
                    <label>Amount<input name="amount" required inputMode="decimal" autoComplete="off" defaultValue={plain(b.amount)} /></label>
                    <div className="pair">
                      <label>Paid on<input type="date" name="date" required defaultValue={d.today} /></label>
                      <PaidBy people={d.people} value={me.id} />
                    </div>
                  </FormDialog>
                  <BillForm bill={b} d={d} />
                  <ActionButton className="text-button" action={() => send("DELETE", `/api/bills/${b.id}`)} confirm={`Delete ${b.title}? Payments already made stay in your expenses.`}>Delete</ActionButton>
                </div>
              </li>
            ))}
          </ul>
        ) : <p className="muted">No bills to pay. Add rent, electricity or phone recharges to see them coming.</p>}
      </section>

      <section className="card">
        <header className="row between wrap">
          <nav className="row" aria-label="Month">
            <Link className="icon-button" href={`/apps/bills?m=${d.previous}`} keepScroll aria-label="Previous month"><Icon name="left" /></Link>
            <h2>{format(`${d.month}-01`, { month: "long", year: "numeric" })}</h2>
            <Link className="icon-button" href={`/apps/bills?m=${d.next}`} keepScroll aria-label="Next month"><Icon name="right" /></Link>
          </nav>
          <ExpenseForm d={d} me={me} />
        </header>
        <p className="hero">{money(d.total)}</p>
        <p className="muted small">spent this month</p>
        {d.expenses.length > 0 && (
          <div className="columns" style={{ margin: "18px 0" }}>
            <Totals title="By category" rows={d.byCategory} of={d.total} money={money} />
            <Totals title="Paid by" rows={d.byPerson} of={d.total} money={money} />
          </div>
        )}
        {d.expenses.length ? (
          <ul className="list">
            {d.expenses.map((e) => (
              <li key={e.id} className="row expense">
                <div className="grow">
                  {e.title}
                  <span className="muted small block">{format(e.date, { day: "numeric", month: "short" })} · {e.category} · {e.username ?? "Former member"}{e.bill_id && " · bill"}</span>
                </div>
                <span className="money">{money(e.amount)}</span>
                {(me.role === "admin" || e.user_id === me.id) && (
                  <div className="row actions">
                    <ExpenseForm expense={e} d={d} me={me} />
                    <ActionButton className="text-button" action={() => send("DELETE", `/api/expenses/${e.id}`)} confirm={e.bill_id ? "Delete this payment? If it’s the bill’s latest, the bill becomes due again." : "Delete this expense?"}>Delete</ActionButton>
                  </div>
                )}
              </li>
            ))}
          </ul>
        ) : <p className="muted" style={{ marginTop: 14 }}>No expenses this month.</p>}
      </section>
    </>
  );
}
