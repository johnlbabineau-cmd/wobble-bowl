// A race or derby in progress: drivers, damage, rules. Runs with or without graphics.
import { World, Car, Trailer, Joint, Ball, SURF_BY_ID, G } from './physics.js';
import { CAR, CARS } from './specs.js';
import { buildTrack, makeProp, TRACK } from './tracks.js';
import { AI } from './ai.js';
import { makeHazards, pose } from './hazard.js';
import { netStep, netWheels } from './net.js';
import { FIRST, LAST, QUIPS } from './names.js';
import { rng, clamp, lerp, sat, wrapPi, smooth } from './util.js';

const PAINTS = ['#d8371f', '#f2b21b', '#1f63c4', '#1d8a4a', '#e9e4d6', '#22252b', '#7a2ea0', '#ec6a1c', '#29a9b8', '#8c5a34', '#c2185b', '#a8c81e', '#5f6b75', '#f3d9b0', '#0f3d3e', '#ff5fa2'];
export const DT = 1 / 120;
export const HUNT = [120, 75, 40]; // seconds survived for first, second, third
export const MODES = {
  race: { name: 'Banger race', kind: 'race', info: 'First over the line. Contact is encouraged.' },
  elim: { name: 'Last one out', kind: 'race', info: 'Every 20 seconds, whoever is last gets scrapped.' },
  trial: { name: 'Time trial', kind: 'race', info: 'Just you, the clock, and the ghost of your best lap.' },
  teamrace: { name: 'Team race', kind: 'race', team: 1, info: 'Points for every finisher. Look after your mates, ruin the others.' },
  tow: { name: 'Caravan race', kind: 'race', tow: 1, info: 'Everybody tows a caravan. Wreck theirs for points. Extra cash for whatever is left of yours at the flag.' },
  derby: { name: 'Last car running', kind: 'arena', info: 'Wreck everyone. Go 25 seconds without a hit and you are out.' },
  scrap: { name: 'Scrap score', kind: 'arena', info: 'Three minutes. Points for damage and wrecks. You respawn, your dignity does not.' },
  bomb: { name: 'Hot potato', kind: 'arena', info: 'Somebody has a bomb on the roof. Hit another car to pass it on. Whoever holds it at zero goes bang.' },
  king: { name: 'King of the heap', kind: 'arena', info: 'Points for every second you hold the middle on your own. Three minutes. Respawns on.' },
  hunt: { name: 'Public enemy', kind: 'arena', hunt: 1, info: 'Every car in there is after you. Stay alive: 40 seconds for third, 75 for second, two minutes to win.' },
  ball: { name: 'Banger football', kind: 'arena', team: 1, ball: 1, info: 'Two teams, two goals, one enormous ball. Three minutes. Next goal wins if it is level.' },
  teamderby: { name: 'Team derby', kind: 'arena', team: 1, info: 'Two teams go in. One team drives out.' },
};
export const RULES = { // house rules for quick events and online games
  '': { name: 'Normal', info: '' },
  drums: { name: 'Barrels', info: 'Explosive barrels all over the place, including on the racing line.' },
  moon: { name: 'Moon gravity', info: 'Less than half the usual gravity. Jumps go on for a while.' },
  bumper: { name: 'Bumper cars', info: 'Everything bounces off everything, and hardly anything breaks.' },
  glass: { name: 'Glass cars', info: 'Every knock does nearly three times the damage.' },
  ice: { name: 'Black ice', info: 'Half the grip, everywhere, for everyone.' },
};
const OPEN = new Set(['mower', 'settee', 'flea', 'tub']); // nothing holding the driver in but optimism
const VANS = { mass: 560, hx: 1, hy: .98, hz: 2, cy: .42, cg: .95, r: .33 };
const L = [0, 0, 0], D = [0, 0, 0];

