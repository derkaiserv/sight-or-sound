"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { study } from "@/config/study";
import { Button, Card, Choice, Screen } from "@/components/ui";
import TrialRunner from "@/components/TrialRunner";
import Confetti from "@/components/Confetti";
import { buildTrials, countEarly, median } from "@/lib/trials";
import { audioLatencies, detectDevice, estimateRefreshRate, playTone, unlockAudio } from "@/lib/timing";
import { markAbandonedOnExit, SaveQueue, startSession, updateSession, type SessionRef } from "@/lib/saveQueue";
import { demoMode } from "@/lib/supabase";

type Step =
  | "intro" | "welcome" | "consent" | "declined" | "demographics" | "underage" | "about"
  | "setup" | "instructions" | "practice" | "ready" | "main" | "results" | "thanks" | "unsupported";

type Answers = {
  age: string;
  agePreferNot: boolean;
  gender: string | null;
  handedness: "right" | "left" | "both" | null;
  headphones: "yes" | "no" | null;
  responseHand: "right" | "left" | null;
};

export default function ParticipantFlow() {
  const [step, setStep] = useState<Step>("intro");
  const [answers, setAnswers] = useState<Answers>({
    age: "", agePreferNot: false, gender: null, handedness: null, headphones: null, responseHand: null,
  });
  const [inputMethod, setInputMethod] = useState<"keyboard" | "touch">("keyboard");
  const [session, setSession] = useState<SessionRef | null>(null);
  const [unsupportedReason, setUnsupportedReason] = useState("");
  const queueRef = useRef<SaveQueue | null>(null);
  const device = useMemo(() => (typeof window === "undefined" ? "desktop" : detectDevice()), []);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [step]);

  // Closing the page before the end marks the session abandoned (partial data is kept).
  useEffect(() => {
    if (!session) return;
    const onHide = (e: PageTransitionEvent) => {
      if (!e.persisted && step !== "thanks" && step !== "results") markAbandonedOnExit(session);
    };
    window.addEventListener("pagehide", onHide);
    return () => window.removeEventListener("pagehide", onHide);
  }, [session, step]);

  const record = (t: Parameters<SaveQueue["add"]>[0]) => queueRef.current?.add(t);

  switch (step) {
    case "intro":
      return <Intro onBegin={() => setStep("welcome")} />;

    case "welcome":
      return (
        <Screen title="About this study">
          {demoMode && <DemoBanner />}
          <StimulusPicture labels={["Wait", "Green → respond", "Beep → respond"]} />
          <p>{study.description}</p>
          <p className="font-medium text-neutral-900">It takes about {study.estimatedMinutes} minutes.</p>
          <p>You can take part on a laptop, tablet or phone. Please find a quiet place.</p>
          <div className="mt-auto pt-6"><Button onClick={() => setStep("consent")}>Start</Button></div>
        </Screen>
      );

    case "consent":
      return <Consent onAgree={() => setStep("demographics")} onDecline={() => setStep("declined")} />;

    case "declined":
      return (
        <Screen title="Thank you">
          <p>You chose not to take part. Nothing has been saved. You can close this page now.</p>
        </Screen>
      );

    case "demographics":
      return (
        <Demographics
          answers={answers}
          setAnswers={setAnswers}
          onUnderage={() => setStep("underage")}
          onNext={() => setStep("about")}
        />
      );

    case "underage":
      return (
        <Screen title="Thank you for your interest">
          <p>This study is only for adults aged {study.demographics.minAge} or older, so you can’t take part. Nothing has been saved. You can close this page now.</p>
        </Screen>
      );

    case "about":
      return (
        <Screen title="About you" step="3 quick questions">
          <Choice legend="Which is your dominant hand?" name="handedness" value={answers.handedness}
            options={[{ value: "right", label: "Right" }, { value: "left", label: "Left" }, { value: "both", label: "Both" }]}
            onChange={(v) => setAnswers({ ...answers, handedness: v })} />
          <Choice legend="Are you wearing headphones?" name="headphones" value={answers.headphones}
            options={[{ value: "yes", label: "Yes" }, { value: "no", label: "No" }]}
            onChange={(v) => setAnswers({ ...answers, headphones: v })} />
          <Choice legend="Which hand will you use to respond?" name="responseHand" value={answers.responseHand}
            options={[{ value: "right", label: "Right" }, { value: "left", label: "Left" }]}
            onChange={(v) => setAnswers({ ...answers, responseHand: v })} />
          <div className="mt-auto pt-6">
            <Button disabled={!answers.handedness || !answers.headphones || !answers.responseHand} onClick={() => setStep("setup")}>
              Continue
            </Button>
          </div>
        </Screen>
      );

    case "setup":
      return (
        <Setup
          device={device}
          onUnsupported={(r) => { setUnsupportedReason(r); setStep("unsupported"); }}
          onReady={async (info) => {
            setInputMethod(info.inputMethod);
            const lat = audioLatencies();
            const s = await startSession({
              consent_version: study.consent.version,
              age_years: answers.agePreferNot ? "" : answers.age,
              gender: answers.gender,
              handedness: answers.handedness,
              response_hand: answers.responseHand,
              headphones: answers.headphones === "yes",
              input_method: info.inputMethod,
              device_type: device,
              user_agent: navigator.userAgent,
              screen_width: screen.width,
              screen_height: screen.height,
              refresh_rate_hz: info.refreshHz,
              audio_base_latency_ms: lat.baseMs,
              audio_output_latency_ms: lat.outputMs,
            });
            setSession(s);
            queueRef.current = new SaveQueue(s);
            setStep("instructions");
          }}
        />
      );

    case "unsupported":
      return (
        <Screen title="Sorry, this device can’t run the study">
          <p>{unsupportedReason}</p>
          <p>Please try again with an up-to-date Chrome, Safari, Firefox or Edge. Nothing from the test has been recorded.</p>
        </Screen>
      );

    case "instructions":
      return <Instructions inputMethod={inputMethod} onNext={() => setStep("practice")} />;

    case "practice":
      return (
        <TrialRunner key="practice" phase="practice" inputMethod={inputMethod} isPhone={device === "phone"}
          plan={buildTrials("practice", study.trials.practicePerCondition)}
          onTrial={record} onDone={() => setStep("ready")} />
      );

    case "ready":
      return (
        <Screen title="Practice over - well done!">
          <p>Now the real test: {study.trials.mainPerCondition * 2} trials. You won’t see your times until the end.</p>
          <p>Respond as fast as you can when the screen turns <b>green</b> or you hear the <b>beep</b>. Don’t guess.</p>
          <div className="mt-auto pt-6"><Button onClick={() => setStep("main")}>Start the test</Button></div>
        </Screen>
      );

    case "main":
      return (
        <TrialRunner key="main" phase="main" inputMethod={inputMethod} isPhone={device === "phone"}
          plan={buildTrials("main", study.trials.mainPerCondition)}
          onTrial={record} onDone={() => setStep("results")} />
      );

    case "results":
      return <Results queue={queueRef.current!} session={session!} onNext={() => setStep("thanks")} />;

    case "thanks":
      return (
        <Screen title="Thank you!">
          <Confetti />
          {study.debrief.map((p, i) => <p key={i}>{p}</p>)}
          <Card>
            <p className="text-sm text-neutral-500">Your anonymous participant code</p>
            <p data-testid="participant-code" className="mt-1 font-mono text-3xl font-bold tracking-wider text-neutral-900">{session?.code}</p>
            <p className="mt-2 text-sm">Write this down if you may want your data removed later.</p>
          </Card>
          <p>You can close this page now.</p>
        </Screen>
      );
  }
}

