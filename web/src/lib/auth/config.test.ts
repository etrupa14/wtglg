import { describe, expect, it } from "vitest";
import { assertAuthConfig } from "./config";

const REAL = "k3J9xQ2mZpV7wL0aT8rYb5NcD1fGhUeS4oIiA6tX";
const prod = (over: Record<string, string | undefined> = {}) => ({
  NODE_ENV: "production",
  BETTER_AUTH_SECRET: REAL,
  BETTER_AUTH_URL: "https://wtglg.example.com",
  ...over,
});

describe("assertAuthConfig", () => {
  it("accepts a real secret over https", () => {
    expect(() => assertAuthConfig(prod())).not.toThrow();
  });

  it("does nothing outside production or during next build", () => {
    expect(() => assertAuthConfig({ NODE_ENV: "development" })).not.toThrow();
    expect(() => assertAuthConfig({ NODE_ENV: "test" })).not.toThrow();
    expect(() => assertAuthConfig(prod({ NEXT_PHASE: "phase-production-build", BETTER_AUTH_SECRET: undefined }))).not.toThrow();
  });

  it("rejects missing, short and placeholder secrets", () => {
    for (const secret of [undefined, "", "change-me", "short-but-random-1234567890"]) {
      expect(() => assertAuthConfig(prod({ BETTER_AUTH_SECRET: secret }))).toThrow(/at least 32/);
    }
    for (const secret of ["change-me-change-me-change-me-change-me", "dev-only-secret-aaaaaaaaaaaaaaaaaaaaaaaaaa", "ci-only-secret-ci-only-secret-ci-only"]) {
      expect(() => assertAuthConfig(prod({ BETTER_AUTH_SECRET: secret }))).toThrow(/placeholder/);
    }
  });

  it("requires https for a public URL", () => {
    for (const url of [undefined, "", "http://wtglg.example.com", "http://localhost.evil.com", "ftp://x"]) {
      expect(() => assertAuthConfig(prod({ BETTER_AUTH_URL: url }))).toThrow(/https/);
    }
  });

  it("lets a local or CI run of the production build use http://localhost and the CI/dev secrets", () => {
    for (const url of ["http://localhost:3000", "http://127.0.0.1:3300", "http://localhost"]) {
      expect(() => assertAuthConfig(prod({ BETTER_AUTH_URL: url, BETTER_AUTH_SECRET: "ci-only-secret-ci-only-secret-ci-only" }))).not.toThrow();
      expect(() => assertAuthConfig(prod({ BETTER_AUTH_URL: url, BETTER_AUTH_SECRET: "dev-only-secret-change-me-dev-only-secret" }))).not.toThrow();
    }
    // ...but a short secret never passes.
    expect(() => assertAuthConfig(prod({ BETTER_AUTH_URL: "http://localhost:3000", BETTER_AUTH_SECRET: "short" }))).toThrow(/at least 32/);
  });
});