export class Sim {
  // opt: track, mode, laps, field:[{spec,tune,name,player,livery,skill,aggr,team}], damage (scale), wet, seed, reverse
  constructor(opt) {
    this.opt = opt; this.mode = opt.mode; this.m = MODES[opt.mode]; this.track = opt.built || buildTrack(typeof opt.track === 'string' ? TRACK[opt.track] : opt.track, { reverse: opt.reverse, drums: opt.rule === 'drums' }); const rule = opt.rule || ''; this.gk = rule === 'moon' ? .45 : 1;
    this.rng = rng(opt.seed || 1234); const W = this.world = new World(); W.terrain = this.track.terrain; W.mesh = this.track.mesh; W.loops = this.track.loops; W.wet = opt.wet || 0; for (const s of this.track.statics) { s.dead = false; s.stamp = 0; if (s.wtype === 'fence') s.hp = 1; W.addStatic(s); }
    this.props = this.track.props.map(p => { const b = makeProp(p); b.prop = p; W.add(b); return b; });
    this.hazards = makeHazards(this.track); W.kins = this.hazards; this.clock0 = 0;
    this.laps = opt.laps || this.track.def.laps || 3; this.damage = (opt.damage ?? 1) * (this.m.kind === 'race' ? .66 : this.mode === 'bomb' || this.mode === 'king' ? .62 : this.mode === 'hunt' ? .85 : this.m.ball ? .4 : 1.15) * (this.track.def.arena?.surf === 'ice' ? 1.8 : 1) * (rule === 'glass' ? 2.8 : rule === 'bumper' ? (this.m.kind === 'race' ? .15 : .55) : 1); this.time = 0; this.state = 'grid'; this.count = opt.count ?? 4; this.events = []; this.drivers = []; this.over = false;
    this.limit = opt.limit || (this.mode === 'scrap' || this.mode === 'king' || this.m.ball ? 180 : this.mode === 'hunt' ? HUNT[0] : 0); this.respawns = this.mode === 'scrap' || this.mode === 'king' || !!this.m.ball; this.bombT = 0; this.bomb = null; this.kingR = this.track.def.arena ? Math.min(11, this.track.def.arena.r * .27) : 0; this.elimT = this.mode === 'elim' ? 40 : 0; this.finishers = 0; this.timers = []; this.spare = 1; this.rage = 1;
    const n = opt.field.length, slots = this.track.def.arena ? this.track.ring(n) : this.track.grid;
    opt.field.forEach((f, i) => {
      const spec = typeof f.spec === 'string' ? CAR[f.spec] : f.spec, c = new Car(spec, { ...(f.tune || {}), grip: (f.tune?.grip || 1) * (this.track.def.arena ? 1.22 : 1) * (rule === 'ice' ? .5 : rule === 'moon' ? 1.35 : 1) }), s = slots[(this.m.tow ? (i >> 1) * 4 + (i & 1) : i) % slots.length]; c.place(s.x, s.y + c.cg + .03, s.z, s.yaw); W.add(c);
      const d = { i, name: f.name, car: c, spec, player: !!f.player, pad: f.pad || 0, livery: f.livery, team: f.team || 0, skill: f.skill ?? .95, aggr: f.aggr ?? .5, lap: 0, idx: s.k ?? 0, prog: this.track.sp ? -(this.track.sp.n - (s.k ?? 0)) : 0, best: null, last: null, lapStart: 0, laps: [], fin: 0, out: false, outT: 0, outWhy: '', health: 1, score: 0, dealt: 0, wrecks: 0, hits: 0, hitClock: 25, wrong: 0, off: 0, flip: 0, resets: 0, pos: i + 1, startPos: i + 1, lastHit: null, lastHitT: -9, air: 0, drift: 0, top: 0, armor: f.armor || 0, bonus: 0, ghostT: 0 };
      c.driver = d; d.net = f.net || null; d.human = d.player || !!(d.net && d.net !== 'host'); if (d.net) c.netStep = netStep; d.ai = d.net || (f.player && !f.auto) ? null : new AI(d, this); this.drivers.push(d);
      if (this.m.tow) { const v = d.van = new Trailer(VANS), jt = d.bar = new Joint(c, [0, .44 - c.cg, -spec.len / 2 - .14], v, [0, -.5, 3.12]); v.owner = d; v.hitched = c; W.add(v); W.trailers.push(v); W.joints.push(jt); this.vans = (this.vans || []).concat(v); d.vans = 0; this.follow(d); }
    });
    if (this.m.ball) { this.ball = new Ball(1.75, 135); W.add(this.ball); this.goals = [0, 0]; this.gx = this.track.def.arena.pitch; this.kickoff(); }
    if (rule === 'moon') for (const b of W.bodies) b.gv = 9.81 * this.gk; if (rule === 'bumper') for (const d of this.drivers) d.car.rest = 1.15;
    this.player = this.drivers.find(d => d.player) || this.drivers[0]; this.rank();
  }
  kickoff() { // team 0 starts on the left and attacks to the right
    const b = this.ball, H = (x, z) => this.track.terrain.height(x, z); b.px = 0; b.pz = 0; b.py = H(0, 0) + 6; b.vx = b.vy = b.vz = b.wx = b.wy = b.wz = 0; b.wake(); const n = [0, 0], tot = [0, 1].map(t => this.drivers.filter(d => d.team === t).length); for (const d of this.drivers) { const s = d.team ? 1 : -1, k = n[d.team]++, row = Math.floor(k / 3), m = Math.min(3, tot[d.team] - row * 3), x = s * (14 + row * 7), z = (k % 3 - (m - 1) / 2) * 8, c = d.car; if (d.out) { this.repair(c); d.out = false; d.health = 1; c.wrecked = false; c.fire = 0; this.ev('repair', { car: c }); } c.place(x, H(x, z) + c.cg + .1, z, s > 0 ? -Math.PI / 2 : Math.PI / 2); c.ghost = false; d.ghostT = 0; this.ev('respawn', { d }); } this.toucher = null; }
  football(dt) {
    const b = this.ball, A = this.track.def.arena; b.vx *= 1 - .16 * dt; b.vz *= 1 - .16 * dt; const v = Math.hypot(b.vx, b.vy, b.vz); if (v > 36) { b.vx *= 36 / v; b.vy *= 36 / v; b.vz *= 36 / v; } b.wx *= 1 - .4 * dt; b.wy *= 1 - .4 * dt; b.wz *= 1 - .4 * dt; if (this.state === 'grid') { b.vy = 0; b.py = this.track.terrain.height(0, 0) + 6; b.wake(); return; }
    b.wake(); if (this.goalT > 0) { this.goalT -= dt; if (this.goalT <= 0 && !this.over) { if (this.time >= this.limit && this.goals[0] !== this.goals[1]) return this.end(); this.kickoff(); } return; }
    const g = this.track.terrain.height(b.px, b.pz); if (Math.abs(b.px) > this.gx + .4 && Math.abs(b.pz) < 7.2 && b.py - g < 6.2) { const t = b.px > 0 ? 0 : 1, d = this.toucher; this.goals[t]++; const own = d && d.team !== t; if (d) d.score += own ? -100 : 250; this.goalT = 3; this.ev('goal', { team: t, d, own, goals: this.goals.slice() }); return; }
    if (Math.hypot(b.px / A.r, b.pz / A.rz) > 1.12 || b.py < g - 4) { b.px = b.pz = 0; b.py = this.track.terrain.height(0, 0) + 8; b.vx = b.vy = b.vz = 0; }
    this.idle = v < .5 && !this.toucher ? (this.idle || 0) + dt : 0;
  }
  follow(d) { const v = d.van, c = d.car; if (!v || !v.hitched) return; const b = d.bar, back = -b.a[2] + b.b[2], x = c.px - c.R[6] * back, z = c.pz - c.R[8] * back; v.place(x, this.track.terrain.height(x, z) + v.cg + .05, z, Math.atan2(c.R[6], c.R[8])); v.vx = c.vx; v.vy = c.vy; v.vz = c.vz; }
  unhitch(d) { const v = d.van; if (!v || !v.hitched) return; v.hitched = null; this.world.joints.splice(this.world.joints.indexOf(d.bar), 1); this.ev('unhitch', { d, v }); }
  vanHit(v, p, s, other) { // s: +1 when the van is body A
    if (other === v.hitched && other) return; const dv = p.j / v.mass, sev = dv - (other ? .5 : 1.6); if (sev <= 0) return; v.toLocal(p.x, p.y, p.z, L); v.dirLocal(p.nx * s, p.ny * s, p.nz * s, D); if (v.hp > 0) v.hp -= Math.pow(sev, 1.15) * .034 * (other ? 1 : .5) * Math.min(1.4, this.damage * 1.5); this.ev('vanhit', { v, x: p.x, y: p.y, z: p.z, lx: L[0], ly: L[1], lz: L[2], dx: D[0], dy: D[1], dz: D[2], dv });
    const h = other && other.isCar ? other.driver : other && other.isVan && other.hitched ? other.owner : null; if (h && h !== v.owner && dv > 1.2) { v.last = h; if (this.time - (v.cr || -9) > 1 && !h.net) { v.cr = this.time; h.score += 25; } } if (v.hp <= 0 && !v.gone) { v.gone = true; v.strip(); const by = v.last; if (by) { by.score += 150; by.vans++; } this.ev('vanbust', { v, d: v.owner, by }); }
  }
  ev(type, o) { this.events.push({ type, t: this.time, ...o }); }
  step() {
    const dt = DT, W = this.world, run = this.state !== 'grid';
    if (this.state === 'grid') { const b = Math.ceil(this.count); this.count -= dt; const a = Math.ceil(this.count); if (a !== b) this.ev('count', { n: a }); if (this.count <= 0) { this.state = 'run'; for (const d of this.drivers) d.lapStart = 0; } }
    else this.time += dt;
    for (const d of this.drivers) {
      if (d.net) { netWheels(d.car, this.track); continue; }
      const c = d.car; if (d.ai && !d.out) d.ai.drive(dt, run); if (!run) { c.brake = 0; c.handbrake = 1; c.steerIn = 0; if (d.ai) c.throttle = this.count < 1.6 ? .7 : .2; c.hold = true; } else if (c.hold) { c.hold = false; c.handbrake = 0; }
      if (!run) { const t = c.throttle; c.revs = t; c.throttle = 0; c.gear = c.manual ? c.gear : 1; } else c.revs = 0;
      if (d.thrown > 0) { d.thrown -= dt; c.throttle = 0; c.steerIn = 0; c.brake = 0; c.handbrake = .35; if (d.thrown <= 0) { c.handbrake = 0; if (!d.out) this.ev('back', { d }); } }
      if (d.out) { c.throttle = 0; c.brake = d.sunk ? 0 : .3; c.steerIn = 0; c.wrecked = true; }
    }
    if (this.vans) for (const d of this.drivers) if (d.van.hitched) { const v = d.van; v.braking = d.car.brake > .1 && d.car.fwd > 1 ? d.car.brake : d.car.hold ? 1 : 0; v.ghost = d.car.ghost; if (d.bar.pull > 1900 && this.time > 3) this.unhitch(d); } else d.van.ghost = false;
    if (this.ball) this.football(dt); this.clock0 += dt; for (const h of this.hazards) pose(h, this.clock0);
    W.step(dt);
    for (const p of W.impacts) this.impact(p);
    if (run) for (const d of this.drivers) this.track_(d, dt);
    this.rt = (this.rt || 0) + dt; if (this.rt > .1) { this.rt = 0; this.rank(); if (run) this.rules(.1); }
  }
  autopilot(d) { if (!d.ai) { d.ai = new AI(d, this); d.auto = true; } }
  // ---- damage ----
  boom(b, by) { // a red barrel objects to being hit
    if (b.gone) return; b.gone = true; this.world.remove(b); const { px, py, pz } = b, D9 = 9.5; if (by) by.booms = (by.booms || 0) + 1; this.ev('boom', { b, by, x: px, y: py, z: pz, i: this.props.indexOf(b) });
    for (const o of this.drivers) { const c = o.car, dx = c.px - px, dz = c.pz - pz, r = Math.hypot(dx, dz); if (r > D9) continue; if (o.net) { if (by && by !== o && !o.out && r < D9 * .7) by.score += Math.round((1 - r / D9) * 90); continue; } const k = 1 - r / D9, nx = dx / (r + .1), nz = dz / (r + .1), m = c.mass ** .85 * 3.2; if (c.sleep) c.wake(); c.impulse(nx * m * k * 7, m * k * 6.5, nz * m * k * 7, c.px - nx * .4, c.py - .15, c.pz - nz * .4 + (this.rng() - .5)); if (by && by !== o) { o.lastHit = by; o.lastHitT = this.time; } if (k > .25 && !o.out) this.hurt(c, { x: c.px - nx * c.spec.wid * .5, y: c.py, z: c.pz - nz * c.spec.wid * .5, nx, ny: 0, nz, j: c.mass * k * 10.5 }, 1, { mat: 'metal', wtype: 'tnt' }); if (by && by !== o && k > .3 && !o.out) by.score += Math.round(k * 90); }
    for (const q of this.world.bodies) { if (q.isCar || q === b) continue; const dx = q.px - px, dz = q.pz - pz, r = Math.hypot(dx, dz); if (r > 8) continue; if (q.tag === 'tnt') { this.timers.push({ t: this.time + .1 + r * .035, f: () => this.boom(q, by) }); continue; } q.wake(); const m = Math.min(q.mass, 200) * (8 - r) * 1.1; q.impulse(dx / (r + .1) * m, m * .9, dz / (r + .1) * m, q.px, q.py - .1, q.pz); }
  }
  impact(p) {
    for (const q of [p.A, p.B]) if (q && q.tag === 'tnt' && !q.gone && p.vn < -3.6) { const o = q === p.A ? p.B : p.A; if (o?.isCar ? o.driver.net : this.shared ??= this.drivers.some(d => d.net)) continue; /* online, whoever hit it says so */ this.boom(q, o?.isCar ? o.driver : null); }
    const A = p.A, B = p.B;
    if (B && B.wtype === 'fence' && p.j > 400) { B.dead = true; this.ev('fence', { b: B, vx: A.vx, vy: A.vy, vz: A.vz }); }
    if (A.isBall || (B && B.isBall)) { const o = A.isBall ? B : A, d = o?.isCar ? o.driver : null, k = p.j / 135; if (d) { if (this.toucher !== d && k > 1) d.score += 5; this.toucher = d; } if (k > 1.2) this.ev('kick', { x: p.x, y: p.y, z: p.z, v: k, car: d ? o : null }); return; }
    if (A.isVan) this.vanHit(A, p, 1, B); if (B && B.isVan) this.vanHit(B, p, -1, A); if (B && (A.hitched === B || B.hitched === A)) return;
    const ca = A.isCar, cb = B && B.isCar; if (!ca && !cb) { if (p.vn < -2.5) this.ev('thud', { x: p.x, y: p.y, z: p.z, v: -p.vn, mat: A.mat }); return; }
    if (p.vt > 4 && p.j > 60) this.ev('scrape', { x: p.x, y: p.y, z: p.z, v: p.vt, nx: p.nx, ny: p.ny, nz: p.nz, mat: B ? B.mat : p.surf === 9 || p.surf === 0 ? 'concrete' : 'dirt', car: ca ? A : B });
    if (ca) this.hurt(A, p, 1, B); if (cb) this.hurt(B, p, -1, A);
    if (ca && cb) this.credit(A.driver, B.driver, p);
  }
  hurt(c, p, s, other) {
    if (c.driver.net) { if (p.j / c.mass > .5) c.soft = .22; return; } const dv = p.j / c.mass, d = c.driver, soft = other && (other.mat === 'rubber' || other.mat === 'soft' || other.mat === 'plastic' || other.mat === 'tyre' || other.mat === 'snowbank'); let sev = dv - (other ? .55 : 1.4); if (sev <= 0) return;
    c.toLocal(p.x, p.y, p.z, L); c.dirLocal(p.nx * s, p.ny * s, p.nz * s, D); // D points into this car
    const heavy = other && other.isCar ? clamp(Math.sqrt(other.mass / c.mass), .6, 1.7) * (other.spec.ram || 1) : other && other.kin ? (this.m.kind === 'race' ? .55 : 1.3) : 1;
    let dmg = Math.pow(sev, 1.22) * .0125 * (soft ? .35 : 1) * (other ? 1 : .45) * heavy / (c.spec.tough || 1) * this.damage * (1 - .45 * d.armor) * this.rage; if (this.m.hunt && d.human) dmg = Math.min(dmg, .3); if (d.out) dmg *= .4; else if (this.m.kind === 'race' && d.ai && !(other && other.isCar && other.driver.player)) dmg *= this.spare;
    const hz = c.spec.len / 2, hx = c.spec.wid / 2, u = L[2] / hz, v = L[0] / hx, hp = c.hp; let zone;
    if (D[1] < -.75 && L[1] > .2) zone = 'roof'; else if (Math.abs(D[2]) > Math.abs(D[0]) ? true : Math.abs(u) > .85 && Math.abs(v) < .7) zone = u > 0 ? 'front' : 'rear'; else zone = v > 0 ? 'left' : 'right';
    const rearEng = c.spec.shape.van; hp[zone] = Math.max(0, hp[zone] - dmg * 1.6);
    const wt = { front: 1, rear: .62, left: 1.05, right: 1.05, roof: .7 }[zone]; d.health -= dmg * wt * .8;
    if ((zone === 'front' && !rearEng) || (zone === 'rear' && rearEng)) { hp.radiator = Math.max(0, hp.radiator - dmg * 1.5); hp.engine -= dmg * (hp.radiator < .3 ? .95 : .5); }
    if (zone === 'rear') hp.gearbox = Math.max(0, hp.gearbox - dmg * .4); if (zone === 'front') hp.steering = Math.max(0, hp.steering - dmg * .7);
    // wheels near the hit
    for (const w of c.wheels) { if (w.lost || w.hidden) continue; const q = Math.hypot(w.x - L[0], (w.y - L[1]) * .6, w.z - L[2]); if (q > 1.15) continue; const k = dmg * (1.15 - q) * 4.2; w.hp -= k; if (dv > 2.5) w.bend = clamp(w.bend + (this.rng() - .5) * k * .9, -.22, .22); w.camber = clamp(w.camber + (this.rng() - .3) * k * 1.4, -.5, .5); if (w.hp < .35 && !w.flat && this.rng() < .5) { w.flat = true; this.ev('flat', { car: c, w }); } if (w.hp <= 0 && c.wheels.filter(e => !e.lost && !e.hidden).length > (c.wheels.length > 3 ? 1 : 3)) this.loseWheel(c, w); }
    // crush the collision box
    if (other && other.isCar && dv > 1.5 && zone !== 'front') c.loose = Math.max(c.loose, Math.min(1.1, dv * .16)); // a proper shunt upsets the car
    if (dv > 1.2) { const cr = clamp(dmg * .55, 0, .12); this.crush(c, zone, cr); }
    if (OPEN.has(c.spec.id) && dv > 4.6 && !d.out && !(d.thrown > 0) && this.time - (d.thrownAt ?? -9) > 7 && this.state === 'run' && this.rng() < .35 + (dv - 4.6) * .12) { d.thrown = 2.8; d.thrownAt = this.time; this.ev('thrown', { d, k: [p.nx * s * dv * .55, 3 + dv * .32, p.nz * s * dv * .55] }); }
    this.ev('hit', { car: c, x: p.x, y: p.y, z: p.z, lx: L[0], ly: L[1], lz: L[2], dx: D[0], dy: D[1], dz: D[2], dv, dmg, zone, other, soft });
    d.lastDmg = dmg; if (other && other.isCar) { d.lastHit = other.driver; d.lastHitT = this.time; }
    this.health(c);
  }
  crush(c, zone, a) {
    const b = c.boxes[0], o = c.base[0], t = c.boxes[1]; const lim = .28;
    if (zone === 'front' && o.hz - b.hz < o.hz * lim) { b.hz -= a / 2; b.cz -= a / 2; } else if (zone === 'rear' && o.hz - b.hz < o.hz * lim) { b.hz -= a / 2; b.cz += a / 2; }
    else if ((zone === 'left' || zone === 'right') && o.hx - b.hx < o.hx * .22) { b.hx -= a / 2; b.cx += (zone === 'left' ? -1 : 1) * a / 2; } else if (zone === 'roof' && c.base[1].hy - t.hy < c.base[1].hy * .55) { t.hy -= a / 2; t.cy -= a / 2; }
    const P = c.pts, P0 = c.pts0; for (let i = 0; i < P.length; i += 3) { if (P0[i + 1] > c.base[1].cy) P[i + 1] = t.cy + t.hy; else { P[i] = b.cx + Math.sign(P0[i]) * b.hx; if (P0[i + 2] !== 0) P[i + 2] = b.cz + Math.sign(P0[i + 2]) * b.hz; } }
  }
  loseWheel(c, w) { if (w.lost) return; w.lost = true; w.hp = 0; w.ground = false; w.omega = 0; this.ev('wheel', { car: c, w }); }
  health(c) {
    const h = c.hp, d = c.driver; h.engine = Math.max(0, h.engine); c.power = (.45 + .55 * smooth(0, .75, h.engine)) * (.8 + .2 * h.gearbox); if (h.engine < .22 && !c.fire && h.engine > 0 && this.rng() < .5) { c.fire = .01; this.ev('fire', { car: c }); }
    if (!d.out && (d.health <= 0 || h.engine <= 0)) this.wreck(d, 'wrecked');
  }
  credit(a, b, p) { // who hit whom: the faster car along the contact normal gets the credit
    const va = -(a.car.vx * p.nx + a.car.vy * p.ny + a.car.vz * p.nz), vb = b.car.vx * p.nx + b.car.vy * p.ny + b.car.vz * p.nz, dv = Math.max(p.j / a.car.mass, p.j / b.car.mass); a.pj = va; b.pj = vb; if (this.bomb && -p.vn > .7 && this.time - this.bombAt > .9) { const h = this.bomb, o = a === h ? b : b === h ? a : null; if (o && !o.out && !o.car.ghost && !(o.net)) this.passBomb(o, h); } if (-p.vn > 1) { const q = va > vb ? a : b, w = q === a ? b : a; q.hitClock = Math.max(q.hitClock, 18); w.hitClock = Math.max(w.hitClock, 12); } if (-p.vn < 2) return;
    const atk = va > vb ? a : b, vic = atk === a ? b : a; for (const d of va > 3 && vb > 3 ? [a, b] : [atk]) { if (d.net) continue; const o = d === a ? b : a; this.hitCredit(d, o, dv, -p.vn, p); }
  }
  hitCredit(d, o, dv, vn, p) {
    d.hitClock = this.clock || 25; const key = o.i, now = this.time; d.recent = d.recent || {}; const friendly = this.m.team && d.team === o.team; if (now - (d.recent[key] || -9) < 1.2) { d.dealt += dv * .3; return; } d.recent[key] = now; if (dv < 1.2) return; d.hits++; const pts = this.mode === 'king' ? Math.round(Math.min(12, dv * 1.2)) : Math.round(Math.min(120, dv * 11)) * (friendly ? (this.m.ball ? 0 : -1) : 1); d.dealt += dv; if (!o.out) d.score += pts;
    if (o.ai) o.ai.grudge(d, dv); if (o.out && dv < 3) return;
    const f = d.car, g = o.car, fwd = f.R[6] * g.R[6] + f.R[7] * g.R[7] + f.R[8] * g.R[8]; g.toLocal(p.x, p.y, p.z, L); const sidey = Math.abs(L[0]) / (g.spec.wid / 2) > .8 && Math.abs(L[2]) < g.spec.len * .36; let k = dv > 7 ? 'big' : 'slam'; if (fwd < -.6 && L[2] > g.spec.len * .3) k = 'headon'; else if (sidey && Math.abs(fwd) < .6) k = 'tbone'; else if (L[2] < -g.spec.len * .35) k = 'rear';
    this.ev('credit', { d, o, pts, kind: k, dv, text: friendly ? 'Friendly fire' : QUIPS[k][Math.floor(this.rng() * QUIPS[k].length)] });
  }
  wreck(d, why, remote) {
    if (d.out || (d.net && !remote)) return; const c = d.car; d.out = true; d.outT = this.time; d.outWhy = why; d.health = Math.max(0, Math.min(d.health, 0)); c.wrecked = true; const k = d.lastHit; if (k && this.time - d.lastHitT < 7 && k !== d && !(this.m.team && k.team === d.team)) { if (!k.net) { k.wrecks++; k.score += this.mode === 'king' ? 15 : 250; } d.killer = k; } this.ev('wreck', { d, by: d.killer, why });
    if (this.respawns && !d.net) this.timers.push({ t: this.time + 4, f: () => this.revive(d) });
  }
  passBomb(to, from) { this.bomb = to; this.bombAt = this.time; if (from) { this.bombT = Math.max(this.bombT, 3.2); from.score += 100; from.safe = this.time; } this.ev('bomb', { d: to, from }); }
  blast(d) { const c = d.car; this.ev('blast', { car: c, d }); d.lastHit = null; for (const o of this.drivers) { if (o === d) continue; const q = o.car, dx = q.px - c.px, dz = q.pz - c.pz, r = Math.hypot(dx, dz); if (r < 11) { const k = q.mass * (11 - r) * .85; q.impulse(dx / (r + .1) * k, k * .7, dz / (r + .1) * k, q.px, q.py - .2, q.pz + .4); } } c.vy += 8.5; c.wx += (this.rng() - .5) * 9; c.wz += (this.rng() - .5) * 9; for (const w of c.wheels) if (this.rng() < .6 && !w.hidden) this.loseWheel(c, w); c.hp.engine = 0; c.fire = 1; this.wreck(d, 'blown up'); }
  revive(d) { const c = d.car; this.repair(c); d.out = false; d.health = 1; d.killer = null; c.wrecked = false; c.fire = 0; const s = this.track.ring(24); let best = s[0], bd = -1; for (const q of s) { let m = 1e9; for (const o of this.drivers) if (o !== d) m = Math.min(m, Math.hypot(o.car.px - q.x, o.car.pz - q.z)); if (m > bd) { bd = m; best = q; } } c.place(best.x, best.y + c.cg + .3, best.z, best.yaw + Math.PI); c.ghost = true; d.ghostT = 1.5; this.ev('respawn', { d }); this.ev('repair', { car: c }); }
  repair(c) { for (const k in c.hp) c.hp[k] = 1; for (const w of c.wheels) { w.lost = false; w.flat = false; w.hp = 1; w.bend = 0; w.camber = 0; } c.boxes.forEach((b, i) => Object.assign(b, c.base[i])); c.pts.set(c.pts0); c.power = 1; }
  // ---- lap tracking ----
  track_(d, dt) {
    const c = d.car, sp = this.track.sp; if (d.ghostT > 0) { d.ghostT -= dt; if (d.ghostT <= 0) { let clear = true; for (const o of this.world.cars) if (o !== c && Math.hypot(o.px - c.px, o.pz - c.pz) < (o.spec.len + c.spec.len) * .55) clear = false; if (clear) c.ghost = false; else d.ghostT = .1; } }
    if (d.net) d.ghostT = 0; const sp0 = c.speed; if (sp0 > d.top) d.top = sp0; if (c.fire && !d.out) { c.hp.engine -= dt * .012; this.health(c); }
    if (this.track.waterY != null && c.py < this.track.waterY + .3) { if (!d.sunk) { d.sunk = true; this.ev('splash', { car: c }); this.wreck(d, 'sunk'); } c.vx *= 1 - 2 * dt; c.vz *= 1 - 2 * dt; c.vy = Math.max(c.vy, -1.4); c.wx *= 1 - 2 * dt; c.wy *= 1 - 2 * dt; c.wz *= 1 - 2 * dt; if (c.py < this.track.waterY - 6) c.sleep = true; if (d.sunk && !d.out) d.sunk = false; }
    if (c.air > .35 && !d.out) d.air += dt; if (c.onGround > 1 && Math.abs(c.lat) > 4.5 && c.fwd > 6) d.drift += dt * Math.abs(c.lat);
    if (c.R[4] < .25 && sp0 < 2.5) d.flip += dt; else d.flip = 0;
    if (!sp || d.fin || d.net) { if (d.net && sp) { let bi = d.idx, bd = 1e9; for (let q = -12; q <= 18; q++) { const i = (d.idx + q + sp.n) % sp.n, e = (c.px - sp.x[i]) ** 2 + (c.pz - sp.z[i]) ** 2; if (e < bd) { bd = e; bi = i; } } d.idx = bd > 2500 ? ((d.prog % sp.n) + sp.n) % sp.n : bi; } return; }
    const n = sp.n; let bi = d.idx, bd = 1e9; for (let q = -8; q <= 14; q++) { const i = (d.idx + q + n) % n, dx = c.px - sp.x[i], dz = c.pz - sp.z[i], e = dx * dx + dz * dz; if (e < bd) { bd = e; bi = i; } }
    let dl = bi - d.idx; if (dl > n / 2) dl -= n; if (dl < -n / 2) dl += n; d.idx = bi; const before = d.prog; d.prog += dl; const dist = Math.sqrt(bd); d.dist = dist;
    const dot = (c.vx * sp.tx[bi] + c.vz * sp.tz[bi]); d.wrong = dot < -4 ? d.wrong + dt : 0; d.off = dist > sp.w[bi] / 2 + 22 ? d.off + dt : 0;
    if (!d.out && d.prog >= (d.lap + 1) * n && before < d.prog) { d.lap++; if (d.lap >= 1) { const t = this.time - d.lapStart; d.last = t; d.laps.push(t); const pb = d.best == null || t < d.best; if (pb) d.best = t; d.lapStart = this.time; this.ev('lap', { d, t, pb }); if (d.lap >= this.laps && this.mode !== 'elim' && this.mode !== 'trial') { d.fin = this.time; d.finPos = ++this.finishers; this.ev('finish', { d }); } } }
  }
  reset(d) { const r = this.reset_(d); if (r && d.van) this.follow(d); return r; }
  reset_(d) { const c = d.car, sp = this.track.sp; if (!sp || d.out || c.ghost) return false; let k = (d.idx + 1) % sp.n; while (this.track.deckAt && this.track.deckAt[k]) k = (k - 1 + sp.n) % sp.n; const o = this.track.line.off[k], x = sp.x[k] + sp.tz[k] * o, z = sp.z[k] - sp.tx[k] * o; if (this.track.zoneAt) { let g = 0; while (g++ < 60 && (this.inStunt(k))) k = (k - 1 + sp.n) % sp.n; const o2 = this.track.line.off[k]; const X = sp.x[k] + sp.tz[k] * o2, Z = sp.z[k] - sp.tx[k] * o2; c.place(X, this.track.terrain.height(X, Z) + c.cg + .25, Z, Math.atan2(sp.tx[k], sp.tz[k])); c.vx = sp.tx[k] * 14; c.vz = sp.tz[k] * 14; for (const w of c.wheels) w.omega = 14 / w.r; d.idx = k; const n = sp.n; d.prog = Math.floor((d.prog + n * 4) / n) * n - n * 4 + k - (k > ((d.prog % n) + n) % n + 40 ? n : 0); c.ghost = true; d.ghostT = 2; d.flip = 0; d.off = 0; d.resets++; this.ev('respawn', { d }); return true; } const y = Math.max(this.track.terrain.height(x, z), this.track.deckY && this.track.crossGuard(x, z) && k > 0 ? this.track.deckY(x, z) * (Math.abs(((k - this.track.bridge.c + sp.n * 1.5) % sp.n) - sp.n / 2) < 34 ? 1 : 0) : -99); c.place(x, y + c.cg + .25, z, Math.atan2(sp.tx[k], sp.tz[k])); c.vx = sp.tx[k] * 6; c.vz = sp.tz[k] * 6; c.ghost = true; d.ghostT = 2; d.flip = 0; d.off = 0; d.resets++; this.ev('respawn', { d }); return true; }
  rank() {
    const race = this.m.kind === 'race'; const key = d => race ? (d.fin ? 1e9 - d.fin : d.out ? -1e6 + d.outT : d.prog + (d.dist != null ? 0 : 0)) : this.respawns ? d.score : d.out ? d.outT - 1e6 : d.health * 100 + d.score * .01; for (const d of this.drivers) d.key = key(d);
    const o = this.order = this.drivers.slice().sort((a, b) => b.key - a.key); if (this.m.hunt && o.length > 1) { const p = this.drivers.filter(d => d.human); p.sort((a, b) => (a.lasted || 0) - (b.lasted || 0)); for (const d of p) { o.splice(o.indexOf(d), 1); const t = d.lasted || 0; o.splice(t >= HUNT[0] - .2 ? 0 : t >= HUNT[1] ? 1 : t >= HUNT[2] ? 2 : 3, 0, d); } } o.forEach((d, i) => { d.pos = i + 1; });
  }
  rules(dt) {
    for (let i = this.timers.length - 1; i >= 0; i--) if (this.time >= this.timers[i].t) { const f = this.timers[i].f; this.timers.splice(i, 1); f(); }
    const alive = this.drivers.filter(d => !d.out); if (this.m.kind === 'race') this.spare = clamp(3 - 6 * (this.drivers.length - alive.length) / this.drivers.length, .14, 3); // a race needs somebody left to win it
    for (const d of alive) {
      if (d.net) continue;
      if (d.ai && (d.flip > 2.5 || d.off > 3)) { if (this.track.sp) this.reset(d); else if (d.flip > 8) this.mode === 'scrap' ? this.wreck(d, 'flipped') : this.wreck(d, 'flipped'); }
      if (!d.ai && d.flip > 10 && !this.track.sp) this.wreck(d, 'flipped'); if (!d.ai && d.off > 5) this.reset(d);
      if ((this.mode === 'derby' || this.mode === 'teamderby') && this.time > 5) { this.clock = alive.length < 4 ? 40 : 25; d.hitClock -= dt; if (d.hitClock <= 0) this.wreck(d, 'counted out'); }
    }
    // tow abandoned wrecks off the racing line once nobody is looking
    if (this.track.sp && this.time > 10) for (const d of this.drivers) if (d.out && !d.towed && this.time - d.outT > 9) { const p = this.player.car, c = d.car, sp = this.track.sp; if ((Math.hypot(p.px - c.px, p.pz - c.pz) > 45 || this.player.out) && this.track.edgeAt(c.px, c.pz) < 1) { const k = d.idx, s = this.rng() < .5 ? 1 : -1; for (const q of [s, -s]) { const o = q * (sp.w[k] / 2 + 1.7), x = sp.x[k] + sp.tz[k] * o, z = sp.z[k] - sp.tx[k] * o; if (this.track.edgeAt(x, z) > 1 && !this.world.cars.some(q => q !== c && Math.hypot(q.px - x, q.pz - z) < 6)) { c.place(x, this.track.terrain.height(x, z) + c.cg + .2, z, Math.atan2(sp.tx[k], sp.tz[k])); break; } } d.towed = true; } }
    if (this.over) return;
    if (this.mode === 'elim' && !this.over) { this.elimT -= dt; if (this.elimT <= 0) { this.elimT = 20; const l = this.order.filter(d => !d.out).pop(); if (l && alive.length > 1 && !l.net) this.wreck(l, 'eliminated'); } if (alive.length <= 1) this.end(); return; }
    if (this.mode === 'bomb') { if (alive.length <= 1) return this.end(); if (!this.bomb || this.bomb.out) { this.bombGap = (this.bombGap ?? 2.5) - dt; if (this.bombGap <= 0) { this.bombGap = 2; this.bombT = Math.max(12, 24 - (this.drivers.length - alive.length) * .8); this.passBomb(alive[Math.floor(this.rng() * alive.length)], null); } } else { const b = Math.ceil(this.bombT); this.bombT -= dt; if (Math.ceil(this.bombT) !== b) this.ev('tick', { d: this.bomb, n: Math.ceil(this.bombT) }); if (this.bombT <= 0) { const d = this.bomb; this.bomb = null; this.blast(d); } } return; }
    if (this.mode === 'king') { const inn = alive.filter(d => !d.car.ghost && Math.hypot(d.car.px, d.car.pz) < this.kingR); this.holder = inn.length === 1 ? inn[0] : null; this.contested = inn.length > 1; if (this.holder) { this.holder.kt = (this.holder.kt || 0) + dt; if (this.holder.kt >= .5) { this.holder.kt = 0; this.holder.score += 5; } } if (this.time >= this.limit) return this.end(); return; }
    if (this.mode === 'hunt') { for (const d of this.drivers) if (d.human && !d.out) d.lasted = this.time; if (this.time >= this.limit || !this.drivers.some(d => d.human && !d.out)) this.end(); return; }
    if (this.mode === 'derby' || this.mode === 'teamderby') { this.rage = 1 + Math.max(0, this.time - 170) / 35; if (this.time > 330 && alive.length > 1) { this.lateT = (this.lateT || 0) + dt; if (this.lateT > 12) { this.lateT = 0; this.wreck(alive.reduce((a, b) => b.health < a.health ? b : a), 'counted out'); return; } } } // nobody gets to circle all night
    if (this.m.ball) { if (this.time >= this.limit && !(this.goalT > 0) && (this.goals[0] !== this.goals[1] || this.time > this.limit + 90)) this.end(); return; }
    if (this.mode === 'derby' && alive.length <= 1) return this.end();
    if (this.mode === 'teamderby' && new Set(alive.map(d => d.team)).size <= 1) return this.end();
    if (this.mode === 'scrap' && this.time >= this.limit) return this.end();
    if (this.mode === 'race' || this.mode === 'teamrace' || this.mode === 'tow') { const left = alive.filter(d => !d.fin); if (!left.length) return this.end(); if (this.finishers) { this.finT = (this.finT || 0) + dt; if (this.finT > Math.max(45, this.time * .24)) return this.end(); } }
  }
  end() { if (this.over) return; this.over = true; this.state = 'done'; this.rank(); this.ev('over', {}); }
  inStunt(k) { const T = this.track, n = T.sp.n, m = 26; for (const L of T.loops) { const a = (k - L.i0 + n) % n; if (a < 14 || a > n - m) return true; } if (T.jump) { const a = (k - T.jump.a + n) % n; if (a <= T.jump.b - T.jump.a + 2 || a > n - m - 6) return true; } return false; }
  settle() { // the player is done: estimate finishing times for whoever is still going round
    if (this.m.kind === 'race' && this.track.sp && this.mode !== 'elim') { const n = this.track.sp.n * this.laps; for (const d of this.drivers.filter(q => !q.out && !q.fin).sort((a, b) => b.prog - a.prog)) { const pace = Math.max(6, d.prog > 10 ? d.prog / Math.max(1, this.time) : 8); d.fin = Math.max(this.time + .1, ...this.drivers.map(q => q.fin || 0)) + .01; d.fin = Math.max(d.fin, this.time + (n - d.prog) / pace); d.finPos = ++this.finishers; } } else if (this.m.kind === 'arena' && !this.respawns) { let g = 0; while (!this.over && g++ < 120 * 90) { this.step(); this.events.length = 0; } } this.rank(); }
  results() { this.rank(); return this.order.map(d => ({ d, name: d.name, pos: d.pos, out: d.out, why: d.outWhy, fin: d.fin, best: d.best, lap: d.lap, score: d.score, wrecks: d.wrecks, hits: d.hits, health: Math.max(0, d.health), team: d.team, player: d.player, car: d.spec.name })); }
}

