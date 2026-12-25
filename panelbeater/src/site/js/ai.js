// Computer drivers. Racers follow the racing line and misbehave; derby drivers hunt.
import { SURF_BY_ID, G, loopAt } from './physics.js';
import { danger } from './hazard.js';
import { clamp, lerp, sat, smooth, wrapPi, TAU } from './util.js';
const V = [0, 0, 0];
const edge0 = (sim, c) => sim.track.edgeAt(c.px + c.vx * .9, c.pz + c.vz * .9);
export class AI {
  constructor(d, sim) { this.d = d; this.sim = sim; const R = sim.rng; this.R = R; this.off = 0; this.offT = 0; this.stuck = 0; this.rev = 0; this.revS = 0; this.t = R() * .1; this.gr = {}; this.wob = R() * 9; this.state = 'charge'; this.st = 0; this.target = null; this.revStyle = R() < .38; this.lane = R.range(-1, 1); this.react = R.range(0, .35); this.fail = 0; this.thr = 0; this.brk = 0; this.str = 0; this.near = []; if (sim.track.sp) this.profile(); }
  grudge(o, dv) { this.gr[o.i] = (this.gr[o.i] || 0) + dv * (.3 + this.d.aggr); }
  profile() { // how fast this car can take each bit of the line
    const { sp, line } = this.sim.track, n = sp.n, c = this.d.car, v = this.v = new Float32Array(n), wet = this.sim.world.wet, vm = 75, gk = this.sim.gk || 1, bk = gk * (this.sim.opt.rule === 'ice' ? .5 : 1); for (let i = 0; i < n; i++) { const S = SURF_BY_ID[sp.s[i]], mu = S.mu * gk * c.grip * (c.spec.grip || 1) * (1 - wet * .22) * .92, bank = -sp.tb[i] * Math.sign(line.k[i]) * -1, k = Math.max(Math.abs(line.k[i]), .0012); v[i] = Math.min(vm, Math.sqrt((mu + Math.max(0, bank) * 1.0) * G / k)); }
    for (let q = 0; q < 2; q++) for (let i = n - 1; i >= 0; i--) { const j = (i + 1) % n, mu = SURF_BY_ID[sp.s[i]].mu * bk * (1 - wet * .22); v[i] = Math.min(v[i], Math.sqrt(v[j] * v[j] + 2 * mu * G * .55 * sp.ds)); }
    const tz = this.sim.track.zones; if (tz) for (const z of tz) for (let i = z.a; i <= z.b; i++) { const k = (i + n) % n; v[k] = clamp(v[k], z.v0, z.v1); }
    // do not fly too far off crests
    for (let i = 0; i < n; i++) { const a = sp.y[(i + n - 4) % n], b = sp.y[i], e = sp.y[(i + 4) % n], cv = (a + e - 2 * b) / (16 * sp.ds * sp.ds); if (cv < -.004) v[i] = Math.min(v[i], Math.sqrt(G / -cv) * 1.55); }
  }
  drive(dt, run) {
    const c = this.d.car; if (!run) return; this.t -= dt;
    if (this.sim.time < this.react + (this.sim.m.hunt && !this.d.human ? 3 : 0)) { c.throttle = 0; return; }
    if (this.t <= 0) { this.t = .045; this.sim.track.sp ? this.race(.045) : this.sim.ball ? this.football(.045) : this.derby(.045); }
    c.throttle += (this.thr - c.throttle) * Math.min(1, dt * 12); c.brake += (this.brk - c.brake) * Math.min(1, dt * 16); if (c.brake < .02) c.brake = 0; if (c.throttle < .02) c.throttle = 0; c.steerIn += (this.str - c.steerIn) * Math.min(1, dt * 14);
  }
  aim(x, z, rev) { const c = this.d.car, dx = x - c.px, dz = z - c.pz, h = Math.atan2(c.R[6], c.R[8]) + (rev ? Math.PI : 0); return wrapPi(Math.atan2(dx, dz) - h); }
  race(dt) {
    const { sim, d } = this, c = d.car, { sp, line } = sim.track, n = sp.n, v = Math.max(0, c.fwd), i = d.idx;
    if (d.fin) { this.cool = true; }
    // unstick
    if (this.rev > 0) { this.rev -= dt; this.thr = 0; this.brk = 1; this.str = this.revS; if (this.rev <= 0) { this.stuck = -1; } return; }
    if (c.speed < 1.6 && !d.fin && sim.time > 3) this.stuck += dt; else { this.stuck = Math.max(0, this.stuck - dt * 2); if (c.speed > 9) this.fail = 0; }
    if (c.speed < 3 && !d.fin && sim.time > 4) this.crawl = (this.crawl || 0) + dt; else this.crawl = Math.max(0, (this.crawl || 0) - dt * 2); if (this.crawl > 6.5) { if (sim.reset(d)) { this.crawl = 0; this.stuck = 0; } return; }
    if (this.stuck > 1.1) { this.fail++; if (this.fail > 2) { if (sim.reset(d)) this.fail = 0; this.stuck = 0; return; } const h = this.aim(sp.x[(i + 8) % n], sp.z[(i + 8) % n]); this.rev = .9 + this.R() * .8; this.revS = h > 0 ? -1 : 1; this.stuck = 0; return; }
    if (d.wrong > 5 && c.speed < 14) { sim.reset(d); return; }
    if (c.looping > 0 && sim.track.loops) { const q = loopAt(sim.track.loops, c); if (q && (q.h > 1.2 || q.a > -1)) { this.thr = 1; this.brk = 0; this.str = 0; this.stuck = 0; return; } }
    const zone = sim.track.zoneAt && (sim.track.zoneAt(i) || sim.track.zoneAt((i + 6) % n));
    const look = 4 + v * .52, li = (i + Math.max(2, Math.round(look / sp.ds))) % n; let pace = d.skill * (this.cool ? .55 : 1);
    // traffic
    let want = 0, slow = 1; const lat0 = (c.px - sp.x[i]) * sp.tz[i] - (c.pz - sp.z[i]) * sp.tx[i]; let hunt = null;
    for (const o of sim.drivers) {
      if (o === d || o.car.ghost) continue; const e = o.car, dx = e.px - c.px, dz = e.pz - c.pz, r2 = dx * dx + dz * dz; if (r2 > 900) continue; const R = c.R, f = dx * R[6] + dz * R[8], l = dx * R[0] + dz * R[2]; if (f < -4 || f > 28) continue; const clos = v - (e.vx * R[6] + e.vz * R[8]), wide = (c.spec.wid + e.spec.wid) / 2 + .5;
      if (f > 1 && f < 5 + clos * 1.3 && clos > .5 && Math.abs(l) < wide + .6) { const g = (this.gr[o.i] || 0) + d.aggr * 6; if (!o.out && g > 5.5 && f < 14 && (!sim.m.team || o.team !== d.team) && !d.fin) { hunt = [o, f, l]; } else { const room = sp.w[i] / 2 - 1.4, ol = lat0 + l, s = ol > 0 ? -1 : 1; want += s * (wide + 1.2 - Math.abs(l) * .3) * (o.out ? 1.6 : 1); if (f < 9 && clos > 6 && Math.abs(l) < wide * .7) slow = .7; } }
      else if (Math.abs(f) < 4.5 && Math.abs(l) < wide + .7) { const g = (this.gr[o.i] || 0) * .5 + d.aggr * 4; if (g > 3.4 && this.R() < .5 && !d.fin && (!sim.m.team || o.team !== d.team)) want += Math.sign(l) * 1.6; else want -= Math.sign(l) * .9; }
    }
    if (d.aggr < .85 && v > 6) for (const o of sim.drivers) { // crossing traffic
      if (o === d || o.car.ghost) continue; const e = o.car, dx = e.px - c.px, dz = e.pz - c.pz; if (dx * dx + dz * dz > 1300) continue; const ev = Math.hypot(e.vx, e.vz); if (ev < 5 || (e.vx * c.vx + e.vz * c.vz) / (ev * c.speed) > .55) continue; const rx = e.vx - c.vx, rz = e.vz - c.vz, t = clamp(-(dx * rx + dz * rz) / (rx * rx + rz * rz + .1), 0, 1.6), m = Math.hypot(dx + rx * t, dz + rz * t); if (t > .15 && m < 3.4) { const mine = Math.hypot(dx + e.vx * t, dz + e.vz * t); if ((o.prog > d.prog || mine > 12) && v > 9) slow = Math.min(slow, .62); else want += (dx * c.R[0] + dz * c.R[2] > 0 ? -1 : 1) * 2; } }
    let keep = null; for (const h of sim.hazards) if (h.h.type === 'arm' && h.h.k != null) { const hk = h.h.k, near = ((hk - i + n) % n) * sp.ds; if (near < 50 || near > n * sp.ds - 17) keep = -(Math.sign(sp.k[hk]) || 1) * (sp.w[hk] / 2 - 2.5); } // go round the outside of the sweeper
    if (sim.hazards.length && (d.i * 7 + d.lap * 3) % 5) for (const h of sim.hazards) { // time the windmill
      if (h.h.k == null || h.h.type === 'arm') continue; const near = ((h.h.k - i + n) % n) * sp.ds; if (near > 48 || near < 2) continue; const hk = h.h.k, of = clamp(line.off[hk] + this.off, -sp.w[hk] / 2 + 1.6, sp.w[hk] / 2 - 1.6), x = sp.x[hk] + sp.tz[hk] * of, z = sp.z[hk] - sp.tx[hk] * of, t = near / Math.max(v, 5), bad = k => danger(h, sim.clock0 + t * k, x, z) || danger(h, sim.clock0 + t * k + .22, x, z); if (bad(1)) { if (!bad(1.35)) slow = Math.min(slow, .74); else if (!bad(1.8)) slow = Math.min(slow, .55); else want += (of > 0 ? 1 : -1) * 3; } }
    this.offT -= dt; if (this.offT < 0) { this.offT = 1.5 + this.R() * 3; this.lane = this.R.range(-1, 1); }
    this.off += (clamp(want, -4.5, 4.5) - this.off) * Math.min(1, dt * 5);
    const rm = Math.max(.5, sp.w[li] / 2 - 1.7); if (zone) { want = 0; this.off *= .8; slow = 1; hunt = null; } let o = zone ? zone.lane + (zone.lane ? 0 : clamp(lat0, -3, 3)) : clamp(line.off[li] + this.off + this.lane * .7 * (1 - Math.min(1, Math.abs(sp.k[li]) * 40)), -rm, rm), tx = sp.x[li] + sp.tz[li] * o, tz = sp.z[li] - sp.tx[li] * o;
    if (keep != null) { hunt = null; const q = keep + clamp(want, -1, 1) * .6; tx = sp.x[li] + sp.tz[li] * q; tz = sp.z[li] - sp.tx[li] * q; }
    if (hunt) { const e = hunt[0].car, s = hunt[2] > 0 ? 1 : -1, off = hunt[1] > 7 ? 0 : -.5 * s, k = .55; tx = lerp(tx, e.px + e.vx * .15 + c.R[0] * off, k); tz = lerp(tz, e.pz + e.vz * .15 + c.R[2] * off, k); pace *= 1.06; }
    const a = this.aim(tx, tz), lim = c.steerLim || .5; this.wob += dt; const mist = (1.02 - d.skill) * .35 * Math.sin(this.wob * 1.7 + d.i); this.str = clamp((a * 1.15 + mist * .1) / lim, -1, 1);
    // speed: smallest limit over the next stretch
    let vt = 99; for (let q = 0; q < 5; q++) vt = Math.min(vt, this.v[(i + q) % n]); vt *= zone ? 1 : pace * slow; if (Math.abs(lat0) > sp.w[i] / 2 + 1) vt = Math.min(vt, 17); if (Math.abs(a) > .7) vt = Math.min(vt, 8);
    // gentle catch-up so packs stay together
    const p = sim.player; let boost = 1; if (p && p !== d && !p.fin && !p.out && sim.opt.catchup !== 0) { const gap = (p.prog - d.prog) * sp.ds; boost = clamp(1 + gap / 260 * .12, .86, 1.1); vt *= clamp(1 + gap / 260 * (gap < 0 ? .08 : .05), .88, 1.045); } c.boostK = boost; c.power = (.45 + .55 * sat(c.hp.engine / .75)) * boost;
    const e = vt - v; this.thr = e > 0 ? clamp(.35 + e * .35, 0, 1) : 0; this.brk = e < -1.2 ? clamp(-e * .22, .1, 1) : 0; const sl = Math.abs(c.lat) / (v + 3); if (sl > .32) this.thr *= .55; let spin = 0; for (const w of c.wheels) if (w.drive && w.ground && !w.lost) spin = Math.max(spin, w.slip); if (spin > 1.15 && v > 2.5) this.thr *= clamp(2.1 - spin * .95, .22, 1); // feather it if (c.gear < 0 && this.thr > 0) this.brk = 0;
  }
  football(dt) {
    const { sim, d } = this, c = d.car, b = sim.ball, s = d.team ? -1 : 1, v = c.fwd, r0 = Math.hypot(b.px - c.px, b.pz - c.pz); if (sim.goalT > 0) { this.go(0, false, v); this.str = .4; return; }
    if (this.rev > 0) { this.rev -= dt; this.go(1, true, v); this.str = this.revS; return; } if (c.speed < 1) this.stuck += dt; else this.stuck = Math.max(0, this.stuck - dt * 2); if (this.stuck > .9) { this.stuck = 0; this.rev = .7 + this.R() * .6; this.revS = this.R() < .5 ? -1 : 1; return; }
    const t = Math.min(1.1, r0 / Math.max(11, Math.abs(v) + 6)) * d.skill, bx = clamp(b.px + b.vx * t, -sim.gx, sim.gx), bz = b.pz + b.vz * t, gx = s * (sim.gx + 1), mates = sim.drivers.filter(o => o.team === d.team && !o.out), rank = mates.filter(o => Math.hypot(b.px - o.car.px, b.pz - o.car.pz) < r0).length, keeper = mates.length > 1 && mates[mates.length - 1] === d;
    let tx, tz, k = 1; const wob = Math.sin(this.wob += dt) * 1.2;
    if (keeper && r0 > 17 && s * b.px > -sim.gx * .5) { tx = -s * (sim.gx - 5); tz = clamp(bz * .35, -5.5, 5.5); if (Math.hypot(tx - c.px, tz - c.pz) < 4) { this.go(0, false, v); this.brk = c.speed > 1 ? .6 : 0; this.str = 0; return; } k = .75; }
    else if (rank > 1 && r0 > 9) { tx = bx - s * (9 + rank * 4); tz = bz * .5 + (d.i % 3 - 1) * 9; k = .8; } // hang back for the rebound
    else { let ux = gx - bx, uz = -bz * 1.0 + wob; const l = Math.hypot(ux, uz) || 1; ux /= l; uz /= l; const ax = c.px - bx, az = c.pz - bz, al = ax * ux + az * uz, la = ax * -uz + az * ux; if (al > -1.2) { const q = la >= 0 ? 1 : -1; tx = bx - ux * 5.5 + -uz * q * 5.2; tz = bz - uz * 5.5 + ux * q * 5.2; } else if (Math.abs(la) > 2.6 && al > -9) { tx = bx - ux * 5; tz = bz - uz * 5; } else { tx = bx - ux * .9; tz = bz - uz * .9; } }
    const lim = sim.track.def.arena, q = Math.hypot(tx / (lim.r - 3), tz / (lim.rz - 3)); if (q > 1) { tx /= q; tz /= q; } const a = this.aim(tx, tz), back = Math.abs(a) > 2.2 && Math.hypot(tx - c.px, tz - c.pz) < 13; this.steerTo(back ? this.aim(tx, tz, true) : a, back); this.go(Math.abs(a) > 1 && !back && Math.abs(v) > 9 ? .35 : k, back, v);
  }
  pick() {
    const { sim, d } = this, c = d.car; if (sim.m.hunt && !d.human) { let b = null, m = 1e9; for (const o of sim.drivers) if (o.human && !o.out) { const r = Math.hypot(o.car.px - c.px, o.car.pz - c.pz); if (r < m) { m = r; b = o; } } return b; } let best = null, bs = 1e9; for (const o of sim.drivers) { if (o === d || o.out || o.car.ghost || (sim.m.team && o.team === d.team)) continue; const r = Math.hypot(o.car.px - c.px, o.car.pz - c.pz), a = Math.min(Math.abs(this.aim(o.car.px, o.car.pz)), Math.abs(this.aim(o.car.px, o.car.pz, true)) + .2); let s = Math.abs(r - (this.d.hitClock < 13 ? 3 : 13)) + a * 5 - (1 - o.health) * 9 - Math.min(14, this.gr[o.i] || 0) + (o.car.speed < 1.5 ? -4 : 0) + this.R() * 14 + (o.player ? (sim.opt.pickOn || 0) * -10 : 0); let hunted = 0; for (const q of sim.drivers) if (q !== d && q.ai && q.ai.target === o) hunted++; s += hunted * 5; if (s < bs) { bs = s; best = o; } } return best;
  }
  steerTo(a, rev) { this.str = clamp(a * 2.4, -1, 1) * (rev ? -1 : 1); }
  go(k, rev, v) { // k 0..1 in the chosen direction
    if (rev) { this.brk = k; this.thr = 0; if (v > 1.5) this.brk = 1; if (!k) this.thr = v < -5 ? .5 : 0; } else { this.thr = k; this.brk = 0; if (v < -1.5) this.thr = 1; if (!k) this.brk = v > 5 ? .5 : 0; }
  }
  open() { // the emptiest reachable bit of the ring, for a run-up
    const { sim, d } = this, c = d.car, A = sim.track.def.arena; let best = null, bs = -1e9;
    for (let q = 0; q < 10; q++) { const a = q / 10 * TAU + this.wob, x = Math.cos(a) * A.r * .72, z = Math.sin(a) * A.rz * .72; let m = 30; for (const o of sim.drivers) if (o !== d) m = Math.min(m, Math.hypot(o.car.px - x, o.car.pz - z)); const f = Math.abs(this.aim(x, z)), turn = Math.min(f, Math.PI - f), r = Math.hypot(x - c.px, z - c.pz); const s = m * 1.2 - turn * 9 - Math.abs(r - 16) * .5 + this.R() * 4; if (s > bs) { bs = s; best = [x, z, f > 1.57]; } } return best;
  }
  derby(dt) {
    const { sim, d } = this, c = d.car, A = sim.track.def.arena, slab = A.slab; this.st -= dt; this.wob += dt * .3; const v = c.fwd, ds = c.speed, tired = c.hp.engine < .55 || c.hp.front < .35;
    if (ds < .9) this.stuck += dt; else this.stuck = Math.max(0, this.stuck - dt * 3);
    if (!this.target || this.target.out) { this.target = this.pick(); this.state = 'charge'; this.end = null; this.st = 7; }
    if (sim.mode === 'bomb' && sim.bomb && !d.out) { const B = sim.bomb; if (B !== d) { const bx = B.car.px, bz = B.car.pz, bd = Math.hypot(bx - c.px, bz - c.pz); this.fl = (this.fl || 0) - dt; if (this.fl <= 0 || !this.run) { this.fl = 1.1; let bs = -1e9; for (let q = 0; q < 10; q++) { const a = q * .628, x = Math.cos(a) * A.r * .74, z = Math.sin(a) * A.rz * .74, f = Math.abs(this.aim(x, z)), s = Math.hypot(x - bx, z - bz) * 1.3 - Math.min(f, Math.PI - f) * 7 - Math.hypot(x - c.px, z - c.pz) * .25 + this.R() * 5; if (s > bs) { bs = s; this.run = [x, z]; } } } const [x, z] = this.run, rev = Math.abs(this.aim(x, z)) > 1.9; this.steerTo(this.aim(x, z, rev), rev); this.go(bd < 26 ? 1 : .55, rev, v); if (this.stuck > 1) { this.run = null; this.stuck = 0; } if (!(slab && edge0(sim, c) > -4.5)) return; } else { let best = null, bs = 1e9; for (const o of sim.drivers) if (o !== d && !o.out && !o.car.ghost && !(o === sim.lastFrom && sim.time - sim.bombAt < 1.5)) { const r = Math.hypot(o.car.px - c.px, o.car.pz - c.pz) + Math.min(Math.abs(this.aim(o.car.px, o.car.pz)), Math.abs(this.aim(o.car.px, o.car.pz, true))) * 4; if (r < bs) { bs = r; best = o; } } if (best) { this.target = best; this.state = 'charge'; this.st = 3; if (this.stuck > 1) { this.end = this.end ? 0 : 1; this.stuck = 0; } } } }
    if (sim.mode === 'king') { const r = Math.hypot(c.px, c.pz); if (sim.holder === d) { this.go(0, false, v); this.brk = c.speed > 1 ? .6 : 0; this.str = 0; return; } if (r > sim.kingR * .75 && (!this.target || this.wob * 3 % 5 < 3.2)) { const rev = Math.abs(this.aim(0, 0)) > 1.9; this.steerTo(this.aim(0, 0, rev), rev); this.go(1, rev, v); if (this.stuck > 1.2) { this.stuck = -1; this.state = 'roam'; this.spot = [...this.open()]; this.st = 1.4; } else if (this.state !== 'roam') return; } if (sim.holder) this.target = sim.holder; }
    const T = this.target; if (!T) { this.go(0, false, v); this.brk = .5; this.str = 0; return; }
    const e = T.car, r = Math.hypot(e.px - c.px, e.pz - c.pz), k = slab ? .9 : .5, edge = sim.track.edgeAt(c.px + c.vx * k, c.pz + c.vz * k);
    if (slab && edge > -4.5) { const rv = Math.abs(this.aim(0, 0)) > 1.7; this.steerTo(this.aim(0, 0, rv), rv); this.go(ds > 6 ? 0 : 1, rv, v); if (ds > 7) { this.brk = v > 0 ? 1 : 0; this.thr = v < 0 ? 1 : 0; } return; }
    const panic = sim.mode !== 'scrap' && d.hitClock < 13; const gap = () => { const o = this.open(); this.spot = o; this.state = 'roam'; this.st = panic ? .7 : 1.6 + this.R() * 1.5; this.stuck = -.6; };
    if (this.state === 'charge') {
      if (this.end == null) { const a0 = Math.abs(this.aim(e.px, e.pz)); this.end = tired ? (a0 > .6 || r > 10 ? 1 : 0) : a0 > 1.75 || (this.revStyle && a0 > .8) ? 1 : 0; }
      const rev = !!this.end, lead = clamp(r / Math.max(8, ds + 4), 0, 1.1), a = this.aim(e.px + e.vx * lead, e.pz + e.vz * lead, rev); this.steerTo(a, rev); let go = 1; if (Math.abs(a) > 1.2 && r < 9) go = .5; if (Math.abs(a) > .9 && ds > 10) go = 0; this.go(go, rev, v);
      const hit = sim.time - d.lastHitT < .3 && r < 6; if (hit && this.R() < .5 || this.stuck > 1.0 || this.st < 0) { if (panic) { const o = this.pick(); if (o) this.target = o; } if (this.R() < .45) this.target = this.pick(); this.end = null; gap(); }
    } else { // roam: get clear, then turn and charge
      const [x, z, rev] = this.spot, a = this.aim(x, z, rev), q = Math.hypot(x - c.px, z - c.pz); this.steerTo(a, rev); this.go(1, rev, v);
      if (this.stuck > .9) { this.spot = [x, z, !rev]; this.stuck = -.8; }
      if (q < 6 || this.st < 0) { this.state = 'charge'; this.st = 7; this.end = null; if (this.R() < .5 || T.out) this.target = this.pick(); }
    }
  }
}
