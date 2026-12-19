/**
 * STUDY CONFIGURATION
 * Everything study-specific lives here. Change values in this file only;
 * no other code needs to change.
 * Text marked "TODO: replace" is placeholder text that must be replaced
 * (and approved by your ethics board, if you have one) before real data collection.
 */
export const study = {
  title: "Light or Sound: Which Do We React To Faster?",
  description:
    "In this short study you will watch a gray screen and respond as fast as you can when the screen turns green or when you hear a beep. We compare how quickly people react to light and to sound. No names or contact details are collected.",
  estimatedMinutes: 5,

  consent: {
    version: "v0.1-draft",
    // TODO: replace with your approved consent text. Must mention that age and gender are collected.
    text: [
      "TODO: replace — Purpose: This study measures reaction times to light and to sound.",
      "TODO: replace — What you will do: about 50 short trials, around 5 minutes in total.",
      "TODO: replace — What we collect: your age, your gender, your handedness, whether you wear headphones, which hand you use, your device type and screen size, and your reaction times. We do not collect your name, email or IP address.",
      "TODO: replace — Your rights: taking part is voluntary. You can stop at any time by closing the page. To have your data removed later, contact the researcher with your participant code.",
      "TODO: replace — Contact: researcher name and email.",
    ],
  },

  demographics: {
    minAge: 18,
    maxAge: 99,
    genderOptions: [
      { value: "woman", label: "Woman" },
      { value: "man", label: "Man" },
      { value: "non_binary", label: "Non-binary" },
      { value: "prefer_not_to_say", label: "Prefer not to say" },
    ],
  },

  trials: {
    practicePerCondition: 3,
    mainPerCondition: 20,
    maxSameInARow: 4,
    maxExtraTrials: 6, // re-queued early/interrupted trials, per session (main test)
    foreperiodMs: { min: 1000, max: 3000 },
    responseWindowMs: 2000,
    gapMs: { min: 800, max: 1200 },
  },

  tone: {
    frequencyHz: 1000,
    durationMs: 200,
    rampMs: 5,
    volume: 0.5, // 0–1
  },

  cleaning: {
    defaultMinRtMs: 100,
    defaultMaxRtMs: 1000,
  },

  // TODO: replace with your final debrief text.
  debrief: [
    "TODO: replace — Thank you for taking part! This study tested whether people react faster to a visual signal (the green screen) than to a sound (the beep).",
    "TODO: replace — Earlier research suggests sound can sometimes be faster, because hearing is processed quickly by the brain, so we are testing this with many people on their own devices.",
    "TODO: replace — If you want your data removed, email the researcher with the participant code below.",
  ],
} as const;

export type Condition = "light" | "sound";
export type Phase = "practice" | "main";
export type Outcome = "valid" | "early" | "miss" | "interrupted";
