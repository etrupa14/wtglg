"use client";

import { useEffect, useState, useTransition, type KeyboardEvent, type ReactNode } from "react";
import Link from "next/link";
import { useFormStatus } from "react-dom";
import { AlertCircle, AlertTriangle, BadgeCheck, Check, Download, ExternalLink, Loader2, MapPin, RefreshCw, Sparkles, Store } from "lucide-react";
import { ActionForm, useActionFormState } from "../../_components/ActionForm";
import type { ActionState } from "../../_lib/form";
import { checkDuplicates, createPlaceAction, updatePlaceAction, type DuplicateCheck } from "./actions";
import { checkFacebookPage, startAddPlace, type PageCheck } from "./add-actions";
import { FETCH_FALLBACK, type FacebookField } from "./add-flow";
import { googleMapsPinUrl, looksLikeLink, nameFromMapsUrl, parseLatLng } from "./coordinates";
import { readMapsLink, type MapsLinkInfo } from "./location-actions";
import { NeighbourhoodPicker, type NeighbourhoodChoice } from "./NeighbourhoodPicker";
import { ChoiceChips, FlagToggle, Labelled, Section, Select, TagPicker, TextArea, TextInput, visibleTagGroups, type TagGroupOption } from "./PlaceFields";
import { refetchFromFacebook } from "./refetch-actions";

type Option = { id: string; name: string };

/** Everything the form edits, as text (the server parses it). `location` is a Google Maps link or "lat, lng". */
export type PlaceValues = {
  name: string;
  destinationId: string;
  categoryId: string;
  location: string;
  /** Legacy free text (pre-neighbourhoods). Posted back unchanged so it isn't lost; cleared once a neighbourhood is set. */
  area: string;
  neighbourhoodId: string;
  address: string;
  description: string;
  tip: string;
  phone: string;
  website: string;
  hours: string;
  isHiddenGem: boolean;
  isCommunityPick: boolean;
  /** "Author verified": posted as `authorVerified` only when the staff member may change it. */
  authorVerified: boolean;
  /** "Owner verified" (set only by the business's approval). Staff with place.approve may switch it off; never on. */
  ownerVerified: boolean;
};

const EMPTY: PlaceValues = {
  name: "",
  destinationId: "",
  categoryId: "",
  location: "",
  area: "",
  neighbourhoodId: "",
  address: "",
  description: "",
  tip: "",
  phone: "",
  website: "",
  hours: "",
  isHiddenGem: false,
  isCommunityPick: false,
  authorVerified: false,
  ownerVerified: false,
};

/** Limits mirror the form schema (schemas.ts) and the service. */
const MAX = { name: 120, description: 2000, tip: 300, hours: 200, address: 300, area: 120 } as const;

type Common = {
  categories: Option[];
  tagGroups: TagGroupOption[];
  /** FACEBOOK_FETCH_ENABLED, read on the server. Off: no Facebook auto-fill buttons at all. */
  facebookFetch: boolean;
  /** Each city's neighbourhoods, by destination id. */
  neighbourhoods: Record<string, NeighbourhoodChoice[]>;
  /** Cities where this staff member may add neighbourhoods (neighbourhood.manage). */
  neighbourhoodCities: string[];
  /** Well-known names not added yet, by destination id. */
  neighbourhoodSuggestions: Record<string, string[]>;
};

export type PlaceEditorProps =
  | (Common & { mode: "add"; destinations: Option[]; approvableDestinationIds: string[] })
  | (Common & {
      mode: "edit";
      placeId: string;
      initial: PlaceValues;
      initialTags: string[];
      facebookLink: string | null;
      /** The saved verification, if any. */
      verified: { at: string; by: string | null } | null;
      /** place.approve here: may turn Author verified on or off, and remove Owner verified. */
      canVerify: boolean;
      /** The business's approval, if the place is owner verified. */
      ownerVerified: { at: string; by: string | null; role: string | null } | null;
    });

/**
 * The staff place form, for adding and editing: grouped cards (Basics, About, Tags, Contact & hours, Flags) and a
 * bottom action bar that sticks on small screens. Add = one screen; the Facebook page link at the top is optional.
 */
