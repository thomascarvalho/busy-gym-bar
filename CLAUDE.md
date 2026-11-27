# Gym Bar

A sets/rest and interval (HIIT, Tabata) timer for the BUSY Bar (`com.thomascarvalho.gymbar`). It runs on the bar in the firmware's JerryScript runtime: not Node, not a browser. Fully local, no network.

## Commands

```sh
pnpm install
pnpm test           # unit tests on Node, no bar needed
pnpm typecheck
pnpm build          # dist/com.thomascarvalho.gymbar.tgz
pnpm app:install    # to the bar over USB (10.0.4.20); over Wi-Fi add --addr <host> --password <password>
pnpm app:run
pnpm app:stop
```

Run `pnpm test`, `pnpm typecheck` and `pnpm build` before every commit. Commits follow Conventional Commits.

## Architecture

- `src/main.ts`: boot, input listener, timers, sounds, brightness, cleanup. The only file with I/O, with `shared/device.ts`.
- `src/engine/`: pure state machines (`setsEngine.ts`, `intervalsEngine.ts`). Events in (`start`, `ok`, `ok_long`, `wheel`, `tick(now)`), new state and effects out (sounds, brightness). All time comes from timestamps passed in; never count ticks.
- `src/screens/`: pure functions, state → display elements.
- `src/painter.ts`: sends only the elements that changed, one request at a time.
- `src/format.ts`, `src/storage.ts`, `src/settings.ts`, `src/i18n.ts`.

## Constraints

- Front 72×16 RGB, back 160×80 greyscale (keep x ≤ 144, the system draws icons on the right). Text is printable ASCII only: no accents, no ∞.
- 128 KiB heap: no large buffers, no per-frame copies.
- One draw request in flight at most. Redraw only when the picture changes, at most a few times a second (10 Hz only for tenths in the last 10 s).
- Durations are computed from timestamps (start, total paused time), so a one-hour session does not drift.
- Buttons act on `short`; `ok` and `start` also have `long`. A long Back is the system's force-quit and never reaches the app.
- `localStorage`: one JSON object, written only when a session starts.
- Volume is global (`audio/volume`); brightness is read and set with `display/brightness` (`auto` or 0–100).
- Only `console.log`, `console.info` and `console.error` exist; `test/runtime.test.ts` enforces it.

Conventions and the bar's quirks are the same as in `../busy-chess-clock/AGENTS.md`, read it before changing timing or drawing code.
