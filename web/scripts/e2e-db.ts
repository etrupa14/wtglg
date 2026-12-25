/**
 * Prepares the separate e2e database (never the developer's own): creates it if missing, migrates,
 * loads reference data and the sample places. Run by Playwright before it builds the app.
 * The target is E2E_DATABASE_URL, or DATABASE_URL with the database name swapped to `wtglg_e2e`.
 */
import { execFileSync } from "node:child_process";
import postgres from "postgres";
import { e2eDatabaseUrl } from "../e2e/e2e-env";

const target = e2eDatabaseUrl();
const targetName = decodeURIComponent(new URL(target).pathname.slice(1));

async function ensureDatabase() {
  const admin = new URL(target);
  admin.pathname = "/postgres";
  const sql = postgres(admin.toString(), { max: 1, onnotice: () => {} });
  try {
    const [row] = await sql`select 1 as ok from pg_database where datname = ${targetName}`;
    if (!row) {
      await sql.unsafe(`CREATE DATABASE "${targetName.replaceAll('"', '""')}"`);
      console.log(`Created database ${targetName}`);
    }
  } finally {
    await sql.end();
  }
}

async function main() {
  await ensureDatabase();
  const env = { ...process.env, DATABASE_URL: target };
  for (const script of ["db:migrate", "db:seed", "db:seed:sample"]) {
    execFileSync("npm", ["run", script, "--silent"], { env, stdio: "inherit" });
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
