"use client";

import { useState } from "react";
import { AlertCircle, Crosshair, ExternalLink, Link2, Loader2, MapPin, X } from "lucide-react";
import { NICKNAME_MAX } from "@/lib/guests/fields";
import { inPhilippines, isShortMapsLink, mapsPinUrl, parseLocation } from "@/lib/submissions/location";
import { suggestPlace } from "../actions";
import { LeaveEmail } from "./LeaveEmail";
import { Card, Field, PublicForm, RadioGroup, SelectInput, TextArea, TextInput, useFormState } from "./PublicForm";

type Option = { value: string; label: string };

export function SuggestPlaceForm({ destinations, categories, nickname, hasEmail }: { destinations: Option[]; categories: Option[]; nickname: string; hasEmail: boolean }) {
  return (
    <PublicForm
      action={suggestPlace}
      successTitle="Thanks, we've got it"
      successText="Someone on the team will check it before anything appears on the site. Good suggestions usually show up within a few days."
      againLabel="Suggest another place"
      next={{ href: "/", label: "Back to exploring" }}
      afterSuccess={<LeaveEmail known={hasEmail} />}
    >
      <Card id="place" title="The place" description="What is it and where?">
        <SelectInput name="destinationId" label="Destination" placeholder="Choose a destination" options={destinations} />
        <TextInput name="name" label="Name of the place" autoComplete="off" maxLength={120} />
        <RadioGroup name="categoryId" legend="What kind of place?" variant="chips" options={categories} />
      </Card>

      <Card id="where" title="Where exactly" description="A pin helps people find it. The rest is optional.">
        <LocationPicker />
        <TextInput name="area" label="Area or neighbourhood" optional maxLength={120} placeholder="e.g. General Luna" />
        <TextInput name="address" label="Address" optional maxLength={300} />
      </Card>

      <Card id="why" title="Why go?" description="A sentence or two: what to order, when to go, why you'd send a friend.">
        <TextArea name="why" label="What makes it good?" maxLength={600} />
        <TextArea name="links" label="Links" optional rows={2} help="Facebook, Instagram or website, one per line. Helps us avoid duplicates." />
      </Card>

      <Card id="you" title="And you?" description="No account, no password. Pick any name you like.">
        <TextInput name="nickname" label="What should we call you?" optional maxLength={NICKNAME_MAX} autoComplete="nickname" initial={nickname} help="Only our small team sees it. We'll remember it on this device." />
      </Card>
    </PublicForm>
  );
}

type Status = "idle" | "locating" | "denied";
type Pin = { lat: number; lng: number };

/**
 * Where it is: a pasted Google Maps link / coordinates, or the visitor's current position. The position is read
 * only when they press the button and is sent with the form, nowhere else. The preview is a convenience: the
 * server reads the pin again (and expands short links), so it stays the authority.
 */
function LocationPicker() {
  const state = useFormState();
  const [text, setText] = useState(state.values?.location ?? "");
  const [coords, setCoords] = useState<Pin | null>(null);
  const [status, setStatus] = useState<Status>("idle");
  const error = state.fieldErrors?.location;

  function locate() {
    if (!navigator.geolocation) return setStatus("denied");
    setStatus("locating");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        setStatus("idle");
      },
      () => setStatus("denied"),
      { enableHighAccuracy: true, timeout: 10_000, maximumAge: 60_000 },
    );
  }

  if (coords) {
    return (
      <div className="fm-field">
        <input type="hidden" name="lat" value={coords.lat} />
        <input type="hidden" name="lng" value={coords.lng} />
        <span className="fm-label">Pin on the map</span>
        <PinCard pin={coords} title="Using your current location" onClear={() => setCoords(null)} />
        {error && (
          <p className="error">
            <AlertCircle aria-hidden /> {error}
          </p>
        )}
      </div>
    );
  }

  const trimmed = text.trim();
  const pin = trimmed ? parseLocation(trimmed) : null;
  const short = !pin && isShortMapsLink(trimmed);

  return (
    <Field
      name="location"
      label="Pin on the map"
      error={error}
      help={!trimmed ? "In Google Maps, tap Share, copy the link and paste it here. Coordinates like 9.78, 126.15 work too." : undefined}
      after={
        <>
          {pin && <PinCard pin={pin} title="Pin found" note={inPhilippines(pin) ? undefined : "That looks outside the Philippines. Check the link."} />}
          {short && (
            <p className="help fm-inline">
              <Link2 aria-hidden /> We&apos;ll read the pin when you send.
            </p>
          )}
          {trimmed && !pin && !short && <p className="help fm-inline fm-warn"><AlertCircle aria-hidden /> Couldn&apos;t find a pin in that. Paste the Google Maps share link, or &ldquo;lat, lng&rdquo;.</p>}
          <button type="button" className="btn btn-secondary btn-sm fm-locate" onClick={locate} disabled={status === "locating"}>
            {status === "locating" ? <Loader2 className="fm-spin" aria-hidden /> : <Crosshair aria-hidden />}
            {status === "locating" ? "Finding you…" : "I'm here now, use my location"}
          </button>
          {status === "denied" && <p className="help">We couldn&apos;t read your location. Paste a Google Maps link instead.</p>}
        </>
      }
    >
      {(p) => (
        <input
          id={p.id}
          name="location"
          className="input fm-input"
          inputMode="url"
          autoComplete="off"
          placeholder="Paste a Google Maps link"
          value={text}
          onChange={(e) => setText(e.target.value)}
          aria-invalid={p.invalid || undefined}
          aria-describedby={p.describedBy}
        />
      )}
    </Field>
  );
}

function PinCard({ pin, title, note, onClear }: { pin: Pin; title: string; note?: string; onClear?: () => void }) {
  return (
    <div className="fm-pin">
      <MapPin aria-hidden />
      <span className="fm-pin-text">
        <span className="fm-pin-title">{title}</span>
        <span className="fm-pin-coords">
          {pin.lat.toFixed(5)}, {pin.lng.toFixed(5)}
        </span>
        {note && <span className="fm-warn">{note}</span>}
      </span>
      {onClear ? (
        <button type="button" className="icon-btn" onClick={onClear} aria-label="Remove my location">
          <X aria-hidden />
        </button>
      ) : (
        <a href={mapsPinUrl(pin)} target="_blank" rel="noopener noreferrer" className="fm-pin-link">
          Check <ExternalLink aria-hidden />
        </a>
      )}
    </div>
  );
}
