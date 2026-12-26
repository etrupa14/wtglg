"use client";

import { useActionState, useState } from "react";
import { useFormStatus } from "react-dom";
import { AlertCircle, MailCheck } from "lucide-react";
import { continueWithGoogle, requestSignIn } from "./actions";
import { idle } from "../_lib/form";

export function SignInForm({ error, google }: { error?: string; google: boolean }) {
  // Bumping the round remounts the form, which is how "use a different email" starts over.
  const [round, setRound] = useState(0);
  return (
    <>
      {error && (
        <p className="fm-banner" role="alert">
          <AlertCircle aria-hidden /> {error}
        </p>
      )}
      {google && (
        <>
          <form action={continueWithGoogle}>
            <GoogleButton />
          </form>
          <p className="fm-or" aria-hidden><span>or</span></p>
        </>
      )}
      <Form key={round} google={google} again={() => setRound((r) => r + 1)} />
    </>
  );
}

function GoogleButton() {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className="btn btn-secondary fm-google" disabled={pending}>
      <svg viewBox="0 0 48 48" width="20" height="20" aria-hidden>
        <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
        <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
        <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
        <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
      </svg>
      {pending ? "Opening Google…" : "Continue with Google"}
    </button>
  );
}

function Form({ google, again }: { google: boolean; again: () => void }) {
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
          autoFocus={!google}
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
