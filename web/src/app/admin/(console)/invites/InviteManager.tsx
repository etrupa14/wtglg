"use client";

import { useId, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertCircle, AlertTriangle, Check, Copy, Eye, Camera, Handshake, Link2, Mail, MessageCircle, Send, X } from "lucide-react";
import { INVITE_KIND_LABEL, contactLinks, type InviteKind, type InviteMessages } from "@/lib/invites/messages";
import { CHANGE_LABEL, RESPONDER_ROLE_LABEL, type ChangeField, type ResponderRole } from "@/lib/invites/schemas";
import { createInviteAction, markHandledAction, revokeInviteAction } from "./actions";

export type PanelInvite = {
  id: string;
  kind: InviteKind;
  status: "sent" | "opened" | "approved" | "changes_requested" | "declined" | "revoked" | "expired";
  autoPublish: boolean;
  tokenHint: string;
  createdAt: string;
  createdByName: string | null;
  expiresAt: string;
  openedAt: string | null;
  respondedAt: string | null;
  revokedAt: string | null;
  responder: { name: string; role: ResponderRole | null; contact: string } | null;
  note: string | null;
  requestedChanges: Partial<Record<ChangeField, string>> | null;
  submissionId: string | null;
  /** Human-readable to-dos left by the answer. */
  attention: string[];
  photos: { photoId: string; decision: "pending" | "approved" | "declined"; uploadedByBusiness: boolean; previewUrl: string | null }[];
};

type Props = {
  placeId: string;
  placeName: string;
  placeStatus: string;
  invites: PanelInvite[];
  photos: { id: string; previewUrl: string | null; status: string; processed: boolean }[];
  social: { facebook: string | null; instagram: string | null };
};

const STATUS_CHIP: Record<PanelInvite["status"], { label: string; cls: string }> = {
  sent: { label: "Waiting · not opened", cls: "badge-pending" },
  opened: { label: "Waiting · opened", cls: "badge-community" },
  approved: { label: "Approved", cls: "badge-approved" },
  changes_requested: { label: "Changes requested", cls: "badge-gem" },
  declined: { label: "Declined", cls: "badge-rejected" },
  revoked: { label: "Link withdrawn", cls: "badge-hidden" },
  expired: { label: "Expired", cls: "badge-hidden" },
};

const ACTIVE = new Set(["sent", "opened"]);
const ANSWERED = new Set(["approved", "changes_requested", "declined"]);

function useCopy() {
  const [copied, setCopied] = useState<string | null>(null);
  return {
    copied,
    copy: async (key: string, text: string) => {
      try {
        await navigator.clipboard.writeText(text);
        setCopied(key);
        setTimeout(() => setCopied((c) => (c === key ? null : c)), 1800);
      } catch {
        setCopied(null);
      }
    },
  };
}

