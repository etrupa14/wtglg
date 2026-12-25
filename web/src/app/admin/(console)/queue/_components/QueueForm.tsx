"use client";

import { createContext, useActionState, useContext, type ReactNode } from "react";
import { useFormStatus } from "react-dom";
import { AlertCircle } from "lucide-react";
import { idle, type ActionState } from "../../../_lib/form";

const FormState = createContext<ActionState>(idle);

/** A staff decision form. Like the admin ActionForm, but also covers textareas, and keeps edits when the server says no. */
export function QueueForm({ action, children, className = "admin-stack" }: { action: (prev: ActionState, formData: FormData) => Promise<ActionState>; children: ReactNode; className?: string }) {
  const [state, formAction] = useActionState(action, idle);
  return (
    <FormState value={state}>
      <form action={formAction} className={className} noValidate>
        {children}
        {state.error && (
          <p className="error" role="alert">
            <AlertCircle aria-hidden /> {state.error}
          </p>
        )}
      </form>
    </FormState>
  );
}

export function Submit({ children, className = "btn btn-ink btn-sm" }: { children: ReactNode; className?: string }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className={className} disabled={pending}>
      {pending ? "Working…" : children}
    </button>
  );
}

function useValue(name: string, initial: string | undefined) {
  const state = useContext(FormState);
  return { error: state.fieldErrors?.[name], value: state.values?.[name] ?? initial ?? "" };
}

function Wrap({ name, label, error, children }: { name: string; label: string; error?: string; children: ReactNode }) {
  return (
    <div className="field">
      <label className="field-label" htmlFor={`q-${name}`}>{label}</label>
      {children}
      {error && (
        <p className="error">
          <AlertCircle aria-hidden /> {error}
        </p>
      )}
    </div>
  );
}

export function Text({ name, label, initial, ...rest }: { name: string; label: string; initial?: string } & Omit<React.ComponentProps<"input">, "name" | "defaultValue" | "children">) {
  const { error, value } = useValue(name, initial);
  return (
    <Wrap name={name} label={label} error={error}>
      <input {...rest} id={`q-${name}`} name={name} className="input" defaultValue={value} key={value} aria-invalid={error ? true : undefined} />
    </Wrap>
  );
}

export function Area({ name, label, initial, rows = 3 }: { name: string; label: string; initial?: string; rows?: number }) {
  const { error, value } = useValue(name, initial);
  return (
    <Wrap name={name} label={label} error={error}>
      <textarea id={`q-${name}`} name={name} className="input sq-textarea" rows={rows} defaultValue={value} key={value} aria-invalid={error ? true : undefined} />
    </Wrap>
  );
}

export function Pick({ name, label, options, initial }: { name: string; label: string; options: readonly { value: string; label: string }[]; initial?: string }) {
  const { error, value } = useValue(name, initial);
  return (
    <Wrap name={name} label={label} error={error}>
      <select id={`q-${name}`} name={name} className="input" defaultValue={value} key={value}>
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </Wrap>
  );
}

export function Tick({ name, label, initial = false }: { name: string; label: ReactNode; initial?: boolean }) {
  const state = useContext(FormState);
  const checked = state.values ? state.values[name] === "on" : initial;
  return (
    <label className="check">
      <input type="checkbox" name={name} defaultChecked={checked} key={String(checked)} />
      <span>{label}</span>
    </label>
  );
}
