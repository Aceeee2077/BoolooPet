// Bulu crouches, reaches out and floats. The first eight poses are reversible
// (release / catch), then a sixteen-frame glide, landing and rebound turn.
import { sheet, pose, between, writeClip } from './bulu-motion.mjs';
import { matchAction } from './bulu-palette.mjs';

const base = await sheet('bulu.png');
// Landmarks in the original pounce drawing: ears, eye, muzzle,
// ruff, spine, belly, rump, forepaws, hocks and tail root / middle / tip.
const reach = {
  pixels: base(3, 2),
  from: [[21,86],[56,83],[36,119],[22,130],[56,145],[103,84],[96,148],[130,105],
    [16,175],[39,175],[74,148],[128,137],[161,130],[125,83],[146,67],[174,61]],
};

function glide(phase) {
  // Shoulders lead the paws. The head stays quiet while the tip of the tail
  // follows the hips a quarter cycle later.
  const a = Math.sin(phase), b = Math.cos(phase), tuck = (1-b)/2;
  return {
    ...reach,
    to: [[25,62+a],[60,59+a],[40,95+a],[26,106+a],[60,122+a],
      [100,72-2*a],[94,135-2*a],[129,102-3*a],
      [17+12*tuck,142+5*a],[40+11*tuck,148+5*a],[73,127+2*a],
      [130-4*tuck,131-3*a],[158-7*tuck,130-5*a],
      [125,80-3*a],[148,65-5*a+4*b],[173,57-5*a+12*b]],
  };
}

const frames = [];
const braced = [[27,84],[62,81],[42,117],[28,128],[61,143],[104,94],[95,155],[126,117],
  [33,174],[57,174],[83,148],[121,155],[144,161],[127,100],[151,83],[164,54]];
for (let i = 0; i < 8; i++) {
  const to = glide(0).to.map(([x,y], joint) => {
    const [bx,by] = braced[joint];
    // The back paws push off last.
    const t = (i / 8) ** (joint === 11 || joint === 12 ? 1.6 : 1);
    return [bx + (x-bx)*t, by + (y-by)*t];
  });
  frames.push(pose([{ ...reach, to }]));
}
for (let i = 0; i < 16; i++) frames.push(pose([glide(i * Math.PI / 8)]));

// Fourth row: take the weight on the front paws, gather the hind legs
// and turn towards the viewer. The tail stays on the same side throughout.
const bow = (await sheet('bulu-actions.webp'))(2, 1);
const seated = base(0, 0);
const front = Buffer.alloc(seated.length);
for (let y = 0; y < 192; y++) for (let x = 0; x < 192; x++) {
  const i = (y*192+x)*4;
  seated.copy(front, (y*192+191-x)*4, i, i+4);
}
// Ears, eyes, nose, chin, forefeet, hind foot, back, rump and plume.
const contact = {
  pixels: frames[0],
  from: [[27,84],[62,81],[26,117],[42,117],[28,128],[51,140],[33,174],[57,174],[144,161],[104,94],[126,117],[164,54]],
};
contact.to = contact.from;
const crouch = {
  pixels: base(3,0),
  from: [[24,85],[58,85],[22,122],[38,122],[22,132],[50,148],[34,172],[62,174],[119,170],[103,91],[130,118],[167,56]],
  to: [[34,87],[75,86],[33,124],[54,123],[36,134],[63,149],[44,172],[75,174],[130,170],[107,88],[137,116],[164,70]],
};
const turn = {
  from: [[66,69],[132,70],[79,110],[109,111],[93,121],[96,143],[61,179],[93,179],[143,171],[114,52],[148,106],[161,153]],
  to: [[43,64],[111,65],[56,105],[86,106],[70,116],[74,138],[54,174],[85,174],[136,168],[98,50],[138,102],[162,142]],
};
turn.pixels = matchAction(bow, turn.from);
const sit = {
  pixels: front,
  from: [[40,10],[125,10],[65,57],[99,57],[83,68],[83,101],[68,174],[99,174],[135,167],[82,21],[139,119],[160,160]],
};
sit.to = sit.from;
// The plume disappears behind the back as she turns. Those two shapes
// have no corresponding landmarks during this brief change of perspective.
const pawsAndFace = key => ({
  ...key,
  from: [...key.from.slice(0,9), key.from[10], [180,50]],
  to: [...key.to.slice(0,9), key.to[10], [172,62]],
});
frames.push(between(contact,crouch,0.5), pose([crouch]));
for (const t of [0.3,0.67,1]) frames.push(between(pawsAndFace(crouch),pawsAndFace(turn),t));
for (const t of [0.25,0.5,0.75]) frames.push(between(turn,sit,t));

// Turn through a head-on tuck on a strong wall rebound. The renderer plays
// these poses back out on the opposite side, mirroring only at the apex.
const profile = {
  ...reach,
  to: [[47,57],[92,54],[67,93],[48,105],[83,120],[109,65],[98,128],[123,91],
    [48,140],[73,144],[85,122],[120,119],[144,124],[124,69],[142,53],[156,42]],
};
for (const t of [0.12,0.3,0.55,0.8,1]) frames.push(between(glide(0),profile,t));
for (const shift of [-18,-9,0]) {
  frames.push(pose([{ ...turn, to: [[64+shift,51],[128+shift,51],[81+shift,89],[111+shift,89],
    [96+shift,100],[96+shift,119],[75+shift,144],[109+shift,146],[134,124],
    [104+shift*0.3,42],[142,80],[144-shift*0.4,106]] }]));
}
await writeClip('bulu-airborne.webp', frames, 8);
