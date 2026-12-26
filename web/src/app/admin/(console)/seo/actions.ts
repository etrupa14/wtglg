"use server";

import { revalidatePath } from "next/cache";
import { requireCanAnywhere } from "@/lib/auth/session";
import { enqueueSeoRefresh } from "@/lib/seo/queue";
import type { ActionState } from "../../_lib/form";

/** Re-scores every place and rebuilds every page in the background (the same job that runs nightly). */
export async function refreshSeo(): Promise<ActionState> {
  await requireCanAnywhere("place.edit");
  await enqueueSeoRefresh({ all: true });
  revalidatePath("/admin/seo");
  return { ok: true, message: "Queued. Reload in a minute to see new scores." };
}
