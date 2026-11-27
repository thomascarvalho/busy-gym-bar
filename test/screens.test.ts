import assert from "node:assert/strict";
import { test } from "node:test";
import type { DisplayElement, TextElement } from "../shared/device.ts";
import { startSession, step, type SetsState } from "../src/engine/setsEngine.ts";
import { textWidth } from "../src/fonts.ts";
import { span } from "../src/screens/common.ts";
import { setsFrame, type SetsView } from "../src/screens/sets.ts";

const S = 1000;
const VIEWS: SetsView[] = [
  { showSetTimer: false, visualAlert: true },
  { showSetTimer: true, visualAlert: true },
  { showSetTimer: false, visualAlert: false },
];

/** The rows a front text lights, for the placements the screens use (measured on the bar). */
function rows(element: TextElement): { top: number; bottom: number } {
  if (element.font === "extra_large" && element.y === 0) return { top: 2, bottom: 11 };
  if (element.font === "bold" && element.y === 0) return { top: 2, bottom: 8 };
  if (element.font === "tiny" && element.y === 11) return { top: 9, bottom: 12 };
  if (element.font === "tiny" && element.y === 4) return { top: 2, bottom: 5 };
  throw new Error(`no measured rows for ${element.font} at y=${element.y}`);
}

/** Every kind of screen, at awkward moments: widest numbers, last seconds, paused, ten sets, no limit. */
function states(): { name: string; state: SetsState; now: number }[] {
  const out: { name: string; state: SetsState; now: number }[] = [];
  for (const sets of [4, 10, null]) {
    const t = 1_000_000;
    let s = startSession({ sets, restMs: 5 * 60 * S }, { autoNext: false }, t);
    if (sets === 10) s = { ...s, set: 10 };
    out.push({ name: `set ${sets}`, state: s, now: t + 9 * 60 * S + 59 * S });
    out.push({ name: `set ${sets} paused`, state: step(s, { type: "ok" }, t + 5 * S).state, now: t + 60 * S });

    const rest = step(s, { type: "start" }, t).state;
    for (const left of [5 * 60 * S, 9 * 60 * S + 59 * S, 10 * S, 2 * S + 100, 2 * S + 300]) {
      const r = { ...rest, restMs: left };
      out.push({ name: `rest ${sets} ${left}`, state: r, now: t });
    }
    out.push({ name: `rest ${sets} paused`, state: step(rest, { type: "ok" }, t + 5 * S).state, now: t + 60 * S });

    const ready = { ...rest, phase: "ready" as const, set: sets === 10 ? 10 : 2 };
    out.push({ name: `ready ${sets}`, state: ready, now: t + 100 }, { name: `ready ${sets} dim`, state: ready, now: t + 600 });
    out.push({ name: `ready ${sets} paused`, state: step(ready, { type: "ok" }, t).state, now: t + 5 * S });

    out.push({ name: `confirm ${sets}`, state: step(s, { type: "ok_long" }, t).state, now: t });

    const done = { ...step(s, { type: "ok_long" }, t).state };
    const recap = step(done, { type: "start" }, t + 2 * 3600 * S).state;
    for (const page of [0, 1, 2]) out.push({ name: `recap ${sets} page ${page}`, state: { ...recap, setsDone: 10, restTotalMs: 59 * 60 * S }, now: t + 2 * 3600 * S + page * 3 * S });
  }
  return out;
}

const fronts = (elements: DisplayElement[]) => elements.filter((e) => e.display === "front");
const texts = (elements: DisplayElement[]) => elements.filter((e): e is TextElement => e.type === "text");

test("every screen: unique ids, ASCII text, everything on its display", () => {
  for (const view of VIEWS) {
    for (const { name, state, now } of states()) {
      const elements = setsFrame(state, now, view);
      const ids = elements.map((e) => e.id);
      assert.equal(new Set(ids).size, ids.length, `${name}: duplicate id`);

      for (const element of elements) {
        if (element.type === "text") assert.match(element.text, /^[\x20-\x7e]+$/, `${name}: ${element.id}`);
        if (element.display === "back") assert.ok(element.x >= 0 && element.x <= 144, `${name}: ${element.id} under the status icons`);
      }
    }
  }
});

