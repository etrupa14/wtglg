/**
 * Save the places you added to a file, and load them back after a wipe or into a fresh database.
 *
 *   npm run db:places:save   -> writes data/places.json (approved, draft and hidden places; not rejected or merged)
 *   npm run db:places:load   -> inserts places from data/places.json that aren't in the database yet
 *
 * Places are matched to cities and categories by slug, so run `npm run db:seed` first.
 * Loading never overwrites: a place is skipped when its city+slug, or any of its links (Facebook page,
 * phone, website…), already exists. Photos are not included (they live in storage, not the database).
 * Tags are saved as slugs; on load, a tag is added when it exists and applies to the place's category (its group, or a
 * group it is also in, shows for that category). Others are skipped and listed. Slugs of the first tag list are mapped
 * (community → local-favourite, commercial → chain; small is gone). Places saved under a category retired on 2026-12-26
 * (café, bar, beach, ...) load into Food, as migration 0010 did with the database.
 * The neighbourhood ("Buting") is saved by name with its other names; on load it's matched in the city by name or
 * alias, or created.
 * "Author verified" is saved as its date and the verifier's email; on load the verifier is the staff member with that
 * email, or none (the date is kept either way).
 * Optional: a different file as the last argument, e.g. `npm run db:places:load -- data/old.json`.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { sql } from "drizzle-orm";
import { client, db } from "./connect";
import { legacyCategories, legacyTags } from "./reference-data";

const FILE = process.argv[3] ?? "data/places.json";

type SavedPlace = {
  destination: string; category: string; slug: string; name: string; nameNormalized: string;
  description: string; area: string; address: string; addressNormalized: string; lat: number; lng: number;
  phone: string | null; website: string | null; hours: string | null; tip: string | null;
  isHiddenGem: boolean; isCommunityPick: boolean; status: "pending" | "approved" | "hidden"; publishedAt: string | null;
  identifiers: { kind: string; value: string }[];
  /** Tag slugs. Absent in files saved before tags existed. */
  tags?: string[];
  /** Author verified: when, and the email of the staff member who verified (matched again on load). Absent in older files. */
  verifiedAt?: string | null;
  verifiedByEmail?: string | null;
  /** Neighbourhood name and aliases. Absent in older files (their `area` text is the neighbourhood then). */
  neighbourhood?: { name: string; aliases: string[] } | null;
};

const slugOf = (name: string) => name.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "area";

async function save() {
  const rows = await db.execute<SavedPlace & { id: string }>(sql`
    select p.id, d.slug as destination, c.slug as category, p.slug, p.name, p.name_normalized as "nameNormalized",
           p.description, p.area, p.address, p.address_normalized as "addressNormalized",
           st_y(p.location) as lat, st_x(p.location) as lng, p.phone, p.website, p.hours, p.tip,
           p.is_hidden_gem as "isHiddenGem", p.is_community_pick as "isCommunityPick", p.status,
           p.published_at as "publishedAt", p.verified_at as "verifiedAt",
           (select u.email from staff_users u where u.id = p.verified_by) as "verifiedByEmail",
           (select json_build_object('name', n.name, 'aliases', n.aliases) from neighbourhoods n where n.id = p.neighbourhood_id) as neighbourhood,
           coalesce((select json_agg(json_build_object('kind', i.kind, 'value', i.value_normalized) order by i.kind, i.value_normalized)
                     from place_identifiers i where i.place_id = p.id), '[]'::json) as identifiers,
           coalesce((select json_agg(t.slug order by g.sort_order, t.sort_order, t.slug)
                     from place_tags pt join tags t on t.id = pt.tag_id join tag_groups g on g.id = t.group_id
                     where pt.place_id = p.id), '[]'::json) as tags
    from places p join destinations d on d.id = p.destination_id join categories c on c.id = p.category_id
    where p.status in ('pending', 'approved', 'hidden') and p.merged_into_id is null
    order by d.sort_order, p.name`);
  const places = rows.map(({ id, ...p }) => (void id, { ...p, publishedAt: p.publishedAt ? new Date(p.publishedAt).toISOString() : null, verifiedAt: p.verifiedAt ? new Date(p.verifiedAt).toISOString() : null }));
  mkdirSync(dirname(FILE), { recursive: true });
  writeFileSync(FILE, JSON.stringify({ version: 1, savedAt: new Date().toISOString(), places }, null, 2) + "\n");
  console.log(`Saved ${places.length} place(s) to ${FILE}`);
}

