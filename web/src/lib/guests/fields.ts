import { z } from "zod";

export const NICKNAME_MAX = 40;

/** Control, invisible and text-direction characters: they can disguise a name or break the line it is shown on. */
const UNSEEN = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu;

/** Any name they like, or "" for none. Not unique and not verified, so it never proves who someone is. */
export const nicknameSchema = z
  .string()
  .transform((v) => v.replace(UNSEEN, " ").replace(/\s+/g, " ").trim())
  .pipe(z.string().max(NICKNAME_MAX, `Keep it under ${NICKNAME_MAX} characters.`));

export const emailSchema = z.string().trim().toLowerCase().max(254, "That email is too long.").pipe(z.email("That doesn't look like an email. Check for typos."));
