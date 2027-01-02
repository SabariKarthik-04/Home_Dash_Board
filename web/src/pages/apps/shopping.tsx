import { useState } from "react";
import { send, useData } from "../../api";
import { Icon } from "../../icon";
import { ActionButton, Loading, PageHead, useTitle } from "../../ui";

type Item = { id: number; name: string; bought: number; username: string | null };

function Row({ item }: { item: Item }) {
  return (
    <li className="row">
      <ActionButton role="checkbox" aria-checked={!!item.bought} aria-label={item.name} className="checkbox"
        action={() => send("PUT", `/api/shopping/${item.id}`, { bought: !item.bought })}>
        {!!item.bought && <Icon name="check" size={16} />}
      </ActionButton>
      <div className="grow">
        <span className={item.bought ? "struck" : ""}>{item.name}</span>
        {item.username && <span className="muted small block">{item.bought ? "Bought" : "Added"} by {item.username}</span>}
      </div>
      <ActionButton className="icon-button faint" aria-label={`Remove ${item.name}`} action={() => send("DELETE", `/api/shopping/${item.id}`)}><Icon name="close" size={14} /></ActionButton>
    </li>
  );
}

export function Shopping() {
  useTitle("Shopping list");
  const { data: items, failed } = useData<Item[]>("/api/shopping", 3000);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string>();
  const [adding, setAdding] = useState(false);
  const needed = items?.filter((i) => !i.bought) ?? [], bought = items?.filter((i) => i.bought) ?? [];
  return (
    <div className="narrow">
      <PageHead back="/apps" title="Shopping list">{items && (needed.length ? `${needed.length} to buy` : "Nothing to buy")}</PageHead>
      <section className="card">
        <form className="inline-form" onSubmit={async (e) => {
          e.preventDefault();
          if (adding || !draft.trim()) return;
          setAdding(true);
          const r = await send("POST", "/api/shopping", { name: draft });
          setError(r.error);
          if (!r.error) setDraft("");
          setAdding(false);
        }}>
          <input aria-label="Item" placeholder="Milk, 2 litres" maxLength={120} enterKeyHint="done" value={draft} onChange={(e) => setDraft(e.target.value)} />
          <button className="button primary" disabled={adding || !draft.trim()}>Add</button>
        </form>
        {error && <p className="message bad" role="alert" style={{ marginTop: 8 }}>{error}</p>}
      </section>
      {!items ? <Loading failed={failed} /> : (
        <>
          {failed && <p className="message bad" role="alert">Connection lost. Changes may not be up to date.</p>}
          {needed.length > 0 && <section className="card"><ul className="list">{needed.map((i) => <Row key={i.id} item={i} />)}</ul></section>}
          {bought.length > 0 && (
            <section className="card">
              <header className="row between"><h2>Bought</h2>
                <ActionButton className="text-button" action={() => send("DELETE", "/api/shopping/bought")} confirm="Clear everything that’s been bought?">Clear</ActionButton>
              </header>
              <ul className="list">{bought.map((i) => <Row key={i.id} item={i} />)}</ul>
            </section>
          )}
        </>
      )}
    </div>
  );
}
