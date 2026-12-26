"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireCan, requireStaff, type Staff } from "@/lib/auth/session";
import { destinationIdOfPhoto, reprocessPhoto, updatePhotoDetails } from "@/lib/photos/admin";
import { PhotoIntakeError, setCoverPhoto, setPhotoStatus } from "@/lib/photos/intake";
import { failed, invalid, type ActionState } from "../../_lib/form";
import { adminPlacePath } from "@/lib/places/admin-path";
import { PHOTO_SOURCES } from "@/lib/photos/source";

const uuid = z.uuid();

async function refresh(placeId?: string) {
  revalidatePath("/admin/photos");
  if (placeId) revalidatePath(await adminPlacePath(placeId, "/photos"));
}

/** Run a moderation call; PhotoIntakeError becomes a message on the form, anything else is a real error. */
async function run(formData: FormData, work: () => Promise<string>): Promise<ActionState> {
  try {
    const message = await work();
    await refresh(String(formData.get("placeId") ?? "") || undefined);
    return { ok: true, message };
  } catch (err) {
    if (err instanceof PhotoIntakeError) return failed(err.message, formData);
    throw err;
  }
}

/** Signed in and allowed to moderate this photo's destination (404 otherwise), before any work is done. */
async function moderator(formData: FormData): Promise<{ staff: Staff; photoId: string }> {
  const photoId = String(formData.get("photoId") ?? "");
  const staff = await requireCan("photo.approve", { destinationId: await destinationIdOfPhoto(photoId) });
  return { staff, photoId };
}

const statusSchema = z.enum(["pending", "approved", "rejected"]);

export async function changePhotoStatus(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const { staff, photoId } = await moderator(formData);
  const status = statusSchema.safeParse(formData.get("status"));
  if (!status.success) return failed("Unknown status.", formData);
  const labels = { pending: "Moved back to pending.", approved: "Approved and published.", rejected: "Rejected." };
  return run(formData, async () => {
    await setPhotoStatus(photoId, status.data, staff);
    return labels[status.data];
  });
}

export async function makeCoverPhoto(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const { staff, photoId } = await moderator(formData);
  const placeId = String(formData.get("placeId") ?? "");
  if (!uuid.safeParse(placeId).success) return failed("Unknown place.", formData);
  return run(formData, async () => {
    await setCoverPhoto(placeId, photoId, staff);
    return "Now the cover photo.";
  });
}

export async function reprocessPhotoAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const { staff, photoId } = await moderator(formData);
  return run(formData, async () => {
    await reprocessPhoto(photoId, staff);
    return "Queued for processing.";
  });
}

const detailsSchema = z.object({
  caption: z.string().trim().max(300, "Keep it under 300 characters."),
  credit: z.string().trim().max(200, "Keep it under 200 characters."),
  sourceUrl: z.union([z.literal(""), z.url({ protocol: /^https?$/, error: "Use a link starting with http:// or https://." }).max(2000)]),
  source: z.union([z.literal(""), z.enum(PHOTO_SOURCES, { error: "Pick where it's from." })]).optional(),
});

export async function savePhotoDetails(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const staff = await requireStaff();
  const photoId = String(formData.get("photoId") ?? "");
  const destinationId = await destinationIdOfPhoto(photoId);
  if (!destinationId) return failed("Photo not found.", formData);
  const parsed = detailsSchema.safeParse({
    caption: formData.get("caption") ?? "",
    credit: formData.get("credit") ?? "",
    sourceUrl: formData.get("sourceUrl") ?? "",
    // Only forms that show the source picker send it; absent = unchanged.
    source: formData.has("source") ? String(formData.get("source") ?? "") : undefined,
  });
  if (!parsed.success) return invalid(parsed.error, formData);
  return run(formData, async () => {
    await updatePhotoDetails(photoId, { ...parsed.data, checklistConfirmed: formData.get("checklistConfirmed") === "on" }, staff); // checks place.edit / photo.approve for this destination
    return "Saved.";
  });
}
