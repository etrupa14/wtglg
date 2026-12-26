"use client";

import { ActionForm, SelectField, SubmitButton, TextField } from "../../_components/ActionForm";
import { addNeighbourhood, editNeighbourhood, mergeNeighbourhood } from "./actions";

type Row = { id: string; name: string; aliases: string[] };

export function AddNeighbourhoodForm({ destinationId }: { destinationId: string }) {
  return (
    <ActionForm action={addNeighbourhood} className="admin-stack" key={destinationId}>
      <input type="hidden" name="destinationId" value={destinationId} />
      <div className="admin-grid">
        <TextField name="name" label="Name" help="What locals call it, e.g. Buting or Kapitolyo. Not a street address." />
        <TextField name="aliases" label="Also known as" help="Other spellings, comma-separated, e.g. Brgy. Buting, Butting." />
      </div>
      <div className="admin-actions"><SubmitButton>Add neighbourhood</SubmitButton></div>
    </ActionForm>
  );
}

export function EditNeighbourhoodForm({ row, others }: { row: Row; others: Row[] }) {
  return (
    <div className="admin-stack">
      <ActionForm action={editNeighbourhood} className="admin-stack" key={`${row.id}-${row.name}-${row.aliases.join()}`}>
        <input type="hidden" name="id" value={row.id} />
        <div className="admin-grid">
          <TextField name="name" label="Name" initial={row.name} help="Renaming moves its page to the new name." />
          <TextField name="aliases" label="Also known as" initial={row.aliases.join(", ")} help="Comma-separated. Suggestions and imports match these too." />
        </div>
        <div className="admin-actions"><SubmitButton>Save changes</SubmitButton></div>
      </ActionForm>
      {others.length > 0 && (
        <ActionForm action={mergeNeighbourhood} className="admin-stack">
          <input type="hidden" name="id" value={row.id} />
          <SelectField
            name="targetId"
            label={`Merge ${row.name} into`}
            options={[{ value: "", label: "Pick one" }, ...others.map((o) => ({ value: o.id, label: o.name }))]}
            initial=""
            help={`Its places move over and "${row.name}" becomes another name for it.`}
          />
          <div className="admin-actions"><SubmitButton className="btn btn-secondary">Merge</SubmitButton></div>
        </ActionForm>
      )}
    </div>
  );
}
