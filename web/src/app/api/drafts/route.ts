import { revalidatePath } from "next/cache";
import { draftsSchema, saveDrafts } from "@/lib/drafts";
import { hasDraftsKey } from "@/lib/drafts/key";
import { clientIp, createRateLimiter, limitKey } from "@/lib/rate-limit";

/** Room for 20 full places. */
const MAX_BODY = 100_000;
const attempts = createRateLimiter({ windowMs: 60_000, max: 10 });
const notFound = () => new Response("Not found", { status: 404 });

/**
 * Adds places as drafts (scripts/send-drafts.mjs), for whoever holds DRAFTS_KEY. It can only add drafts: nothing here
 * reads, edits, publishes or deletes. Without the right key it looks like a page that doesn't exist.
 */
export async function POST(request: Request) {
  if (!attempts.allow(limitKey(clientIp(request.headers)))) return new Response("Too many requests", { status: 429 });
  if (!hasDraftsKey(request.headers.get("authorization"))) return notFound();
  if (Number(request.headers.get("content-length") ?? Infinity) > MAX_BODY) return Response.json({ error: "Too much at once." }, { status: 413 });
  const parsed = draftsSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return Response.json({ error: "Check the places.", issues: parsed.error.issues.map((i) => `${i.path.join(".") || "body"}: ${i.message}`) }, { status: 400 });
  }
  const results = await saveDrafts(parsed.data.places);
  if (results.some((r) => r.ok)) revalidatePath("/admin/places");
  return Response.json({ results });
}
