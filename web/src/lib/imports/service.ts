import "server-only";
import { and, eq, inArray, sql } from "drizzle-orm";
import { z, type ZodError } from "zod";
import { db } from "@/db";
import { categories, destinations, places, sourceImports, type MatchCandidate } from "@/db/schema";
import { writeAudit } from "../audit";
import { findMatches } from "../places";
import { can, canAnywhere, type StaffActor } from "../permissions";
import { insertImportSubmission, type NewPlacePayload } from "../submissions";
import { ImportDuplicateUrlError, ImportForbiddenError, ImportValidationError } from "./errors";
import { MAX_PLACES_PER_IMPORT, checkIdentifiers, importPlaceSchema, linksFor, urlSchema, type ImportPlaceData, type ImportPlaceInput } from "./schemas";
import type { ImportPlatform } from "./url";

export type CreateImportInput = {
  /** The link to the public post staff read. Kept for staff reference only; never fetched. */
  url: string;
  places: ImportPlaceInput[];
  /** Add places to an import of the same post that already exists instead of refusing. */
  allowDuplicateUrl?: boolean;
};

export type CreateImportResult = { importId: string; submissionIds: string[]; platform: ImportPlatform; reusedImport: boolean };

function collect(error: ZodError, prefix: string, into: Record<string, string>) {
  for (const issue of error.issues) into[`${prefix}${String(issue.path[0] ?? "form")}`] ??= issue.message;
}

/**
 * Staff turn a public post they read into candidate places for the review queue.
 *
 * Only place facts are stored: `source_imports` keeps the platform and the cleaned post URL; `raw_text` and
 * `raw_media` stay empty on purpose (posts carry other people's words, faces and photos: privacy law and
 * copyright). Each place becomes a pending `new_place` submission (origin "import") with likely duplicates.
 * Nothing is fetched from the link. Validation, authorisation and duplicate lookup run before anything is written.
 */
