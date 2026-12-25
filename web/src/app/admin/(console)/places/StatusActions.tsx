"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useFormStatus } from "react-dom";
import { ActionForm } from "../../_components/ActionForm";
import { placeStatusAction } from "./actions";

type Intent = "approve" | "reject" | "hide" | "unhide" | "reopen";

type Spec = {
  label: string;
  title: string;
  body: string;
  confirm: string;
  /** Show a note box (required for reject, optional for hide). */
  note?: "required" | "optional";
  className: string;
};

const SPECS: Record<Intent, Spec> = {
  approve: {
    label: "Approve",
    title: "Approve this place?",
    body: "It goes live on the public site straight away, in its destination and in search.",
    confirm: "Approve place",
    className: "btn btn-primary btn-sm",
  },
  reject: {
    label: "Reject",
    title: "Reject this place?",
    body: "It stays out of the public site. You can re-open it later. Add a short note for the history.",
    confirm: "Reject place",
    note: "required",
    className: "btn btn-danger btn-sm",
  },
  hide: {
    label: "Hide",
    title: "Hide this place from the public site?",
    body: "Visitors will no longer see it, but its link, photos and trip plans are kept. You can unhide it any time.",
    confirm: "Hide place",
    note: "optional",
    className: "btn btn-secondary btn-sm",
  },
  unhide: {
    label: "Unhide",
    title: "Show this place again?",
    body: "It becomes visible on the public site again.",
    confirm: "Unhide place",
    className: "btn btn-primary btn-sm",
  },
  reopen: {
    label: "Re-open",
    title: "Move back to pending?",
    body: "The place returns to the pending list for another review. It is not public yet.",
    confirm: "Re-open place",
    className: "btn btn-secondary btn-sm",
  },
};

const BY_STATUS: Record<string, Intent[]> = {
  pending: ["approve", "reject"],
  approved: ["hide"],
  hidden: ["unhide"],
  rejected: ["reopen"],
  merged: [],
};

function Confirm({ children, danger }: { children: string; danger?: boolean }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className={danger ? "btn btn-danger btn-sm" : "btn btn-ink btn-sm"} disabled={pending}>
      {children}
    </button>
  );
}

function StatusAction({ placeId, intent }: { placeId: string; intent: Intent }) {
  const spec = SPECS[intent];
  const [open, setOpen] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const noteId = useId();

  // Move focus into the confirmation when it opens, and back to the button when it closes.
  useEffect(() => {
    if (open) panel.current?.querySelector<HTMLElement>("textarea, button[type=submit]")?.focus();
  }, [open]);

  function close() {
    setOpen(false);
    trigger.current?.focus();
  }

  return (
    <div className="status-action">
      <button ref={trigger} type="button" className={spec.className} aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        {spec.label}
      </button>
      {open && (
        <div ref={panel} role="group" aria-labelledby={titleId} className="status-confirm" onKeyDown={(e) => e.key === "Escape" && close()}>
          <p className="status-confirm-title" id={titleId}>{spec.title}</p>
          <p className="help">{spec.body}</p>
          <ActionForm action={placeStatusAction} className="admin-stack">
            <input type="hidden" name="id" value={placeId} />
            <input type="hidden" name="intent" value={intent} />
            {spec.note && (
              <div className="field">
                <label className="field-label" htmlFor={noteId}>Note{spec.note === "optional" ? " (optional)" : ""}</label>
                <textarea id={noteId} name="note" className="input admin-textarea" rows={2} maxLength={500} required={spec.note === "required"} />
              </div>
            )}
            <div className="admin-actions">
              <Confirm danger={intent === "reject"}>{spec.confirm}</Confirm>
              <button type="button" className="btn btn-ghost btn-sm" onClick={close}>Cancel</button>
            </div>
          </ActionForm>
        </div>
      )}
    </div>
  );
}

export function StatusActions({ placeId, status }: { placeId: string; status: string }) {
  const intents = BY_STATUS[status] ?? [];
  if (!intents.length) return null;
  return (
    <div className="status-actions">
      {intents.map((intent) => (
        <StatusAction key={intent} placeId={placeId} intent={intent} />
      ))}
    </div>
  );
}
