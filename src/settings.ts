// The settings described by appmeta/settings.json. Pure: reading them from the device is main.ts's job.

import type { SoundSetting } from "./audio.ts";

/** Must match "version" in appmeta/settings.json. */
export const SETTINGS_VERSION = 1;

export interface Settings {
  sound: SoundSetting;
  countdownBeeps: boolean;
  visualAlert: boolean;
  autoNext: boolean;
  showSetTimer: boolean;
}

/** Mirrors the "default" of every field in appmeta/settings.json. */
export const DEFAULTS: Settings = {
  sound: "on",
  countdownBeeps: true,
  visualAlert: true,
  autoNext: false,
  showSetTimer: false,
};

export const SOUNDS: readonly SoundSetting[] = ["on", "quiet", "off"];

function readBoolean(value: unknown, fallback: boolean): boolean {
  return typeof value === "boolean" ? value : fallback;
}

/** Reads the stored values; anything missing or of the wrong type falls back to its default. */
export function readSettings(values: Record<string, unknown> | null | undefined): Settings {
  const stored = values ?? {};
  const sound = stored["sound"];
  return {
    sound: typeof sound === "string" && (SOUNDS as readonly string[]).includes(sound) ? (sound as SoundSetting) : DEFAULTS.sound,
    countdownBeeps: readBoolean(stored["countdown_beeps"], DEFAULTS.countdownBeeps),
    visualAlert: readBoolean(stored["visual_alert"], DEFAULTS.visualAlert),
    autoNext: readBoolean(stored["auto_next"], DEFAULTS.autoNext),
    showSetTimer: readBoolean(stored["show_set_timer"], DEFAULTS.showSetTimer),
  };
}
