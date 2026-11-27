// Draws docs/screens.svg, the picture of both displays at the top of the README, from the captures
// in screenshots/. Run with `node tools/make-screens.mjs` after taking new captures.
//
// The captures are the bar's own frames at native resolution (72x16 RGB front, 160x80 greyscale
// back), as GET /api/screen returns them. The front is redrawn as LED dots, the back as pixels.

import { readFileSync, writeFileSync } from "node:fs";
import { inflateSync } from "node:zlib";

const SHOTS = new URL("../screenshots/", import.meta.url);
const OUT = new URL("../docs/screens.svg", import.meta.url);

/** Reads an 8-bit RGB or RGBA PNG with unfiltered or filtered rows. */
function readPng(name) {
  const file = readFileSync(new URL(name, SHOTS));
  let width = 0;
  let height = 0;
  let channels = 3;
  const data = [];

  for (let offset = 8; offset < file.length; ) {
    const length = file.readUInt32BE(offset);
    const type = file.toString("ascii", offset + 4, offset + 8);
    const body = file.subarray(offset + 8, offset + 8 + length);
    if (type === "IHDR") {
      width = body.readUInt32BE(0);
      height = body.readUInt32BE(4);
      channels = body[9] === 6 ? 4 : 3;
    }
    if (type === "IDAT") data.push(body);
    offset += 12 + length;
  }

  const raw = inflateSync(Buffer.concat(data));
  const stride = width * channels;
  const rows = [];
  let previous = new Uint8Array(stride);

  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    const line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    const row = new Uint8Array(stride);
    for (let i = 0; i < stride; i++) {
      const a = i >= channels ? row[i - channels] : 0;
      const b = previous[i];
      const c = i >= channels ? previous[i - channels] : 0;
      const predictor = [0, a, b, Math.floor((a + b) / 2), paeth(a, b, c)][filter];
      row[i] = (line[i] + predictor) & 255;
    }
    rows.push(row);
    previous = row;
  }

  const pixel = (x, y) => [rows[y][x * channels], rows[y][x * channels + 1], rows[y][x * channels + 2]];
  return { width, height, pixel };
}

function paeth(a, b, c) {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  return pb <= pc ? b : c;
}

const hex = ([r, g, b]) => `#${[r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("")}`;

const PITCH = 7;
const RADIUS = 2.7;
const FRAME = 12;
const FRONT_W = 72 * PITCH + 2 * FRAME;
const FRONT_H = 16 * PITCH + 2 * FRAME;

const BACK_SCALE = 3;
const BACK_W = 160 * BACK_SCALE + 2 * FRAME;
const BACK_H = 80 * BACK_SCALE + 2 * FRAME;

function escape(text) {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;");
}

function caption(y, title, line) {
  return (
    `<text x="2" y="${y}" font-size="17" font-weight="600" fill="#e6edf3">${escape(title)}</text>` +
    `<text x="2" y="${y + 21}" font-size="14" fill="#8b949e">${escape(line)}</text>`
  );
}

function front(name, x, y, title, line) {
  const png = readPng(name);
  const dots = [];
  for (let py = 0; py < png.height; py++) {
    for (let px = 0; px < png.width; px++) {
      const color = png.pixel(px, py);
      if (color[0] + color[1] + color[2] < 40) continue;
      dots.push(`<circle cx="${px * PITCH + PITCH / 2}" cy="${py * PITCH + PITCH / 2}" r="${RADIUS}" fill="${hex(color)}"/>`);
    }
  }
  const lit = dots.join("");
  return (
    `<g transform="translate(${x},${y})">` +
    `<rect width="${FRONT_W}" height="${FRONT_H}" rx="14" fill="#050505" stroke="#30363d"/>` +
    `<g transform="translate(${FRAME},${FRAME})"><rect width="${72 * PITCH}" height="${16 * PITCH}" fill="url(#off)"/>` +
    `<g filter="url(#glow)" opacity="0.6">${lit}</g>${lit}</g>` +
    caption(FRONT_H + 26, title, line) +
    `</g>`
  );
}

function back(name, x, y, title, line) {
  const png = readPng(name);
  const pixels = [];
  for (let py = 0; py < png.height; py++) {
    for (let px = 0; px < png.width; px++) {
      const color = png.pixel(px, py);
      if (color[0] < 24) continue;
      pixels.push(`<rect x="${px * BACK_SCALE}" y="${py * BACK_SCALE}" width="${BACK_SCALE}" height="${BACK_SCALE}" fill="${hex(color)}"/>`);
    }
  }
  return (
    `<g transform="translate(${x},${y})">` +
    `<rect width="${BACK_W}" height="${BACK_H}" rx="14" fill="#050505" stroke="#30363d"/>` +
    `<g transform="translate(${FRAME},${FRAME})">${pixels.join("")}</g>` +
    caption(BACK_H + 26, title, line) +
    `</g>`
  );
}

const LEFT = 56;
const RIGHT = 616;
const ROW = FRONT_H + 80;
const BACK_Y = 40 + 3 * ROW;
const HEIGHT = BACK_Y + BACK_H + 80;

const svg = [
  `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="${HEIGHT}" viewBox="0 0 1200 ${HEIGHT}" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif" role="img" aria-label="Gym Bar on the BUSY Bar: the front display during a set, a rest, its last ten seconds, a Tabata work and rest interval and the recap, and the back display during a rest and a work interval">`,
  `<defs><pattern id="off" width="${PITCH}" height="${PITCH}" patternUnits="userSpaceOnUse"><circle cx="${PITCH / 2}" cy="${PITCH / 2}" r="${RADIUS}" fill="#17191c"/></pattern>`,
  `<filter id="glow" x="-10%" y="-40%" width="120%" height="180%"><feGaussianBlur stdDeviation="3.5"/></filter></defs>`,
  `<rect width="1200" height="${HEIGHT}" rx="18" fill="#0d1117"/>`,
  front("set-front.png", LEFT, 40, "Set", "The set under way; the big button ends it"),
  front("rest-sets-front.png", RIGHT, 40, "Rest", "Counting down, with a gauge across the bar"),
  front("rest-soon-front.png", LEFT, 40 + ROW, "Last ten seconds", "Yellow, then blinking red over the last three"),
  front("work-front.png", RIGHT, 40 + ROW, "Tabata: work", "Green, with the round under the label"),
  front("rest-front.png", LEFT, 40 + 2 * ROW, "Tabata: rest", "Cyan, so work and rest never look alike"),
  front("recap-rounds-front.png", RIGHT, 40 + 2 * ROW, "Recap", "Rounds, total time and work, in turn"),
  back("rest-sets-back.png", LEFT, BACK_Y, "Back display", "Phase, time left, session time and the controls"),
  back("work-back.png", RIGHT, BACK_Y, "Back display, intervals", "The round and the time left in the phase"),
  `</svg>`,
].join("\n");

writeFileSync(OUT, `${svg}\n`);
console.log(`docs/screens.svg: ${(svg.length / 1024).toFixed(1)} KiB`);
