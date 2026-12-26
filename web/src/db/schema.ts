/**
 * Database schema (Drizzle). One file, owned centrally: change it, then `npm run db:generate`.
 * Extensions (postgis, pg_trgm, unaccent) come from migration 0000.
 *
 * Auth tables follow better-auth's model names (user, session, account, verification); only staff
 * sign in. Visitors are anonymous `guests`.
 */
import { sql } from "drizzle-orm";
import { PHOTO_SOURCES } from "../lib/photos/source";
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

export const staffRole = pgEnum("staff_role", ["admin", "moderator", "collaborator"]);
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
export const submissionOrigin = pgEnum("submission_origin", ["staff", "community", "import", "business"]);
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

// ---------------------------------------------------------------- neighbourhoods

/**
 * What locals call part of a city: a collective term, not an address. Can be one barangay or a known area that
 * spans several (Buting, Kapitolyo, Poblacion, BGC). `aliases` are other names people use ("Kap"); the public suggest
 * form and imports match on the name or an alias. The slug shares the `/<city>/<x>` namespace with place slugs and
 * topic slugs (see src/lib/slugs.ts), so it is unique among all three within a city.
 */
export const neighbourhoods = pgTable(
  "neighbourhoods",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    destinationId: uuid("destination_id")
      .notNull()
      .references(() => destinations.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    slug: text("slug").notNull(),
    aliases: text("aliases").array().notNull().default(sql`'{}'::text[]`),
    ...timestamps,
  },
  (t) => [uniqueIndex("neighbourhoods_destination_slug_key").on(t.destinationId, t.slug)],
);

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
    /**
     * Legacy free-text area, kept as a fallback only: community suggestions and imports whose area text matched no
     * neighbourhood land here until staff pick one. Shown only when `neighbourhood_id` is null.
     */
    area: text("area").notNull().default(""),
    /** The neighbourhood locals would name ("Buting"); null = not set yet. Never part of the URL. */
    neighbourhoodId: uuid("neighbourhood_id").references((): AnyPgColumn => neighbourhoods.id, { onDelete: "set null" }),
    address: text("address").notNull().default(""),
    addressNormalized: text("address_normalized").notNull().default(""),
    location: point("location").notNull(),
    phone: text("phone"),
    website: text("website"),
    hours: text("hours"),
    tip: text("tip"),
    isHiddenGem: boolean("is_hidden_gem").notNull().default(false),
    isCommunityPick: boolean("is_community_pick").notNull().default(false),
    /** "Author verified": a staff member has been to the place and checked the details. Null = not verified. */
    verifiedAt: timestamp("verified_at", { withTimezone: true }),
    /** Who verified it; null after they leave, or for a verification loaded from a backup with no matching staff. */
    verifiedById: text("verified_by").references(() => user.id, { onDelete: "set null" }),
    /**
     * "Owner verified": the business approved this page through its private preview link ("Ask the business").
     * Cleared when the business later declines, an unlisting request from the owner is accepted, or staff with
     * place.approve remove it. Null = not owner verified.
     */
    ownerVerifiedAt: timestamp("owner_verified_at", { withTimezone: true }),
    /** The invite whose approval verified it (the proof: who answered, when). Null once that invite is gone. */
    ownerVerifiedInviteId: uuid("owner_verified_invite_id").references((): AnyPgColumn => businessInvites.id, { onDelete: "set null" }),
    status: placeStatus("status").notNull().default("pending"),
    mergedIntoId: uuid("merged_into_id").references((): AnyPgColumn => places.id),
    createdById: text("created_by_id").references(() => user.id, { onDelete: "set null" }),
    publishedAt: timestamp("published_at", { withTimezone: true }),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("places_destination_slug_key").on(t.destinationId, t.slug),
    index("places_destination_status_idx").on(t.destinationId, t.status),
    index("places_neighbourhood_idx").on(t.neighbourhoodId),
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

// ---------------------------------------------------------------- tags

