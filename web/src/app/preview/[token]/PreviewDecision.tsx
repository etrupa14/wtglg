"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { AlertCircle, Check, CircleCheck, EyeOff, ImagePlus, Loader2, PencilLine, X } from "lucide-react";
import { PhotoUploader } from "@/components/photos/PhotoUploader";
import type { PhotoUploadActions } from "@/components/photos/types";
import type { InviteKind } from "@/lib/invites/messages";
import { CHANGE_FIELDS, CHANGE_LABEL, CHANGE_LIMITS, RESPONDER_ROLES, RESPONDER_ROLE_LABEL, type ChangeField, type Decision, type ResponderRole } from "@/lib/invites/schemas";
import { Confirmation } from "./Confirmation";
import { confirmUploadAction, openedAction, requestUploadAction, respondAction, type RespondActionResult } from "./actions";

type Props = {
  token: string;
  /** "published": the place is live already; decline becomes "Take it down" (hidden at once). */
  kind: InviteKind;
  placeName: string;
  autoPublish: boolean;
  expiresOn: string;
  photos: { id: string; src: string | null; caption: string }[];
  uploads: number;
  current: Record<ChangeField, string>;
};

const CONTACT_EMAIL = "hello@wtggrlg.com";
const PHONE = /^\+?[0-9][0-9\s\-()]{6,19}$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const LONG_FIELDS: ChangeField[] = ["description", "tip"];

type Done = Extract<RespondActionResult, { ok: true }>["result"];

