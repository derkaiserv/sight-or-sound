import http from "node:http";
import { expect, test } from "@playwright/test";
import { FakeSheet } from "./fakeSheet";
import { fakeSheet, goToSetup, installRobot, runPracticeAndMain } from "./helpers";

test("declining consent saves nothing", async ({ page }) => {
  const db = await fakeSheet(page);
  await page.goto("/");
  await page.getByRole("button", { name: "Begin" }).click();
  await page.getByRole("button", { name: "Decline" }).click();
  await expect(page.getByText("Nothing has been saved")).toBeVisible();
  expect(db.rows("Sessions")).toHaveLength(0);
});

test("under-18 age stops before anything is saved", async ({ page }) => {
  const db = await fakeSheet(page);
  await page.goto("/");
  await page.getByRole("button", { name: "Begin" }).click();
  await page.getByLabel("I am 18 or older").check();
  await page.getByRole("button", { name: /I agree/ }).click();
  await expect(page.getByText("About this study")).toBeVisible();
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByLabel("Age in years").fill("16");
  await page.getByRole("radio", { name: "Man", exact: true }).check();
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByText("only for adults")).toBeVisible();
  expect(db.rows("Sessions")).toHaveLength(0);
});

test("full keyboard run, with save failures that recover", async ({ page }) => {
  const db = await fakeSheet(page, 3);
  await installRobot(page, "keyboard");
  await goToSetup(page);
  await page.keyboard.press("Space");
  await expect(page.getByText("Space bar works")).toBeVisible();
  await page.getByRole("button", { name: "Continue" }).click();
  await runPracticeAndMain(page, { earlyTapInMain: true });
  await expect(page.getByTestId("too-early")).toHaveText("1");

  await page.getByRole("button", { name: "Finish" }).click({ timeout: 60_000 });
  const s = db.rows("Sessions")[0];
  await expect(page.getByTestId("participant-code")).toHaveText(String(s.participant_code));
  expect(s).toMatchObject({ age_years: 34, gender: "woman", input_method: "keyboard", device_type: "desktop", status: "completed" });
  // These columns stay in the Sheet but are no longer collected.
  expect(s).toMatchObject({ screen_width: "", screen_height: "", consent_version: "", user_agent: "" });
  const trials = db.rows("Trials");
  expect(trials.filter((t) => t.phase === "main" && t.outcome === "early")).toHaveLength(1);
  const main = trials.filter((t) => t.phase === "main");
  const practice = trials.filter((t) => t.phase === "practice");
  expect(practice).toHaveLength(6);
  expect(main.filter((t) => t.outcome === "valid").length).toBeGreaterThanOrEqual(28);
  expect(main.filter((t) => t.condition === "light" && t.outcome !== "interrupted").length).toBeGreaterThanOrEqual(15);
  expect(new Set(trials.map((t) => t.trial_id)).size).toBe(trials.length);
});

test("tab hidden mid-trial marks the trial interrupted and re-queues it", async ({ page }) => {
  const db = await fakeSheet(page);
  await installRobot(page, "keyboard");
  await goToSetup(page);
  await page.keyboard.press("Space");
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("button", { name: "Start practice" }).click();
  await page.evaluate(() => ((window as unknown as { __robotOn: boolean }).__robotOn = true));
  await expect(page.getByRole("button", { name: "Start the test" })).toBeVisible({ timeout: 90_000 });
  await page.getByRole("button", { name: "Start the test" }).click();
  await page.waitForTimeout(1500);
  // Simulate switching tabs.
  await page.evaluate(() => {
    Object.defineProperty(document, "hidden", { value: true, configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await expect(page.getByText("Paused")).toBeVisible();
  await page.evaluate(() => {
    Object.defineProperty(document, "hidden", { value: false, configurable: true });
  });
  await page.getByRole("button", { name: "Continue" }).click();
  await expect.poll(() => db.rows("Trials").some((t) => t.phase === "main" && t.outcome === "interrupted"), { timeout: 60_000 }).toBe(true);
  // The interrupted trial is repeated, so the test still ends with 30 counted trials.
  await expect(page.getByTestId("progress")).toHaveText(/\/ 30/);
  await expect(page.getByText("Paused")).toBeHidden();
});

test("closing the page keeps the finished trials and marks the session abandoned", async ({ page }) => {
  const db = new FakeSheet();
  const server = http.createServer((req, res) => {
    let body = "";
    req.on("data", (d) => (body += d));
    req.on("end", () => {
      res.setHeader("access-control-allow-origin", "*");
      res.end(JSON.stringify(db.post(body)));
    });
  });
  await new Promise<void>((r) => server.listen(3199, "127.0.0.1", r));
  await installRobot(page, "keyboard");
  await goToSetup(page);
  await page.keyboard.press("Space");
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("button", { name: "Start practice" }).click();
  await page.evaluate(() => ((window as unknown as { __robotOn: boolean }).__robotOn = true));
  await expect(page.getByTestId("trial-message")).toBeVisible({ timeout: 20_000 });
  await page.goto("about:blank");
  await expect.poll(() => db.rows("Sessions")[0].status).toBe("abandoned");
  expect(db.rows("Trials")).toHaveLength(1);
  server.close();
});
