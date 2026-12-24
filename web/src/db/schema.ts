/**
 * Database schema (Drizzle). One file, owned centrally: change it, then `npm run db:generate`.
 * Extensions (postgis, pg_trgm, unaccent) come from migration 0000.
 *
 * Auth tables follow better-auth's model names (user, session, account, verification); only staff
 * sign in. Visitors are anonymous `guests`.
 */
import { sql } from "drizzle-orm";
import {
  boolean,
  geometry,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  type AnyPgColumn,
} from "drizzle-orm/pg-core";

const timestamps = {
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
};

/** A WGS84 point; read as { x: lng, y: lat }. Distance queries cast to geography. */
const point = (name: string) => geometry(name, { type: "point", mode: "xy", srid: 4326 });

// ---------------------------------------------------------------- enums

export const staffRole = pgEnum("staff_role", ["admin", "moderator"]);
export const staffStatus = pgEnum("staff_status", ["invited", "active", "disabled"]);
export const destinationKind = pgEnum("destination_kind", ["city", "municipality", "island", "area"]);
export const islandGroup = pgEnum("island_group", ["Luzon", "Visayas", "Mindanao"]);
export const placeStatus = pgEnum("place_status", ["pending", "approved", "rejected", "hidden", "merged"]);
export const photoStatus = pgEnum("photo_status", ["pending", "approved", "rejected"]);
export const identifierKind = pgEnum("identifier_kind", [
  "google_place_id",
  "facebook_url",
  "instagram_handle",
  "threads_handle",
  "website_domain",
  "phone",
]);
export const submissionKind = pgEnum("submission_kind", ["new_place", "edit", "photo", "report"]);
export const submissionOrigin = pgEnum("submission_origin", ["staff", "community", "import"]);
export const submissionStatus = pgEnum("submission_status", ["pending", "approved", "rejected", "merged"]);
export const importPlatform = pgEnum("import_platform", ["facebook", "instagram", "threads", "other"]);
export const actorType = pgEnum("actor_type", ["staff", "guest", "system"]);

// ---------------------------------------------------------------- staff + auth (better-auth)

export const user = pgTable("staff_users", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text("image"),
  role: staffRole("role").notNull().default("moderator"),
  status: staffStatus("status").notNull().default("invited"),
  invitedById: text("invited_by_id").references((): AnyPgColumn => user.id, { onDelete: "set null" }),
  ...timestamps,
});

export const session = pgTable(
  "staff_sessions",
  {
    id: text("id").primaryKey(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    token: text("token").notNull().unique(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    ...timestamps,
  },
  (t) => [index("staff_sessions_user_idx").on(t.userId)],
);

export const account = pgTable(
  "staff_accounts",
  {
    id: text("id").primaryKey(),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: timestamp("access_token_expires_at", { withTimezone: true }),
    refreshTokenExpiresAt: timestamp("refresh_token_expires_at", { withTimezone: true }),
    scope: text("scope"),
    password: text("password"),
    ...timestamps,
  },
  (t) => [index("staff_accounts_user_idx").on(t.userId)],
);

export const verification = pgTable(
  "auth_verifications",
  {
    id: text("id").primaryKey(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    ...timestamps,
  },
  (t) => [index("auth_verifications_identifier_idx").on(t.identifier)],
);

// ---------------------------------------------------------------- destinations + categories

export const destinations = pgTable("destinations", {
  id: uuid("id").primaryKey().defaultRandom(),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  kind: destinationKind("kind").notNull(),
  province: text("province").notNull(),
  islandGroup: islandGroup("island_group").notNull(),
  country: text("country").notNull().default("PH"),
  center: point("center").notNull(),
  tagline: text("tagline").notNull().default(""),
  isActive: boolean("is_active").notNull().default(false),
  sortOrder: integer("sort_order").notNull().default(0),
  ...timestamps,
});

/** Empty for a staff member = they can work on every destination (the default for now). */
export const staffScopes = pgTable(
  "staff_scopes",
  {
    staffId: text("staff_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    destinationId: uuid("destination_id")
      .notNull()
      .references(() => destinations.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.staffId, t.destinationId] })],
);

export const categories = pgTable("categories", {
  id: uuid("id").primaryKey().defaultRandom(),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  plural: text("plural").notNull(),
  icon: text("icon").notNull().default(""),
  sortOrder: integer("sort_order").notNull().default(0),
  ...timestamps,
});

// ---------------------------------------------------------------- places + identity

export const places = pgTable(
  "places",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    slug: text("slug").notNull(),
    destinationId: uuid("destination_id")
      .notNull()
      .references(() => destinations.id),
    categoryId: uuid("category_id")
      .notNull()
      .references(() => categories.id),
    name: text("name").notNull(),
    /** Lowercased, accents and filler words removed; what fuzzy matching compares. */
    nameNormalized: text("name_normalized").notNull(),
    description: text("description").notNull().default(""),
    area: text("area").notNull().default(""),
    address: text("address").notNull().default(""),
    addressNormalized: text("address_normalized").notNull().default(""),
    location: point("location").notNull(),
    phone: text("phone"),
    website: text("website"),
    hours: text("hours"),
    tip: text("tip"),
    isHiddenGem: boolean("is_hidden_gem").notNull().default(false),
    isCommunityPick: boolean("is_community_pick").notNull().default(false),
    status: placeStatus("status").notNull().default("pending"),
    mergedIntoId: uuid("merged_into_id").references((): AnyPgColumn => places.id),
    createdById: text("created_by_id").references(() => user.id, { onDelete: "set null" }),
    publishedAt: timestamp("published_at", { withTimezone: true }),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("places_destination_slug_key").on(t.destinationId, t.slug),
    index("places_destination_status_idx").on(t.destinationId, t.status),
    index("places_location_gist").using("gist", t.location),
    index("places_name_trgm").using("gin", sql`${t.nameNormalized} gin_trgm_ops`),
  ],
);

/** Old slugs keep working after a rename or merge. */
export const slugRedirects = pgTable(
  "slug_redirects",
  {
    destinationId: uuid("destination_id")
      .notNull()
      .references(() => destinations.id),
    oldSlug: text("old_slug").notNull(),
    placeId: uuid("place_id")
      .notNull()
      .references(() => places.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.destinationId, t.oldSlug] })],
);