// the regulars: the same faces, cars painted the same way, all season
export const ROSTER = (() => { const R = rng(4242), F = R.shuffle(FIRST), Ls = R.shuffle(LAST), P = R.shuffle(PAINTS); return F.slice(0, 34).map((f, i) => ({ name: f + ' ' + Ls[i], seed: 1000 + i * 7919, a: P[i % P.length], aggr: R.range(-.32, .36), skill: R.range(-.045, .035) })); })();
// builds a field of AI rivals around the player
export function makeField(n, o = {}) {
  const R = rng(o.seed || (Math.random() * 1e9)), who = R.shuffle(ROSTER), out = [], pool = o.cars || CARS.filter(c => c.cls === (o.cls || 'C')).map(c => c.id), cols = [];
  for (let i = 0; i < n; i++) { const w = who[i % who.length], sk = clamp((o.skill ?? .92) + w.skill + R.range(-.012, .012), .6, 1.05); out.push({ spec: R.pick(pool), name: w.name, skill: sk, aggr: clamp((o.aggr ?? .5) + w.aggr, .05, 1), tune: { torque: o.power || 1, grip: o.grip || 1 }, armor: o.armor || 0, livery: { seed: w.seed, a: w.a, arm: [0, 2, 0, 1, 0, 3, 0, 1, 2, 0][(w.seed + i) % 10] }, team: o.team ? i % 2 : 0 }); }
  return out;
}
