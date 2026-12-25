import { describe, expect, it, vi } from "vitest";

vi.mock("next/server", () => ({ connection: async () => undefined }));
const { execute } = vi.hoisted(() => ({ execute: vi.fn() }));
vi.mock("@/db", () => ({ db: { execute } }));
const { GET } = await import("./route");

describe("GET /api/health", () => {
  it("reports only ok when the database answers", async () => {
    execute.mockResolvedValue([{ postgis_lib_version: "3.4 USE_GEOS=1" }]);
    const res = await GET();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
  });

  it("answers 503 with only ok:false when the database fails", async () => {
    execute.mockRejectedValue(new Error("connect ECONNREFUSED 10.0.0.5:5432"));
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const res = await GET();
      expect(res.status).toBe(503);
      expect(await res.json()).toEqual({ ok: false });
    } finally {
      log.mockRestore();
    }
  });
});
