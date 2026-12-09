// Draws the launcher art for Blocks 4 (icon, cover, background, logo) with
// the game's own drawing rules: its 10x10 cells with the white top bevel,
// its 3x5 font read straight out of game.wat, its colours, and real board
// states from the bot's game (art-src/out/schedule.json, from sim.mjs with
// STATE_FRAMES=2550,9210). Everything is drawn at a whole-number scale of
// the game's own 320x240 grid, so it stays as crisp as the game is.
//
//   STATE_FRAMES=2550,9210 node art-src/sim.mjs 160 tall
//   node art-src/make-art.mjs
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const root = new URL('../', import.meta.url);
const wat = readFileSync(new URL('game.wat', root), 'utf8');
const { states, masks } = JSON.parse(readFileSync(new URL('art-src/out/schedule.json', root), 'utf8'));
const artDir = new URL('art/', root);
mkdirSync(artDir, { recursive: true });

// The font: $glyph's (char -> 15-bit 3x5 bitmap) table.
const GLYPH = {};
for (const m of wat.matchAll(/\(i32\.eq \(local\.get \$c\) \(i32\.const (\d+)\)\) \(then \(return \(i32\.const (\d+)\)\)\)/g)) {
  GLYPH[String.fromCharCode(Number(m[1]))] = Number(m[2]);
}
// The piece colours: $color's table (value 7 is its fall-through).
const COLOR = [null];
for (const m of wat.matchAll(/\(local\.get \$v\) \(i32\.const \d\)\) \(then \(return \(i32\.const 0x00([0-9a-f]{6})\)\)\)/g)) COLOR.push(m[1]);
COLOR.push(wat.match(/\(i32\.const 0x00([0-9a-f]{6})\)\)\n\n  \(func \$cell/)[1]);
const BG = '100c20', WELL = '070616', EMPTY = '141228', FRAME = '604088', GHOST = '605888', TITLE = 'f0d060';

function hex(c) { return [parseInt(c.slice(0, 2), 16), parseInt(c.slice(2, 4), 16), parseInt(c.slice(4, 6), 16)]; }

class Canvas {
  constructor(w, h, bg) {
    this.w = w; this.h = h; this.px = new Uint8ClampedArray(w * h * 4);
    if (bg) this.fill(0, 0, w, h, bg);
  }
  fill(x, y, w, h, c, a = 255) {
    const [r, g, b] = typeof c === 'string' ? hex(c) : c;
    const x0 = Math.max(0, Math.round(x)), y0 = Math.max(0, Math.round(y));
    const x1 = Math.min(this.w, Math.round(x + w)), y1 = Math.min(this.h, Math.round(y + h));
    for (let yy = y0; yy < y1; yy++) for (let xx = x0; xx < x1; xx++) {
      const i = (yy * this.w + xx) * 4, k = a / 255, old = this.px[i + 3] / 255;
      const outA = k + old * (1 - k);
      if (outA === 0) continue;
      this.px[i] = (r * k + this.px[i] * old * (1 - k)) / outA;
      this.px[i + 1] = (g * k + this.px[i + 1] * old * (1 - k)) / outA;
      this.px[i + 2] = (b * k + this.px[i + 2] * old * (1 - k)) / outA;
      this.px[i + 3] = outA * 255;
    }
  }
  // A vertical gradient between two colours (backgrounds only).
  gradient(top, bottom) {
    const a = hex(top), b = hex(bottom);
    for (let y = 0; y < this.h; y++) {
      const t = y / (this.h - 1);
      this.fill(0, y, this.w, 1, a.map((v, i) => v + (b[i] - v) * t));
    }
  }
  save(name) {
    const raw = new URL(`art-src/out/${name}.rgba`, root);
    writeFileSync(raw, this.px);
    execFileSync('magick', ['-size', `${this.w}x${this.h}`, '-depth', '8', `rgba:${raw.pathname}`,
      '-define', 'png:compression-level=9', new URL(name, artDir).pathname]);
  }
}

// The game's cell, $cell: a 10x10 block with a white 8x2 bevel at (1,1), at scale s.
function cell(cv, x, y, v, s) {
  cv.fill(x, y, 10 * s, 10 * s, COLOR[v]);
  cv.fill(x + s, y + s, 8 * s, 2 * s, 'ffffff');
}
function emptyCell(cv, x, y, s) { cv.fill(x, y, 10 * s, 10 * s, EMPTY); }
function ghostCell(cv, x, y, s) {
  cv.fill(x, y, 9 * s, s, GHOST); cv.fill(x, y + 8 * s, 9 * s, s, GHOST);
  cv.fill(x, y, s, 9 * s, GHOST); cv.fill(x + 8 * s, y, s, 9 * s, GHOST);
}
function pieceCells(p, r) {
  const m = masks[p * 4 + (r & 3)], out = [];
  for (let i = 0; i < 16; i++) if ((m >>> i) & 1) out.push([i & 3, i >>> 2]);
  return out;
}
// $text: 3x5 glyphs on a 4-pixel advance, each pixel an s x s square.
function text(cv, str, x, y, s, c, a = 255) {
  [...str].forEach((ch, i) => {
    const b = GLYPH[ch] || 0;
    for (let gy = 0; gy < 5; gy++) for (let gx = 0; gx < 3; gx++)
      if ((b >>> (gy * 3 + gx)) & 1) cv.fill(x + (i * 4 + gx) * s, y + gy * s, s, s, c, a);
  });
}
const textWidth = (str, s) => (str.length * 4 - 1) * s;
// The name with a drop shadow one game pixel down-right and a dark outline,
// so it reads over the art and over a launcher's own colours.
function title(cv, str, x, y, s) {
  const o = Math.max(2, Math.round(s / 8));
  for (const [dx, dy] of [[-o, 0], [o, 0], [0, -o], [0, o], [-o, -o], [o, o], [-o, o], [o, -o]])
    text(cv, str, x + dx, y + dy, s, BG);
  text(cv, str, x + Math.round(s / 4) + o, y + Math.round(s / 4) + o, s, BG);
  text(cv, str, x, y, s, TITLE);
}

