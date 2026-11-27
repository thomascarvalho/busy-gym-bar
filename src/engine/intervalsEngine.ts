// The interval session (HIIT, Tabata): a pure state machine that runs by itself, PREP then WORK and
// REST in turn, then the recap. Like the sets engine, it reads no clock of its own.
//
// A phase that ends by itself hands over at the exact moment it was due, not when the tick that
// noticed it came in: late ticks never push the following phases back, so a long session keeps
// exact time.

import type { Cue } from "./cues.ts";

export const WORK = { minMs: 5_000, maxMs: 5 * 60_000, stepMs: 5_000 };
export const REST_INTERVAL = { minMs: 0, maxMs: 5 * 60_000, stepMs: 5_000 };
export const ROUNDS = { min: 1, max: 30 };
export const PREP = { minMs: 0, maxMs: 60_000, stepMs: 5_000, defaultMs: 10_000 };

/** Seconds left in a phase at which the count plays. */
export const COUNT_FROM_S = 3;

export interface IntervalsConfig {
  workMs: number;
  /** 0: no rest, the rounds follow one another. */
  restMs: number;
  rounds: number;
  /** 0: no preparation, the first round starts at once. */
  prepMs: number;
}

export const TABATA: IntervalsConfig = { workMs: 20_000, restMs: 10_000, rounds: 8, prepMs: PREP.defaultMs };

export type IntervalPhase = "prep" | "work" | "rest" | "confirm" | "recap";
type Running = Exclude<IntervalPhase, "confirm" | "recap">;

export interface IntervalsState {
  config: IntervalsConfig;
  phase: IntervalPhase;
  /** The round under way, 1-based; during the rest, the one just done. */
  round: number;
  /** Rounds whose work was done to the end or skipped. */
  roundsDone: number;
  phaseStart: number;
  phasePausedMs: number;
  pausedAt: number | null;
  /** The last second of the phase a count was played for. */
  lastCueS: number;
  sessionStart: number;
  sessionPausedMs: number;
  /** Work done in the rounds already over. */
  workTotalMs: number;
  confirmFrom: { phase: Running; wasPaused: boolean } | null;
  endedAt: number | null;
}

export type IntervalsEvent = { type: "start" } | { type: "ok" } | { type: "ok_long" } | { type: "wheel"; step: 1 | -1 } | { type: "tick" };

export interface IntervalsStep {
  state: IntervalsState;
  cues: Cue[];
  exit: boolean;
}

export function startIntervals(config: IntervalsConfig, now: number): IntervalsState {
  const first: Running = config.prepMs > 0 ? "prep" : "work";
  return {
    config,
    phase: first,
    round: 1,
    roundsDone: 0,
    phaseStart: now,
    phasePausedMs: 0,
    pausedAt: null,
    lastCueS: Infinity,
    sessionStart: now,
    sessionPausedMs: 0,
    workTotalMs: 0,
    confirmFrom: null,
    endedAt: null,
  };
}

/** How long a running phase lasts. */
export function phaseLength(state: IntervalsState, phase: IntervalPhase = state.phase): number {
  if (phase === "prep") return state.config.prepMs;
  if (phase === "work") return state.config.workMs;
  if (phase === "rest") return state.config.restMs;
  return 0;
}

export function phaseElapsed(state: IntervalsState, now: number): number {
  return Math.max(0, (state.pausedAt ?? now) - state.phaseStart - state.phasePausedMs);
}

export function phaseLeft(state: IntervalsState, now: number): number {
  return Math.max(0, phaseLength(state) - phaseElapsed(state, now));
}

export function sessionElapsed(state: IntervalsState, now: number): number {
  const end = state.endedAt ?? state.pausedAt ?? now;
  return Math.max(0, end - state.sessionStart - state.sessionPausedMs);
}

function resume(state: IntervalsState, now: number): IntervalsState {
  if (state.pausedAt === null) return state;
  const paused = now - state.pausedAt;
  return { ...state, pausedAt: null, phasePausedMs: state.phasePausedMs + paused, sessionPausedMs: state.sessionPausedMs + paused };
}

