"use client";

import { createContext, useActionState, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { useFormStatus } from "react-dom";
import Link from "next/link";
import { AlertCircle, Check, ChevronDown } from "lucide-react";
import { idle, type ActionState } from "@/app/admin/_lib/form";

type Action = (prev: ActionState, formData: FormData) => Promise<ActionState>;

const FormState = createContext<ActionState>(idle);

type Next = { href: string; label: string };

/**
 * A visitor-facing form wired to a server action. Shows field errors and keeps what was typed when the
 * server rejects it (focus goes to the first problem); on success it swaps to a thank-you panel with a next step.
 */
export function PublicForm({
  action,
  children,
  successTitle,
  successText,
  againLabel,
  submitLabel = "Send for review",
  next,
  afterSuccess,
}: {
  action: Action;
  children: ReactNode;
  successTitle: string;
  successText: string;
  againLabel: string;
  submitLabel?: string;
  next?: Next;
  /** Shown under the thank-you, e.g. an optional follow-up question. */
  afterSuccess?: ReactNode;
}) {
  const [round, setRound] = useState(0);
  return (
    <FormBody
      key={round}
      action={action}
      submitLabel={submitLabel}
      success={<SuccessPanel title={successTitle} text={successText} againLabel={againLabel} again={() => setRound((r) => r + 1)} next={next}>{afterSuccess}</SuccessPanel>}
    >
      {children}
    </FormBody>
  );
}

function FormBody({ action, children, success, submitLabel }: { action: Action; children: ReactNode; success: ReactNode; submitLabel: string }) {
  const [state, formAction] = useActionState(action, idle);
  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (!state.fieldErrors || !Object.keys(state.fieldErrors).length) return;
    formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [state]);
  if (state.ok) return <>{success}</>;
  return (
    <FormState value={state}>
      <form action={formAction} className="fm" noValidate ref={formRef}>
        {children}
        {/* Honeypot: invisible to people, tempting to bots. */}
        <div className="fm-hp" aria-hidden>
          <label>
            Leave this empty
            <input name="company" tabIndex={-1} autoComplete="off" defaultValue="" />
          </label>
        </div>
        <div className="fm-bar">
          {state.error && (
            <p className="error" role="alert">
              <AlertCircle aria-hidden /> {state.error}
            </p>
          )}
          <Submit label={submitLabel} />
          <p className="help fm-legal">
            By sending you agree to our <Link href="/terms">Terms</Link>. <Link href="/privacy">Privacy policy</Link>
          </p>
        </div>
      </form>
    </FormState>
  );
}

function Submit({ label }: { label: string }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className="btn btn-plan" disabled={pending}>
      {pending ? "Sending…" : label}
    </button>
  );
}

function SuccessPanel({ title, text, again, againLabel, next, children }: { title: string; text: string; again: () => void; againLabel: string; next?: Next; children?: ReactNode }) {
  return (
    <div className="fm-success">
      <span className="fm-success-icon">
        <Check aria-hidden />
      </span>
      <div role="status">
        <h2 className="fm-success-title">{title}</h2>
        <p className="page-sub">{text}</p>
      </div>
      {children}
      <div className="fm-success-actions">
        {next && (
          <Link href={next.href} className="btn btn-plan">
            {next.label}
          </Link>
        )}
        <button type="button" className="btn btn-secondary" onClick={again}>
          {againLabel}
        </button>
      </div>
    </div>
  );
}

/** One card of the form, with a heading and an optional one-line explanation. */
export function Card({ id, title, description, children }: { id: string; title: string; description?: ReactNode; children: ReactNode }) {
  return (
    <section className="fm-card" aria-labelledby={`${id}-h`} id={id === "report" ? "report" : undefined}>
      <header className="fm-card-head">
        <h2 className="fm-card-title" id={`${id}-h`}>
          {title}
        </h2>
        {description && <p className="help">{description}</p>}
      </header>
      <div className="fm-card-body">{children}</div>
    </section>
  );
}

function useField(name: string, initial?: string) {
  const state = useContext(FormState);
  return { error: state.fieldErrors?.[name], value: state.values?.[name] ?? initial ?? "" };
}

type Shell = { name: string; label: ReactNode; help?: ReactNode; optional?: boolean; counter?: { length: number; max: number }; after?: ReactNode };

function describedBy({ name, help, counter }: Shell, error?: string) {
  const ids = [error ? `fm-e-${name}` : help ? `fm-h-${name}` : null, counter ? `fm-c-${name}` : null].filter(Boolean);
  return ids.length ? ids.join(" ") : undefined;
}

/** Label above, input, then the error (which replaces the help text). */
export function Field({ error, children, ...shell }: Shell & { error?: string; children: (p: { id: string; invalid: boolean; describedBy?: string }) => ReactNode }) {
  const { name, label, help, optional, counter, after } = shell;
  const over = counter && counter.length > counter.max;
  const near = counter && !over && counter.length > counter.max * 0.9;
  return (
    <div className="fm-field">
      <div className="fm-label-row">
        <label className="fm-label" htmlFor={`fm-${name}`}>
          {label}
          {optional && <span className="fm-optional">Optional</span>}
        </label>
        {counter && (
          <span id={`fm-c-${name}`} className={over ? "fm-counter fm-counter-over" : near ? "fm-counter fm-counter-near" : "fm-counter"}>
            {counter.length} / {counter.max}
          </span>
        )}
      </div>
      {children({ id: `fm-${name}`, invalid: !!error, describedBy: describedBy(shell, error) })}
      {after}
      {error ? (
        <p className="error" id={`fm-e-${name}`}>
          <AlertCircle aria-hidden /> {error}
        </p>
      ) : help ? (
        <p className="help" id={`fm-h-${name}`}>
          {help}
        </p>
      ) : null}
    </div>
  );
}

