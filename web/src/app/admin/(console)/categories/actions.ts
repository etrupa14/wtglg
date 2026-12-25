"use server";

import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { categories, destinations } from "@/db/schema";
import { writeAudit } from "@/lib/audit";
import { requireCan } from "@/lib/auth/session";
import { revalidatePublicData } from "@/lib/data";
import { failed, invalid, isUniqueViolation, type ActionState } from "../../_lib/form";
import { categorySchema } from "../../_lib/schemas";

const SLUG_TAKEN = "That slug is already used by another category.";

/** A category's name shows on places in every destination, so refresh them all. */
async function revalidateAllDestinations() {
  const rows = await db.select({ slug: destinations.slug }).from(destinations);
  revalidatePublicData(rows.map((r) => r.slug));
}

export async function createCategory(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const actor = await requireCan("category.manage");
  const parsed = categorySchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return invalid(parsed.error, formData);
  try {
    await db.transaction(async (tx) => {
      const [created] = await tx.insert(categories).values(parsed.data).returning({ id: categories.id });
      await writeAudit(tx, {
        actor: { type: "staff", id: actor.id },
        action: "category.create",
        entityType: "category",
        entityId: created.id,
        after: parsed.data,
      });
    });
  } catch (err) {
    if (isUniqueViolation(err)) return failed(SLUG_TAKEN, formData, { slug: SLUG_TAKEN });
    throw err;
  }
  revalidatePath("/admin/categories");
  await revalidateAllDestinations();
  return { ok: true, message: `Created ${parsed.data.name}.` };
}

export async function updateCategory(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const actor = await requireCan("category.manage");
  const id = String(formData.get("id") ?? "");
  const parsed = categorySchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return invalid(parsed.error, formData);
  try {
    const found = await db.transaction(async (tx) => {
      const [before] = await tx.select().from(categories).where(eq(categories.id, id)).for("update");
      if (!before) return false;
      await tx.update(categories).set(parsed.data).where(eq(categories.id, id));
      await writeAudit(tx, {
        actor: { type: "staff", id: actor.id },
        action: "category.update",
        entityType: "category",
        entityId: id,
        before,
        after: parsed.data,
      });
      return true;
    });
    if (!found) return failed("That category no longer exists.", formData);
  } catch (err) {
    if (isUniqueViolation(err)) return failed(SLUG_TAKEN, formData, { slug: SLUG_TAKEN });
    throw err;
  }
  revalidatePath("/admin/categories");
  await revalidateAllDestinations();
  return { ok: true, message: `Saved ${parsed.data.name}.` };
}
