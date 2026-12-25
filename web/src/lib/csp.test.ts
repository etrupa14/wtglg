import { describe, expect, it } from "vitest";
import { contentSecurityPolicy } from "./csp";

const directive = (csp: string, name: string) => csp.split("; ").find((d) => d.startsWith(`${name} `)) ?? "";

describe("contentSecurityPolicy", () => {
  it("production: same origin plus S3 in our region for presigned uploads; no websockets, no other hosts", () => {
    const connect = directive(contentSecurityPolicy({ NODE_ENV: "production" }), "connect-src");
    expect(connect).toBe("connect-src 'self' https://*.s3.ap-northeast-1.amazonaws.com https://s3.ap-northeast-1.amazonaws.com");
  });

  it("uses the configured region, and ignores a malformed one", () => {
    expect(directive(contentSecurityPolicy({ NODE_ENV: "production", S3_REGION: "us-west-2" }), "connect-src")).toContain("https://*.s3.us-west-2.amazonaws.com");
    expect(directive(contentSecurityPolicy({ NODE_ENV: "production", S3_REGION: "x; script-src *" }), "connect-src")).toContain("ap-northeast-1");
  });

  it("local: the S3Mock endpoint and the dev websocket are allowed", () => {
    const connect = directive(contentSecurityPolicy({ NODE_ENV: "development", S3_ENDPOINT: "http://localhost:9090" }), "connect-src");
    expect(connect).toContain("http://localhost:9090");
    expect(connect).toContain("ws://localhost:*");
  });

  it("keeps the existing directives", () => {
    const csp = contentSecurityPolicy({ NODE_ENV: "production", PHOTO_PUBLIC_BASE_URL: "https://cdn.example.com/x" });
    expect(csp).toContain("frame-ancestors 'none'");
    expect(directive(csp, "img-src")).toContain("https://cdn.example.com");
  });
});
