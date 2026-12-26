import { ActionForm, SubmitButton, TextField } from "../../_components/ActionForm";
import { createCategory, updateCategory } from "./actions";

export type CategoryValues = { id: string; slug: string; name: string; plural: string; icon: string; sortOrder: number };

export function CategoryForm({ initial }: { initial?: CategoryValues }) {
  return (
    <ActionForm action={initial ? updateCategory : createCategory} className="admin-stack" key={initial?.id ?? "new"}>
      {initial && <input type="hidden" name="id" value={initial.id} />}
      <div className="admin-grid">
        <TextField name="name" label="Name" initial={initial?.name} help="Singular, e.g. Clothing." />
        <TextField name="plural" label="Plural" initial={initial?.plural} help="e.g. Clothing shops." />
        <TextField name="slug" label="Slug" initial={initial?.slug} help="Lowercase, hyphenated." />
        <TextField name="icon" label="Icon" initial={initial?.icon} help="A lucide icon name, e.g. utensils or dumbbell." />
        <TextField name="sortOrder" label="Sort order" inputMode="numeric" initial={initial?.sortOrder ?? 0} />
      </div>
      <div className="admin-actions">
        <SubmitButton>{initial ? "Save changes" : "Create category"}</SubmitButton>
      </div>
    </ActionForm>
  );
}
