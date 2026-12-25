"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useFormStatus } from "react-dom";
import { AlertCircle, ArrowDown, ArrowUp, Check, Pencil, Plus, X } from "lucide-react";
import type { TagGroupWithTags } from "@/lib/places";
import { ActionForm, useActionFormState } from "../../../_components/ActionForm";
import type { ActionState } from "../../../_lib/form";
import { FlagToggle, TextInput } from "../../places/PlaceFields";
import { createTag, createTagGroup, moveTag, renameTag, setTagActive, updateTagGroup } from "./actions";

type Category = { id: string; name: string };

/** Runs `onResult` once after each new action result (it may update a parent, so not during render). */
function useOnResult(state: ActionState, onResult: (state: ActionState) => void) {
  const seen = useRef(state);
  useEffect(() => {
    if (seen.current === state) return;
    seen.current = state;
    onResult(state);
  }, [state, onResult]);
}

function Save({ children, className = "btn btn-primary btn-sm" }: { children: React.ReactNode; className?: string }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className={className} disabled={pending} aria-busy={pending || undefined}>
      {children}
    </button>
  );
}

function scopeText(group: { categoryIds: string[] }, categories: Category[]) {
  if (!group.categoryIds.length) return "Every category";
  const names = categories.filter((c) => group.categoryIds.includes(c.id)).map((c) => c.name);
  return names.length ? names.join(", ") : "No category";
}

// ---------------------------------------------------------------- a group

export function TagGroupCard({
  group,
  categories,
  usage,
  homeGroup,
}: {
  group: TagGroupWithTags;
  categories: Category[];
  usage: Record<string, number>;
  /** Tag id → label of the group it belongs to (for tags shown here from another group). */
  homeGroup: Record<string, string>;
}) {
  const [editing, setEditing] = useState(false);
  const own = group.tags.filter((t) => t.home);
  return (
    <section className="pf-card ts-group" aria-labelledby={`g-${group.slug}`}>
      <header className="ts-group-head">
        <div className="ts-group-text">
          <h2 className="pf-card-title" id={`g-${group.slug}`}>
            {group.label}
          </h2>
          <p className="ts-meta">
            {group.single && <span className="ts-pill">Pick one</span>}
            <span>{scopeText(group, categories)}</span>
            <span aria-hidden>·</span>
            <span>
              {own.length} {own.length === 1 ? "tag" : "tags"}
            </span>
          </p>
        </div>
        {!editing && (
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEditing(true)}>
            <Pencil aria-hidden /> Edit
          </button>
        )}
      </header>

      {editing && <GroupForm group={group} categories={categories} onDone={() => setEditing(false)} />}

      <ul className="ts-list">
        {group.tags.map((t) => {
          const i = own.findIndex((o) => o.id === t.id);
          return t.home ? (
            <TagRow key={t.id} tag={t} first={i === 0} last={i === own.length - 1} places={usage[t.id] ?? 0} />
          ) : (
            <li key={t.id} className="ts-row ts-row-shared">
              <span className="ts-row-text">
                <span className="ts-label">{t.label}</span>
                <span className="ts-slug">Also in {homeGroup[t.id] ?? "another group"} · edit it there</span>
              </span>
            </li>
          );
        })}
        {group.tags.length === 0 && <li className="ts-empty help">No tags yet.</li>}
      </ul>

      <AddTag groupId={group.id} />
    </section>
  );
}

// ---------------------------------------------------------------- one tag

function TagRow({ tag, first, last, places }: { tag: TagGroupWithTags["tags"][number]; first: boolean; last: boolean; places: number }) {
  const [renaming, setRenaming] = useState(false);
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  const run = (fn: () => Promise<ActionState>) =>
    start(async () => {
      setError("");
      const r = await fn().catch(() => ({ error: "Couldn't save. Try again." }) as ActionState);
      if (r.error) setError(r.error);
    });

  if (renaming) {
    return (
      <li className="ts-row ts-row-edit">
        <RenameForm id={tag.id} label={tag.label} slug={tag.slug} onDone={() => setRenaming(false)} />
      </li>
    );
  }
  return (
    <li className={tag.active ? "ts-row" : "ts-row ts-row-off"} aria-busy={pending || undefined}>
      <button type="button" className="ts-row-text ts-rename" onClick={() => setRenaming(true)} aria-label={`Rename ${tag.label}`}>
        <span className="ts-label">
          {tag.label} <Pencil aria-hidden className="ts-pencil" />
        </span>
        <span className="ts-slug">
          {tag.slug} · {places} {places === 1 ? "place" : "places"}
          {!tag.active && " · hidden"}
        </span>
      </button>
      <div className="ts-row-actions">
        <button type="button" className="ts-icon" onClick={() => run(() => moveTag(tag.id, "up"))} disabled={first || pending} aria-label={`Move ${tag.label} up`}>
          <ArrowUp aria-hidden />
        </button>
        <button type="button" className="ts-icon" onClick={() => run(() => moveTag(tag.id, "down"))} disabled={last || pending} aria-label={`Move ${tag.label} down`}>
          <ArrowDown aria-hidden />
        </button>
        <input
          type="checkbox"
          role="switch"
          className="pf-switch"
          checked={tag.active}
          disabled={pending}
          onChange={(e) => run(() => setTagActive(tag.id, e.target.checked))}
          aria-label={`${tag.label}: shown to staff and visitors`}
          title={tag.active ? "Shown. Turn off to hide it." : "Hidden. Turn on to show it."}
        />
      </div>
      {error && (
        <p className="error ts-row-error" role="alert">
          <AlertCircle aria-hidden /> {error}
        </p>
      )}
    </li>
  );
}