/* ------------------------------------------------------------------ */

function Intro({ onBegin }: { onBegin: () => void }) {
  const big = "font-extrabold leading-none tracking-tight text-[clamp(52px,17vw,80px)]";
  return (
    <main className="flex min-h-dvh flex-col bg-white">
      <div className="flex flex-1 items-end bg-[#e3f9ea] px-6 pb-5 sm:px-10">
        <h1 className="sr-only">{study.title}</h1>
        <span aria-hidden className={`${big} text-emerald-600`}>Sight</span>
      </div>
      <div className="flex flex-1 flex-col px-6 pb-10 pt-5 sm:px-10">
        <p aria-hidden className={`${big} flex items-center gap-3 whitespace-nowrap text-neutral-900`}>
          or Sound
          <svg viewBox="0 0 24 24" className="size-[0.7em] shrink-0" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
            <path d="M4 9v6h4l5 4V5L8 9H4z" fill="currentColor" /><path d="M16 9a4 4 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11" />
          </svg>
        </p>
        <p className="mt-5 text-lg text-neutral-600">by <span className="font-semibold text-neutral-900">{study.author}</span></p>
        <p className="mt-2 text-lg text-neutral-600">A {study.estimatedMinutes}-minute reaction-time study</p>
        <div className="mx-auto mt-auto w-full max-w-xl pt-8"><Button onClick={onBegin}>Begin</Button></div>
      </div>
    </main>
  );
}

