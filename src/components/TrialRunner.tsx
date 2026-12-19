"use client";
import { useEffect, useRef, useState } from "react";
import { study, type Outcome, type Phase } from "@/config/study";
import { classify, randomBetween, Requeue, type PlannedTrial } from "@/lib/trials";
import { paintAndTimestamp, playTone, wait } from "@/lib/timing";
import type { TrialRecord } from "@/lib/saveQueue";

const GRAY = "#808080";
const GREEN = "#00e05a";

type Props = {
  phase: Phase;
  plan: PlannedTrial[];
  inputMethod: "keyboard" | "touch";
  isPhone: boolean;
  firstIndex?: number;
  onTrial: (t: TrialRecord) => void;
  onDone: () => void;
};

type Overlay = { kind: "none" } | { kind: "message"; text: string } | { kind: "paused"; rotate: boolean };

/** Fixes Safari versions that report event.timeStamp on the epoch clock. */
function eventTime(e: Event): number {
  const t = e.timeStamp;
  const now = performance.now();
  return t > 0 && t <= now + 1000 ? t : now;
}

export default function TrialRunner({ phase, plan, inputMethod, isPhone, firstIndex = 0, onTrial, onDone }: Props) {
  const areaRef = useRef<HTMLDivElement>(null);
  const [overlay, setOverlay] = useState<Overlay>({ kind: "none" });
  const [progress, setProgress] = useState({ done: 0, total: plan.length });
  const [showCross, setShowCross] = useState(true);
  const resumeRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    let cancelled = false;
    const area = areaRef.current!;
    const queue = [...plan];
    const requeue = new Requeue();

    // Per-trial state shared with the event listeners.
    const st = {
      active: false,
      responseTs: null as number | null,
      onResponse: null as (() => void) | null,
      onInterrupt: null as (() => void) | null,
    };

    const respond = (ts: number) => {
      if (!st.active || st.responseTs !== null) return; // first response only
      st.responseTs = ts;
      st.onResponse?.();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== "Space" && e.key !== " ") return;
      e.preventDefault();
      if (e.repeat || inputMethod !== "keyboard") return; // ignore auto-repeat
      respond(eventTime(e));
    };
    const onPointer = (e: PointerEvent) => {
      e.preventDefault();
      if (inputMethod !== "touch") return;
      respond(eventTime(e));
    };
    const isLandscape = () => isPhone && window.matchMedia("(orientation: landscape)").matches;
    const interrupt = () => st.active && st.onInterrupt?.();
    const onVis = () => document.hidden && interrupt();
    const onOrient = () => isLandscape() && interrupt();

    window.addEventListener("keydown", onKey);
    area.addEventListener("pointerdown", onPointer);
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("blur", interrupt);
    window.addEventListener("resize", onOrient);

    async function pauseUntilReady() {
      const rotate = isLandscape();
      setOverlay({ kind: "paused", rotate });
      await new Promise<void>((resolve) => {
        resumeRef.current = () => {
          if (document.hidden || isLandscape()) {
            setOverlay({ kind: "paused", rotate: isLandscape() });
            return;
          }
          resumeRef.current = null;
          resolve();
        };
      });
      setOverlay({ kind: "none" });
      await wait(600);
    }

    async function runOne(t: PlannedTrial): Promise<{ outcome: Outcome; onset: number | null; resp: number | null; rt: number | null }> {
      area.style.backgroundColor = GRAY;
      setShowCross(true);
      st.responseTs = null;
      st.active = true;

      let interrupted = false;
      const interruptP = new Promise<"interrupt">((r) => (st.onInterrupt = () => ((interrupted = true), r("interrupt"))));
      const responseP = new Promise<"response">((r) => (st.onResponse = () => r("response")));

      // Foreperiod: wait, unless the participant responds early or the trial is interrupted.
      const fp = await Promise.race([wait(t.foreperiodMs).then(() => "fp" as const), responseP, interruptP]);
      if (fp === "interrupt") return { outcome: "interrupted", onset: null, resp: null, rt: null };
      if (fp === "response") return { outcome: "early", onset: null, resp: st.responseTs, rt: null };

      let onset: number;
      if (t.condition === "light") {
        setShowCross(false);
        ({ onsetTs: onset } = await paintAndTimestamp(area, GREEN));
      } else {
        onset = playTone();
      }

      const remaining = Math.max(0, onset + study.trials.responseWindowMs - performance.now());
      const end = await Promise.race([wait(remaining).then(() => "timeout" as const), responseP, interruptP]);
      st.active = false;
      area.style.backgroundColor = GRAY;
      setShowCross(true);
      if (end === "interrupt" || interrupted) return { outcome: "interrupted", onset, resp: null, rt: null };
      const c = classify(onset, st.responseTs);
      return { outcome: c.outcome, onset, resp: st.responseTs, rt: c.rtMs };
    }

    (async () => {
      await wait(800);
      let index = firstIndex;
      let done = 0;
      while (queue.length && !cancelled) {
        if (document.hidden || isLandscape()) await pauseUntilReady();
        const t = queue.shift()!;
        const r = await runOne(t);
        st.active = false;
        if (cancelled) return;

        onTrial({
          id: crypto.randomUUID(),
          phase,
          trial_index: index++,
          condition: t.condition,
          foreperiod_ms: t.foreperiodMs,
          onset_ts: r.onset,
          response_ts: r.resp,
          rt_ms: r.rt,
          outcome: r.outcome,
        });

        if (requeue.shouldRequeue(phase, r.outcome)) {
          queue.push({ ...t, requeued: true, foreperiodMs: Math.round(randomBetween(study.trials.foreperiodMs.min, study.trials.foreperiodMs.max)) });
        }
        if (r.outcome !== "interrupted") done++;
        setProgress({ done, total: done + queue.length });

        if (r.outcome === "interrupted") {
          await pauseUntilReady();
          continue;
        }

        let text = "Next…";
        if (r.outcome === "early") text = "Too early!";
        else if (phase === "practice") text = r.outcome === "valid" ? `${Math.round(r.rt!)} ms` : "Too slow";
        setShowCross(false);
        setOverlay({ kind: "message", text });
        const gap = randomBetween(study.trials.gapMs.min, study.trials.gapMs.max);
        await wait(r.outcome === "early" || phase === "practice" ? Math.max(gap, 1200) : gap);
        setOverlay({ kind: "none" });
      }
      if (!cancelled) onDone();
    })();

    return () => {
      cancelled = true;
      st.active = false;
      window.removeEventListener("keydown", onKey);
      area.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("blur", interrupt);
      window.removeEventListener("resize", onOrient);
    };
    // Runs once per block.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div
      ref={areaRef}
      data-testid="stimulus-area"
      className="fixed inset-0 z-50 flex select-none items-center justify-center overflow-hidden"
      style={{ backgroundColor: GRAY, touchAction: "none", WebkitUserSelect: "none" }}
      onContextMenu={(e) => e.preventDefault()}
    >
      {showCross && overlay.kind === "none" && <span aria-hidden className="text-4xl font-light text-neutral-900">+</span>}
      {overlay.kind === "message" && (
        <span data-testid="trial-message" className="text-3xl font-semibold text-white drop-shadow">
          {overlay.text}
        </span>
      )}
      {overlay.kind === "paused" && (
        <div className="mx-6 rounded-2xl bg-white/95 p-6 text-center text-neutral-900 shadow-lg">
          <p className="text-lg font-semibold">{overlay.rotate ? "Please hold your phone upright" : "Paused"}</p>
          <p className="mt-2 text-base">
            {overlay.rotate ? "Turn your phone back to portrait to continue." : "The page lost focus, so that trial will be repeated."}
          </p>
          <button
            className="mt-4 min-h-12 w-full rounded-xl bg-emerald-600 px-4 text-lg font-semibold text-white"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={() => resumeRef.current?.()}
          >
            Continue
          </button>
        </div>
      )}
      {phase === "main" && (
        <span data-testid="progress" className="absolute bottom-4 right-4 text-sm text-neutral-200">
          {Math.min(progress.done + 1, progress.total)} / {progress.total}
        </span>
      )}
    </div>
  );
}
