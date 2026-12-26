"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import { AlertCircle, Check } from "lucide-react";
import { idle } from "@/app/admin/_lib/form";
import { leaveEmail } from "../actions";

/** Optional, and only after a suggestion was sent. Skipped when this visitor already left one (`known`). */
export function LeaveEmail({ known }: { known: boolean }) {
  // Decided once: saving must not make the thank-you vanish if the page refreshes behind it.
  const [skip] = useState(known);
  const [state, action, pending] = useActionState(leaveEmail, idle);
  if (skip) return null;
  if (state.ok) {
    return (
      <p className="help fm-inline" role="status">
        <Check aria-hidden /> Got it. We&apos;ll only write about what you sent, or to ask you to join us.
      </p>
    );
  }
  const error = state.fieldErrors?.email ?? state.error;
  return (
    <form action={action} className="fm-email" noValidate>
      <label className="fm-label" htmlFor="fm-email">
        Want to help out more? Leave your email
        <span className="fm-optional">Optional</span>
      </label>
      <div className="fm-email-row">
        <input
          id="fm-email"
          name="email"
          type="email"
          className="input fm-input"
          autoComplete="email"
          placeholder="you@example.com"
          maxLength={254}
          defaultValue={state.values?.email ?? ""}
          aria-invalid={error ? true : undefined}
          aria-describedby="fm-email-note"
        />
        <button type="submit" className="btn btn-secondary" disabled={pending}>{pending ? "Saving…" : "Save email"}</button>
      </div>
      {error ? (
        <p className="error" id="fm-email-note" role="alert"><AlertCircle aria-hidden /> {error}</p>
      ) : (
        <p className="help" id="fm-email-note">If we like what you send, we may invite you to add places with us. No newsletters. <Link href="/privacy">Privacy policy</Link></p>
      )}
    </form>
  );
}
