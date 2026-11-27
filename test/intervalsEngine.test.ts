import assert from "node:assert/strict";
import { test } from "node:test";
import type { Cue } from "../src/engine/cues.ts";
import {
  intervalsRecap,
  phaseLeft,
  startIntervals,
  stepIntervals,
  TABATA,
  type IntervalsConfig,
  type IntervalsEvent,
  type IntervalsState,
} from "../src/engine/intervalsEngine.ts";

const S = 1000;

class Run {
  state: IntervalsState;
  now: number;
  cues: { at: number; cue: Cue }[] = [];
  /** Each phase entered, with the moment it started. */
  phases: string[] = [];
  exited = false;

  constructor(config: IntervalsConfig, start = 0) {
    this.now = start;
    this.state = startIntervals(config, start);
    this.phases.push(this.label());
  }

  label(): string {
    return this.state.phase === "work" || this.state.phase === "rest" ? `${this.state.phase}${this.state.round}` : this.state.phase;
  }

  send(event: IntervalsEvent): this {
    const before = this.label();
    const result = stepIntervals(this.state, event, this.now);
    this.state = result.state;
    for (const cue of result.cues) this.cues.push({ at: this.now, cue });
    if (result.exit) this.exited = true;
    if (this.label() !== before) this.phases.push(this.label());
    return this;
  }

  wait(ms: number, every = 100): this {
    const end = this.now + ms;
    while (this.now < end) {
      this.now = Math.min(end, this.now + every);
      this.send({ type: "tick" });
    }
    return this;
  }
}

test("Tabata: 10 s to get ready, then 8 rounds of 20 s of work and 10 s of rest, no rest after the last", () => {
  const r = new Run(TABATA);
  r.wait(10 * S + 8 * 30 * S);
  const expected = ["prep"];
  for (let round = 1; round <= 8; round++) expected.push(`work${round}`, ...(round < 8 ? [`rest${round}`] : []));
  expected.push("recap");
  assert.deepEqual(r.phases, expected);
  assert.deepEqual(intervalsRecap(r.state), { rounds: 8, totalMs: 10 * S + 8 * 20 * S + 7 * 10 * S, workMs: 8 * 20 * S });
});

test("each phase starts with its own sound, and the 3-2-1 plays before every change", () => {
  const r = new Run({ workMs: 10 * S, restMs: 5 * S, rounds: 2, prepMs: 5 * S });
  r.wait(31 * S, 50);
  const at = r.cues.map(({ at, cue }) => `${at / S}:${cue}`);
  assert.deepEqual(at, [
    "2:count", "3:count", "4:count", "5:work",
    "12:count", "13:count", "14:count", "15:rest",
    "17:count", "18:count", "19:count", "20:work",
    "27:count", "28:count", "29:count", "30:done",
  ]);
});

test("no rest: the rounds follow one another; no preparation: the first round starts at once", () => {
  const r = new Run({ workMs: 20 * S, restMs: 0, rounds: 3, prepMs: 0 });
  assert.equal(r.state.phase, "work");
  r.wait(60 * S);
  assert.deepEqual(r.phases, ["work1", "work2", "work3", "recap"]);
});

test("the big button skips the phase under way", () => {
  const r = new Run(TABATA);
  r.send({ type: "start" });
  assert.equal(r.label(), "work1");
  r.wait(5 * S).send({ type: "start" });
  assert.equal(r.label(), "rest1");
  assert.equal(r.state.workTotalMs, 5 * S, "only the work done counts");
  r.send({ type: "start" });
  assert.equal(r.label(), "work2");
  assert.deepEqual(r.cues.map(({ cue }) => cue), ["work", "rest", "work"]);
});

test("pause and resume: the phase picks up where it was, the session clock skips the pause", () => {
  const r = new Run(TABATA);
  r.wait(15 * S).send({ type: "ok" }).wait(60 * S);
  assert.equal(r.label(), "work1");
  assert.equal(phaseLeft(r.state, r.now), 15 * S);
  r.send({ type: "start" });
  assert.equal(r.label(), "work1", "the big button does nothing while paused");
  r.send({ type: "ok" }).wait(15 * S);
  assert.equal(r.label(), "rest1");
});

test("ending early asks first; OK goes on, the big button ends", () => {
  const r = new Run(TABATA);
  r.wait(20 * S).send({ type: "ok_long" });
  assert.equal(r.state.phase, "confirm");
  r.wait(30 * S).send({ type: "ok" });
  assert.equal(r.label(), "work1");
  assert.equal(phaseLeft(r.state, r.now), 10 * S);
  r.send({ type: "ok_long" }).send({ type: "start" });
  assert.deepEqual(intervalsRecap(r.state), { rounds: 0, totalMs: 20 * S, workMs: 10 * S });
});

test("from the recap, the big button starts the same session again and OK leaves", () => {
  const r = new Run({ workMs: 5 * S, restMs: 0, rounds: 1, prepMs: 0 });
  r.wait(6 * S);
  assert.equal(r.state.phase, "recap");
  r.send({ type: "start" });
  assert.equal(r.label(), "work1");
  r.wait(6 * S).send({ type: "ok" });
  assert.ok(r.exited);
});

test("late ticks never push the phases back: 30 rounds keep exact time", () => {
  const config = { workMs: 45 * S, restMs: 15 * S, rounds: 30, prepMs: 10 * S };
  const r = new Run(config);
  let jitter = 3;
  const tickOf = (t: number) => Math.floor(Math.floor(t / (1000 / 256)) * (1000 / 256));
  let real = 0;
  while (r.state.phase !== "recap") {
    jitter = (jitter * 37 + 13) % 101;
    // Ticks anywhere from 50 ms to 1.5 s late.
    real += 50 + jitter * 14;
    r.now = tickOf(real);
    r.send({ type: "tick" });
  }
  const expected = 10 * S + 30 * 45 * S + 29 * 15 * S;
  assert.equal(r.state.endedAt, expected, "the session ends when it was due, not when the tick came");
  assert.deepEqual(intervalsRecap(r.state), { rounds: 30, totalMs: expected, workMs: 30 * 45 * S });
});

test("a tick so late it misses whole phases catches up, with one sound for the phase it lands in", () => {
  const r = new Run({ workMs: 5 * S, restMs: 5 * S, rounds: 4, prepMs: 0 });
  r.now = 23 * S;
  r.send({ type: "tick" });
  // work1 0-5, rest1 5-10, work2 10-15, rest2 15-20, work3 20-25.
  assert.equal(r.label(), "work3");
  assert.deepEqual(r.cues.map(({ cue }) => cue), ["work"]);
  assert.equal(phaseLeft(r.state, r.now), 2 * S);
});
