// The app's clock: the bar's wall clock, optionally running faster to try a session on the bar
// without waiting for it. Pure apart from the `now` function it is handed.

/** 1 in every build that ships. Set it to 10 to run a 1:30 rest in 9 seconds while testing. */
export const TIME_SCALE: number = 1;

export interface Clock {
  /** Session time, in ms. */
  now(): number;
  /** How long to wait in real time for `ms` of session time to pass. */
  realMs(ms: number): number;
}

export function makeClock(wall: () => number, scale = TIME_SCALE): Clock {
  const origin = wall();
  return {
    now: () => origin + (wall() - origin) * scale,
    realMs: (ms) => ms / scale,
  };
}
