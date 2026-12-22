import { expect, type Page } from "@playwright/test";
import { FakeSheet } from "./fakeSheet";

/** Answers the app's save requests with the real sheet script. failSaves = how many trial saves fail first. */
export async function fakeSheet(page: Page, failSaves = 0): Promise<FakeSheet> {
  const sheet = new FakeSheet();
  await page.route("http://fake-sheet.test/**", async (route) => {
    const body = route.request().postData() ?? "";
    if (JSON.parse(body).action === "trials" && failSaves-- > 0) return route.abort("failed");
    return route.fulfill({ status: 200, headers: { "access-control-allow-origin": "*" }, json: sheet.post(body) });
  });
  return sheet;
}

/**
 * A robot participant: watches for the green screen or the tone and responds
 * after ~250 ms with SPACE (keyboard) or a touch pointerdown (touch).
 */
export async function installRobot(page: Page, mode: "keyboard" | "touch") {
  await page.addInitScript((mode) => {
    const w = window as unknown as { __robotOn: boolean; __stimCount: number };
    w.__robotOn = false;
    w.__stimCount = 0;
    const respond = () => {
      if (!w.__robotOn) return;
      w.__stimCount++;
      setTimeout(() => {
        const area = document.querySelector('[data-testid="stimulus-area"]');
        if (!area) return;
        if (mode === "keyboard") window.dispatchEvent(new KeyboardEvent("keydown", { code: "Space", key: " ", bubbles: true, cancelable: true }));
        else area.dispatchEvent(new PointerEvent("pointerdown", { pointerType: "touch", bubbles: true, cancelable: true }));
      }, 220 + Math.random() * 80);
    };
    const AC = window.AudioContext;
    const orig = AC.prototype.createOscillator;
    AC.prototype.createOscillator = function () {
      const osc = orig.call(this);
      const start = osc.start.bind(osc);
      osc.start = (when?: number) => { start(when); if (document.querySelector('[data-testid="stimulus-area"]')) respond(); };
      return osc;
    };
    new MutationObserver((muts) => {
      for (const m of muts) {
        const el = m.target as HTMLElement;
        if (el.dataset?.testid === "stimulus-area" && el.style.backgroundColor === "rgb(0, 224, 90)") respond();
      }
    }).observe(document, { attributes: true, attributeFilter: ["style"], subtree: true });
  }, mode);
}

export async function goToSetup(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "Begin" }).click();
  await page.getByLabel("I am 18 or older").check();
  await page.getByRole("button", { name: /I agree/ }).click();
  await expect(page.getByText("About this study")).toBeVisible();
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByLabel("Age in years").fill("34");
  await page.getByLabel("Woman").check();
  await page.getByRole("button", { name: "Continue" }).click();
  await page.locator('input[name="handedness"][value="right"]').check();
  await page.locator('input[name="headphones"][value="no"]').check();
  await page.locator('input[name="responseHand"][value="right"]').check();
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("button", { name: "Play test beep" }).click();
  await page.getByRole("button", { name: "I can hear it" }).click();
}

export async function runPracticeAndMain(page: Page, opts: { earlyTapInMain?: boolean } = {}) {
  await page.getByRole("button", { name: "Start practice" }).click();
  await page.evaluate(() => ((window as unknown as { __robotOn: boolean }).__robotOn = true));
  await expect(page.getByRole("button", { name: "Start the test" })).toBeVisible({ timeout: 90_000 });
  await page.getByRole("button", { name: "Start the test" }).click();
  if (opts.earlyTapInMain) {
    await page.waitForTimeout(1200); // first main trial starts after 800 ms and waits at least 1000 ms more
    await page.keyboard.press("Space");
    await expect(page.getByText("Too early!")).toBeVisible();
  }
  await expect(page.getByText("Your results")).toBeVisible({ timeout: 5 * 60_000 });
}