async function load() {
  const file = JSON.parse(readFileSync(FILE, "utf8")) as { version: number; places: SavedPlace[] };
  if (file.version !== 1 || !Array.isArray(file.places)) throw new Error(`${FILE} is not a places file.`);
  const result = { added: 0, alreadyThere: 0, missingCityOrCategory: [] as string[], unknownTags: new Set<string>() };
  await db.transaction(async (tx) => {
    for (const entry of file.places) {
      const p = { ...entry, category: legacyCategories.remap[entry.category] ?? entry.category };
      const [ref] = await tx.execute<{ destination_id: string | null; category_id: string | null }>(sql`
        select (select id from destinations where slug = ${p.destination}) as destination_id,
               (select id from categories where slug = ${p.category}) as category_id`);
      if (!ref.destination_id || !ref.category_id) { result.missingCityOrCategory.push(`${p.name} (${p.destination}/${p.category})`); continue; }
      const [clash] = await tx.execute<{ n: number }>(sql`
        select count(*)::int as n from (
          select 1 from places where destination_id = ${ref.destination_id} and slug = ${p.slug}
          union all
          select 1 from place_identifiers i
          join jsonb_to_recordset(${JSON.stringify(p.identifiers)}::jsonb) as x(kind text, value text)
            on i.kind::text = x.kind and i.value_normalized = x.value
        ) c`);
      if (clash.n > 0) { result.alreadyThere++; continue; }
      // The neighbourhood: by name or alias in the city, else created (slug kept clear of places and other neighbourhoods).
      const hoodName = (p.neighbourhood?.name ?? p.area ?? "").trim();
      let neighbourhoodId: string | null = null;
      if (hoodName) {
        const [hit] = await tx.execute<{ id: string }>(sql`
          select id from neighbourhoods where destination_id = ${ref.destination_id}
            and (lower(name) = lower(${hoodName}) or lower(${hoodName}) = any(select lower(a) from unnest(aliases) a)) limit 1`);
        if (hit) neighbourhoodId = hit.id;
        else {
          let slug = slugOf(hoodName);
          for (let n = 2; ; n++) {
            const [taken] = await tx.execute<{ n: number }>(sql`
              select count(*)::int as n from (select 1 from neighbourhoods where destination_id = ${ref.destination_id} and slug = ${slug}
                union all select 1 from places where destination_id = ${ref.destination_id} and slug = ${slug}) t`);
            if (!taken.n) break;
            slug = `${slugOf(hoodName)}-${n}`;
          }
          const [created] = await tx.execute<{ id: string }>(sql`
            insert into neighbourhoods (destination_id, name, slug, aliases)
            values (${ref.destination_id}, ${hoodName}, ${slug}, ${p.neighbourhood?.aliases ?? []}::text[]) returning id`);
          neighbourhoodId = created.id;
        }
      }
      const [row] = await tx.execute<{ id: string }>(sql`
        insert into places (destination_id, category_id, slug, name, name_normalized, description, area, neighbourhood_id, address, address_normalized,
                            location, phone, website, hours, tip, is_hidden_gem, is_community_pick, status, published_at,
                            verified_at, verified_by)
        values (${ref.destination_id}, ${ref.category_id}, ${p.slug}, ${p.name}, ${p.nameNormalized}, ${p.description}, ${neighbourhoodId ? "" : p.area}, ${neighbourhoodId},
                ${p.address}, ${p.addressNormalized}, st_setsrid(st_makepoint(${p.lng}, ${p.lat}), 4326), ${p.phone}, ${p.website},
                ${p.hours}, ${p.tip}, ${p.isHiddenGem}, ${p.isCommunityPick}, ${p.status}, ${p.publishedAt},
                ${p.verifiedAt ?? null}, (select id from staff_users where ${p.verifiedAt ?? null}::timestamptz is not null and lower(email) = lower(${p.verifiedByEmail ?? ""})))
        returning id`);
      for (const i of p.identifiers) {
        await tx.execute(sql`insert into place_identifiers (place_id, kind, value_normalized) values (${row.id}, ${i.kind}::identifier_kind, ${i.value})`);
      }
      for (const saved of p.tags ?? []) {
        const slug = legacyTags.remap[saved] ?? saved;
        const added = await tx.execute(sql`
          insert into place_tags (place_id, tag_id)
          select ${row.id}, t.id from tags t
          where t.slug = ${slug} and exists (
            select 1 from tag_groups g
            where (g.id = t.group_id or g.id = any(t.also_in_group_ids))
              and (cardinality(g.category_ids) = 0 or ${ref.category_id}::uuid = any(g.category_ids)))
          on conflict do nothing returning tag_id`);
        if (added.length === 0) result.unknownTags.add(saved);
      }
      result.added++;
    }
  });
  console.log(`Loaded from ${FILE}: ${result.added} added, ${result.alreadyThere} already there.`);
  if (result.unknownTags.size) console.log(`Tags left off (not in the database, or not for that category; run npm run db:seed first): ${[...result.unknownTags].join(", ")}`);
  if (result.missingCityOrCategory.length) console.log(`Skipped (city or category missing; run npm run db:seed first):\n  ${result.missingCityOrCategory.join("\n  ")}`);
}

const command = process.argv[2];
(command === "save" ? save() : command === "load" ? load() : Promise.reject(new Error("Use: save | load")))
  .then(() => client.end())
  .catch(async (e) => { console.error(e instanceof Error ? e.message : e); await client.end(); process.exit(1); });
