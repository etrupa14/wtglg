import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Copy, ExternalLink } from "lucide-react";
import { requireCanAnywhere } from "@/lib/auth/session";
import { can } from "@/lib/permissions";
import { isOnTeam } from "@/lib/guests/suggesters";
import { ActionForm, SubmitButton } from "../../../_components/ActionForm";
import { inviteSuggester } from "../../staff/actions";
import {
  SubmissionForbiddenError,
  SubmissionNotFoundError,
  getSubmission,
  mapsPinUrl,
  type EditPayload,
  type NewPlacePayload,
  type QueueKind,
  type ReportPayload,
  type SubmissionDetail,
} from "@/lib/submissions";
import { ApproveEditForm, ApproveNewPlaceForm, ApproveReportForm, MergeForm, RejectForm, type EditRow } from "../_components/Decisions";
import { PLATFORM_LABEL } from "@/lib/imports/client";
import { FIELD_LABEL, KIND_SINGULAR, RELATIONSHIP_LABEL, REPORT_REASON_LABEL, age, isWebUrl, sourceBadge, str, titleOf } from "../_lib/format";

export const metadata: Metadata = { title: "Review" };

export default async function SubmissionPage({ params }: PageProps<"/admin/queue/[id]">) {
  const staff = await requireCanAnywhere("submission.review");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();

  let detail: SubmissionDetail;
  try {
    detail = await getSubmission(id, staff);
  } catch (err) {
    if (err instanceof SubmissionNotFoundError || err instanceof SubmissionForbiddenError) notFound();
    throw err;
  }
  const { item, candidates, place, categories, photos } = detail;
  const kind = item.kind as QueueKind;
  const pending = item.status === "pending";
  const canInvite = kind === "new_place" && !!item.guest?.email && can(staff, "staff.manage") && !(await isOnTeam(item.guest.email));
  const categoryOptions = categories.map((c) => ({ value: c.id, label: c.name }));

  return (
    <>
      <Link href={`/admin/queue?kind=${kind}`} className="admin-link"><ArrowLeft aria-hidden style={{ width: 14, height: 14 }} /> Back to the queue</Link>
      <div className="admin-head">
        <h1 className="admin-h1">{titleOf(item)}</h1>
        <div className="admin-actions">
          <span className="badge badge-gem">{KIND_SINGULAR[kind]}</span>
          <span className={`badge badge-${item.status === "pending" ? "pending" : item.status === "rejected" ? "rejected" : "approved"}`}>{item.status}</span>
        </div>
      </div>
      <p className="help">
        {item.destinationName ?? "Unknown destination"} · from {item.origin === "community" ? (item.guest?.nickname ?? "a visitor") : item.origin === "import" ? "a staff import" : item.origin} · {age(item.createdAt)}
      </p>
      {item.guest?.email && (
        <p className="help">
          They left an email: <a className="admin-link" href={`mailto:${item.guest.email}`}>{item.guest.email}</a>. Not verified. Use it only to ask about what they sent or to invite them.
        </p>
      )}
      {canInvite && (
        <ActionForm action={inviteSuggester} className="admin-inline-form">
          <input type="hidden" name="email" value={item.guest!.email!} />
          <input type="hidden" name="name" value={item.guest!.nickname ?? ""} />
          <SubmitButton className="btn btn-secondary btn-sm">Invite as collaborator</SubmitButton>
        </ActionForm>
      )}

      {item.source && (
        <section className="admin-card" aria-labelledby="source">
          <h2 className="admin-h2" id="source">Source (staff only)</h2>
          <div className="im-source">
            <span className="badge badge-community">{sourceBadge(item)}</span>
            {isWebUrl(item.source.url) ? (
              <a className="admin-link im-source-url" href={item.source.url} target="_blank" rel="noopener noreferrer nofollow">
                Open the {PLATFORM_LABEL[item.source.platform]} post <ExternalLink aria-hidden style={{ width: 12, height: 12 }} />
              </a>
            ) : null}
          </div>
          <p className="help">{new URL(item.source.url).hostname}. Kept so you can check the post. Never shown to visitors. Don&apos;t copy its text, names or photos.</p>
        </section>
      )}

      {!pending && (
        <section className="admin-card">
          <h2 className="admin-h2">Decision</h2>
          <dl className="sq-dl">
            <dt>Result</dt><dd>{item.status}</dd>
            <dt>When</dt><dd>{item.reviewedAt ? item.reviewedAt.toISOString().slice(0, 16).replace("T", " ") + " UTC" : "-"}</dd>
            {item.decisionNote && (<><dt>Note</dt><dd>{item.decisionNote}</dd></>)}
          </dl>
        </section>
      )}

      <div className="sq-detail">
        <div className="sq-col">
          {kind === "new_place" && <NewPlaceSummary payload={item.payload as unknown as NewPlacePayload} categoryName={categories.find((c) => c.id === item.payload.categoryId)?.name} />}
          {kind === "edit" && <EditSummary payload={item.payload as unknown as EditPayload} place={place} />}
          {kind === "report" && <ReportSummary payload={item.payload as unknown as ReportPayload} place={item.place ? { ...item.place, destinationSlug: item.destinationSlug } : null} photoCount={photos.filter((p) => p.requested).length} />}

          {kind === "new_place" && (
            <section className="admin-card" aria-labelledby="dups">
              <h2 className="admin-h2" id="dups">Possible duplicates</h2>
              {candidates.length === 0 ? (
                <p className="help">No similar places were found when this was sent.</p>
              ) : (
                candidates.map((c) => (
                  <div key={c.place.id} className="sq-candidate">
                    <div className="sq-candidate-top">
                      <strong>{c.place.name}</strong>
                      <span className="sq-score"><Copy aria-hidden style={{ width: 14, height: 14 }} /> {Math.round(c.score * 100)}% match</span>
                    </div>
                    <p className="admin-muted">{c.place.destinationName} · {c.place.status}{c.place.address ? ` · ${c.place.address}` : ""}</p>
                    <ul className="sq-reasons">{c.reasons.map((r) => <li key={r}>{r}</li>)}</ul>
                    <div className="admin-actions">
                      {c.place.status === "approved" && (
                        <Link href={`/${c.place.destinationSlug}/${c.place.slug}`} className="admin-link" target="_blank">Open page <ExternalLink aria-hidden style={{ width: 12, height: 12 }} /></Link>
                      )}
                      {pending && can(staff, "submission.review", { destinationId: item.destinationId }) && c.place.status !== "merged" && c.place.status !== "rejected" && (
                        <MergeForm id={item.id} kind={kind} targetPlaceId={c.place.id} name={c.place.name} />
                      )}
                    </div>
                  </div>
                ))
              )}
            </section>
          )}
        </div>

        {pending && (
          <div className="sq-col">
            <section className="admin-card" aria-labelledby="approve">
              <h2 className="admin-h2" id="approve">{kind === "report" ? "Handle" : "Approve"}</h2>
              {kind === "new_place" && <NewPlaceApprove id={item.id} kind={kind} payload={item.payload as unknown as NewPlacePayload} categories={categoryOptions} />}
              {kind === "edit" && <EditApprove id={item.id} kind={kind} payload={item.payload as unknown as EditPayload} />}
              {kind === "report" && <ApproveReportForm id={item.id} kind={kind} canHide={place?.status === "approved"} reason={str(item.payload.reason)} photos={photos} />}
            </section>
            <section className="admin-card" aria-labelledby="reject">
              <h2 className="admin-h2" id="reject">{kind === "report" ? "Dismiss" : "Reject"}</h2>
              <RejectForm id={item.id} kind={kind} label={kind === "report" ? "Dismiss report" : "Reject"} />
            </section>
          </div>
        )}
      </div>
    </>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (<><dt>{label}</dt><dd>{children}</dd></>);
}

function Links({ links }: { links: string[] }) {
  return links.map((l, i) => (
    <span key={`${l}-${i}`} style={{ display: "block" }}>
      {isWebUrl(l) ? <a className="admin-link" href={l} target="_blank" rel="noopener noreferrer nofollow">{l}</a> : l}
    </span>
  ));
}

function NewPlaceSummary({ payload: p, categoryName }: { payload: NewPlacePayload; categoryName?: string }) {
  return (
    <section className="admin-card">
      <h2 className="admin-h2">Submitted</h2>
      <dl className="sq-dl">
        <Row label="Name">{p.name}</Row>
        <Row label="Category">{categoryName ?? "-"}</Row>
        <Row label="Area">{p.area || "-"}</Row>
        <Row label="Address">{p.address || "-"}</Row>
        <Row label="Pin"><a className="admin-link" href={mapsPinUrl(p)} target="_blank" rel="noopener noreferrer">{p.lat}, {p.lng} <ExternalLink aria-hidden style={{ width: 12, height: 12 }} /></a></Row>
        {p.why && <Row label="What makes it good">{p.why}</Row>}
        {p.hours && <Row label="Hours">{p.hours}</Row>}
        {p.phone && <Row label="Phone">{p.phone}</Row>}
        {p.website && <Row label="Website">{p.website}</Row>}
        {p.description && <Row label="Description">{p.description}</Row>}
        <Row label="Links">{p.links?.length ? <Links links={p.links} /> : "-"}</Row>
      </dl>
    </section>
  );
}

const TEXT_FIELDS = ["name", "description", "area", "address", "phone", "website", "hours", "tip"] as const;

function EditSummary({ payload, place }: { payload: EditPayload; place: SubmissionDetail["place"] }) {
  const changes = payload.changes ?? {};
  const rows = [...TEXT_FIELDS.filter((f) => f in changes).map((f) => ({ label: FIELD_LABEL[f], before: place ? str((place as Record<string, unknown>)[f]) : "", after: str(changes[f]) }))];
  const hasPin = "lat" in changes && "lng" in changes;
  return (
    <section className="admin-card">
      <h2 className="admin-h2">Proposed changes</h2>
      {place && <p className="help">To <Link className="admin-link" href={`/${place.destinationSlug}/${place.slug}`} target="_blank">{place.name}</Link> ({place.status})</p>}
      <table className="sq-diff">
        <thead><tr><th>Field</th><th>Now</th><th>Proposed</th></tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.label}>
              <td>{r.label}</td>
              <td className="sq-before">{r.before || <span className="admin-muted">empty</span>}</td>
              <td className="sq-after">{r.after || <span className="admin-muted">remove</span>}</td>
            </tr>
          ))}
          {hasPin && (
            <tr>
              <td>Pin</td>
              <td>{place ? <a className="admin-link" href={mapsPinUrl({ lat: place.lat, lng: place.lng })} target="_blank" rel="noopener noreferrer">{place.lat.toFixed(5)}, {place.lng.toFixed(5)}</a> : "-"}</td>
              <td><a className="admin-link" href={mapsPinUrl({ lat: Number(changes.lat), lng: Number(changes.lng) })} target="_blank" rel="noopener noreferrer">{str(changes.lat)}, {str(changes.lng)}</a></td>
            </tr>
          )}
        </tbody>
      </table>
      {payload.note && <p><span className="admin-muted">Note: </span>{payload.note}</p>}
    </section>
  );
}

