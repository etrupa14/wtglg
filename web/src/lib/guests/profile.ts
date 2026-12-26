import "server-only";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { guests } from "@/db/schema";
import { getGuestId } from "./session";

/**
 * What a visitor chose to tell us: a nickname (with a suggestion) and, afterwards, an email. Both hang on the guest
 * row, so the 12-month inactivity purge removes them with it. Neither is verified; neither signs anyone in.
 */
export async function getGuestProfile(): Promise<{ nickname: string | null; email: string | null } | null> {
  const id = await getGuestId();
  if (!id) return null;
  const [row] = await db.select({ nickname: guests.nickname, email: guests.email }).from(guests).where(eq(guests.id, id)).limit(1);
  return row ?? null;
}

/** "" clears it. */
export async function saveGuestNickname(guestId: string, nickname: string): Promise<void> {
  await db.update(guests).set({ nickname: nickname || null }).where(eq(guests.id, guestId));
}

export async function saveGuestEmail(guestId: string, email: string): Promise<void> {
  await db.update(guests).set({ email }).where(eq(guests.id, guestId));
}
