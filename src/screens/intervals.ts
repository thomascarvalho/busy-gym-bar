// What both displays show during an interval session. Pure: state and time in, elements out.

import type { DisplayElement } from "@shared/device";
import {
  COUNT_FROM_S,
  intervalsRecap,
  phaseLeft,
  phaseLength,
  sessionElapsed,
  type IntervalPhase,
  type IntervalsState,
} from "../engine/intervalsEngine.ts";
import { formatCountdown, formatDuration, msUntilCountdownChanges } from "../format.ts";
import { back, bigLeft, COLORS, gauge, labelRight, msUntilGaugeChanges, recapPageFront, subLowRight, subRight, subTopRight, THIN_GAUGE } from "./common.ts";
import { BLINK_MS, RECAP_PAGE_MS } from "./sets.ts";

export interface IntervalsView {
  /** The digits blink over the last seconds of every phase. */
  visualAlert: boolean;
}

/** Each running phase has its own word and colour, to tell them apart at a glance. */
const LOOK: Record<"prep" | "work" | "rest", { label: string; color: string; title: string }> = {
  prep: { label: "PREP", color: COLORS.soon, title: "GET READY" },
  work: { label: "WORK", color: COLORS.go, title: "WORK" },
  rest: { label: "REST", color: COLORS.rest, title: "REST" },
};

function round(state: IntervalsState): string {
  return `${state.round}/${state.config.rounds}`;
}

/** The big digits' colour, or null while they blink off. */
function digitsColor(phase: "prep" | "work" | "rest", left: number, view: IntervalsView): string | null {
  const color = LOOK[phase].color;
  if (!view.visualAlert || left > COUNT_FROM_S * 1000) return color;
  return Math.ceil(left / BLINK_MS) % 2 === 0 ? color : null;
}

function runningFront(state: IntervalsState, phase: "prep" | "work" | "rest", now: number, view: IntervalsView): DisplayElement[] {
  const paused = state.pausedAt !== null;
  const left = phaseLeft(state, now);
  const look = LOOK[phase];
  const color = paused ? COLORS.frozen : digitsColor(phase, left, view);

  const elements: DisplayElement[] = [];
  if (color !== null) elements.push(bigLeft("big", formatCountdown(left), color));
  elements.push(labelRight("right", paused ? "PAUSE" : look.label, paused ? COLORS.paused : look.color));
  elements.push(subLowRight("sub", round(state), COLORS.dim));
  elements.push(...gauge(left, phaseLength(state, phase), paused ? COLORS.frozen : look.color, THIN_GAUGE));
  return elements;
}

export function intervalsRecapPage(state: IntervalsState, now: number): { label: string; value: string } {
  const figures = intervalsRecap(state);
  const pages = [
    { label: "ROUNDS", value: `${figures.rounds}` },
    { label: "TIME", value: formatDuration(figures.totalMs) },
    { label: "WORK", value: formatDuration(figures.workMs) },
  ];
  return pages[Math.floor(Math.max(0, now - state.phaseStart) / RECAP_PAGE_MS) % pages.length]!;
}

const HELP = {
  running: ["Button: skip this phase", "OK: pause   Hold OK: end"],
  paused: ["OK: resume", "Hold OK: end   Back: menu"],
  confirm: ["Button: end the session", "OK: keep going"],
  recap: ["Button: same again", "OK: menu"],
} as const;

function running(phase: IntervalPhase): phase is "prep" | "work" | "rest" {
  return phase === "prep" || phase === "work" || phase === "rest";
}

function backOf(state: IntervalsState, now: number): DisplayElement[] {
  const paused = state.pausedAt !== null;
  const session = `Session ${formatDuration(sessionElapsed(state, now))}`;
  const phase = state.phase;

  if (running(phase)) {
    const value = phase === "prep" ? `Round 1 of ${state.config.rounds} next` : `Round ${state.round} of ${state.config.rounds}`;
    return back(paused ? "PAUSED" : LOOK[phase].title, `${formatCountdown(phaseLeft(state, now))}   ${value}`, session, paused ? HELP.paused : HELP.running);
  }
  if (phase === "confirm") return back("END?", "End the session?", session, HELP.confirm);

  const figures = intervalsRecap(state);
  return back("DONE", `${figures.rounds} rounds   work ${formatDuration(figures.workMs)}`, `Session ${formatDuration(figures.totalMs)}`, HELP.recap);
}

export function intervalsFrame(state: IntervalsState, now: number, view: IntervalsView): DisplayElement[] {
  const phase = state.phase;
  let front: DisplayElement[];
  if (running(phase)) front = runningFront(state, phase, now, view);
  else if (phase === "confirm") front = [bigLeft("big", "END", COLORS.paused), subTopRight("sub_top", "START: YES", COLORS.plain), subRight("sub", "OK: NO", COLORS.dim)];
  else {
    const page = intervalsRecapPage(state, now);
    front = recapPageFront(page.label, page.value);
  }
  return [...front, ...backOf(state, now)];
}

/** How long after `now` the picture next changes, or Infinity when only an input can change it. */
export function msUntilIntervalsChange(state: IntervalsState, now: number, view: IntervalsView): number {
  if (state.pausedAt !== null || state.phase === "confirm") return Infinity;
  if (state.phase === "recap") return RECAP_PAGE_MS - (Math.max(0, now - state.phaseStart) % RECAP_PAGE_MS);

  const left = phaseLeft(state, now);
  let wait = Math.min(msUntilCountdownChanges(left), msUntilGaugeChanges(left, phaseLength(state)));
  if (view.visualAlert && left <= COUNT_FROM_S * 1000) wait = Math.min(wait, left % BLINK_MS || BLINK_MS);
  // The end of the phase, which hands over to the next one.
  return Math.max(1, Math.min(wait, left));
}
