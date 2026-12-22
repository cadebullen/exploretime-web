// Signed-in browser tests: the real app against the local Supabase.
//   npm run db:local && npm run test:signed      (Docker must be running)
// It builds the app first; SIGNED_NO_BUILD=1 reuses the last build. The build
// overwrites .next, so run it from a separate clone if others share the folder.
import { defineConfig, devices } from "@playwright/test";
import { localEnv } from "../fixtures/seed.mjs";

const env = localEnv();
const root = new URL("../..", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");
const start = "npx next start -p 3211";

export default defineConfig({
  testDir: ".",
  testMatch: /.*\.signed\.mjs/,
  outputDir: "../../test-results/signed",
  timeout: 60_000,
  expect: { timeout: 12_000 },
  fullyParallel: true,
  workers: 5,
  reporter: "list",
  use: { baseURL: "http://localhost:3211", screenshot: "only-on-failure", trace: "retain-on-failure" },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "mobile", use: { ...devices["Pixel 7"] }, testMatch: /pages\.signed\.mjs/ },
  ],
  webServer: {
    command: process.env.SIGNED_NO_BUILD ? start : `npx next build && ${start}`,
    cwd: decodeURIComponent(root),
    url: "http://localhost:3211/login",
    timeout: 240_000,
    // Never reuse: a server already there could be pointed somewhere else.
    reuseExistingServer: false,
    env: {
      NEXT_TELEMETRY_DISABLED: "1",
      // Real keys in .env.local must never be used here.
      PLACES_KEY: "", WEATHER_API_KEY: "", FXRATES_CURRENCY_CONVERTOR_API_KEY: "", NEXT_PUBLIC_MAPS_KEY: "", NEXT_PUBLIC_MAPS_MAP_ID: "",
      TRAVELPAYOUTS_TOKEN: "", NEXT_PUBLIC_TRAVELPAYOUTS_MARKER: "", NEXT_PUBLIC_SITE_URL: "", RESEND_API_KEY: "", EMAIL_FROM: "", CRON_SECRET: "",
      NEXT_PUBLIC_AUTH_PROVIDERS: "google",
      NEXT_PUBLIC_SUPABASE_URL: env.NEXT_PUBLIC_SUPABASE_URL,
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
      SUPABASE_SECRET_KEY: env.SUPABASE_SECRET_KEY,
    },
  },
});