export function PlaceEditor(props: PlaceEditorProps) {
  return (
    <ActionForm
      action={props.mode === "add" ? createPlaceAction : updatePlaceAction}
      className="pf"
      messages="none"
      onKeyDown={enterMovesOn}
      aria-label={props.mode === "add" ? "Add a place" : "Edit place"}
    >
      <EditorBody {...props} />
    </ActionForm>
  );
}

// ---------------------------------------------------------------- keyboard

/**
 * Enter in a one-line field moves to the next field instead of submitting. At the last one it submits with the
 * safe button (Save as draft / Save changes), never Publish.
 */
function enterMovesOn(e: KeyboardEvent<HTMLFormElement>) {
  if (e.key !== "Enter" || e.nativeEvent.isComposing || e.shiftKey || e.altKey || e.metaKey || e.ctrlKey) return;
  const target = e.target;
  if (!(target instanceof HTMLInputElement)) return; // textareas get a newline, buttons and selects behave as usual
  e.preventDefault();
  if (target.type === "checkbox") return;
  const form = e.currentTarget;
  const seenRadio = new Set<string>();
  const stops = [...form.querySelectorAll<HTMLElement>("input:not([type=hidden]):not([disabled]):not([readonly]), select:not([disabled]), textarea:not([disabled])")].filter(
    (el) => {
      if (!(el instanceof HTMLInputElement)) return true;
      if (el.type === "checkbox") return false;
      if (el.type !== "radio") return true;
      // One stop per radio group: the checked option, else the first.
      if (seenRadio.has(el.name)) return false;
      const group = form.querySelectorAll<HTMLInputElement>(`input[type=radio][name="${CSS.escape(el.name)}"]`);
      const checked = [...group].find((r) => r.checked);
      if (checked && checked !== el) return false;
      seenRadio.add(el.name);
      return true;
    },
  );
  const at = stops.findIndex((el) => el === target || (target.type === "radio" && el instanceof HTMLInputElement && el.name === target.name));
  const next = stops[at + 1];
  if (next) {
    next.focus();
    return;
  }
  const submit = form.querySelector<HTMLButtonElement>("button[data-enter-submit]:not([disabled])");
  if (submit) form.requestSubmit(submit);
}

// ---------------------------------------------------------------- unsaved changes

/** Warns before leaving with unsaved changes: closing/reloading the tab, and clicking a link inside the app. */
function useUnsavedChangesWarning(active: boolean) {
  useEffect(() => {
    if (!active) return;
    const message = "You have unsaved changes. Leave without saving?";
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const link = (e.target as Element | null)?.closest?.("a[href]");
      if (!(link instanceof HTMLAnchorElement) || link.target === "_blank" || link.hasAttribute("download")) return;
      const url = new URL(link.href, location.href);
      if (url.origin === location.origin && url.pathname === location.pathname && url.search === location.search) return; // same page (#hash)
      if (!window.confirm(message)) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    // Capture phase on document runs before Next's <Link> handler (attached at the React root).
    document.addEventListener("click", onClick, true);
    return () => {
      window.removeEventListener("beforeunload", onBeforeUnload);
      document.removeEventListener("click", onClick, true);
    };
  }, [active]);
}

// ---------------------------------------------------------------- the form

const sortedJoin = (slugs: string[]) => [...slugs].sort().join();

const FB_TO_FIELD: Record<FacebookField, keyof PlaceValues> = {
  name: "name",
  description: "description",
  address: "address",
  phone: "phone",
  website: "website",
  hours: "hours",
  location: "location",
};

