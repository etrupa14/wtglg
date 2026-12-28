// Sends places to the site as drafts: node scripts/send-drafts.mjs <places.json> [--to http://localhost:3000]
// The file is { "places": [...] }, see src/lib/drafts/index.ts. The key is read from ~/.config/wtggrlg/drafts-key
// (never printed, never in the repo). Keep the places file in web/data/, which git ignores.
import { readFile, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { parseArgs } from "node:util";

const { values, positionals } = parseArgs({ allowPositionals: true, options: { to: { type: "string", default: "https://wtggrlg.com" } } });
const fail = (message) => { console.error(message); process.exit(1); };
if (positionals.length !== 1) fail("Usage: node scripts/send-drafts.mjs <places.json> [--to http://localhost:3000]");

const site = new URL(values.to);
const local = site.hostname === "localhost" && site.protocol === "http:";
// The key only ever goes to our own site.
if (!local && site.origin !== "https://wtggrlg.com") fail("Only https://wtggrlg.com or http://localhost can receive drafts.");

const keyFile = join(homedir(), ".config", "wtggrlg", "drafts-key");
const info = await stat(keyFile).catch(() => fail(`No key yet: ${keyFile} is missing.`));
if (info.mode & 0o077) fail(`Other people on this computer can read the key. Run: chmod 600 ${keyFile}`);
const key = (await readFile(keyFile, "utf8")).trim();

const res = await fetch(new URL("/api/drafts", site), {
  method: "POST",
  redirect: "error",
  headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
  body: await readFile(positionals[0], "utf8"),
});
if (res.status === 404) fail("The site didn't accept the key (or this feature isn't live yet).");
const body = await res.json().catch(() => null);
if (!res.ok) fail(`Not saved (${res.status}). ${[body?.error, ...(body?.issues ?? [])].filter(Boolean).join("\n  ")}`);
for (const r of body.results) console.log(r.ok ? `Saved as draft: ${r.name}` : `Skipped: ${r.name}. ${r.reason}`);
if (body.results.some((r) => !r.ok)) process.exitCode = 1;