function DemoBanner() {
  return (
    <p className="rounded-xl bg-amber-100 px-4 py-3 text-sm text-amber-900">
      Demo mode: the database is not connected yet, so results are not saved.
    </p>
  );
}

/** Shows **text** in bold. */
function RichText({ text }: { text: string }) {
  return <>{text.split("**").map((part, i) => (i % 2 ? <strong key={i} className="font-bold text-neutral-900">{part}</strong> : part))}</>;
}

function Consent({ onAgree, onDecline }: { onAgree: () => void; onDecline: () => void }) {
  const [adult, setAdult] = useState(false);
  return (
    <Screen title="Consent" step={`Version ${study.consent.version}`}>
      <Card>
        <div className="flex max-h-[45dvh] flex-col gap-3 overflow-y-auto pr-1 text-[15px] sm:text-base">
          {study.consent.text.map((p, i) => <p key={i}><RichText text={p} /></p>)}
        </div>
      </Card>
      {[
        { v: adult, set: setAdult, label: "I am 18 or older" },
      ].map((c) => (
        <label key={c.label} className="flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border border-neutral-300 bg-white px-4">
          <input type="checkbox" checked={c.v} onChange={(e) => c.set(e.target.checked)} className="size-5 accent-emerald-600" />
          <span className="font-medium text-neutral-900">{c.label}</span>
        </label>
      ))}
      <div className="mt-auto flex flex-col gap-3 pt-6">
        <Button disabled={!adult} onClick={onAgree}>I agree — continue</Button>
        <Button variant="secondary" onClick={onDecline}>Decline</Button>
      </div>
    </Screen>
  );
}

function Demographics({
  answers, setAnswers, onNext, onUnderage,
}: { answers: Answers; setAnswers: (a: Answers) => void; onNext: () => void; onUnderage: () => void }) {
  const { minAge, maxAge, genderOptions } = study.demographics;
  const n = Number(answers.age);
  const ageValid = answers.agePreferNot || (/^\d{1,3}$/.test(answers.age) && n >= 1 && n <= maxAge);
  const canGo = ageValid && !!answers.gender;
  return (
    <Screen title="Age and gender" step="2 questions">
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 font-semibold text-neutral-900">How old are you?</legend>
        <input
          type="number" inputMode="numeric" min={minAge} max={maxAge} placeholder="Age in years"
          aria-label="Age in years" disabled={answers.agePreferNot} value={answers.age}
          onChange={(e) => setAnswers({ ...answers, age: e.target.value.slice(0, 3) })}
          className="min-h-12 rounded-xl border border-neutral-300 bg-white px-4 text-lg disabled:bg-neutral-100"
        />
        {answers.age && !answers.agePreferNot && !ageValid && <p className="text-sm text-red-700">Please enter a number between {minAge} and {maxAge}.</p>}
        <label className="flex min-h-12 cursor-pointer items-center gap-3">
          <input type="checkbox" checked={answers.agePreferNot} className="size-5 accent-emerald-600"
            onChange={(e) => setAnswers({ ...answers, agePreferNot: e.target.checked, age: "" })} />
          <span>Prefer not to say</span>
        </label>
      </fieldset>
      <Choice legend="What is your gender?" name="gender" value={answers.gender} options={[...genderOptions]}
        onChange={(v) => setAnswers({ ...answers, gender: v })} />
      <div className="mt-auto pt-6">
        <Button disabled={!canGo} onClick={() => (!answers.agePreferNot && n < minAge ? onUnderage() : onNext())}>Continue</Button>
      </div>
    </Screen>
  );
}

