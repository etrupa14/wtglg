"use client";

import { useState, type ReactNode } from "react";
import { AlertCircle, Check, ChevronDown, Plus } from "lucide-react";
import { groupAppliesTo } from "@/lib/places/tag-rules";
import { TagIcon } from "@/components/TagIcon";
import { tagIconFor } from "@/lib/tag-icons";

/** Building blocks of the place editor (PlaceEditor). Controlled: the editor owns every value. */

/** A tag group as the editor gets it: active tags only. Empty `categoryIds` = every category. */
export type TagGroupOption = { slug: string; label: string; single: boolean; categoryIds: string[]; tags: { slug: string; label: string; icon?: string | null }[] };

/** The groups shown for a category: the every-category ones first, then the category's own. */
export function visibleTagGroups(groups: TagGroupOption[], categoryId: string): TagGroupOption[] {
  const shown = groups.filter((g) => groupAppliesTo(g, categoryId));
  return [...shown.filter((g) => g.categoryIds.length === 0), ...shown.filter((g) => g.categoryIds.length > 0)];
}

/** One card of the form, with a heading and an optional one-line explanation. */
export function Section({ id, title, description, children }: { id: string; title: string; description?: ReactNode; children: ReactNode }) {
  return (
    <section className="pf-card" aria-labelledby={`${id}-h`}>
      <header className="pf-card-head">
        <h2 className="pf-card-title" id={`${id}-h`}>
          {title}
        </h2>
        {description && <p className="help">{description}</p>}
      </header>
      <div className="pf-card-body">{children}</div>
    </section>
  );
}

/** A label that says where the value came from. */
export function Labelled({ text, fromFacebook }: { text: string; fromFacebook?: boolean }): ReactNode {
  return fromFacebook ? (
    <>
      {text} <span className="as-from">From Facebook</span>
    </>
  ) : (
    text
  );
}

type ShellProps = {
  name: string;
  label: ReactNode;
  optional?: boolean;
  help?: ReactNode;
  error?: string;
  /** Shows "12 / 300" next to the label. */
  counter?: { length: number; max: number };
  /** Rendered under the input, above help/error (pin preview, suggestions). */
  after?: ReactNode;
};

/** ids for aria-describedby: the error replaces the help text. */
function describedBy({ name, help, error, counter }: ShellProps) {
  const ids = [error ? `e-${name}` : help ? `h-${name}` : null, counter ? `c-${name}` : null].filter(Boolean);
  return ids.length ? ids.join(" ") : undefined;
}

function Shell({ name, label, optional, help, error, counter, after, children }: ShellProps & { children: ReactNode }) {
  const over = counter && counter.length > counter.max;
  const near = counter && !over && counter.length > counter.max * 0.9;
  return (
    <div className="pf-field">
      <div className="pf-label-row">
        <label className="pf-label" htmlFor={`f-${name}`}>
          {label}
          {optional && <span className="pf-optional">Optional</span>}
        </label>
        {counter && (
          <span id={`c-${name}`} className={over ? "pf-counter pf-counter-over" : near ? "pf-counter pf-counter-near" : "pf-counter"}>
            {counter.length} / {counter.max}
          </span>
        )}
      </div>
      {children}
      {after}
      {error ? (
        <p className="error" id={`e-${name}`}>
          <AlertCircle aria-hidden /> {error}
        </p>
      ) : help ? (
        <p className="help" id={`h-${name}`}>
          {help}
        </p>
      ) : null}
    </div>
  );
}

type InputProps = ShellProps & {
  value: string;
  onChange: (value: string) => void;
  /** Set a max to show a character counter. */
  max?: number;
} & Omit<React.ComponentProps<"input">, "name" | "value" | "onChange" | "children" | "max">;

export function TextInput({ name, label, optional, help, error, max, after, value, onChange, ...rest }: InputProps) {
  const shell = { name, label, optional, help, error, after, counter: max ? { length: value.length, max } : undefined };
  return (
    <Shell {...shell}>
      <input
        id={`f-${name}`}
        name={name}
        className="input pf-input"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(shell)}
        {...rest}
      />
    </Shell>
  );
}

type AreaProps = ShellProps & { value: string; onChange: (value: string) => void; max?: number; rows?: number; placeholder?: string };

