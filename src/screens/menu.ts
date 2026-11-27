// What both displays show in the menu and the configuration screens. Pure.

import type { DisplayElement } from "@shared/device";
import { TABATA, type IntervalsConfig } from "../engine/intervalsEngine.ts";
import type { SetsConfig } from "../engine/setsEngine.ts";
import { formatCountdown } from "../format.ts";
import { INTERVALS_FIELDS, modeOf, SETS_FIELDS, type ConfigState, type Entry, type MenuState } from "../navigation.ts";
import type { Memory, Mode } from "../storage.ts";
import { back, bigRight, COLORS, FRONT, span, text } from "./common.ts";

const TITLE: Record<Entry, string> = { last: "LAST", sets: "SETS", intervals: "INTERVALS", tabata: "TABATA" };
const MODE_NAME: Record<Mode, string> = { sets: "Sets", intervals: "Intervals", tabata: "Tabata" };

/** A short duration as m:ss, every time: "0:40". */
const clock = (ms: number) => formatCountdown(ms);

export function setsSummary(config: SetsConfig): string {
  return `${config.sets === null ? "No limit" : `${config.sets} sets`}, ${clock(config.restMs)} rest`;
}

export function intervalsSummary(config: IntervalsConfig): string {
  return `${clock(config.workMs)}/${clock(config.restMs)} x${config.rounds}`;
}

function summary(mode: Mode, memory: Memory): string {
  if (mode === "sets") return setsSummary(memory.sets);
  if (mode === "intervals") return intervalsSummary(memory.intervals);
  return intervalsSummary(TABATA);
}

/** The same, short enough for the front's small line: "4 x 1:30", "-- x 1:30", "0:40/0:20 x10". */
function shortSummary(mode: Mode, memory: Memory): string {
  if (mode !== "sets") return summary(mode, memory);
  return `${memory.sets.sets === null ? "--" : memory.sets.sets} x ${clock(memory.sets.restMs)}`;
}

/**
 * The menu: the entry in bold, what it would start in small under it, and its place in the list
 * at the bottom right when there is room for it.
 */
export function menuFrame(nav: MenuState, memory: Memory): DisplayElement[] {
  const entry = nav.entries[nav.index]!;
  const mode = modeOf(entry, memory);
  const line = text("front", "summary", shortSummary(mode, memory), "tiny", COLORS.dim, FRONT.left, 12, "mid_left");
  const position = text("front", "position", `${nav.index + 1}/${nav.entries.length}`, "tiny", COLORS.dim, FRONT.right, 12, "mid_right");
  const fits = span(line).to + 3 <= span(position).from;

  return [
    text("front", "title", TITLE[entry], "bold", entry === "last" ? COLORS.go : COLORS.plain, FRONT.left, 0, "top_left"),
    line,
    ...(fits ? [position] : []),
    ...back("GYM BAR", entry === "last" ? `Last: ${MODE_NAME[mode]}` : MODE_NAME[mode], summary(mode, memory), [
      "Wheel: choose   Button: start",
      mode === "tabata" ? "OK: start   Back: quit" : "OK: set up   Back: quit",
    ]),
  ];
}

const FIELD_LABEL: Record<string, string> = { restMs: "REST", sets: "SETS", workMs: "WORK", rounds: "ROUNDS", prepMs: "PREP" };
const FIELD_NAME: Record<string, string> = { restMs: "Rest", sets: "Sets", workMs: "Work", rounds: "Rounds", prepMs: "Get ready" };

/** A field's value as the configuration shows it. */
export function fieldValue(config: ConfigState, field: string): string {
  const draft = config.draft as unknown as Record<string, number | null>;
  const value = draft[field];
  if (field === "sets") return value === null ? "--" : `${value}`;
  if (field === "rounds") return `${value}`;
  if (field === "prepMs" && value === 0) return "OFF";
  return clock(value ?? 0);
}

/** A configuration screen: the field in bold on the left, its value in big digits on the right. */
export function configFrame(config: ConfigState): DisplayElement[] {
  const fields: readonly string[] = config.mode === "sets" ? SETS_FIELDS : INTERVALS_FIELDS;
  const field = fields[config.field]!;
  const value = fieldValue(config, field);
  const where = `${config.field + 1}/${fields.length}`;
  const detail = field === "sets" && value === "--" ? "No limit" : `${FIELD_NAME[field]}: ${field === "sets" ? `${value} sets` : value}`;

  return [
    text("front", "title", FIELD_LABEL[field]!, "bold", COLORS.dim, FRONT.left, 0, "top_left"),
    // Only the field's place: the mode's name is on the back, and would run into the value.
    text("front", "summary", where, "tiny", COLORS.dim, FRONT.left, 12, "mid_left"),
    bigRight("big", value, COLORS.plain),
    ...back(config.mode === "sets" ? "SETS" : "INTERVALS", detail, config.mode === "sets" ? setsSummary(config.draft) : intervalsSummary(config.draft), [
      "Wheel: change   OK: next",
      "Button: start   Back: menu",
    ]),
  ];
}
