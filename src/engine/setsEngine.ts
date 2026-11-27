// The sets and rest session: a pure state machine. It takes events stamped with the time they
// happened and returns the next state and what the app should do about it. It reads no clock of
// its own: every duration is the difference between timestamps it was handed, minus the time spent
// paused, so a session keeps exact time however late or irregular the ticks are.

export const REST = { minMs: 15_000, maxMs: 5 * 60_000, stepMs: 15_000, defaultMs: 90_000 };
export const SETS = { min: 1, max: 10, default: 4 };

/** The wheel during a rest moves its end by this much, and never leaves less than `REST_FLOOR_MS`. */
export const REST_NUDGE_MS = 15_000;
export const REST_FLOOR_MS = 5_000;
/** Nor more than this, which is what the display can show. */
export const REST_CEILING_MS = 9 * 60_000 + 59_000;

/** Rest seconds left at which a cue plays: one warning, then a count. */
export const WARN_AT_S = 10;
export const COUNT_FROM_S = 3;

export interface SetsConfig {
  restMs: number;
  /** null: no set limit, the session ends when the user ends it. */
  sets: number | null;
}

export interface SetsOptions {
  /** Start the next set as soon as the rest is over, without waiting for the big button. */
  autoNext: boolean;
}

/** What the app should play. The audio layer decides which of them the settings let through. */
export type Cue =
  /** Ten seconds of rest left. */
  | "warn"
  /** 3, 2 and 1 seconds of rest left. */
  | "count"
  /** The rest is over. */
  | "end";

export type Phase =
  /** A set is under way; the big button ends it. */
  | "set"
  /** Resting between two sets, counting down. */
  | "rest"
  /** The rest is over and the next set waits for the big button. */
  | "ready"
  /** Asking whether to end the session. */
  | "confirm"
  /** The session is over. */
  | "recap";

export interface SetsState {
  config: SetsConfig;
  options: SetsOptions;
  phase: Phase;
  /** In "set", the set under way; in "rest", the set just done; in "ready", the next one. 1-based. */
  set: number;
  setsDone: number;
  /** When the current phase started. */
  phaseStart: number;
  /** Time spent paused since then. */
  phasePausedMs: number;
  /** When the pause started, if the session is paused. */
  pausedAt: number | null;
  /** How long the current rest lasts, after the wheel moved it. */
  restMs: number;
  /** The last rest second a cue was played for, so each one plays once. */
  lastCueS: number;
  sessionStart: number;
  sessionPausedMs: number;
  /** Rest taken in the rests already over. */
  restTotalMs: number;
  /** What the confirmation goes back to if the user keeps going. */
  confirmFrom: { phase: Exclude<Phase, "confirm" | "recap">; wasPaused: boolean } | null;
  endedAt: number | null;
}

export type SetsEvent =
  | { type: "start" }
  | { type: "ok" }
  | { type: "ok_long" }
  | { type: "wheel"; step: 1 | -1 }
  | { type: "tick" };

export interface Step {
  state: SetsState;
  cues: Cue[];
  /** The user asked to leave the session for the menu. */
  exit: boolean;
}

export function startSession(config: SetsConfig, options: SetsOptions, now: number): SetsState {
  return {
    config,
    options,
    phase: "set",
    set: 1,
    setsDone: 0,
    phaseStart: now,
    phasePausedMs: 0,
    pausedAt: null,
    restMs: config.restMs,
    lastCueS: Infinity,
    sessionStart: now,
    sessionPausedMs: 0,
    restTotalMs: 0,
    confirmFrom: null,
    endedAt: null,
  };
}

/** Time spent in the current phase, not counting pauses. */
export function phaseElapsed(state: SetsState, now: number): number {
  return Math.max(0, (state.pausedAt ?? now) - state.phaseStart - state.phasePausedMs);
}

/** Rest left, in the "rest" phase. */
export function restLeft(state: SetsState, now: number): number {
  return Math.max(0, state.restMs - phaseElapsed(state, now));
}

/** The session's length so far, or in all once it is over, not counting pauses. */
export function sessionElapsed(state: SetsState, now: number): number {
  const end = state.endedAt ?? state.pausedAt ?? now;
  return Math.max(0, end - state.sessionStart - state.sessionPausedMs);
}

function lastSet(state: SetsState): boolean {
  return state.config.sets !== null && state.set >= state.config.sets;
}

function enter(state: SetsState, phase: Phase, now: number, changes: Partial<SetsState> = {}): SetsState {
  return { ...state, phase, phaseStart: now, phasePausedMs: 0, ...changes };
}

function pause(state: SetsState, now: number): SetsState {
  return state.pausedAt === null ? { ...state, pausedAt: now } : state;
}

