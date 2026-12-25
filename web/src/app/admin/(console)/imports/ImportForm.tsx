"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { AlertTriangle, Download, Loader2, Plus, SearchCheck, ShieldAlert, Trash2 } from "lucide-react";
import { MAX_PLACES_PER_IMPORT, detectPlatform, importedFromLabel, type ImportPlatform } from "@/lib/imports/client";
import { isShortMapsLink, parseLocation } from "@/lib/submissions/location";
import { ActionForm, CheckboxField, Field, SelectField, SubmitButton, TextField } from "../../_components/ActionForm";
import type { DuplicateCheck } from "../places/actions";
import { StatusBadge } from "../places/StatusBadge";
import { checkImportDuplicates, checkPostUrl, createImportAction, fetchFacebookDetails, type UrlCheck } from "./actions";

type Option = { id: string; name: string };
type Fetching = { busy: boolean; message?: string; hint?: string; fields: string[] };

const DEBOUNCE_MS = 600;
const FB_LABEL: Record<string, string> = { name: "name", description: "description", address: "address", pin: "pin", phone: "phone", website: "website", hours: "hours", facebook: "Facebook page" };

function TextAreaField({ name, label, help }: { name: string; label: string; help?: string }) {
  // Controlled, so React's post-submit form reset doesn't wipe what was typed after a failed save.
  const [value, setValue] = useState("");
  return (
    <Field name={name} label={label} help={help}>
      <textarea id={`f-${name}`} name={name} className="input admin-textarea" rows={3} maxLength={500} value={value} onChange={(e) => setValue(e.target.value)} />
    </Field>
  );
}

/** Sets a value the way typing would, so React state and the duplicate check notice it. */
function setNative(el: HTMLInputElement | HTMLTextAreaElement, value: string) {
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(el, value);
  el.dispatchEvent(new Event("input", { bubbles: true }));
}

export function Rules({ facebookFetch = false }: { facebookFetch?: boolean }) {
  return (
    <section className="im-rules" aria-labelledby="im-rules-h">
      <h2 id="im-rules-h"><ShieldAlert aria-hidden /> Facts only. Read the post yourself, then type in what is useful.</h2>
      <ul>
        <li>Open the public post as a person. Post links are never fetched or scraped, and are never shown to visitors.</li>
        <li>Keep place facts only: name, area or address, pin, category, and the business&apos;s own page, handle, website or phone.</li>
        <li>No personal info: don&apos;t enter the poster&apos;s or commenters&apos; names, profile links or photos of people.</li>
        <li>Don&apos;t copy the post&apos;s text or photos. Write the description in your own words. Photos need the owner&apos;s permission and go through the normal photo flow.</li>
        <li>
          Public posts only. Nothing from private or closed groups.
          {facebookFetch && <> &ldquo;Fetch details from Facebook&rdquo; reads a business Page&apos;s public details through Facebook&apos;s official API; never a personal profile.</>}
        </li>
      </ul>
    </section>
  );
}

