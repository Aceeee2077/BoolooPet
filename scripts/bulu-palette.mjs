// The five hand-drawn actions and the seated pose have different colour
// grading. Match the keys before inbetweening. Fixed curves keep the coat
// stable even when the stretch exposes more grey back than white chest.
import { cell } from './bulu-motion.mjs';

const clamp = x => Math.min(1, Math.max(0, x));
const byte = x => Math.round(255 * clamp(x / 255));
const mix = (a, b, t) => a + (b - a) * t;
const luma = (p, i) => .299*p[i] + .587*p[i+1] + .114*p[i+2];

function curve(points) {
  return Array.from({ length: 256 }, (_, x) => {
    const j = points.findIndex(([at]) => at >= x);
    if (j === 0) return points[0][1];
    const [a, start] = points[j-1], [b, end] = points[j];
    return mix(start, end, (x-a)/(b-a));
  });
}

// R-G and G-B of opaque, low-chroma fur in the first cell of bulu.png,
// by brightness. The grey cap is much less yellow than the cream ruff.
const red = curve([[0,0],[48,11],[100,13],[120,14],[145,16],[175,18],[202,16],[230,10],[248,6],[255,0]]);
const gold = curve([[0,0],[48,2],[100,6],[120,7],[145,11],[175,18],[202,17],[230,14],[248,11],[255,0]]);
const coat = curve([[0,0],[48,25],[75,66],[100,100],[134,135],[162,179],[196,207],[228,232],[248,247],[255,255]]);
const iris = curve([[0,0],[52,4],[76,17],[105,92],[160,178],[220,232],[255,255]]);

export function matchAction(pixels, pins) {
  const output = Buffer.from(pixels);
  const noseY = pins[4][1];
  const seated = noseY < 100; // the nose drops below this line in every bow
  // Only open eyes contain amber. Leave closed lids and nearby grey
  // markings alone, including the single wink during the ear scratch.
  const eyes = pins.slice(2, 4).map(([cx,cy]) => {
    let amber = 0;
    for (let y = cy-6; y <= cy+6; y++) for (let x = cx-7; x <= cx+7; x++) {
      const i = (y*cell+x)*4;
      if (pixels[i+1]-pixels[i+2] > 35 && pixels[i]-pixels[i+2] > 65) amber++;
    }
    return { cx, cy, open: clamp(amber/20) };
  });
  const maskLift = seated ? 12 + 4*Math.min(eyes[0].open, eyes[1].open) : 12;
  for (let i = 0; i < pixels.length; i += 4) {
    if (!pixels[i+3]) continue;
    const x = (i/4)%cell, y = Math.floor(i/4/cell);
    const value = luma(pixels,i), k = Math.round(value);
    let face = 0, eye = 0;
    for (const { cx, cy, open } of eyes) {
      const d = Math.hypot(x-cx, y-cy);
      face = Math.max(face, clamp((44-d)/21));
      eye = Math.max(eye, open*clamp((12-d)/5));
    }
    // Restore shadow detail in the eyes and lift only the grey mask,
    // keeping the plume dark. Skip saturated pink and amber in the fur LUT.
    const rg = pixels[i]-pixels[i+1], gb = pixels[i+1]-pixels[i+2];
    const fur = clamp((42-Math.max(rg,gb))/17) * (1-eye);
    const lift = maskLift*face*clamp((value-58)/32)*clamp((158-value)/30);
    // These midtones are the shaded belly on the seated drawings, but
    // the grey back on the stretch. Only brighten them below a seated chin.
    const bib = seated ? clamp((y-noseY)/24)*clamp((value-115)/36)*clamp((236-value)/78) : 0;
    const pupil = iris[byte(value - (seated ? 0 : 12*clamp((150-value)/45)))];
    let target = mix(coat[k] + lift + 23*bib*fur, pupil, eye);
    // A little local contrast compensates for the softer action drawings.
    // Weight neighbours by coverage to avoid outlining translucent hairs.
    let detail = 0;
    for (const j of [i-4,i+4,i-cell*4,i+cell*4]) {
      if (pixels[j+3]) detail += (value-luma(pixels,j))*pixels[j+3]/255;
    }
    target += .14*detail;
    const tone = byte(target);
    const a = mix(rg, red[tone], .92*fur), b = mix(gb, gold[tone], .92*fur);
    const green = target - .299*a + .114*b;
    output[i] = byte(green + a);
    output[i+1] = byte(green);
    output[i+2] = byte(green - b);
  }
  return output;
}
