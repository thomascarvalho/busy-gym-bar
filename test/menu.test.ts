import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import type { DisplayElement, TextElement } from "../shared/device.ts";
import { TABATA } from "../src/engine/intervalsEngine.ts";
import { menu, navigate, type NavState } from "../src/navigation.ts";
import { span } from "../src/screens/common.ts";
import { configFrame, menuFrame } from "../src/screens/menu.ts";
import { DEFAULTS, readSettings, SETTINGS_VERSION } from "../src/settings.ts";
import { DEFAULT_MEMORY, MemoryStore, readMemory, remember, type Memory, type Store } from "../src/storage.ts";

const S = 1000;

test("settings.ts matches appmeta/settings.json, and bad values fall back", () => {
  const file = JSON.parse(readFileSync(new URL("../src/appmeta/settings.json", import.meta.url), "utf8"));
  assert.equal(file.version, SETTINGS_VERSION);
  assert.equal(file.fields.sound.default, DEFAULTS.sound);
  assert.deepEqual(file.fields.sound.options.map((o: { value: string }) => o.value), ["on", "quiet", "off"]);
  assert.equal(file.fields.countdown_beeps.default, DEFAULTS.countdownBeeps);
  assert.equal(file.fields.visual_alert.default, DEFAULTS.visualAlert);
  assert.equal(file.fields.auto_next.default, DEFAULTS.autoNext);
  assert.equal(file.fields.show_set_timer.default, DEFAULTS.showSetTimer);
  for (const field of Object.values(file.fields) as { label: string; description: string }[]) assert.match(field.label + field.description, /^[\x20-\x7e]+$/);

  assert.deepEqual(readSettings({ sound: "quiet", auto_next: true, show_set_timer: true, visual_alert: false, countdown_beeps: false }), {
    sound: "quiet", autoNext: true, showSetTimer: true, visualAlert: false, countdownBeeps: false,
  });
  assert.deepEqual(readSettings({ sound: "loud", auto_next: "yes" }), DEFAULTS);
  assert.deepEqual(readSettings(undefined), DEFAULTS);
});

class FakeStore implements Store {
  data = new Map<string, string>();
  writes = 0;
  getItem(key: string) { return this.data.get(key) ?? null; }
  setItem(key: string, value: string) { this.writes++; this.data.set(key, value); }
}

test("the memory: written only when it changes, read back clamped onto valid values", () => {
  const store = new FakeStore();
  const memories = new MemoryStore(store);
  let memory = memories.load();
  assert.deepEqual(memory, DEFAULT_MEMORY);

  memory = remember(memory, "sets", { restMs: 60 * S, sets: null });
  memories.save(memory);
  memories.save(memory);
  assert.equal(store.writes, 1);
  assert.deepEqual(new MemoryStore(store).load(), memory);

  assert.deepEqual(remember(memory, "tabata", TABATA).sets, memory.sets, "Tabata keeps the other configurations");
  assert.equal(remember(memory, "tabata", TABATA).last, "tabata");

  const odd = readMemory(JSON.stringify({ last: "yoga", sets: { restMs: 47_000, sets: 99 }, intervals: { workMs: 1, restMs: -5, rounds: 0, prepMs: "x" } }));
  assert.deepEqual(odd, { last: null, sets: { restMs: 45_000, sets: 10 }, intervals: { workMs: 5_000, restMs: 0, rounds: 1, prepMs: 10_000 } });
  assert.deepEqual(readMemory("{not json"), DEFAULT_MEMORY);
});

const withLast: Memory = { ...DEFAULT_MEMORY, last: "intervals" };

test("the menu lists Last only once a session was started; the wheel wraps around", () => {
  assert.deepEqual(menu(DEFAULT_MEMORY).entries, ["sets", "intervals", "tabata"]);
  assert.deepEqual(menu(withLast).entries, ["last", "sets", "intervals", "tabata"]);
  let nav: NavState = menu(withLast);
  nav = navigate(nav, { type: "wheel", step: -1 }, withLast).nav;
  assert.equal(nav.screen === "menu" && nav.entries[nav.index], "tabata");
});

test("from the menu: the big button starts, OK opens the configuration, Back quits", () => {
  const nav = menu(withLast);
  assert.deepEqual(navigate(nav, { type: "start" }, withLast), { nav, launch: { mode: "intervals", config: withLast.intervals } });
  assert.equal(navigate(nav, { type: "ok" }, withLast).nav.screen, "config");
  assert.ok("quit" in navigate(nav, { type: "back" }, withLast));

  const tabata = { ...nav, index: 3 };
  assert.deepEqual(navigate(tabata, { type: "ok" }, withLast), { nav: tabata, launch: { mode: "tabata", config: TABATA } }, "nothing to set up for Tabata");
});