function ReportSummary({ payload, place, photoCount }: { payload: ReportPayload; place: { name: string; slug: string; status: string; destinationSlug: string | null } | null; photoCount: number }) {
  const r = payload.requester;
  return (
    <section className="admin-card">
      <h2 className="admin-h2">{r ? "Removal request" : "Report"}</h2>
      <dl className="sq-dl">
        <Row label="Problem">{REPORT_REASON_LABEL[payload.reason] ?? payload.reason}</Row>
        {r && (
          <>
            <Row label="From">{r.name ?? "Name deleted"} ({RELATIONSHIP_LABEL[r.relationship] ?? r.relationship})</Row>
            <Row label="Email">{r.email ? <a className="admin-link" href={`mailto:${r.email}`}>{r.email}</a> : "Deleted after the retention period"}</Row>
          </>
        )}
        {payload.reason === "photo_removal" && <Row label="Photos">{payload.photos === "all" ? "All photos of the place" : `${photoCount} named (ticked on the right)`}</Row>}
        {payload.note && <Row label="Details">{payload.note}</Row>}
        <Row label="Place">{place ? (
          <>{place.destinationSlug ? <Link className="admin-link" href={`/${place.destinationSlug}/${place.slug}`} target="_blank">{place.name}</Link> : place.name} ({place.status})</>
        ) : "Deleted"}</Row>
      </dl>
      {r && (
        <p className="help">
          Not verified. The email is only for checking and replying: don&apos;t use it for anything else. For an unlisting, a reply from
          the business&apos;s own email, page or phone is good enough. When unsure, take it down first and check after.
        </p>
      )}
    </section>
  );
}

