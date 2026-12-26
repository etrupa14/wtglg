"use client";

import { createContext, useActionState, useContext, useEffect, useRef, type ComponentProps, type ReactNode } from "react";
import { useFormStatus } from "react-dom";
import { AlertCircle, Check, ChevronDown } from "lucide-react";
import { idle, type ActionState } from "../_lib/form";

const FormState = createContext<ActionState>(idle);

/** The last result of the surrounding ActionForm's action (errors, field errors, echoed values). */
export const useActionFormState = () => useContext(FormState);

/**
 * A form wired to a server action; shows its message/error and per-field errors, and keeps what was typed.
 * After a failed submit, focus moves to the first field marked aria-invalid. `messages="none"` leaves showing
 * the error/success line to the children (via useActionFormState).
 */
export function ActionForm({
  action,
  children,
  className,
  messages = "end",
  ...formProps
}: {
  action: (prev: ActionState, formData: FormData) => Promise<ActionState>;
  children: ReactNode;
  className?: string;
  messages?: "end" | "none";
} & Omit<ComponentProps<"form">, "action" | "children" | "className" | "ref" | "noValidate">) {
  const [state, formAction] = useActionState(action, idle);
  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (!state.fieldErrors || !Object.keys(state.fieldErrors).length) return;
    const first = formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]');
    first?.focus();
  }, [state]);
  return (
    <FormState value={state}>
      <form action={formAction} className={className} noValidate ref={formRef} {...formProps}>
        {children}
        {messages === "end" && state.error && (
          <p className="error" role="alert">
            <AlertCircle aria-hidden /> {state.error}
          </p>
        )}
        {messages === "end" && state.ok && state.message && (
          <p className="admin-ok" role="status">
            <Check aria-hidden /> {state.message}
          </p>
        )}
      </form>
    </FormState>
  );
}

export function SubmitButton({ children, className = "btn btn-ink" }: { children: ReactNode; className?: string }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className={className} disabled={pending}>
      {children}
    </button>
  );
}

type FieldProps = { name: string; label: ReactNode; help?: string; children: ReactNode };

export function Field({ name, label, help, children }: FieldProps) {
  const error = useContext(FormState).fieldErrors?.[name];
  return (
    <div className="field">
      <label className="field-label" htmlFor={`f-${name}`}>
        {label}
      </label>
      {children}
      {help && !error && <p className="help" id={`h-${name}`}>{help}</p>}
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
}: { name: string; label: ReactNode; help?: string; initial?: string | number } & Omit<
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
        aria-describedby={error ? `e-${name}` : help ? `h-${name}` : undefined}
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
  help,
}: {
  name: string;
  label: ReactNode;
  options: readonly { value: string; label: string }[];
  initial?: string;
  help?: string;
}) {
  const { error, value } = useValue(name, initial);
  return (
    <Field name={name} label={label} help={help}>
      <div className="as-select">
        <select id={`f-${name}`} name={name} className="input" defaultValue={value} key={value} aria-invalid={error ? true : undefined} aria-describedby={error ? `e-${name}` : undefined}>
          {options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
        <ChevronDown aria-hidden />
      </div>
    </Field>
  );
}

export function CheckboxField({ name, label, initial }: { name: string; label: string; initial?: boolean }) {
  const state = useContext(FormState);
  const checked = state.values ? state.values[name] === "on" : (initial ?? false);
  return (
    <label className="as-pick">
      <input type="checkbox" name={name} defaultChecked={checked} key={String(checked)} />
      <span className="as-pick-text">{label}</span>
      <span className="as-pick-tick" aria-hidden>
        <Check />
      </span>
    </label>
  );
}
