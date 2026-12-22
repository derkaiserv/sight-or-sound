/**
 * STUDY CONFIGURATION
 * Everything study-specific lives here. Change values in this file only;
 * no other code needs to change.
 * Text marked "TODO: replace" is placeholder text that must be replaced
 * (and approved by your ethics board, if you have one) before real data collection.
 */
export const study = {
  title: "Sight or Sound",
  author: "Leela Rajarajan",
  description:
    "In this short study you will watch a gray screen and respond as fast as you can when the screen turns green or when you hear a beep. We want to find out whether people react at a different speed to light than to sound. No names or contact details are collected.",
  estimatedMinutes: 5,

  /** Web address of the Google Sheet script (ends in /exec). Empty = nothing is saved. See README. */
  dataUrl: "https://script.google.com/macros/s/AKfycbyiZEvONGNqAcqzRkvT6-BtBTXuJ83pPBJVDksiDCqYbTlhpO3L7vaoJXKLI9ZUSb-DrQ/exec",

  consent: {
    version: "v1.1",
    // Put **double stars** around words to show them in bold.
    text: [
      "**What this study is about:** We want to find out whether people react at a different speed to a light than to a sound.",
      "**What you will do:** You will watch a gray screen and respond as fast as you can when the screen turns green or when you hear a beep. There are 6 practice trials and 30 test trials. It takes about 5 minutes.",
      "**What we collect:** your age, your gender, your dominant hand, which hand you use, whether you wear headphones, basic device details (phone, tablet or computer; touch or keyboard; screen refresh rate and sound delay), your reaction times, and how many times you respond too early. **We do not collect your name, email address or IP address.**",
      "**How your data is used:** Your answers are stored without your name and are only used for this study. Results are reported for the whole group, never for one person.",
      "**Your choice:** Taking part is voluntary. You can stop at any time by closing the page; anything you completed before stopping is kept unless you ask us to remove it.",
      "**Removing your data:** At the end you will get a participant code. If you want your data removed later, contact Leela with that code.",
      "**Risks:** There are no known risks. If flashing screens bother you, please do not take part.",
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
    mainPerCondition: 15,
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

  debrief: [
    "Thank you for taking part! This study asked one question: do people react at a different speed to a light (the green screen) than to a sound (the beep)?",
    "Your brain processes what you see and what you hear through different pathways, which can take different amounts of time. By comparing many people on their own devices, we can see whether there is a real difference on average.",
    "Your individual result is only one piece of the picture. We will look at everyone’s results together.",
    "If you want your data removed, contact Leela and give the participant code below.",
  ],
} as const;

export type Condition = "light" | "sound";
export type Phase = "practice" | "main";
export type Outcome = "valid" | "early" | "miss" | "interrupted";
