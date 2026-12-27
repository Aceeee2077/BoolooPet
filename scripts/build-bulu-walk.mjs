#!/usr/bin/env node
// Bake a 500 ms walk at 32 fps from a single contact drawing. Reusing the
// drawing keeps the face, ruff and markings steady even on high-DPI displays.
import { cell, sheet, writeClip } from './bulu-motion.mjs';

const frames = 16;
const stride = 24 * cell / 132; // GAIT_STRIDE_PX at the renderer's normal draw size.
const source = (await sheet('bulu.png'))(1, 2);
const strip = [];
const tau = Math.PI * 2;
const smooth = (a, b, x) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

// Separate the two light legs and the torso. The mattes follow the painted
// edges of the white fur; the shadows of the old far legs stay out of the rig.
function layer(mask) {
  const rgba = new Float32Array(source.length);
  for (let y = 0; y < cell; y++) for (let x = 0; x < cell; x++) {
    const i = (y * cell + x) * 4;
    const a = (source[i + 3] / 255) * mask(x, y);
    for (let c = 0; c < 3; c++) rgba[i + c] = source[i + c] * a;
    rgba[i + 3] = a;
  }
  return rgba;
}

const torso = layer((x, y) => {
  if (x < 51) return smooth(145 + (x - 32) * 0.48, 143 + (x - 32) * 0.48, y);
  if (x > 145) return 1;
  if (x > 110) return smooth(155 - (x - 110) * 0.34, 153 - (x - 110) * 0.34, y);
  return smooth(155, 152, y);
});
const front = layer((x, y) => smooth(127, 139, y)
  * smooth(47, 50, x + Math.max(y - 158, 0))
  * smooth(74, 69, x));
const rear = layer((x, y) => smooth(119, 137, y)
  * smooth(97, 103, x - Math.min(10, Math.max(y - 152, 0)) * 1.65)
  * smooth(145, 139, x));

// Bilinear source-over with premultiplied colour, so changing subpixel coverage
// at a paw or the tip of an ear cannot introduce dark or white fringes.
function paint(dst, i, src, x, y, light = 1) {
  if (x < 0 || y < 0 || x >= cell - 1 || y >= cell - 1) return;
  const u = Math.floor(x), v = Math.floor(y);
  const from = 4 * (v * cell + u);
  const fx = x - u, fy = y - v;
  const read = k => ((1 - fx) * src[k] + fx * src[k + 4]) * (1 - fy)
    + ((1 - fx) * src[k + cell * 4] + fx * src[k + cell * 4 + 4]) * fy;
  const a = read(from + 3);
  if (a === 0) return;
  for (let c = 0; c < 3; c++) dst[i + c] = read(from + c) * light + dst[i + c] * (1 - a);
  dst[i + 3] = a + dst[i + 3] * (1 - a);
}

function paw(phase, hind, far) {
  // The same-side hind paw lands just before the forepaw. During contact
  // the foot travels exactly as far back as the window travels forwards.
  const step = (phase + (hind ? 0.215 : 0) + (far ? 0.5 : 0)) % 1;
  const support = 0.6;
  const swing = Math.max(0, step - support) / (1 - support);
  const lift = Math.sin(Math.PI * swing) ** 2;
  const travel = stride * (step - smooth(0, 1, swing));
  return {
    // Contact position minus the corresponding toe centre in the drawing.
    dx: (hind ? 106 - 130 : 35 - 51) + travel,
    dy: -(far ? 2 : 0) - lift * (hind ? 7.5 : 9.5),
    bend: lift * (hind ? 4 : 3),
    roll: Math.sin(tau * swing) * lift,
    hind, far,
  };
}

function paintLeg(dst, i, x, y, leg, bob) {
  const { dx, dy, bend, hind, far } = leg;
  if (y < 114 || (hind ? x < 64 : x > 94)) return;
  // Keep the toes rigid. Blend the excursion into the upper leg, letting
  // the hock trail the paw during the recovery half of a step.
  const sy = y - bob + (bob - dy) * smooth(126 + bob, 166 + dy, y);
  const weight = hind
    ? 0.42 * smooth(120, 157, sy) + 0.58 * smooth(155, 172, sy)
    : smooth(125, 170, sy);
  const sx = x - dx * weight - bend * Math.sin(weight * Math.PI);
  // Roll off the toes at liftoff, then extend the foot before contact.
  const toe = Math.min(0, sx - (hind ? 130 : 51));
  const roll = toe * leg.roll * smooth(161, 171, sy) * 0.33;
  paint(dst, i, hind ? rear : front, sx, sy + roll, far ? 0.755 : 1);
}

for (let frame = 0; frame < frames; frame++) {
  const phase = frame / frames;
  const angle = tau * phase;
  const legs = [paw(phase, true, true), paw(phase, false, true),
    paw(phase, true, false), paw(phase, false, false)];
  const bob = 1.7 * Math.cos(2 * angle);
  const head = 0.85 * Math.sin(2 * angle - 0.5);
  const dst = new Float32Array(source.length);
  const pixels = Buffer.alloc(source.length);
  let ground = -1;
  for (let y = 40; y < cell; y++) for (let x = 0; x < cell; x++) {
    const i = 4 * (y * cell + x);
    paintLeg(dst, i, x, y, legs[0], bob);
    paintLeg(dst, i, x, y, legs[1], bob);
    const neck = smooth(88, 44, x) * smooth(145, 108, y);
    const tail = smooth(135, 184, x);
    const sweep = -6 + 7.5 * Math.sin(angle - 1.3 * tail);
    paint(dst, i, torso, x + neck * head, y - bob - neck * head - tail * sweep);
    paintLeg(dst, i, x, y, legs[2], bob);
    paintLeg(dst, i, x, y, legs[3], bob);
    const alpha = dst[i + 3];
    if (alpha <= 0) continue;
    for (let c = 0; c < 3; c++) pixels[i + c] = Math.round(dst[i + c] / alpha);
    pixels[i + 3] = Math.round(alpha * 255);
    if (alpha > 0.1) {
      ground = y;
      if (!x || x === cell - 1) throw new Error(`Walk frame ${frame} touches its neighbour`);
    }
  }
  // The far-side paws land two pixels higher in perspective.
  if (ground < 176 || ground > 178) throw new Error(`Walk frame ${frame} lost ground contact at ${ground}`);
  strip.push(pixels);
}
await writeClip('bulu-walk.webp', strip, frames);
