"use client";

import { createContext, useActionState, useContext, useState, type ReactNode } from "react";
import { useFormStatus } from "react-dom";
import { AlertCircle, Check } from "lucide-react";
import { idle, type ActionState } from "@/app/admin/_lib/form";

type Action = (prev: ActionState, formData: FormData) => Promise<ActionState>;

const FormState = createContext<ActionState>(idle);

/**
 * A visitor-facing form wired to a server action. Shows field errors and keeps what was typed when the
 * server rejects it; on success it swaps to the success panel, whose button starts a fresh form.
 */
export function PublicForm({ action, children, successTitle, successText, againLabel }: { action: Action; children: ReactNode; successTitle: string; successText: string; againLabel: string }) {
  const [round, setRound] = useState(0);
  return (
    <FormBody key={round} action={action} success={<SuccessPanel title={successTitle} text={successText} againLabel={againLabel} again={() => setRound((r) => r + 1)} />}>
      {children}
    </FormBody>
  );
}

function FormBody({ action, children, success }: { action: Action; children: ReactNode; success: ReactNode }) {
  const [state, formAction] = useActionState(action, idle);
  if (state.ok) return <>{success}</>;
  return (
    <FormState value={state}>
      <form action={formAction} className="sg-form" noValidate>
        {children}
        {/* Honeypot: invisible to people, tempting to bots. */}
        <div className="sg-hp" aria-hidden>
          <label>
            Leave this empty
            <input name="company" tabIndex={-1} autoComplete="off" defaultValue="" />
          </label>
        </div>
        {state.error && (
          <p className="error" role="alert">
            <AlertCircle aria-hidden /> {state.error}
          </p>
        )}
        <Submit />
      </form>
    </FormState>
  );
}

function Submit() {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className="btn btn-plan sg-submit" disabled={pending}>
      {pending ? "Sending…" : "Send for review"}
    </button>
  );
}

function SuccessPanel({ title, text, again, againLabel }: { title: string; text: string; again: () => void; againLabel: string }) {
  return (
    <div className="sg-success" role="status">
      <span className="sg-success-icon"><Check aria-hidden /></span>
      <h2 className="sg-success-title">{title}</h2>
      <p className="page-sub">{text}</p>
      <div className="sg-success-actions">
        <button type="button" className="btn btn-secondary" onClick={again}>{againLabel}</button>
      </div>
    </div>
  );
}

function useField(name: string, initial?: string) {
  const state = useContext(FormState);
  return { error: state.fieldErrors?.[name], value: state.values?.[name] ?? initial ?? "" };
}

type FieldRender = (props: { id: string; invalid: boolean; describedBy?: string }) => ReactNode;

function Field({ name, label, help, optional, children }: { name: string; label: string; help?: string; optional?: boolean; children: FieldRender }) {
  const { error } = useField(name);
  return (
    <div className="field">
      <label className="field-label" htmlFor={`sg-${name}`}>
        {label}
        {optional && <span className="sg-optional"> (optional)</span>}
      </label>
      {children({ id: `sg-${name}`, invalid: !!error, describedBy: error ? `sg-e-${name}` : help ? `sg-h-${name}` : undefined })}
      {help && !error && <p className="help" id={`sg-h-${name}`}>{help}</p>}
      {error && (
        <p className="error" id={`sg-e-${name}`}>
          <AlertCircle aria-hidden /> {error}
        </p>
      )}
    </div>
  );
}

type TextProps = { name: string; label: string; help?: string; optional?: boolean; initial?: string } & Omit<React.ComponentProps<"input">, "name" | "defaultValue" | "children">;

export function TextInput({ name, label, help, optional, initial, ...rest }: TextProps) {
  const { value } = useField(name, initial);
  return (
    <Field name={name} label={label} help={help} optional={optional}>
      {(p) => <input {...rest} id={p.id} name={name} className="input" defaultValue={value} key={value} aria-invalid={p.invalid || undefined} aria-describedby={p.describedBy} />}
    </Field>
  );
}

export function TextArea({ name, label, help, optional, initial, rows = 4, maxLength }: { name: string; label: string; help?: string; optional?: boolean; initial?: string; rows?: number; maxLength?: number }) {
  const { value } = useField(name, initial);
  return (
    <Field name={name} label={label} help={help} optional={optional}>
      {(p) => <textarea id={p.id} name={name} className="input sg-textarea" rows={rows} maxLength={maxLength} defaultValue={value} key={value} aria-invalid={p.invalid || undefined} aria-describedby={p.describedBy} />}
    </Field>
  );
}

export function SelectInput({ name, label, options, placeholder, initial }: { name: string; label: string; options: readonly { value: string; label: string }[]; placeholder: string; initial?: string }) {
  const { value } = useField(name, initial);
  return (
    <Field name={name} label={label}>
      {(p) => (
        <select id={p.id} name={name} className="input" defaultValue={value} key={value} aria-invalid={p.invalid || undefined} aria-describedby={p.describedBy}>
          <option value="">{placeholder}</option>
          {options.map((o) => (
            <option key={o.value} value={o.value}>{o.label}</option>
          ))}
        </select>
      )}
    </Field>
  );
}

export function RadioGroup({ name, legend, options, initial }: { name: string; legend: string; options: readonly { value: string; label: string }[]; initial?: string }) {
  const { value, error } = useField(name, initial);
  return (
    <fieldset className="sg-radios" key={value}>
      <legend className="field-label">{legend}</legend>
      {options.map((o) => (
        <label key={o.value} className="check">
          <input type="radio" name={name} value={o.value} defaultChecked={value === o.value} />
          <span>{o.label}</span>
        </label>
      ))}
      {error && (
        <p className="error">
          <AlertCircle aria-hidden /> {error}
        </p>
      )}
    </fieldset>
  );
}

/** The form's current state, for children that keep their own (the location picker). */
export function useFormState() {
  return useContext(FormState);
}
