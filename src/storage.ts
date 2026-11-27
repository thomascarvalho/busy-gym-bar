// The last configuration of each mode, and which one was used last, kept between launches in one
// JSON value. Pure apart from the store it is handed.

import { PREP, REST_INTERVAL, ROUNDS, TABATA, WORK, type IntervalsConfig } from "./engine/intervalsEngine.ts";
import { REST, SETS, type SetsConfig } from "./engine/setsEngine.ts";

export type Mode = "sets" | "intervals" | "tabata";
export const MODES: readonly Mode[] = ["sets", "intervals", "tabata"];

export interface Memory {
  /** The mode of the last session started; null until one was. */
  last: Mode | null;
  sets: SetsConfig;
  intervals: IntervalsConfig;
}

export const DEFAULT_MEMORY: Memory = {
  last: null,
  sets: { restMs: REST.defaultMs, sets: SETS.default },
  intervals: { workMs: 40_000, restMs: 20_000, rounds: 10, prepMs: PREP.defaultMs },
};

/** The part of `localStorage` used here. */
export interface Store {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

const KEY = "memory";

/** A stored duration, back on its step and inside its range; the default when it is not a number. */
function duration(value: unknown, range: { minMs: number; maxMs: number; stepMs: number }, fallback: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  const stepped = Math.round(value / range.stepMs) * range.stepMs;
  return Math.min(range.maxMs, Math.max(range.minMs, stepped));
}

function count(value: unknown, range: { min: number; max: number }, fallback: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  return Math.min(range.max, Math.max(range.min, Math.round(value)));
}

/** Reads what was stored, keeping only values a session can run with. */
export function readMemory(raw: string | null): Memory {
  if (raw === null) return DEFAULT_MEMORY;
  let parsed: Record<string, unknown>;
  try {
    const value: unknown = JSON.parse(raw);
    if (typeof value !== "object" || value === null) return DEFAULT_MEMORY;
    parsed = value as Record<string, unknown>;
  } catch {
    return DEFAULT_MEMORY;
  }

  const sets = (parsed["sets"] ?? {}) as Record<string, unknown>;
  const intervals = (parsed["intervals"] ?? {}) as Record<string, unknown>;
  const last = parsed["last"];
  const d = DEFAULT_MEMORY;

  return {
    last: typeof last === "string" && (MODES as readonly string[]).includes(last) ? (last as Mode) : null,
    sets: {
      restMs: duration(sets["restMs"], REST, d.sets.restMs),
      sets: sets["sets"] === null ? null : count(sets["sets"], SETS, d.sets.sets ?? SETS.default),
    },
    intervals: {
      workMs: duration(intervals["workMs"], WORK, d.intervals.workMs),
      restMs: duration(intervals["restMs"], REST_INTERVAL, d.intervals.restMs),
      rounds: count(intervals["rounds"], ROUNDS, d.intervals.rounds),
      prepMs: duration(intervals["prepMs"], PREP, d.intervals.prepMs),
    },
  };
}

/** The configuration a session in `mode` starts with. */
export function configFor(memory: Memory, mode: Mode): SetsConfig | IntervalsConfig {
  if (mode === "sets") return memory.sets;
  if (mode === "intervals") return memory.intervals;
  return TABATA;
}

/** What to remember once a session in `mode` starts with `config`. */
export function remember(memory: Memory, mode: Mode, config: SetsConfig | IntervalsConfig): Memory {
  if (mode === "sets") return { ...memory, last: mode, sets: config as SetsConfig };
  if (mode === "intervals") return { ...memory, last: mode, intervals: config as IntervalsConfig };
  return { ...memory, last: mode };
}

/**
 * Loads and saves the memory. Every `setItem` rewrites the app's whole store to flash, so a save
 * only writes when the value differs from what is stored.
 */
export class MemoryStore {
  private readonly store: Store | undefined;
  private saved: string | null = null;

  constructor(store: Store | undefined) {
    this.store = store;
  }

  load(): Memory {
    try {
      const raw = this.store?.getItem(KEY) ?? null;
      this.saved = raw;
      return readMemory(raw);
    } catch {
      return DEFAULT_MEMORY;
    }
  }

  /** @returns An error message when the write failed, undefined otherwise. */
  save(memory: Memory): string | undefined {
    if (this.store === undefined) return undefined;
    const raw = JSON.stringify(memory);
    if (raw === this.saved) return undefined;
    try {
      this.store.setItem(KEY, raw);
      this.saved = raw;
      return undefined;
    } catch (error) {
      return error instanceof Error ? error.message : String(error);
    }
  }
}