/**
 * Headings tags are picked under (Good for, Vibe, Practical, Price, Coffee & craft, ...). A group shows for every
 * category, or only for the categories in `categoryIds` (Coffee & craft: Café). `single` = pick at most one (Price).
 */
export const tagGroups = pgTable("tag_groups", {
  id: uuid("id").primaryKey().defaultRandom(),
  slug: text("slug").notNull().unique(),
  label: text("label").notNull(),
  sortOrder: integer("sort_order").notNull().default(0),
  /** Pick one (a segmented control): at most one of its tags per place. */
  single: boolean("single").notNull().default(false),
  /** Categories the group applies to; empty = every category. No FK (array). */
  categoryIds: uuid("category_ids").array().notNull().default(sql`'{}'::uuid[]`),
  ...timestamps,
});

/**
 * Staff-picked facts about a place (Good for: date night; Vibe: intimate; Coffee & craft: specialty coffee, ...).
 * A curated vocabulary seeded by slug (`npm run db:seed`) and managed in Settings → Tags; used for public filter
 * chips and, later, search/RAG. The slug never changes; the label can.
 */
export const tags = pgTable(
  "tags",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    slug: text("slug").notNull().unique(),
    label: text("label").notNull(),
    /** The group the chip is shown under. */
    groupId: uuid("group_id")
      .notNull()
      .references(() => tagGroups.id),
    /**
     * Other groups the same tag also shows under (e.g. "Chain" lives in Coffee & craft and also shows in Kitchen),
     * so one tag can apply to several categories without being duplicated.
     */
    alsoInGroupIds: uuid("also_in_group_ids").array().notNull().default(sql`'{}'::uuid[]`),
    sortOrder: integer("sort_order").notNull().default(0),
    /**
     * Key of a lucide icon in the tag icon registry (src/lib/tag-icons.ts), shown before the label. Null = never set
     * (the seed fills the default); "" = an admin chose "No icon" (the seed leaves it alone).
     */
    icon: text("icon"),
    /** Retired tags are hidden from the editor and visitors; places keep them (history, reactivation). */
    active: boolean("active").notNull().default(true),
    ...timestamps,
  },
  (t) => [index("tags_group_idx").on(t.groupId)],
);

export const placeTags = pgTable(
  "place_tags",
  {
    placeId: uuid("place_id")
      .notNull()
      .references(() => places.id, { onDelete: "cascade" }),
    tagId: uuid("tag_id")
      .notNull()
      .references(() => tags.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.placeId, t.tagId] }), index("place_tags_tag_idx").on(t.tagId)],
);

// ---------------------------------------------------------------- guests, photos, plans

export const guests = pgTable("guests", {
  id: uuid("id").primaryKey().defaultRandom(),
  /** What the visitor asked to be called when suggesting a place. Not unique, not verified, shown to reviewers only. */
  nickname: text("nickname"),
  /** Left voluntarily after a suggestion so the team can reply. Not verified; goes away with the guest. */
  email: text("email"),
  /** Set when the person with this email was invited to the team: their approved suggestions become "their places". */
  staffId: text("staff_id").references(() => user.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).notNull().defaultNow(),
});

export type PhotoVariant = { width: number; height: number; key: string };

/**
 * Where a photo came from (set by staff at upload, editable later). Social and website photos are the business's own
 * shots that staff downloaded by hand; own_photo = "We took it"; owner_sent = "Owner sent it". Null for community
 * uploads and for older photos whose origin isn't clear. Drives the SEO photo rule (src/lib/seo/photo-rights.ts).
 */
