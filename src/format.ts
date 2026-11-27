// How durations read on the bar. Pure.

const pad = (n: number) => String(n).padStart(2, "0");

/**
 * A countdown, "m:ss", rounded up: it reads 0:01 during the last second and 0:00 only once the
 * time is up, like a kitchen timer.
 */
export function formatCountdown(ms: number): string {
  const seconds = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(seconds / 60)}:${pad(seconds % 60)}`;
}

/** A time counting up, "m:ss", rounded down: 0:00 for the whole first second. */
export function formatElapsed(ms: number): string {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(seconds / 60)}:${pad(seconds % 60)}`;
}

/** A session's length in the recap: "23:10", or "1:02:15" past an hour. Rounded down. */
export function formatDuration(ms: number): string {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  return hours > 0 ? `${hours}:${pad(minutes)}:${pad(seconds % 60)}` : `${minutes}:${pad(seconds % 60)}`;
}

/** Milliseconds until a countdown's reading changes. */
export function msUntilCountdownChanges(ms: number): number {
  if (ms <= 0) return Infinity;
  const into = ms % 1000;
  return into === 0 ? 1000 : into;
}

/** Milliseconds until an elapsed time's reading changes. */
export function msUntilElapsedChanges(ms: number): number {
  return 1000 - (Math.max(0, ms) % 1000);
}
