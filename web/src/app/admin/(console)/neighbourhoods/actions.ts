"use server";

import { revalidatePath } from "next/cache";
import { requireCanAnywhere } from "@/lib/auth/session";
import { NeighbourhoodError, createNeighbourhood, mergeNeighbourhoods, updateNeighbourhood } from "@/lib/neighbourhoods";
import { failed, type ActionState } from "../../_lib/form";

const str = (formData: FormData, key: string) => String(formData.get(key) ?? "").trim();
const PATH = "/admin/neighbourhoods";

/** The service checks `neighbourhood.manage` for the row's city; NeighbourhoodError messages are written for staff. */
async function run(formData: FormData, fn: () => Promise<string>): Promise<ActionState> {
  try {
    const message = await fn();
    revalidatePath(PATH);
    return { ok: true, message };
  } catch (err) {
    if (err instanceof NeighbourhoodError) return failed(err.message, formData, err.code === "invalid" ? { name: err.message } : undefined);
    throw err;
  }
}

export async function addNeighbourhood(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const staff = await requireCanAnywhere("neighbourhood.manage");
  return run(formData, async () => {
    const row = await createNeighbourhood({ destinationId: str(formData, "destinationId"), name: str(formData, "name"), aliases: str(formData, "aliases") }, staff);
    return row.name.toLowerCase() === str(formData, "name").toLowerCase() ? `Added ${row.name}.` : `${row.name} already covers that name.`;
  });
}

export async function editNeighbourhood(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const staff = await requireCanAnywhere("neighbourhood.manage");
  return run(formData, async () => {
    const row = await updateNeighbourhood(str(formData, "id"), { name: str(formData, "name"), aliases: str(formData, "aliases") }, staff);
    return `Saved ${row.name}.`;
  });
}

export async function mergeNeighbourhood(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const staff = await requireCanAnywhere("neighbourhood.manage");
  if (!str(formData, "targetId")) return failed("Pick the neighbourhood to merge into.", formData, { targetId: "Pick one." });
  return run(formData, async () => {
    const row = await mergeNeighbourhoods(str(formData, "id"), str(formData, "targetId"), staff);
    return `Merged into ${row.name}. Its places moved over.`;
  });
}