function RenameForm({ id, label, slug, onDone }: { id: string; label: string; slug: string; onDone: () => void }) {
  return (
    <ActionForm action={renameTag} className="ts-inline-form" messages="none">
      <input type="hidden" name="id" value={id} />
      <RenameFields label={label} slug={slug} onDone={onDone} />
    </ActionForm>
  );
}

function RenameFields({ label, slug, onDone }: { label: string; slug: string; onDone: () => void }) {
  const state = useActionFormState();
  const [value, setValue] = useState(label);
  useOnResult(state, (s) => s.ok && onDone());
  return (
    <>
      <TextInput
        name="label"
        label="Label"
        value={value}
        onChange={setValue}
        error={state.fieldErrors?.label ?? state.error}
        help={`Slug stays “${slug}”.`}
        autoFocus
        autoComplete="off"
        maxLength={40}
        onKeyDown={(e) => e.key === "Escape" && onDone()}
      />
      <div className="ts-form-actions">
        <Save>
          <Check aria-hidden /> Save
        </Save>
        <button type="button" className="btn btn-ghost btn-sm" onClick={onDone}>
          Cancel
        </button>
      </div>
    </>
  );
}

// ---------------------------------------------------------------- add a tag

function AddTag({ groupId }: { groupId: string }) {
  return (
    <ActionForm action={createTag} className="ts-add" messages="none">
      <input type="hidden" name="groupId" value={groupId} />
      <AddTagFields />
    </ActionForm>
  );
}

function AddTagFields() {
  const state = useActionFormState();
  const [value, setValue] = useState("");
  useOnResult(state, (s) => s.ok && setValue(""));
  const error = state.fieldErrors?.label ?? state.error;
  return (
    <div className="ts-add-row">
      <input
        name="label"
        className="input pf-input ts-add-input"
        placeholder="Add a tag…"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        maxLength={40}
        autoComplete="off"
        aria-label="New tag"
        aria-invalid={error ? true : undefined}
      />
      <Save className="btn btn-secondary ts-add-btn">
        <Plus aria-hidden /> Add
      </Save>
      {error ? (
        <p className="error ts-add-msg" role="alert">
          <AlertCircle aria-hidden /> {error}
        </p>
      ) : state.ok && state.message ? (
        <p className="admin-ok ts-add-msg" role="status">
          <Check aria-hidden /> {state.message}
        </p>
      ) : null}
    </div>
  );
}

// ---------------------------------------------------------------- group form (new + edit)

function GroupForm({ group, categories, onDone }: { group?: TagGroupWithTags; categories: Category[]; onDone?: () => void }) {
  return (
    <ActionForm action={group ? updateTagGroup : createTagGroup} className="ts-group-form" messages="none">
      {group && <input type="hidden" name="id" value={group.id} />}
      <GroupFields group={group} categories={categories} onDone={onDone} />
    </ActionForm>
  );
}

function GroupFields({ group, categories, onDone }: { group?: TagGroupWithTags; categories: Category[]; onDone?: () => void }) {
  const state = useActionFormState();
  const [label, setLabel] = useState(group?.label ?? "");
  const [single, setSingle] = useState(group?.single ?? false);
  const [scope, setScope] = useState<string[]>(group?.categoryIds ?? []);
  useOnResult(state, (s) => {
    if (!s.ok) return;
    if (!group) {
      setLabel("");
      setSingle(false);
      setScope([]);
    }
    onDone?.();
  });
  const toggle = (id: string) => setScope((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));

  return (
    <>
      <TextInput name="label" label="Name" value={label} onChange={setLabel} error={state.fieldErrors?.label} placeholder="e.g. Kitchen" autoComplete="off" maxLength={40} autoFocus={Boolean(group)} />
      <FlagToggle name="single" title="Pick one" description="Staff choose at most one, like Price. Shown as a segmented control." checked={single} onChange={setSingle} />
      {state.fieldErrors?.single && (
        <p className="error">
          <AlertCircle aria-hidden /> {state.fieldErrors.single}
        </p>
      )}
      <fieldset className="pf-field pf-fieldset">
        <legend className="pf-label">Shows for</legend>
        <input type="hidden" name="categoryIds" value={scope.join(",")} />
        <div className="pf-chips">
          {categories.map((c) => {
            const on = scope.includes(c.id);
            return (
              <button key={c.id} type="button" className="pf-chip pf-tag" aria-pressed={on} onClick={() => toggle(c.id)}>
                {on ? <Check aria-hidden /> : <Plus aria-hidden />}
                {c.name}
              </button>
            );
          })}
        </div>
        <p className="help">{scope.length ? "Only places in these categories see this group." : "None picked: every place sees this group."}</p>
      </fieldset>
      {state.error && !state.fieldErrors && (
        <p className="error" role="alert">
          <AlertCircle aria-hidden /> {state.error}
        </p>
      )}
      <div className="ts-form-actions">
        <Save className="btn btn-primary">{group ? "Save group" : "Create group"}</Save>
        {onDone && (
          <button type="button" className="btn btn-ghost" onClick={onDone}>
            Cancel
          </button>
        )}
      </div>
    </>
  );
}

export function NewGroup({ categories }: { categories: Category[] }) {
  const [open, setOpen] = useState(false);
  if (!open) {
    return (
      <button type="button" className="ts-new" onClick={() => setOpen(true)}>
        <Plus aria-hidden /> New group
      </button>
    );
  }
  return (
    <section className="pf-card ts-group" aria-labelledby="g-new">
      <header className="ts-group-head">
        <h2 className="pf-card-title" id="g-new">
          New group
        </h2>
        <button type="button" className="ts-icon" onClick={() => setOpen(false)} aria-label="Close">
          <X aria-hidden />
        </button>
      </header>
      <GroupForm categories={categories} onDone={() => setOpen(false)} />
    </section>
  );
}
