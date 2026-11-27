// How wide text is on the bar, per font. Measured on the front display on firmware 1.5.1 by drawing
// every character and reading the frame back with GET /api/screen. Pure.

import type { DeviceFont } from "@shared/device";

/**
 * Pixels per character, without the blank column that follows every character. Spaces and `?` were
 * not drawn alone: their widths are read off longer strings, and rounded up.
 */
type Widths = Record<string, number>;

function widths(groups: Record<number, string>, extra: Widths = {}): Widths {
  const table: Widths = { ...extra };
  for (const [width, chars] of Object.entries(groups)) {
    for (const ch of chars) table[ch] = Number(width);
  }
  return table;
}

/** `extra_large`: 10 px tall, thick strokes. The countdowns and the set numbers. */
const EXTRA_LARGE = widths({ 2: ":", 3: "-", 4: "1I", 5: "/", 6: "EFJLTZ", 7: "023456789ABCDGHKNOPQRSUXY", 8: "MVW" }, { " ": 4 });

/** `bold`: 7 px tall. Labels next to the big digits. */
const BOLD = widths({ 1: ":", 3: "-", 4: "I", 5: "/EFJL", 6: "0123456789ABCDGHKOPQRSTUXYZ", 7: "NV", 9: "M", 10: "W" }, { " ": 5, "?": 6 });

/** `tiny`: 4 px tall, the small line under a label. */
const TINY = widths({ 1: "il.:", 2: "fgr", 3: "ABCDEFGHIJLPRSTXabcdehknopqstuvxyz0123456789_-/", 4: "KNOQUZ", 5: "MVWYmw" }, { " ": 2, "?": 3, "+": 3 });

const TABLES: Partial<Record<DeviceFont, Widths>> = { extra_large: EXTRA_LARGE, bold: BOLD, tiny: TINY };

/** For a character missing from a table: as wide as the widest, so a check errs on the safe side. */
const WIDEST = 10;

/** How many pixels `text` takes in `font`, from its first lit column to its last. */
export function textWidth(font: DeviceFont, text: string): number {
  const table = TABLES[font];
  if (table === undefined) throw new Error(`no metrics for the ${font} font`);
  if (text === "") return 0;

  let width = -1;
  for (const ch of text) width += (table[ch] ?? WIDEST) + 1;
  return width;
}

/**
 * Where each font's glyphs land for a text element drawn with `top_left` at y = 0: the rows they
 * light, measured on the bar. The digits of `extra_large` take rows 2 to 11.
 */
export const GLYPH_ROWS: Partial<Record<DeviceFont, { top: number; bottom: number }>> = {
  extra_large: { top: 2, bottom: 11 },
  bold: { top: 2, bottom: 8 },
};
