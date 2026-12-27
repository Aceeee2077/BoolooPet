#!/usr/bin/env node
// npm run bulu-blink
//
// The renderer plays the first row of bulu.png forward and back for a blink.
// Always start from its open eyes in column zero, including on a repeat build.
// Only move the lids: the iris, pupil and catchlights stay fixed behind them.
import { renameSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sheetPath = path.join(root, 'src', 'assets', 'animated-pets', 'bulu.png');
const CELL = 192;
const COLS = 4;
const ROWS = 4;
const LID_INK = [34, 22, 20];
const EYES = [
  { centre: 92, inward: 1 },
  { centre: 126, inward: -1 },
];

const clamp = t => Math.max(0, Math.min(1, t));
const mix = (a, b, t) => a + (b - a) * t;

/**
 * Work in each eye's local coordinates, positive toward the bridge of the nose.
 * The upper lid travels further than the lower one. The corners stay put as
 * the arch relaxes into a shallow smile. A one-pixel ramp softens both edges.
 */
function drawLids(frame, { centre, inward }, closed) {
  for (let dx = -13; dx <= 10; dx++) {
    const x = centre + dx * inward;
    const t = dx / 9.3;
    const arch = Math.max(0, 1 - t * t);
    const corner = 56.75 + 0.4 * t;
    const upper = corner + mix(-6.6, 2.45, closed) * arch;
    const lower = corner + mix(8.0, 2.45, closed) * arch;
    const taper = clamp((dx + 13) / 5) * clamp((11 - dx) / 3);
    const rim = 0.75 + 0.5 * arch;

    for (let y = 50; y <= 63; y++) {
      const i = (y * CELL + x) * 4;
      const opening = closed === 1 ? 0 : clamp(y - upper + 0.5) * clamp(lower - y + 0.5) * clamp(9.5 - Math.abs(dx));
      const lash = clamp(rim + 0.5 - Math.abs(y - upper)) * taper;
      const lip = clamp(1 - Math.abs(y - lower)) * taper * (1 - closed) * 0.6;
      const shade = Math.exp(-0.5 * ((y - upper) / 2.5) ** 2) * taper;
      // Sample neighbouring fur along the bridge and the cheek. Preserve the
      // muzzle's white edge, which slopes outwards underneath the eye.
      const cheekX = x - inward * Math.round(3.5 * clamp((62 - y) / 6));
      const forehead = (48 * CELL + x) * 4;
      const cheek = (64 * CELL + cheekX) * 4;
      const feather = clamp((dx + 13) / 3) * clamp(11 - dx) * clamp((y - 48) / 2);
      for (let channel = 0; channel < 3; channel++) {
        const fur = mix(frame[forehead + channel], frame[cheek + channel], (y - 48) / 16);
        const lid = fur * (1 - 0.15 * shade);
        const eye = mix(lid, frame[i + channel], opening);
        const ink = LID_INK[channel];
        frame[i + channel] = Math.round(mix(frame[i + channel], mix(eye, ink, Math.max(lash, lip)), feather));
      }
    }
  }
}

/** Count warm amber iris pixels separately so both eyes must close together. */
function irisPixels(frame, { centre }) {
  let count = 0;
  for (let y = 50; y <= 63; y++) {
    for (let x = centre - 9; x <= centre + 9; x++) {
      const i = (y * CELL + x) * 4;
      if (frame[i] - frame[i + 2] > 60) count++;
    }
  }
  return count;
}

const sheet = await sharp(sheetPath).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
const { width, height } = sheet.info;
if (width !== CELL * COLS || height !== CELL * ROWS) {
  throw new Error(`bulu.png is ${width}x${height}, expected ${CELL * COLS}x${CELL * ROWS}`);
}

const idle = await sharp(sheet.data, { raw: sheet.info })
  .extract({ left: 0, top: 0, width: CELL, height: CELL }).raw().toBuffer();
const next = Buffer.from(sheet.data);
let previous = EYES.map(eye => irisPixels(idle, eye));
for (let column = 1; column < COLS; column++) {
  const frame = Buffer.from(idle);
  for (const eye of EYES) drawLids(frame, eye, column / (COLS - 1));
  const visible = EYES.map(eye => irisPixels(frame, eye));
  if (visible.some((count, i) => count >= previous[i] || (column === COLS - 1 && count > 0))) {
    throw new Error(`Unexpected iris coverage at column ${column}: ${previous} → ${visible}`);
  }
  console.log(`  第 ${column + 1} 格，虹膜可见像素 ${previous.join('/')} → ${visible.join('/')}`);
  previous = visible;
  for (let y = 0; y < CELL; y++) {
    const from = y * CELL * 4;
    const to = (y * width + column * CELL) * 4;
    frame.copy(next, to, from, from + CELL * 4);
  }
}

const tmp = `${sheetPath}.tmp.png`;
await sharp(next, { raw: sheet.info }).png({ compressionLevel: 9 }).toFile(tmp);
const written = await sharp(tmp).raw().toBuffer({ resolveWithObject: true });
if (written.info.width !== width || written.info.height !== height || !written.data.equals(next)) {
  throw new Error('The PNG round trip changed the Bulu sheet');
}
renameSync(tmp, sheetPath);
console.log(`✓ ${path.relative(root, sheetPath)}  (${width}x${height}, ${statSync(sheetPath).size} bytes)`);