/** `facebookFetch`: show "Fetch details from Facebook" (server flag FACEBOOK_FETCH_ENABLED; off by default). */
export function ImportForm({ destinations, categories, facebookFetch = false }: { destinations: Option[]; categories: Option[]; facebookFetch?: boolean }) {
  const [url, setUrl] = useState("");
  const [urlCheck, setUrlCheck] = useState<UrlCheck | null>(null);
  const [blocks, setBlocks] = useState<number[]>([0]);
  const nextKey = useRef(1);
  const [checks, setChecks] = useState<Record<number, { checking: boolean; result: DuplicateCheck | null }>>({});
  const [fetching, setFetching] = useState<Record<number, Fetching>>({});
  const formRef = useRef<HTMLDivElement>(null);
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const latest = useRef(new Map<string, number>());

  useEffect(() => {
    const pending = timers.current;
    return () => pending.forEach((t) => clearTimeout(t));
  }, []);

  const platform: ImportPlatform | null = detectPlatform(url);

  function debounce(id: string, fn: () => void) {
    clearTimeout(timers.current.get(id));
    timers.current.set(id, setTimeout(fn, DEBOUNCE_MS));
  }

  async function runUrlCheck(value: string) {
    const mine = (latest.current.get("url") ?? 0) + 1;
    latest.current.set("url", mine);
    let result: UrlCheck | null = null;
    try {
      result = await checkPostUrl(value);
    } catch {
      result = null;
    }
    if (mine === latest.current.get("url")) setUrlCheck(result);
  }

  async function runBlockCheck(form: HTMLFormElement, key: number) {
    const get = (f: string) => ((form.elements.namedItem(`p${key}_${f}`) as HTMLInputElement | null)?.value ?? "").trim();
    const id = `b${key}`;
    const mine = (latest.current.get(id) ?? 0) + 1;
    latest.current.set(id, mine);
    const pin = get("pin");
    const point = pin && !isShortMapsLink(pin) ? parseLocation(pin) : null;
    if (get("name").length < 2 || !point) {
      setChecks((c) => ({ ...c, [key]: { checking: false, result: null } }));
      return;
    }
    setChecks((c) => ({ ...c, [key]: { checking: true, result: c[key]?.result ?? null } }));
    let result: DuplicateCheck;
    try {
      result = await checkImportDuplicates({
        name: get("name"), lat: point.lat, lng: point.lng,
        destinationId: get("destinationId") || undefined,
        address: get("address"), phone: get("phone"), website: get("website"),
        facebook: get("facebook"), instagram: get("instagram"), threads: get("threads"),
      });
    } catch {
      result = { ok: false };
    }
    if (mine !== latest.current.get(id)) return;
    setChecks((c) => ({ ...c, [key]: { checking: false, result } }));
  }

  /** Fills only the empty fields of one place block from the Facebook Page, and marks what came from Facebook. */
  async function fetchInto(key: number, link: string) {
    const form = formRef.current?.closest("form");
    if (!form) return;
    setFetching((f) => ({ ...f, [key]: { busy: true, fields: [] } }));
    let outcome;
    try {
      outcome = await fetchFacebookDetails(link);
    } catch {
      outcome = { ok: false as const, message: "Facebook didn't answer. Try again, or fill the fields in by hand." };
    }
    if (!outcome.ok) {
      setFetching((f) => ({ ...f, [key]: { busy: false, message: outcome.message, fields: [] } }));
      return;
    }
    const filled: string[] = [];
    for (const field of Object.keys(FB_LABEL)) {
      const value = outcome.page[field as keyof typeof outcome.page];
      const el = form.elements.namedItem(`p${key}_${field}`) as HTMLInputElement | HTMLTextAreaElement | null;
      if (!el || !value || el.value.trim() !== "") continue;
      setNative(el, value);
      el.dataset.fromFacebook = "true";
      filled.push(field);
    }
    setFetching((f) => ({ ...f, [key]: { busy: false, hint: outcome.page.categoryHint, fields: filled, message: filled.length ? undefined : "Nothing new to fill in: those fields already have values." } }));
  }

  function onInput(e: FormEvent<HTMLDivElement>) {
    const target = e.target as HTMLInputElement;
    const form = target.closest("form");
    if (!form || !target.name) return;
    if (target.name === "url") {
      setUrl(target.value);
      setUrlCheck(null);
      debounce("url", () => void runUrlCheck(target.value));
      return;
    }
    const m = /^p(\d+)_(\w+)$/.exec(target.name);
    if (!m) return;
    if (e.nativeEvent.isTrusted && target.dataset.fromFacebook) {
      // Staff edited a fetched value: it is theirs now.
      delete target.dataset.fromFacebook;
      const key = Number(m[1]);
      setFetching((f) => (f[key] ? { ...f, [key]: { ...f[key], fields: f[key].fields.filter((x) => x !== m[2]) } } : f));
    }
    debounce(`b${m[1]}`, () => void runBlockCheck(form, Number(m[1])));
  }

  const pageLinkFromPost = facebookFetch && platform === "facebook" ? url.trim() : "";

  return (
    <ActionForm action={createImportAction} className="admin-stack">
      <Rules facebookFetch={facebookFetch} />
      <div className="admin-stack" onInput={onInput} ref={formRef}>
        <fieldset className="admin-fieldset">
          <legend className="admin-h2">The link</legend>
          <TextField name="url" label="Link to the public post or page" inputMode="url" autoComplete="off" help="Facebook (including public groups), Instagram, Threads, or any web page. It is only kept for staff to look at again." />
          <div className="im-platform" aria-live="polite">
            {platform && <span className="badge badge-gem">{importedFromLabel(platform)}</span>}
            {url.trim() && !platform && <span className="help">That doesn&apos;t look like a web link yet.</span>}
            {pageLinkFromPost && (
              <button type="button" className="btn btn-secondary btn-sm" disabled={fetching[blocks[0]]?.busy} onClick={() => void fetchInto(blocks[0], pageLinkFromPost)}>
                <Download aria-hidden /> Fetch details from Facebook
              </button>
            )}
          </div>
          {pageLinkFromPost && <p className="help">For a business Page link, this fills the empty fields of Place 1. Post and group links can&apos;t be fetched: type the facts in.</p>}
          {urlCheck?.earlier && (
            <div className="im-earlier" role="status">
              <h2><AlertTriangle aria-hidden style={{ width: 16, height: 16 }} /> This link was already imported</h2>
              <ul className="im-places">
                {urlCheck.earlier.places.map((p) => (
                  <li key={p.submissionId}>
                    <Link href={`/admin/queue/${p.submissionId}`} className="admin-link" target="_blank" rel="noopener">{p.name}</Link>
                    <StatusBadge status={p.status === "pending" ? "pending" : p.status === "rejected" ? "rejected" : "approved"} />
                    <span className="help">{p.status}</span>
                  </li>
                ))}
              </ul>
              <p className="help">Only add places that are not listed above.</p>
            </div>
          )}
          {url.trim() !== "" && <CheckboxField name="importAnyway" label="Import anyway: add more places from a link that was imported before" />}
        </fieldset>

        {blocks.map((key, index) => {
          const fb = fetching[key];
          return (
            <fieldset key={key} className="admin-fieldset im-block">
              <div className="im-block-head">
                <legend className="admin-h2">Place {index + 1}</legend>
                {blocks.length > 1 && (
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => setBlocks((b) => b.filter((k) => k !== key))}>
                    <Trash2 aria-hidden /> Remove
                  </button>
                )}
              </div>
              <div className="admin-grid">
                <TextField name={`p${key}_name`} label="Name" autoComplete="off" />
                <SelectField
                  name={`p${key}_destinationId`}
                  label="Destination"
                  options={[{ value: "", label: "Choose a destination…" }, ...destinations.map((d) => ({ value: d.id, label: d.name }))]}
                  initial={destinations.length === 1 ? destinations[0].id : ""}
                />
                <SelectField name={`p${key}_categoryId`} label="Category" options={[{ value: "", label: "Choose a category…" }, ...categories.map((c) => ({ value: c.id, label: c.name }))]} initial="" />
                <TextField name={`p${key}_area`} label="Area" help="Barangay or neighbourhood." />
              </div>
              <div className="admin-grid">
                <TextField name={`p${key}_pin`} label="Pin" autoComplete="off" help="A full Google Maps link, or “9.78, 126.15”. Short links (maps.app.goo.gl) can't be read." />
                <TextField name={`p${key}_address`} label="Address" />
                <TextField name={`p${key}_hours`} label="Opening hours" help="Free text, e.g. Daily 7am-10pm." />
              </div>
              <TextAreaField name={`p${key}_description`} label="Description, in your own words" help="One or two sentences. Don't paste the post." />
              <div className="admin-grid">
                <TextField name={`p${key}_facebook`} label="Business Facebook page" inputMode="url" help="The page itself, not a post or a person." />
                <TextField name={`p${key}_instagram`} label="Instagram" help="@handle or profile link." />
                <TextField name={`p${key}_threads`} label="Threads" help="@handle or profile link." />
                <TextField name={`p${key}_website`} label="Website" inputMode="url" />
                <TextField name={`p${key}_phone`} label="Phone" inputMode="tel" />
              </div>
              {facebookFetch && (
              <div className="im-fetch">
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={fb?.busy}
                  onClick={() => {
                    const el = formRef.current?.closest("form")?.elements.namedItem(`p${key}_facebook`) as HTMLInputElement | null;
                    void fetchInto(key, el?.value ?? "");
                  }}
                >
                  {fb?.busy ? <Loader2 className="dup-spin" aria-hidden /> : <Download aria-hidden />} Fetch details from Facebook
                </button>
                <span className="help">Uses the Business Facebook page above. Fills empty fields only.</span>
              </div>
              )}
              <div aria-live="polite">
                {fb?.message && <p className="help im-fb-note">{fb.message}</p>}
                {fb && fb.fields.length > 0 && (
                  <p className="help im-fb-note">
                    From Facebook: {fb.fields.map((f) => FB_LABEL[f]).join(", ")}. Check and edit before sending.
                    {fb.hint ? ` Facebook lists it as “${fb.hint}”.` : ""}
                  </p>
                )}
              </div>
              <DuplicatePanel state={checks[key]} />
            </fieldset>
          );
        })}
      </div>

      <div className="admin-actions">
        {blocks.length < MAX_PLACES_PER_IMPORT && (
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setBlocks((b) => [...b, nextKey.current++])}>
            <Plus aria-hidden /> Add another place
          </button>
        )}
        <SubmitButton className="btn btn-primary btn-sm">Send to the review queue</SubmitButton>
      </div>
    </ActionForm>
  );
}