test("the configuration: the wheel changes the field, OK moves to the next, the big button starts", () => {
  let nav = navigate(menu(DEFAULT_MEMORY), { type: "ok" }, DEFAULT_MEMORY).nav;
  assert.equal(nav.screen === "config" && nav.mode, "sets");
  for (let i = 0; i < 30; i++) nav = navigate(nav, { type: "wheel", step: 1 }, DEFAULT_MEMORY).nav;
  assert.equal(nav.screen === "config" && nav.mode === "sets" && nav.draft.restMs, 5 * 60 * S, "rest stops at 5:00");
  nav = navigate(nav, { type: "ok" }, DEFAULT_MEMORY).nav;
  for (let i = 0; i < 7; i++) nav = navigate(nav, { type: "wheel", step: 1 }, DEFAULT_MEMORY).nav;
  assert.equal(nav.screen === "config" && nav.mode === "sets" && nav.draft.sets, null, "past 10 sets: no limit");
  nav = navigate(nav, { type: "wheel", step: -1 }, DEFAULT_MEMORY).nav;
  assert.equal(nav.screen === "config" && nav.mode === "sets" && nav.draft.sets, 10);

  const started = navigate(nav, { type: "start" }, DEFAULT_MEMORY);
  assert.deepEqual("launch" in started && started.launch, { mode: "sets", config: { restMs: 5 * 60 * S, sets: 10 } });

  const back = navigate(nav, { type: "back" }, DEFAULT_MEMORY).nav;
  assert.equal(back.screen === "menu" && back.entries[back.index], "sets");
});

test("intervals: work 5 s steps from 0:05, rest down to 0, rounds 1 to 30, get-ready can be off", () => {
  let nav = navigate({ ...menu(DEFAULT_MEMORY), index: 1 }, { type: "ok" }, DEFAULT_MEMORY).nav;
  const turn = (n: number, step: 1 | -1) => { for (let i = 0; i < n; i++) nav = navigate(nav, { type: "wheel", step }, DEFAULT_MEMORY).nav; };
  const next = () => { nav = navigate(nav, { type: "ok" }, DEFAULT_MEMORY).nav; };
  turn(20, -1); next(); turn(20, -1); next(); turn(40, 1); next(); turn(5, -1);
  assert.deepEqual(nav.screen === "config" && nav.draft, { workMs: 5 * S, restMs: 0, rounds: 30, prepMs: 0 });
  next();
  assert.equal(nav.screen === "config" && nav.field, 0, "OK wraps back to the first field");
});

const texts = (elements: DisplayElement[]) => elements.filter((e): e is TextElement => e.type === "text" && e.display === "front");

function rows(element: TextElement): { top: number; bottom: number } {
  if (element.font === "extra_large" && element.y === 0) return { top: 2, bottom: 11 };
  if (element.font === "bold" && element.y === 0) return { top: 2, bottom: 8 };
  if (element.font === "tiny" && element.y === 4) return { top: 2, bottom: 5 };
  if (element.font === "tiny" && element.y === 12) return { top: 10, bottom: 13 };
  throw new Error(`no measured rows for ${element.font} at y=${element.y}`);
}

function checkFront(name: string, elements: DisplayElement[]): void {
  const front = texts(elements);
  for (const e of front) {
    assert.match(e.text, /^[\x20-\x7e]+$/);
    const { from, to } = span(e);
    assert.ok(from >= 0 && to <= 71, `${name}: "${e.text}" spans ${from}..${to}`);
  }
  for (let i = 0; i < front.length; i++) {
    for (let j = i + 1; j < front.length; j++) {
      const [a, b] = [front[i]!, front[j]!];
      const [ra, rb] = [rows(a), rows(b)];
      if (ra.bottom + 1 < rb.top || rb.bottom + 1 < ra.top) continue;
      const [sa, sb] = [span(a), span(b)];
      assert.ok(sa.to + 2 <= sb.from || sb.to + 2 <= sa.from, `${name}: "${a.text}" and "${b.text}" touch`);
    }
  }
  for (const e of elements) if (e.display === "back") assert.ok(e.x <= 144, `${name}: ${e.id} under the status icons`);
}

test("menu and configuration screens fit, with the widest values", () => {
  const wide: Memory = { last: "sets", sets: { restMs: 5 * 60 * S, sets: null }, intervals: { workMs: 5 * 60 * S, restMs: 5 * 60 * S, rounds: 30, prepMs: 60 * S } };
  for (const memory of [DEFAULT_MEMORY, wide, { ...wide, last: "intervals" as const }, { ...wide, last: "tabata" as const }]) {
    const nav = menu(memory);
    for (let index = 0; index < nav.entries.length; index++) {
      checkFront(`menu ${nav.entries[index]}`, menuFrame({ ...nav, index }, memory));
      const opened = navigate({ ...nav, index }, { type: "ok" }, memory).nav;
      if (opened.screen !== "config") continue;
      for (let field = 0; field < 4; field++) checkFront(`config ${opened.mode} ${field}`, configFrame({ ...opened, field: field % (opened.mode === "sets" ? 2 : 4) }));
    }
  }
});
