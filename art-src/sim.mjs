// Plays Blocks 4 offline with a placement bot and writes the frame-by-frame
// pad schedule it used (art-src/out/schedule.json). shoot.mjs replays that
// schedule through romdev and captures the screenshots from the real cart.
//
//   node art-src/sim.mjs [pieces]
import { readFile, writeFile, mkdir } from 'node:fs/promises';

const here = new URL('.', import.meta.url);
const wasm = await readFile(new URL('../game.wasm', here));
const { instance } = await WebAssembly.instantiate(wasm);
const e = instance.exports;
e.wc_get_info();
e.wc_init();
const board = new Uint8Array(e.memory.buffer, 3740000, 200);
const masks = new Uint16Array(e.memory.buffer, 3741000, 28);
const pad = new Uint32Array(e.memory.buffer, 224, 1);

const BTN = { a: 1, up: 256, down: 512, left: 1024, right: 2048 };
const schedule = []; // one button mask per frame
const marks = [];    // {frame, what}
const want = new Set((process.env.STATE_FRAMES || '').split(',').filter(Boolean).map(Number));
const states = {};   // frame -> the board and the falling piece, for make-art.mjs
function frame(mask) {
  pad[0] = mask; e.wc_render(); schedule.push(mask);
  if (want.has(schedule.length)) states[schedule.length] = { board: [...board], piece: e.debug_piece.value, rot: e.debug_rotation.value, x: e.debug_x.value, y: e.debug_y.value, next: e.debug_next.value };
}
function tap(mask) { frame(mask); frame(0); }

function fits(b, mask, ox, oy) {
  for (let i = 0; i < 16; i++) {
    if (!((mask >>> i) & 1)) continue;
    const x = ox + (i & 3), y = oy + (i >>> 2);
    if (x < 0 || x >= 10 || y >= 20 || (y >= 0 && b[y * 10 + x])) return false;
  }
  return true;
}
// Stack on the left nine columns and keep the right-hand well open, so the
// I pieces score four-line clears: the play people know this game for.
function evaluate(b, mask, x, piece) {
  let y = -4;
  while (fits(b, mask, x, y + 1)) y++;
  if (!fits(b, mask, x, y)) return null;
  const next = Uint8Array.from(b);
  let inWell = 0;
  for (let i = 0; i < 16; i++) {
    if (!((mask >>> i) & 1)) continue;
    const py = y + (i >>> 2), px = x + (i & 3);
    if (py < 0) return null;
    next[py * 10 + px] = 1;
    if (px === 9) inWell++;
  }
  let cleared = 0;
  for (let row = 19; row >= 0; row--) {
    if (next.slice(row * 10, row * 10 + 10).every(Boolean)) {
      next.copyWithin(10, 0, row * 10); next.fill(0, 0, 10); cleared++; row++;
    }
  }
  const heights = [];
  let holes = 0;
  for (let col = 0; col < 10; col++) {
    let top = 20;
    for (let row = 0; row < 20; row++) if (next[row * 10 + col]) { top = row; break; }
    heights.push(20 - top);
    for (let row = top + 1; row < 20; row++) if (!next[row * 10 + col]) holes++;
  }
  const left = heights.slice(0, 9);
  const bump = left.slice(1).reduce((n, h, i) => n + Math.abs(h - left[i]), 0);
  const maxH = Math.max(...heights);
  let v = -holes * 200 - bump * 6 - (maxH > 13 ? left.reduce((a, c) => a + c, 0) * 3 + maxH * 20 : 0);
  if (cleared === 4) v += HOLD && maxH < 12 ? -3000 : 4000; else if (cleared > 0) v -= maxH > 12 ? -500 * cleared : 400 * cleared;
  if (inWell && (piece !== 0 || (HOLD && cleared < 4))) v -= 600;
  return { v };
}

const pieces = Number(process.argv[2] || 80);
const HOLD = process.argv[3] === "tall"; // build a tall stack before taking four-line clears
for (let turn = 0; turn < pieces && !e.debug_game_over.value; turn++) {
  const piece = e.debug_piece.value;
  let best = null;
  for (let rot = 0; rot < 4; rot++) {
    const m = masks[piece * 4 + rot];
    for (let x = -2; x < 10; x++) {
      const r = evaluate(board, m, x, piece);
      if (r && (!best || r.v > best.v)) best = { ...r, rot, x };
    }
  }
  if (!best) break;
  for (let i = 0; i < best.rot; i++) tap(BTN.up); // Up: no button-naming question between hosts
  while (e.debug_x.value > best.x) { const x = e.debug_x.value; tap(BTN.left); if (e.debug_x.value === x) break; }
  while (e.debug_x.value < best.x) { const x = e.debug_x.value; tap(BTN.right); if (e.debug_x.value === x) break; }
  const bag = e.debug_bag_position.value, lines = e.debug_lines.value;
  let n = 0;
  while (e.debug_bag_position.value === bag && !e.debug_game_over.value && n++ < 400) frame(BTN.down);
  for (let i = 0; i < 6; i++) frame(0);
  const got = e.debug_lines.value - lines;
  marks.push({ frame: schedule.length, turn, piece, cleared: got, lines: e.debug_lines.value, score: e.debug_score.value });
}
await mkdir(new URL('out/', here), { recursive: true });
await writeFile(new URL('out/schedule.json', here), JSON.stringify({ schedule, marks, board: [...board], states, masks: [...masks] }));
console.log(`frames ${schedule.length}, lines ${e.debug_lines.value}, score ${e.debug_score.value}, over ${e.debug_game_over.value}`);
console.log(marks.filter((m) => m.cleared).map((m) => `${m.frame}:${m.cleared}`).join(' '));