export function PreviewDecision({ token, kind, placeName, autoPublish, expiresOn, photos, uploads, current }: Props) {
  const id = useId();
  const formRef = useRef<HTMLFormElement>(null);
  const [decision, setDecision] = useState<Decision | null>(null);
  const [photoOk, setPhotoOk] = useState<Record<string, boolean>>(() => Object.fromEntries(photos.map((p) => [p.id, true])));
  const [changes, setChanges] = useState<Record<ChangeField, string>>(current);
  const [note, setNote] = useState("");
  const [name, setName] = useState("");
  const [role, setRole] = useState<ResponderRole | "">("");
  const [contact, setContact] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<Done | null>(null);
  const [uploaderOpen, setUploaderOpen] = useState(false);
  const [uploaded, setUploaded] = useState(uploads);

  // Count the link as opened only when a real browser shows it (not link-preview bots).
  useEffect(() => {
    void openedAction(token);
  }, [token]);

  const uploadActions: PhotoUploadActions = useMemo(
    () => ({ requestUpload: (input) => requestUploadAction(token, input), confirmUpload: (photoId) => confirmUploadAction(token, photoId) }),
    [token],
  );

  const okCount = photos.filter((p) => photoOk[p.id]).length;
  const edited = CHANGE_FIELDS.filter((f) => changes[f].trim() !== current[f].trim());
  const fid = (n: string) => `${id}-${n}`;

  function validate(): Record<string, string> {
    const out: Record<string, string> = {};
    if (!decision) out.decision = "Choose one of the three options.";
    if (!name.trim()) out.name = "Tell us your name.";
    if (!role) out.role = "Tell us how you're connected to the business.";
    const c = contact.trim();
    if (!c) out.contact = "Add an email or phone number so we can reach you.";
    else if (!EMAIL.test(c) && !PHONE.test(c)) out.contact = "Enter a valid email or phone number.";
    if (decision === "changes") {
      if (!changes.name.trim()) out["changes.name"] = "The listing needs a name.";
      if (!edited.length) out.changes = "Change at least one detail, or choose Approve.";
    }
    return out;
  }

  function focusFirstError() {
    requestAnimationFrame(() => formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"], [data-error="true"]')?.focus());
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    const found = validate();
    setErrors(found);
    setFormError(null);
    if (Object.keys(found).length) {
      focusFirstError();
      return;
    }
    setBusy(true);
    const changed = Object.fromEntries(edited.map((f) => [f, changes[f].trim()]));
    const res = await respondAction(token, {
      decision,
      name: name.trim(),
      role,
      contact: contact.trim(),
      note: note.trim(),
      photos: decision === "decline" ? {} : photoOk,
      changes: decision === "changes" ? changed : {},
    }).catch(() => null);
    setBusy(false);
    if (!res) {
      setFormError("We couldn't reach the server. Check your connection and try again.");
      return;
    }
    if (!res.ok) {
      setErrors(res.fieldErrors);
      setFormError(res.message);
      if (Object.keys(res.fieldErrors).length) focusFirstError();
      return;
    }
    setDone(res.result);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  if (done) return <Confirmation kind={kind} decision={done.decision} published={done.published} photosPublished={done.photosPublished} placeName={placeName} />;

  const live = kind === "published";
  const choices: { value: Decision; title: string; body: string; icon: React.ReactNode }[] = live
    ? [
        { value: "approve", title: "Looks good", body: "Keep it up, with the photos you OK.", icon: <CircleCheck aria-hidden /> },
        { value: "changes", title: "Suggest changes", body: "Fix a detail. We'll update it after a quick check.", icon: <PencilLine aria-hidden /> },
        { value: "decline", title: "Take it down", body: "We'll hide it right away. No questions asked.", icon: <EyeOff aria-hidden /> },
      ]
    : [
    {
      value: "approve",
      title: autoPublish ? "Approve and publish" : "Approve",
      body: autoPublish ? "Looks good. Publish it with the photos you OK." : "Looks good. We'll publish it after a final check.",
      icon: <CircleCheck aria-hidden />,
    },
    { value: "changes", title: "Suggest changes", body: "Fix a detail first. We'll update it before publishing.", icon: <PencilLine aria-hidden /> },
    { value: "decline", title: "Don't list us", body: "We won't publish it. No questions asked.", icon: <EyeOff aria-hidden /> },
  ];

  const primary = live
    ? decision === "approve" ? "Keep it up" : decision === "changes" ? "Send my changes" : decision === "decline" ? "Take it down now" : "Continue"
    : decision === "approve" ? (autoPublish ? "Approve and publish" : "Approve listing") : decision === "changes" ? "Send my changes" : decision === "decline" ? "Don't list us" : "Continue";

  return (
    <form ref={formRef} className="bi-decide" onSubmit={submit} noValidate aria-labelledby={fid("q")}>
      <section className="bi-section">
        <h2 className="bi-h2" id={fid("q")}>What would you like us to do?</h2>
        <p className="bi-sub">The link works until {expiresOn}.</p>
        <div className="bi-choices" role="radiogroup" aria-labelledby={fid("q")} aria-invalid={errors.decision ? true : undefined} data-error={errors.decision ? "true" : undefined} tabIndex={errors.decision ? -1 : undefined}>
          {choices.map((c) => (
            <label key={c.value} className={`bi-choice bi-choice-${c.value}`} data-selected={decision === c.value || undefined}>
              <input type="radio" name="decision" value={c.value} checked={decision === c.value} onChange={() => { setDecision(c.value); setErrors((e) => ({ ...e, decision: "" })); }} />
              <span className="bi-choice-icon">{c.icon}</span>
              <span className="bi-choice-text">
                <span className="bi-choice-title">{c.title}</span>
                <span className="bi-choice-body">{c.body}</span>
              </span>
              <span className="bi-choice-tick" aria-hidden><Check /></span>
            </label>
          ))}
        </div>
        {errors.decision && <FieldError>{errors.decision}</FieldError>}
      </section>

      {(decision === "approve" || decision === "changes") && (
        <section className="bi-section bi-reveal" aria-labelledby={fid("photos")}>
          <h2 className="bi-h2" id={fid("photos")}>Photos</h2>
          {photos.length > 0 ? (
            <>
              <p className="bi-sub">Untick any photo you don&apos;t want us to use{live ? " (we'll take it off your page)" : ""}. {okCount} of {photos.length} OK.</p>
              <ul className="bi-photos">
                {photos.map((p) => (
                  <li key={p.id} className="bi-photo" data-off={!photoOk[p.id] || undefined}>
                    <div className="bi-photo-img">
                      {/* eslint-disable-next-line @next/next/no-img-element -- short-lived private preview URL */}
                      {p.src ? <img src={p.src} alt={p.caption || `Photo of ${placeName}`} /> : <span className="bi-photo-missing">Still processing</span>}
                    </div>
                    <label className="bi-switch">
                      <input type="checkbox" role="switch" checked={!!photoOk[p.id]} onChange={(e) => setPhotoOk((s) => ({ ...s, [p.id]: e.target.checked }))} />
                      <span className="bi-switch-track" aria-hidden><span className="bi-switch-thumb" /></span>
                      <span>OK to use</span>
                    </label>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <p className="bi-sub">{live ? `We don't have photos of ${placeName} yet. Got a few you like? Add them below.` : `We don't have photos of ${placeName} yet. A few good shots help people around here find you.`}</p>
          )}

          <div className="bi-upload">
            {!uploaderOpen ? (
              <button type="button" className="bi-upload-open" onClick={() => setUploaderOpen(true)}>
                <ImagePlus aria-hidden />
                <span>
                  <strong>Add your own photos</strong>
                  <span className="bi-sub">{uploaded > 0 ? `${uploaded} added. Add another?` : "Optional. We show them after a quick check."}</span>
                </span>
              </button>
            ) : (
              <div className="bi-upload-panel">
                <div className="bi-upload-head">
                  <h3 className="bi-h3">Add your own photos</h3>
                  <button type="button" className="icon-btn" aria-label="Close" onClick={() => setUploaderOpen(false)}><X aria-hidden /></button>
                </div>
                <PhotoUploader
                  placeId="from-invite"
                  actions={uploadActions}
                  rightsLabel="We own these photos or have the right to share them"
                  successMessage="Thanks! We'll add it after a quick check."
                  onDone={() => setUploaded((n) => n + 1)}
                />
              </div>
            )}
          </div>
        </section>
      )}

      {decision === "changes" && (
        <section className="bi-section bi-reveal" aria-labelledby={fid("changes")}>
          <h2 className="bi-h2" id={fid("changes")}>What should we change?</h2>
          <p className="bi-sub">Edit anything that&apos;s wrong or missing. {edited.length ? `${edited.length} change${edited.length > 1 ? "s" : ""} so far.` : ""}</p>
          {errors.changes && <FieldError>{errors.changes}</FieldError>}
          <div className="bi-fields">
            {CHANGE_FIELDS.map((f) => {
              const err = errors[`changes.${f}`];
              const props = {
                id: fid(f),
                className: "input bi-input",
                value: changes[f],
                maxLength: CHANGE_LIMITS[f],
                "aria-invalid": err ? true : undefined,
                onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setChanges((s) => ({ ...s, [f]: e.target.value })),
              };
              return (
                <div key={f} className="field">
                  <label className="field-label bi-label" htmlFor={fid(f)}>
                    {CHANGE_LABEL[f]} {edited.includes(f) && <span className="bi-edited">Edited</span>}
                  </label>
                  {LONG_FIELDS.includes(f) ? <textarea rows={f === "description" ? 4 : 2} {...props} /> : <input type={f === "phone" ? "tel" : "text"} {...props} />}
                  {err && <FieldError>{err}</FieldError>}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {decision && (
        <section className="bi-section bi-reveal" aria-labelledby={fid("note")}>
          <label className="bi-h2 bi-label-block" htmlFor={fid("note-input")} id={fid("note")}>
            {decision === "decline" ? "Anything you'd like to tell us?" : "Anything else?"} <span className="bi-opt">Optional</span>
          </label>
          <textarea
            id={fid("note-input")}
            className="input bi-input"
            rows={2}
            maxLength={1000}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder={decision === "decline" ? "A reason helps us, but you don't have to give one." : "A note for our team"}
          />
        </section>
      )}

      {decision && (
        <section className="bi-section bi-reveal" aria-labelledby={fid("who")}>
          <h2 className="bi-h2" id={fid("who")}>Who are you?</h2>
          <p className="bi-sub">
            We keep this as a record of your answer and only use it to reach you about this listing. <Link href="/privacy">Privacy</Link>
          </p>
          <div className="bi-fields">
            <div className="field">
              <label className="field-label bi-label" htmlFor={fid("name")}>Your name</label>
              <input id={fid("name")} className="input bi-input" autoComplete="name" maxLength={120} value={name} onChange={(e) => setName(e.target.value)} aria-invalid={errors.name ? true : undefined} />
              {errors.name && <FieldError>{errors.name}</FieldError>}
            </div>
            <fieldset className="field bi-fieldset">
              <legend className="field-label bi-label">You are the…</legend>
              <div className="bi-segments" data-error={errors.role ? "true" : undefined} tabIndex={errors.role ? -1 : undefined}>
                {RESPONDER_ROLES.map((r) => (
                  <label key={r} className="bi-segment" data-selected={role === r || undefined}>
                    <input type="radio" name="role" value={r} checked={role === r} onChange={() => setRole(r)} />
                    {RESPONDER_ROLE_LABEL[r]}
                  </label>
                ))}
              </div>
              {errors.role && <FieldError>{errors.role}</FieldError>}
            </fieldset>
            <div className="field">
              <label className="field-label bi-label" htmlFor={fid("contact")}>Email or phone</label>
              <input id={fid("contact")} className="input bi-input" inputMode="email" autoComplete="email" maxLength={200} value={contact} onChange={(e) => setContact(e.target.value)} aria-invalid={errors.contact ? true : undefined} placeholder="you@example.com or 0917 123 4567" />
              {errors.contact && <FieldError>{errors.contact}</FieldError>}
            </div>
          </div>
        </section>
      )}

      <div className={`bi-submit ${decision ? "bi-submit-sticky" : ""}`}>
        {formError && <FieldError>{formError}</FieldError>}
        <button type="submit" className={`btn bi-primary ${decision === "decline" ? "bi-primary-decline" : ""}`} disabled={busy}>
          {busy ? <><Loader2 className="bi-spin" aria-hidden /> Sending…</> : primary}
        </button>
        <p className="bi-fine">Questions? <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a></p>
      </div>
    </form>
  );
}

function FieldError({ children }: { children: React.ReactNode }) {
  return (
    <p className="error" role="alert"><AlertCircle aria-hidden /> {children}</p>
  );
}
