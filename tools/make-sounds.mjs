// Generates the app's sounds into src/sounds/. Run with `pnpm sounds`; the .snd files are committed,
// so this only needs running again when a sound is changed.
//
// A .snd file is what the firmware's own converter (scripts/audio.py in busybar-firmware) produces:
// raw signed 16-bit little-endian PCM, mono, 44100 Hz, no header.

import { mkdirSync, writeFileSync } from "node:fs";

const RATE = 44100;
const OUT = new URL("../src/sounds/", import.meta.url);

/** Ramp at both ends of a tone, so it does not click. */
const EDGE_S = 0.008;

/** The amplifier takes a moment to wake up, and would swallow the start of a short sound. */
const LEAD_IN_S = 0.12;

function silence(seconds) {
  return new Array(Math.round(seconds * RATE)).fill(0);
}

function tone(hz, seconds, volume = 0.6) {
  const count = Math.round(seconds * RATE);
  const edge = Math.round(EDGE_S * RATE);
  const samples = [];

  for (let i = 0; i < count; i++) {
    const envelope = Math.min(1, i / edge, (count - 1 - i) / edge);
    samples.push(Math.sin((2 * Math.PI * hz * i) / RATE) * volume * envelope);
  }

  return samples;
}

function write(name, parts) {
  const samples = [silence(LEAD_IN_S), ...parts].flat();
  const pcm = Buffer.alloc(samples.length * 2);

  samples.forEach((sample, i) => pcm.writeInt16LE(Math.round(sample * 32767), i * 2));

  writeFileSync(new URL(name, OUT), pcm);
  console.log(`${name}: ${(samples.length / RATE).toFixed(2)} s, ${pcm.length} bytes`);
}

mkdirSync(OUT, { recursive: true });

// The bar's small speaker barely plays anything under 400 Hz: every tone here is above 700 Hz.

// Ten seconds of rest left: two quick beeps, so it is not mistaken for the count.
write("warn.snd", [tone(988, 0.09), silence(0.07), tone(988, 0.09)]);

// 3, 2 and 1 seconds left: one short beep each.
write("count.snd", [tone(1175, 0.1)]);

// The rest is over: three rising notes, the last one held. Unmistakable from the beeps.
write("end.snd", [tone(784, 0.12), tone(988, 0.12), tone(1319, 0.45)]);

// An interval of work starts: one long, high, bright note. Go.
write("work.snd", [tone(1568, 0.35, 0.7)]);

// An interval of rest starts: two lower notes going down. Breathe.
write("rest.snd", [tone(988, 0.16), tone(740, 0.3)]);

// The last interval is over: a rising arpeggio that lands on a held note.
write("done.snd", [tone(784, 0.1), tone(988, 0.1), tone(1175, 0.1), tone(1568, 0.6)]);
