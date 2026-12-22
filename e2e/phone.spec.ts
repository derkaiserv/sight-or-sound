import { expect, test } from "@playwright/test";
import { fakeSheet, goToSetup, installRobot, runPracticeAndMain } from "./helpers";

test("full touch run on a phone", async ({ page }) => {
  const db = await fakeSheet(page);
  await installRobot(page, "touch");
  await goToSetup(page);
  await page.getByTestId("response-check").tap();
  await expect(page.getByText("Tapping works")).toBeVisible();
  await page.getByRole("button", { name: "Continue" }).click();
  await runPracticeAndMain(page);
  await page.getByRole("button", { name: "Finish" }).click({ timeout: 60_000 });
  await expect(page.getByTestId("participant-code")).toBeVisible();
  expect(db.rows("Sessions")[0]).toMatchObject({ input_method: "touch", device_type: "phone" });
  expect(db.rows("Trials").filter((t) => t.phase === "main" && t.outcome === "valid").length).toBeGreaterThanOrEqual(28);
});
