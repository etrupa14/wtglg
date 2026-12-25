"use client";

import { reportPlace, suggestEdit } from "../actions";
import { PublicForm, RadioGroup, TextArea, TextInput } from "./PublicForm";

type Place = { id: string; name: string; address: string; phone: string | null; website: string | null; hours: string | null; description: string };

const REASONS = [
  { value: "closed", label: "It's closed or doesn't exist any more" },
  { value: "duplicate", label: "It's listed twice" },
  { value: "inappropriate", label: "It shouldn't be on here" },
  { value: "other", label: "Something else" },
];

/** Two ways to help: correct the details, or flag a problem. Each is its own form and its own submission. */
export function EditPlaceForms({ place }: { place: Place }) {
  return (
    <div className="sg-stack">
      <section className="sg-card" aria-labelledby="sg-fix">
        <h2 className="sg-h2" id="sg-fix">Change the details</h2>
        <PublicForm action={suggestEdit} successTitle="Thanks, we'll check it" successText="If it checks out, the page will be updated." againLabel="Suggest another change">
          <input type="hidden" name="placeId" value={place.id} />
          <TextInput name="name" label="Name" initial={place.name} maxLength={120} />
          <TextInput name="address" label="Address" initial={place.address} maxLength={300} />
          <TextInput name="phone" label="Phone" initial={place.phone ?? ""} inputMode="tel" maxLength={40} />
          <TextInput name="website" label="Website" initial={place.website ?? ""} inputMode="url" maxLength={300} />
          <TextInput name="hours" label="Opening hours" initial={place.hours ?? ""} maxLength={200} />
          <TextArea name="description" label="About" initial={place.description} maxLength={2000} />
          <TextInput name="location" label="Correct pin" optional placeholder="Paste a Google Maps link" help="Only if the pin on the map is in the wrong spot." />
          <TextArea name="note" label="Anything we should know?" optional rows={2} maxLength={500} />
        </PublicForm>
      </section>

      <section className="sg-card" aria-labelledby="sg-report">
        <h2 className="sg-h2" id="sg-report">Report a problem</h2>
        <PublicForm action={reportPlace} successTitle="Thanks for telling us" successText="We'll take a look soon." againLabel="Report something else">
          <input type="hidden" name="placeId" value={place.id} />
          <RadioGroup name="reason" legend="What's wrong?" options={REASONS} />
          <TextArea name="details" label="Details" optional rows={3} maxLength={500} />
        </PublicForm>
      </section>
    </div>
  );
}
