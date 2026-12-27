// Turn the five sheets of key drawings into individually timed actions. Keep
// the seated paw line at 181 even when the artist's 4x4 grid drifts between
// rows. Coordinates below are measured on bulu-actions.webp at 192 px/cell.
import { sheet, between, writeClip } from './bulu-motion.mjs';
import { matchAction } from './bulu-palette.mjs';

const keys = await sheet('bulu-actions.webp');
const idle = (await sheet('bulu.png'))(0, 0);

function drawing(pixels, bottom, centre, scale, pins) {
  // Keep the edge of the canvas outside the fur even as the tail swings
  // behind the body on a deep bow.
  pins.push([3,180],[187,180],[3,100],[187,100]);
  return {
    pixels: pixels === idle ? pixels : matchAction(pixels, pins), from: pins,
    to: pins.map(([x,y]) => [108+(x-centre)*scale, 181+(y-bottom)*scale]),
  };
}

// Move a joint by its index in the drawing, leaving the other joints pinned.
function bend(key, offsets) {
  return { ...key, to: key.to.map(([x,y], i) => {
    const [dx,dy] = offsets[i] ?? [0,0];
    return [x+dx, y+dy];
  }) };
}

// 24 drawings per second at normal speed. End both sides with the real idle
// pose so repeated menu actions and returning to rest cannot move the tail.
async function clip(name, timeline) {
  const frames = [];
  for (let frame = 0; frame < 48; frame++) {
    const next = timeline.findIndex(([at]) => at > frame);
    if (next < 0) { frames.push(idle); continue; }
    const [a, start] = timeline[next-1], [b, end] = timeline[next];
    const t = (frame-a)/(b-a);
    // Keep some velocity through passing poses, soften the extremes.
    frames.push(between(start, end, t + 0.6*t*(1-t)*(2*t-1)));
  }
  await writeClip('bulu-' + name + '.webp', frames, 16);
}

// Shared controls for sitting actions: ear tips, eyes, nose, chest, both
// haunches, tail, supporting foot, elbow and moving paw.
function sit(row, col, bottom, centre, scale, x, y, limb, ears, eyes) {
  const head = ears ?? [[x-38,y-54],[x+38,y-54]];
  const look = eyes ?? [[x-16,y-11],[x+16,y-11]];
  return drawing(row < 0 ? idle : keys(row,col), bottom, centre, scale, [
    ...head, ...look, [x,y], [centre,bottom-49], [centre-48,bottom-17],
    [centre+46,bottom-17], [centre-69,bottom-16], ...limb,
  ]);
}
const rest = sit(-1,0,181,108,1,108,68,[[123,174],[81,141],[92,174]],[[66,10],[151,10]]);
const lift = sit(0,1,187,104,1.07,104,85,[[119,180],[76,130],[81,141]]);
const curl = sit(0,3,187,102,1.07,102,85,[[118,180],[71,136],[69,114]]);
const wave = sit(0,4,179,109,1.07,108,76,[[124,173],[74,115],[59,76]]);
function sweep(t) {
  return bend(wave, { 0:[-2*t,2*t], 1:[-2*t,-2*t], 4:[-2*t,0],
    10:[4*t,0], 11:[12*t,-5*t] });
}
await clip('wave', [
  [0,rest],[4,lift],[7,curl],[11,sweep(-0.7)],[16,sweep(1)],[21,sweep(-1)],
  [26,sweep(0.9)],[31,sweep(-0.75)],[35,wave],[39,curl],[43,lift],[47,rest],
]);

const chin = sit(1,3,186,101,1.05,96,87,[[117,180],[78,137],[91,106]]);
const tongue = sit(1,5,185,103,1.05,99,84,[[120,179],[82,136],[94,110]]);
function lick(open) {
  // A short head dip as the tongue reaches the paw.
  return bend(tongue, { 0:[0,4*open], 1:[0,4*open], 2:[0,4*open], 3:[0,4*open],
    4:[0,4*open], 10:[-2*open,0], 11:[-3*open,-4*open] });
}
await clip('groom', [
  [0,rest],[5,lift],[9,chin],[12,lick(0)],[16,lick(1)],[20,lick(-0.4)],
  [24,lick(1)],[28,lick(-0.4)],[32,lick(1)],[36,lick(0)],[39,chin],[43,lift],[47,rest],
]);

