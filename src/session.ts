// One running session, whatever its mode, behind the same few calls: main.ts drives a session
// without knowing whether it is sets or intervals. Pure.

import type { DisplayElement } from "@shared/device";
import type { Cue } from "./engine/cues.ts";
import { startIntervals, stepIntervals, type IntervalsConfig, type IntervalsState } from "./engine/intervalsEngine.ts";
import { startSession, step, type SetsConfig, type SetsEvent, type SetsOptions, type SetsState } from "./engine/setsEngine.ts";
import { intervalsFrame, msUntilIntervalsChange, type IntervalsView } from "./screens/intervals.ts";
import { msUntilChange, setsFrame, type SetsView } from "./screens/sets.ts";

export type SessionEvent = SetsEvent;

export interface Session {
  /** Applies an event that happened at `now`, and says what to play and whether to leave. */
  send(event: SessionEvent, now: number): { cues: Cue[]; exit: boolean };
  frame(now: number): DisplayElement[];
  /** Milliseconds after `now` the picture next changes; Infinity when only an input can change it. */
  msUntilChange(now: number): number;
}

export function setsSession(config: SetsConfig, options: SetsOptions, view: SetsView, now: number): Session {
  let state: SetsState = startSession(config, options, now);
  return {
    send(event, at) {
      const result = step(state, event, at);
      state = result.state;
      return { cues: result.cues, exit: result.exit };
    },
    frame: (at) => setsFrame(state, at, view),
    msUntilChange: (at) => msUntilChange(state, at, view),
  };
}

export function intervalsSession(config: IntervalsConfig, view: IntervalsView, now: number): Session {
  let state: IntervalsState = startIntervals(config, now);
  return {
    send(event, at) {
      const result = stepIntervals(state, event, at);
      state = result.state;
      return { cues: result.cues, exit: result.exit };
    },
    frame: (at) => intervalsFrame(state, at, view),
    msUntilChange: (at) => msUntilIntervalsChange(state, at, view),
  };
}
