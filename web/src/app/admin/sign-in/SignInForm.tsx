"use client";

import { useActionState, useState } from "react";
import { AlertCircle, MailCheck } from "lucide-react";
import { requestSignIn } from "./actions";
import { idle } from "../_lib/form";

export function SignInForm({ error }: { error?: string }) {
  // Bumping the round remounts the form, which is how "use a different email" starts over.
  const [round, setRound] = useState(0);
  return <Form key={round} error={error} again={() => setRound((r) => r + 1)} />;
}

function Form({ error, again }: { error?: string; again: () => void }) {
  const [state, action, pending] = useActionState(requestSignIn, idle);
  const [email, setEmail] = useState("");

  if (state.ok) {
    return (
      <div className="fm-success fm-auth-sent" role="status">
        <span className="fm-success-icon">
          <MailCheck aria-hidden />
        </span>
        <h2 className="fm-success-title">Check your email</h2>
        <p className="help">
          {state.message} The link works once and expires in 15 minutes.
        </p>
        <div className="fm-success-actions">
          <button type="button" className="btn btn-secondary" onClick={again}>
            Use a different email
          </button>
        </div>
      </div>
    );
  }

  const fieldError = state.fieldErrors?.email;
  return (
    <form action={action} className="fm" noValidate>
      {error && (
        <p className="fm-banner" role="alert">
          <AlertCircle aria-hidden /> That sign-in link didn&apos;t work. Request a new one below.
        </p>
      )}
      <div className="fm-field">
        <label className="fm-label" htmlFor="email">
          Email
        </label>
        <input
          id="email"
          name="email"
          type="email"
          className="input fm-input"
          autoComplete="email"
          inputMode="email"
          autoFocus
          required
          placeholder="you@example.com"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          aria-invalid={fieldError ? true : undefined}
          aria-describedby={fieldError ? "email-error" : undefined}
        />
        {fieldError && (
          <p className="error" id="email-error">
            <AlertCircle aria-hidden /> {fieldError}
          </p>
        )}
      </div>
      <button type="submit" className="btn btn-ink" disabled={pending}>
        {pending ? "Sending…" : "Email me a sign-in link"}
      </button>
    </form>
  );
}