function Setup({
  device, onReady, onUnsupported,
}: {
  device: string;
  onReady: (i: { inputMethod: "keyboard" | "touch"; refreshHz: number | null }) => Promise<void>;
  onUnsupported: (reason: string) => void;
}) {
  const [sound, setSound] = useState<"idle" | "played" | "ok" | "cant">("idle");
  const [input, setInput] = useState<"keyboard" | "touch" | null>(null);
  const [refresh, setRefresh] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const touchDevice = device !== "desktop";
  const canFullscreen = typeof document !== "undefined" && !!document.fullscreenEnabled;

  useEffect(() => {
    estimateRefreshRate().then(setRefresh);
  }, []);

  useEffect(() => {
    if (sound !== "ok" || input) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.code === "Space") { e.preventDefault(); if (!e.repeat) setInput("keyboard"); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [sound, input]);

  const play = async () => {
    try {
      await unlockAudio();
      playTone(50);
      setSound("played");
    } catch (e) {
      onUnsupported(`Sound could not be turned on in this browser (${(e as Error).message}). The study needs sound.`);
    }
  };

  return (
    <Screen title="Quick setup" step="Before we start">
      <Card>
        <h2 className="mb-2 text-lg font-semibold text-neutral-900">1. Sound check</h2>
        <p className="mb-3">Turn your volume up{touchDevice && <> and <strong className="font-bold text-neutral-900">switch off silent mode</strong></>}, then play the test beep.</p>
        {sound === "idle" && <Button onClick={play}>Play test beep</Button>}
        {sound === "played" && (
          <div className="flex flex-col gap-3">
            <Button onClick={() => setSound("ok")}>I can hear it</Button>
            <Button variant="secondary" onClick={() => setSound("cant")}>I can’t hear it</Button>
          </div>
        )}
        {sound === "cant" && (
          <div className="flex flex-col gap-3">
            <p className="text-amber-800">Please turn your volume up{touchDevice ? ", check the silent switch or mode is off," : ""} and make sure headphones are connected if you use them.</p>
            <Button onClick={play}>Play again</Button>
          </div>
        )}
        {sound === "ok" && <p className="font-medium text-emerald-700">✓ Sound works</p>}
      </Card>

      <Card>
        <h2 className="mb-2 text-lg font-semibold text-neutral-900">2. Response check</h2>
        {sound !== "ok" ? (
          <p className="text-neutral-500">Finish the sound check first.</p>
        ) : input ? (
          <p className="font-medium text-emerald-700">✓ {input === "keyboard" ? "Space bar works" : "Tapping works"}</p>
        ) : (
          <button
            data-testid="response-check"
            onPointerDown={(e) => { if (e.pointerType === "touch" || e.pointerType === "pen") setInput("touch"); }}
            className="flex min-h-32 w-full items-center justify-center rounded-xl border-2 border-dashed border-emerald-500 bg-emerald-50 px-4 text-center text-lg font-semibold text-emerald-800"
          >
            {touchDevice ? "Tap here when ready" : "Press SPACE when ready"}
          </button>
        )}
      </Card>

      <Card>
        <h2 className="mb-2 text-lg font-semibold text-neutral-900">3. Get comfortable</h2>
        <p>Sit somewhere quiet, close other apps, and keep this page open until the end.{device === "phone" ? " Hold your phone upright." : ""}</p>
        {canFullscreen && (
          <Button variant="secondary" className="mt-3" onClick={() => document.documentElement.requestFullscreen?.().catch(() => {})}>
            Go full screen
          </Button>
        )}
      </Card>

      {error && <p className="rounded-xl bg-red-50 px-4 py-3 text-red-800">{error}</p>}
      <div className="mt-auto pt-2">
        <Button
          disabled={sound !== "ok" || !input || busy}
          onClick={async () => {
            setBusy(true);
            setError("");
            try {
              await onReady({ inputMethod: input!, refreshHz: refresh });
            } catch {
              setError("We couldn’t connect to the study server. Please check your internet connection and try again.");
              setBusy(false);
            }
          }}
        >
          {busy ? "Getting ready…" : "Continue"}
        </Button>
      </div>
    </Screen>
  );
}

function Instructions({ inputMethod, onNext }: { inputMethod: "keyboard" | "touch"; onNext: () => void }) {
  const act = inputMethod === "keyboard" ? "press SPACE" : "tap the screen";
  return (
    <Screen title="How it works">
      <StimulusPicture labels={["Wait", `Green → ${act}`, `Beep → ${act}`]} />
      <ul className="list-disc space-y-1 pl-5">
        <li>Keep your eyes on the <b>+</b> on the gray screen.</li>
        <li>When the screen turns <b>green</b> OR you hear a <b>beep</b>, {act} as fast as you can.</li>
        <li>Don’t guess — responding too early shows “Too early!”.</li>
      </ul>
      <p>First, {study.trials.practicePerCondition * 2} practice trials with feedback.</p>
      <div className="mt-auto pt-6"><Button onClick={onNext}>Start practice</Button></div>
    </Screen>
  );
}

function StimulusPicture({ labels }: { labels: [string, string, string] }) {
  const panels = [
    { bg: "#808080", inner: <span className="text-2xl text-neutral-900">+</span> },
    { bg: "#00e05a", inner: <span /> },
    {
      bg: "#808080",
      inner: (
        <svg viewBox="0 0 24 24" className="size-10" fill="none" stroke="#111" strokeWidth="2" aria-hidden>
          <path d="M4 9v6h4l5 4V5L8 9H4z" fill="#111" /><path d="M16 9a4 4 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11" />
        </svg>
      ),
    },
  ];
  return (
    <div className="grid grid-cols-3 gap-3" role="img" aria-label="Gray screen with a plus: wait. Green screen: respond. Beep: respond.">
      {panels.map((pn, i) => (
        <div key={i} className="flex flex-col items-center gap-2">
          <div className="flex aspect-[3/4] w-full items-center justify-center rounded-xl" style={{ background: pn.bg }}>{pn.inner}</div>
          <p className="text-center text-sm font-medium text-neutral-800">{labels[i]}</p>
        </div>
      ))}
    </div>
  );
}

function Results({ queue, session, onNext }: { queue: SaveQueue; session: SessionRef; onNext: () => void }) {
  const [saved, setSaved] = useState<"saving" | "done" | "offline">("saving");
  const { defaultMinRtMs: lo, defaultMaxRtMs: hi } = study.cleaning;
  const main = queue.trials.filter((t) => t.phase === "main" && t.outcome === "valid" && t.rt_ms! >= lo && t.rt_ms! <= hi);
  const light = median(main.filter((t) => t.condition === "light").map((t) => t.rt_ms!));
  const sound = median(main.filter((t) => t.condition === "sound").map((t) => t.rt_ms!));

  const early = { main: countEarly(queue.trials, "main"), practice: countEarly(queue.trials, "practice") };

  const save = async () => {
    setSaved("saving");
    const ok = await queue.flushUntilDone();
    if (ok) {
      await updateSession(session, {
        status: "completed",
        too_early_main: early.main,
        too_early_practice: early.practice,
      });
      setSaved("done");
    } else setSaved("offline");
  };
  useEffect(() => { void save(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  let sentence = "We didn’t get enough valid responses to compare light and sound for you.";
  if (light !== null && sound !== null) {
    const d = Math.round(Math.abs(light - sound));
    sentence = d < 1 ? "You reacted equally fast to light and to sound."
      : `You reacted ${d} ms faster to ${light < sound ? "light" : "sound"} than to ${light < sound ? "sound" : "light"}.`;
  }
  const max = Math.max(light ?? 0, sound ?? 0, 1);
  const bars = [
    { label: "Light", v: light, color: "#10b981" },
    { label: "Sound", v: sound, color: "#6366f1" },
  ];

  return (
    <Screen title="Your results">
      <Card>
        <p className="mb-4 text-sm text-neutral-500">Your typical (median) reaction time</p>
        <div className="flex flex-col gap-4" role="img" aria-label={`Light ${light ? Math.round(light) : "–"} ms, sound ${sound ? Math.round(sound) : "–"} ms`}>
          {bars.map((b) => (
            <div key={b.label}>
              <div className="mb-1 flex justify-between font-medium text-neutral-900">
                <span>{b.label}</span><span data-testid={`median-${b.label.toLowerCase()}`}>{b.v !== null ? `${Math.round(b.v)} ms` : "–"}</span>
              </div>
              <div className="h-6 w-full rounded-full bg-neutral-100">
                <div className="h-6 rounded-full" style={{ width: `${((b.v ?? 0) / max) * 100}%`, background: b.color }} />
              </div>
            </div>
          ))}
        </div>
      </Card>
      <p className="text-lg font-semibold text-neutral-900">{sentence}</p>
      <p>Too-early responses in the main test: <b data-testid="too-early" className="text-neutral-900">{early.main}</b></p>
      <p className="text-sm">Note: one person’s result can’t prove or disprove the hypothesis. We look at everyone’s results together.</p>
      {saved === "saving" && <p className="text-sm text-neutral-500">Saving your responses…</p>}
      {saved === "offline" && (
        <div className="rounded-xl bg-amber-50 p-4 text-amber-900">
          <p>Your responses are kept on this device but haven’t uploaded yet. Please check your internet connection.</p>
          <Button variant="secondary" className="mt-3" onClick={save}>Try again</Button>
        </div>
      )}
      <div className="mt-auto pt-6">
        <Button disabled={saved !== "done"} onClick={onNext}>{saved === "done" ? "Finish" : "Please wait…"}</Button>
      </div>
    </Screen>
  );
}
