import { defineConfig, devices } from "@playwright/test";

const chrome = process.env.PW_CHROME_PATH; // optional: use an installed Chrome
const launchOptions = {
  ...(chrome ? { executablePath: chrome } : {}),
  args: ["--autoplay-policy=no-user-gesture-required"],
};

export default defineConfig({
  testDir: "e2e",
  timeout: 6 * 60_000,
  workers: 2,
  reporter: "list",
  use: { baseURL: "http://localhost:3100", launchOptions },
  webServer: {
    // A fake Supabase address: the tests answer its requests themselves.
    command: "NEXT_PUBLIC_SUPABASE_URL=http://fake-supabase.test NEXT_PUBLIC_SUPABASE_ANON_KEY=test-key npx next build && npx next start -p 3100",
    url: "http://localhost:3100",
    timeout: 240_000,
    reuseExistingServer: true,
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"], launchOptions }, testMatch: /desktop\.spec/ },
    { name: "phone", use: { ...devices["Pixel 7"], launchOptions }, testMatch: /phone\.spec/ },
  ],
});
