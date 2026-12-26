import { describe, expect, it } from "vitest";
import { NICKNAME_MAX, emailSchema, nicknameSchema } from "./fields";

describe("nickname", () => {
  it("is optional, and any name goes", () => {
    expect(nicknameSchema.parse("   ")).toBe("");
    expect(nicknameSchema.parse("  kape   lord ☕ ")).toBe("kape lord ☕");
  });
  it("drops line breaks and invisible or text-direction characters", () => {
    expect(nicknameSchema.parse("adm\u202Ein\n\u200Bx\u0000")).toBe("adm in x");
  });
  it("has a limit", () => {
    expect(nicknameSchema.safeParse("a".repeat(NICKNAME_MAX)).success).toBe(true);
    expect(nicknameSchema.safeParse("a".repeat(NICKNAME_MAX + 1)).success).toBe(false);
  });
});

describe("email", () => {
  it("is trimmed and lowercased, and must look like one", () => {
    expect(emailSchema.parse(" Ana@Example.COM ")).toBe("ana@example.com");
    for (const bad of ["", "ana", "ana@", "a@b.co\nBcc: x@y.co"]) expect(emailSchema.safeParse(bad).success).toBe(false);
  });
});
