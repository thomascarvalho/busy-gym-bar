// What both displays show during a sets and rest session. Pure: state and time in, elements out.

import type { DisplayElement } from "@shared/device";
import { COUNT_FROM_S, WARN_AT_S, phaseElapsed, recap, restLeft, sessionElapsed, type SetsState } from "../engine/setsEngine.ts";
import { formatCountdown, formatDuration, formatElapsed, msUntilCountdownChanges, msUntilElapsedChanges } from "../format.ts";
import { back, bigLeft, bigRight, COLORS, gauge, labelBetween, labelRight, span, subRight, subTopRight } from "./common.ts";

export interface SetsView {
  /** Count the set's time up instead of showing GO. */
  showSetTimer: boolean;
  /** Colours and blinking over the last seconds of a rest. */
  visualAlert: boolean;
}

/** The last seconds of a rest blink at 2 Hz: lit for 250 ms, off for 250 ms. */
export const BLINK_MS = 250;
/** The START prompt blinks once a second. */
export const PROMPT_BLINK_MS = 500;
/** The recap shows one figure at a time, this long each. */
export const RECAP_PAGE_MS = 3000;

/** "2/4", or just "5" when there is no set limit. */
export function setCount(state: SetsState): string {
  return state.config.sets === null ? `${state.set}` : `${state.set}/${state.config.sets}`;
}

function restColor(left: number, view: SetsView): string | null {
  if (!view.visualAlert) return COLORS.rest;
  // Rounded up like the countdown, so the blink switches on the same instants as the seconds.
  if (left <= COUNT_FROM_S * 1000) return Math.ceil(left / BLINK_MS) % 2 === 0 ? COLORS.now : null;
  if (left <= WARN_AT_S * 1000) return COLORS.soon;
  return COLORS.rest;
}

function setFront(state: SetsState, now: number, view: SetsView, paused: boolean): DisplayElement[] {
  const count = bigLeft("big", setCount(state), paused ? COLORS.frozen : COLORS.plain);
  const right = paused
    ? labelRight("right", "PAUSE", COLORS.paused)
    : bigRight("right", view.showSetTimer ? formatElapsed(phaseElapsed(state, now)) : "GO", COLORS.go);
  const label = paused ? [] : labelBetween("label", "SET", COLORS.dim, span(count).to, span(right).from);
  return [count, ...label, right];
}

function restFront(state: SetsState, now: number, view: SetsView, paused: boolean): DisplayElement[] {
  const left = restLeft(state, now);
  const color = paused ? COLORS.frozen : restColor(left, view);
  const elements: DisplayElement[] = [];
  // Blinking: the digits go dark for half the time, the gauge stays.
  if (color !== null) elements.push(bigLeft("big", formatCountdown(left), color));
  // The set number stays on the back: under the label it would touch it, and the colour and the
  // gauge already say it is a rest.
  elements.push(paused ? labelRight("right", "PAUSE", COLORS.paused) : labelRight("right", "REST", COLORS.dim));
  elements.push(...gauge(left, state.restMs, paused ? COLORS.frozen : (color ?? COLORS.now)));
  return elements;
}

function readyFront(state: SetsState, now: number, paused: boolean): DisplayElement[] {
  const count = bigLeft("big", setCount(state), paused ? COLORS.frozen : COLORS.plain);
  if (paused) return [count, labelRight("right", "PAUSE", COLORS.paused)];
  const lit = Math.floor(phaseElapsed(state, now) / PROMPT_BLINK_MS) % 2 === 0;
  return [count, labelRight("right", "START", lit ? COLORS.go : COLORS.dim)];
}

function confirmFront(): DisplayElement[] {
  return [bigLeft("big", "END", COLORS.paused), subTopRight("sub_top", "START: YES", COLORS.plain), subRight("sub", "OK: NO", COLORS.dim)];
}

/** One figure of the recap at a time. */
export function recapPage(state: SetsState, now: number): { label: string; value: string } {
  const figures = recap(state);
  const pages = [
    { label: "SETS", value: `${figures.sets}` },
    { label: "TIME", value: formatDuration(figures.totalMs) },
    { label: "REST", value: formatDuration(figures.restMs) },
  ];
  return pages[Math.floor(Math.max(0, now - state.phaseStart) / RECAP_PAGE_MS) % pages.length]!;
}

