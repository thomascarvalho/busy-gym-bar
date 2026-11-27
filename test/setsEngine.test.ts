import assert from "node:assert/strict";
import { test } from "node:test";
import {
  recap,
  restLeft,
  sessionElapsed,
  startSession,
  step,
  type Cue,
  type SetsEvent,
  type SetsState,
} from "../src/engine/setsEngine.ts";

const S = 1000;

/** Drives a session the way the app does, collecting the cues. */
class Session {
  state: SetsState;
  now: number;
  cues: { at: number; cue: Cue }[] = [];
  exited = false;

  constructor(sets: number | null = 4, restMs = 90 * S, autoNext = false, start = 1_000_000) {
    this.now = start;
    this.state = startSession({ sets, restMs }, { autoNext }, start);
  }

  send(event: SetsEvent): this {
    const result = step(this.state, event, this.now);
    this.state = result.state;
    for (const cue of result.cues) this.cues.push({ at: this.now, cue });
    if (result.exit) this.exited = true;
    return this;
  }

  /** Lets `ms` go by, ticking every `every` ms as the app's timer would. */
  wait(ms: number, every = 100): this {
    const end = this.now + ms;
    while (this.now < end) {
      this.now = Math.min(end, this.now + every);
      this.send({ type: "tick" });
    }
    return this;
  }

  press(): this {
    return this.send({ type: "start" });
  }
}

test("a full session: four sets, three rests, then the recap", () => {
  const s = new Session(4, 90 * S);
  assert.equal(s.state.phase, "set");
  assert.equal(s.state.set, 1);

  for (let set = 1; set <= 3; set++) {
    s.wait(40 * S).press();
    assert.equal(s.state.phase, "rest", `rest after set ${set}`);
    s.wait(90 * S);
    assert.equal(s.state.phase, "ready", "waits for the big button");
    assert.equal(s.state.set, set + 1);
    s.wait(5 * S).press();
    assert.equal(s.state.phase, "set");
  }

  s.wait(40 * S).press();
  assert.equal(s.state.phase, "recap", "no rest after the last set");
  assert.deepEqual(recap(s.state), { sets: 4, totalMs: 4 * 40 * S + 3 * 90 * S + 3 * 5 * S, restMs: 3 * 90 * S });
});

test("rest cues: a warning at 10 s, a count at 3, 2 and 1, the end at 0, each once", () => {
  const s = new Session(2, 30 * S);
  s.press();
  const restStart = s.now;
  s.wait(31 * S, 50);

  const at = s.cues.map(({ at, cue }) => [Math.round((at - restStart) / 100) / 10, cue]);
  assert.deepEqual(at, [
    [20, "warn"],
    [27, "count"],
    [28, "count"],
    [29, "count"],
    [30, "end"],
  ]);
});

test("auto_next starts the next set as soon as the rest is over", () => {
  const s = new Session(3, 15 * S, true);
  s.press().wait(15 * S);
  assert.equal(s.state.phase, "set");
  assert.equal(s.state.set, 2);
});

test("the big button during a rest skips it, and only the rest taken counts", () => {
  const s = new Session(3, 90 * S);
  s.press().wait(20 * S).press();
  assert.equal(s.state.phase, "set");
  assert.equal(s.state.set, 2);
  assert.equal(s.state.restTotalMs, 20 * S);
  assert.ok(!s.cues.some(({ cue }) => cue === "end"), "a skipped rest does not ring");
});

test("the wheel moves the rest by 15 s, never under 5 s left", () => {
  const s = new Session(3, 90 * S);
  s.press().wait(10 * S);
  assert.equal(restLeft(s.state, s.now), 80 * S);

  s.send({ type: "wheel", step: 1 });
  assert.equal(restLeft(s.state, s.now), 95 * S);
  s.send({ type: "wheel", step: -1 }).send({ type: "wheel", step: -1 });
  assert.equal(restLeft(s.state, s.now), 65 * S);

  s.wait(57 * S);
  assert.equal(restLeft(s.state, s.now), 8 * S);
  s.send({ type: "wheel", step: -1 });
  assert.equal(restLeft(s.state, s.now), 5 * S, "floored at 5 s");
  s.wait(2 * S).send({ type: "wheel", step: -1 });
  assert.equal(restLeft(s.state, s.now), 3 * S, "already under 5 s: left alone");
});

