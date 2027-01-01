"use client";
import { useId, useRef, useState, useSyncExternalStore, useTransition, type ButtonHTMLAttributes, type ReactNode } from "react";
import type { FormState } from "@/lib/types";
import { Icon } from "./icon";

const LOST = { error: "The server didn’t answer. Check your connection and try again." };
/** Redirects are thrown by Next.js and must pass through. */
async function attempt(run: () => Promise<FormState>): Promise<FormState> {
  try {
    return (await run()) ?? {};
  } catch (e) {
    if (typeof e === "object" && e && "digest" in e && String(e.digest).startsWith("NEXT_")) throw e;
    return LOST;
  }
}

const never = () => () => {};
/** False until the page's scripts run. A tap before that would silently lose the form. */
const useReady = () => useSyncExternalStore(never, () => true, () => false);

type FormProps = {
  action: (form: FormData) => Promise<FormState>;
  submit: string;
  children: ReactNode;
  onDone?: () => void;
};
/** Keeps what was typed when the server reports a problem. */
export function ActionForm({ action, submit, children, onDone }: FormProps) {
  const [state, setState] = useState<FormState>({});
  const ready = useReady();
  const [pending, start] = useTransition();
  return (
    <form
      className="form"
      method="post"
      onSubmit={(e) => {
        e.preventDefault();
        const form = e.currentTarget;
        const data = new FormData(form);
        start(async () => {
          const result = await attempt(() => action(data));
          setState(result);
          if (result.ok) {
            form.reset();
            onDone?.();
          }
        });
      }}
    >
      {children}
      <p className={state.error ? "message bad" : "message good"} role="status">{state.error ?? state.ok}</p>
      <button className="button primary" disabled={pending || !ready}>{!ready ? "Loading…" : pending ? "One moment…" : submit}</button>
    </form>
  );
}

export function FormDialog({ trigger, title, className = "button", ...form }: Omit<FormProps, "onDone"> & {
  trigger: ReactNode; title: string; className?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const heading = useId();
  const [open, setOpen] = useState(0); // a new key each time gives a fresh form
  return (
    <>
      <button type="button" className={className} onClick={() => { setOpen((n) => n + 1); ref.current?.showModal(); }}>
        {trigger}
      </button>
      <dialog ref={ref} aria-labelledby={heading}>
        <header className="row between">
          <h2 id={heading}>{title}</h2>
          <button type="button" className="icon-button" aria-label="Close" onClick={() => ref.current?.close()}>
            <Icon name="close" />
          </button>
        </header>
        <ActionForm key={open} {...form} onDone={() => ref.current?.close()} />
      </dialog>
    </>
  );
}

export function ActionButton({ action, confirm: question, className = "button", children, ...rest }: {
  action: () => Promise<FormState>; confirm?: string;
} & Omit<ButtonHTMLAttributes<HTMLButtonElement>, "action">) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string>();
  return (
    <>
      <button
        type="button"
        {...rest}
        className={className}
        disabled={pending}
        onClick={() => {
          if (question && !window.confirm(question)) return;
          start(async () => setError((await attempt(action)).error));
        }}
      >
        {children}
      </button>
      {error && <span className="message bad" role="alert">{error}</span>}
    </>
  );
}