export function TextArea({ name, label, optional, help, error, max, after, value, onChange, rows = 4, placeholder }: AreaProps) {
  const shell = { name, label, optional, help, error, after, counter: max ? { length: value.length, max } : undefined };
  return (
    <Shell {...shell}>
      <textarea
        id={`f-${name}`}
        name={name}
        className="input admin-textarea pf-textarea"
        rows={rows}
        value={value}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(shell)}
      />
    </Shell>
  );
}

export function Select({
  name,
  label,
  options,
  value,
  onChange,
  error,
  help,
  placeholder,
}: ShellProps & { options: { id: string; name: string }[]; value: string; onChange: (value: string) => void; placeholder: string }) {
  const shell = { name, label, help, error };
  return (
    <Shell {...shell}>
      <select
        id={`f-${name}`}
        name={name}
        className="input pf-input"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(shell)}
      >
        <option value="">{placeholder}</option>
        {options.map((o) => (
          <option key={o.id} value={o.id}>
            {o.name}
          </option>
        ))}
      </select>
    </Shell>
  );
}

/** Pick one, as a row of chips (native radios, so arrow keys work). */
export function ChoiceChips({
  name,
  legend,
  options,
  value,
  onChange,
  error,
  help,
}: {
  name: string;
  legend: ReactNode;
  options: { id: string; name: string }[];
  value: string;
  onChange: (value: string) => void;
  error?: string;
  help?: ReactNode;
}) {
  return (
    <fieldset className="pf-field pf-fieldset" aria-describedby={error ? `e-${name}` : help ? `h-${name}` : undefined}>
      <legend className="pf-label">{legend}</legend>
      <div className="pf-chips">
        {options.map((o, i) => (
          <label key={o.id} className="pf-chip pf-choice">
            <input
              type="radio"
              name={name}
              value={o.id}
              checked={value === o.id}
              onChange={() => onChange(o.id)}
              className="pf-choice-input"
              // Focus-to-first-error lands on the first option.
              aria-invalid={error && i === 0 ? true : undefined}
            />
            <span>{o.name}</span>
          </label>
        ))}
      </div>
      {error ? (
        <p className="error" id={`e-${name}`}>
          <AlertCircle aria-hidden /> {error}
        </p>
      ) : help ? (
        <p className="help" id={`h-${name}`}>
          {help}
        </p>
      ) : null}
    </fieldset>
  );
}

/** Long groups show this many chips (plus any picked) until "Show all". */
const COLLAPSED = { practical: 4 } as Record<string, number>;

/**
 * Tags as toggle chips, by group: the every-category groups, then the chosen category's own group (it appears as soon
 * as the category changes). A pick-one group (Price) is a segmented control. Posts one hidden `tags` field
 * ("date-night,cozy") with the tags shown for the category; picks in hidden groups stay in `value` (switching back
 * restores them) but aren't sent. Slugs not in any group (retired tags) are kept in `value` and never sent: the server keeps them.
 */
