"use client";

import { useState } from "react";
import Link from "next/link";
import { AlertCircle, Check, Flag, PencilLine } from "lucide-react";
import { reportPlace, suggestEdit } from "../actions";
import { Card, PublicForm, RadioGroup, TextArea, TextInput, useFormState } from "./PublicForm";

type Photo = { id: string; src: string; credit: string };

type Place = { id: string; name: string; slug: string; destinationSlug: string; address: string; phone: string | null; website: string | null; hours: string | null; description: string };

/** Shown in this order. Removal requests first: they are why most owners land here. */
const REASONS = [
  { value: "owner_unlist", label: "I own or manage this business and don't want it listed" },
  { value: "photo_removal", label: "This is my photo, or I own the rights to a photo here" },
  { value: "wrong_info", label: "Wrong or outdated info" },
  { value: "closed", label: "It's closed or doesn't exist any more" },
  { value: "duplicate", label: "It's listed twice" },
  { value: "inappropriate", label: "It shouldn't be on here" },
  { value: "other", label: "Something else" },
];
const REASON_VALUES = new Set(REASONS.map((r) => r.value));

const RELATIONSHIP: Record<"owner_unlist" | "photo_removal", { value: string; label: string }[]> = {
  owner_unlist: [
    { value: "owner", label: "I own it" },
    { value: "manager", label: "I manage it" },
  ],
  photo_removal: [
    { value: "photographer", label: "I took the photo" },
    { value: "owner", label: "I own the business (and the photo)" },
    { value: "manager", label: "I manage the business" },
  ],
};

/** Two ways to help: correct the details, or flag a problem. Each is its own form and its own submission. */
export function EditPlaceForms({ place, photos, initialReason, initialPhoto }: { place: Place; photos: Photo[]; initialReason?: string; initialPhoto?: string }) {
  const reason = initialReason && REASON_VALUES.has(initialReason) ? initialReason : undefined;
  // Arriving from a "Request removal" link: the report form is already open.
  const [mode, setMode] = useState<"fix" | "report">(reason ? "report" : "fix");
  const back = { href: `/${place.destinationSlug}/${place.slug}`, label: `Back to ${place.name}` };

  return (
    <div className="fm-stack">
      <fieldset className="fm-field fm-fieldset">
        <legend className="live">What would you like to do?</legend>
        <div className="fm-choices fm-choices-2">
          <label className="fm-pick">
            <input type="radio" name="mode" value="fix" checked={mode === "fix"} onChange={() => setMode("fix")} />
            <span className="fm-pick-icon"><PencilLine aria-hidden /></span>
            <span className="fm-pick-text">
              <span className="fm-pick-title">Fix details</span>
              <span className="fm-pick-body">Name, hours, phone, pin…</span>
            </span>
          </label>
          <label className="fm-pick">
            <input type="radio" name="mode" value="report" checked={mode === "report"} onChange={() => setMode("report")} />
            <span className="fm-pick-icon"><Flag aria-hidden /></span>
            <span className="fm-pick-text">
              <span className="fm-pick-title">Report a problem</span>
              <span className="fm-pick-body">Or ask us to remove something</span>
            </span>
          </label>
        </div>
      </fieldset>

      {mode === "fix" ? (
        <PublicForm action={suggestEdit} successTitle="Thanks, we'll check it" successText="If it checks out, the page will be updated." againLabel="Suggest another change" next={back}>
          <input type="hidden" name="placeId" value={place.id} />
          <Card id="fix" title="Change the details" description="Edit anything that's wrong. We only look at what you change.">
            <TextInput name="name" label="Name" initial={place.name} maxLength={120} />
            <TextInput name="address" label="Address" initial={place.address} maxLength={300} />
            <TextInput name="phone" label="Phone" initial={place.phone ?? ""} inputMode="tel" maxLength={40} />
            <TextInput name="website" label="Website" initial={place.website ?? ""} inputMode="url" maxLength={300} />
            <TextInput name="hours" label="Opening hours" initial={place.hours ?? ""} maxLength={200} />
            <TextArea name="description" label="About" initial={place.description} maxLength={2000} />
          </Card>
          <Card id="fix-more" title="Anything else?">
            <TextInput name="location" label="Correct pin" optional placeholder="Paste a Google Maps link" help="Only if the pin on the map is in the wrong spot." />
            <TextArea name="note" label="Note for us" optional rows={2} maxLength={500} />
          </Card>
        </PublicForm>
      ) : (
        <PublicForm action={reportPlace} successTitle="Thanks for telling us" successText="A person will look at it. If you left your email, we'll reply there." againLabel="Report something else" next={back}>
          <input type="hidden" name="placeId" value={place.id} />
          <ReportFields photos={photos} initialReason={reason} initialPhoto={initialPhoto} />
        </PublicForm>
      )}
    </div>
  );
}