function resume(state: SetsState, now: number): SetsState {
  if (state.pausedAt === null) return state;
  const paused = now - state.pausedAt;
  return {
    ...state,
    pausedAt: null,
    phasePausedMs: state.phasePausedMs + paused,
    sessionPausedMs: state.sessionPausedMs + paused,
  };
}

/** Rest taken so far in the current rest. */
function restTaken(state: SetsState, now: number): number {
  return Math.min(state.restMs, phaseElapsed(state, now));
}

function finish(state: SetsState, now: number): SetsState {
  const rest = state.phase === "rest" ? restTaken(state, now) : 0;
  const settled = resume(state, now);
  return {
    ...enter(settled, "recap", now),
    restTotalMs: settled.restTotalMs + rest,
    confirmFrom: null,
    endedAt: now,
  };
}

/** The set just finished: rest, or end the session after the last one. */
function setDone(state: SetsState, now: number): SetsState {
  const done = { ...state, setsDone: state.set };
  if (lastSet(state)) return finish(done, now);
  return enter(done, "rest", now, { restMs: state.config.restMs, lastCueS: Infinity });
}

/** The rest is over, by itself or skipped: on to the next set, or wait for it. */
function restDone(state: SetsState, now: number, skipped: boolean): SetsState {
  const ended = { ...state, restTotalMs: state.restTotalMs + restTaken(state, now), set: state.set + 1 };
  if (skipped || state.options.autoNext) return enter(ended, "set", now);
  return enter(ended, "ready", now);
}

/** The cue for the rest second that just started, if one is due. */
function restCue(state: SetsState, now: number): { cue: Cue | null; second: number } {
  const second = Math.ceil(restLeft(state, now) / 1000);
  if (second >= state.lastCueS) return { cue: null, second: state.lastCueS };
  if (second <= COUNT_FROM_S && second >= 1) return { cue: "count", second };
  if (second <= WARN_AT_S && state.lastCueS > WARN_AT_S && second > COUNT_FROM_S) return { cue: "warn", second };
  return { cue: null, second };
}

/**
 * Applies `event`, which happened at `now`.
 * `tick` is only a chance to look at the clock: send one whenever the screen may need to change.
 */
export function step(state: SetsState, event: SetsEvent, now: number): Step {
  const none = (next: SetsState): Step => ({ state: next, cues: [], exit: false });

  if (state.phase === "recap") {
    if (event.type === "start") return none(startSession(state.config, state.options, now));
    if (event.type === "ok") return { state, cues: [], exit: true };
    return none(state);
  }

  if (state.phase === "confirm") {
    const from = state.confirmFrom!;
    if (event.type === "start") return none(finish({ ...state, phase: from.phase }, now));
    if (event.type === "ok") {
      const back = { ...state, phase: from.phase, confirmFrom: null };
      return none(from.wasPaused ? back : resume(back, now));
    }
    return none(state);
  }

  const paused = state.pausedAt !== null;

  switch (event.type) {
    case "ok":
      return none(paused ? resume(state, now) : pause(state, now));

    case "ok_long":
      return none({ ...pause(state, now), phase: "confirm", confirmFrom: { phase: state.phase, wasPaused: paused } });

    case "start":
      if (paused) return none(state);
      if (state.phase === "set") return none(setDone(state, now));
      if (state.phase === "rest") return none(restDone(state, now, true));
      return none(enter(state, "set", now));

    case "wheel": {
      if (state.phase !== "rest") return none(state);
      const left = restLeft(state, now);
      let next = left + event.step * REST_NUDGE_MS;
      if (event.step < 0) next = Math.max(Math.min(left, REST_FLOOR_MS), next);
      next = Math.min(REST_CEILING_MS, next);
      const restMs = phaseElapsed(state, now) + next;
      // Counting from the new end: a rest pushed back above ten seconds warns again.
      return none({ ...state, restMs, lastCueS: Math.ceil(next / 1000) });
    }

    case "tick": {
      if (paused || state.phase !== "rest") return none(state);
      if (restLeft(state, now) <= 0) return { state: restDone(state, now, false), cues: ["end"], exit: false };

      const { cue, second } = restCue(state, now);
      const next = second === state.lastCueS ? state : { ...state, lastCueS: second };
      return { state: next, cues: cue === null ? [] : [cue], exit: false };
    }
  }
}

/** What the recap shows. */
export function recap(state: SetsState): { sets: number; totalMs: number; restMs: number } {
  return { sets: state.setsDone, totalMs: sessionElapsed(state, state.endedAt ?? state.phaseStart), restMs: state.restTotalMs };
}