export function TagPicker({
  groups,
  categoryId,
  categoryName,
  value,
  onChange,
  error,
}: {
  groups: TagGroupOption[];
  categoryId: string;
  categoryName?: string;
  value: string[];
  onChange: (slugs: string[]) => void;
  error?: string;
}) {
  const visible = visibleTagGroups(groups, categoryId);
  const selected = new Set(value);
  const order = [...new Set(groups.flatMap((g) => g.tags.map((t) => t.slug)))];
  const known = new Set(order);
  const posted = [...new Set(visible.flatMap((g) => g.tags.map((t) => t.slug)))].filter((s) => selected.has(s));
  const [expanded, setExpanded] = useState<Set<string>>(new Set());

  function commit(next: Set<string>) {
    // Keep the list's order, whatever order they were tapped in.
    onChange([...order.filter((s) => next.has(s)), ...value.filter((s) => !known.has(s))]);
  }
  function toggle(slug: string) {
    const next = new Set(selected);
    if (next.has(slug)) next.delete(slug);
    else next.add(slug);
    commit(next);
  }
  function pickOne(group: TagGroupOption, slug: string) {
    const next = new Set(selected);
    const wasOn = next.has(slug);
    for (const t of group.tags) next.delete(t.slug);
    if (!wasOn) next.add(slug); // tapping the picked one clears it
    commit(next);
  }

  // Focus-to-first-error lands on the first chip of the first group.
  const firstGroup = visible[0]?.slug;
  const firstTag = visible[0]?.tags[0]?.slug;
  const invalidAt = (group: string, slug: string) => (error && group === firstGroup && slug === firstTag ? true : undefined);

  return (
    <div className="pf-tags">
      <input type="hidden" name="tags" value={posted.join(",")} />
      {visible.length === 0 && <p className="help">No tags have been set up yet.</p>}
      {visible.map((g) => {
        const count = g.tags.filter((t) => selected.has(t.slug)).length;
        const titleId = `tg-${g.slug}`;
        const limit = COLLAPSED[g.slug];
        const open = expanded.has(g.slug) || !limit || g.tags.length <= limit + 1;
        const shown = open ? g.tags : g.tags.filter((t, i) => i < limit || selected.has(t.slug));
        const hidden = g.tags.length - shown.length;
        return (
          <div key={g.slug} role="group" aria-labelledby={titleId} className={g.categoryIds.length ? "pf-tag-group pf-tag-group-new" : "pf-tag-group"}>
            <div className="pf-tag-group-head">
              <p className="pf-tag-group-title" id={titleId}>
                {g.label}
                {g.categoryIds.length > 0 && categoryName && <span className="pf-tag-scope">{categoryName}</span>}
              </p>
              {count > 0 && (
                <span className="pf-tag-count" aria-label={`${count} selected`}>
                  {count}
                </span>
              )}
            </div>
            {g.single ? (
              <div className="pf-seg">
                {g.tags.map((t) => {
                  const [main, sub] = t.label.split(" · ");
                  return (
                    <button
                      key={t.slug}
                      type="button"
                      className="pf-seg-item"
                      aria-pressed={selected.has(t.slug)}
                      aria-label={t.label}
                      aria-invalid={invalidAt(g.slug, t.slug)}
                      onClick={() => pickOne(g, t.slug)}
                    >
                      <span className="pf-seg-main">{main}</span>
                      {sub && <span className="pf-seg-sub">{sub}</span>}
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="pf-chips">
                {shown.map((t) => {
                  const on = selected.has(t.slug);
                  const hasIcon = tagIconFor(t.icon) !== null;
                  return (
                    <button key={t.slug} type="button" className="pf-chip pf-tag" aria-pressed={on} aria-invalid={invalidAt(g.slug, t.slug)} onClick={() => toggle(t.slug)}>
                      {/* The tag's icon leads; without one, the +/✓ does. A picked chip with an icon ends in a ✓. */}
                      {hasIcon ? <TagIcon icon={t.icon} /> : on ? <Check aria-hidden /> : <Plus aria-hidden />}
                      {t.label}
                      {hasIcon && on && <Check aria-hidden className="pf-tag-check" />}
                    </button>
                  );
                })}
                {hidden > 0 && (
                  <button type="button" className="pf-more" onClick={() => setExpanded((prev) => new Set(prev).add(g.slug))}>
                    Show all {g.tags.length} <ChevronDown aria-hidden />
                  </button>
                )}
              </div>
            )}
          </div>
        );
      })}
      {!categoryId && visible.length > 0 && <p className="help">Pick a category above to see its own tags, like coffee details for food or lights at night for a court.</p>}
      {error && (
        <p className="error" id="e-tags">
          <AlertCircle aria-hidden /> {error}
        </p>
      )}
    </div>
  );
}

/** A yes/no setting as a full-width row with a switch. */
export function FlagToggle({
  name,
  title,
  description,
  checked,
  onChange,
  disabled,
  icon,
  after,
}: {
  /** Omit to post nothing (the caller posts its own field). */
  name?: string;
  title: ReactNode;
  description: ReactNode;
  checked: boolean;
  onChange: (on: boolean) => void;
  disabled?: boolean;
  icon?: ReactNode;
  /** A line under the description (e.g. "Verified by Ana on 3 Jan 2027"). */
  after?: ReactNode;
}) {
  return (
    <label className={disabled ? "pf-toggle pf-toggle-off" : "pf-toggle"}>
      <span className="pf-toggle-text">
        <strong className="pf-toggle-title">
          {icon}
          {title}
        </strong>
        <span className="help">{description}</span>
        {after}
      </span>
      <input type="checkbox" role="switch" name={name} checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} className="pf-switch" />
    </label>
  );
}