type TextProps = { name: string; label: ReactNode; help?: ReactNode; optional?: boolean; initial?: string; after?: ReactNode } & Omit<React.ComponentProps<"input">, "name" | "defaultValue" | "children">;

export function TextInput({ name, label, help, optional, initial, after, ...rest }: TextProps) {
  const { value, error } = useField(name, initial);
  // Keyed by value: a failed submit puts back what was typed.
  return <TextInputInner key={value} {...{ name, label, help, optional, after, error, value }} rest={rest} />;
}

function TextInputInner({ name, label, help, optional, after, error, value, rest }: Omit<TextProps, "initial"> & { error?: string; value: string; rest: Omit<React.ComponentProps<"input">, "name" | "defaultValue" | "children"> }) {
  const [length, setLength] = useState(value.length);
  const max = typeof rest.maxLength === "number" ? rest.maxLength : undefined;
  const counter = max && max >= 100 ? { length, max } : undefined;
  return (
    <Field name={name} label={label} help={help} optional={optional} error={error} counter={counter} after={after}>
      {(p) => (
        <input
          {...rest}
          id={p.id}
          name={name}
          className="input fm-input"
          defaultValue={value}
          onChange={(e) => setLength(e.target.value.length)}
          aria-invalid={p.invalid || undefined}
          aria-describedby={p.describedBy}
        />
      )}
    </Field>
  );
}

type AreaProps = { name: string; label: ReactNode; help?: ReactNode; optional?: boolean; initial?: string; rows?: number; maxLength?: number; placeholder?: string };

export function TextArea({ name, label, help, optional, initial, rows = 4, maxLength, placeholder }: AreaProps) {
  const { value, error } = useField(name, initial);
  return <TextAreaInner key={value} {...{ name, label, help, optional, rows, maxLength, placeholder, error, value }} />;
}

function TextAreaInner({ name, label, help, optional, rows, maxLength, placeholder, error, value }: Omit<AreaProps, "initial"> & { error?: string; value: string }) {
  const [length, setLength] = useState(value.length);
  return (
    <Field name={name} label={label} help={help} optional={optional} error={error} counter={maxLength ? { length, max: maxLength } : undefined}>
      {(p) => (
        <textarea
          id={p.id}
          name={name}
          className="input fm-textarea"
          rows={rows}
          placeholder={placeholder}
          defaultValue={value}
          onChange={(e) => setLength(e.target.value.length)}
          aria-invalid={p.invalid || undefined}
          aria-describedby={p.describedBy}
        />
      )}
    </Field>
  );
}

export function SelectInput({ name, label, options, placeholder, initial, help }: { name: string; label: ReactNode; options: readonly { value: string; label: string }[]; placeholder: string; initial?: string; help?: ReactNode }) {
  const { value, error } = useField(name, initial);
  return (
    <Field name={name} label={label} help={help} error={error}>
      {(p) => (
        <div className="fm-select">
          <select id={p.id} name={name} className="input fm-input" defaultValue={value} key={value} aria-invalid={p.invalid || undefined} aria-describedby={p.describedBy}>
            <option value="">{placeholder}</option>
            {options.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
          <ChevronDown aria-hidden />
        </div>
      )}
    </Field>
  );
}

type Option = { value: string; label: string; body?: string; icon?: ReactNode };

/**
 * Pick one. `chips` for short names, `cards` for options that need a sentence. Native radios, so arrow keys work.
 * `onChange` hears the picked value (the report form shows more fields for some reasons).
 */
export function RadioGroup({
  name,
  legend,
  options,
  initial,
  onChange,
  variant = "cards",
  help,
  hideLegend,
}: {
  name: string;
  legend: ReactNode;
  options: readonly Option[];
  initial?: string;
  onChange?: (value: string) => void;
  variant?: "chips" | "cards";
  help?: ReactNode;
  /** The card heading already says it: keep the legend for screen readers only. */
  hideLegend?: boolean;
}) {
  const { value, error } = useField(name, initial);
  const describedBy = error ? `fm-e-${name}` : help ? `fm-h-${name}` : undefined;
  return (
    <fieldset className="fm-field fm-fieldset" key={value} aria-describedby={describedBy} onChange={onChange ? (e) => (e.target instanceof HTMLInputElement ? onChange(e.target.value) : undefined) : undefined}>
      <legend className={hideLegend ? "live" : "fm-label"}>{legend}</legend>
      <div className={variant === "chips" ? "fm-chips" : "fm-choices"}>
        {options.map((o, i) =>
          variant === "chips" ? (
            <label key={o.value} className="fm-chip">
              <input type="radio" name={name} value={o.value} defaultChecked={value === o.value} className="fm-choice-input" aria-invalid={error && i === 0 ? true : undefined} />
              <span>{o.label}</span>
            </label>
          ) : (
            <label key={o.value} className="fm-pick fm-pick-compact">
              <input type="radio" name={name} value={o.value} defaultChecked={value === o.value} aria-invalid={error && i === 0 ? true : undefined} />
              <span className="fm-pick-text">
                <span className="fm-pick-title">{o.label}</span>
                {o.body && <span className="fm-pick-body">{o.body}</span>}
              </span>
              <span className="fm-pick-tick" aria-hidden>
                <Check />
              </span>
            </label>
          ),
        )}
      </div>
      {error ? (
        <p className="error" id={`fm-e-${name}`}>
          <AlertCircle aria-hidden /> {error}
        </p>
      ) : help ? (
        <p className="help" id={`fm-h-${name}`}>
          {help}
        </p>
      ) : null}
    </fieldset>
  );
}

/** The form's current state, for children that keep their own (the location picker, the photo picker). */
export function useFormState() {
  return useContext(FormState);
}
