"use client";

import { useState } from "react";
import { Crosshair, X } from "lucide-react";
import { suggestPlace } from "../actions";
import { PublicForm, SelectInput, TextArea, TextInput, useFormState } from "./PublicForm";

type Option = { value: string; label: string };

export function SuggestPlaceForm({ destinations, categories }: { destinations: Option[]; categories: Option[] }) {
  return (
    <PublicForm action={suggestPlace} successTitle="Thanks, we've got it" successText="Someone on the team will check it before anything appears on the site. Good suggestions usually show up within a few days." againLabel="Suggest another place">
      <SelectInput name="destinationId" label="Where is it?" placeholder="Choose a destination" options={destinations} />
      <TextInput name="name" label="Name of the place" autoComplete="off" maxLength={120} />
      <SelectInput name="categoryId" label="What kind of place?" placeholder="Choose a category" options={categories} />
      <LocationPicker />
      <TextInput name="area" label="Area or neighbourhood" optional maxLength={120} placeholder="e.g. General Luna" />
      <TextInput name="address" label="Address" optional maxLength={300} />
      <TextArea name="why" label="What makes it good?" help="A sentence or two: what to order, when to go, why you'd send a friend." maxLength={600} />
      <TextArea name="links" label="Links" optional rows={2} help="Facebook, Instagram or website, one per line. Helps us avoid duplicates." />
    </PublicForm>
  );
}

type Status = "idle" | "locating" | "denied";

/**
 * Where it is: a pasted Google Maps link / coordinates, or the visitor's current position. The position is read
 * only when they press the button and is sent with the form, nowhere else.
 */
function LocationPicker() {
  const state = useFormState();
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(null);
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

  return (
    <div className="field sg-where">
      {coords ? (
        <>
          <input type="hidden" name="lat" value={coords.lat} />
          <input type="hidden" name="lng" value={coords.lng} />
          <span className="field-label">Pin</span>
          <p className="sg-pin">
            <Crosshair aria-hidden /> Using your current location
            <button type="button" className="icon-btn sg-pin-clear" onClick={() => setCoords(null)} aria-label="Remove my location">
              <X aria-hidden />
            </button>
          </p>
        </>
      ) : (
        <>
          <TextInput name="location" label="Pin on the map" inputMode="url" autoComplete="off" placeholder="Paste a Google Maps link" help="Open the place in Google Maps, tap Share, copy the link and paste it here. Coordinates like 9.78, 126.15 work too." />
          <button type="button" className="btn btn-secondary btn-sm sg-locate" onClick={locate} disabled={status === "locating"}>
            <Crosshair aria-hidden />
            {status === "locating" ? "Finding you…" : "I'm here now, use my location"}
          </button>
          {status === "denied" && <p className="help">We couldn&apos;t read your location. Paste a Google Maps link instead.</p>}
        </>
      )}
      {coords && error && <p className="error">{error}</p>}
    </div>
  );
}
