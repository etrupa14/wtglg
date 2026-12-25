"use server";

import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { destinations } from "@/db/schema";
import { writeAudit } from "@/lib/audit";
import { requireCan } from "@/lib/auth/session";
import { revalidatePublicData } from "@/lib/data";
import { failed, invalid, isUniqueViolation, type ActionState } from "../../_lib/form";
import { destinationSchema } from "../../_lib/schemas";

const SLUG_TAKEN = "That slug is already used by another destination.";

function toRow(d: ReturnType<typeof destinationSchema.parse>) {
  return {
    slug: d.slug,
    name: d.name,
    kind: d.kind,
    province: d.province,
    islandGroup: d.islandGroup,
    center: { x: d.lng, y: d.lat },
    tagline: d.tagline,
    isActive: d.isActive,
    sortOrder: d.sortOrder,
  };
}

export async function createDestination(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const actor = await requireCan("destination.manage");
  const parsed = destinationSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return invalid(parsed.error, formData);
  const row = toRow(parsed.data);
  try {
    await db.transaction(async (tx) => {
      const [created] = await tx.insert(destinations).values(row).returning({ id: destinations.id });
      await writeAudit(tx, {
        actor: { type: "staff", id: actor.id },
        action: "destination.create",
        entityType: "destination",
        entityId: created.id,
        after: row,
      });
    });
  } catch (err) {
    if (isUniqueViolation(err)) return failed(SLUG_TAKEN, formData, { slug: SLUG_TAKEN });
    throw err;
  }
  revalidatePath("/admin/destinations");
  revalidatePublicData([row.slug]);
  return { ok: true, message: `Created ${row.name}.` };
}

export async function updateDestination(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const actor = await requireCan("destination.manage");
  const id = String(formData.get("id") ?? "");
  const parsed = destinationSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return invalid(parsed.error, formData);
  const row = toRow(parsed.data);
  let previousSlug: string | undefined;
  try {
    const found = await db.transaction(async (tx) => {
      const [before] = await tx.select().from(destinations).where(eq(destinations.id, id)).for("update");
      if (!before) return false;
      previousSlug = before.slug;
      await tx.update(destinations).set(row).where(eq(destinations.id, id));
      await writeAudit(tx, {
        actor: { type: "staff", id: actor.id },
        action: "destination.update",
        entityType: "destination",
        entityId: id,
        before,
        after: row,
      });
      return true;
    });
    if (!found) return failed("That destination no longer exists.", formData);
  } catch (err) {
    if (isUniqueViolation(err)) return failed(SLUG_TAKEN, formData, { slug: SLUG_TAKEN });
    throw err;
  }
  revalidatePath("/admin/destinations");
  revalidatePublicData(previousSlug ? [previousSlug, row.slug] : [row.slug]); // the old slug's pages disappear on a rename
  return { ok: true, message: `Saved ${row.name}.` };
}
