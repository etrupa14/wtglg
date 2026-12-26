import { connection } from "next/server";
import { indexNowKey } from "@/lib/seo/indexnow";

/** The IndexNow key file (see src/lib/seo/indexnow.ts): the key as plain text, or 404 when IndexNow is off. */
export async function GET() {
  await connection(); // read the env at request time, not at build time
  const key = indexNowKey();
  if (!key) return new Response("Not found", { status: 404 });
  return new Response(key, { headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "public, max-age=3600" } });
}