function EditorBody(props: PlaceEditorProps) {
  const isAdd = props.mode === "add";
  const state = useActionFormState();
  const { pending, data } = useFormStatus();

  // Starting values never change for this mount (the edit page re-mounts the editor after a save).
  const [start] = useState(() => ({
    values: props.mode === "add" ? { ...EMPTY, destinationId: props.destinations.length === 1 ? props.destinations[0].id : "" } : props.initial,
    tags: props.mode === "add" ? [] : props.initialTags,
  }));
  const [v, setV] = useState<PlaceValues>(start.values);
  const [tags, setTags] = useState<string[]>(start.tags);
  const [facebook, setFacebook] = useState("");
  const [fromFacebook, setFromFacebook] = useState<Set<FacebookField>>(new Set());

  // A field's server error disappears as soon as it is edited (until the next submit).
  const [edited, setEdited] = useState<{ state: ActionState; names: Set<string> }>({ state, names: new Set() });
  const editedNames = edited.state === state ? edited.names : new Set<string>();
  const errorOf = (name: string) => (editedNames.has(name) ? undefined : state.fieldErrors?.[name]);
  const touch = (name: string) => setEdited((prev) => ({ state, names: new Set(prev.state === state ? prev.names : []).add(name) }));

  function set<K extends keyof PlaceValues>(key: K, value: PlaceValues[K]) {
    setV((prev) => ({ ...prev, [key]: value }));
    touch(key);
  }

  const dirty = JSON.stringify(v) !== JSON.stringify(start.values) || sortedJoin(tags) !== sortedJoin(start.tags) || facebook.trim() !== "";

  // ------------------------------------------------ tags the chosen category doesn't have (they won't be saved)
  const tagLabel = new Map(props.tagGroups.flatMap((g) => g.tags.map((t) => [t.slug, t.label] as const)));
  const shownTags = new Set(visibleTagGroups(props.tagGroups, v.categoryId).flatMap((g) => g.tags.map((t) => t.slug)));
  const droppedTags = tags.filter((s) => tagLabel.has(s) && !shownTags.has(s)).map((s) => tagLabel.get(s)!);
  const categoryName = props.categories.find((c) => c.id === v.categoryId)?.name;
  useUnsavedChangesWarning(dirty && !pending);

  // ------------------------------------------------ location: pin preview + name from a Google Maps link
  const localPin = parseLatLng(v.location);
  const needsServer = !localPin && looksLikeLink(v.location);
  const [resolved, setResolved] = useState<{ input: string; info: MapsLinkInfo } | null>(null);
  useEffect(() => {
    if (!needsServer) return;
    const input = v.location;
    const timer = setTimeout(async () => {
      let info: MapsLinkInfo;
      try {
        info = await readMapsLink(input);
      } catch {
        info = { ok: false };
      }
      setResolved({ input, info });
    }, 400);
    return () => clearTimeout(timer);
  }, [needsServer, v.location]);
  const linkInfo = resolved?.input === v.location && resolved.info.ok ? resolved.info : null;
  const resolving = needsServer && resolved?.input !== v.location;
  const pin = localPin ?? (linkInfo && linkInfo.lat !== null && linkInfo.lng !== null ? { lat: linkInfo.lat, lng: linkInfo.lng } : null);
  const mapsName = nameFromMapsUrl(v.location) ?? linkInfo?.name ?? null;

  // ------------------------------------------------ Facebook page (add): duplicate check on blur, optional auto-fill
  const [pageCheck, setPageCheck] = useState<{ input: string; result: PageCheck | null } | null>(null);
  const fbInput = facebook.trim();
  const page = pageCheck?.input === fbInput ? pageCheck.result : null;
  const pageChecking = pageCheck?.input === fbInput && pageCheck.result === null;
  const alreadyAdded = page?.status === "exists" ? page : null;

  async function checkPage() {
    const link = facebook.trim();
    if (!link || pageCheck?.input === link) return;
    setPageCheck({ input: link, result: null });
    let result: PageCheck | null;
    try {
      result = await checkFacebookPage(link);
    } catch {
      result = null;
    }
    setPageCheck((cur) => (cur?.input === link ? { input: link, result } : cur));
  }

  const [fbNote, setFbNote] = useState<{ kind: "ok" | "info"; text: string } | null>(null);
  const [categoryHint, setCategoryHint] = useState("");
  const [fetching, startFetch] = useTransition();

  function fillFromFacebook() {
    const link = facebook.trim();
    if (!link) return;
    setFbNote(null);
    startFetch(async () => {
      const r = await startAddPlace(link).catch(() => null);
      if (!r) return setFbNote({ kind: "info", text: "Facebook didn't answer. Fill the details in by hand." });
      if (r.status !== "ready") {
        setPageCheck({ input: link, result: r });
        return;
      }
      setPageCheck({ input: link, result: { status: "new", pageUrl: r.pageUrl } });
      if (!r.fetched) return setFbNote({ kind: "info", text: FETCH_FALLBACK });
      // Fill only empty fields: never overwrite what staff typed.
      const filled = r.prefill.fromFacebook.filter((f) => v[FB_TO_FIELD[f]] === "");
      setV((prev) => {
        const next = { ...prev };
        for (const f of filled) Object.assign(next, { [FB_TO_FIELD[f]]: r.prefill.values[f] ?? "" });
        return next;
      });
      setFromFacebook(new Set(filled));
      setCategoryHint(r.prefill.categoryHint);
      setFbNote(filled.length ? { kind: "ok", text: `Filled ${filled.length} field${filled.length === 1 ? "" : "s"} from Facebook. Check them before saving.` } : { kind: "info", text: "Nothing new on Facebook for the empty fields." });
    });
  }

  function refetch(placeId: string) {
    setFbNote(null);
    startFetch(async () => {
      const r = await refetchFromFacebook(placeId).catch(() => null);
      if (!r) return setFbNote({ kind: "info", text: "Facebook didn't answer. Try again later." });
      if (!r.ok) return setFbNote({ kind: "info", text: r.message });
      const values = r.prefill.values;
      const changed = (Object.keys(values) as FacebookField[]).filter((f) => (values[f] ?? "").trim() !== v[FB_TO_FIELD[f]].toString().trim());
      setV((prev) => {
        const next = { ...prev };
        for (const f of changed) Object.assign(next, { [FB_TO_FIELD[f]]: values[f] ?? "" });
        return next;
      });
      setFromFacebook(new Set(changed));
      setFbNote(
        changed.length
          ? { kind: "ok", text: `Facebook has ${changed.length} change${changed.length === 1 ? "" : "s"}, marked "From Facebook". Check them, then save.` }
          : { kind: "info", text: "Already up to date with Facebook." },
      );
    });
  }
  const fb = (f: FacebookField) => fromFacebook.has(f);

  // ------------------------------------------------ live duplicate check (add)
  const dupKey =
    isAdd && v.name.trim().length >= 2 && pin
      ? JSON.stringify({
          name: v.name.trim(),
          lat: pin.lat,
          lng: pin.lng,
          destinationId: v.destinationId || undefined,
          address: v.address,
          phone: v.phone,
          website: v.website,
          facebook: fbInput || undefined,
        })
      : "";
  const [dup, setDup] = useState<{ key: string; result: DuplicateCheck } | null>(null);
  useEffect(() => {
    if (!dupKey) return;
    const timer = setTimeout(async () => {
      let result: DuplicateCheck;
      try {
        result = await checkDuplicates(JSON.parse(dupKey));
      } catch {
        result = { ok: false };
      }
      setDup({ key: dupKey, result });
    }, 600);
    return () => clearTimeout(timer);
  }, [dupKey]);
  const dupResult = dup?.key === dupKey ? dup.result : null;
  const dupChecking = dupKey !== "" && !dupResult;
  const matches = dupResult?.ok ? dupResult.matches : [];

  // ------------------------------------------------ actions
  const canApprove = props.mode === "add" && v.destinationId !== "" && props.approvableDestinationIds.includes(v.destinationId);
  const canVerify = props.mode === "add" ? canApprove : props.canVerify;
  const savedVerification = props.mode === "edit" ? props.verified : null;
  // Add mode: switching to a city where they can't verify turns it off (it wouldn't be sent).
  const verifiedOn = props.mode === "add" ? v.authorVerified && canVerify : v.authorVerified;
  const blocked = Boolean(alreadyAdded);
  const busyIntent = pending ? data?.get("intent") : null;

  return (
    <>
      {props.mode === "add" && (
        <Section id="pf-source" title="Facebook page" description="Optional. If the place has a Facebook page, paste it first: we check it hasn't been added already.">
          <TextInput
            name="facebook"
            label="Facebook page link"
            optional
            type="url"
            inputMode="url"
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            placeholder="facebook.com/yourcafe"
            value={facebook}
            onChange={(value) => {
              setFacebook(value);
              touch("facebook");
            }}
            onBlur={() => void checkPage()}
            error={errorOf("facebook") ?? (page?.status === "invalid" ? page.message : undefined)}
            help="The business page itself, not a post, group or person."
            after={
              <div aria-live="polite" className="pf-after">
                {pageChecking && (
                  <p className="help pf-inline">
                    <Loader2 className="dup-spin" aria-hidden /> Checking…
                  </p>
                )}
                {alreadyAdded && (
                  <p className="pf-blocker" role="alert">
                    <AlertTriangle aria-hidden /> Already added:{" "}
                    {alreadyAdded.canOpen ? (
                      <Link href={`/admin/places/${alreadyAdded.id}`} className="admin-link">
                        {alreadyAdded.name}
                      </Link>
                    ) : (
                      <strong>{alreadyAdded.name}</strong>
                    )}
                  </p>
                )}
                {page?.status === "new" && (
                  <p className="help pf-inline pf-ok">
                    <Check aria-hidden /> Not added yet.
                  </p>
                )}
              </div>
            }
          />
          {props.facebookFetch && (
            <div className="pf-fb-tools">
              <button type="button" className="btn btn-secondary btn-sm" onClick={fillFromFacebook} disabled={fetching || !fbInput || blocked} aria-busy={fetching || undefined}>
                {fetching ? <Loader2 className="dup-spin" aria-hidden /> : <Download aria-hidden />} Fill from Facebook
              </button>
              {fbNote && <p className={fbNote.kind === "ok" ? "as-refetch-note as-refetch-ok" : "as-refetch-note"} role="status">{fbNote.text}</p>}
            </div>
          )}
        </Section>
      )}

      {props.mode === "edit" && props.facebookFetch && props.facebookLink && (
        <div className="pf-card pf-card-slim as-refetch">
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => refetch(props.placeId)} disabled={fetching} aria-busy={fetching || undefined}>
            <RefreshCw aria-hidden className={fetching ? "as-spin" : undefined} />
            {fetching ? "Refetching…" : "Refetch from Facebook"}
          </button>
          {fbNote && <p className={fbNote.kind === "ok" ? "as-refetch-note as-refetch-ok" : "as-refetch-note"} role="status">{fbNote.text}</p>}
        </div>
      )}

      {props.mode === "edit" && <input type="hidden" name="id" value={props.placeId} />}

      <Section id="pf-basics" title="Basics" description={isAdd ? "Name, city, category and location are required." : "Name, category and location are required."}>
        <TextInput
          name="name"
          label={<Labelled text="Name" fromFacebook={fb("name")} />}
          value={v.name}
          onChange={(x) => set("name", x)}
          error={errorOf("name")}
          autoComplete="off"
          placeholder="e.g. Yohannes Cafe"
          maxLength={MAX.name}
        />
        {props.mode === "add" && (
          <Select
            name="destinationId"
            label="City"
            placeholder="Choose a city…"
            options={props.destinations}
            value={v.destinationId}
            onChange={(x) => set("destinationId", x)}
            error={errorOf("destinationId")}
          />
        )}
        <ChoiceChips
          name="categoryId"
          legend="Category"
          options={props.categories}
          value={v.categoryId}
          onChange={(x) => set("categoryId", x)}
          error={errorOf("categoryId")}
          help={categoryHint ? `Facebook lists it as “${categoryHint}”.` : undefined}
        />
        {droppedTags.length > 0 && (
          <p className="pf-dropped" role="status">
            <AlertTriangle aria-hidden />
            <span>
              Changing category removes: <strong>{droppedTags.join(", ")}</strong>
            </span>
          </p>
        )}
        <TextInput
          name="location"
          label={<Labelled text="Location" fromFacebook={fb("location")} />}
          value={v.location}
          onChange={(x) => set("location", x)}
          error={errorOf("location")}
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          inputMode="url"
          placeholder="Google Maps link, or 9.7869, 126.1563"
          help="In Google Maps: Share → Copy link, then paste it here (maps.app.goo.gl links work)."
          after={
            <div aria-live="polite" className="pf-after">
              <LocationPreview pin={pin} resolving={resolving} hasText={v.location.trim() !== ""} />
              {mapsName && v.name.trim() === "" && (
                <button type="button" className="pf-suggest" onClick={() => set("name", mapsName)}>
                  <Sparkles aria-hidden /> Use name from Google Maps: <strong>{mapsName}</strong>
                </button>
              )}
            </div>
          }
        />
        <div className="pf-grid">
          <input type="hidden" name="area" value={v.area} />
          <NeighbourhoodPicker
            key={v.destinationId}
            options={props.neighbourhoods[v.destinationId] ?? []}
            suggestions={props.neighbourhoodSuggestions[v.destinationId] ?? []}
            value={v.neighbourhoodId}
            onChange={(x) => set("neighbourhoodId", x)}
            canAdd={props.neighbourhoodCities.includes(v.destinationId)}
            cityName={(props.mode === "add" ? props.destinations.find((d) => d.id === v.destinationId)?.name : undefined) ?? (v.destinationId ? "this city" : undefined)}
            legacyArea={v.area}
            error={errorOf("neighbourhoodId") ?? errorOf("newNeighbourhood")}
          />
          <TextInput
            name="address"
            label={<Labelled text="Street address" fromFacebook={fb("address")} />}
            optional
            value={v.address}
            onChange={(x) => set("address", x)}
            error={errorOf("address")}
            autoComplete="off"
            placeholder="e.g. 12 Rizal St"
            maxLength={MAX.address}
          />
        </div>
        {isAdd && <DuplicateNotice checking={dupChecking} matches={matches} />}
      </Section>

      <Section id="pf-about" title="About" description="In your own words. Don't paste text from Facebook or reviews.">
        <TextArea
          name="description"
          label={<Labelled text="Description" fromFacebook={fb("description")} />}
          optional
          value={v.description}
          onChange={(x) => set("description", x)}
          error={errorOf("description")}
          max={MAX.description}
          rows={5}
          placeholder="What makes it worth a visit? One to three sentences."
        />
        <TextInput
          name="tip"
          label="Local tip"
          optional
          value={v.tip}
          onChange={(x) => set("tip", x)}
          error={errorOf("tip")}
          max={MAX.tip}
          autoComplete="off"
          placeholder="e.g. Go before 9am to get a table by the window."
        />
      </Section>

      <Section id="pf-tags" title="Tags" description="Who it's for, how it feels, and what a regular would know. Visitors filter by these.">
        <TagPicker
          groups={props.tagGroups}
          categoryId={v.categoryId}
          categoryName={categoryName}
          value={tags}
          onChange={(next) => {
            setTags(next);
            touch("tags");
          }}
          error={errorOf("tags")}
        />
      </Section>

      <Section id="pf-contact" title="Contact & hours">
        <div className="pf-grid">
          <TextInput
            name="phone"
            label={<Labelled text="Phone" fromFacebook={fb("phone")} />}
            optional
            type="tel"
            inputMode="tel"
            autoComplete="off"
            placeholder="0917 123 4567"
            value={v.phone}
            onChange={(x) => set("phone", x)}
            error={errorOf("phone")}
          />
          <TextInput
            name="website"
            label={<Labelled text="Website" fromFacebook={fb("website")} />}
            optional
            type="url"
            inputMode="url"
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            placeholder="yourcafe.ph"
            value={v.website}
            onChange={(x) => set("website", x)}
            error={errorOf("website")}
          />
        </div>
        <TextInput
          name="hours"
          label={<Labelled text="Opening hours" fromFacebook={fb("hours")} />}
          optional
          autoComplete="off"
          placeholder="e.g. Daily 7am–10pm, closed Mondays"
          value={v.hours}
          onChange={(x) => set("hours", x)}
          error={errorOf("hours")}
          maxLength={MAX.hours}
        />
        {props.mode === "edit" && (
          <div className="pf-field">
            <span className="pf-label">Facebook page</span>
            {props.facebookLink ? (
              <a className="admin-link pf-readonly" href={`https://${props.facebookLink.replace(/^https?:\/\//, "")}`} target="_blank" rel="noopener noreferrer">
                {props.facebookLink.replace(/^https?:\/\/(www\.)?/, "")} <ExternalLink aria-hidden />
              </a>
            ) : (
              <p className="pf-readonly pf-muted">None saved</p>
            )}
            <p className="help">Set when the place is added. Phone and website above also help catch duplicates.</p>
          </div>
        )}
      </Section>

      <Section id="pf-flags" title="Highlights">
        <FlagToggle name="isHiddenGem" title="Hidden gem" description="Lesser known and worth the trip. Shown with a badge." checked={v.isHiddenGem} onChange={(x) => set("isHiddenGem", x)} />
        <FlagToggle
          name="isCommunityPick"
          title="Community pick"
          description="Recommended by locals or the community."
          checked={v.isCommunityPick}
          onChange={(x) => set("isCommunityPick", x)}
        />
        {canVerify && <input type="hidden" name="authorVerified" value={String(v.authorVerified)} />}
        <FlagToggle
          icon={<BadgeCheck aria-hidden className="pf-verified-icon" />}
          title="Author verified"
          description="I've been here and checked the details."
          checked={verifiedOn}
          disabled={!canVerify}
          onChange={(x) => set("authorVerified", x)}
          after={
            <VerifiedLine
              on={verifiedOn}
              saved={savedVerification}
              canVerify={canVerify}
              needsCity={props.mode === "add" && !v.destinationId}
              error={errorOf("authorVerified")}
            />
          }
        />
        {props.mode === "edit" && (
          <>
            {canVerify && props.ownerVerified && !v.ownerVerified && <input type="hidden" name="ownerVerified" value="false" />}
            <FlagToggle
              icon={<Store aria-hidden className="pf-owner-icon" />}
              title="Owner verified"
              description="The owner checked this page themselves, through an “Ask the business” link."
              checked={v.ownerVerified}
              // Only the business turns it on; staff who can publish here may take it off.
              disabled={!canVerify || !props.ownerVerified}
              onChange={(x) => set("ownerVerified", x)}
              after={<OwnerLine saved={props.ownerVerified} on={v.ownerVerified} canVerify={canVerify} />}
            />
          </>
        )}
      </Section>

      <div className="pf-bar">
        <div className="pf-bar-status" aria-live="polite">
          {state.error ? (
            <p className="error" role="alert">
              <AlertCircle aria-hidden /> {state.error}
            </p>
          ) : alreadyAdded ? (
            <p className="error">
              <AlertCircle aria-hidden /> This Facebook page is already a place. Open it instead.
            </p>
          ) : isAdd ? null : (
            <p className="help">{dirty ? "Unsaved changes" : "No changes"}</p>
          )}
        </div>
        <div className="pf-bar-actions">
          {props.mode === "add" ? (
            <>
              {canApprove && (
                <SubmitButton intent="approve" className="btn btn-primary" disabled={blocked} busy={busyIntent === "approve"} busyText="Publishing…">
                  Publish
                </SubmitButton>
              )}
              <SubmitButton intent="pending" className={canApprove ? "btn btn-secondary" : "btn btn-primary"} disabled={blocked} busy={busyIntent === "pending"} busyText="Saving…" enterSubmit>
                Save as draft
              </SubmitButton>
            </>
          ) : (
            <SubmitButton intent="save" className="btn btn-primary" disabled={!dirty} busy={busyIntent === "save"} busyText="Saving…" enterSubmit>
              Save changes
            </SubmitButton>
          )}
        </div>
      </div>
    </>
  );
}

