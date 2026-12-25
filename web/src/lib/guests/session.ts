import "server-only";
import { eq } from "drizzle-orm";
import { cookies } from "next/headers";
import { db } from "@/db";
import { guests } from "@/db/schema";

/**
 * Anonymous visitor ("guest") identity on the server.
 *
 * Visitors never sign in. The first time they do something that must be attributed on the server
 * (suggest a place, upload a photo, save a plan to the server) `ensureGuest()` creates a `guests`
 * row and stores its random id in an httpOnly cookie. The id is a v4 UUID, unguessable, and is the
 * only thing in the cookie. Rate limits and moderation attribute work to it.
 */
export const GUEST_COOKIE = "wtg_guest";
const ONE_YEAR = 60 * 60 * 24 * 365;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

async function lookup(id: string | undefined): Promise<string | null> {
  if (!id || !UUID.test(id)) return null;
  const [row] = await db.select({ id: guests.id }).from(guests).where(eq(guests.id, id)).limit(1);
  return row?.id ?? null;
}

/** The current visitor's guest id, or null. Read-only: safe in pages and layouts. */
export async function getGuestId(): Promise<string | null> {
  const jar = await cookies();
  return lookup(jar.get(GUEST_COOKIE)?.value);
}

/**
 * The current visitor's guest id, creating the guest (and cookie) when needed.
 * Only call from Server Actions or Route Handlers — cookies can't be set while rendering.
 */
export async function ensureGuest(): Promise<string> {
  const jar = await cookies();
  const existing = await lookup(jar.get(GUEST_COOKIE)?.value);
  if (existing) {
    await db.update(guests).set({ lastSeenAt: new Date() }).where(eq(guests.id, existing));
    return existing;
  }
  const [row] = await db.insert(guests).values({}).returning({ id: guests.id });
  jar.set(GUEST_COOKIE, row.id, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: ONE_YEAR,
  });
  return row.id;
}