// The playfield, $draw's well and frame, with a real board state, drawn with
// its top-left cell at (x, y), pitch 11 game pixels, at scale s.
function field(cv, st, x, y, s, { frame = true } = {}) {
  if (frame) {
    cv.fill(x - 8 * s, y - 8 * s, 126 * s, 236 * s, FRAME);
    cv.fill(x - 4 * s, y - 4 * s, 118 * s, 228 * s, WELL);
  }
  for (let r = 0; r < 20; r++) for (let c = 0; c < 10; c++) {
    const v = st.board[r * 10 + c], cx = x + c * 11 * s, cy = y + r * 11 * s;
    if (v) cell(cv, cx, cy, v, s); else emptyCell(cv, cx, cy, s);
  }
  // The ghost where the piece will land, then the piece, as $draw does.
  const fits = (oy) => pieceCells(st.piece, st.rot).every(([dx, dy]) => {
    const px = st.x + dx, py = oy + dy;
    return px >= 0 && px < 10 && py < 20 && (py < 0 || !st.board[py * 10 + px]);
  });
  let gy = st.y;
  while (fits(gy + 1)) gy++;
  for (const [dx, dy] of pieceCells(st.piece, st.rot)) if (gy + dy >= 0) ghostCell(cv, x + (st.x + dx) * 11 * s, y + (gy + dy) * 11 * s, s);
  for (const [dx, dy] of pieceCells(st.piece, st.rot)) if (st.y + dy >= 0) cell(cv, x + (st.x + dx) * 11 * s, y + (st.y + dy) * 11 * s, st.piece + 1, s);
}
// A loose tetromino, in the game's cells.
function piece(cv, p, r, x, y, s, a = 255) {
  for (const [dx, dy] of pieceCells(p, r)) {
    cv.fill(x + dx * 11 * s, y + dy * 11 * s, 10 * s, 10 * s, COLOR[p + 1], a);
    cv.fill(x + dx * 11 * s + s, y + dy * 11 * s + s, 8 * s, 2 * s, 'ffffff', a);
  }
}

const deep = states[2550], late = states[9210];
if (!deep || !late) throw new Error('run sim.mjs with STATE_FRAMES=2550,9210 first');

// ---- logo: the name in the game's font, 1280 wide, transparent
{
  const s = 38, w = textWidth('BLOCKS 4', s);
  const cv = new Canvas(1280, 5 * s + 48);
  title(cv, 'BLOCKS 4', Math.round((1280 - w) / 2) - 6, 18, s);
  cv.save('logo.png');
}

// ---- cover: 1200 x 1800, the name large over the deep stack from the bot's
// game, a long bar on its way down the open well; the name sits over the
// field's empty top rows as the game's own title does
{
  const cv = new Canvas(1200, 1800);
  cv.gradient('1a1236', BG);
  const s = 8;                          // 88 px a cell
  const fx = Math.round((1200 - 109 * s) / 2);
  const fy = 116;                       // row 3, the top of the stack, at y 380
  field(cv, deep, fx, fy, s);
  const ts = 28;
  title(cv, 'BLOCKS 4', Math.round((1200 - textWidth('BLOCKS 4', ts)) / 2), fy + 50, ts);
  cv.save('cover.png');
}

// ---- background: 1920 x 1080, no text; the late-game stack at right, calm space at left for the logo
{
  const cv = new Canvas(1920, 1080);
  cv.gradient('1a1236', BG);
  // A faint well grid over the whole picture, as the empty field draws it.
  const g = 6;
  for (let y = -20; y < 1080; y += 11 * g) for (let x = -30; x < 1920; x += 11 * g) cv.fill(x, y, 10 * g, 10 * g, EMPTY, 70);
  // The field at scale 6, its foot below the frame edge.
  field(cv, late, 1180, 1080 - 20 * 66 + 50, 6);
  // A few pieces still falling down the left, faint, off the logo's middle band.
  piece(cv, 2, 1, 150, 760, 6, 120);
  piece(cv, 6, 0, 600, 880, 6, 110);
  piece(cv, 0, 0, 760, 70, 6, 100);
  cv.save('background.png');
}

// ---- icon: 512 x 512, no text; a T piece dropping into the gap it fits,
// all inside the centre 80% circle that masks may keep
{
  const cv = new Canvas(512, 512);
  cv.fill(0, 0, 512, 512, BG);
  const s = 5, pitch = 11 * s, lift = 34;   // 50 px cells; the T hangs `lift` px above its slot
  const w = 5 * pitch - s, h = 4 * pitch - s + lift;
  const ox = Math.round((512 - w) / 2), oy = Math.round((512 - h) / 2);
  const at = (c, r) => [ox + c * pitch, oy + lift + r * pitch];
  // The stack, an orange and a green piece with the T's slot open between them.
  for (const [c, r, v] of [[0, 2, 6], [0, 3, 6], [1, 3, 6], [4, 2, 4], [4, 3, 4], [3, 3, 4]]) cell(cv, ...at(c, r), v, s);
  for (const [c, r] of [[1, 2], [2, 2], [3, 2], [2, 3]]) ghostCell(cv, ...at(c, r), s);
  for (const [c, r] of [[1, 0], [2, 0], [3, 0], [2, 1]]) { const [x, y] = at(c, r); cell(cv, x, y - lift, 3, s); }
  cv.save('icon.png');
}
console.log('wrote art/logo.png cover.png background.png icon.png');
