// Exercise the real window bridge against a deterministic display clock.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const visual = { x: 84, y: 161, w: 132, h: 132 };
const calls = [];
let frame, now = 0, blocked = null;
const window = {
  __boolooVisualBounds: () => visual,
  __TAURI__: { core: { invoke(name, args) {
    calls.push({ name, ...args });
    return blocked ?? Promise.resolve();
  } } },
  requestAnimationFrame(callback) { assert.ok(!frame); frame = callback; return 1; },
  cancelAnimationFrame() { frame = null; },
};
vm.runInNewContext(readFileSync(new URL('../dist/renderer/lite-api.js', import.meta.url), 'utf8'), {
  window, document: { getElementById: () => null }, performance: { now: () => now }, console,
});
const api = window.api;
async function tick(time) {
  now = time;
  const draw = frame;
  frame = null;
  draw(now);
  await new Promise(setImmediate);
}

for (const [hz, dpr, speed, direction] of [[60, 1, 48, 1], [144, 1.25, 15.6, -1], [30, 2, 96, 1]]) {
  calls.length = now = 0;
  window.devicePixelRatio = dpr;
  api.autoMoveStart(direction, speed);
  for (let i = 1; i <= 2 * hz; i++) await tick(i * 1000 / hz);
  api.autoMoveStop();
  assert.equal(frame, null);
  assert.ok(calls.every(c => c.name === 'window_move' && c.visualBounds === visual && c.dx * direction > 0));
  const travel = calls.reduce((sum, c) => sum + c.dx, 0);
  assert.equal(travel, 2 * speed * dpr * direction, `${hz} Hz at ${dpr}x`);
}

// Waiting for one move should neither queue more commands nor lose a whole step.
calls.length = now = 0;
window.devicePixelRatio = 1;
let resolve;
blocked = new Promise(done => { resolve = done; });
api.autoMoveStart(1, 100);
await tick(20);
await tick(40);
assert.equal(calls.length, 1);
resolve();
blocked = null;
await new Promise(setImmediate);
await tick(60);
await tick(1000);
api.autoMoveStop();
assert.deepEqual(calls.map(c => c.dx), [2, 4, 5], 'long stalls must not teleport the pet');

calls.length = 0;
await api.moveWindowTo(-83.6, -158.6, visual);
await api.moveWindowTo(8.7, 3.4);
assert.deepEqual(calls, [
  { name: 'window_move_to', x: -84, y: -159, visual },
  { name: 'window_move_to', x: 9, y: 3, visual: null },
]);
console.log('Walk distance, delayed native moves and flight bounds: passed');