export function InviteManager({ placeId, placeName, placeStatus, invites, photos, social }: Props) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [created, setCreated] = useState<{ kind: InviteKind; link: string; tokenHint: string; messages: InviteMessages } | null>(null);
  const [composing, setComposing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const latest = invites[0];
  const active = latest && ACTIVE.has(latest.status) ? latest : null;
  const lastAnswer = invites.find((i) => ANSWERED.has(i.status));
  const declined = lastAnswer?.status === "declined" ? lastAnswer : null;
  const todo = invites.filter((i) => i.attention.length);
  // First ask: the composer is the panel. After that, asking again is one click away, not in the way.
  const showComposer = composing || (!invites.length && !created);

  function run(work: () => Promise<{ ok: boolean; error?: string }>, after?: () => void) {
    setError(null);
    startTransition(async () => {
      const res = await work().catch(() => ({ ok: false, error: "Something went wrong. Please try again." }));
      if (!res.ok) {
        setError(res.error ?? "Something went wrong.");
        return;
      }
      after?.();
      router.refresh();
    });
  }

  return (
    <section className="bp" aria-labelledby="bp-h">
      <div className="bp-head">
        <div>
          <h2 className="bp-title" id="bp-h"><Handshake aria-hidden /> Ask the business</h2>
          <p className="bp-sub">
            {placeStatus === "approved"
              ? `${placeName} is live. Send them a link to their page: they approve it, suggest changes, pick which photos we may use, or take it down. Their answer is kept as proof.`
              : `Send ${placeName} a private preview of their listing. They approve it, suggest changes, pick which photos we may use, or tell us not to list them. Their answer is kept as proof.`}
          </p>
        </div>
        {latest && <span className={`badge ${STATUS_CHIP[latest.status].cls}`}>{STATUS_CHIP[latest.status].label}</span>}
      </div>

      {declined && (
        <div className="bp-warn" role="alert">
          <AlertTriangle aria-hidden />
          {declined.kind === "published" ? (
            <div>
              <strong>The business took its page down. Don&apos;t put it back up.</strong>
              {declined.responder ? `${declined.responder.name} (${RESPONDER_ROLE_LABEL[declined.responder.role ?? "other"]})` : "They"} asked on {declined.respondedAt} and the place was hidden right away.
              {declined.note && <> Their note: &ldquo;{declined.note}&rdquo;</>}
              {placeStatus === "approved" && <> The place is public again: hide it now.</>} If they change their mind, they&apos;ll write to us.
            </div>
          ) : (
          <div>
            <strong>The business asked not to be listed. Don&apos;t publish this place.</strong>
            {declined.responder ? `${declined.responder.name} (${RESPONDER_ROLE_LABEL[declined.responder.role ?? "other"]})` : "They"} declined on {declined.respondedAt}.
            {declined.note && <> Their note: &ldquo;{declined.note}&rdquo;</>}
            {placeStatus === "approved" && <> The place is still public: hide it now.</>} If they change their mind, send them a new preview first.
          </div>
          )}
        </div>
      )}

      {todo.map((i) => (
        <div key={i.id} className="bp-todo">
          <AlertCircle aria-hidden />
          <div className="bp-todo-body">
            <ul>{i.attention.map((a) => <li key={a}>{a}</li>)}</ul>
            <div className="bp-actions">
              <Link className="btn btn-secondary btn-sm" href={`/admin/places/${placeId}/photos`}>Open photos</Link>
              <button type="button" className="btn btn-ghost btn-sm" disabled={pending} onClick={() => run(() => markHandledAction({ inviteId: i.id, placeId }))}>
                <Check aria-hidden /> Mark as handled
              </button>
            </div>
          </div>
        </div>
      ))}

      {created && <CreatedLink created={created} placeName={placeName} social={social} onClose={() => setCreated(null)} />}

      {active && !created && !composing && (
        <div className="bp-actions">
          <p className="bp-sub" style={{ margin: 0, flex: "1 1 100%" }}>
            Link ending in <code>…{active.tokenHint}</code> is open until {active.expiresAt}. For security we can&apos;t show it again: make a new one if you lost it.
          </p>
          <button type="button" className="btn btn-secondary btn-sm" disabled={pending} onClick={() => setComposing(true)}><Send aria-hidden /> Make a new link</button>
          <button type="button" className="btn btn-ghost btn-sm" disabled={pending} onClick={() => run(() => revokeInviteAction({ inviteId: active.id, placeId }))}><X aria-hidden /> Withdraw link</button>
        </div>
      )}

      {!active && !created && !showComposer && (
        <div className="bp-actions">
          <button type="button" className="btn btn-secondary btn-sm" disabled={pending} onClick={() => setComposing(true)}><Send aria-hidden /> Ask again with a new link</button>
        </div>
      )}

      {showComposer && (
        <Composer
          placeId={placeId}
          placeStatus={placeStatus}
          photos={photos}
          pending={pending}
          replacing={!!active}
          hasAnswer={!!lastAnswer}
          onCancel={composing ? () => setComposing(false) : undefined}
          onCreate={(kind, photoIds, autoPublish) =>
            run(
              async () => {
                const res = await createInviteAction({ placeId, kind, photoIds, autoPublish });
                if (res.ok) setCreated({ kind: res.kind, link: res.link, tokenHint: res.tokenHint, messages: res.messages });
                return res;
              },
              () => setComposing(false),
            )
          }
        />
      )}

      {error && <p className="error" role="alert"><AlertCircle aria-hidden /> {error}</p>}

      {latest && <Timeline invite={latest} />}

      {invites.length > 1 && (
        <details className="bp-older">
          <summary>Earlier links ({invites.length - 1})</summary>
          <ul>
            {invites.slice(1).map((i) => (
              <li key={i.id}>…{i.tokenHint} ({INVITE_KIND_LABEL[i.kind]}): {STATUS_CHIP[i.status].label}, created {i.createdAt}{i.responder ? `, answered by ${i.responder.name}` : ""}</li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}

const KIND_HELP: Record<InviteKind, { body: string; unavailable: string }> = {
  ask_first: { body: "Not public yet. They see a private preview and decide before anything goes live.", unavailable: "Only for places that aren't live yet." },
  published: { body: "It's live already. The message says so; they can fix it, pick photos or take it down right away.", unavailable: "Only for live places (published and not hidden)." },
};

function Composer({
  placeId,
  placeStatus,
  photos,
  pending,
  replacing,
  hasAnswer,
  onCancel,
  onCreate,
}: {
  placeId: string;
  placeStatus: string;
  photos: Props["photos"];
  pending: boolean;
  replacing: boolean;
  hasAnswer: boolean;
  onCancel?: () => void;
  onCreate: (kind: InviteKind, photoIds: string[], autoPublish: boolean) => void;
}) {
  const id = useId();
  // The scenario follows the place: live places get "Already published", the rest "Ask first" (the server checks too).
  const allowed: InviteKind = placeStatus === "approved" ? "published" : "ask_first";
  const [kind, setKind] = useState<InviteKind>(allowed);
  const [picked, setPicked] = useState<Set<string>>(() => new Set(photos.map((p) => p.id)));
  const [autoPublish, setAutoPublish] = useState(true);
  const toggle = (photoId: string) =>
    setPicked((s) => {
      const next = new Set(s);
      if (next.has(photoId)) next.delete(photoId);
      else next.add(photoId);
      return next;
    });

  return (
    <div className="bp-compose admin-stack">
      <fieldset className="admin-stack" style={{ border: 0, margin: 0, padding: 0 }}>
        <legend className="bi-h3">What kind of message?</legend>
        {(["ask_first", "published"] as const).map((k) => (
          <label key={k} className="bp-toggle" style={k === allowed ? undefined : { opacity: 0.55, cursor: "not-allowed" }}>
            <input type="radio" name={`${id}-kind`} value={k} checked={kind === k} disabled={k !== allowed} onChange={() => setKind(k)} />
            <span>
              <strong>{INVITE_KIND_LABEL[k]}</strong>
              <span className="help">{k === allowed ? KIND_HELP[k].body : `${KIND_HELP[k].body} ${KIND_HELP[k].unavailable}`}</span>
            </span>
          </label>
        ))}
      </fieldset>
      <div>
        <h3 className="bi-h3" id={`${id}-photos`}>Photos to ask about</h3>
        <p className="bp-sub">
          {photos.length
            ? kind === "published"
              ? `Tick the photos you'd like to use. The business picks which are OK; public ones they untick come down. ${picked.size} of ${photos.length} selected.`
              : `Tick the photos you'd like to use. They stay private until the business says OK. ${picked.size} of ${photos.length} selected.`
            : "No photos yet. You can still ask: the business can upload their own from the preview."}
        </p>
      </div>
      {photos.length > 0 && (
        <ul className="bp-picker" aria-labelledby={`${id}-photos`}>
          {photos.map((p, i) => (
            <li key={p.id}>
              <label className="bp-pick">
                {/* eslint-disable-next-line @next/next/no-img-element -- short-lived private preview URL */}
                {p.previewUrl ? <img src={p.previewUrl} alt={`Photo ${i + 1}`} /> : <span className="bp-pick-empty">{p.processed ? "No preview" : "Processing"}</span>}
                <input type="checkbox" checked={picked.has(p.id)} onChange={() => toggle(p.id)} aria-label={`Include photo ${i + 1}`} />
                {p.status === "approved" && <span className="badge badge-approved bp-pick-state">Public</span>}
              </label>
            </li>
          ))}
        </ul>
      )}
      {photos.length === 0 && (
        <Link className="admin-link" href={`/admin/places/${placeId}/photos`}>Add photos first (optional)</Link>
      )}
      {kind === "ask_first" && (
      <label className="bp-toggle">
        <input type="checkbox" checked={autoPublish} onChange={(e) => setAutoPublish(e.target.checked)} />
        <span>
          <strong>Publish automatically when they approve</strong>
          <span className="help">Off: their approval is recorded and the place waits in Review for you to publish.</span>
        </span>
      </label>
      )}
      <div className="bp-actions">
        <button type="button" className="btn btn-ink btn-sm" disabled={pending} onClick={() => onCreate(kind, [...picked], kind === "ask_first" && autoPublish)}>
          <Link2 aria-hidden /> {pending ? "Creating…" : replacing ? "Create a new link (withdraws the old one)" : hasAnswer ? "Ask again with a new link" : kind === "published" ? "Create link" : "Create preview link"}
        </button>
        {onCancel && <button type="button" className="btn btn-ghost btn-sm" onClick={onCancel}>Cancel</button>}
      </div>
    </div>
  );
}

function CreatedLink({ created, placeName, social, onClose }: { created: { kind: InviteKind; link: string; messages: InviteMessages }; placeName: string; social: Props["social"]; onClose: () => void }) {
  const { copied, copy } = useCopy();
  const links = contactLinks({ facebook: social.facebook, instagram: social.instagram, subject: created.messages.subject, body: created.messages.body });
  const copyBtn = (k: string, text: string, label: string) => (
    <button type="button" className="btn btn-secondary btn-sm" onClick={() => copy(k, text)} aria-live="polite">
      {copied === k ? <><Check aria-hidden /> Copied</> : <><Copy aria-hidden /> {label}</>}
    </button>
  );
  return (
    <div className="admin-stack" role="region" aria-label={created.kind === "published" ? "New link" : "New preview link"}>
      <div className="bp-link">
        <code title={created.link}>{created.link}</code>
        {copyBtn("link", created.link, "Copy link")}
      </div>
      <p className="bp-once">Copy it now: for security this link is shown only once.</p>

      <div className="bp-msgs">
        <div className="bp-msg">
          <div className="bp-msg-head">Message · {INVITE_KIND_LABEL[created.kind]} {copyBtn("message", created.messages.body, "Copy message")}</div>
          <pre>{created.messages.body}</pre>
        </div>
      </div>

      <div className="bp-send">
        {links.messenger && (
          <a className="btn btn-secondary btn-sm" href={links.messenger} target="_blank" rel="noopener noreferrer"><MessageCircle aria-hidden /> Open Messenger</a>
        )}
        {links.instagram && (
          <a className="btn btn-secondary btn-sm" href={links.instagram} target="_blank" rel="noopener noreferrer"><Camera aria-hidden /> Open Instagram DM</a>
        )}
        <a className="btn btn-secondary btn-sm" href={links.email}><Mail aria-hidden /> Write an email</a>
        <a className="btn btn-ghost btn-sm" href={created.link} target="_blank" rel="noopener noreferrer"><Eye aria-hidden /> See what {placeName} sees</a>
        <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>Done</button>
      </div>
      <p className="help">Paste the message and send it. Opening the link yourself marks it as opened.</p>
    </div>
  );
}

function Timeline({ invite }: { invite: PanelInvite }) {
  const outcome: Record<string, { title: string; tone: "done" | "info" | "bad" }> = {
    approved: { title: "Approved", tone: "done" },
    changes_requested: { title: "Suggested changes", tone: "info" },
    declined: invite.kind === "published" ? { title: "Taken down by the business", tone: "bad" } : { title: "Declined: don't list us", tone: "bad" },
    revoked: { title: "Link withdrawn", tone: "bad" },
    expired: { title: "Expired without an answer", tone: "bad" },
  };
  const end = outcome[invite.status];
  const approvedPhotos = invite.photos.filter((p) => !p.uploadedByBusiness);
  const uploads = invite.photos.filter((p) => p.uploadedByBusiness);
  return (
    <ol className="bp-timeline" aria-label="What happened">
      <li className="bp-step" data-tone="done">
        <span className="bp-dot" aria-hidden><Check /></span>
        <div className="bp-step-body">
          <span className="bp-step-title">{invite.kind === "published" ? "Link created · Already published" : "Preview link created · Ask first"}</span>
          <span className="bp-step-meta">
            {invite.createdAt}{invite.createdByName ? ` by ${invite.createdByName}` : ""} · {approvedPhotos.length} photo{approvedPhotos.length === 1 ? "" : "s"}
            {invite.kind === "ask_first" && ` · ${invite.autoPublish ? "publishes on approval" : "staff publish after approval"}`}
          </span>
        </div>
      </li>
      <li className="bp-step" data-tone={invite.openedAt ? "done" : undefined}>
        <span className="bp-dot" aria-hidden>{invite.openedAt ? <Check /> : null}</span>
        <div className="bp-step-body">
          <span className="bp-step-title">{invite.openedAt ? "Opened" : "Not opened yet"}</span>
          <span className="bp-step-meta">{invite.openedAt ?? `Open until ${invite.expiresAt}`}</span>
        </div>
      </li>
      <li className="bp-step" data-tone={end?.tone}>
        <span className="bp-dot" aria-hidden>{end ? end.tone === "bad" ? <X /> : <Check /> : null}</span>
        <div className="bp-step-body">
          <span className="bp-step-title">{end?.title ?? "Waiting for their answer"}</span>
          <span className="bp-step-meta">{invite.respondedAt ?? invite.revokedAt ?? (end ? "" : invite.kind === "published" ? "Approve, suggest changes or take it down" : "Approve, suggest changes or decline")}</span>
          {invite.responder && (
            <dl className="bp-dl">
              <dt>Who</dt><dd>{invite.responder.name} · {RESPONDER_ROLE_LABEL[invite.responder.role ?? "other"]}</dd>
              <dt>Contact</dt><dd>{invite.responder.contact}</dd>
              {invite.note && (<><dt>Note</dt><dd>{invite.note}</dd></>)}
              {invite.requestedChanges && Object.keys(invite.requestedChanges).length > 0 && (
                <>
                  <dt>Changes</dt>
                  <dd>
                    {Object.entries(invite.requestedChanges).map(([k, v]) => <div key={k}><strong>{CHANGE_LABEL[k as ChangeField] ?? k}:</strong> {v}</div>)}
                    {invite.submissionId && <Link className="admin-link" href={`/admin/queue/${invite.submissionId}`}>Review the changes</Link>}
                  </dd>
                </>
              )}
            </dl>
          )}
          {approvedPhotos.length > 0 && invite.responder && (
            <ul className="bp-thumbs" aria-label="Their photo choices">
              {approvedPhotos.map((p) => (
                <li key={p.photoId} className="bp-thumb" data-decision={p.decision} title={p.decision === "approved" ? "OK to use" : "Not OK"}>
                  {/* eslint-disable-next-line @next/next/no-img-element -- short-lived private preview URL */}
                  {p.previewUrl && <img src={p.previewUrl} alt={p.decision === "approved" ? "OK to use" : "Not OK to use"} />}
                  <span className="bp-thumb-mark" aria-hidden>{p.decision === "declined" ? <X /> : <Check />}</span>
                </li>
              ))}
            </ul>
          )}
          {uploads.length > 0 && <span className="bp-step-meta">They uploaded {uploads.length} photo{uploads.length === 1 ? "" : "s"}: approve them on the photos page.</span>}
        </div>
      </li>
    </ol>
  );
}
