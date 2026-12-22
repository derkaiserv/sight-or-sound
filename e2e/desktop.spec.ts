import { expect, test } from "@playwright/test";
import { fakeSupabase, goToSetup, installRobot, runPracticeAndMain } from "./helpers";

test("declining consent saves nothing", async ({ page }) => {
  const db = await fakeSupabase(page);
  await page.goto("/");
  await page.getByRole("button", { name: "Begin" }).click();
  await page.getByRole("button", { name: "Start" }).click();
  await page.getByRole("button", { name: "Decline" }).click();
  await expect(page.getByText("Nothing has been saved")).toBeVisible();
  expect(db.sessions).toHaveLength(0);
});

test("under-18 age stops before anything is saved", async ({ page }) => {
  const db = await fakeSupabase(page);
  await page.goto("/");
  await page.getByRole("button", { name: "Begin" }).click();
  await page.getByRole("button", { name: "Start" }).click();
  await page.getByLabel("I am 18 or older").check();
  await page.getByRole("button", { name: /I agree/ }).click();
  await page.getByLabel("Age in years").fill("16");
  await page.getByRole("radio", { name: "Man", exact: true }).check();
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByText("only for adults")).toBeVisible();
  expect(db.sessions).toHaveLength(0);
});

test("full keyboard run, with save failures that recover", async ({ page }) => {
  const db = await fakeSupabase(page, 3);
  await installRobot(page, "keyboard");
  await goToSetup(page);
  await page.keyboard.press("Space");
  await expect(page.getByText("Space bar works")).toBeVisible();
  await page.getByRole("button", { name: "Continue" }).click();
  await runPracticeAndMain(page, { earlyTapInMain: true });
  await expect(page.getByTestId("too-early")).toHaveText("1");

  await page.getByRole("button", { name: "Finish" }).click({ timeout: 60_000 });
  await expect(page.getByTestId("participant-code")).toHaveText("RT-AB12");

  const s = db.sessions[0] as Record<string, unknown>;
  expect(s).toMatchObject({ age_years: "34", gender: "woman", input_method: "keyboard", device_type: "desktop" });
  const main = db.trials.filter((t) => t.phase === "main");
  const practice = db.trials.filter((t) => t.phase === "practice");
  expect(practice).toHaveLength(6);
  expect(main.filter((t) => t.outcome === "valid").length).toBeGreaterThanOrEqual(28);
  expect(main.filter((t) => t.condition === "light" && t.outcome !== "interrupted").length).toBeGreaterThanOrEqual(15);
  expect(new Set(db.trials.map((t) => t.id)).size).toBe(db.trials.length);
  expect(db.updates).toContainEqual({ status: "completed", too_early_main: 1, too_early_practice: 0 });
});

test("tab hidden mid-trial marks the trial interrupted and re-queues it", async ({ page }) => {
  const db = await fakeSupabase(page);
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
  await expect.poll(() => db.trials.some((t) => t.phase === "main" && t.outcome === "interrupted")).toBe(true);
  // The interrupted trial is repeated, so the test still ends with 30 counted trials.
  await expect(page.getByTestId("progress")).toHaveText(/\/ 30/);
  await expect(page.getByText("Paused")).toBeHidden();
});