const still = sit(-1,0,181,108,1,108,68,[[92,174],[136,141],[123,174]],[[66,10],[151,10]]);
const up = sit(4,1,187,104,1.04,104,83,[[96,180],[150,145],[130,131]]);
const tilt = sit(4,2,187,99,1.04,99,81,[[91,180],[142,139],[128,122]],
  [[72,21],[157,36]],[[86,68],[121,75]]);
const wink = sit(4,3,187,97,1.03,98,85,[[90,180],[151,125],[146,86]],
  [[78,23],[157,51]],[[79,70],[117,82]]);
const rub = sit(4,4,187,105,1.01,107,76,[[96,179],[164,117],[151,78]],
  [[89,17],[168,49]],[[89,65],[128,76]]);
function scratch(t) {
  return bend(rub, { 0:[-2*t,0],1:[-3*t,4*t],2:[-2*t,0],3:[-2*t,2*t],
    4:[-2*t,1*t],10:[-t,5*t],11:[2*t,10*t] });
}
await clip('scratch', [
  [0,still],[4,up],[7,tilt],[10,wink],[14,scratch(-0.5)],[17,scratch(1)],[20,scratch(-0.8)],
  [23,scratch(1)],[26,scratch(-1)],[29,scratch(1)],[32,scratch(-0.8)],
  [35,rub],[38,wink],[41,tilt],[43,up],[47,still],
]);

// The jaw opens independently of the eyes and the two planted paws.
function jaw(col, centre, noseY, chinY, scale) {
  return sit(3,col,187,centre,scale,centre,noseY,[[centre+14,180],[centre-14,180],[centre,chinY]],
    [[centre-38,col < 4 ? 28 : 21],[centre+38,col < 4 ? 28 : 21]]);
}
const quiet = sit(-1,0,181,108,1,108,68,[[123,174],[92,174],[108,79]],[[66,10],[151,10]]);
const part = jaw(1,95,82,94,1.04), open = jaw(2,100,78,101,1.04);
const inhale = jaw(4,104,64,96,1.02), wide = jaw(5,102,60,101,1.02);
const exhale = bend(wide,{0:[1,2],1:[1,2],4:[0,2],11:[0,-3]});
await clip('yawn', [
  [0,quiet],[6,part],[11,open],[17,inhale],[23,wide],[27,exhale],
  [30,wide],[35,inhale],[39,open],[42,part],[47,quiet],
]);

// Stretch changes the silhouette completely. Author the path of both forefeet,
// the rump and the plume separately from the head and ruff.
const sitting = drawing(idle,181,108,1,[[66,10],[151,10],[92,57],[125,57],[108,68],
  [108,105],[92,174],[123,174],[153,165],[158,116],[118,1]]);
const bow = drawing(keys(2,1),186,105,1.07,[[66,69],[132,70],[79,110],[109,111],[93,121],
  [96,143],[61,179],[93,179],[143,171],[148,106],[114,52]]);
const lower = drawing(keys(2,2),186,99,1.08,[[55,106],[116,104],[68,145],[96,145],[82,155],
  [85,168],[33,180],[81,180],[145,172],[145,94],[126,51]]);
const long = drawing(keys(2,3),186,96,1.06,[[50,115],[106,115],[58,152],[86,152],[70,161],
  [68,171],[20,180],[65,180],[152,171],[140,83],[130,39]]);
const reach = drawing(keys(2,5),184,108,1.02,[[52,114],[115,114],[61,148],[91,148],[75,155],
  [72,163],[24,178],[68,178],[174,162],[147,83],[156,36]]);
const high = bend(reach, { 0:[-2,2],1:[-2,2],4:[-2,2],9:[0,-3],10:[-10,-4] });
await clip('stretch', [
  [0,sitting],[6,bow],[11,lower],[16,long],[21,reach],[26,high],[31,reach],
  [35,long],[39,lower],[43,bow],[47,sitting],
]);
