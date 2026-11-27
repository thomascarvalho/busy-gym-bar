import assert from "node:assert/strict";
import { test } from "node:test";
import { formatCountdown, formatDuration, formatElapsed, msUntilCountdownChanges, msUntilElapsedChanges } from "../src/format.ts";

test("a countdown rounds up, so 0:00 shows only when the time is up", () => {
  assert.equal(formatCountdown(90_000), "1:30");
  assert.equal(formatCountdown(89_001), "1:30");
  assert.equal(formatCountdown(89_000), "1:29");
  assert.equal(formatCountdown(1), "0:01");
  assert.equal(formatCountdown(0), "0:00");
  assert.equal(formatCountdown(-500), "0:00");
  assert.equal(formatCountdown(599_000), "9:59");
});

test("an elapsed time rounds down", () => {
  assert.equal(formatElapsed(0), "0:00");
  assert.equal(formatElapsed(999), "0:00");
  assert.equal(formatElapsed(42_500), "0:42");
  assert.equal(formatElapsed(61_000), "1:01");
});

test("a recap duration gains hours past one hour", () => {
  assert.equal(formatDuration(23 * 60_000 + 10_000), "23:10");
  assert.equal(formatDuration(3_600_000 + 2 * 60_000 + 15_000), "1:02:15");
  assert.equal(formatDuration(0), "0:00");
});

test("when a reading changes next", () => {
  assert.equal(msUntilCountdownChanges(90_000), 1000);
  assert.equal(msUntilCountdownChanges(89_400), 400);
  assert.equal(msUntilCountdownChanges(0), Infinity);
  assert.equal(msUntilElapsedChanges(42_300), 700);
  assert.equal(msUntilElapsedChanges(0), 1000);
});
