import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { PHOTO_SOURCES } from "@/lib/photos/source";

/**
 * Migration 0015 (photo source). Runs inside a transaction that is always rolled back: the column and enum are dropped
 * first, so the table looks like before, then rows that cover each backfill case are inserted with plain SQL, the
 * migration runs, and the result is checked. A fresh database is covered by applying every migration from scratch.
 */
const migration = readFileSync(new URL("../../drizzle/0015_photo_source.sql", import.meta.url), "utf8");
const statements = migration
  .split("--> statement-breakpoint")
  .map((s) => s.trim())
  .filter((s) => s.replace(/--.*$/gm, "").trim());

class Rollback extends Error {}
type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

async function inRolledBackTx(work: (tx: Tx) => Promise<void>) {
  await expect(
    db.transaction(async (tx) => {
      await work(tx);
      throw new Rollback();
    }),
  ).rejects.toBeInstanceOf(Rollback);
}

describe("migration 0015: photo source", () => {
  it("is in the journal, after 0014", () => {
    const journal = JSON.parse(readFileSync(new URL("../../drizzle/meta/_journal.json", import.meta.url), "utf8")) as { entries: { idx: number; tag: string }[] };
    expect(journal.entries.find((e) => e.tag === "0015_photo_source")?.idx).toBe(15);
    expect(journal.entries.find((e) => e.tag === "0014_invite_kind")?.idx).toBe(14);
  });

  it("the enum matches the app's list", () => {
    expect(migration).toContain(`ENUM(${PHOTO_SOURCES.map((s) => `'${s}'`).join(", ")})`);
  });

  it("adds a nullable source and backfills only the unambiguous rows", async () => {
    await inRolledBackTx(async (tx) => {
      await tx.execute(sql`alter table photos drop column source`);
      await tx.execute(sql`drop type photo_source`);

      const run = randomUUID().slice(0, 8);
      const staffId = `mig-staff-${run}`;
      await tx.execute(sql`insert into staff_users (id, name, email) values (${staffId}, 'Mig', ${`${staffId}@example.test`})`);
      const [dest] = (await tx.execute(sql`
        insert into destinations (slug, name, kind, province, island_group, center)
        values (${`mig-${run}`}, 'Mig', 'area', 'T', 'Luzon', ST_SetSRID(ST_MakePoint(121, 14), 4326)) returning id`)) as unknown as { id: string }[];
      const [cat] = (await tx.execute(sql`insert into categories (slug, name, plural) values (${`mig-cat-${run}`}, 'Mig', 'Migs') returning id`)) as unknown as { id: string }[];
      const [place] = (await tx.execute(sql`
        insert into places (slug, destination_id, category_id, name, name_normalized, location)
        values ('mig-place', ${dest.id}, ${cat.id}, 'Mig Place', 'mig place', ST_SetSRID(ST_MakePoint(121, 14), 4326)) returning id`)) as unknown as { id: string }[];
      const [guest] = (await tx.execute(sql`insert into guests default values returning id`)) as unknown as { id: string }[];

      const rows: Record<string, { credit: string; url: string | null; staff: boolean }> = {
        fbStaff: { credit: "Facebook Page", url: null, staff: true },
        fbOddCase: { credit: "  facebook page ", url: "https://facebook.com/p/1", staff: true },
        fbGuest: { credit: "Facebook Page", url: null, staff: false },
        ours: { credit: "", url: null, staff: true },
        oursBlankUrl: { credit: "  ", url: "", staff: true },
        credited: { credit: "Juan", url: null, staff: true },
        linked: { credit: "", url: "https://example.com/post", staff: true },
        guest: { credit: "", url: null, staff: false },
      };
      const ids: Record<string, string> = {};
      for (const [key, r] of Object.entries(rows)) {
        const id = randomUUID();
        ids[key] = id;
        await tx.execute(sql`
          insert into photos (id, place_id, storage_key, credit, source_url, submitted_by_staff_id, submitted_by_guest_id, rights_confirmed_at)
          values (${id}, ${place.id}, ${`originals/${place.id}/${id}`}, ${r.credit}, ${r.url}, ${r.staff ? staffId : null}, ${r.staff ? null : guest.id}, now())`);
      }

      for (const s of statements) await tx.execute(sql.raw(s));

      const after = (await tx.execute(sql`select id, source, credit, source_url from photos where place_id = ${place.id}`)) as unknown as { id: string; source: string | null; credit: string; source_url: string | null }[];
      const sourceOf = Object.fromEntries(Object.entries(ids).map(([k, id]) => [k, after.find((a) => a.id === id)!.source]));
      expect(sourceOf).toEqual({
        fbStaff: "facebook",
        fbOddCase: "facebook",
        fbGuest: "facebook",
        ours: "own_photo",
        oursBlankUrl: "own_photo",
        credited: null,
        linked: null,
        guest: null,
      });
      // Only the source is written: credits and links are untouched.
      expect(after.find((a) => a.id === ids.fbStaff)).toMatchObject({ credit: "Facebook Page", source_url: null });
      expect(after.find((a) => a.id === ids.fbOddCase)).toMatchObject({ credit: "  facebook page ", source_url: "https://facebook.com/p/1" });

      const [col] = (await tx.execute(sql`
        select is_nullable, udt_name from information_schema.columns where table_name = 'photos' and column_name = 'source'`)) as unknown as { is_nullable: string; udt_name: string }[];
      expect(col).toEqual({ is_nullable: "YES", udt_name: "photo_source" });
    });
  });
});
