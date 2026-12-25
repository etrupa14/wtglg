/** Shared by the one-off DB scripts: reads DATABASE_URL (from .env locally, from the environment in CI/prod). */
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";

try {
  process.loadEnvFile(".env");
} catch {
  // DATABASE_URL may come from the environment (CI, production migrate container)
}

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is not set. Copy .env.example to .env.");

export const client = postgres(url, { max: 1 });
export const db = drizzle(client);