/** @param countWork - Whether the work under way still has to be added; not when the caller already did. */
function finish(state: IntervalsState, now: number, countWork = true): IntervalsState {
  const work = countWork && state.phase === "work" ? Math.min(state.config.workMs, phaseElapsed(state, now)) : 0;
  const settled = resume(state, now);
  return {
    ...settled,
    phase: "recap",
    phaseStart: now,
    phasePausedMs: 0,
    workTotalMs: settled.workTotalMs + work,
    confirmFrom: null,
    endedAt: now,
  };
}

/**
 * The phase after the current one, entered at `at`.
 * @returns The new state and the cue that marks the change.
 */
function advance(state: IntervalsState, at: number): { state: IntervalsState; cue: Cue } {
  const enter = (phase: Running, changes: Partial<IntervalsState> = {}) =>
    ({ ...state, phase, phaseStart: at, phasePausedMs: 0, lastCueS: Infinity, ...changes }) as IntervalsState;

  if (state.phase === "prep") return { state: enter("work"), cue: "work" };

  if (state.phase === "work") {
    const work = Math.min(state.config.workMs, phaseElapsed(state, at));
    const done = { ...state, roundsDone: state.round, workTotalMs: state.workTotalMs + work };
    if (state.round >= state.config.rounds) return { state: finish(done, at, false), cue: "done" };
    if (state.config.restMs > 0) return { state: { ...enter("rest"), roundsDone: done.roundsDone, workTotalMs: done.workTotalMs }, cue: "rest" };
    return { state: { ...enter("work", { round: state.round + 1 }), roundsDone: done.roundsDone, workTotalMs: done.workTotalMs }, cue: "work" };
  }

  return { state: enter("work", { round: state.round + 1 }), cue: "work" };
}

/** The phases due by `now`, each one starting exactly when the one before was due to end. */
function catchUp(state: IntervalsState, now: number): { state: IntervalsState; cues: Cue[] } {
  let current = state;
  let cue: Cue | null = null;
  // Bounded: a phase lasts at least 5 s of work, so a very late tick only crosses a few of them.
  for (let guard = 0; guard < 4 * ROUNDS.max + 2; guard++) {
    if (current.phase === "recap" || current.phase === "confirm") break;
    const length = phaseLength(current);
    const dueAt = current.phaseStart + current.phasePausedMs + length;
    if (now < dueAt) break;
    const next = advance(current, dueAt);
    current = next.state;
    cue = next.cue;
  }
  // Only the last change is worth a sound: the others are already over.
  return { state: current, cues: cue === null ? [] : [cue] };
}

function countCue(state: IntervalsState, now: number): { state: IntervalsState; cues: Cue[] } {
  const second = Math.ceil(phaseLeft(state, now) / 1000);
  if (second >= state.lastCueS) return { state, cues: [] };
  const next = { ...state, lastCueS: second };
  return { state: next, cues: second >= 1 && second <= COUNT_FROM_S ? ["count"] : [] };
}

export function stepIntervals(state: IntervalsState, event: IntervalsEvent, now: number): IntervalsStep {
  const none = (next: IntervalsState): IntervalsStep => ({ state: next, cues: [], exit: false });

  if (state.phase === "recap") {
    if (event.type === "start") return none(startIntervals(state.config, now));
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
      return none(paused ? resume(state, now) : { ...state, pausedAt: now });

    case "ok_long":
      return none({
        ...state,
        pausedAt: state.pausedAt ?? now,
        phase: "confirm",
        confirmFrom: { phase: state.phase as Running, wasPaused: paused },
      });

    case "start": {
      if (paused) return none(state);
      const next = advance(state, now);
      return { state: next.state, cues: [next.cue], exit: false };
    }

    case "wheel":
      return none(state);

    case "tick": {
      if (paused) return none(state);
      const caught = catchUp(state, now);
      if (caught.cues.length > 0) return { state: caught.state, cues: caught.cues, exit: false };
      const counted = countCue(caught.state, now);
      return { state: counted.state, cues: counted.cues, exit: false };
    }
  }
}

export function intervalsRecap(state: IntervalsState): { rounds: number; totalMs: number; workMs: number } {
  return { rounds: state.roundsDone, totalMs: sessionElapsed(state, state.endedAt ?? state.phaseStart), workMs: state.workTotalMs };
}
