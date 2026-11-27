import { audioPlay, audioStop, displayClear, displayDraw, getAppSettings } from "@shared/device";
import manifest from "./appmeta/manifest.json";
import { soundFor } from "./audio.ts";
import { makeClock } from "./clock.ts";
import type { Cue } from "./engine/cues.ts";
import type { IntervalsConfig } from "./engine/intervalsEngine.ts";
import type { SetsConfig } from "./engine/setsEngine.ts";
import { toAction } from "./input.ts";
import { menu, navigate, type NavEvent, type NavState } from "./navigation.ts";
import { Painter } from "./painter.ts";
import { configFrame, menuFrame } from "./screens/menu.ts";
import { intervalsSession, setsSession, type Session, type SessionEvent } from "./session.ts";
import { DEFAULTS, readSettings, SETTINGS_VERSION, type Settings } from "./settings.ts";
import { MemoryStore, remember, type Memory, type Mode } from "./storage.ts";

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

const clock = makeClock(Date.now);

/** Read once at startup; a change takes effect when the app is restarted. */
let settings: Settings = DEFAULTS;

const memoryStore = new MemoryStore(typeof localStorage === "undefined" ? undefined : localStorage);
let memory: Memory = memoryStore.load();

/** What is on screen: the menu or a configuration, or a session under way. */
let screen: { kind: "nav"; nav: NavState } | { kind: "session"; session: Session; mode: Mode } = { kind: "nav", nav: menu(memory) };

/** False until the settings are in: nothing is drawn and no input is taken before that. */
let loaded = false;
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
  if (stopped || !loaded) return;
  drawnAt = now;
  if (screen.kind === "session") painter.paint(screen.session.frame(now));
  else painter.paint(screen.nav.screen === "menu" ? menuFrame(screen.nav, memory) : configFrame(screen.nav));
}

function play(cue: Cue): void {
  const path = soundFor(cue, settings);
  if (path === null) return;
  audioPlay(APP, path, (error) => {
    if (error !== undefined) report(`sound ${cue}`, error);
  });
}

function silence(): void {
  audioStop(APP, (error) => {
    if (error !== undefined && error !== NOTHING_PLAYING) report("stopping the sound", error);
  });
}

function clearTick(): void {
  if (tickTimer !== undefined) clearTimeout(tickTimer);
  tickTimer = undefined;
}

/** Arms the one timer a session runs on: the next moment its picture changes. Menus need none. */
function schedule(): void {
  clearTick();
  if (stopped || screen.kind !== "session") return;

  const wait = screen.session.msUntilChange(drawnAt);
  if (!Number.isFinite(wait)) return;

  // From the moment the frame on screen was drawn for, minus what has gone by since.
  const left = wait - (clock.now() - drawnAt) + CLOCK_STEP_MS;
  tickTimer = setTimeout(() => {
    tickTimer = undefined;
    sessionEvent({ type: "tick" });
  }, Math.max(MIN_TIMER_MS, clock.realMs(left)));
}

/** Back to the menu, on the entry of the mode just left. */
function toMenu(mode: Mode): void {
  clearTick();
  silence();
  const nav = menu(memory);
  screen = { kind: "nav", nav: { ...nav, index: Math.max(0, nav.entries.indexOf(mode)) } };
  paint(clock.now());
}

function launch(mode: Mode, config: SetsConfig | IntervalsConfig): void {
  const now = clock.now();
  const session =
    mode === "sets"
      ? setsSession(config as SetsConfig, { autoNext: settings.autoNext }, { showSetTimer: settings.showSetTimer, visualAlert: settings.visualAlert }, now)
      : intervalsSession(config as IntervalsConfig, { visualAlert: settings.visualAlert }, now);
  screen = { kind: "session", session, mode };
  paint(now);
  schedule();

  // After the frame is on its way, because the write goes to flash; and only when something changed.
  memory = remember(memory, mode, config);
  const error = memoryStore.save(memory);
  if (error !== undefined) report("remembering the session", error);
}

function sessionEvent(event: SessionEvent): void {
  if (stopped || screen.kind !== "session") return;
  const now = clock.now();
  const result = screen.session.send(event, now);
  for (const cue of result.cues) play(cue);
  if (result.exit) {
    toMenu(screen.mode);
    return;
  }
  paint(now);
  schedule();
}

function navEvent(event: NavEvent): void {
  if (screen.kind !== "nav") return;
  const result = navigate(screen.nav, event, memory);
  if ("quit" in result) {
    stop();
    return;
  }
  if ("launch" in result) {
    launch(result.launch.mode, result.launch.config);
    return;
  }
  screen = { kind: "nav", nav: result.nav };
  paint(clock.now());
}

/**
 * Stops the app: clears every timer, the sound and both displays, and detaches the input handler.
 * The requests are not waited for: the runtime keeps the app alive until they settle. The unbind
 * waits for a timer: it is the last handle, and this is called from inside the input handler.
 */
function stop(): void {
  if (stopped) return;
  stopped = true;

  clearTick();
  if (retryTimer !== undefined) clearTimeout(retryTimer);
  retryTimer = undefined;
  painter.stop();
  silence();
  displayClear(APP, undefined, (error) => {
    if (error !== undefined) report("clear on exit", error);
  });

  const unbind = unbindInput;
  unbindInput = undefined;
  if (unbind !== undefined) setTimeout(unbind, 0);
}

/** Reads the settings document. A failure or a version mismatch falls back to the defaults, so the app still runs. */
async function loadSettings(): Promise<Settings> {
  try {
    const { version, values } = await getAppSettings(APP);
    if (version !== SETTINGS_VERSION) {
      console.info(`${APP}: settings version ${version} != ${SETTINGS_VERSION}, using defaults`);
      return DEFAULTS;
    }
    return readSettings(values);
  } catch (error) {
    report("settings unavailable, using defaults", error);
    return DEFAULTS;
  }
}

/** Entry point, called at the end of the file: the device runs this script once and starts nothing by itself. */
function main(): void {
  unbindInput = listen("input", (event) => {
    if (stopped) return;
    const action = toAction(event);
    if (action === null) return;

    if (!loaded) {
      if (action.type === "back") stop();
      return;
    }

    // On a short press of Back the firmware may wipe what the app has drawn: everything is sent again.
    if (action.type === "back") painter.invalidate();

    if (screen.kind === "session") {
      if (action.type === "back") toMenu(screen.mode);
      else sessionEvent(action);
      return;
    }

    if (action.type === "ok_long" || action.type === "tick") return;
    navEvent(action);
  });

  void loadSettings().then((stored) => {
    if (stopped) return;
    settings = stored;
    loaded = true;
    paint(clock.now());
  });
}

main();