/** The reason, and for removal requests who is asking (and which photo). Name and email are asked only then. */
function ReportFields({ photos, initialReason, initialPhoto }: { photos: Photo[]; initialReason?: string; initialPhoto?: string }) {
  const state = useFormState();
  const [reason, setReason] = useState(state.values?.reason ?? initialReason ?? "");
  const request = reason === "owner_unlist" || reason === "photo_removal" ? reason : null;

  return (
    <>
      <Card id="report" title="What's the problem?" description="Pick the closest one.">
        <RadioGroup name="reason" legend="Reason" hideLegend options={REASONS} initial={initialReason} onChange={setReason} />
      </Card>
      {request && (
        <Card id="request" title="About you" description={request === "owner_unlist" ? OWNER_NOTE : PHOTO_NOTE}>
          <RadioGroup name="relationship" legend="How are you connected?" variant="chips" options={RELATIONSHIP[request]} />
          {request === "photo_removal" && <PhotoPicker photos={photos} initial={initialPhoto} />}
          <TextInput name="name" label="Your name" autoComplete="name" maxLength={120} />
          <TextInput name="email" label="Your email" type="email" autoComplete="email" inputMode="email" maxLength={200} help="Only used to check the request and reply to you." />
          <p className="help">
            We keep them with your request and delete them within 12 months of closing it. See our <Link href="/privacy">Privacy policy</Link> and <Link href="/removal">how removal works</Link>.
          </p>
        </Card>
      )}
      <Card id="details" title={request ? "Anything that helps us check?" : "Tell us more"}>
        <TextArea name="details" label="Details" optional={!!request} rows={3} maxLength={500} />
      </Card>
    </>
  );
}

const OWNER_NOTE = "We list places from public information to help people plan trips. We don't sell anything for the business. If you'd rather not be listed, tell us and we'll take the page down.";
const PHOTO_NOTE = "Photos here are shared by visitors, staff and owners. If one is yours and you want it gone, tell us which and we'll take it down.";

/** Radio thumbnails of the place's photos, plus "All photos". */
function PhotoPicker({ photos, initial }: { photos: Photo[]; initial?: string }) {
  const state = useFormState();
  const value = state.values?.photo ?? (initial && photos.some((p) => p.id === initial) ? initial : "");
  const error = state.fieldErrors?.photo;
  return (
    <fieldset className="fm-field fm-fieldset" key={value} aria-describedby={error ? "fm-e-photo" : undefined}>
      <legend className="fm-label">Which photo?</legend>
      {photos.length > 0 && (
        <div className="fm-photos">
          {photos.map((p, i) => (
            <label key={p.id} className="fm-photo">
              <input type="radio" name="photo" value={p.id} defaultChecked={value === p.id} aria-invalid={error && i === 0 ? true : undefined} />
              {/* eslint-disable-next-line @next/next/no-img-element -- same plain <img> as the place page */}
              <img src={p.src} alt={`Photo ${i + 1}${p.credit ? `, credited to ${p.credit}` : ""}`} loading="lazy" />
            </label>
          ))}
        </div>
      )}
      <label className="fm-pick fm-pick-compact">
        <input type="radio" name="photo" value="all" defaultChecked={value === "all"} aria-invalid={error && photos.length === 0 ? true : undefined} />
        <span className="fm-pick-text">
          <span className="fm-pick-title">All photos of this place</span>
        </span>
        <span className="fm-pick-tick" aria-hidden>
          <Check />
        </span>
      </label>
      {error && (
        <p className="error" id="fm-e-photo">
          <AlertCircle aria-hidden /> {error}
        </p>
      )}
    </fieldset>
  );
}
