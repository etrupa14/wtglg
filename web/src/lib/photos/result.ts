import "server-only";
import { z } from "zod";
import { PhotoIntakeError } from "./intake";
import { PHOTO_SOURCES } from "./source";
import type { PhotoErrorCode, UploadRequestInput } from "@/components/photos/types";

/** Turn anything thrown by the intake functions into a result the browser can show. Unknown errors are logged, not leaked. */
export function failure(err: unknown): { ok: false; code: PhotoErrorCode } {
  if (err instanceof PhotoIntakeError) return { ok: false, code: err.code };
  console.error("[photos] unexpected error:", err instanceof Error ? err.name : "error");
  return { ok: false, code: "unexpected" };
}

/**
 * Server actions receive whatever a client chooses to send. Pick only the fields we know and type-check
 * them; intake validates the values (and rejects anything else) again.
 */
const inputSchema = z.object({
  placeId: z.string().max(64),
  contentType: z.string().max(100),
  sizeBytes: z.number(),
  caption: z.string().max(1000).optional(),
  credit: z.string().max(1000).optional(),
  source: z.enum(PHOTO_SOURCES).optional(),
  sourceUrl: z.string().max(3000).optional(),
  checklistConfirmed: z.boolean().optional(),
  rightsConfirmed: z.boolean(),
  publishWhenReady: z.boolean().optional(),
});

export function parseUploadInput(raw: unknown, opts: { allowCredit: boolean; allowPublish?: boolean }): UploadRequestInput | null {
  const parsed = inputSchema.safeParse(raw);
  if (!parsed.success) return null;
  const { credit, publishWhenReady, source, sourceUrl, checklistConfirmed, ...rest } = parsed.data;
  return {
    ...rest,
    ...(opts.allowCredit && credit ? { credit } : {}),
    // Staff only (same trust as credit): where it came from, the link to the post, the checklist tick.
    ...(opts.allowCredit && source ? { source } : {}),
    ...(opts.allowCredit && sourceUrl?.trim() ? { sourceUrl: sourceUrl.trim() } : {}),
    ...(opts.allowCredit && checklistConfirmed ? { checklistConfirmed: true } : {}),
    // Staff only; intake still checks photo.approve for the place's destination.
    ...(opts.allowPublish && publishWhenReady ? { publishWhenReady: true } : {}),
  };
}
