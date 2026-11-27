import assert from "node:assert/strict";
import { test } from "node:test";
import { soundFor } from "../src/audio.ts";
import { makeClock } from "../src/clock.ts";
import { toAction } from "../src/input.ts";

test("keys: start and Back act on a short press, OK on short and long, the wheel on each step", () => {
  assert.deepEqual(toAction({ key: "start", action: "short" }), { type: "start" });
  assert.deepEqual(toAction({ key: "ok", action: "short" }), { type: "ok" });
  assert.deepEqual(toAction({ key: "ok", action: "long" }), { type: "ok_long" });
  assert.deepEqual(toAction({ key: "back", action: "short" }), { type: "back" });
  assert.deepEqual(toAction({ key: "encoder", action: "clockwise", delta: 1 }), { type: "wheel", step: 1 });
  assert.deepEqual(toAction({ key: "encoder", action: "counterclockwise", delta: -1 }), { type: "wheel", step: -1 });
  for (const action of ["press", "release", "repeat"] as const) {
    for (const key of ["ok", "start", "back"] as const) assert.equal(toAction({ key, action }), null, `${key} ${action}`);
  }
  assert.equal(toAction({ key: "start", action: "long" }), null);
});

test("sounds: on plays everything, quiet only the end of a rest, off nothing; the 3-2-1 can be turned off", () => {
  const on = { sound: "on" as const, countdownBeeps: true };
  assert.deepEqual(["warn", "count", "end"].map((c) => soundFor(c as never, on)), ["sounds/warn.snd", "sounds/count.snd", "sounds/end.snd"]);
  assert.deepEqual(["warn", "count", "end"].map((c) => soundFor(c as never, { ...on, sound: "quiet" })), [null, null, "sounds/end.snd"]);
  assert.deepEqual(["warn", "count", "end"].map((c) => soundFor(c as never, { ...on, sound: "off" })), [null, null, null]);
  assert.equal(soundFor("count", { ...on, countdownBeeps: false }), null);
  assert.equal(soundFor("warn", { ...on, countdownBeeps: false }), "sounds/warn.snd");
});

test("the clock can run faster for testing, and turns waits back into real time", () => {
  let wall = 5000;
  const clock = makeClock(() => wall, 10);
  wall += 900;
  assert.equal(clock.now(), 5000 + 9000);
  assert.equal(clock.realMs(9000), 900);
  assert.equal(makeClock(() => wall).realMs(1000), 1000);
});
