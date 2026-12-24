"use client";

import { useActionState } from "react";
import { MailCheck } from "lucide-react";
import { requestSignIn } from "./actions";
import { idle } from "../_lib/form";

export function SignInForm({ error }: { error?: string }) {
  const [state, action, pending] = useActionState(requestSignIn, idle);

  if (state.ok) {
    return (
      <div className="note" role="status">
        <MailCheck aria-hidden />
        <div>
          <strong>Check your email.</strong>
          <p className="help">{state.message} The link works once and expires in 15 minutes.</p>
        </div>
      </div>
    );
  }

  return (
    <form action={action} className="admin-stack" noValidate>
      {error && <p className="error" role="alert">That sign-in link didn&apos;t work. Request a new one below.</p>}
      <div className="field">
        <label className="field-label" htmlFor="email">Email</label>
        <input
          id="email"
          name="email"
          type="email"
          className="input"
          autoComplete="email"
          autoFocus
          required
          defaultValue={state.values?.email ?? ""}
          aria-invalid={state.fieldErrors?.email ? true : undefined}
        />
        {state.fieldErrors?.email && <p className="error">{state.fieldErrors.email}</p>}
      </div>
      <button type="submit" className="btn btn-ink" disabled={pending}>
        {pending ? "Sending…" : "Email me a sign-in link"}
      </button>
    </form>
  );
}
