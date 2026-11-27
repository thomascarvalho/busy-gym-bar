// Which sound a cue plays, given the settings. Pure: playing it is main.ts's job.

import type { Cue } from "./engine/cues.ts";

export type SoundSetting = "on" | "quiet" | "off";

export interface AudioSettings {
  sound: SoundSetting;
  /** The 3-2-1 beeps at the end of a rest. */
  countdownBeeps: boolean;
}

const FILES: Record<Cue, string> = {
  warn: "sounds/warn.snd",
  count: "sounds/count.snd",
  end: "sounds/end.snd",
  work: "sounds/work.snd",
  rest: "sounds/rest.snd",
  done: "sounds/done.snd",
};

/** What "quiet" keeps: the sounds that mark a change of phase, not the warnings and counts before it. */
const QUIET: readonly Cue[] = ["end", "work", "rest", "done"];

/**
 * The sound file for `cue`, or null when the settings keep it silent. "quiet" keeps only the
 * sounds that mark a change of phase: the volume is the bar's own, shared by every app, so the app
 * does not change it.
 */
export function soundFor(cue: Cue, settings: AudioSettings): string | null {
  if (settings.sound === "off") return null;
  if (settings.sound === "quiet" && !QUIET.includes(cue)) return null;
  if (cue === "count" && !settings.countdownBeeps) return null;
  return FILES[cue];
}
