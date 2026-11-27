// What a key does in a session. Pure.

import type { SetsEvent } from "./engine/setsEngine.ts";

/** Back leaves the session for the menu, whatever its state. */
export type Action = SetsEvent | { type: "back" };

/**
 * Buttons act on `short`, once the key is released; holding OK sends `long` instead of `short`.
 * A long press of Back is the system's force-quit and never reaches the app.
 */
export function toAction(event: BusyInputEvent): Action | null {
  if (event.key === "encoder") return { type: "wheel", step: event.delta };
  if (event.key === "ok") {
    if (event.action === "short") return { type: "ok" };
    if (event.action === "long") return { type: "ok_long" };
    return null;
  }
  if (event.action !== "short") return null;
  return event.key === "start" ? { type: "start" } : { type: "back" };
}