function SubmitButton({
  intent,
  className,
  disabled,
  busy,
  busyText,
  enterSubmit,
  children,
}: {
  intent: string;
  className: string;
  disabled?: boolean;
  busy: boolean;
  busyText: string;
  enterSubmit?: boolean;
  children: ReactNode;
}) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" name="intent" value={intent} className={className} disabled={pending || disabled} aria-busy={busy || undefined} data-enter-submit={enterSubmit ? "" : undefined}>
      {busy && <Loader2 className="dup-spin" aria-hidden />}
      {busy ? busyText : children}
    </button>
  );
}

const verifiedDate = (iso: string) => new Date(iso).toLocaleDateString("en-PH", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Manila" });

/** Under the Author verified switch: who verified and when, or why it can't be changed. */
function VerifiedLine({
  on,
  saved,
  canVerify,
  needsCity,
  error,
}: {
  on: boolean;
  saved: { at: string; by: string | null } | null;
  canVerify: boolean;
  needsCity: boolean;
  error?: string;
}) {
  if (error) {
    return (
      <span className="error">
        <AlertCircle aria-hidden /> {error}
      </span>
    );
  }
  if (on && saved) return <span className="pf-verified">Verified by {saved.by ?? "a former staff member"} on {verifiedDate(saved.at)}</span>;
  if (on) return <span className="pf-verified">Verified by you, today, when you save.</span>;
  if (!canVerify) return <span className="help pf-muted">{needsCity ? "Choose a city first." : "Only staff who can publish in this city can verify."}</span>;
  return null;
}

const ROLE: Record<string, string> = { owner: "the owner", manager: "a manager", staff_of_business: "their staff", other: "someone from the business" };

/** Under the Owner verified switch: who approved and when, what saving will do, or why it can't be turned on here. */
function OwnerLine({ saved, on, canVerify }: { saved: { at: string; by: string | null; role: string | null } | null; on: boolean; canVerify: boolean }) {
  if (!saved) return <span className="help pf-muted">Not yet. It turns on when the business approves its preview link.</span>;
  if (!on) return <span className="pf-owner">Removed when you save. Only a new approval from the business turns it back on.</span>;
  const who = [saved.by, saved.role ? ROLE[saved.role] ?? saved.role : null].filter(Boolean).join(", ");
  return (
    <span className="pf-owner">
      Approved by {who || "the business"} on {verifiedDate(saved.at)}
      {!canVerify && " · only staff who can publish in this city can remove it"}
    </span>
  );
}

function LocationPreview({ pin, resolving, hasText }: { pin: { lat: number; lng: number } | null; resolving: boolean; hasText: boolean }) {
  if (pin) {
    return (
      <div className="pf-pin">
        <MapPin aria-hidden />
        <span className="pf-pin-coords">
          {pin.lat.toFixed(5)}, {pin.lng.toFixed(5)}
        </span>
        <a href={googleMapsPinUrl(pin.lat, pin.lng)} target="_blank" rel="noopener noreferrer" className="admin-link pf-pin-link">
          Open in Google Maps <ExternalLink aria-hidden />
        </a>
      </div>
    );
  }
  if (resolving) {
    return (
      <p className="help pf-inline">
        <Loader2 className="dup-spin" aria-hidden /> Reading the link…
      </p>
    );
  }
  if (hasText) return <p className="help pf-inline pf-warn">Couldn&apos;t find a pin in that. Paste the Google Maps share link, or “lat, lng”.</p>;
  return null;
}

function DuplicateNotice({ checking, matches }: { checking: boolean; matches: Extract<DuplicateCheck, { ok: true }>["matches"] }) {
  const top = matches[0];
  return (
    <div aria-live="polite" className="pf-dup-wrap">
      {checking && (
        <p className="help pf-inline">
          <Loader2 className="dup-spin" aria-hidden /> Looking for duplicates…
        </p>
      )}
      {!checking && top && (
        <div className={top.sameIdentifier ? "pf-dup pf-dup-strong" : "pf-dup"} role="status">
          <AlertTriangle aria-hidden />
          <div>
            <p className="pf-dup-title">
              {top.sameIdentifier ? "Already added: " : "Possible duplicate: "}
              {top.canOpen ? (
                <Link href={`/admin/places/${top.id}`} target="_blank" rel="noopener" className="admin-link">
                  {top.name}
                </Link>
              ) : (
                <strong>{top.name}</strong>
              )}
              {matches.length > 1 ? ` (+${matches.length - 1} more)` : ""}
            </p>
            <p className="help">{[top.destinationName, ...top.reasons].filter(Boolean).join(" · ")}</p>
          </div>
        </div>
      )}
    </div>
  );
}
