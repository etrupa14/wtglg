import { revalidatePath, revalidateTag } from "next/cache";
import { z } from "zod";
import { isInternalToken } from "@/lib/seo/revalidate";

/** Called by the SEO job (src/lib/seo/job.ts) to expire cached pages; see src/lib/seo/revalidate.ts. Not public. */
const body = z.object({
  tags: z.array(z.string().min(1).max(256)).max(100),
  paths: z.array(z.string().regex(/^\/[^\s]*$/).max(512)).max(500),
});

export async function POST(request: Request) {
  if (!isInternalToken(request.headers.get("x-internal-token"))) return new Response("Not found", { status: 404 });
  const parsed = body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ ok: false }, { status: 400 });
  for (const tag of new Set(parsed.data.tags)) revalidateTag(tag, { expire: 0 });
  for (const path of new Set(parsed.data.paths)) revalidatePath(path);
  return Response.json({ ok: true });
}
