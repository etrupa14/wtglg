import { afterAll, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { guests } from "@/db/schema";

vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined, set: () => {} }) }));

const { touchGuest } = await import("./session");
const created: string[] = [];

async function guestSeen(at: Date) {
  const [row] = await db.insert(guests).values({ lastSeenAt: at }).returning({ id: guests.id });
  created.push(row.id);
  return row.id;
}
const seenOf = async (id: string) => (await db.select().from(guests).where(eq(guests.id, id)))[0].lastSeenAt;

afterAll(async () => {
  for (const id of created) await db.delete(guests).where(eq(guests.id, id));
});

describe("touchGuest", () => {
  it("marks a guest active when they were last seen over a day ago", async () => {
    const old = new Date(Date.now() - 400 * 24 * 60 * 60 * 1000);
    const id = await guestSeen(old);
    await touchGuest(id);
    expect((await seenOf(id)).getTime()).toBeGreaterThan(Date.now() - 60_000);
  });

  it("writes at most once a day", async () => {
    const recent = new Date(Date.now() - 2 * 60 * 60 * 1000);
    const id = await guestSeen(recent);
    await touchGuest(id);
    expect((await seenOf(id)).getTime()).toBe(recent.getTime());
  });
});
