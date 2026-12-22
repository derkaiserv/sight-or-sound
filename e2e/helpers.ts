import { expect, type Page } from "@playwright/test";

export type FakeDb = { sessions: Record<string, unknown>[]; trials: Record<string, unknown>[]; updates: unknown[]; failSaves: number };

/** Answers the app's Supabase calls in memory. failSaves = how many save_trials calls fail first. */
export async function fakeSupabase(page: Page, failSaves = 0): Promise<FakeDb> {
  const db: FakeDb = { sessions: [], trials: [], updates: [], failSaves };
  await page.route("http://fake-supabase.test/**", async (route) => {
    const url = route.request().url();
    const body = route.request().postDataJSON?.() ?? {};
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    if (url.endsWith("/rpc/start_session")) {
      db.sessions.push(body.p);
      return route.fulfill({ status: 200, headers: cors, json: [{ session_id: "11111111-1111-4111-8111-111111111111", participant_code: "RT-AB12" }] });
    }
    if (url.endsWith("/rpc/save_trials")) {
      if (db.failSaves > 0) { db.failSaves--; return route.abort("failed"); }
      const ids = new Set(db.trials.map((t) => t.id));
      for (const t of body.p_trials) if (!ids.has(t.id)) db.trials.push(t);
      return route.fulfill({ status: 200, headers: cors, json: body.p_trials.length });
    }
    if (url.endsWith("/rpc/update_session")) {
      db.updates.push(body.p);
      return route.fulfill({ status: 204, headers: cors, body: "" });
    }
    return route.fulfill({ status: 404, headers: cors, body: "" });
  });
  return db;
}
const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" };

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
  await page.getByRole("button", { name: "Start" }).click();
  await page.getByLabel("I am 18 or older").check();
  await page.getByRole("button", { name: /I agree/ }).click();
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