test("on the front, texts stay inside the 72 columns and never overlap", () => {
  for (const view of VIEWS) {
    for (const { name, state, now } of states()) {
      const front = texts(fronts(setsFrame(state, now, view)));
      for (const element of front) {
        const { from, to } = span(element);
        assert.ok(from >= 0 && to <= 71, `${name}: "${element.text}" spans ${from}..${to}`);
      }
      for (let i = 0; i < front.length; i++) {
        for (let j = i + 1; j < front.length; j++) {
          const [a, b] = [front[i]!, front[j]!];
          const [ra, rb] = [rows(a), rows(b)];
          if (ra.bottom < rb.top || rb.bottom < ra.top) continue;
          const [sa, sb] = [span(a), span(b)];
          assert.ok(sa.to + 2 <= sb.from || sb.to + 2 <= sa.from, `${name}: "${a.text}" and "${b.text}" touch`);
        }
      }
    }
  }
});

test("the set screen shows the set and GO, or the set's time with show_set_timer", () => {
  const s = startSession({ sets: 4, restMs: 90 * S }, { autoNext: false }, 0);
  const plain = texts(fronts(setsFrame(s, 42 * S, VIEWS[0]!))).map((e) => e.text);
  assert.deepEqual(plain, ["1/4", "SET", "GO"]);
  const timed = texts(fronts(setsFrame(s, 42 * S, VIEWS[1]!))).map((e) => e.text);
  assert.deepEqual(timed, ["1/4", "SET", "0:42"]);
});

test("the rest counts down in cyan, turns yellow under 10 s and blinks red over the last 3", () => {
  const rest = step(startSession({ sets: 4, restMs: 90 * S }, { autoNext: false }, 0), { type: "start" }, 0).state;
  const big = (now: number, view = VIEWS[0]!) => texts(fronts(setsFrame(rest, now, view))).find((e) => e.id === "big");

  assert.deepEqual([big(6 * S)?.text, big(6 * S)?.color], ["1:24", "#30C8FFFF"]);
  assert.equal(big(82 * S)?.color, "#FFD000FF");
  const blink = [87_100, 87_300, 87_600, 87_800].map((t) => big(t)?.color ?? "off");
  assert.deepEqual(blink, ["#FF2A2AFF", "off", "#FF2A2AFF", "off"]);
  assert.equal(big(88 * S, VIEWS[2]!)?.color, "#30C8FFFF", "no alert colours with visual_alert off");
});

test("the rest gauge empties across the front as the rest runs out", () => {
  const rest = step(startSession({ sets: 4, restMs: 72 * S }, { autoNext: false }, 0), { type: "start" }, 0).state;
  const width = (now: number) => {
    const g = fronts(setsFrame(rest, now, VIEWS[0]!)).find((e) => e.id === "gauge");
    return g?.type === "rectangle" ? g.width : 0;
  };
  assert.deepEqual([width(0), width(36 * S), width(71_500), width(72 * S)], [72, 36, 1, 0]);
});

test("the measured widths match what the bar drew", () => {
  assert.equal(textWidth("extra_large", "1:24"), 23);
  assert.equal(textWidth("extra_large", "0123456"), 52);
  assert.equal(textWidth("bold", "ABCDEFG"), 46);
  assert.equal(textWidth("bold", "VWXYZ"), 39);
});

test("the next redraw lands exactly when the picture changes, and never in between", async () => {
  const { msUntilChange } = await import("../src/screens/sets.ts");
  for (const restMs of [15 * S, 90 * S, 5 * 60 * S]) {
    for (const view of VIEWS) {
      const rest = step(startSession({ sets: 4, restMs }, { autoNext: false }, 0), { type: "start" }, 0).state;
      let now = 0;
      let frame = JSON.stringify(setsFrame(rest, now, view));
      let redraws = 0;
      while (now < restMs) {
        const wait = msUntilChange(rest, now, view);
        assert.ok(wait > 0 && Number.isFinite(wait), `wait ${wait} at ${now}`);
        // Nothing changes before the wait is over.
        for (const probe of [1, Math.floor(wait / 2), wait - 1]) {
          if (probe <= 0 || probe >= wait) continue;
          assert.equal(JSON.stringify(setsFrame(rest, now + probe, view)), frame, `changed early at ${now + probe}`);
        }
        now += wait;
        const next = JSON.stringify(setsFrame(rest, now, view));
        if (now < restMs) assert.notEqual(next, frame, `nothing changed at ${now} (${restMs}, ${JSON.stringify(view)})`);
        frame = next;
        redraws++;
      }
      // A few per second at most: seconds, gauge pixels and the blink.
      assert.ok(redraws <= (restMs / S) * 2 + 3 * 4 + 72, `${redraws} redraws for ${restMs}`);
    }
  }
});
