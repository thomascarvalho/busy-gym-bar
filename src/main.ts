// Step 1: a showcase of the sets and rest screens, drawn from fixed states. The wheel goes from one
// screen to the next, Back quits. The session itself is wired in step 2.

import { displayClear, displayDraw } from "@shared/device";
import manifest from "./appmeta/manifest.json";
import { startSession, step, type SetsState } from "./engine/setsEngine.ts";
import { Painter } from "./painter.ts";
import { setsFrame, type SetsView } from "./screens/sets.ts";

const APP = manifest.id;

/** What the device answers when asked to clear elements it is not showing. */
const ALREADY_GONE = "HTTP 400";

const S = 1000;
const T = 1_000_000;

interface Scene {
  name: string;
  state: SetsState;
  now: number;
  view: SetsView;
}

const VIEW: SetsView = { showSetTimer: false, visualAlert: true };

function scenes(): Scene[] {
  const session = startSession({ sets: 4, restMs: 90 * S }, { autoNext: false }, T);
  const second = { ...session, set: 2 };
  const rest = step(second, { type: "start" }, T).state;
  const ready = { ...rest, phase: "ready" as const, set: 3 };
  const unlimited = { ...startSession({ sets: null, restMs: 90 * S }, { autoNext: false }, T), set: 7 };
  const ended = step(step(rest, { type: "ok_long" }, T).state, { type: "start" }, T).state;
  const recap = { ...ended, setsDone: 4, restTotalMs: 6 * 60 * S, sessionStart: T - 23 * 60 * S - 10 * S, sessionPausedMs: 0 };

  return [
    { name: "set 2/4", state: second, now: T + 5 * S, view: VIEW },
    { name: "set 2/4, set timer", state: second, now: T + 42 * S, view: { ...VIEW, showSetTimer: true } },
    { name: "set 7, no limit", state: unlimited, now: T + 5 * S, view: VIEW },
    { name: "set paused", state: step(second, { type: "ok" }, T + 5 * S).state, now: T + 20 * S, view: VIEW },
    { name: "rest 1:24", state: rest, now: T + 6 * S, view: VIEW },
    { name: "rest 0:08", state: rest, now: T + 82 * S, view: VIEW },
    { name: "rest 0:03, lit", state: rest, now: T + 88 * S - 300, view: VIEW },
    { name: "rest 0:03, visual alert off", state: rest, now: T + 88 * S - 300, view: { ...VIEW, visualAlert: false } },
    { name: "rest paused", state: step(rest, { type: "ok" }, T + 30 * S).state, now: T + 50 * S, view: VIEW },
    { name: "ready 3/4", state: ready, now: T + 100, view: VIEW },
    { name: "confirm", state: step(rest, { type: "ok_long" }, T + 10 * S).state, now: T + 10 * S, view: VIEW },
    { name: "recap: sets", state: recap, now: recap.phaseStart, view: VIEW },
    { name: "recap: time", state: recap, now: recap.phaseStart + 3 * S, view: VIEW },
    { name: "recap: rest", state: recap, now: recap.phaseStart + 6 * S, view: VIEW },
  ];
}

function report(what: string, error: string): void {
  console.error(`${APP}: ${what}: ${error}`);
}

const painter = new Painter({
  draw(elements) {
    displayDraw(APP, elements, (error) => {
      if (error !== undefined) report("draw", error);
      painter.settled(error !== undefined);
    });
  },
  clear(ids) {
    displayClear(APP, ids, (error) => {
      const failed = error !== undefined && error !== ALREADY_GONE;
      if (failed) report("clear", error);
      painter.settled(failed);
    });
  },
});

function main(): void {
  const all = scenes();
  let index = 0;
  let stopped = false;

  const show = () => {
    const scene = all[index]!;
    console.info(`${APP}: scene ${index + 1}/${all.length}: ${scene.name}`);
    painter.paint(setsFrame(scene.state, scene.now, scene.view));
  };

  const unbind = listen("input", (event) => {
    if (stopped) return;

    if (event.key === "encoder") {
      index = (index + event.delta + all.length) % all.length;
      show();
      return;
    }

    if (event.key === "back" && event.action === "short") {
      stopped = true;
      painter.stop();
      displayClear(APP, undefined, (error) => {
        if (error !== undefined) report("clear on exit", error);
      });
      // The unbind is the last handle: scheduled, so this callback returns first.
      setTimeout(unbind, 0);
    }
  });

  show();
}

main();
