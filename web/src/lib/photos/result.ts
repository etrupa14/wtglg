import "server-only";
import { z } from "zod";
import { PhotoIntakeError } from "./intake";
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
  rightsConfirmed: z.boolean(),
});

export function parseUploadInput(raw: unknown, opts: { allowCredit: boolean }): UploadRequestInput | null {
  const parsed = inputSchema.safeParse(raw);
  if (!parsed.success) return null;
  const { credit, ...rest } = parsed.data;
  return opts.allowCredit && credit ? { ...rest, credit } : rest;
}
