"use client";
import { study } from "@/config/study";

/* ---------------- Audio ---------------- */

let ctx: AudioContext | null = null;

export function getAudioContext(): AudioContext | null {
  return ctx;
}

/** Must be called from a user tap/click. Creates and unlocks the AudioContext. */
export async function unlockAudio(): Promise<AudioContext> {
  // iPhone: ask Safari to play even when the silent switch is on (Safari 16.4+).
  const nav = navigator as Navigator & { audioSession?: { type: string } };
  try {
    if (nav.audioSession) nav.audioSession.type = "playback";
  } catch {}
  if (!ctx) {
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AC) throw new Error("This browser cannot play generated sound.");
    ctx = new AC({ latencyHint: "interactive" });
  }
  if (ctx.state !== "running") await ctx.resume();
  // Play one silent sample to fully unlock on iOS.
  const buf = ctx.createBuffer(1, 1, ctx.sampleRate);
  const src = ctx.createBufferSource();
  src.buffer = buf;
  src.connect(ctx.destination);
  src.start();
  if (ctx.state !== "running") throw new Error("Sound could not be started in this browser.");
  return ctx;
}

export function audioLatencies(): { baseMs: number | null; outputMs: number | null } {
  if (!ctx) return { baseMs: null, outputMs: null };
  const base = typeof ctx.baseLatency === "number" ? ctx.baseLatency * 1000 : null;
  const out = typeof ctx.outputLatency === "number" ? ctx.outputLatency * 1000 : null;
  return { baseMs: base, outputMs: out };
}

/** Converts an AudioContext time (seconds) to the performance.now() clock (ms). */
export function contextTimeToPerf(audioCtx: AudioContext, t: number): number {
  if (typeof audioCtx.getOutputTimestamp === "function") {
    const ts = audioCtx.getOutputTimestamp();
    if (ts.contextTime !== undefined && ts.performanceTime !== undefined && ts.performanceTime > 0) {
      return ts.performanceTime + (t - ts.contextTime) * 1000;
    }
  }
  const latency = (audioCtx.outputLatency || audioCtx.baseLatency || 0) * 1000;
  return performance.now() + (t - audioCtx.currentTime) * 1000 + latency;
}

/**
 * Schedules the tone a little ahead (leadMs) so it starts exactly on time,
 * and returns its onset on the performance.now() clock.
 */
export function playTone(leadMs = 30): number {
  if (!ctx) throw new Error("Audio not unlocked");
  const { frequencyHz, durationMs, rampMs, volume } = study.tone;
  const start = ctx.currentTime + leadMs / 1000;
  const dur = durationMs / 1000;
  const ramp = rampMs / 1000;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = "sine";
  osc.frequency.value = frequencyHz;
  gain.gain.setValueAtTime(0, start);
  gain.gain.linearRampToValueAtTime(volume, start + ramp);
  gain.gain.setValueAtTime(volume, start + dur - ramp);
  gain.gain.linearRampToValueAtTime(0, start + dur);
  osc.connect(gain).connect(ctx.destination);
  osc.start(start);
  osc.stop(start + dur + 0.01);
  return contextTimeToPerf(ctx, start);
}

/* ---------------- Screen ---------------- */

/**
 * Changes the element's colour and resolves with the onset timestamp, taken at
 * the next frame (double requestAnimationFrame) so it matches the actual paint.
 */
export function paintAndTimestamp(el: HTMLElement, color: string): Promise<{ triggerTs: number; onsetTs: number }> {
  return new Promise((resolve) => {
    requestAnimationFrame(() => {
      const triggerTs = performance.now();
      el.style.backgroundColor = color;
      requestAnimationFrame(() => resolve({ triggerTs, onsetTs: performance.now() }));
    });
  });
}

/** Measures frame intervals for ~1 s and returns the estimated refresh rate in Hz. */
export function estimateRefreshRate(durationMs = 1000): Promise<number | null> {
  return new Promise((resolve) => {
    const stamps: number[] = [];
    const t0 = performance.now();
    const step = (t: number) => {
      stamps.push(t);
      if (t - t0 < durationMs) requestAnimationFrame(step);
      else {
        const gaps = stamps.slice(1).map((s, i) => s - stamps[i]).sort((a, b) => a - b);
        if (!gaps.length) return resolve(null);
        const med = gaps[Math.floor(gaps.length / 2)];
        resolve(med > 0 ? Math.round((1000 / med) * 100) / 100 : null);
      }
    };
    requestAnimationFrame(step);
  });
}

/* ---------------- Device ---------------- */

export function detectDevice(): "desktop" | "tablet" | "phone" {
  const coarse = window.matchMedia?.("(pointer: coarse)").matches;
  const touch = navigator.maxTouchPoints > 1;
  const ua = navigator.userAgent;
  if (/iPhone|iPod/.test(ua) || (/Android/.test(ua) && /Mobile/.test(ua))) return "phone";
  if (/iPad|Android/.test(ua) || (/Macintosh/.test(ua) && touch)) return "tablet";
  if (coarse && touch) return Math.min(screen.width, screen.height) < 600 ? "phone" : "tablet";
  return "desktop";
}

export function wait(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}
