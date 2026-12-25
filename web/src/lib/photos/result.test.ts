import { describe, expect, it, vi } from "vitest";
import { failure, parseUploadInput } from "./result";
import { PhotoIntakeError } from "./intake";

const valid = { placeId: crypto.randomUUID(), contentType: "image/jpeg", sizeBytes: 1000, rightsConfirmed: true };

describe("parseUploadInput", () => {
  it("keeps only the fields it knows, so identity can't ride along", () => {
    const parsed = parseUploadInput({ ...valid, caption: "hi", submittedBy: { staffId: "x" }, guestId: "y" }, { allowCredit: false });
    expect(parsed).toEqual({ ...valid, caption: "hi" });
  });
  it("drops credit for visitors but keeps it for staff", () => {
    expect(parseUploadInput({ ...valid, credit: "Me" }, { allowCredit: false })).not.toHaveProperty("credit");
    expect(parseUploadInput({ ...valid, credit: "Me" }, { allowCredit: true })).toMatchObject({ credit: "Me" });
  });
  it("keeps publishWhenReady only when the caller allows it (staff)", () => {
    expect(parseUploadInput({ ...valid, publishWhenReady: true }, { allowCredit: false })).not.toHaveProperty("publishWhenReady");
    expect(parseUploadInput({ ...valid, publishWhenReady: true }, { allowCredit: true, allowPublish: true })).toMatchObject({ publishWhenReady: true });
    expect(parseUploadInput({ ...valid, publishWhenReady: false }, { allowCredit: true, allowPublish: true })).not.toHaveProperty("publishWhenReady");
  });
  it("refuses malformed input", () => {
    expect(parseUploadInput(null, { allowCredit: false })).toBeNull();
    expect(parseUploadInput({ ...valid, sizeBytes: "1000" }, { allowCredit: false })).toBeNull();
    expect(parseUploadInput({ ...valid, rightsConfirmed: "true" }, { allowCredit: false })).toBeNull();
  });
});

describe("failure", () => {
  it("passes intake codes through", () => {
    expect(failure(new PhotoIntakeError("rights_required", "x"))).toEqual({ ok: false, code: "rights_required" });
  });
  it("hides unexpected errors behind a generic code", () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(failure(new Error("db password is hunter2"))).toEqual({ ok: false, code: "unexpected" });
    expect(JSON.stringify(log.mock.calls)).not.toContain("hunter2");
    log.mockRestore();
  });
});
