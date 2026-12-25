import { describe, expect, it } from "vitest";
import { errorCode } from "./log";

describe("errorCode", () => {
  it("prefers the error code and never includes the message", () => {
    const smtp = Object.assign(new Error("Can't send mail - all recipients were rejected: person@example.com"), { code: "EENVELOPE" });
    expect(errorCode(smtp)).toBe("EENVELOPE");
    expect(errorCode(new TypeError("person@example.com"))).toBe("TypeError");
    expect(errorCode("person@example.com")).toBe("unknown");
    expect(errorCode(null)).toBe("unknown");
  });
});
