// Step 3: a session, for real. It starts at once, in the mode set by `MODE` below: 4 sets with
// 1:30 of rest, or a Tabata. The menu, the configuration and the settings come in step 4.

import { audioPlay, audioStop, displayClear, displayDraw } from "@shared/device";
import manifest from "./appmeta/manifest.json";
import { soundFor, type AudioSettings } from "./audio.ts";
import { makeClock } from "./clock.ts";
import type { Cue } from "./engine/cues.ts";
import { TABATA } from "./engine/intervalsEngine.ts";
import { REST, SETS } from "./engine/setsEngine.ts";
import { toAction } from "./input.ts";
import { Painter } from "./painter.ts";
import type { SetsView } from "./screens/sets.ts";
import { intervalsSession, setsSession, type Session, type SessionEvent } from "./session.ts";

const APP = manifest.id;

/** What the device answers when asked to clear elements it is not showing, or to stop a sound when none plays. */
const ALREADY_GONE = "HTTP 400";
const NOTHING_PLAYING = "HTTP 410";

/** How long after a draw the device did not take the frame is sent again. */
const RETRY_MS = 1000;

/**
 * Added to every wait: the bar's clock moves in steps of about 4 ms, so a timer that fires right on
 * a change could still read the time just before it.
 */
const CLOCK_STEP_MS = 4;
/** No timer shorter than this. */
const MIN_TIMER_MS = 10;

// The defaults until the settings are read, in step 4.
const VIEW: SetsView = { showSetTimer: false, visualAlert: true };
const AUDIO: AudioSettings = { sound: "on", countdownBeeps: true };
const AUTO_NEXT = false;

/** Which session the app opens on, until the menu comes. */
const MODE = "tabata" as "sets" | "tabata";

const clock = makeClock(Date.now);

const session: Session =
  MODE === "sets"
    ? setsSession({ sets: SETS.default, restMs: REST.defaultMs }, { autoNext: AUTO_NEXT }, VIEW, clock.now())
    : intervalsSession(TABATA, { visualAlert: VIEW.visualAlert }, clock.now());
let stopped = false;
/** The moment the frame on screen was drawn for: the next wait is counted from it, not from when the draw went out. */
let drawnAt = clock.now();

let tickTimer: ReturnType<typeof setTimeout> | undefined;
let retryTimer: ReturnType<typeof setTimeout> | undefined;
let unbindInput: BusyUnbind | undefined;

function report(what: string, error: unknown): void {
  console.error(`${APP}: ${what}: ${error instanceof Error ? error.message : String(error)}`);
}

const painter = new Painter({
  draw(elements) {
    displayDraw(APP, elements, (error) => settled("draw", error));
  },
  clear(ids) {
    // A 400 on a clear means the device no longer has those elements, which is what was asked for.
    displayClear(APP, ids, (error) => settled("clear", error === ALREADY_GONE ? undefined : error));
  },
});

function settled(what: string, error: string | undefined): void {
  if (error !== undefined) report(what, error);
  painter.settled(error !== undefined);
  if (stopped || error === undefined || retryTimer !== undefined) return;

  // Not right away: a device in trouble gets a moment before the frame is sent again.
  retryTimer = setTimeout(() => {
    retryTimer = undefined;
    paint(clock.now());
  }, RETRY_MS);
}

function paint(now: number): void {
  if (stopped) return;
  drawnAt = now;
  painter.paint(session.frame(now));
}

function play(cue: Cue): void {
  const path = soundFor(cue, AUDIO);
  if (path === null) return;
  audioPlay(APP, path, (error) => {
    if (error !== undefined) report(`sound ${cue}`, error);
  });
}

/** Arms the one timer the session runs on: the next moment the picture changes. */
function schedule(): void {
  if (tickTimer !== undefined) clearTimeout(tickTimer);
  tickTimer = undefined;
  if (stopped) return;

  const wait = session.msUntilChange(drawnAt);
  if (!Number.isFinite(wait)) return;

  // From the moment the frame on screen was drawn for, minus what has gone by since.
  const left = wait - (clock.now() - drawnAt) + CLOCK_STEP_MS;
  tickTimer = setTimeout(() => {
    tickTimer = undefined;
    dispatch({ type: "tick" });
  }, Math.max(MIN_TIMER_MS, clock.realMs(left)));
}

function dispatch(event: SessionEvent): void {
  if (stopped) return;
  const now = clock.now();
  const result = session.send(event, now);

  for (const cue of result.cues) play(cue);
  if (result.exit) {
    stop();
    return;
  }

  paint(now);
  schedule();
}

/**
 * Stops the app: clears every timer, the sound and both displays, and detaches the input handler.
 * The requests are not waited for: the runtime keeps the app alive until they settle. The unbind
 * waits for a timer: it is the last handle, and this is called from inside the input handler.
 */
function stop(): void {
  if (stopped) return;
  stopped = true;

  if (tickTimer !== undefined) clearTimeout(tickTimer);
  if (retryTimer !== undefined) clearTimeout(retryTimer);
  tickTimer = undefined;
  retryTimer = undefined;
  painter.stop();

  audioStop(APP, (error) => {
    if (error !== undefined && error !== NOTHING_PLAYING) report("stopping the sound", error);
  });
  displayClear(APP, undefined, (error) => {
    if (error !== undefined) report("clear on exit", error);
  });

  const unbind = unbindInput;
  unbindInput = undefined;
  if (unbind !== undefined) setTimeout(unbind, 0);
}

/** Entry point, called at the end of the file: the device runs this script once and starts nothing by itself. */
function main(): void {
  unbindInput = listen("input", (event) => {
    if (stopped) return;
    const action = toAction(event);
    if (action === null) return;

    // Back ends the session; the menu it goes back to comes in step 4, until then it quits.
    if (action.type === "back") {
      stop();
      return;
    }

    dispatch(action);
  });

  paint(clock.now());
  schedule();
}

main();