export async function createImport(staff: StaffActor, input: CreateImportInput): Promise<CreateImportResult> {
  if (!canAnywhere(staff, "import.create")) throw new ImportForbiddenError();

  const fieldErrors: Record<string, string> = {};
  const urlResult = urlSchema.safeParse(input.url);
  if (!urlResult.success) fieldErrors.url = urlResult.error.issues[0].message;
  if (!input.places.length) fieldErrors.places = "Add at least one place from the post.";
  if (input.places.length > MAX_PLACES_PER_IMPORT) fieldErrors.places = `Add up to ${MAX_PLACES_PER_IMPORT} places per post.`;

  const parsed: { data: ImportPlaceData; identifiers: ReturnType<typeof checkIdentifiers>["identifiers"] }[] = [];
  input.places.slice(0, MAX_PLACES_PER_IMPORT).forEach((raw, i) => {
    const result = importPlaceSchema.safeParse(raw);
    const prefix = `places.${i}.`;
    if (!result.success) return collect(result.error, prefix, fieldErrors);
    const { identifiers, errors } = checkIdentifiers(result.data);
    for (const [k, v] of Object.entries(errors)) fieldErrors[`${prefix}${k}`] = v;
    parsed.push({ data: result.data, identifiers });
  });
  if (Object.keys(fieldErrors).length) throw new ImportValidationError(Object.values(fieldErrors)[0], fieldErrors);
  const post = urlResult.data!;

  for (const { data } of parsed) if (!can(staff, "import.create", { destinationId: data.destinationId })) throw new ImportForbiddenError();

  const destinationIds = [...new Set(parsed.map((p) => p.data.destinationId))];
  const categoryIds = [...new Set(parsed.map((p) => p.data.categoryId))];
  const [activeDestinations, knownCategories] = await Promise.all([
    db.select({ id: destinations.id }).from(destinations).where(and(inArray(destinations.id, destinationIds), eq(destinations.isActive, true))),
    db.select({ id: categories.id }).from(categories).where(inArray(categories.id, categoryIds)),
  ]);
  parsed.forEach(({ data }, i) => {
    if (!activeDestinations.some((d) => d.id === data.destinationId)) fieldErrors[`places.${i}.destinationId`] = "Pick a destination.";
    if (!knownCategories.some((c) => c.id === data.categoryId)) fieldErrors[`places.${i}.categoryId`] = "Pick a category.";
  });
  if (Object.keys(fieldErrors).length) throw new ImportValidationError(Object.values(fieldErrors)[0], fieldErrors);

  const prepared = await Promise.all(
    parsed.map(async ({ data, identifiers }) => {
      const matches = await findMatches({ name: data.name, lat: data.pin.lat, lng: data.pin.lng, address: data.address, destinationId: data.destinationId, identifiers });
      const matchCandidates: MatchCandidate[] = matches.map((m) => ({ placeId: m.place.id, score: m.score, reasons: m.reasons }));
      const payload: NewPlacePayload = {
        name: data.name,
        destinationId: data.destinationId,
        categoryId: data.categoryId,
        lat: data.pin.lat,
        lng: data.pin.lng,
        area: data.area,
        address: data.address,
        description: data.description,
        why: "",
        links: linksFor(identifiers),
        ...(data.hours ? { hours: data.hours } : {}),
        ...(data.phone ? { phone: data.phone } : {}),
        ...(data.website ? { website: data.website } : {}),
      };
      return { payload, matchCandidates };
    }),
  );

  return db.transaction(async (tx) => {
    // Two staff pasting the same post at once must not both create the import row (there is no unique index on the URL).
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`import:${post.url}`}))`);
    const [existing] = await tx.select({ id: sourceImports.id }).from(sourceImports).where(eq(sourceImports.url, post.url)).limit(1);
    if (existing && !input.allowDuplicateUrl) throw new ImportDuplicateUrlError(existing.id);

    let importId = existing?.id;
    if (!importId) {
      [{ id: importId }] = await tx.insert(sourceImports).values({ platform: post.platform, url: post.url, createdById: staff.id }).returning({ id: sourceImports.id });
      await writeAudit(tx, { actor: { type: "staff", id: staff.id }, action: "import.create", entityType: "source_import", entityId: importId, after: { platform: post.platform, places: prepared.length } });
    }
    const submissionIds: string[] = [];
    for (const { payload, matchCandidates } of prepared) {
      submissionIds.push((await insertImportSubmission(tx, staff.id, importId, payload, matchCandidates)).id);
    }
    return { importId, submissionIds, platform: post.platform, reusedImport: Boolean(existing) };
  });
}

/**
 * Staff added a place by hand after reading a public page or post: keep that link for reference.
 * Records a `source_imports` row (reused when the same link is already kept) and an audit entry that names the place.
 * The place must exist and the staff member must hold `import.create` for its destination. Returns null when the link
 * is blank or not a web link. Nothing is fetched.
 */
export async function recordPlaceSource(staff: StaffActor, input: { url: string; placeId: string }): Promise<{ importId: string; platform: ImportPlatform } | null> {
  if (!canAnywhere(staff, "import.create")) throw new ImportForbiddenError();
  // The place must exist and be in a destination this staff member may import into; the audit entry names it.
  const [place] = z.uuid().safeParse(input.placeId).success
    ? await db.select({ destinationId: places.destinationId }).from(places).where(eq(places.id, input.placeId)).limit(1)
    : [];
  if (!place) throw new ImportValidationError("That place doesn't exist.", { placeId: "That place doesn't exist." });
  if (!can(staff, "import.create", { destinationId: place.destinationId })) throw new ImportForbiddenError();
  const parsed = urlSchema.safeParse(input.url);
  if (!parsed.success) return null;
  const post = parsed.data;
  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`import:${post.url}`}))`);
    const [existing] = await tx.select({ id: sourceImports.id }).from(sourceImports).where(eq(sourceImports.url, post.url)).limit(1);
    let importId = existing?.id;
    if (!importId) {
      [{ id: importId }] = await tx.insert(sourceImports).values({ platform: post.platform, url: post.url, createdById: staff.id }).returning({ id: sourceImports.id });
    }
    await writeAudit(tx, { actor: { type: "staff", id: staff.id }, action: "import.place_source", entityType: "source_import", entityId: importId, after: { platform: post.platform, placeId: input.placeId } });
    return { importId, platform: post.platform };
  });
}
