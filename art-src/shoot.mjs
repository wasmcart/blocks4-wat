// Replays the bot's schedule (art-src/out/schedule.json, from sim.mjs) on the
// packed cart through romdev (http://127.0.0.1:7331) and writes a screenshot
// at each requested frame, then checks the cart's board against the
// simulation's so the shots are proven to be the same game.
//
//   node art-src/shoot.mjs <cart.wasc> <outdir> <frame> [frame...]
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const [cart, outDir, ...frameArgs] = process.argv.slice(2);
const here = new URL('.', import.meta.url);
const { schedule, board } = JSON.parse(await readFile(new URL('out/schedule.json', here), 'utf8'));
const frames = frameArgs.map(Number).sort((a, b) => a - b);
const session = 'art-' + resolve(cart).split('/').pop();

async function call(tool, args) {
  const r = await fetch(`http://127.0.0.1:7331/tool/${tool}`, {
    method: 'POST', headers: { 'content-type': 'application/json', 'x-romdev-session': session },
    body: JSON.stringify(args),
  });
  const j = await r.json();
  if (j.error || j.isError) throw new Error(`${tool}: ${JSON.stringify(j).slice(0, 600)}`);
  return j;
}

// romdev names pad buttons by position: south is wasmcart's A, east its B.
const NAMES = [[1, 'south'], [2, 'east'], [256, 'up'], [512, 'down'], [1024, 'left'], [2048, 'right'], [64, 'start']];
function port(mask) { const p = {}; for (const [bit, n] of NAMES) if (mask & bit) p[n] = true; return p; }
const steps = [];
for (const m of schedule) {
  const last = steps[steps.length - 1];
  if (last && last.mask === m) last.frames++; else steps.push({ mask: m, frames: 1 });
}
await call('loadMedia', { platform: 'wasmcart', path: resolve(cart) });
const looks = frames.map((f) => ({ frame: f, shot: resolve(outDir, `f${String(f).padStart(5, '0')}.png`) }));
const res = await call('input', {
  op: 'sequence',
  steps: steps.map((s) => ({ input: { ports: [port(s.mask)] }, frames: s.frames })),
  looks,
});
console.log('framesRun', res.framesRun ?? res.frames, 'shots', looks.length);
const mem = await call('wasm', { op: 'read', offset: 3740000, length: 200, inline: true });
const got = Buffer.from(mem.hex, 'hex');
const same = board.every((v, i) => v === got[i]);
console.log(same ? 'board matches the simulation' : 'BOARD DIFFERS from the simulation');
if (!same) process.exit(1);
