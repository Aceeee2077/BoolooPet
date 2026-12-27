// Offline animation tools. Each drawing carries corresponding landmarks for the
// head, spine, paws, etc. The runtime just blits one finished frame per tick.
import sharp from 'sharp';
import { fileURLToPath } from 'node:url';

export const cell = 192;
const asset = file => fileURLToPath(new URL('../src/assets/animated-pets/' + file, import.meta.url));
export async function sheet(file) {
  const { data, info } = await sharp(asset(file)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return (row, column) => {
    const pixels = Buffer.alloc(cell * cell * 4);
    for (let y = 0; y < cell; y++) {
      const start = ((row * cell + y) * info.width + column * cell) * 4;
      data.copy(pixels, y * cell * 4, start, start + cell * 4);
    }
    return pixels;
  };
}

export async function writeClip(file, frames, columns) {
  const width = columns * cell, height = frames.length / columns * cell;
  const data = Buffer.alloc(width * height * 4);
  frames.forEach((pixels, i) => {
    for (let y = 0; y < cell; y++) {
      const start = ((Math.floor(i / columns) * cell + y) * width + i % columns * cell) * 4;
      pixels.copy(data, start, y * cell * 4, (y + 1) * cell * 4);
    }
  });
  const atlas = sharp(data, { raw: { width, height, channels: 4 } });
  const result = await atlas.webp({ quality: 91, effort: 5 }).toFile(asset(file));
  console.log(file, frames.length, 'frames,', result.size, 'bytes');
}

// Interpolate a displacement field through the joints using radial basis
// functions plus an affine term. Solve both axes at once with partial pivoting.
function inverseField(from, to) {
  const n = to.length;
  const basis = (x, y) => [...to.map(([u, v]) => Math.sqrt((x-u)**2 + (y-v)**2 + 16)), 1, x, y];
  const m = to.map(([x, y], i) => [...basis(x, y), from[i][0] - x, from[i][1] - y]);
  for (let i = n; i < n + 3; i++) m.push([...m.slice(0, n).map(row => row[i]), 0, 0, 0, 0, 0]);
  for (let i = 0; i < m.length; i++) {
    let best = i;
    for (let j = i + 1; j < m.length; j++) if (Math.abs(m[j][i]) > Math.abs(m[best][i])) best = j;
    [m[i], m[best]] = [m[best], m[i]];
    const pivot = m[i][i];
    if (Math.abs(pivot) < 1e-8) throw new Error('Overlapping animation controls');
    for (let k = i; k < m[i].length; k++) m[i][k] /= pivot;
    for (let j = 0; j < m.length; j++) {
      if (j === i) continue;
      const factor = m[j][i];
      for (let k = i; k < m[i].length; k++) m[j][k] -= factor * m[i][k];
    }
  }
  return (x, y) => {
    const weights = basis(x, y);
    for (let i = 0; i < weights.length; i++) {
      x += weights[i] * m[i][n + 3];
      y += weights[i] * m[i][n + 4];
    }
    return [x, y];
  };
}

// Sample each key drawing once, premultiplied, so wisps of fur keep their
// colour over light and dark desktops. A 4 px lattice is finer than a toe.
export function pose(layers) {
  const sum = new Float32Array(cell * cell * 4);
  for (const { pixels, from, to, weight = 1 } of layers) {
    if (weight <= 0) continue;
    const inverse = inverseField(from, to);
    const grid = Array.from({ length: cell / 4 + 1 }, (_, y) =>
      Array.from({ length: cell / 4 + 1 }, (_, x) => inverse(x*4, y*4)));
    for (let y = 0; y < cell; y++) {
      const top = grid[y >> 2], bottom = grid[(y >> 2) + 1], v = (y % 4) / 4;
      for (let x = 0; x < cell; x++) {
        const k = x >> 2, u = (x % 4) / 4;
        const sx = (top[k][0]*(1-u) + top[k+1][0]*u)*(1-v) + (bottom[k][0]*(1-u) + bottom[k+1][0]*u)*v;
        const sy = (top[k][1]*(1-u) + top[k+1][1]*u)*(1-v) + (bottom[k][1]*(1-u) + bottom[k+1][1]*u)*v;
        if (sx < 0 || sy < 0 || sx >= cell-1 || sy >= cell-1) continue;
        const i = (y*cell+x)*4, ix = Math.floor(sx), iy = Math.floor(sy);
        for (let b = 0; b <= 1; b++) for (let a = 0; a <= 1; a++) {
          const j = ((iy+b)*cell + ix+a)*4;
          const w = weight * pixels[j+3] * (1-Math.abs(ix+a-sx)) * (1-Math.abs(iy+b-sy));
          sum[i] += pixels[j]*w;
          sum[i+1] += pixels[j+1]*w;
          sum[i+2] += pixels[j+2]*w;
          sum[i+3] += w;
        }
      }
    }
  }
  const frame = Buffer.alloc(sum.length);
  for (let i = 0; i < frame.length; i += 4) {
    const alpha = sum[i+3];
    if (alpha < 0.5) continue;
    for (let j = i; j < i+3; j++) frame[j] = Math.min(255, Math.round(sum[j]/alpha));
    frame[i+3] = Math.round(alpha);
  }
  return frame;
}

export function between(a, b, t) {
  const to = a.to.map(([x,y], i) => [x+(b.to[i][0]-x)*t, y+(b.to[i][1]-y)*t]);
  // A narrow hand-off between registered drawings keeps newly revealed
  // details (paw pads, tongue, the tail emerging behind the back) crisp.
  const fade = Math.max(0, Math.min(1, (t-0.29)/0.22));
  const mix = fade*fade*(3-2*fade);
  return pose([{ ...a, to, weight: 1-mix }, { ...b, to, weight: mix }]);
}
