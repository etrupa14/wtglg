import { describe, expect, it } from "vitest";
import { MissingAppUrlError, inviteOrigin } from "./origin";

const evil = new Headers({ host: "evil.example", "x-forwarded-host": "evil.example", "x-forwarded-proto": "https" });

describe("inviteOrigin", () => {
  it("uses APP_URL without a trailing slash", () => {
    expect(inviteOrigin({ APP_URL: "https://wtggrlg.com/", NODE_ENV: "production" }, evil)).toBe("https://wtggrlg.com");
  });

  it("in production, refuses to build links from the Host header", () => {
    expect(() => inviteOrigin({ NODE_ENV: "production" }, evil)).toThrow(MissingAppUrlError);
    expect(() => inviteOrigin({ APP_URL: "wtggrlg.com", NODE_ENV: "production" }, evil)).toThrow(/APP_URL/);
    expect(() => inviteOrigin({ APP_URL: "  ", NODE_ENV: "production" }, evil)).toThrow(MissingAppUrlError);
  });

  it("outside production, falls back to the request's host", () => {
    expect(inviteOrigin({ NODE_ENV: "development" }, new Headers({ host: "localhost:3000" }))).toBe("http://localhost:3000");
    expect(inviteOrigin({}, new Headers())).toBe("http://localhost:3000");
  });
});
