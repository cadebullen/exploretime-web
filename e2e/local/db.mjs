// Starts or stops the QA agent's local Supabase (Docker) for signed-in
// browser tests. Never points at the real project.
//   node e2e/local/db.mjs start   copy migrations in, start, write e2e/local/.env.test
//   node e2e/local/db.mjs reset   start fresh: wipe the database and re-apply migrations
//   node e2e/local/db.mjs stop
import { execFileSync } from "node:child_process";
import { cpSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "../..");
const cmd = process.argv[2] ?? "start";
const cli = (...args) =>
  execFileSync("npx", ["-y", "supabase@2", ...args, "--workdir", here], {
    cwd: root, encoding: "utf8", shell: process.platform === "win32", stdio: ["ignore", "pipe", "inherit"],
  });

function copyMigrations() {
  const to = path.join(here, "supabase", "migrations");
  rmSync(to, { recursive: true, force: true });
  mkdirSync(to, { recursive: true });
  cpSync(path.join(root, "supabase", "migrations"), to, { recursive: true });
}

if (cmd === "stop") {
  cli("stop", "--no-backup");
  process.exit(0);
}

copyMigrations();
if (cmd === "reset") {
  try { cli("stop", "--no-backup"); } catch { /* wasn't running */ }
}
process.stdout.write(cli("start"));

// Local-only keys (the same on every machine running Supabase locally).
const env = Object.fromEntries(
  cli("status", "-o", "env").split(/\r?\n/).map((l) => l.match(/^([A-Z_]+)="?([^"]*)"?$/)).filter(Boolean).map((m) => [m[1], m[2]]),
);
const url = env.API_URL;
if (!/^http:\/\/(127\.0\.0\.1|localhost):/.test(url ?? "")) throw new Error(`Refusing: API_URL is not local (${url})`);
const lines = {
  NEXT_PUBLIC_SUPABASE_URL: url,
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: env.PUBLISHABLE_KEY || env.ANON_KEY,
  SUPABASE_SECRET_KEY: env.SECRET_KEY || env.SERVICE_ROLE_KEY,
  MAILPIT_URL: env.MAILPIT_URL || env.INBUCKET_URL,
};
writeFileSync(path.join(here, ".env.test"), Object.entries(lines).map(([k, v]) => `${k}=${v}`).join("\n") + "\n");
console.log(`\nLocal Supabase ready at ${url}; keys in e2e/local/.env.test`);
