// The menu and the configuration screens: which entry or field is selected, and what the keys do
// there. Pure: starting the session is main.ts's job.

import { PREP, REST_INTERVAL, ROUNDS, WORK, type IntervalsConfig } from "./engine/intervalsEngine.ts";
import { REST, SETS, type SetsConfig } from "./engine/setsEngine.ts";
import { configFor, type Memory, type Mode } from "./storage.ts";

/** A menu entry: "last" relaunches the mode used last, with its configuration. */
export type Entry = "last" | Mode;

export interface MenuState {
  screen: "menu";
  entries: Entry[];
  index: number;
}

export type SetsField = "restMs" | "sets";
export type IntervalsField = "workMs" | "restMs" | "rounds" | "prepMs";

export type ConfigState =
  | { screen: "config"; mode: "sets"; field: number; draft: SetsConfig }
  | { screen: "config"; mode: "intervals"; field: number; draft: IntervalsConfig };

export type NavState = MenuState | ConfigState;

export type NavEvent = { type: "wheel"; step: 1 | -1 } | { type: "ok" } | { type: "start" } | { type: "back" };

export type NavResult =
  | { nav: NavState }
  | { nav: NavState; launch: { mode: Mode; config: SetsConfig | IntervalsConfig } }
  | { nav: NavState; quit: true };

export const SETS_FIELDS: readonly SetsField[] = ["restMs", "sets"];
export const INTERVALS_FIELDS: readonly IntervalsField[] = ["workMs", "restMs", "rounds", "prepMs"];

export function menu(memory: Memory, index = 0): MenuState {
  const entries: Entry[] = memory.last === null ? ["sets", "intervals", "tabata"] : ["last", "sets", "intervals", "tabata"];
  return { screen: "menu", entries, index: Math.min(index, entries.length - 1) };
}

/** The mode an entry starts. */
export function modeOf(entry: Entry, memory: Memory): Mode {
  return entry === "last" ? memory.last! : entry;
}

function wrap(index: number, length: number): number {
  return (index + length) % length;
}

function stepDuration(value: number, step: 1 | -1, range: { minMs: number; maxMs: number; stepMs: number }): number {
  return Math.min(range.maxMs, Math.max(range.minMs, value + step * range.stepMs));
}

/** Sets go 1 to 10, then no limit; turning back from no limit gives 10. */
function stepSets(value: number | null, step: 1 | -1): number | null {
  if (value === null) return step > 0 ? null : SETS.max;
  const next = value + step;
  if (next > SETS.max) return null;
  return Math.max(SETS.min, next);
}

function turn(config: ConfigState, step: 1 | -1): ConfigState {
  if (config.mode === "sets") {
    const field = SETS_FIELDS[config.field]!;
    const draft = { ...config.draft };
    if (field === "restMs") draft.restMs = stepDuration(draft.restMs, step, REST);
    else draft.sets = stepSets(draft.sets, step);
    return { ...config, draft };
  }
  const field = INTERVALS_FIELDS[config.field]!;
  const draft = { ...config.draft };
  if (field === "workMs") draft.workMs = stepDuration(draft.workMs, step, WORK);
  else if (field === "restMs") draft.restMs = stepDuration(draft.restMs, step, REST_INTERVAL);
  else if (field === "prepMs") draft.prepMs = stepDuration(draft.prepMs, step, PREP);
  else draft.rounds = Math.min(ROUNDS.max, Math.max(ROUNDS.min, draft.rounds + step));
  return { ...config, draft };
}

function openConfig(mode: Mode, memory: Memory): ConfigState | null {
  if (mode === "sets") return { screen: "config", mode, field: 0, draft: configFor(memory, mode) as SetsConfig };
  if (mode === "intervals") return { screen: "config", mode, field: 0, draft: configFor(memory, mode) as IntervalsConfig };
  // Tabata is a fixed preset: nothing to configure.
  return null;
}

export function navigate(nav: NavState, event: NavEvent, memory: Memory): NavResult {
  if (nav.screen === "menu") {
    const entry = nav.entries[nav.index]!;
    switch (event.type) {
      case "wheel":
        return { nav: { ...nav, index: wrap(nav.index + event.step, nav.entries.length) } };
      case "start": {
        const mode = modeOf(entry, memory);
        return { nav, launch: { mode, config: configFor(memory, mode) } };
      }
      case "ok": {
        const mode = modeOf(entry, memory);
        const config = openConfig(mode, memory);
        if (config === null) return { nav, launch: { mode, config: configFor(memory, mode) } };
        return { nav: config };
      }
      case "back":
        return { nav, quit: true };
    }
  }

  const fields = nav.mode === "sets" ? SETS_FIELDS.length : INTERVALS_FIELDS.length;
  switch (event.type) {
    case "wheel":
      return { nav: turn(nav, event.step) };
    case "ok":
      return { nav: { ...nav, field: wrap(nav.field + 1, fields) } };
    case "start":
      return { nav, launch: { mode: nav.mode, config: nav.draft } };
    case "back": {
      const back = menu(memory);
      return { nav: { ...back, index: Math.max(0, back.entries.indexOf(nav.mode)) } };
    }
  }
}
