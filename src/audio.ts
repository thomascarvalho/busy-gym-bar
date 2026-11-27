// Which sound a cue plays, given the settings. Pure: playing it is main.ts's job.

import type { Cue } from "./engine/setsEngine.ts";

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
};

/**
 * The sound file for `cue`, or null when the settings keep it silent. "quiet" keeps only the
 * sound that ends a rest: the volume is the bar's own, shared by every app, so the app does not
 * change it.
 */
export function soundFor(cue: Cue, settings: AudioSettings): string | null {
  if (settings.sound === "off") return null;
  if (settings.sound === "quiet" && cue !== "end") return null;
  if (cue === "count" && !settings.countdownBeeps) return null;
  return FILES[cue];
}
