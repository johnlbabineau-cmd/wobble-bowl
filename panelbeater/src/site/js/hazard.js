// Big things that move on a timetable and do not stop for traffic. Positions depend only on the clock, so replays and online games agree.
import { Body } from './physics.js';
const TAU = Math.PI * 2;
const SHAPE = { ball: () => [{ hx: 1.02, hy: 1.02, hz: 1.02 }], arm: h => [{ hx: h.len / 2, hy: .3, hz: .3 }], mill: h => [{ hx: .6, hy: h.len, hz: .16 }, { hx: h.len, hy: .6, hz: .16 }] };
export function placeHazards(tr) { // turns "at 30% of the lap" into coordinates
  const sp = tr.sp, out = tr.hz = []; for (const q of tr.def.hazards || []) { const h = { ...q }; if (h.at != null) { const n = sp.n, k = h.k = Math.round((sp.reversed ? 1 - h.at : h.at) * n) % n, s = Math.sign(sp.k[k]) || 1, o = h.type === 'arm' ? (sp.w[k] / 2 + 2.4) * s : 0; h.w = sp.w[k]; h.x = sp.x[k] + sp.tz[k] * o; h.z = sp.z[k] - sp.tx[k] * o; h.yaw = Math.atan2(sp.tx[k], sp.tz[k]); h.dir = h.yaw + Math.PI / 2; h.g0 = sp.y[k]; } h.ph ||= 0; out.push(h); } return out;
}
export function makeHazards(tr) {
  return (tr.hz || []).map(h => { const b = new Body({ boxes: SHAPE[h.type](h), kind: 'wall', mat: 'armco', mu: .3, rest: .25 }); b.kin = true; b.wtype = h.type; b.h = h; h.g = h.at != null ? h.g0 : tr.terrain.height(h.x, h.z); pose(b, 0); return b; });
}
export function pose(b, t) { // where it is at time t, and how fast it is going
  const h = b.h; if (h.type === 'ball') { const w = TAU / h.T, a = h.amp * Math.sin(t * w + h.ph), da = h.amp * w * Math.cos(t * w + h.ph), sx = Math.sin(h.dir), sz = Math.cos(h.dir), L = h.L; b.a = a; b.px = h.x + sx * Math.sin(a) * L; b.pz = h.z + sz * Math.sin(a) * L; b.py = h.g + h.H - Math.cos(a) * L; b.vx = sx * Math.cos(a) * L * da; b.vz = sz * Math.cos(a) * L * da; b.vy = Math.sin(a) * L * da; b.setYaw(h.dir); }
  else if (h.type === 'mill') { const a = b.a = h.ph + t * h.spin, c = Math.cos(a), s = Math.sin(a), fx = Math.sin(h.yaw), fz = Math.cos(h.yaw), lx = fz, lz = -fx; b.px = h.x; b.py = h.g + h.H; b.pz = h.z; b.setBasis(c * lx, s, c * lz, -s * lx, c, -s * lz, fx, 0, fz); b.wx = fx * h.spin; b.wz = fz * h.spin; }
  else { b.px = h.x; b.pz = h.z; b.py = h.g + h.y; b.a = h.ph + t * h.spin; b.wy = h.spin; b.setYaw(b.a); }
}
export function danger(b, t, x, z) { // would a car at x,z be hit at time t?
  const h = b.h; if (h.type === 'ball') { const a = h.amp * Math.sin(t * TAU / h.T + h.ph), q = Math.sin(a) * h.L; return h.H - Math.cos(a) * h.L < 2.7 && Math.hypot(h.x + Math.sin(h.dir) * q - x, h.z + Math.cos(h.dir) * q - z) < 2.9; }
  if (h.type === 'mill') { const l = (x - h.x) * Math.cos(h.yaw) - (z - h.z) * Math.sin(h.yaw), a = h.ph + t * h.spin; for (let i = 0; i < 4; i++) { const q = a + i * Math.PI / 2; if (h.H + h.len * -Math.cos(q) < 1.8 && Math.abs(l - h.len * Math.sin(q)) < 2.2) return true; } return false; }
  const a = h.ph + t * h.spin, dx = x - h.x, dz = z - h.z, u = Math.abs(dx * Math.cos(a) - dz * Math.sin(a)), v = Math.abs(dx * Math.sin(a) + dz * Math.cos(a)); return u < h.len / 2 + 1 && v < 2.4;
}
