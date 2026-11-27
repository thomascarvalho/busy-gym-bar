# Gym Bar

A workout timer for the BUSY Bar: sets with timed rest for strength training, and intervals for HIIT and Tabata. The big button ends a set, the bar counts the rest down in big digits across the room, and beeps you back to work.

The app runs entirely on the bar (on-device JavaScript, written in TypeScript). No account, no network, nothing to install on a computer.

App id: `com.thomascarvalho.gymbar`. It needs a bar with HTTP API 27.12.0 or later, and was developed and tested on firmware 1.5.1 (HTTP API 27.16.0).

![The front display during a set, a rest, its last ten seconds, a Tabata work and rest interval and the recap, and the back display during a rest and a work interval](docs/screens.svg)

These are screen captures taken from the bar, redrawn as LED dots for the front and as pixels for the back. The captures themselves, at the bar's native resolution, are in [`screenshots/`](screenshots/).

## Modes

### Sets and rest

For strength training: lift, press the big button, rest, go again.

- **Set:** the set number (`2/4`) and `GO`. With *Set timer* on, the set's time counts up instead of `GO`.
- **Rest:** the rest counts down in big cyan digits, with a gauge that empties across the bar. Two beeps at 10 seconds left, when the digits turn yellow; one beep at 3, 2 and 1, while they blink red; three rising notes at 0.
- **Next set:** the bar shows the next set and a blinking `START`, and waits for the big button. With *Auto next set* on, the next set starts by itself.
- **Recap:** after the last set, the number of sets, the session's total time and the rest taken, one at a time.

Rest goes from 0:15 to 5:00 in 15-second steps (1:30 by default), sets from 1 to 10 or no limit (4 by default).

### Intervals and Tabata

For HIIT: the bar runs the whole session by itself, PREP, then WORK and REST in turn, then the recap.

- **WORK** is green, **REST** cyan and **PREP** yellow, each with its own word, so a glance is enough. The round (`3/8`) is under the word, and a thin gauge runs along the bottom.
- Each phase starts with its own sound: one long high note for work, two falling notes for rest, an arpeggio at the very end. One beep at 3, 2 and 1 before every change, while the digits blink.
- Work goes from 0:05 to 5:00 and rest from 0:00 to 5:00, both in 5-second steps; 1 to 30 rounds; the get-ready time is 10 seconds by default and can be turned off.
- **Tabata** is the classic preset: 10 seconds to get ready, then 8 rounds of 20 seconds of work and 10 seconds of rest.

Time is always worked out from the bar's clock, never by counting ticks, so an hour-long session ends on the second.

## Controls

| Where | Wheel | OK (short) | OK (hold) | Big button | Back |
| --- | --- | --- | --- | --- | --- |
| Menu | choose | set up (Tabata: start) | | start | quit |
| Set-up | change the value | next field | | start | menu |
| Set | | pause | end | set done | menu |
| Rest between sets | -15 s / +15 s (never under 0:05) | pause | end | skip the rest | menu |
| Interval | | pause | end | skip this phase | menu |
| Recap | | menu | | same session again | menu |

Holding OK asks `END`: the big button ends the session and shows the recap, OK goes on. Back cancels the session and goes back to the menu.

## Menu

Turn the wheel to choose, press the big button to start right away, or OK to set it up first:

1. **Last**, the last session started, with its settings (once there is one)
2. **Sets**
3. **Intervals**
4. **Tabata**

The app remembers the last set-up of each mode between launches.

## Settings

Changed on the bar (Apps, Gym Bar, Setup) or in its web interface. The app reads them when it starts.

| Setting | Values | Default | |
| --- | --- | --- | --- |
| Sound | On, Quiet, Off | On | Quiet keeps only the sounds that mark a change of phase |
| 3-2-1 beeps | on/off | on | the beeps over the last three seconds |
| Visual alert | on/off | on | colours and blinking over the last seconds |
| Auto next set | on/off | off | start the next set as soon as the rest is over |
| Set timer | on/off | off | count each set's time instead of showing GO |

The app never changes the bar's volume: set it on the bar.

## Installation

### From a release

Download `com.thomascarvalho.gymbar-<version>.tgz` from the [latest release](https://github.com/thomascarvalho/busy-gym-bar/releases/latest), then send it to the bar connected over USB:

```sh
npx -p @busy-app/cli busy-cli app install com.thomascarvalho.gymbar-0.1.0.tgz
```

Over Wi-Fi, HTTP API access must be enabled in the bar's web interface (Network, then HTTP API). Add `--addr <host>` to the command, plus `--password <password>` if password protection is on.

### From source

Requires Node 24 (not Node 26), pnpm, and a BUSY Bar connected over USB or reachable over Wi-Fi.

```sh
pnpm install
pnpm build          # produces dist/com.thomascarvalho.gymbar.tgz
pnpm app:install    # uploads the package to the bar (USB, 10.0.4.20)
pnpm app:run        # launches the app
```

## Development

```sh
pnpm test           # unit tests, on Node, no bar needed
pnpm typecheck
pnpm sounds         # regenerates src/sounds/*.snd
pnpm icons          # regenerates the two app icons in src/appmeta/
pnpm screens        # redraws docs/screens.svg from the captures in screenshots/
```

To try a session on the bar without waiting for it, set `TIME_SCALE` in `src/clock.ts` to 10: a 1:30 rest then takes 9 seconds. Set it back to 1 before committing.

| File | Role |
| --- | --- |
| `src/engine/setsEngine.ts` | sets and rest: a pure state machine, events and timestamps in, state and sounds out |
| `src/engine/intervalsEngine.ts` | intervals and Tabata, the same way; a phase hands over exactly when it was due |
| `src/screens/` | state → elements for both displays, and when the picture next changes |
| `src/fonts.ts` | the width of every character in the fonts used, measured on the bar |
| `src/navigation.ts`, `src/storage.ts` | the menu and the set-up screens; the last set-up of each mode |
| `src/session.ts` | one session, whatever its mode, behind the same calls |
| `src/audio.ts`, `src/settings.ts`, `src/input.ts`, `src/clock.ts` | sounds, settings, keys, the clock |
| `src/painter.ts` | sends the bar only the elements that changed, one request at a time |
| `src/main.ts` | wiring: input, the one timer, sounds, cleanup on exit |
| `shared/device.ts` | HTTP client for the bar |
| `test/` | unit tests for everything above except `main.ts` and `device.ts` |

## License

[MIT](LICENSE)
