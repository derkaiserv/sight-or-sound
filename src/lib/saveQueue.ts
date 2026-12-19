"use client";
import { demoMode, supabase, supabaseRest } from "@/lib/supabase";
import type { Condition, Outcome, Phase } from "@/config/study";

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

export type SessionRef = { id: string; secret: string; code: string };

const KEY = "rt-portal-pending";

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
    void this.flush();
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
    if (this.pending.length && !this.retryTimer) return this.flush();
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

async function defaultSend(session: SessionRef, trials: TrialRecord[]) {
  if (demoMode) return;
  const { error } = await supabase().rpc("save_trials", {
    p_session: session.id,
    p_secret: session.secret,
    p_trials: trials,
  });
  if (error) throw error;
}

export async function startSession(payload: Record<string, unknown>): Promise<SessionRef> {
  const secret = crypto.randomUUID();
  if (demoMode) {
    return { id: crypto.randomUUID(), secret, code: "RT-DEMO" };
  }
  // Retry quietly a few times before giving up.
  let lastErr: unknown;
  for (let i = 0; i < 4; i++) {
    const { data, error } = await supabase().rpc("start_session", { p: { ...payload, client_secret: secret } });
    if (!error && data?.[0]) return { id: data[0].session_id, secret, code: data[0].participant_code };
    lastErr = error;
    await new Promise((r) => setTimeout(r, 800 * (i + 1)));
  }
  throw lastErr;
}

export async function updateSession(session: SessionRef, p: Record<string, unknown>) {
  if (demoMode) return;
  for (let i = 0; i < 4; i++) {
    const { error } = await supabase().rpc("update_session", { p_session: session.id, p_secret: session.secret, p });
    if (!error) return;
    await new Promise((r) => setTimeout(r, 800 * (i + 1)));
  }
}

/** Used when the page is closed mid-study: marks the session abandoned without waiting. */
export function markAbandonedOnExit(session: SessionRef) {
  if (demoMode || !supabaseRest.url) return;
  try {
    fetch(`${supabaseRest.url}/rest/v1/rpc/update_session`, {
      method: "POST",
      keepalive: true,
      headers: {
        "Content-Type": "application/json",
        apikey: supabaseRest.key!,
        Authorization: `Bearer ${supabaseRest.key}`,
      },
      body: JSON.stringify({ p_session: session.id, p_secret: session.secret, p: { status: "abandoned" } }),
    });
  } catch {}
}
