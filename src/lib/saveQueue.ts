"use client";
import { study, type Condition, type Outcome, type Phase } from "@/config/study";

/** Web address of the Google Sheet script. */
const dataUrl: string = process.env.NEXT_PUBLIC_DATA_URL || study.dataUrl;

/** True when no Sheet is connected: the study still runs, but nothing is saved. */
export const demoMode = !dataUrl;

export type TrialRecord = {
  id: string;
  phase: Phase;
  trial_index: number;
  condition: Condition;
  foreperiod_ms: number;
  onset_ts: number | null;
  response_ts: number | null;
  rt_ms: number | null;
  outcome: Outcome;
};

/** The id is random and known only to this browser and the Sheet, so nobody else can add to the session. */
export type SessionRef = { id: string; code: string };

const KEY = "rt-portal-pending";
/** Trials are uploaded in small groups; the rest go when the test ends or the page is closed. */
const GROUP = 5;

/**
 * Keeps every trial in the browser and uploads it in the background.
 * Failures are retried quietly; the participant never sees an error mid-test.
 */
export class SaveQueue {
  private pending: TrialRecord[] = [];
  private all: TrialRecord[] = [];
  private busy = false;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private delay = 1000;

  constructor(private session: SessionRef, private send = defaultSend) {
    try {
      const saved = JSON.parse(localStorage.getItem(KEY) || "null");
      if (saved?.sessionId === session.id) this.pending = saved.trials;
    } catch {}
  }

  get trials(): TrialRecord[] {
    return this.all;
  }
  get pendingCount(): number {
    return this.pending.length;
  }

  add(t: TrialRecord) {
    this.all.push(t);
    this.pending.push(t);
    this.persist();
    if (this.pending.length >= GROUP) void this.flush();
  }

  /** Trials that have not been confirmed as saved yet. */
  get unsaved(): TrialRecord[] {
    return this.pending;
  }

  private persist() {
    try {
      localStorage.setItem(KEY, JSON.stringify({ sessionId: this.session.id, trials: this.pending }));
    } catch {}
  }

  /** Tries to upload everything pending. Resolves true when nothing is left. */
  async flush(): Promise<boolean> {
    if (this.busy) return this.pending.length === 0;
    if (!this.pending.length) return true;
    this.busy = true;
    const batch = [...this.pending];
    try {
      await this.send(this.session, batch);
      const sent = new Set(batch.map((t) => t.id));
      this.pending = this.pending.filter((t) => !sent.has(t.id));
      this.persist();
      this.delay = 1000;
    } catch {
      if (!this.retryTimer) {
        this.retryTimer = setTimeout(() => {
          this.retryTimer = null;
          void this.flush();
        }, this.delay);
        this.delay = Math.min(this.delay * 2, 15000);
      }
    } finally {
      this.busy = false;
    }
    if (this.pending.length >= GROUP && !this.retryTimer) return this.flush();
    return this.pending.length === 0;
  }

  /** Keeps trying until saved or the timeout passes. */
  async flushUntilDone(timeoutMs = 20000): Promise<boolean> {
    const end = Date.now() + timeoutMs;
    while (Date.now() < end) {
      if (await this.flush()) return true;
      await new Promise((r) => setTimeout(r, 1500));
    }
    return this.pending.length === 0;
  }
}

/**
 * Sends one message to the Google Sheet script. Plain text avoids a browser
 * pre-check (CORS preflight) that Google Apps Script cannot answer.
 */
async function post(message: Record<string, unknown>): Promise<{ participant_code?: string }> {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), 30000);
  try {
    const res = await fetch(dataUrl, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify(message),
      signal: abort.signal,
    });
    const reply = await res.json();
    if (!reply.ok) throw new Error(reply.error || "not saved");
    return reply;
  } finally {
    clearTimeout(timer);
  }
}

async function withRetry<T>(run: () => Promise<T>, tries = 4): Promise<T> {
  for (let i = 1; ; i++) {
    try {
      return await run();
    } catch (e) {
      if (i >= tries) throw e;
      await new Promise((r) => setTimeout(r, 800 * i));
    }
  }
}

async function defaultSend(session: SessionRef, trials: TrialRecord[]) {
  if (demoMode) return;
  await post({ action: "trials", session_id: session.id, trials });
}

export async function startSession(participant: Record<string, unknown>): Promise<SessionRef> {
  const id = crypto.randomUUID();
  if (demoMode) return { id, code: "RT-DEMO" };
  const reply = await withRetry(() => post({ action: "start", session_id: id, participant }));
  return { id, code: reply.participant_code! };
}

/** Marks the session completed. Throws if it could not be saved. */
export async function finishSession(session: SessionRef) {
  if (demoMode) return;
  await withRetry(() => post({ action: "finish", session_id: session.id }));
}

/** Page closed mid-study: sends what is left and marks the session abandoned, without waiting. */
export function markAbandonedOnExit(session: SessionRef, trials: TrialRecord[]) {
  if (demoMode) return;
  try {
    void fetch(dataUrl, {
      method: "POST",
      keepalive: true,
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({ action: "abandon", session_id: session.id, trials }),
    }).catch(() => {});
  } catch {}
}
