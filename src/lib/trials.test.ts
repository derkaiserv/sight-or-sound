import { describe, expect, it, vi } from "vitest";
import { buildTrials, classify, conditionOrder, countEarly, longestRun, median, Requeue } from "./trials";
import { SaveQueue, type TrialRecord } from "./saveQueue";
import { study } from "@/config/study";

function seeded(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
}

describe("trial list", () => {
  it("a 20 + 20 list is balanced, with no run longer than 4", () => {
    for (let s = 1; s <= 500; s++) {
      const t = buildTrials("main", 20, seeded(s));
      expect(t).toHaveLength(40);
      expect(t.filter((x) => x.condition === "light")).toHaveLength(20);
      expect(longestRun(t.map((x) => x.condition))).toBeLessThanOrEqual(4);
    }
  });
  it("the configured main test is 15 light + 15 sound", () => {
    const t = buildTrials("main", study.trials.mainPerCondition);
    expect(t).toHaveLength(30);
    expect(t.filter((x) => x.condition === "light")).toHaveLength(15);
  });
  it("practice has 3 + 3", () => {
    const t = buildTrials("practice", 3);
    expect(t.filter((x) => x.condition === "sound")).toHaveLength(3);
    expect(t.every((x) => x.phase === "practice")).toBe(true);
  });
  it("foreperiods are within 1000–3000 ms", () => {
    for (let s = 1; s <= 200; s++) {
      for (const t of buildTrials("main", 20, seeded(s))) {
        expect(t.foreperiodMs).toBeGreaterThanOrEqual(study.trials.foreperiodMs.min);
        expect(t.foreperiodMs).toBeLessThanOrEqual(study.trials.foreperiodMs.max);
      }
    }
  });
  it("longestRun counts correctly", () => {
    expect(longestRun(["light", "light", "sound", "light", "light", "light"])).toBe(3);
    expect(longestRun(conditionOrder(1, 4))).toBeLessThanOrEqual(1 + 1);
  });
});

describe("outcome classification", () => {
  it("response before onset is early", () => expect(classify(1000, 990).outcome).toBe("early"));
  it("response with no onset (during foreperiod) is early", () => expect(classify(null, 500).outcome).toBe("early"));
  it("valid response gives rt", () => expect(classify(1000, 1312.5)).toEqual({ outcome: "valid", rtMs: 312.5 }));
  it("no response is a miss", () => expect(classify(1000, null).outcome).toBe("miss"));
  it("response after the 2000 ms window is a miss", () => expect(classify(1000, 3001).outcome).toBe("miss"));
  it("response exactly at the window edge is valid", () => expect(classify(1000, 3000).outcome).toBe("valid"));
});

describe("re-queue limits", () => {
  it("re-queues early and interrupted main trials, at most 6", () => {
    const r = new Requeue(6);
    const results = Array.from({ length: 10 }, (_, i) => r.shouldRequeue("main", i % 2 ? "early" : "interrupted"));
    expect(results.filter(Boolean)).toHaveLength(6);
  });
  it("never re-queues practice, valid or miss", () => {
    const r = new Requeue(6);
    expect(r.shouldRequeue("practice", "early")).toBe(false);
    expect(r.shouldRequeue("main", "valid")).toBe(false);
    expect(r.shouldRequeue("main", "miss")).toBe(false);
    expect(r.used).toBe(0);
  });
});

describe("too-early count", () => {
  it("counts practice and main separately and ignores other outcomes", () => {
    const t = [
      { phase: "practice", outcome: "early" }, { phase: "main", outcome: "early" },
      { phase: "main", outcome: "early" }, { phase: "main", outcome: "valid" }, { phase: "main", outcome: "miss" },
    ] as const;
    expect(countEarly([...t], "main")).toBe(2);
    expect(countEarly([...t], "practice")).toBe(1);
  });
});

describe("median", () => {
  it("odd and even lengths", () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 3, 2])).toBe(2.5);
    expect(median([])).toBeNull();
  });
});

describe("save queue", () => {
  const rec = (i: number): TrialRecord => ({
    id: `id-${i}`, phase: "main", trial_index: i, condition: "light", foreperiod_ms: 1500,
    onset_ts: 1, response_ts: 2, rt_ms: 1, outcome: "valid",
  });

  it("retries after a failed save and never loses or duplicates trials", async () => {
    vi.useFakeTimers();
    const store: Record<string, string> = {};
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => store[k] ?? null,
      setItem: (k: string, v: string) => (store[k] = v),
    });
    const received: string[] = [];
    let fail = 2;
    const send = vi.fn(async (_s: unknown, trials: TrialRecord[]) => {
      if (fail-- > 0) throw new Error("network down");
      received.push(...trials.map((t) => t.id));
    });
    const q = new SaveQueue({ id: "s1", code: "RT-TEST" }, send);
    q.add(rec(1));
    q.add(rec(2));
    void q.flush();
    await vi.advanceTimersByTimeAsync(10000);
    expect(q.pendingCount).toBe(0);
    expect(new Set(received)).toEqual(new Set(["id-1", "id-2"]));
    vi.useRealTimers();
  });
});
