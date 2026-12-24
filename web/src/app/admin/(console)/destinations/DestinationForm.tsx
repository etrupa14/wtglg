import { ActionForm, CheckboxField, SelectField, SubmitButton, TextField } from "../../_components/ActionForm";
import { DESTINATION_KINDS, ISLAND_GROUPS } from "../../_lib/schemas";
import { createDestination, updateDestination } from "./actions";

export type DestinationValues = {
  id: string;
  slug: string;
  name: string;
  kind: string;
  province: string;
  islandGroup: string;
  lat: number;
  lng: number;
  tagline: string;
  isActive: boolean;
  sortOrder: number;
};

const opt = (v: readonly string[]) => v.map((x) => ({ value: x, label: x.charAt(0).toUpperCase() + x.slice(1) }));

export function DestinationForm({ initial }: { initial?: DestinationValues }) {
  return (
    <ActionForm action={initial ? updateDestination : createDestination} className="admin-stack" key={initial?.id ?? "new"}>
      {initial && <input type="hidden" name="id" value={initial.id} />}
      <div className="admin-grid">
        <TextField name="name" label="Name" initial={initial?.name} />
        <TextField name="slug" label="Slug" initial={initial?.slug} help="Lowercase, hyphenated. It's part of public links, so changing it breaks old ones." />
        <SelectField name="kind" label="Kind" options={opt(DESTINATION_KINDS)} initial={initial?.kind ?? "city"} />
        <TextField name="province" label="Province" initial={initial?.province} />
        <SelectField name="islandGroup" label="Island group" options={ISLAND_GROUPS.map((g) => ({ value: g, label: g }))} initial={initial?.islandGroup ?? "Luzon"} />
        <TextField name="lat" label="Latitude" inputMode="decimal" initial={initial?.lat} help="e.g. 14.5995" />
        <TextField name="lng" label="Longitude" inputMode="decimal" initial={initial?.lng} help="e.g. 120.9842" />
        <TextField name="sortOrder" label="Sort order" inputMode="numeric" initial={initial?.sortOrder ?? 0} />
      </div>
      <TextField name="tagline" label="Tagline" initial={initial?.tagline} help="One line shown on the city picker." />
      <CheckboxField name="isActive" label="Active (shown on the public site)" initial={initial?.isActive ?? false} />
      <div className="admin-actions">
        <SubmitButton>{initial ? "Save changes" : "Create destination"}</SubmitButton>
      </div>
    </ActionForm>
  );
}
