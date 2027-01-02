import { useEffect, useId, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from "react";
import { Icon } from "./icon";
import { Link } from "./router";
import type { Result } from "./types";

type FormProps = {
  action: (values: Record<string, string>) => Promise<Result>;
  submit: string;
  children: ReactNode;
  onDone?: (result: Result) => void;
};
/** Keeps what was typed when the server reports a problem. */
export function ActionForm({ action, submit, children, onDone }: FormProps) {
  const [state, setState] = useState<Result>({});
  const [pending, setPending] = useState(false);
  return (
    <form className="form" onSubmit={async (e) => {
      e.preventDefault();
      if (pending) return;
      const form = e.currentTarget;
      setPending(true);
      const result = await action(Object.fromEntries(new FormData(form)) as Record<string, string>);
      setPending(false);
      setState(result);
      if (!result.error) { form.reset(); onDone?.(result); }
    }}>
      {children}
      <p className={state.error ? "message bad" : "message good"} role="status">{state.error ?? state.ok}</p>
      <button className="button primary" disabled={pending}>{pending ? "One moment…" : submit}</button>
    </form>
  );
}

export function FormDialog({ trigger, title, className = "button", ...form }: Omit<FormProps, "onDone"> & {
  trigger: ReactNode; title: string; className?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const heading = useId();
  const [opened, setOpened] = useState(0); // a new key each time gives a fresh form
  return (
    <>
      <button type="button" className={className} onClick={() => { setOpened((n) => n + 1); ref.current?.showModal(); }}>{trigger}</button>
      <dialog ref={ref} aria-labelledby={heading}>
        <header className="row between">
          <h2 id={heading}>{title}</h2>
          <button type="button" className="icon-button" aria-label="Close" onClick={() => ref.current?.close()}><Icon name="close" /></button>
        </header>
        {opened > 0 && <ActionForm key={opened} {...form} onDone={() => ref.current?.close()} />}
      </dialog>
    </>
  );
}

export function ActionButton({ action, confirm: question, className = "button", children, ...rest }: {
  action: () => Promise<Result>; confirm?: string;
} & Omit<ButtonHTMLAttributes<HTMLButtonElement>, "action">) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();
  return (
    <>
      <button type="button" {...rest} className={className} disabled={pending} onClick={async () => {
        if (question && !window.confirm(question)) return;
        setPending(true);
        setError((await action()).error);
        setPending(false);
      }}>{children}</button>
      {error && <span className="message bad" role="alert">{error}</span>}
    </>
  );
}

export const AddLabel = ({ children }: { children: string }) => <><Icon name="plus" size={16} />{children}</>;

export function useTitle(title: string) {
  useEffect(() => { document.title = title === "Home" ? "Home" : `${title} · Home`; }, [title]);
}
export function PageHead({ title, children, action, back }: { title: string; children?: ReactNode; action?: ReactNode; back?: string }) {
  return <header className="page-head"><div>{back && <Link href={back} className="small back">Apps</Link>}<h1>{title}</h1>{children && <p className="muted">{children}</p>}</div>{action}</header>;
}
/** Shown until a page has its data. */
export const Loading = ({ failed }: { failed: boolean }) =>
  <p className="muted" role="status">{failed ? "Can’t reach the server. Trying again." : "Loading…"}</p>;