function recapFront(state: SetsState, now: number): DisplayElement[] {
  const page = recapPage(state, now);
  return [labelRight("right", page.label, COLORS.dim), bigLeft("big", page.value, COLORS.go)];
}

const HELP = {
  set: ["Button: set done", "OK: pause   Hold OK: end"],
  rest: ["Wheel: -/+15 s   Button: skip", "OK: pause   Hold OK: end"],
  ready: ["Button: next set", "OK: pause   Hold OK: end"],
  paused: ["OK: resume", "Hold OK: end   Back: menu"],
  confirm: ["Button: end the session", "OK: keep going"],
  recap: ["Button: same again", "OK: menu"],
} as const;

function backOf(state: SetsState, now: number, paused: boolean): DisplayElement[] {
  const session = `Session ${formatDuration(sessionElapsed(state, now))}`;
  const total = state.config.sets === null ? "" : ` of ${state.config.sets}`;

  switch (state.phase) {
    case "set":
      return back(paused ? "PAUSED" : "SET", `Set ${state.set}${total}`, session, paused ? HELP.paused : HELP.set);
    case "rest":
      return back(paused ? "PAUSED" : "REST", `${formatCountdown(restLeft(state, now))} left`, session, paused ? HELP.paused : HELP.rest);
    case "ready":
      return back(paused ? "PAUSED" : "READY", `Set ${state.set}${total} next`, session, paused ? HELP.paused : HELP.ready);
    case "confirm":
      return back("END?", "End the session?", session, HELP.confirm);
    case "recap": {
      const figures = recap(state);
      return back("DONE", `${figures.sets} sets   rest ${formatDuration(figures.restMs)}`, `Session ${formatDuration(figures.totalMs)}`, HELP.recap);
    }
  }
}

/** Everything on both displays at `now`. */
export function setsFrame(state: SetsState, now: number, view: SetsView): DisplayElement[] {
  const paused = state.pausedAt !== null;
  const front = (() => {
    switch (state.phase) {
      case "set":
        return setFront(state, now, view, paused);
      case "rest":
        return restFront(state, now, view, paused);
      case "ready":
        return readyFront(state, now, paused);
      case "confirm":
        return confirmFront();
      case "recap":
        return recapFront(state, now);
    }
  })();
  return [...front, ...backOf(state, now, paused)];
}

/** Milliseconds until the gauge of a rest of `total` ms loses its next pixel, `left` ms before its end. */
function msUntilGaugeChanges(left: number, total: number): number {
  if (left <= 0 || total <= 0) return Infinity;
  const filled = Math.ceil((72 * left) / total);
  // The gauge shows `filled` pixels while left > total * (filled - 1) / 72.
  const next = (total * (filled - 1)) / 72;
  return Math.max(1, Math.ceil(left - next));
}

/** Milliseconds until a blink of period `half` * 2 switches, `t` ms into it. */
function msUntilBlink(t: number, half: number): number {
  return half - (Math.max(0, t) % half);
}

/**
 * How long after `now` the picture next changes, or Infinity when only an input can change it.
 * The app redraws then, and not before: a draw is a request the bar has to work through.
 */
export function msUntilChange(state: SetsState, now: number, view: SetsView): number {
  if (state.pausedAt !== null) return Infinity;

  switch (state.phase) {
    case "set":
      return view.showSetTimer ? msUntilElapsedChanges(phaseElapsed(state, now)) : Infinity;
    case "rest": {
      const left = restLeft(state, now);
      let wait = Math.min(msUntilCountdownChanges(left), msUntilGaugeChanges(left, state.restMs));
      // Blinking over the last seconds: the blink is counted from the end, like the countdown.
      if (view.visualAlert && left <= COUNT_FROM_S * 1000) wait = Math.min(wait, left % BLINK_MS || BLINK_MS);
      // The end itself, which moves on to the next phase.
      return Math.min(wait, left);
    }
    case "ready":
      return msUntilBlink(phaseElapsed(state, now), PROMPT_BLINK_MS);
    case "confirm":
      return Infinity;
    case "recap":
      return RECAP_PAGE_MS - (Math.max(0, now - state.phaseStart) % RECAP_PAGE_MS);
  }
}
