import assert from "node:assert/strict";
import { test } from "node:test";
import type { DisplayElement, TextElement } from "../shared/device.ts";
import { startIntervals, stepIntervals, TABATA, type IntervalsState } from "../src/engine/intervalsEngine.ts";
import { span } from "../src/screens/common.ts";
import { intervalsFrame, msUntilIntervalsChange, type IntervalsView } from "../src/screens/intervals.ts";

const S = 1000;
const VIEWS: IntervalsView[] = [{ visualAlert: true }, { visualAlert: false }];

function rows(element: TextElement): { top: number; bottom: number } {
  if (element.font === "extra_large" && element.y === 0) return { top: 2, bottom: 11 };
  if (element.font === "bold" && element.y === 0) return { top: 2, bottom: 8 };
  if (element.font === "tiny" && element.y === 4) return { top: 2, bottom: 5 };
  if (element.font === "tiny" && element.y === 11) return { top: 9, bottom: 12 };
  if (element.font === "tiny" && element.y === 12) return { top: 10, bottom: 13 };
  throw new Error(`no measured rows for ${element.font} at y=${element.y}`);
}

const texts = (elements: DisplayElement[]) => elements.filter((e): e is TextElement => e.type === "text" && e.display === "front");

function states(): { name: string; state: IntervalsState; now: number }[] {
  const out: { name: string; state: IntervalsState; now: number }[] = [];
  for (const config of [TABATA, { workMs: 5 * 60 * S, restMs: 5 * 60 * S, rounds: 30, prepMs: 60 * S }]) {
    const prep = { ...startIntervals(config, 0), round: config.rounds };
    const work = stepIntervals(prep, { type: "start" }, 0).state;
    const rest = stepIntervals(work, { type: "start" }, 0).state;
    for (const s of [prep, work, rest]) {
      out.push({ name: `${s.phase} start`, state: s, now: 0 });
      out.push({ name: `${s.phase} last seconds`, state: s, now: 1 }, { name: `${s.phase} paused`, state: stepIntervals(s, { type: "ok" }, 0).state, now: 5 * S });
    }
    out.push({ name: "confirm", state: stepIntervals(work, { type: "ok_long" }, 0).state, now: 0 });
    const done = { ...stepIntervals(stepIntervals(work, { type: "ok_long" }, 0).state, { type: "start" }, 0).state, roundsDone: 30, workTotalMs: 150 * 60 * S, sessionStart: -3 * 3600 * S };
    for (const page of [0, 1, 2]) out.push({ name: `recap ${page}`, state: done, now: page * 3 * S });
  }
  return out;
}

test("every interval screen: inside the 72 columns, nothing touching, ASCII, unique ids", () => {
  for (const view of VIEWS) {
    for (const { name, state, now } of states()) {
      const elements = intervalsFrame(state, now, view);
      const ids = elements.map((e) => e.id);
      assert.equal(new Set(ids).size, ids.length, `${name}: duplicate id`);
      const front = texts(elements);
      for (const element of front) {
        assert.match(element.text, /^[\x20-\x7e]+$/);
        const { from, to } = span(element);
        assert.ok(from >= 0 && to <= 71, `${name}: "${element.text}" spans ${from}..${to}`);
      }
      for (let i = 0; i < front.length; i++) {
        for (let j = i + 1; j < front.length; j++) {
          const [a, b] = [front[i]!, front[j]!];
          const [ra, rb] = [rows(a), rows(b)];
          if (ra.bottom + 1 < rb.top || rb.bottom + 1 < ra.top) continue;
          const [sa, sb] = [span(a), span(b)];
          assert.ok(sa.to + 2 <= sb.from || sb.to + 2 <= sa.from, `${name}: "${a.text}" and "${b.text}" touch`);
        }
      }
      for (const element of elements) if (element.display === "back") assert.ok(element.x <= 144);
    }
  }
});

test("WORK, REST and PREP each have their word and their colour", () => {
  const prep = startIntervals(TABATA, 0);
  const work = stepIntervals(prep, { type: "start" }, 0).state;
  const rest = stepIntervals(work, { type: "start" }, 0).state;
  const look = (s: IntervalsState) => {
    const front = texts(intervalsFrame(s, 2 * S, VIEWS[0]!));
    return [front.find((e) => e.id === "right")!.text, front.find((e) => e.id === "big")!.color, front.find((e) => e.id === "sub")!.text];
  };
  assert.deepEqual(look(prep), ["PREP", "#FFD000FF", "1/8"]);
  assert.deepEqual(look(work), ["WORK", "#40FF70FF", "1/8"]);
  assert.deepEqual(look(rest), ["REST", "#30C8FFFF", "1/8"]);
});

test("the next redraw lands exactly when the picture changes, through a whole Tabata", () => {
  for (const view of VIEWS) {
    let state = startIntervals(TABATA, 0);
    let now = 0;
    let frame = JSON.stringify(intervalsFrame(state, now, view));
    while (state.phase !== "recap") {
      const wait = msUntilIntervalsChange(state, now, view);
      assert.ok(wait >= 1 && Number.isFinite(wait), `wait ${wait} at ${now}`);
      if (wait > 2) assert.equal(JSON.stringify(intervalsFrame(state, now + wait - 1, view)), frame, `changed early at ${now + wait - 1}`);
      now += wait;
      state = stepIntervals(state, { type: "tick" }, now).state;
      const next = JSON.stringify(intervalsFrame(state, now, view));
      assert.notEqual(next, frame, `nothing changed at ${now}`);
      frame = next;
    }
    assert.equal(now, 10 * S + 8 * 20 * S + 7 * 10 * S);
  }
});