export const photoSource = pgEnum("photo_source", PHOTO_SOURCES);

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
    source: photoSource("source"),
    submittedByGuestId: uuid("submitted_by_guest_id").references(() => guests.id, { onDelete: "set null" }),
    submittedByStaffId: text("submitted_by_staff_id").references(() => user.id, { onDelete: "set null" }),
    /** "I took this photo, or I have the owner's permission" — required for every upload. */
    rightsConfirmedAt: timestamp("rights_confirmed_at", { withTimezone: true }).notNull(),
    /** When the uploader confirmed the file arrived. Set once, atomically; a photo is never confirmed (or queued) twice. */
    confirmedAt: timestamp("confirmed_at", { withTimezone: true }),
    processedAt: timestamp("processed_at", { withTimezone: true }),
    /**
     * "Publish when ready": staff with photo.approve asked for this photo to be approved as soon as processing
     * finishes (by the job, as `submitted_by_staff_id`, through setPhotoStatus). Only ever set at request time
     * after a permission check; cleared by the first status change or by the job's attempt.
     */
    approveOnProcess: boolean("approve_on_process").notNull().default(false),
    /** When the private original of a rejected photo was deleted by the retention job (see lib/jobs/retention.ts). */
    originalPurgedAt: timestamp("original_purged_at", { withTimezone: true }),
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

// ---------------------------------------------------------------- business consent ("Ask the business")

/** "ask_first": the place isn't public yet, the business previews it privately. "published": it is already live. */
export const businessInviteKind = pgEnum("business_invite_kind", ["ask_first", "published"]);
export const businessInviteStatus = pgEnum("business_invite_status", ["sent", "opened", "approved", "changes_requested", "declined", "revoked", "expired"]);
export const businessResponderRole = pgEnum("business_responder_role", ["owner", "manager", "staff_of_business", "other"]);
export const businessInvitePhotoDecision = pgEnum("business_invite_photo_decision", ["pending", "approved", "declined"]);
/** Why we may show a photo. Kept apart from `photos` so each grant carries its proof (the invite) and time. */
export const photoPermissionKind = pgEnum("photo_permission", ["own_photo", "uploader_rights", "business_consent", "licensed"]);

/** Fields a business may ask us to change from its private preview. */
export type BusinessRequestedChanges = Partial<Record<"name" | "description" | "address" | "phone" | "website" | "hours" | "tip", string>>;

/**
 * A private preview link sent to a business to ask permission to list it. Only the SHA-256 of the
 * token is stored; the raw token exists once, in the link shown to staff. The row is the proof of the
 * business's answer (who, when, what they allowed).
 */
