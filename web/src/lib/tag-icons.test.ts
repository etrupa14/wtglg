import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { categories } from "./categories";
import { TAG_ICONS, TAG_ICON_KEYS, isTagIconKey, tagIconFor } from "./tag-icons";
import { tagGroups } from "../../scripts/reference-data";

describe("tag icon registry", () => {
  it("only offers real lucide components", () => {
    expect(TAG_ICON_KEYS.length).toBeGreaterThan(50);
    for (const key of TAG_ICON_KEYS) {
      expect(key).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
      // lucide icons are forwardRef components (objects with a render function).
      expect(TAG_ICONS[key], key).toBeTruthy();
    }
  });

  it("validates keys against the allowlist", () => {
    expect(isTagIconKey("paw-print")).toBe(true);
    expect(isTagIconKey("")).toBe(false);
    expect(isTagIconKey("PawPrint")).toBe(false);
    expect(isTagIconKey("not-an-icon")).toBe(false);
    expect(isTagIconKey("constructor")).toBe(false);
    expect(isTagIconKey(null)).toBe(false);
    expect(tagIconFor("")).toBeNull();
    expect(tagIconFor(null)).toBeNull();
    expect(tagIconFor("coffee")).toBe(TAG_ICONS.coffee);
  });

  it("imports icons one by one, never the whole library", () => {
    const source = readFileSync(new URL("./tag-icons.ts", import.meta.url), "utf8");
    expect(source).not.toMatch(/import\s+\*\s+as/);
    expect(source).toMatch(/from "lucide-react"/);
  });
});

describe("reference tags (seed)", () => {
  const all = tagGroups.flatMap((g) => g.tags.map((t) => ({ ...t, group: g.slug })));

  it("has stable, unique, lowercase hyphenated slugs", () => {
    const slugs = [...tagGroups.map((g) => g.slug), ...all.map((t) => t.slug)];
    for (const s of slugs) expect(s).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
    expect(new Set(all.map((t) => t.slug)).size).toBe(all.length);
    expect(new Set(tagGroups.map((g) => g.slug)).size).toBe(tagGroups.length);
  });

  it("gives every tag (but the prices) a default icon from the registry", () => {
    for (const t of all) {
      if (t.group === "price") expect(t.icon, t.slug).toBeUndefined();
      else expect(isTagIconKey(t.icon), `${t.slug}: ${t.icon}`).toBe(true);
    }
  });

  it("scopes groups to the four categories", () => {
    const slugs = new Set(categories.map((c) => c.slug));
    expect([...slugs]).toEqual(["food", "sports", "clothing", "events"]);
    for (const g of tagGroups) for (const c of g.categories ?? []) expect(slugs.has(c as never), `${g.slug}: ${c}`).toBe(true);
    const scope = Object.fromEntries(tagGroups.map((g) => [g.slug, g.categories ?? []]));
    expect(scope).toMatchObject({
      "good-for": [], vibe: [], practical: [], price: [],
      "coffee-craft": ["food"], kitchen: ["food"], drinks: ["food", "events"],
      sport: ["sports"], "court-gym": ["sports"], style: ["clothing"], shop: ["clothing"], sound: ["events"], venue: ["events"],
    });
    expect(scope.outdoors).toBeUndefined();
    expect(scope["stay-type"]).toBeUndefined();
  });

  it("leaves pickleball out on purpose", () => {
    expect(all.some((t) => /pickle/i.test(t.slug + t.label))).toBe(false);
  });
});
