import { study, type Condition, type Outcome, type Phase } from "@/config/study";

export type PlannedTrial = {
  phase: Phase;
  condition: Condition;
  foreperiodMs: number;
  requeued?: boolean;
};

type Rng = () => number;

export function shuffle<T>(arr: T[], rng: Rng = Math.random): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function longestRun(list: Condition[]): number {
  let best = 0;
  let run = 0;
  for (let i = 0; i < list.length; i++) {
    run = i > 0 && list[i] === list[i - 1] ? run + 1 : 1;
    best = Math.max(best, run);
  }
  return best;
}

/** n of each condition, shuffled, with no run longer than maxRun. */
export function conditionOrder(n: number, maxRun: number, rng: Rng = Math.random): Condition[] {
  const base: Condition[] = [...Array(n).fill("light"), ...Array(n).fill("sound")];
  for (let attempt = 0; attempt < 10000; attempt++) {
    const order = shuffle(base, rng);
    if (longestRun(order) <= maxRun) return order;
  }
  // Fallback (practically unreachable): alternate.
  return base.map((_, i) => (i % 2 === 0 ? "light" : "sound"));
}

export function randomBetween(min: number, max: number, rng: Rng = Math.random): number {
  return min + rng() * (max - min);
}

export function buildTrials(phase: Phase, perCondition: number, rng: Rng = Math.random): PlannedTrial[] {
  const { maxSameInARow, foreperiodMs } = study.trials;
  return conditionOrder(perCondition, maxSameInARow, rng).map((condition) => ({
    phase,
    condition,
    foreperiodMs: Math.round(randomBetween(foreperiodMs.min, foreperiodMs.max, rng)),
  }));
}

/**
 * Classify a response.
 * - responseTs before the stimulus was triggered -> early
 * - no response within the window -> miss
 * - otherwise valid
 */
export function classify(
  onsetTs: number | null,
  responseTs: number | null,
  windowMs: number = study.trials.responseWindowMs,
): { outcome: Exclude<Outcome, "interrupted">; rtMs: number | null } {
  if (responseTs !== null && (onsetTs === null || responseTs < onsetTs)) {
    return { outcome: "early", rtMs: null };
  }
  if (onsetTs === null || responseTs === null) return { outcome: "miss", rtMs: null };
  const rt = responseTs - onsetTs;
  if (rt > windowMs) return { outcome: "miss", rtMs: null };
  return { outcome: "valid", rtMs: Math.round(rt * 100) / 100 };
}

/** Re-queue policy: main-phase early/interrupted trials go to the end, up to the session limit. */
export class Requeue {
  used = 0;
  constructor(public readonly limit: number = study.trials.maxExtraTrials) {}
  shouldRequeue(phase: Phase, outcome: Outcome): boolean {
    if (phase !== "main") return false;
    if (outcome !== "early" && outcome !== "interrupted") return false;
    if (this.used >= this.limit) return false;
    this.used++;
    return true;
  }
}

export function median(values: number[]): number | null {
  if (!values.length) return null;
  const s = [...values].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/** Number of "Too early!" responses in one phase, including those on repeated trials. */
export function countEarly(trials: { phase: Phase; outcome: Outcome }[], phase: Phase): number {
  return trials.filter((t) => t.phase === phase && t.outcome === "early").length;
}