export const businessInvites = pgTable(
  "business_invites",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    placeId: uuid("place_id")
      .notNull()
      .references(() => places.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull().unique(),
    /** Last 4 characters of the token, so staff can tell links apart. */
    tokenHint: text("token_hint").notNull(),
    status: businessInviteStatus("status").notNull().default("sent"),
    kind: businessInviteKind("kind").notNull().default("ask_first"),
    autoPublish: boolean("auto_publish").notNull().default(true),
    createdById: text("created_by_id").references(() => user.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    openedAt: timestamp("opened_at", { withTimezone: true }),
    respondedAt: timestamp("responded_at", { withTimezone: true }),
    responderName: text("responder_name"),
    responderRole: businessResponderRole("responder_role"),
    responderContact: text("responder_contact"),
    responseNote: text("response_note"),
    requestedChanges: jsonb("requested_changes").$type<BusinessRequestedChanges>(),
    /** What staff still have to do after the answer (publish was blocked, photos not ready, declined...). Empty = nothing. */
    attention: jsonb("attention").$type<string[]>().notNull().default([]),
    /** The edit submission created from "Suggest changes". */
    submissionId: uuid("submission_id").references(() => submissions.id, { onDelete: "set null" }),
  },
  (t) => [
    index("business_invites_place_idx").on(t.placeId, t.createdAt),
    // At most one open (sent/opened) invite per place.
    uniqueIndex("business_invites_one_active_per_place").on(t.placeId).where(sql`${t.status} in ('sent', 'opened')`),
  ],
);

/** Photos included in an invite (picked by staff) or uploaded by the business, with the business's decision. */
export const businessInvitePhotos = pgTable(
  "business_invite_photos",
  {
    inviteId: uuid("invite_id")
      .notNull()
      .references(() => businessInvites.id, { onDelete: "cascade" }),
    photoId: uuid("photo_id")
      .notNull()
      .references(() => photos.id, { onDelete: "cascade" }),
    decision: businessInvitePhotoDecision("decision").notNull().default("pending"),
    /** True when the business uploaded it from the preview page. */
    uploadedByBusiness: boolean("uploaded_by_business").notNull().default(false),
  },
  (t) => [primaryKey({ columns: [t.inviteId, t.photoId] })],
);

/** The latest permission we hold to show a photo, with the invite that granted it when it came from the business. */
export const photoPermissions = pgTable("photo_permissions", {
  photoId: uuid("photo_id")
    .primaryKey()
    .references(() => photos.id, { onDelete: "cascade" }),
  permission: photoPermissionKind("permission").notNull(),
  inviteId: uuid("invite_id").references(() => businessInvites.id, { onDelete: "set null" }),
  grantedAt: timestamp("granted_at", { withTimezone: true }).notNull().defaultNow(),
});

// ---------------------------------------------------------------- SEO (computed by the seo.refresh job, see src/lib/seo)

export type SeoScoreItem = { key: string; label: string; points: number; max: number; tip?: string };

/** A place's SEO score (0-100) with its breakdown and what's missing. Recomputed by the job; `inputHash` makes re-runs no-ops. */
export const seoPlaceScores = pgTable("seo_place_scores", {
  placeId: uuid("place_id")
    .primaryKey()
    .references(() => places.id, { onDelete: "cascade" }),
  score: integer("score").notNull(),
  breakdown: jsonb("breakdown").$type<SeoScoreItem[]>().notNull().default([]),
  missing: jsonb("missing").$type<string[]>().notNull().default([]),
  inputHash: text("input_hash").notNull(),
  computedAt: timestamp("computed_at", { withTimezone: true }).notNull().defaultNow(),
  /** Outbox flag: the place's URL changed and search engines/caches haven't been told yet (cleared after revalidation + IndexNow). */
  notifyPending: boolean("notify_pending").notNull().default(false),
});

export const seoPageKind = pgEnum("seo_page_kind", ["topic", "neighbourhood", "neighbourhood_topic"]);

/**
 * Landing pages (`/<city>/<topic>`, `/<city>/<neighbourhood>`, `/<city>/<neighbourhood>/<topic>`) that have at least one
 * qualifying place, with their count and whether they are indexable (>= 3 places). Drives the sitemap and the admin SEO page.
 */
export const seoPages = pgTable(
  "seo_pages",
  {
    path: text("path").primaryKey(),
    kind: seoPageKind("kind").notNull(),
    destinationId: uuid("destination_id")
      .notNull()
      .references(() => destinations.id, { onDelete: "cascade" }),
    neighbourhoodId: uuid("neighbourhood_id").references(() => neighbourhoods.id, { onDelete: "cascade" }),
    topic: text("topic"),
    placeCount: integer("place_count").notNull().default(0),
    indexable: boolean("indexable").notNull().default(false),
    /** The newest change among its places (sitemap lastmod). */
    lastmod: timestamp("lastmod", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    /**
     * Outbox flag: the page changed and caches/search engines haven't been told yet. A page that lost all its places is
     * kept with place_count 0 until then, so its URL is announced too, then deleted.
     */
    notifyPending: boolean("notify_pending").notNull().default(false),
  },
  (t) => [index("seo_pages_destination_idx").on(t.destinationId)],
);

/** Which places a landing page lists. */
export const seoPagePlaces = pgTable(
  "seo_page_places",
  {
    path: text("path")
      .notNull()
      .references(() => seoPages.path, { onDelete: "cascade", onUpdate: "cascade" }),
    placeId: uuid("place_id")
      .notNull()
      .references(() => places.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.path, t.placeId] }), index("seo_page_places_place_idx").on(t.placeId)],
);
