// Track definitions and the builder that turns a few control points into terrain, walls, racing line and props.
import { placeHazards } from './hazard.js';
import { Terrain, TriMesh, Body, SURF, loopLane } from './physics.js';
import { rng, fbm, vnoise, clamp, lerp, smooth, sat, wrapPi, TAU } from './util.js';

// control point: [x, z, elevation, width, surface]
export const TRACKS = [
  { id: 'cinder', name: 'Cinder Ring', place: 'Harrow County Fairground', kind: 'race', theme: 'fair', laps: 6, base: 'grass', n: 320, cell: 1.0, hills: 5, bank: 7, wall: 'concrete', wallOff: 2.2, inner: 'tyre', infield: 1,
    blurb: 'Quarter-mile dirt oval. Turn left, then turn left into somebody.',
    pts: [[-62, 0, 0, 17, 'dirt'], [-62, 45, 0, 18], [-38, 86, 0, 20], [0, 98, 0, 20], [38, 86, 0, 20], [62, 45, 0, 18], [62, 0, 0, 17], [62, -45, 0, 18], [38, -86, 0, 20], [0, -98, 0, 20], [-38, -86, 0, 20], [-62, -45, 0, 18]] },
  { id: 'crosskeys', name: 'Crosskeys Eight', place: 'Harrow County Fairground', kind: 'race', theme: 'fair', laps: 5, base: 'grass', n: 340, cell: 1.0, hills: 6, bank: 5, wall: 'tyre', wallOff: 3, inner: 'tyre', infield: 1, open: [[0, 0, 32]],
    blurb: 'A figure of eight with a flat crossing. Look both ways. Or don\'t.',
    pts: [[118, 0, 0, 18, 'dirt'], [116, -30, 0, 18], [100, -58, 0, 18], [70, -66, 0, 16], [34, -34, 0, 16], [0, 0, 0, 17, 'mud'], [-34, 34, 0, 16, 'dirt'], [-70, 66, 0, 16], [-100, 58, 0, 18], [-116, 26, 0, 18], [-118, -22, 0, 18], [-104, -58, 0, 18], [-72, -66, 0, 16], [-34, -34, 0, 16], [0, 0, 0, 17, 'mud'], [34, 34, 0, 16, 'dirt'], [72, 66, 0, 16], [102, 58, 0, 18], [116, 30, 0, 18]] },
  { id: 'millrace', name: 'Millrace Park', place: 'Millrace, old club circuit', kind: 'race', theme: 'park', laps: 3, base: 'grass', n: 420, cell: 1.1, hills: 9, bank: 3, wall: 'tyre', wallOff: 7, partial: 1,
    blurb: 'Crumbling tarmac with a dirt detour through the infield.',
    pts: [[-150, -20, 0, 14, 'tarmac'], [-150, 60, 1, 14], [-138, 112, 2, 14], [-96, 138, 3, 14], [-44, 126, 4, 13], [-14, 88, 4.5, 13], [18, 58, 5, 13], [62, 66, 5, 13], [96, 104, 4, 14], [140, 112, 3, 14], [164, 78, 2, 14], [158, 28, 1, 13, 'dirt'], [118, 2, 0, 14, 'dirt'], [66, 4, 0, 13, 'dirt'], [30, -26, 0, 13, 'dirt'], [44, -70, .5, 14, 'dirt'], [92, -86, 1, 14, 'dirt'], [116, -122, 1, 14, 'tarmac'], [78, -152, 1, 14], [0, -150, .5, 14], [-86, -146, 0, 14], [-136, -106, 0, 14]] },
  { id: 'fell', name: 'Black Fell', place: 'Fellside timber road', kind: 'race', theme: 'forest', laps: 2, base: 'grass', n: 440, cell: 1.2, hills: 20, bank: 4, wall: 'log', wallOff: 4, partial: 1,
    blurb: 'Gravel, crests and a great many trees that will not move for you.',
    jumps: [{ at: .16, len: 20, h: 1.5 }, { at: .63, len: 24, h: 1.9 }],
    pts: [[-60, -178, 6, 12, 'gravel'], [-130, -160, 8, 12], [-176, -110, 11, 11], [-162, -52, 14, 11], [-118, -30, 16, 12], [-100, 22, 17, 11], [-146, 64, 19, 11], [-172, 118, 21, 12], [-132, 168, 21, 12], [-66, 172, 19, 12], [-34, 128, 17, 11], [-12, 74, 14, 11], [40, 58, 12, 11], [84, 96, 12, 11], [116, 148, 13, 12], [168, 140, 12, 12], [182, 82, 9, 12], [148, 30, 7, 11], [92, 6, 6, 11], [74, -44, 5, 11], [118, -84, 4, 12], [134, -136, 4, 12], [88, -174, 5, 12], [16, -184, 5, 12]] },
  { id: 'bonepit', name: 'Bonepit Quarry', place: 'Disused limestone pit', kind: 'race', theme: 'quarry', laps: 3, base: 'gravel', n: 400, cell: 1.1, hills: 16, bank: 5, wall: 'rock', wallOff: 4, partial: 1,
    blurb: 'Down one side of the hole, up the other, big air in between.',
    jumps: [{ at: .30, len: 22, h: 2.0 }, { at: .74, len: 26, h: 2.4 }],
    pts: [[-20, 150, 14, 15, 'gravel'], [-84, 140, 13, 14], [-136, 100, 10, 14], [-150, 40, 6, 14, 'sand'], [-120, -10, 3, 14], [-66, -16, 1, 14], [-30, -54, 0, 14], [-56, -104, 0, 14, 'gravel'], [-100, -140, 1, 15], [-60, -172, 3, 14], [10, -160, 4, 14], [60, -120, 4, 14], [66, -62, 2, 13, 'dirt'], [36, -14, 1, 13], [52, 34, 3, 13], [106, 26, 6, 14], [146, 56, 9, 14, 'gravel'], [140, 116, 12, 15], [84, 142, 14, 15], [32, 148, 14, 15]] },
  { id: 'switchyard', name: 'Switchyard', place: 'Port Harrow container yard', kind: 'race', theme: 'industrial', laps: 3, base: 'concrete', n: 380, cell: 1.0, hills: 0, bank: 0, wall: 'concrete', wallOff: 1.6,
    blurb: 'Tight concrete between container stacks, with a jump over the lower road.',
    bridge: 1,
    pts: [[-130, -60, 0, 15, 'concrete'], [-130, 40, 0, 15], [-122, 96, 0, 15], [-80, 116, 0, 15], [-40, 92, 0, 14], [-36, 40, 0, 13], [-36, -20, 0, 13], [-28, -74, 0, 14], [16, -104, 0, 15, 'tarmac'], [70, -100, 0, 15], [104, -64, 0, 14], [90, -14, 0, 14], [40, 10, 0, 13, 'concrete'], [-8, 10, 0, 13], [-64, 10, 0, 13], [-94, -14, 0, 13], [-88, -52, 0, 13], [-62, -84, 0, 13], [-66, -128, 0, 14], [-108, -122, 0, 14]] },
  { id: 'frostmere', name: 'Frostmere', place: 'Frozen reservoir road', kind: 'race', theme: 'snow', laps: 3, base: 'snow', n: 420, cell: 1.15, hills: 12, bank: 4, wall: 'snowbank', wallOff: 3,
    blurb: 'Packed snow round the shore, bare ice across the lake.',
    pts: [[-150, 10, 2, 15, 'snow'], [-146, 78, 3, 15], [-100, 118, 4, 15], [-44, 104, 4, 14], [0, 128, 5, 14], [54, 156, 5, 14], [116, 140, 4, 14], [148, 88, 2, 15], [116, 42, .5, 16, 'ice'], [56, 24, 0, 18, 'ice'], [4, -14, 0, 18, 'ice'], [30, -62, 0, 18, 'ice'], [88, -58, .5, 16, 'ice'], [136, -84, 2, 15, 'snow'], [128, -140, 3, 15], [62, -160, 3, 15], [-20, -148, 3, 14], [-70, -106, 2, 14], [-124, -92, 2, 14], [-156, -48, 2, 15]] },
  { id: 'thunderdish', name: 'Thunderdish', place: 'Harrow Superspeedway', kind: 'race', theme: 'stadium', laps: 4, base: 'grass', n: 440, cell: 1.15, hills: 4, bank: 26, wall: 'concrete', wallOff: 1.4, inner: 'none', apron: 1,
    blurb: 'Steep-banked tri-oval. Flat out, three wide, no survivors.',
    pts: [[-90, -40, 0, 22, 'tarmac'], [-92, 30, 0, 22], [-86, 100, 0, 23], [-50, 158, 0, 25], [0, 174, 0, 25], [50, 158, 0, 25], [86, 100, 0, 23], [92, 20, 0, 22], [88, -60, 0, 22], [60, -132, 0, 24], [10, -164, 0, 25], [-46, -148, 0, 25], [-80, -100, 0, 23]] },
  { id: 'dogbone', name: 'The Dogbone', place: 'Route 9 service road', kind: 'race', theme: 'desert', laps: 4, base: 'sand', n: 420, cell: 1.0, hills: 9, bank: 5, wall: 'tyre', wallOff: 3, twoWay: 1,
    blurb: 'One shared straight, two hairpins, and everybody coming back the other way.',
    pts: [[6, 0, 0, 13, 'tarmac'], [6, 60, 0, 13], [8, 104, 0, 13, 'dirt'], [30, 138, 0, 15], [34, 172, 0, 15], [0, 190, 0, 16], [-34, 172, 0, 15], [-30, 138, 0, 15], [-8, 104, 0, 13], [-6, 60, 0, 13, 'tarmac'], [-6, 0, 0, 13], [-6, -60, 0, 13], [-8, -104, 0, 13, 'dirt'], [-30, -138, 0, 15], [-34, -172, 0, 15], [0, -190, 0, 16], [34, -172, 0, 15], [30, -138, 0, 15], [8, -104, 0, 13], [6, -60, 0, 13, 'tarmac']] },
  { id: 'saltlick', name: 'Saltlick Run', place: 'Dry lake and wash', kind: 'race', theme: 'desert', laps: 2, base: 'sand', n: 460, cell: 1.2, hills: 14, bank: 4, wall: 'tyre', wallOff: 6, partial: 1,
    blurb: 'Flat-out desert loop with whoops, crests and dust you cannot see through.',
    jumps: [{ at: .12, len: 16, h: .5 }, { at: .1345, len: 16, h: .5 }, { at: .149, len: 16, h: .5 }, { at: .55, len: 26, h: 2.0 }],
    pts: [[-190, -60, 1, 17, 'dirt'], [-196, 30, 1, 17], [-180, 120, 2, 16], [-120, 176, 4, 16], [-40, 180, 6, 15], [20, 146, 7, 15], [50, 90, 6, 15, 'sand'], [104, 64, 5, 15], [160, 90, 5, 15], [204, 60, 4, 15, 'dirt'], [200, -10, 3, 16], [150, -50, 2, 15], [84, -40, 2, 14], [30, -6, 3, 14, 'gravel'], [-30, 8, 3, 14], [-74, -30, 2, 14], [-50, -86, 1, 14, 'dirt'], [20, -110, 1, 15], [90, -122, 1, 16], [110, -170, 1, 16], [50, -200, 1, 17], [-60, -196, 1, 17], [-150, -160, 1, 17]] },
  { id: 'madhaven', name: 'Madhaven Stuntway', place: 'Harrow County showground', kind: 'race', theme: 'stadium', laps: 3, base: 'grass', n: 420, cell: 1.0, hills: 4, bank: 9, wall: 'concrete', wallOff: 1.8, seed: 77,
    blurb: 'A full loop, a jump over parked buses, and absolutely no refunds.',
    stunts: [{ type: 'loop', at: .10, R: 9.5, shift: 7.6, w: 7 }, { type: 'jump', at: .565, up: 17, h: 2.7, gap: 15, down: 21 }, { type: 'loop', at: .865, R: 8.6, shift: -7.6, w: 7 }],
    pts: [[-120, -70, 0, 16, 'tarmac'], [-120, -10, 0, 16], [-120, 60, 0, 16], [-106, 112, 0, 17], [-62, 134, 0, 17], [-20, 112, 0, 16], [-4, 66, 0, 16], [20, 26, 0, 16], [66, 22, 0, 17], [104, 48, 0, 17], [138, 24, 0, 17], [142, -30, 0, 16], [138, -96, 0, 16], [106, -140, 0, 17], [56, -146, 0, 16], [0, -140, 0, 16], [-60, -142, 0, 16], [-104, -120, 0, 17]] },
  { id: 'hollow', name: 'Hollow Farm', place: 'Somebody\'s actual farm', kind: 'race', theme: 'farm', laps: 3, base: 'grass', n: 420, cell: 1.05, hills: 9, bank: 4, wall: 'fence', wallOff: 3.2,
    blurb: 'Through the barn, across the yard, and straight over the sweetcorn.',
    barns: [.115, .60], corn: [[-20, 34, 74, 46, .1], [84, -96, 60, 52, -.2], [-128, -20, 40, 60, 0]], jumps: [{ at: .40, len: 22, h: 1.7 }],
    pts: [[-150, 70, 2, 13, 'dirt'], [-116, 104, 2, 13], [-60, 112, 2.5, 12], [0, 108, 3, 12], [54, 118, 3, 13], [104, 100, 2.5, 13, 'gravel'], [118, 52, 1.5, 13], [84, 14, 1, 12, 'dirt'], [34, -14, 1, 12, 'mud'], [22, -58, .5, 13, 'mud'], [60, -80, .5, 13, 'dirt'], [118, -62, 1, 13], [156, -92, 1.5, 13], [140, -148, 1.5, 13], [74, -162, 1, 12, 'gravel'], [4, -150, 1, 12], [-46, -112, 1, 12, 'dirt'], [-66, -58, 1, 12], [-98, -36, 1, 12], [-120, -76, 1.5, 13], [-166, -84, 2, 13], [-184, -34, 2, 13], [-178, 24, 2, 13]] },
  { id: 'airfield', name: 'Harrow Field', place: 'Decommissioned airbase', kind: 'race', theme: 'airfield', laps: 3, base: 'grass', n: 440, cell: 1.12, hills: 3, bank: 0, wall: 'tyre', wallOff: 6, partial: 1,
    blurb: 'A mile of runway, four sharp corners, and nobody checked the brakes.',
    pts: [[-60, 186, 0, 22, 'concrete'], [40, 186, 0, 22], [140, 186, 0, 21], [184, 164, 0, 18], [186, 112, 0, 17, 'tarmac'], [142, 88, 0, 16], [96, 60, 0, 16], [104, 8, 0, 16], [150, -26, 0, 16], [180, -76, 0, 17], [158, -132, 0, 17], [100, -150, 0, 18, 'concrete'], [20, -146, 0, 19], [-44, -120, 0, 17], [-56, -62, 0, 16, 'gravel'], [-20, -16, 0, 15, 'dirt'], [-30, 40, 0, 15], [-86, 52, 0, 16, 'gravel'], [-136, 16, 0, 17, 'tarmac'], [-182, 40, 0, 18], [-192, 110, 0, 18], [-160, 170, 0, 20, 'concrete']] },
  { id: 'golf', name: 'Crackpot Links', place: 'Harrow Sands crazy golf', kind: 'race', theme: 'golf', laps: 3, base: 'grass', n: 360, cell: 1.0, hills: 5, bank: 3, wall: 'log', wallOff: 2.6,
    blurb: 'Eighteen holes of crazy golf, minus fifteen, at sixty miles an hour. Mind the windmill.',
    hazards: [{ type: 'mill', at: .285, H: 9.4, len: 8.5, spin: .62 }, { type: 'arm', at: .50, len: 24, y: .62, spin: .75, ph: 1 }, { type: 'ball', at: .70, H: 13.5, L: 12.3, amp: .55, T: 4.2 }],
    pts: [[-118, -46, 0, 17, 'tarmac'], [-122, 10, 0, 17], [-104, 62, 0, 17], [-56, 92, .5, 17], [0, 94, 1, 17], [54, 92, 1, 17], [104, 72, .5, 18, 'dirt'], [126, 28, 0, 18], [104, -10, 0, 18], [60, -14, 0, 17, 'sand'], [22, 12, 0, 16, 'sand'], [-20, 26, 0, 16, 'tarmac'], [-52, 4, 0, 16], [-44, -40, 0, 16], [0, -58, 0, 16], [52, -62, 0, 16], [92, -84, 0, 17, 'dirt'], [84, -128, 0, 17], [36, -140, 0, 17], [-24, -132, 0, 17, 'tarmac'], [-80, -122, 0, 17], [-110, -96, 0, 17]] },
  { id: 'highst', name: 'Harrow High Street', place: 'Closed roads, open season', kind: 'race', theme: 'town', laps: 3, base: 'grass', n: 420, cell: 1.0, hills: 4, bank: 0, wall: 'concrete', wallOff: 3.3, partial: 1,
    blurb: 'The council shut the road for a fun run. This is what turned up.',
    jumps: [{ at: .565, len: 18, h: 1.25 }],
    pts: [[-150, -20, 0, 15, 'tarmac'], [-150, 44, 0, 15], [-140, 92, 0, 15], [-98, 108, 0, 15], [-48, 106, 0, 14], [-22, 78, 0, 14, 'concrete'], [-16, 36, 0, 15, 'concrete'], [12, 10, 0, 15, 'concrete'], [58, 12, 0, 14, 'tarmac'], [84, 40, 0, 14], [94, 86, .5, 14], [130, 104, 1, 14], [162, 78, 1.5, 14], [166, 26, 2, 14], [160, -34, 1.5, 14], [140, -88, 1, 15], [92, -104, .5, 14], [46, -84, 0, 13, 'dirt'], [10, -62, 0, 13, 'dirt'], [-34, -66, 0, 13], [-62, -98, 0, 14, 'tarmac'], [-104, -112, 0, 15], [-142, -80, 0, 15]] },
  // arenas
  { id: 'corral', name: 'The Corral', place: 'Hollow Farm paddock', kind: 'arena', theme: 'farm', base: 'grass', n: 240, cell: 1.0, hills: 6, arena: { r: 40, rz: 34, surf: 'dirt', rim: .8, mounds: [[0, 0, 9, 1.5]] }, wall: 'rock', blurb: 'A muddy paddock full of hay bales, briefly.' },
  { id: 'pitch', name: 'Harrow Rovers FC', place: 'Relegated, ground and all', kind: 'arena', theme: 'stadium', base: 'grass', n: 260, cell: 1.0, hills: 4, arena: { r: 50, rz: 33, surf: 'grass', rim: .5, pitch: 42 }, wall: 'concrete', blurb: 'The groundsman cried. The ball is bigger than your car.' },
  { id: 'breaker', name: 'Breaker\'s Yard', place: 'Harrow Metal Recycling', kind: 'arena', theme: 'industrial', base: 'concrete', n: 240, cell: 1.0, hills: 0, arena: { r: 40, rz: 36, surf: 'dirt', rim: 1.2 }, wall: 'concrete', hazards: [{ type: 'ball', x: -17, z: 0, H: 15, L: 13.7, dir: .35, amp: .8, T: 5.6, ph: 0 }, { type: 'ball', x: 17, z: 0, H: 15, L: 13.7, dir: -.35, amp: .8, T: 5.1, ph: 2 }, { type: 'arm', x: 0, z: 0, len: 19, y: .62, spin: .55, ph: .4 }], blurb: 'Two wrecking balls and a sweeper arm. The other drivers are the safe part.' },
  { id: 'mudbowl', name: 'The Mudbowl', place: 'Harrow County Fairground', kind: 'arena', theme: 'fair', base: 'grass', n: 240, cell: 1.0, hills: 4, arena: { r: 38, rz: 32, surf: 'mud', rim: 1.6 }, wall: 'concrete', blurb: 'Hose-soaked pit with a grandstand. The classic.' },
  { id: 'drum', name: 'The Drum', place: 'Port Harrow cooling tank', kind: 'arena', theme: 'industrial', base: 'concrete', n: 240, cell: 1.0, hills: 0, arena: { r: 30, rz: 30, surf: 'concrete', rim: 3.2 }, wall: 'concrete', blurb: 'Round, hard and small. Nowhere to hide.' },
  { id: 'heap', name: 'Scrap Heap', place: 'Bonepit Quarry floor', kind: 'arena', theme: 'quarry', base: 'gravel', n: 260, cell: 1.0, hills: 10, arena: { r: 52, rz: 46, surf: 'dirt', rim: 2.4, mounds: [[0, 0, 13, 2.6], [-26, 18, 8, 1.6], [27, -16, 8, 1.6], [-22, -22, 7, 1.3], [24, 22, 7, 1.3]] }, wall: 'rock', blurb: 'Mounds, ramps and a view of everyone you are about to land on.' },
  { id: 'pond', name: 'Frozen Pond', place: 'Frostmere reservoir', kind: 'arena', theme: 'snow', base: 'snow', n: 240, cell: 1.0, hills: 8, arena: { r: 42, rz: 38, surf: 'ice', rim: 1.8 }, wall: 'snowbank', blurb: 'Bumper cars, but nobody can stop.' },
  { id: 'slab', name: 'The Slab', place: 'Port Harrow pier 6', kind: 'arena', theme: 'pier', base: 'concrete', n: 240, cell: 1.0, hills: 0, arena: { r: 34, rz: 34, surf: 'concrete', rim: 0, slab: 1 }, wall: 'none', blurb: 'No walls. Cold water on every side.' },
];
export const TRACK = Object.fromEntries(TRACKS.map(t => [t.id, t]));
// ---- tracks people draw themselves ----
const BASES = { fair: 'grass', park: 'grass', forest: 'grass', quarry: 'gravel', industrial: 'concrete', snow: 'snow', stadium: 'grass', desert: 'sand', town: 'grass' }, nn = (v, a, b, d) => typeof v === 'number' && isFinite(v) ? clamp(v, a, b) : d;
export function cleanTrack(o) { // makes any input safe to build
  const th = BASES[o.theme] ? o.theme : 'fair', pts = (Array.isArray(o.pts) ? o.pts : []).slice(0, 40).filter(Array.isArray).map(p => [nn(p[0], -205, 205, 0), nn(p[1], -205, 205, 0), nn(p[2], 0, 24, 0), nn(p[3], 9, 24, 15), SURF[p[4]] && p[4] !== 'metal' && p[4] !== 'grass' ? p[4] : 'dirt']); if (pts.length < 5) throw new Error('too few points'); const ft = {}; for (const k in o.ft || {}) if (+k >= 0 && +k < pts.length && ['jump', 'big', 'loop', 'mill', 'arm', 'ball', 'tnt'].includes(o.ft[k])) ft[+k] = o.ft[k]; const wall = ['tyre', 'concrete', 'log', 'rock', 'snowbank', 'none'].includes(o.wall) ? o.wall : 'tyre';
  return { id: /^my-[a-z0-9]{1,16}$/.test(o.id) ? o.id : 'my-' + (Math.random() * 1e9 | 0).toString(36), name: String(o.name || 'My track').replace(/[<>&"\u0000-\u001f]/g, '').slice(0, 24) || 'My track', place: 'Home made', blurb: 'One of yours.', custom: 1, kind: 'race', theme: th, base: BASES[th], n: 420, cell: 1.12, hills: nn(o.hills, 0, 24, 5), bank: nn(o.bank, 0, 26, 4), wall, wallOff: 3, laps: Math.round(nn(o.laps, 1, 30, 3)), pts, ft }; }
export function registerTrack(d) { // works out features and crossings, then lists it with the rest
  const def = { ...d }, pts = d.pts, sp = buildSpline({ ...d, jumps: null, bank: 0 }), n = sp.n; const frac = i => { let b = 0, m = 1e9; for (let q = 0; q < n; q++) { const e = (sp.x[q] - pts[i][0]) ** 2 + (sp.z[q] - pts[i][1]) ** 2; if (e < m) { m = e; b = q; } } return b / n; }; def.jumps = []; def.stunts = []; def.hazards = []; def.tnt = []; for (const k in d.ft) { const at = frac(+k), h = d.ft[k], w = pts[k][3]; if (['mill', 'arm', 'ball'].includes(h)) { if (at > .02 && at < .97) def.hazards.push(h === 'mill' ? { type: h, at, H: 9.4, len: 8.5, spin: .62, ph: at * 9 } : h === 'arm' ? { type: h, at, len: w + 7, y: .62, spin: .75, ph: at * 9 } : { type: h, at, H: 13.5, L: 12.3, amp: .55, T: 4.2, ph: at * 9 }); } else if (h === 'tnt') { if (at > .03 && at < .96) def.tnt.push(at); } else if (d.ft[k] === 'jump') def.jumps.push({ at, len: 22, h: 1.9 }); else if (d.ft[k] === 'big') def.stunts.push({ type: 'jump', at, up: 17, h: 2.6, gap: 14, down: 20 }); else def.stunts.push({ type: 'loop', at, R: 9.2, shift: 7.6, w: 7 }); } if (!def.stunts.length) delete def.stunts; def.open = []; for (let i = 0; i < n; i += 2) for (let j = i + 16; j < n; j += 2) { if (n - j + i < 16) continue; if (Math.hypot(sp.x[i] - sp.x[j], sp.z[i] - sp.z[j]) < 3 && !def.open.some(o => Math.hypot(o[0] - sp.x[i], o[1] - sp.z[i]) < 12)) def.open.push([sp.x[i], sp.z[i], Math.max(sp.w[i], sp.w[j]) * 1.7 + 4]); } if (def.wall === 'log' || def.wall === 'rock') def.partial = 1;
  const i = TRACKS.findIndex(t => t.id === def.id); if (i >= 0) TRACKS[i] = def; else TRACKS.push(def); return TRACK[def.id] = def; }
export function dropTrack(id) { const i = TRACKS.findIndex(t => t.id === id); if (i >= 0) TRACKS.splice(i, 1); delete TRACK[id]; }

const cr = (a, b, c, d, t) => .5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);

export function buildSpline(def, step = 2) {
  const P = def.pts, n = P.length; let surf = 'dirt'; const S = P.map(p => surf = p[4] || surf); let raw = [];
  for (let i = 0; i < n; i++) {
    const a = P[(i + n - 1) % n], b = P[i], c = P[(i + 1) % n], d = P[(i + 2) % n], N = 40;
    for (let k = 0; k < N; k++) { const t = k / N; raw.push([cr(a[0], b[0], c[0], d[0], t), cr(a[1], b[1], c[1], d[1], t), cr(a[2] || 0, b[2] || 0, c[2] || 0, d[2] || 0, t), lerp(b[3], c[3], t), t < .5 ? S[i] : S[(i + 1) % n]]); }
  }
  let L = 0; const cum = [0]; for (let i = 0; i < raw.length; i++) { const a = raw[i], b = raw[(i + 1) % raw.length]; L += Math.hypot(b[0] - a[0], b[1] - a[1]); cum.push(L); }
  const m = Math.round(L / step), ds = L / m, o = { n: m, ds, len: L, x: new Float32Array(m), z: new Float32Array(m), y: new Float32Array(m), w: new Float32Array(m), s: new Uint8Array(m), tx: new Float32Array(m), tz: new Float32Array(m), k: new Float32Array(m), tb: new Float32Array(m) };
  let j = 0; for (let i = 0; i < m; i++) { const d = i * ds; while (cum[j + 1] < d) j++; const t = (d - cum[j]) / (cum[j + 1] - cum[j]), a = raw[j % raw.length], b = raw[(j + 1) % raw.length]; o.x[i] = lerp(a[0], b[0], t); o.z[i] = lerp(a[1], b[1], t); o.y[i] = lerp(a[2], b[2], t); o.w[i] = lerp(a[3], b[3], t); o.s[i] = SURF[a[4]].id; }
  for (let i = 0; i < m; i++) { const a = (i + m - 1) % m, b = (i + 1) % m; const dx = o.x[b] - o.x[a], dz = o.z[b] - o.z[a], l = Math.hypot(dx, dz); o.tx[i] = dx / l; o.tz[i] = dz / l; }
  const k0 = new Float32Array(m); for (let i = 0; i < m; i++) { const a = (i + m - 2) % m, b = (i + 2) % m; k0[i] = wrapPi(Math.atan2(o.tx[b], o.tz[b]) - Math.atan2(o.tx[a], o.tz[a])) / (4 * ds); }
  const W = 6; for (let i = 0; i < m; i++) { let s = 0; for (let q = -W; q <= W; q++) s += k0[(i + q + m) % m]; o.k[i] = s / (2 * W + 1); } // left turn positive
  const bank = Math.tan((def.bank || 0) * Math.PI / 180); const bt = new Float32Array(m); for (let i = 0; i < m; i++) bt[i] = clamp(o.k[i] * 42, -1, 1) * bank;
  for (let i = 0; i < m; i++) { let s = 0; for (let q = -9; q <= 9; q++) s += bt[(i + q + m) % m]; o.tb[i] = s / 19; }
  for (const jm of def.jumps || []) { const c = Math.round(jm.at * m), h = Math.ceil(jm.len / ds); for (let q = 0; q <= h; q++) { const t = q / h, e = t < .62 ? smooth(0, .62, t) * jm.h : jm.h * (1 - smooth(.62, 1, t)); o.y[(c + q) % m] += e; } }
  return o;
}

// lowest-curvature line through the corridor
function racingLine(sp, def) {
  const st = 3, m = Math.floor(sp.n / st), ox = [], oz = [], nx = [], nz = [], lim = [], e = new Float32Array(m);
  for (let i = 0; i < m; i++) { const k = i * st; ox.push(sp.x[k]); oz.push(sp.z[k]); nx.push(sp.tz[k]); nz.push(-sp.tx[k]); lim.push(Math.max(0, sp.w[k] / 2 - 2.2)); }
  const X = ox.slice(), Z = oz.slice(), I = i => (i + m) % m;
  for (let it = 0; it < 700; it++) for (let i = 0; i < m; i++) {
    const a = I(i - 2), b = I(i - 1), c = I(i + 1), d = I(i + 2), tx = (-X[a] + 4 * X[b] + 4 * X[c] - X[d]) / 6, tz = (-Z[a] + 4 * Z[b] + 4 * Z[c] - Z[d]) / 6;
    const q = clamp((tx - ox[i]) * nx[i] + (tz - oz[i]) * nz[i], -lim[i], lim[i]); e[i] += (q - e[i]) * .9; X[i] = ox[i] + nx[i] * e[i]; Z[i] = oz[i] + nz[i] * e[i];
  }
  const off = new Float32Array(sp.n); for (let i = 0; i < sp.n; i++) { const u = i / st, a = Math.floor(u) % m, t = u - Math.floor(u); off[i] = lerp(e[a], e[(a + 1) % m], t); }
  const lx = new Float32Array(sp.n), lz = new Float32Array(sp.n), k = new Float32Array(sp.n), n = sp.n;
  for (let i = 0; i < n; i++) { lx[i] = sp.x[i] + sp.tz[i] * off[i]; lz[i] = sp.z[i] - sp.tx[i] * off[i]; }
  const h = i => { const a = (i + n - 3) % n, b = (i + 3) % n; return Math.atan2(lx[b] - lx[a], lz[b] - lz[a]); };
  for (let i = 0; i < n; i++) { const a = (i + n - 3) % n, b = (i + 3) % n; k[i] = wrapPi(h(b) - h(a)) / (Math.hypot(lx[b] - lx[a], lz[b] - lz[a]) || 1); }
  return { off, x: lx, z: lz, k };
}

const PROP = { // dynamic objects: box half sizes, mass, friction, bounce
  tyre: { hx: .33, hy: .12, hz: .33, mass: 12, mu: .9, rest: .35, mat: 'rubber' }, cone: { hx: .17, hy: .32, hz: .17, mass: 4, mu: .6, rest: .3, mat: 'plastic' },
  barrel: { hx: .3, hy: .45, hz: .3, mass: 26, mu: .4, rest: .15, mat: 'metal' }, bale: { hx: .6, hy: .38, hz: .4, mass: 90, mu: .9, rest: .05, mat: 'soft' },
  tnt: { hx: .32, hy: .47, hz: .32, mass: 30, mu: .4, rest: .15, mat: 'metal' }, phonebox: { hx: .46, hy: 1.18, hz: .46, mass: 120, mu: .5, rest: .1, mat: 'metal' }, postbox: { hx: .27, hy: .72, hz: .27, mass: 85, mu: .5, rest: .1, mat: 'metal' }, bin: { hx: .33, hy: .52, hz: .38, mass: 20, mu: .4, rest: .15, mat: 'plastic' }, table: { hx: .48, hy: .38, hz: .48, mass: 14, mu: .4, rest: .1, mat: 'wood' },
  crate: { hx: .5, hy: .5, hz: .5, mass: 35, mu: .5, rest: .1, mat: 'wood' }, sign: { hx: .9, hy: .5, hz: .06, mass: 14, mu: .4, rest: .1, mat: 'wood' }, jersey: { hx: 1.0, hy: .42, hz: .26, mass: 160, mu: .5, rest: .1, mat: 'plastic' },
};
export { PROP };
export function makeProp(p, terrain) {
  const d = PROP[p.type], b = new Body({ boxes: [{ hx: d.hx, hy: d.hy, hz: d.hz }], mass: d.mass, mu: d.mu, rest: d.rest, mat: d.mat, kind: 'prop', yaw: p.yaw || 0 });
  b.px = p.x; b.pz = p.z; b.py = p.y; b.tag = p.type; const { hx, hy, hz } = d; b.pts = new Float64Array([-1, 1].flatMap(x => [-1, 1].flatMap(y => [-1, 1].flatMap(z => [x * hx, y * hy, z * hz])))); b.sleep = true; b.home = [p.x, p.y, p.z, p.yaw || 0]; return b;
}

export function buildTrack(def, opt = {}) {
  const R = rng(def.seed || [...def.id].reduce((a, c) => a * 31 + c.charCodeAt(0) | 0, 7)), n = def.n, cell = def.cell, half = n * cell / 2, T = new Terrain(n, cell, -half, -half), w = n + 1, base = SURF[def.base].id;
  const tr = { def, terrain: T, mesh: new TriMesh(), walls: [], props: [], decor: [], statics: [], half, sp: null, line: null, grid: [], spawns: [], lat: new Float32Array(w * w).fill(999), idx: new Int32Array(w * w).fill(-1), rng: R, waterY: null, drums: !!opt.drums };
  const sd = R.range(0, 500), arena = def.arena;
  const hill = (x, z) => { const d = Math.max(Math.abs(x), Math.abs(z)) / half; return (fbm(x * .011 + sd, z * .011 + sd, 4) - .42) * def.hills * 2 + smooth(.72, 1, d) * def.hills * (def.theme === 'quarry' ? 2.2 : 1.1); };
  if (!arena) {
    const sp = tr.sp = buildSpline(def); if (opt.reverse) reverseSpline(sp);
    tr.line = racingLine(sp, def);
    const reach = def.theme === 'forest' || def.theme === 'quarry' ? 26 : 34, best = new Float32Array(w * w).fill(1e9), wh = new Float32Array(w * w), ws = new Float32Array(w * w);
    const deck = i => tr.deckAt && tr.deckAt[i];
    if (def.bridge) buildBridge(tr); if (def.stunts) buildStunts(tr);
    for (let i = 0; i < sp.n; i++) {
      if (deck(i)) continue; const r = sp.w[i] / 2 + reach, i0 = Math.max(0, Math.floor((sp.x[i] - r + half) / cell)), i1 = Math.min(n, Math.ceil((sp.x[i] + r + half) / cell)), j0 = Math.max(0, Math.floor((sp.z[i] - r + half) / cell)), j1 = Math.min(n, Math.ceil((sp.z[i] + r + half) / cell));
      for (let j = j0; j <= j1; j++) for (let q = i0; q <= i1; q++) {
        const dx = q * cell - half - sp.x[i], dz = j * cell - half - sp.z[i], d2 = dx * dx + dz * dz; if (d2 > r * r) continue; const k = j * w + q; const lat = dx * sp.tz[i] - dz * sp.tx[i], hw = sp.w[i] / 2, d = Math.sqrt(d2);
        const cl = clamp(lat, -hw - 4, hw + 4), ht = sp.y[i] - cl * sp.tb[i], wt = 1 / (d2 * d2 + .05) ; wh[k] += ht * wt; ws[k] += wt;
        const e = d - hw; if (e < best[k]) { best[k] = e; tr.lat[k] = lat; tr.idx[k] = i; }
      }
    }
    tr.edge = best;
    for (let j = 0; j <= n; j++) for (let q = 0; q <= n; q++) {
      const k = j * w + q, x = q * cell - half, z = j * cell - half; let h = hill(x, z), e = best[k];
      if (ws[k] > 0) { const rh = wh[k] / ws[k], i = tr.idx[k]; const t = smooth(def.theme === 'forest' ? 2.5 : 5, reach, e); h = lerp(rh, h + rh * .35, t); if (def.theme === 'quarry' && e > 6) h += smooth(6, 14, e) * (3 + 5 * fbm(x * .06, z * .06, 3)) * (e < reach ? 1 : 0) * smooth(reach, reach * .7, e); }
      let s = base; if (e <= 0 && tr.idx[k] >= 0) { s = sp.s[tr.idx[k]]; const lt = SURF.tarmac.id, cc = SURF.concrete.id; if (s !== lt && s !== cc && s !== SURF.ice.id) h += (fbm(x * .33, z * .33, 2) - .5) * .13 + (e > -1.6 ? smooth(-1.6, 0, e) * .12 : 0); else h += (vnoise(x * .2, z * .2) - .5) * .03; }
      else if (def.hills) h += (fbm(x * .25, z * .25, 2) - .5) * .22 * sat(e / 3);
      if (def.theme === 'desert' && e > 0 && e < 3) s = SURF.sand.id;
      T.h[k] = h; T.s[k] = s;
    }
    // round off the seams between neighbouring bits of road, away from the driving surface
    for (let it = 0; it < 7; it++) { const H = T.h, c = H.slice(); for (let j = 1; j < n; j++) for (let q = 1; q < n; q++) { const k = j * w + q, m = smooth(2.5, 9, best[k]); if (m > 0) H[k] += ((c[k - 1] + c[k + 1] + c[k - w] + c[k + w] + c[k - w - 1] + c[k + w + 1] + c[k - w + 1] + c[k + w - 1]) / 8 - c[k]) * m * .8; } }
  } else {
    const A = arena, sf = SURF[A.surf].id; tr.edge = new Float32Array(w * w);
    for (let j = 0; j <= n; j++) for (let q = 0; q <= n; q++) {
      const k = j * w + q, x = q * cell - half, z = j * cell - half, rr = Math.hypot(x / A.r, z / A.rz), e = (rr - 1) * Math.min(A.r, A.rz); tr.edge[k] = e; tr.lat[k] = e; let h;
      if (A.slab) { const sq = Math.max(Math.abs(x), Math.abs(z)); const oct = Math.max(sq, (Math.abs(x) + Math.abs(z)) * .76); e < 0; tr.edge[k] = oct - A.r; h = oct <= A.r ? 0 : -14; T.s[k] = sf; T.h[k] = h; continue; }
      h = smooth(-6, 1, e) * A.rim; for (const m of A.mounds || []) { const d = Math.hypot(x - m[0], z - m[1]); h += (1 - smooth(m[2] * .25, m[2], d)) * m[3]; }
      if (A.surf === 'mud' || A.surf === 'dirt') h += (fbm(x * .3, z * .3, 2) - .5) * .22;
      const out = smooth(4, 30, e); h = lerp(h, hill(x, z) + A.rim + (def.theme === 'fair' ? 0 : 0), out); T.h[k] = h; T.s[k] = e < 1 ? sf : base;
    }
    if (A.slab) tr.waterY = -5;
  }
  tr.H = (x, z) => T.height(x, z);
  tr.edgeAt = (x, z) => { const i = clamp(Math.round((x + half) / cell), 0, n), j = clamp(Math.round((z + half) / cell), 0, n); return tr.edge[j * w + i]; };
  if (tr.buses) for (const b of tr.buses) { const B = new Body({ boxes: [{ hx: 1.15, hy: 1.0, hz: 5.6 }], kind: 'wall', mat: 'metal', yaw: b.yaw, mu: .4 }); B.px = b.x; B.pz = b.z; B.py = b.y + 1.0; B.updateRot(); B.wtype = 'solid'; tr.statics.push(B); }
  placeHazards(tr); buildWalls(tr); buildProps(tr); if (arena?.pitch) for (const s of [1, -1]) for (const q of [1, -1]) { const b = new Body({ boxes: [{ hx: .16, hy: 3.1, hz: .16 }], kind: 'wall', mat: 'armco', mu: .3 }); b.px = s * arena.pitch; b.pz = q * 7.6; b.py = T.height(b.px, b.pz) + 3; b.updateRot(); b.wtype = 'solid'; tr.statics.push(b); } buildGrid(tr); buildDecor(tr);
  return tr;
}
function reverseSpline(sp) { for (const k of ['x', 'z', 'y', 'w', 's', 'tx', 'tz', 'k', 'tb']) sp[k].reverse(); for (let i = 0; i < sp.n; i++) { sp.tx[i] *= -1; sp.tz[i] *= -1; sp.k[i] *= -1; sp.tb[i] *= -1; } sp.reversed = true; }

const WALLS = { concrete: { h: .5, t: .28, len: 4 }, tyre: { h: .5, t: .42, len: 2.6 }, log: { h: .38, t: .3, len: 4.4 }, rock: { h: .9, t: .9, len: 3.4 }, snowbank: { h: .55, t: 1.0, len: 4 }, fence: { h: .55, t: .06, len: 3 }, armco: { h: .42, t: .12, len: 4 } };
function wallBox(tr, ax, az, bx, bz, type, o = {}) {
  const W = WALLS[type], ha = tr.terrain.height(ax, az), hb = tr.terrain.height(bx, bz), dx = bx - ax, dy = hb - ha, dz = bz - az, l = Math.hypot(dx, dy, dz); if (l < .2) return;
  const fx = dx / l, fy = dy / l, fz = dz / l, hl = Math.hypot(fx, fz); const lx = fz / hl, lz = -fx / hl; const ux = fy * lz, uy = fz * lx - fx * lz, uz = -fy * lx; // up = f x l
  const up = tr.def.arena ? 1.6 : 0, b = new Body({ boxes: [{ hx: W.t, hy: W.h + .3 + up, hz: l / 2 + .12, cy: -.3 + up }], kind: 'wall', mat: type, mu: type === 'tyre' ? .8 : type === 'snowbank' ? .5 : .32, rest: type === 'tyre' ? .3 : .08 });
  b.px = (ax + bx) / 2; b.pz = (az + bz) / 2; b.py = (ha + hb) / 2 + W.h; b.setBasis(lx, 0, lz, ux, uy, uz, fx, fy, fz); b.finishShape(); b.wtype = type; b.low = W.h; b.hl = l / 2; b.hp = type === 'fence' ? 1 : 0; b.idx = tr.walls.length; tr.walls.push(b); tr.statics.push(b); return b;
}
function buildWalls(tr) {
  const { def, sp } = tr, type = def.wall; if (type === 'none') return;
  if (def.arena) { const A = def.arena, N = Math.round(TAU * A.r / 3.2), p = i => { const a = i / N * TAU; return [Math.cos(a) * (A.r + 1.2), Math.sin(a) * (A.rz + 1.2)]; }; for (let i = 0; i < N; i++) { const a = p(i), b = p(i + 1); wallBox(tr, ...a, ...b, type); } return; }
  const run = (side, t, off) => {
    const W = WALLS[t], st = Math.max(1, Math.round(W.len / sp.ds)); let prev = null;
    for (let i = 0; i <= sp.n; i += st) {
      const k = i % sp.n; let ok = !(tr.deckAt && (tr.deckAt[k] || tr.deckAt[(k + 6) % sp.n] || tr.deckAt[(k + sp.n - 6) % sp.n])); const o = sp.w[k] / 2 + off; const x = sp.x[k] + sp.tz[k] * o * side, z = sp.z[k] - sp.tx[k] * o * side;
      // tight inside corners fold back over themselves, and crossings must stay open
      if (tr.edgeAt(x, z) < off - 1.1) ok = false; if (sp.k[k] * side * o > .8) ok = false;
      if (tr.crossGuard && tr.crossGuard(x, z)) ok = false; if (def.barns) for (const f of def.barns) { const q = Math.round(f * sp.n); if (Math.abs(k - q) < 7) ok = false; } if (def.open) for (const q of def.open) if (Math.hypot(x - q[0], z - q[1]) < q[2]) ok = false;
      if (def.partial) { const outside = sp.k[k] * side < -.006, kk = sp.k[(k + 12) % sp.n] * side < -.008; if (!(outside || kk) && vnoise(k * .05 + side * 40, 3) < .62) ok = false; }
      for (const h of tr.hz) if (h.at != null && h.type !== 'ball' && Math.hypot(x - h.x, z - h.z) < (h.type === 'arm' ? h.len / 2 + 1.2 : h.w / 2 + 3.4)) ok = false;
      const cur = ok ? [x, z] : null; if (prev && cur) wallBox(tr, ...prev, ...cur, t); prev = cur;
    }
  };
  const inner = def.inner || type; let turn = 0; for (let i = 0; i < sp.n; i++) turn += sp.k[i]; const left = turn > 0 ? 1 : -1; // which side is the infield
  if (def.inner) { run(-left, type, def.wallOff); if (inner !== 'none') run(left, inner, 2.4); if (def.id === 'crosskeys') { } }
  else { run(1, type, def.wallOff); run(-1, type, def.wallOff); }
}
function buildBridge(tr) { // raised section that jumps over the lower road
  const { sp } = tr, n = sp.n; let bi = -1, bj = -1, bd = 1e9;
  for (let i = 0; i < n; i++) for (let j = i + 20; j < n; j++) { if (n - j + i < 20) continue; const d = Math.hypot(sp.x[i] - sp.x[j], sp.z[i] - sp.z[j]); if (d < bd) { bd = d; bi = i; bj = j; } }
  // the later pass goes over the top
  const c = bj, up = 15, flat = 9, H = 4.2, down = 17; tr.deckAt = new Uint8Array(n); const M = tr.mesh, S = SURF.metal.id;
  const hAt = q => q < -flat ? H * smooth(-flat - up, -flat, q) : q > flat ? H * (1 - smooth(flat, flat + down, q)) : H;
  const P = q => { const k = (c + q + n) % n, hw = sp.w[k] / 2 - 1.2, x = sp.x[k], z = sp.z[k], lx = sp.tz[k], lz = -sp.tx[k], y = hAt(q) + .02; return { l: [x + lx * hw, y, z + lz * hw], r: [x - lx * hw, y, z - lz * hw], k, hw, y }; };
  const seg = []; for (let q = -flat - up; q <= flat + down; q++) { const k = (c + q + n) % n; if (Math.abs(q) <= flat + 1) tr.deckAt[k] = 1; sp.y[k] = 0; seg.push(P(q)); }
  for (let i = 0; i < seg.length - 1; i++) { const a = seg[i], b = seg[i + 1]; M.quad(a.r, b.r, b.l, a.l, S); if (a.y > .5) { // sides
    const d = p => [p[0], Math.max(-.2, p[1] - .5), p[2]]; M.quad(a.l, b.l, d(b.l), d(a.l), S); M.quad(b.r, a.r, d(a.r), d(b.r), S); } }
  tr.bridge = { seg, H, c }; tr.deckY = (x, z) => { let best = -99, bd = 1e9; for (const s of seg) { const mx = (s.l[0] + s.r[0]) / 2, mz = (s.l[2] + s.r[2]) / 2, d = Math.hypot(x - mx, z - mz); if (d < bd && d < s.hw + 2) { bd = d; best = s.y; } } return best; };
  tr.crossGuard = (x, z) => { for (const s of seg) { if (s.y < .3) continue; const mx = (s.l[0] + s.r[0]) / 2, mz = (s.l[2] + s.r[2]) / 2; if (Math.hypot(x - mx, z - mz) < s.hw - .5) return true; } return false; };
  // guard rails on the deck and legs underneath
  for (const side of ['l', 'r']) for (let i = 0; i < seg.length - 2; i += 2) { const a = seg[i], b = seg[i + 2]; if (Math.min(a.y, b.y) < 1) continue; const p = a[side], q = b[side], dx = q[0] - p[0], dy = q[1] - p[1], dz = q[2] - p[2], l = Math.hypot(dx, dy, dz), fx = dx / l, fy = dy / l, fz = dz / l, hl = Math.hypot(fx, fz), lx = fz / hl, lz = -fx / hl; const W = new Body({ boxes: [{ hx: .1, hy: .42, hz: l / 2 + .05 }], kind: 'wall', mat: 'armco', mu: .25, rest: .1 }); W.px = (p[0] + q[0]) / 2; W.py = (p[1] + q[1]) / 2 + .42; W.pz = (p[2] + q[2]) / 2; W.setBasis(lx, 0, lz, fy * lz, fz * lx - fx * lz, -fy * lx, fx, fy, fz); W.finishShape(); W.wtype = 'armco'; W.hl = l / 2; W.idx = tr.walls.length; tr.walls.push(W); tr.statics.push(W); }
  for (const q of [-flat, flat]) for (const side of ['l', 'r']) { const s = P(q)[side]; const b = new Body({ boxes: [{ hx: .35, hy: H / 2, hz: .35 }], kind: 'wall', mat: 'concrete', mu: .4 }); b.px = s[0]; b.py = H / 2 - .3; b.pz = s[2]; b.updateRot(); b.wtype = 'pillar'; b.hl = H / 2; tr.statics.push(b); tr.pillars = (tr.pillars || []).concat([[s[0], s[2], H]]); }
}
function buildStunts(tr) { // loops and jump ramps, laid over flat road
  const { sp, def } = tr, n = sp.n, M = tr.mesh, S = SURF.metal.id; tr.loops = []; tr.ribbons = [];
  for (const s of def.stunts) { const i0 = Math.round(s.at * n) % n, y0 = sp.y[i0], F = Math.round((s.type === 'loop' ? 24 : s.up + s.gap + s.down + 8) / sp.ds), B = Math.round((s.type === 'loop' ? 30 : 20) / sp.ds), E = Math.round(34 / sp.ds); for (let q = -B - E; q <= F + E; q++) { const k = (i0 + q + n * 2) % n, t = q < -B ? (q + B + E) / E : q > F ? 1 - (q - F) / E : 1; sp.y[k] = lerp(sp.y[k], y0, t * t * (3 - 2 * t)); sp.tb[k] *= 1 - t; } } tr.zones = []; const guards = [];
  for (const s of def.stunts) {
    const i0 = Math.round(s.at * n) % n, f = [sp.tx[i0], sp.tz[i0]], l = [f[1], -f[0]];
    if (s.type === 'loop') {
      const { R, shift, w } = s, side = -shift / 2, bx = sp.x[i0] + l[0] * side, bz = sp.z[i0] + l[1] * side, N = 56, y0 = sp.y[i0] + .03, seg = []; // the road enters one lane and leaves the other
      for (let q = 0; q <= N; q++) { const t = q / N * TAU, a = R * Math.sin(t), y = y0 + R * (1 - Math.cos(t)), c = shift * loopLane(q / N); const P = d => [bx + f[0] * a + l[0] * (c + d), y, bz + f[1] * a + l[1] * (c + d)]; const ux = -Math.sin(t), uy = Math.cos(t), L = d => { const p = P(d); return [p[0] + f[0] * ux * .32, p[1] + uy * .32, p[2] + f[1] * ux * .32]; }; seg.push({ l: P(w / 2), r: P(-w / 2), ll: L(w / 2 + .12), rl: L(-w / 2 - .12), y, t }); }
      for (let q = 0; q < N; q++) { const a = seg[q], b = seg[q + 1]; M.quad(a.r, b.r, b.l, a.l, S); M.quad(a.l, b.l, b.ll, a.ll, S); M.quad(b.r, a.r, a.rl, b.rl, S); }
      tr.loops.push({ x: bx, z: bz, y: y0, f, l, R, shift, w, i0 }); tr.ribbons.push({ type: 'loop', seg, R, c: [bx + l[0] * shift / 2, y0 + R, bz + l[1] * shift / 2], l, f, shift, w }); const v = Math.sqrt(9.81 * R) * 2.3; tr.zones.push({ a: i0 - Math.round(46 / sp.ds), b: i0 + 3, v0: v, v1: v + 5, lane: side }, { a: i0 + 3, b: i0 + Math.round(20 / sp.ds), v0: 14, v1: 40, lane: side + shift }); guards.push([sp.x[i0], sp.z[i0], 3]);
      // blocks that stop anyone sneaking past
      for (const [d, k] of [[side + w / 2 + 1.4, 5], [side + w / 2 + 1.4, 1], [side + w / 2 + 1.4, 9]]) { const sg = Math.sign(side) || 1, o = -sg * (Math.abs(d)); }
    } else {
      const seg = [], st = 1.0, total = s.up + s.gap + s.down, hw = q => sp.w[(i0 + Math.round(q / sp.ds)) % n] / 2 - 1; const at = q => { const e = i0 + q / sp.ds, a = Math.floor(e) % n, b = (a + 1) % n, t = e - Math.floor(e); return [lerp(sp.x[a], sp.x[b], t), lerp(sp.z[a], sp.z[b], t), lerp(sp.tx[a], sp.tx[b], t), lerp(sp.tz[a], sp.tz[b], t)]; };
      const mk = (q, y) => { const p = at(q), w = hw(q); return { l: [p[0] + p[3] * w, y, p[1] - p[2] * w], r: [p[0] - p[3] * w, y, p[1] + p[2] * w], y }; }; const y0 = sp.y[i0] + .02, A = [], B = [];
      for (let q = 0; q <= s.up; q += st) A.push(mk(q, y0 + s.h * Math.pow(q / s.up, 1.7))); for (let q = 0; q <= s.down; q += st) B.push(mk(s.up + s.gap + q, y0 + s.h * .92 * (1 - smooth(-.12, 1, q / s.down)) / (1 - smooth(-.12, 1, 0))));
      for (const X of [A, B]) { for (let q = 0; q < X.length - 1; q++) { const a = X[q], b = X[q + 1]; M.quad(a.r, b.r, b.l, a.l, S); const d = p => [p[0], y0 - .4, p[2]]; M.quad(a.l, b.l, d(b.l), d(a.l), S); M.quad(b.r, a.r, d(a.r), d(b.r), S); } const e = X === A ? X[X.length - 1] : X[0]; M.quad(e.l, e.r, [e.r[0], y0 - .4, e.r[2]], [e.l[0], y0 - .4, e.l[2]], S); tr.ribbons.push({ type: 'ramp', seg: X, y0 }); }
      tr.jump = { a: i0, b: i0 + Math.round((s.up + s.gap + s.down) / sp.ds) }; const v = 25; tr.zones.push({ a: i0 - Math.round(70 / sp.ds), b: i0 + Math.round(s.up / sp.ds) + 1, v0: v, v1: v + 6, lane: 0 }); tr.buses = []; for (let k = 0; k < 4; k++) { const q = s.up + 2.2 + k * (s.gap - 3) / 3.2, p = at(q); tr.buses.push({ x: p[0], z: p[1], yaw: Math.atan2(p[2], p[3]) + Math.PI / 2, y: y0 }); }
    }
  }
  tr.zoneAt = i => { for (const z of tr.zones) { const a = (i - z.a + n * 2) % n; if (a <= z.b - z.a) return z; } return null; };
}
function addProp(tr, type, x, z, o = {}) { const d = PROP[type], y = tr.terrain.height(x, z) + d.hy + (o.lift || 0) + .01; tr.props.push({ type, x, z, y, yaw: o.yaw ?? tr.rng.range(0, TAU), hue: o.hue ?? tr.rng() }); }
function tyreStack(tr, x, z, h = 3) { const c = Math.floor(tr.rng() * 3); for (let i = 0; i < h; i++) addProp(tr, 'tyre', x + tr.rng.range(-.03, .03), z + tr.rng.range(-.03, .03), { lift: i * .245, hue: c / 3 }); }
function buildProps(tr) {
  const { def, sp, rng: R } = tr;
  if (def.arena) { const A = def.arena; { const nt = { heap: 9, breaker: 8, slab: 6, mudbowl: 5, drum: 4 }[def.id] || 0, nd = nt + (tr.drums ? 16 : 0); for (let i = 0; i < nd; i++) { const a = (i < nt ? i / nt : (i - nt) / 16) * TAU + R.range(-.25, .25), r = i < nt ? R.range(.3, .62) : R.range(.18, .8); addProp(tr, 'tnt', Math.cos(a) * A.r * r, Math.sin(a) * A.rz * r); if (R.chance(.35)) addProp(tr, 'tnt', Math.cos(a) * A.r * r + .8, Math.sin(a) * A.rz * r + .3); } } if (def.id === 'heap') for (let i = 0; i < 10; i++) { const a = R.range(0, TAU), r = R.range(.4, .85); addProp(tr, R.pick(['barrel', 'crate', 'barrel']), Math.cos(a) * A.r * r, Math.sin(a) * A.rz * r); } if (def.id === 'corral') for (let i = 0; i < 26; i++) { const a = R.range(0, TAU), r = R.range(.3, .8), x = Math.cos(a) * A.r * r, z = Math.sin(a) * A.rz * r; addProp(tr, 'bale', x, z); if (R.chance(.4)) addProp(tr, 'bale', x, z, { lift: .77 }); } if (def.id === 'drum') for (let i = 0; i < 4; i++) { const a = i / 4 * TAU + .4; tyreStack(tr, Math.cos(a) * 9, Math.sin(a) * 9, 4); } return; }
  // corner markers on the inside of bends
  let last = -99; const kinds = { fair: 'tyre', park: 'tyre', farm: 'bale', airfield: 'cone', forest: 'bale', quarry: 'barrel', industrial: 'jersey', snow: 'bale', stadium: 'cone', desert: 'barrel', golf: 'cone', town: 'jersey' };
  for (let i = 0; i < sp.n; i++) {
    const k = sp.k[i]; if (Math.abs(k) < .018 || i - last < 5) continue; const s = k > 0 ? 1 : -1, o = sp.w[i] / 2 + .5, x = sp.x[i] + sp.tz[i] * o * s, z = sp.z[i] - sp.tx[i] * o * s; if (tr.edgeAt(x, z) < -.6 || (tr.crossGuard && tr.crossGuard(x, z)) || (def.open || []).some(q => Math.hypot(x - q[0], z - q[1]) < q[2])) continue; last = i; const kd = kinds[def.theme]; const yaw = Math.atan2(sp.tx[i], sp.tz[i]) + Math.PI / 2;
    if (kd === 'tyre') tyreStack(tr, x, z, 3); else addProp(tr, kd, x, z, { yaw }); if (tr.props.length > 130) break;
  }
  if (tr.drums) for (let d = 70; d < sp.len - 60; d += R.range(26, 52)) { const i = Math.round(d / sp.ds), o = R.range(-.42, .42) * sp.w[i], x = sp.x[i] + sp.tz[i] * o, z = sp.z[i] - sp.tx[i] * o; if ((tr.deckAt && tr.crossGuard(x, z)) || (def.open || []).some(k => Math.hypot(x - k[0], z - k[1]) < k[2]) || (tr.loops || []).some(l => Math.hypot(x - l.x, z - l.z) < l.R + 14)) continue; addProp(tr, 'tnt', x, z); }
  for (const at of def.tnt || []) for (let q = -2; q <= 2; q++) for (const s of [1, -1]) { const i = (Math.round(at * sp.n) + Math.round(q * 1.6 / sp.ds) + sp.n) % sp.n, o = sp.w[i] / 2 - .9 - (q & 1 ? .9 : 0), x = sp.x[i] + sp.tz[i] * o * s, z = sp.z[i] - sp.tx[i] * o * s; if (!(tr.deckAt && tr.crossGuard(x, z))) addProp(tr, 'tnt', x, z); }
  if (['bonepit', 'switchyard', 'saltlick', 'dogbone'].includes(def.id)) for (let q = 0, c = 0; q < 60 && c < 7; q++) { const i = R.int(20, sp.n - 20), s = R.chance(.5) ? 1 : -1, o = sp.w[i] / 2 + R.range(-.2, .8), x = sp.x[i] + sp.tz[i] * o * s, z = sp.z[i] - sp.tx[i] * o * s; if (tr.edgeAt(x, z) < -.8 || (tr.deckAt && tr.crossGuard(x, z)) || (def.open || []).some(k => Math.hypot(x - k[0], z - k[1]) < k[2])) continue; addProp(tr, 'tnt', x, z); if (R.chance(.5)) addProp(tr, 'tnt', x + sp.tx[i] * .9, z + sp.tz[i] * .9); c++; }
  const extra = { town: ['phonebox', 'bin', 'table', 'postbox', 'bin', 'cone', 'table'], golf: ['cone', 'sign', 'barrel'], farm: ['bale', 'crate', 'barrel'], airfield: ['cone', 'barrel', 'jersey'], industrial: ['crate', 'barrel', 'cone'], fair: ['bale', 'cone'], desert: ['barrel', 'tyre'], quarry: ['barrel', 'crate'], forest: ['bale'], park: ['cone', 'sign'], snow: ['bale', 'cone'], stadium: ['cone'] }[def.theme] || [];
  for (let q = 0; q < 26 && extra.length; q++) { const i = R.int(0, sp.n - 1), s = R.chance(.5) ? 1 : -1, o = sp.w[i] / 2 + R.range(.2, 1.2), x = sp.x[i] + sp.tz[i] * o * s, z = sp.z[i] - sp.tx[i] * o * s; if (tr.edgeAt(x, z) < -.3 || (tr.deckAt && tr.crossGuard(x, z))) continue; const t = R.pick(extra), yaw = Math.atan2(sp.tx[i], sp.tz[i]) + (t === 'sign' ? 0 : Math.PI / 2); addProp(tr, t, x, z, { yaw }); if (t !== 'sign' && R.chance(.5)) addProp(tr, t, x + sp.tx[i] * 1.6, z + sp.tz[i] * 1.6, { yaw }); }
}
function buildGrid(tr) {
  const { def, sp } = tr; if (def.arena) { const A = def.arena; tr.ring = count => Array.from({ length: count }, (_, i) => { const a = i / count * TAU + .1, g = def.id === 'drum' ? 9 : 7.5, x = Math.cos(a) * (A.r - g), z = Math.sin(a) * (A.rz - g); return { x, z, y: tr.terrain.height(x, z), yaw: Math.atan2(x, z) + 0 }; }); return; } // tails to the middle, as tradition demands
  for (let i = 0; i < 30; i++) { const row = i >> 1, back = 5 + row * 7.2 + (i & 1) * 2.2, k = (sp.n * 4 - Math.round(back / sp.ds)) % sp.n, s = (i & 1 ? -1 : 1) * Math.min(3.4, sp.w[k] / 4), x = sp.x[k] + sp.tz[k] * s, z = sp.z[k] - sp.tx[k] * s; tr.grid.push({ x, z, y: tr.terrain.height(x, z), yaw: Math.atan2(sp.tx[k], sp.tz[k]), k }); }
}
// scenery that also has collision. The renderer reads tr.decor.
function buildDecor(tr) {
  const { def, sp, rng: R, half } = tr, D = tr.decor, solid = (x, z, hx, hy, hz, yaw, y) => { const b = new Body({ boxes: [{ hx, hy, hz }], kind: 'wall', mat: 'concrete', yaw }); b.px = x; b.pz = z; b.py = (y ?? tr.terrain.height(x, z)) + hy; b.updateRot(); b.wtype = 'solid'; tr.statics.push(b); return b; };
  const taken = []; const free = (x, z, r, gap = 3) => { if (Math.abs(x) > half - r - 2 || Math.abs(z) > half - r - 2) return false; for (let a = 0; a < 8; a++) if (tr.edgeAt(x + Math.cos(a * .785) * r, z + Math.sin(a * .785) * r) < gap) return false; if (tr.edgeAt(x, z) < gap) return false; for (const t of taken) if (Math.hypot(t[0] - x, t[1] - z) < t[2] + r) return false; return true; };
  const put = (type, x, z, yaw, r, o = {}) => { taken.push([x, z, r]); D.push({ type, x, z, y: tr.terrain.height(x, z), yaw, ...o }); };
  const th = def.theme, A = def.arena;
  if (def.arena && def.arena.slab) { for (const [x, z] of [[-1, -1], [1, 1], [-1, 1], [1, -1]]) D.push({ type: 'light', x: x * (A.r + 9), z: z * (A.r + 9), y: -5, yaw: Math.atan2(-x, -z), h: 17 }); D.push({ type: 'crane', x: 70, z: 20, y: -5, yaw: 0 }, { type: 'crane', x: 80, z: -45, y: -5, yaw: .4 }, { type: 'ship', x: -85, z: 0, y: -5, yaw: .1 }); return; }
  // grandstands along the start straight, or round the arena
  if (A) { const N = 6; for (let i = 0; i < N; i++) { const a = i / N * TAU + .5, off = 13; const x = Math.cos(a) * (A.r + off), z = Math.sin(a) * (A.rz + off); if (['fair', 'industrial', 'snow', 'quarry', 'farm'].includes(th) && i !== 2) { put('stand', x, z, Math.atan2(-x, -z), 12, { len: 20, rows: 6 }); solid(x, z, 10, 2, 5, Math.atan2(-x, -z)); } } for (let i = 0; i < 6; i++) { const a = i / 6 * TAU; put('light', Math.cos(a) * (A.r + 5), Math.sin(a) * (A.rz + 5), Math.atan2(-Math.cos(a), -Math.sin(a)), 1, { h: 13 }); } }
  else {
    let c = 0; for (const [i0, len] of [[8, 26], [-14, 26], [30, 26]]) for (const s of [1, -1]) { if (c >= (th === 'stadium' ? 6 : th === 'forest' ? 1 : 3)) break; const i = (i0 + sp.n) % sp.n, yaw0 = Math.atan2(sp.tx[i], sp.tz[i]); for (const off of [12, 16, 21]) { const o = (sp.w[i] / 2 + off) * s, x = sp.x[i] + sp.tz[i] * o, z = sp.z[i] - sp.tx[i] * o; if (free(x, z, 9, 5)) { const yaw = yaw0 - s * Math.PI / 2; put('stand', x, z, yaw, 14, { len, rows: th === 'stadium' ? 10 : 6 }); solid(x, z, len / 2, 2, 4.4, yaw); c++; break; } } }
    // arch over the start line
    const i = 0; D.push({ type: 'arch', x: sp.x[i], z: sp.z[i], y: sp.y[i], yaw: Math.atan2(sp.tx[i], sp.tz[i]), w: sp.w[i] + (def.wallOff || 2) * 2 + 1.5 });
    for (const s of [1, -1]) { const o = (sp.w[i] / 2 + (def.wallOff || 2) + .75) * s, x = sp.x[i] + sp.tz[i] * o, z = sp.z[i] - sp.tx[i] * o; if (tr.edgeAt(x, z) > .2) solid(x, z, .3, 3, .3, 0); }
    // lights and banners round the lap
    for (let q = 0; q < sp.n; q += Math.round(46 / sp.ds)) for (const s of [1, -1]) { const o = (sp.w[q] / 2 + (def.wallOff || 2) + 3.2) * s, x = sp.x[q] + sp.tz[q] * o, z = sp.z[q] - sp.tx[q] * o; if (th !== 'forest' && th !== 'desert' && s === (q / 23 & 1 ? 1 : -1) && free(x, z, .8, 1.8)) { put('light', x, z, Math.atan2(sp.x[q] - x, sp.z[q] - z), 1, { h: 11 }); solid(x, z, .22, 5, .22, 0); } else if (R.chance(.75) && free(x, z, 2, 1.2)) { put('banner', x, z, Math.atan2(sp.x[q] - x, sp.z[q] - z), 2.5, { ad: R.int(0, 15) }); } }
    for (let q = 5; q < sp.n; q += Math.round(70 / sp.ds)) { const s = R.chance(.5) ? 1 : -1; const o = (sp.w[q] / 2 + (def.wallOff || 2) + 5) * s, x = sp.x[q] + sp.tz[q] * o, z = sp.z[q] - sp.tx[q] * o; if (free(x, z, 1.5, 2)) put('marshal', x, z, Math.atan2(sp.x[q] - x, sp.z[q] - z), 1.5); }
  }
  for (const L of tr.loops || []) taken.push([L.x, L.z, L.R + 6]);
  for (const h of tr.hz) if (h.at != null) { taken.push([h.x, h.z, h.type === 'arm' ? h.len / 2 + 2 : h.w / 2 + 9]); if (h.type === 'mill') for (const s of [1, -1]) { const o = (h.w / 2 + 1.7) * s; solid(h.x + Math.cos(h.yaw) * o, h.z - Math.sin(h.yaw) * o, 1.2, 4, 2.2, h.yaw, h.g0 - .3); } }
  // set pieces by theme, scattered where there is room
  if (th === 'town') { const st = Math.round(11.5 / sp.ds); for (let i = Math.round(st / 2); i < sp.n; i += st) for (const s of [1, -1]) { const k = i % sp.n, o = (sp.w[k] / 2 + def.wallOff + 6.2) * s, x = sp.x[k] + sp.tz[k] * o, z = sp.z[k] - sp.tx[k] * o; if (!free(x, z, 5.2, def.wallOff + .4)) continue; const f = i / sp.n, yaw = Math.atan2(-sp.tz[k] * s, sp.tx[k] * s), t = (f < .2 || f > .82) && R.chance(.8) ? 'shop' : 'house'; put(t, x, z, yaw, 5.2, { v: R() }); solid(x, z, 4.6, 3, 3.8, yaw); } }
  const sets = { town: [['church', 8.5, 1], ['house', 6, 16], ['foodvan', 3.2, 3], ['tent', 5, 2], ['rv', 4, 3], ['flags', 1, 8], ['balloon', 1, 1]], golf: [['golfball', 3, 9], ['pin', 1, 14], ['tent', 5, 3], ['foodvan', 3.2, 4], ['rv', 4, 4], ['flags', 1, 12], ['balloon', 1, 3], ['snowman', 1.2, 0]], farm: [['barn', 10, 3], ['silo', 5, 3], ['tractor', 3, 5], ['cabin', 5, 3], ['heap', 6, 2], ['bales', 3, 12], ['windmill', 4, 3], ['cow', 1.4, 18]], airfield: [['plane', 13, 7], ['hangar', 16, 4], ['tower', 6, 1], ['container', 5, 6], ['rv', 4, 5], ['flags', 1, 6], ['heap', 6, 2], ['balloon', 1, 1]], fair: [['tent', 5, 9], ['rv', 4, 8], ['wheel', 13, 1], ['barn', 10, 1], ['watertower', 5, 1], ['foodvan', 3.2, 7], ['heap', 6, 3], ['flags', 1, 10], ['balloon', 1, 2]], park: [['tent', 5, 5], ['rv', 4, 9], ['pits', 11, 1], ['foodvan', 3.2, 4], ['flags', 1, 8], ['heap', 6, 1], ['balloon', 1, 2]], forest: [['cabin', 5, 3], ['logs', 4, 9], ['rv', 4, 3], ['rock', 2.5, 40]], quarry: [['digger', 5, 3], ['silo', 5, 3], ['heap', 6, 5], ['container', 5, 6], ['rock', 2.5, 46]], industrial: [['stack', 8, 26], ['container', 5, 12], ['crane', 9, 2], ['warehouse', 16, 3], ['heap', 6, 3], ['tank', 7, 3]], snow: [['cabin', 5, 6], ['rv', 4, 4], ['rock', 2.5, 20], ['flags', 1, 8], ['snowman', 1.2, 4]], stadium: [['rv', 4, 12], ['tent', 5, 6], ['pits', 11, 2], ['flags', 1, 14], ['foodvan', 3.2, 4], ['balloon', 1, 2]], desert: [['rock', 3, 40], ['rv', 4, 5], ['gas', 9, 1], ['watertower', 5, 1], ['heap', 6, 3], ['container', 5, 3], ['mesa', 16, 7]] }[th] || [];
  const HB = { church: [3.2, 5, 8], house: [4.6, 3, 3.8], shop: [4.6, 3, 3.8], golfball: [1.6, 1.8, 1.6], tractor: [1, 1.2, 1.7], bales: [1.6, 1.3, 1.6], windmill: [1, 4, 1], cow: [.4, .7, 1], plane: [1.4, 1.6, 8], hangar: [12, 4, 10], tower: [3, 6, 3], tent: [3, 1.5, 3], rv: [1.2, 1.5, 3.6], barn: [6, 4, 9], foodvan: [1.1, 1.3, 2.2], heap: [4, 1.6, 4], cabin: [3, 2, 4], logs: [1.4, 1, 3], digger: [1.7, 1.6, 3], silo: [3, 6, 3], container: [1.22, 1.3, 3.05], stack: [2.5, 3.9, 6.1], warehouse: [10, 5, 14], tank: [6, 4, 6], pits: [4, 2, 10], gas: [4, 2.2, 5], wheel: [6, 2, 2], crane: [4, 8, 4] };
  for (const [t, r, cnt] of sets) for (let q = 0, c = 0; q < cnt * 14 && c < cnt; q++) {
    const near = R.chance(.7); let x, z; const lim = half * .9; if (A) { const a = R.range(0, TAU), d = R.range(A.r + 24, half * .85); x = Math.cos(a) * d; z = Math.sin(a) * d; } else if (near) { const i = R.int(0, sp.n - 1), s = R.chance(.5) ? 1 : -1, o = (sp.w[i] / 2 + r + R.range(5, 26)) * s; x = sp.x[i] + sp.tz[i] * o; z = sp.z[i] - sp.tx[i] * o; } else { x = R.range(-lim, lim); z = R.range(-lim, lim); }
    const gap = t === 'mesa' ? 22 : t === 'balloon' ? 20 : t === 'rock' ? 3.5 : t === 'flags' ? 3 : 5.5; if (!free(x, z, r, gap)) continue; const yaw = th === 'industrial' ? R.int(0, 3) * Math.PI / 2 : R.range(0, TAU), sc = t === 'rock' ? R.range(.5, 1.7) : 1; put(t, x, z, yaw, r, { v: R(), sc }); c++;
    const h = HB[t]; if (h) solid(x, z, h[0], h[1], h[2], yaw); else if (t === 'rock') solid(x, z, .9 * sc, .9 * sc, .9 * sc, yaw);
  }
  // drive-through barns
  if (def.barns) for (const f of def.barns) { const k = Math.round(f * sp.n) % sp.n, yaw = Math.atan2(sp.tx[k], sp.tz[k]), w = sp.w[k] / 2 + .9; D.push({ type: 'barnthru', x: sp.x[k], z: sp.z[k], y: sp.y[k], yaw, w }); for (const s of [1, -1]) solid(sp.x[k] + sp.tz[k] * (w + .2) * s, sp.z[k] - sp.tx[k] * (w + .2) * s, .3, 2.6, 9, yaw, sp.y[k] - .3); }
  // sweetcorn
  if (def.corn) { tr.corn = []; for (const [cx, cz, w, d, a] of def.corn) for (let i = -w / 2; i < w / 2; i += 1.05) for (let j = -d / 2; j < d / 2; j += .95) { const lx = i + R.range(-.25, .25), lz = j + R.range(-.25, .25), x = cx + lx * Math.cos(a) + lz * Math.sin(a), z = cz - lx * Math.sin(a) + lz * Math.cos(a); if (tr.edgeAt(x, z) < 1.2 || taken.some(t => Math.hypot(t[0] - x, t[1] - z) < t[2] * .8)) continue; tr.corn.push([x, tr.terrain.height(x, z), z, R()]); } }
  // trees
  const tc = { town: 170, golf: 150, farm: 260, airfield: 130, fair: 150, park: 320, forest: 2300, quarry: 70, snow: 620, stadium: 120, desert: 90, industrial: 0 }[th] || 0, near = th === 'forest' ? 3.4 : 6; let c = 0;
  for (let q = 0; q < tc * 8 && c < tc; q++) {
    const x = R.range(-half * .97, half * .97), z = R.range(-half * .97, half * .97), e = tr.edgeAt(x, z); if (def.corn && def.corn.some(c => Math.abs(x - c[0]) < c[2] / 2 + 4 && Math.abs(z - c[1]) < c[3] / 2 + 4)) continue; if (e < near || (A && e < 26)) continue; if (th !== 'forest' && fbm(x * .02 + 9, z * .02, 2) < .47) continue; let bad = false; for (const t of taken) if (Math.hypot(t[0] - x, t[1] - z) < t[2] + 1.6) { bad = true; break; } if (bad) continue;
    const kind = th === 'forest' || th === 'snow' ? 'pine' : th === 'desert' ? 'cactus' : R.chance(.25) ? 'pine' : 'oak', sc = R.range(.75, 1.35); D.push({ type: 'tree', kind, x, z, y: tr.terrain.height(x, z) - .1, yaw: R.range(0, TAU), sc, v: R() }); c++;
    if (e < 26) { const b = new Body({ boxes: [{ hx: .24 * sc, hy: 2.5, hz: .24 * sc }], kind: 'wall', mat: 'log', mu: .5, yaw: R.range(0, 1.5) }); b.px = x; b.pz = z; b.py = tr.terrain.height(x, z) + 2.2; b.updateRot(); b.wtype = 'tree'; tr.statics.push(b); }
  }
}