function DuplicatePanel({ state }: { state?: { checking: boolean; result: DuplicateCheck | null } }) {
  const checking = state?.checking ?? false;
  const check = state?.result ?? null;
  return (
    <section className="dup-panel" aria-label="Duplicate check" aria-live="polite" aria-busy={checking}>
      <h2 className="admin-h2">
        {checking ? <Loader2 className="dup-spin" aria-hidden /> : <SearchCheck aria-hidden />} Duplicate check
      </h2>
      {!check && !checking && <p className="help">Enter a name and pin and we&apos;ll look for places that may already exist.</p>}
      {check && !check.ok && <p className="help">The check is unavailable right now. You can still send it; the reviewer sees duplicates too.</p>}
      {check?.ok && check.matches.length === 0 && !checking && <p className="help">No similar places found nearby or with the same links.</p>}
      {check?.ok && check.matches.length > 0 && (
        <ul className="dup-list">
          {check.matches.map((m) => (
            <li key={m.id} className={`dup-item${m.sameIdentifier ? " dup-item-strong" : ""}`}>
              <div className="dup-head">
                {m.canOpen ? <Link href={`/admin/places/${m.id}`} target="_blank" rel="noopener" className="admin-link">{m.name}</Link> : <strong>{m.name}</strong>}
                <StatusBadge status={m.status} />
                <span className="badge dup-score">{Math.round(m.score * 100)}% match</span>
              </div>
              <p className="help">{[m.destinationName, m.address].filter(Boolean).join(" · ")}</p>
              <p className="help">{m.reasons.join(" · ")}</p>
              {m.sameIdentifier && <p className="error"><AlertTriangle aria-hidden /> Same phone, website or link: this is probably already listed. Merge it in the queue instead of adding it again.</p>}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
