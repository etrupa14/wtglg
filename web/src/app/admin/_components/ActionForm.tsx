"use client";

import { createContext, useActionState, useContext, type ReactNode } from "react";
import { useFormStatus } from "react-dom";
import { AlertCircle, Check } from "lucide-react";
import { idle, type ActionState } from "../_lib/form";

const FormState = createContext<ActionState>(idle);

/** A form wired to a server action; shows its message/error and per-field errors, and keeps what was typed. */
export function ActionForm({
  action,
  children,
  className,
}: {
  action: (prev: ActionState, formData: FormData) => Promise<ActionState>;
  children: ReactNode;
  className?: string;
}) {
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
        {state.ok && state.message && (
          <p className="admin-ok" role="status">
            <Check aria-hidden /> {state.message}
          </p>
        )}
      </form>
    </FormState>
  );
}

export function SubmitButton({ children, className = "btn btn-ink btn-sm" }: { children: ReactNode; className?: string }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className={className} disabled={pending}>
      {children}
    </button>
  );
}

type FieldProps = { name: string; label: string; help?: string; children: ReactNode };

export function Field({ name, label, help, children }: FieldProps) {
  const error = useContext(FormState).fieldErrors?.[name];
  return (
    <div className="field">
      <label className="field-label" htmlFor={`f-${name}`}>
        {label}
      </label>
      {children}
      {help && !error && <p className="help">{help}</p>}
      {error && (
        <p className="error" id={`e-${name}`}>
          <AlertCircle aria-hidden /> {error}
        </p>
      )}
    </div>
  );
}

function useValue(name: string, initial: string | number | boolean | undefined) {
  const state = useContext(FormState);
  const error = state.fieldErrors?.[name];
  const submitted = state.values?.[name];
  return { error, value: submitted ?? (initial === undefined ? "" : String(initial)), submitted: state.values !== undefined };
}

export function TextField({
  name,
  label,
  help,
  initial,
  ...rest
}: { name: string; label: string; help?: string; initial?: string | number } & Omit<
  React.ComponentProps<"input">,
  "name" | "defaultValue" | "children"
>) {
  const { error, value } = useValue(name, initial);
  return (
    <Field name={name} label={label} help={help}>
      <input
        id={`f-${name}`}
        name={name}
        className="input"
        defaultValue={value}
        key={value}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `e-${name}` : undefined}
        {...rest}
      />
    </Field>
  );
}

export function SelectField({
  name,
  label,
  options,
  initial,
}: {
  name: string;
  label: string;
  options: readonly { value: string; label: string }[];
  initial?: string;
}) {
  const { error, value } = useValue(name, initial);
  return (
    <Field name={name} label={label}>
      <select id={`f-${name}`} name={name} className="input" defaultValue={value} key={value} aria-invalid={error ? true : undefined}>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </Field>
  );
}

export function CheckboxField({ name, label, initial }: { name: string; label: string; initial?: boolean }) {
  const state = useContext(FormState);
  const checked = state.values ? state.values[name] === "on" : (initial ?? false);
  return (
    <label className="check">
      <input type="checkbox" name={name} defaultChecked={checked} key={String(checked)} />
      <span>{label}</span>
    </label>
  );
}
