import "server-only";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

type Db = ReturnType<typeof drizzle<typeof schema>>;

// One pool per server process; reused across hot reloads in development.
const globalForDb = globalThis as unknown as { pg?: ReturnType<typeof postgres>; db?: Db };

function connect(): Db {
  if (globalForDb.db) return globalForDb.db;
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set. Copy .env.example to .env.");
  const client = globalForDb.pg ?? postgres(url, { max: 10 });
  const instance = drizzle(client, { schema });
  if (process.env.NODE_ENV !== "production") globalForDb.pg = client;
  globalForDb.db = instance;
  return instance;
}

/**
 * The database, connected on first use. Importing this module never throws, so pages that use it
 * can still be collected by `next build` when no database is reachable (the Docker image build);
 * a query without DATABASE_URL throws at the point of use.
 */
export const db = new Proxy({} as Db, {
  get(_target, prop) {
    const instance = connect();
    const value = Reflect.get(instance, prop, instance);
    return typeof value === "function" ? value.bind(instance) : value;
  },
});
