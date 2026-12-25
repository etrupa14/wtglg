import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const send = vi.hoisted(() => vi.fn());
vi.mock("@aws-sdk/client-cloudfront", () => ({
  CloudFrontClient: class {
    send = send;
  },
  CreateInvalidationCommand: class {
    constructor(readonly input: unknown) {}
  },
}));

import { invalidatePhotoCache } from "./cdn";

beforeEach(() => {
  send.mockReset();
  vi.spyOn(console, "debug").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("invalidatePhotoCache", () => {
  it("skips (with a debug log) when no distribution is configured", async () => {
    vi.stubEnv("CLOUDFRONT_DISTRIBUTION_ID", "");
    expect(await invalidatePhotoCache("place-1", "photo-1")).toBe(false);
    expect(send).not.toHaveBeenCalled();
    expect(console.debug).toHaveBeenCalled();
  });

  it("invalidates the photo's whole public prefix", async () => {
    vi.stubEnv("CLOUDFRONT_DISTRIBUTION_ID", "EDIST123");
    send.mockResolvedValue({});
    expect(await invalidatePhotoCache("place-1", "photo-1")).toBe(true);
    const [command] = send.mock.calls[0];
    expect(command.input).toMatchObject({
      DistributionId: "EDIST123",
      InvalidationBatch: { Paths: { Quantity: 1, Items: ["/public/place-1/photo-1/*"] } },
    });
    expect(command.input.InvalidationBatch.CallerReference).toEqual(expect.any(String));
  });

  it("logs and returns false when CloudFront fails: it never throws", async () => {
    vi.stubEnv("CLOUDFRONT_DISTRIBUTION_ID", "EDIST123");
    send.mockRejectedValue(Object.assign(new Error("denied"), { name: "AccessDenied" }));
    await expect(invalidatePhotoCache("place-1", "photo-1")).resolves.toBe(false);
    expect(console.error).toHaveBeenCalled();
  });
});
