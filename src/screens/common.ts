// Building blocks shared by every screen. Pure.

import type { Align, DeviceFont, DisplayElement, RectangleElement, TextElement } from "@shared/device";
import { textWidth } from "../fonts.ts";

export const FRONT = { width: 72, left: 1, right: 71 };
/** The system draws its status icons in a column on the right of the back display. */
export const BACK = { left: 4, right: 144 };

export const COLORS = {
  plain: "#FFFFFFFF",
  dim: "#FFFFFF80",
  /** A value that is frozen: paused. */
  frozen: "#FFFFFF60",
  go: "#40FF70FF",
  rest: "#30C8FFFF",
  /** The last ten seconds of a rest. */
  soon: "#FFD000FF",
  /** The last three seconds. */
  now: "#FF2A2AFF",
  paused: "#FFB000FF",
  track: "#FFFFFF28",
} as const;

export const BACK_BRIGHT = "#FFFFFFFF";
export const BACK_DIM = "#FFFFFF90";

/** The big digits on the front: `extra_large`, glyphs on rows 2 to 11. */
const BIG = { font: "extra_large" as DeviceFont, y: 0 };
/** A label in the top right corner: `bold`, rows 2 to 8. */
const LABEL = { font: "bold" as DeviceFont, y: 0 };
/** A short line under the label: `tiny`, rows 9 to 12. */
const SUB = { font: "tiny" as DeviceFont, y: 11 };
/** A short line in the top right corner, above `SUB`: `tiny`, rows 2 to 5. */
const SUB_TOP = { font: "tiny" as DeviceFont, y: 4 };
/** A short line low on the right, under a label and above a thin gauge: `tiny`, rows 10 to 13. */
const SUB_LOW = { font: "tiny" as DeviceFont, y: 12 };
/** The gauge: the two bottom rows, under the big digits. */
export const GAUGE = { y: 14, height: 2 };

export function text(
  display: "front" | "back",
  id: string,
  value: string,
  font: DeviceFont,
  color: string,
  x: number,
  y: number,
  align: Align,
): TextElement {
  return { type: "text", id, text: value, font, color, x, y, align, display };
}

export function box(display: "front" | "back", id: string, color: string, x: number, y: number, width: number, height: number): RectangleElement {
  return { type: "rectangle", id, x, y, width, height, fill: "solid", fill_colors: [color], border_width: 0, display };
}

export function bigLeft(id: string, value: string, color: string): TextElement {
  return text("front", id, value, BIG.font, color, FRONT.left, BIG.y, "top_left");
}

export function bigRight(id: string, value: string, color: string): TextElement {
  return text("front", id, value, BIG.font, color, FRONT.right, BIG.y, "top_right");
}

export function labelRight(id: string, value: string, color: string): TextElement {
  return text("front", id, value, LABEL.font, color, FRONT.right, LABEL.y, "top_right");
}

export function subRight(id: string, value: string, color: string): TextElement {
  return text("front", id, value, SUB.font, color, FRONT.right, SUB.y, "mid_right");
}

export function subLowRight(id: string, value: string, color: string): TextElement {
  return text("front", id, value, SUB_LOW.font, color, FRONT.right, SUB_LOW.y, "mid_right");
}

export function subTopRight(id: string, value: string, color: string): TextElement {
  return text("front", id, value, SUB_TOP.font, color, FRONT.right, SUB_TOP.y, "mid_right");
}

/** A label centred in the gap between two big texts, or nothing if it does not fit with 3 px either side. */
export function labelBetween(id: string, value: string, color: string, leftEnd: number, rightStart: number): TextElement[] {
  const width = textWidth(LABEL.font, value);
  const gap = rightStart - leftEnd - 1;
  if (width > gap - 6) return [];
  return [text("front", id, value, LABEL.font, color, leftEnd + 1 + Math.floor((gap - width) / 2), LABEL.y, "top_left")];
}

/** The columns a front text covers, from its first lit pixel to its last. */
export function span(element: TextElement): { from: number; to: number } {
  const width = textWidth(element.font, element.text);
  if (element.align === "top_right" || element.align === "mid_right" || element.align === "bottom_right") {
    return { from: element.x - width + 1, to: element.x };
  }
  if (element.align === "top_mid" || element.align === "center" || element.align === "bottom_mid") {
    const from = element.x - Math.floor(width / 2);
    return { from, to: from + width - 1 };
  }
  return { from: element.x, to: element.x + width - 1 };
}

/** The intervals' gauge: one row, the bottom one, so the round fits between it and the label. */
export const THIN_GAUGE = { y: 15, height: 1 };

/** A gauge across the whole front that empties as `left` goes from `total` to 0. */
export function gauge(left: number, total: number, color: string, at: { y: number; height: number } = GAUGE): DisplayElement[] {
  const elements: DisplayElement[] = [box("front", "track", COLORS.track, 0, at.y, FRONT.width, at.height)];
  // Rounded up, so a pixel stays lit until the very end.
  const filled = total <= 0 ? 0 : Math.min(FRONT.width, Math.ceil((FRONT.width * left) / total));
  if (filled > 0) elements.push(box("front", "gauge", color, 0, at.y, filled, at.height));
  return elements;
}

/** Milliseconds until a gauge of `total` ms loses its next pixel, `left` ms before its end. */
export function msUntilGaugeChanges(left: number, total: number): number {
  if (left <= 0 || total <= 0) return Infinity;
  const filled = Math.ceil((FRONT.width * left) / total);
  // The gauge shows `filled` pixels while left > total * (filled - 1) / 72.
  return Math.max(1, Math.ceil(left - (total * (filled - 1)) / FRONT.width));
}

/** The back's layout: a big title, a value line, the session time and up to two lines of help. */
export function back(title: string, value: string, session: string, help: readonly string[]): DisplayElement[] {
  const elements: DisplayElement[] = [
    text("back", "b_title", title, "extra_large", BACK_BRIGHT, BACK.left, 4, "top_left"),
    text("back", "b_value", value, "bold", BACK_BRIGHT, BACK.left, 30, "top_left"),
    text("back", "b_session", session, "small", BACK_DIM, BACK.left, 46, "top_left"),
  ];
  help.slice(0, 2).forEach((line, i) => elements.push(text("back", `b_help${i}`, line, "tiny", BACK_DIM, BACK.left, 62 + i * 10, "top_left")));
  return elements;
}

/** A recap page: the figure in big green digits, its label on the right; a smaller label when the figure is wide. */
export function recapPageFront(label: string, value: string): DisplayElement[] {
  const big = bigLeft("big", value, COLORS.go);
  const room = FRONT.right - span(big).to - 2;
  if (textWidth(LABEL.font, label) <= room) return [labelRight("right", label, COLORS.dim), big];
  return [subTopRight("right", label, COLORS.dim), big];
}