function NewPlaceApprove({ id, kind, payload: p, categories }: { id: string; kind: string; payload: NewPlacePayload; categories: { value: string; label: string }[] }) {
  return (
    <>
      <p className="help">Publishes the place right away. Change anything that needs fixing first.</p>
      <ApproveNewPlaceForm
        id={id}
        kind={kind}
        categories={categories}
        defaults={{ name: p.name, categoryId: p.categoryId, area: p.area, address: p.address, lat: p.lat, lng: p.lng, description: p.description || p.why, tip: "", phone: p.phone ?? "", website: p.website ?? "", hours: p.hours ?? "" }}
      />
    </>
  );
}

function EditApprove({ id, kind, payload }: { id: string; kind: string; payload: EditPayload }) {
  const changes = payload.changes ?? {};
  const rows: EditRow[] = TEXT_FIELDS.filter((f) => f in changes).map((f) => ({
    field: f, label: FIELD_LABEL[f], value: str(changes[f]),
  }));
  const pin = "lat" in changes && "lng" in changes ? { lat: Number(changes.lat), lng: Number(changes.lng) } : null;
  return (
    <>
      <p className="help">Untick anything you don&apos;t want to apply, or adjust the wording.</p>
      <ApproveEditForm id={id} kind={kind} rows={rows} pin={pin} />
    </>
  );
}