/** Strong identity signals. An exact (kind, value) hit means "same place". */
export const placeIdentifiers = pgTable(
  "place_identifiers",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    placeId: uuid("place_id")
      .notNull()
      .references(() => places.id, { onDelete: "cascade" }),
    kind: identifierKind("kind").notNull(),
    valueNormalized: text("value_normalized").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("place_identifiers_kind_value_key").on(t.kind, t.valueNormalized), index("place_identifiers_place_idx").on(t.placeId)],
);

// ---------------------------------------------------------------- guests, photos, plans

export const guests = pgTable("guests", {
  id: uuid("id").primaryKey().defaultRandom(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).notNull().defaultNow(),
});

export type PhotoVariant = { width: number; height: number; key: string };

export const photos = pgTable(
  "photos",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    placeId: uuid("place_id")
      .notNull()
      .references(() => places.id, { onDelete: "cascade" }),
    /** Original upload in object storage. */
    storageKey: text("storage_key").notNull(),
    /** Resized WebP variants, filled in by the processing job. */
    variants: jsonb("variants").$type<PhotoVariant[]>().notNull().default([]),
    width: integer("width"),
    height: integer("height"),
    blurhash: text("blurhash"),
    status: photoStatus("status").notNull().default("pending"),
    isCover: boolean("is_cover").notNull().default(false),
    sortOrder: integer("sort_order").notNull().default(0),
    caption: text("caption").notNull().default(""),
    credit: text("credit").notNull().default(""),
    sourceUrl: text("source_url"),
    submittedByGuestId: uuid("submitted_by_guest_id").references(() => guests.id, { onDelete: "set null" }),
    submittedByStaffId: text("submitted_by_staff_id").references(() => user.id, { onDelete: "set null" }),
    /** "I took this photo, or I have the owner's permission" — required for every upload. */
    rightsConfirmedAt: timestamp("rights_confirmed_at", { withTimezone: true }).notNull(),
    processedAt: timestamp("processed_at", { withTimezone: true }),
    ...timestamps,
  },
  (t) => [
    index("photos_place_status_idx").on(t.placeId, t.status),
    // At most one cover photo per place.
    uniqueIndex("photos_one_cover_per_place").on(t.placeId).where(sql`${t.isCover}`),
  ],
);

export const plans = pgTable("plans", {
  id: uuid("id").primaryKey().defaultRandom(),
  guestId: uuid("guest_id")
    .notNull()
    .references(() => guests.id, { onDelete: "cascade" }),
  destinationId: uuid("destination_id").references(() => destinations.id, { onDelete: "set null" }),
  name: text("name").notNull(),
  shareToken: text("share_token").notNull().unique(),
  ...timestamps,
});

export const planItems = pgTable(
  "plan_items",
  {
    planId: uuid("plan_id")
      .notNull()
      .references(() => plans.id, { onDelete: "cascade" }),
    placeId: uuid("place_id")
      .notNull()
      .references(() => places.id, { onDelete: "cascade" }),
    position: integer("position").notNull(),
    note: text("note"),
  },
  (t) => [primaryKey({ columns: [t.planId, t.placeId] })],
);

// ---------------------------------------------------------------- intake: imports, submissions, audit

export const sourceImports = pgTable("source_imports", {
  id: uuid("id").primaryKey().defaultRandom(),
  platform: importPlatform("platform").notNull(),
  url: text("url").notNull(),
  rawText: text("raw_text").notNull().default(""),
  rawMedia: jsonb("raw_media").$type<string[]>().notNull().default([]),
  createdById: text("created_by_id").references(() => user.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export type MatchCandidate = { placeId: string; score: number; reasons: string[] };

/** Every way content enters the system (staff, community, import) lands here for review. */
export const submissions = pgTable(
  "submissions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    kind: submissionKind("kind").notNull(),
    origin: submissionOrigin("origin").notNull(),
    placeId: uuid("place_id").references(() => places.id, { onDelete: "cascade" }),
    payload: jsonb("payload").$type<Record<string, unknown>>().notNull(),
    guestId: uuid("guest_id").references(() => guests.id, { onDelete: "set null" }),
    staffId: text("staff_id").references(() => user.id, { onDelete: "set null" }),
    sourceImportId: uuid("source_import_id").references(() => sourceImports.id, { onDelete: "set null" }),
    matchCandidates: jsonb("match_candidates").$type<MatchCandidate[]>().notNull().default([]),
    status: submissionStatus("status").notNull().default("pending"),
    reviewedById: text("reviewed_by_id").references(() => user.id, { onDelete: "set null" }),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    decisionNote: text("decision_note"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("submissions_status_created_idx").on(t.status, t.createdAt)],
);

export const auditLog = pgTable(
  "audit_log",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    actorType: actorType("actor_type").notNull(),
    actorId: text("actor_id"),
    action: text("action").notNull(),
    entityType: text("entity_type").notNull(),
    entityId: text("entity_id").notNull(),
    before: jsonb("before"),
    after: jsonb("after"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("audit_log_entity_idx").on(t.entityType, t.entityId)],
);
