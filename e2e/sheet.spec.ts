import { expect, test } from "@playwright/test";
import { FakeSheet } from "./fakeSheet";

const id = "11111111-1111-4111-8111-111111111111";
const person = {
  age_years: 34, gender: "woman", handedness: "right", response_hand: "right", headphones: "no", input_method: "touch",
  device_type: "phone", refresh_rate_hz: 60, screen_width: 390, screen_height: 844, consent_version: "v1", user_agent: "=HYPERLINK(1)",
};
const trial = (n: number) => ({
  id: `22222222-2222-4222-8222-${String(n).padStart(12, "0")}`, phase: "main", trial_index: n, condition: "light",
  foreperiod_ms: 1500, onset_ts: 100, response_ts: 400, rt_ms: 300, outcome: "valid",
});
const send = (s: FakeSheet, m: object) => s.post(JSON.stringify(m));

test("sheet script: repeats are safe and bad data is refused", () => {
  const s = new FakeSheet();
  const first = send(s, { action: "start", session_id: id, participant: person });
  expect(first.participant_code).toMatch(/^RT-[A-Z2-9]{4}$/);
  expect(send(s, { action: "start", session_id: id, participant: person })).toEqual(first);
  expect(s.rows("Sessions")).toHaveLength(1);
  expect(s.rows("Sessions")[0].user_agent).toBe("'=HYPERLINK(1)");

  expect(send(s, { action: "trials", session_id: id, trials: [trial(1), trial(2)] }).added).toBe(2);
  expect(send(s, { action: "trials", session_id: id, trials: [trial(2), trial(3)] }).added).toBe(1);
  expect(send(s, { action: "trials", session_id: id, trials: [{ ...trial(4), condition: "=1+1" }] }).ok).toBe(false);
  expect(send(s, { action: "trials", session_id: id.replace(/1/g, "3"), trials: [trial(5)] }).ok).toBe(false);
  expect(send(s, { action: "start", session_id: id.replace(/1/g, "4"), participant: { ...person, age_years: 15 } }).ok).toBe(false);
  expect(s.rows("Trials")).toHaveLength(3);

  expect(send(s, { action: "finish", session_id: id }).ok).toBe(true);
  expect(send(s, { action: "abandon", session_id: id }).ok).toBe(true);
  expect(s.rows("Sessions")[0].status).toBe("completed");
  expect(send(s, { action: "trials", session_id: id, trials: [trial(6)] }).ok).toBe(false);
});