test("a rest pushed back above 10 s warns again", () => {
  const s = new Session(2, 15 * S);
  s.press().wait(6 * S);
  assert.deepEqual(s.cues.map(({ cue }) => cue), ["warn"]);
  s.send({ type: "wheel", step: 1 }).wait(30 * S);
  assert.deepEqual(s.cues.map(({ cue }) => cue), ["warn", "warn", "count", "count", "count", "end"]);
});

test("a pause stops the rest and the session clock, and nothing rings while paused", () => {
  const s = new Session(2, 30 * S);
  s.press().wait(10 * S);
  s.send({ type: "ok" }).wait(120 * S);
  assert.equal(restLeft(s.state, s.now), 20 * S);
  assert.equal(s.cues.length, 0);
  assert.equal(s.press().state.phase, "rest", "the big button does nothing while paused");

  s.send({ type: "ok" }).wait(20 * S);
  assert.equal(s.state.phase, "ready");
  assert.equal(sessionElapsed(s.state, s.now), 30 * S, "the 2 minutes of pause are not counted");
});

test("unlimited sets: rest after every set, until the user ends it", () => {
  const s = new Session(null, 15 * S, true);
  for (let set = 1; set <= 12; set++) s.wait(20 * S).press().wait(15 * S);
  assert.equal(s.state.phase, "set");
  assert.equal(s.state.set, 13);

  s.send({ type: "ok_long" });
  assert.equal(s.state.phase, "confirm");
  s.press();
  assert.equal(s.state.phase, "recap");
  assert.equal(recap(s.state).sets, 12, "the set under way is not counted");
});

test("ending early: the confirmation keeps going on OK, ends on the big button", () => {
  const s = new Session(4, 60 * S);
  s.press().wait(20 * S);

  s.send({ type: "ok_long" });
  assert.equal(s.state.phase, "confirm");
  s.wait(30 * S);
  s.send({ type: "ok" });
  assert.equal(s.state.phase, "rest");
  assert.equal(restLeft(s.state, s.now), 40 * S, "the time spent deciding is not rest");

  s.wait(10 * S).send({ type: "ok_long" }).press();
  assert.deepEqual(recap(s.state), { sets: 1, totalMs: 30 * S, restMs: 30 * S });
});

test("a session paused before the confirmation stays paused when it goes on", () => {
  const s = new Session(4, 60 * S);
  s.press().send({ type: "ok" }).send({ type: "ok_long" }).send({ type: "ok" });
  assert.equal(s.state.phase, "rest");
  assert.notEqual(s.state.pausedAt, null);
});

test("from the recap, the big button starts the same session again and OK leaves", () => {
  const s = new Session(1, 30 * S);
  s.wait(10 * S).press();
  assert.equal(s.state.phase, "recap");

  s.press();
  assert.equal(s.state.phase, "set");
  assert.deepEqual(s.state.config, { sets: 1, restMs: 30 * S });

  s.press().send({ type: "ok" });
  assert.ok(s.exited);
});

test("an hour-long session keeps exact time, whatever the ticks", () => {
  // The bar's clock moves in steps of 1/256 s, and its timers fire late and irregularly.
  const tickOf = (t: number) => Math.floor(Math.floor(t / (1000 / 256)) * (1000 / 256));
  const s = new Session(null, 90 * S, false, 0);
  let real = 0;
  let jitter = 7;
  const advance = (ms: number) => {
    const end = real + ms;
    while (real < end) {
      jitter = (jitter * 31 + 11) % 97;
      real = Math.min(end, real + 60 + jitter);
      s.now = tickOf(real);
      s.send({ type: "tick" });
    }
  };

  for (let set = 0; set < 24; set++) {
    advance(45 * S);
    s.press();
    advance(90 * S + 1);
    s.press();
    advance(15 * S);
  }
  s.send({ type: "ok_long" }).press();

  const expected = 24 * (45 * S + 90 * S + 1 + 15 * S);
  assert.ok(Math.abs(recap(s.state).totalMs - tickOf(expected)) <= 4, `${recap(s.state).totalMs} vs ${expected}`);
  assert.equal(recap(s.state).restMs, 24 * 90 * S);
});
