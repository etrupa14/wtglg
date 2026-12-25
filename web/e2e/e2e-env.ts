/** Database the e2e run uses: E2E_DATABASE_URL, or DATABASE_URL with the database name swapped to `wtglg_e2e`. */
try {
  process.loadEnvFile(".env");
} catch {
  // DATABASE_URL may come from the environment (CI)
}

export function e2eDatabaseUrl(): string {
  const base = process.env.DATABASE_URL;
  const override = process.env.E2E_DATABASE_URL;
  if (!override && !base) throw new Error("DATABASE_URL (or E2E_DATABASE_URL) is not set. Copy .env.example to .env.");
  let target = override;
  if (!target) {
    const url = new URL(base!);
    url.pathname = "/wtglg_e2e";
    target = url.toString();
  }
  return target;
}

/** Throws when the e2e database would be the developer's own (outside CI). Call from the Playwright config only. */
export function assertSeparateFromDeveloperDatabase(target: string) {
  const base = process.env.DATABASE_URL;
  if (process.env.CI || !base) return;
  const a = new URL(target);
  const b = new URL(base);
  if (a.host === b.host && a.pathname === b.pathname) {
    throw new Error("The e2e database is the same as DATABASE_URL. Refusing to seed sample data into it.");
  }
}
