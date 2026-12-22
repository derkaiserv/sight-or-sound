import { defineConfig, devices } from "@playwright/test";

const chrome = process.env.PW_CHROME_PATH; // optional: use an installed Chrome
const launchOptions = {
  ...(chrome ? { executablePath: chrome } : {}),
  // The page-closing test runs a real server, because requests sent on exit cannot be intercepted.
  args: ["--autoplay-policy=no-user-gesture-required", "--host-resolver-rules=MAP fake-sheet.test 127.0.0.1:3199"],
};

export default defineConfig({
  testDir: "e2e",
  timeout: 6 * 60_000,
  workers: 2,
  reporter: "list",
  use: { baseURL: "http://localhost:3100", launchOptions },
  webServer: {
    // A stand-in address for the Google Sheet: the tests answer its requests themselves.
    command: "NEXT_PUBLIC_DATA_URL=http://fake-sheet.test/exec npx next build && python3 -m http.server 3100 --directory out",
    url: "http://localhost:3100",
    timeout: 240_000,
    reuseExistingServer: false,
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"], launchOptions }, testMatch: /(desktop|sheet)\.spec/ },
    { name: "phone", use: { ...devices["Pixel 7"], launchOptions }, testMatch: /phone\.spec/ },
  ],
});
