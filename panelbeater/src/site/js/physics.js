// Rigid body physics: boxes, terrain, triangle pieces (ramps, loops, bridges) and raycast-wheel cars.
// Local car frame: +Z forward, +Y up, +X left. No rendering code in here, so races can be simulated without a screen.
import { clamp, lerp, sat, smooth, sign } from './util.js';

export const G = 9.81;

// Surfaces: grip, how much grip remains when sliding, peak slip (radians-ish), rolling drag
export const SURF = {
  tarmac: { id: 0, mu: 1.05, tail: .80, peak: .13, drag: .010, dust: 0, name: 'tarmac' },
  dirt:   { id: 1, mu: .80, tail: .86, peak: .22, drag: .018, dust: 1, name: 'dirt' },
  gravel: { id: 2, mu: .74, tail: .86, peak: .26, drag: .028, dust: .9, name: 'gravel' },
  grass:  { id: 3, mu: .62, tail: .84, peak: .22, drag: .034, dust: .35, name: 'grass' },
  mud:    { id: 4, mu: .62, tail: .90, peak: .30, drag: .034, dust: .5, name: 'mud' },
  sand:   { id: 5, mu: .60, tail: .90, peak: .34, drag: .075, dust: 1, name: 'sand' },
  snow:   { id: 6, mu: .46, tail: .88, peak: .24, drag: .026, dust: .8, name: 'snow' },
  ice:    { id: 7, mu: .27, tail: .86, peak: .18, drag: .008, dust: .1, name: 'ice' },
  metal:  { id: 8, mu: .95, tail: .80, peak: .14, drag: .010, dust: 0, name: 'metal' },
  concrete:{ id: 9, mu: 1.0, tail: .80, peak: .13, drag: .010, dust: .1, name: 'concrete' },
};
export const SURF_BY_ID = Object.values(SURF).sort((a, b) => a.id - b.id);

let bodyId = 1;
export class Body {
  constructor(o = {}) {
    this.id = bodyId++;
    this.px = o.x || 0; this.py = o.y || 0; this.pz = o.z || 0;
    this.qx = 0; this.qy = 0; this.qz = 0; this.qw = 1;
    this.vx = 0; this.vy = 0; this.vz = 0; this.wx = 0; this.wy = 0; this.wz = 0;
    this.R = new Float64Array(9); this.R[0] = this.R[4] = this.R[8] = 1; // columns = local axes
    this.I = new Float64Array(6); // world inverse inertia xx,xy,xz,yy,yz,zz
    this.boxes = o.boxes || [];
    this.mass = o.mass || 0; this.im = this.mass ? 1 / this.mass : 0;
    this.iix = this.iiy = this.iiz = 0;
    this.kind = o.kind || 'static'; this.mat = o.mat || 'concrete'; this.mu = o.mu ?? .45; this.rest = o.rest ?? .1;
    this.radius = 0; this.sleep = false; this.still = 0; this.tag = o.tag || null; this.dead = false;
    this.fx = this.fy = this.fz = this.tx = this.ty = this.tz = 0;
    if (o.yaw) this.setYaw(o.yaw);
    if (this.boxes.length) this.finishShape();
    this.updateRot();
  }
  finishShape(ihx, ihy, ihz) {
    let r = 0;
    for (const b of this.boxes) r = Math.max(r, Math.hypot(Math.abs(b.cx || 0) + b.hx, Math.abs(b.cy || 0) + b.hy, Math.abs(b.cz || 0) + b.hz));
    this.radius = r;
    if (this.mass) {
      const b = this.boxes[0], hx = ihx || b.hx, hy = ihy || b.hy, hz = ihz || b.hz, k = this.mass / 3;
      this.iix = 1 / (k * (hy * hy + hz * hz)); this.iiy = 1 / (k * (hx * hx + hz * hz)); this.iiz = 1 / (k * (hx * hx + hy * hy));
    }
  }
  setYaw(y) { this.qx = 0; this.qz = 0; this.qy = Math.sin(y / 2); this.qw = Math.cos(y / 2); this.updateRot(); }
  setBasis(rx, ry, rz, ux, uy, uz, fx, fy, fz) { // columns left(X), up(Y), forward(Z)
    const m00 = rx, m10 = ry, m20 = rz, m01 = ux, m11 = uy, m21 = uz, m02 = fx, m12 = fy, m22 = fz, t = m00 + m11 + m22; let s;
    if (t > 0) { s = .5 / Math.sqrt(t + 1); this.qw = .25 / s; this.qx = (m21 - m12) * s; this.qy = (m02 - m20) * s; this.qz = (m10 - m01) * s; }
    else if (m00 > m11 && m00 > m22) { s = 2 * Math.sqrt(1 + m00 - m11 - m22); this.qw = (m21 - m12) / s; this.qx = .25 * s; this.qy = (m01 + m10) / s; this.qz = (m02 + m20) / s; }
    else if (m11 > m22) { s = 2 * Math.sqrt(1 + m11 - m00 - m22); this.qw = (m02 - m20) / s; this.qx = (m01 + m10) / s; this.qy = .25 * s; this.qz = (m12 + m21) / s; }
    else { s = 2 * Math.sqrt(1 + m22 - m00 - m11); this.qw = (m10 - m01) / s; this.qx = (m02 + m20) / s; this.qy = (m12 + m21) / s; this.qz = .25 * s; }
    this.updateRot();
  }
  updateRot() {
    let { qx: x, qy: y, qz: z, qw: w } = this; const n = 1 / Math.hypot(x, y, z, w); x *= n; y *= n; z *= n; w *= n; this.qx = x; this.qy = y; this.qz = z; this.qw = w;
    const R = this.R;
    R[0] = 1 - 2 * (y * y + z * z); R[3] = 2 * (x * y - w * z); R[6] = 2 * (x * z + w * y);
    R[1] = 2 * (x * y + w * z); R[4] = 1 - 2 * (x * x + z * z); R[7] = 2 * (y * z - w * x);
    R[2] = 2 * (x * z - w * y); R[5] = 2 * (y * z + w * x); R[8] = 1 - 2 * (x * x + y * y);
    if (this.im) {
      const a = this.iix, b = this.iiy, c = this.iiz, I = this.I;
      I[0] = a * R[0] * R[0] + b * R[3] * R[3] + c * R[6] * R[6];
      I[1] = a * R[0] * R[1] + b * R[3] * R[4] + c * R[6] * R[7];
      I[2] = a * R[0] * R[2] + b * R[3] * R[5] + c * R[6] * R[8];
      I[3] = a * R[1] * R[1] + b * R[4] * R[4] + c * R[7] * R[7];
      I[4] = a * R[1] * R[2] + b * R[4] * R[5] + c * R[7] * R[8];
      I[5] = a * R[2] * R[2] + b * R[5] * R[5] + c * R[8] * R[8];
    }
  }
  force(fx, fy, fz, x, y, z) { // at world point
    this.fx += fx; this.fy += fy; this.fz += fz; const rx = x - this.px, ry = y - this.py, rz = z - this.pz;
    this.tx += ry * fz - rz * fy; this.ty += rz * fx - rx * fz; this.tz += rx * fy - ry * fx;
  }
  impulse(jx, jy, jz, x, y, z) {
    if (!this.im) return; this.wake();
    this.vx += jx * this.im; this.vy += jy * this.im; this.vz += jz * this.im;
    const rx = x - this.px, ry = y - this.py, rz = z - this.pz, tx = ry * jz - rz * jy, ty = rz * jx - rx * jz, tz = rx * jy - ry * jx, I = this.I;
    this.wx += I[0] * tx + I[1] * ty + I[2] * tz; this.wy += I[1] * tx + I[3] * ty + I[4] * tz; this.wz += I[2] * tx + I[4] * ty + I[5] * tz;
  }
  dirWorld(x, y, z, o) { const R = this.R; o.x = R[0] * x + R[3] * y + R[6] * z; o.y = R[1] * x + R[4] * y + R[7] * z; o.z = R[2] * x + R[5] * y + R[8] * z; return o; }
  wake() { this.sleep = false; this.still = 0; }
  integrateV(dt) {
    if (!this.im || this.sleep) return;
    this.vx += this.fx * this.im * dt; this.vy += (this.fy * this.im - (this.gv ?? G)) * dt; this.vz += this.fz * this.im * dt;
    const I = this.I, tx = this.tx * dt, ty = this.ty * dt, tz = this.tz * dt;
    this.wx += I[0] * tx + I[1] * ty + I[2] * tz; this.wy += I[1] * tx + I[3] * ty + I[4] * tz; this.wz += I[2] * tx + I[4] * ty + I[5] * tz;
    this.fx = this.fy = this.fz = this.tx = this.ty = this.tz = 0;
    const wm = Math.hypot(this.wx, this.wy, this.wz); if (wm > 14) { const k = 14 / wm; this.wx *= k; this.wy *= k; this.wz *= k; }
  }
  integrateP(dt) {
    if (!this.im || this.sleep) return;
    this.px += this.vx * dt; this.py += this.vy * dt; this.pz += this.vz * dt;
    const { wx, wy, wz, qx, qy, qz, qw } = this, h = dt * .5;
    this.qx += h * (wx * qw + wy * qz - wz * qy); this.qy += h * (wy * qw + wz * qx - wx * qz); this.qz += h * (wz * qw + wx * qy - wy * qx); this.qw -= h * (wx * qx + wy * qy + wz * qz);
    this.updateRot();
  }
  get speed() { return Math.hypot(this.vx, this.vy, this.vz); }
  toWorld(x, y, z, o) { const R = this.R; o[0] = this.px + R[0] * x + R[3] * y + R[6] * z; o[1] = this.py + R[1] * x + R[4] * y + R[7] * z; o[2] = this.pz + R[2] * x + R[5] * y + R[8] * z; return o; }
  toLocal(x, y, z, o) { const R = this.R, a = x - this.px, b = y - this.py, c = z - this.pz; o[0] = R[0] * a + R[1] * b + R[2] * c; o[1] = R[3] * a + R[4] * b + R[5] * c; o[2] = R[6] * a + R[7] * b + R[8] * c; return o; }
  dirLocal(a, b, c, o) { const R = this.R; o[0] = R[0] * a + R[1] * b + R[2] * c; o[1] = R[3] * a + R[4] * b + R[5] * c; o[2] = R[6] * a + R[7] * b + R[8] * c; return o; }
}

// ---------- terrain heightfield, split along the same diagonal as the drawn mesh ----------
export class Terrain {
  constructor(n, cell, ox, oz) { this.n = n; this.cell = cell; this.ox = ox; this.oz = oz; this.h = new Float32Array((n + 1) * (n + 1)); this.s = new Uint8Array((n + 1) * (n + 1)); this.nx = 0; this.ny = 1; this.nz = 0; this.wet = 0; }
  height(x, z) { // also leaves the normal in nx,ny,nz
    const n = this.n, c = this.cell; let u = (x - this.ox) / c, v = (z - this.oz) / c;
    u = clamp(u, 0, n - 1e-4); v = clamp(v, 0, n - 1e-4);
    const i = u | 0, j = v | 0, fu = u - i, fv = v - j, w = n + 1, k = j * w + i, h = this.h, a = h[k], b = h[k + 1], d = h[k + w], e = h[k + w + 1];
    let gx, gz, y;
    if (fu + fv <= 1) { gx = b - a; gz = d - a; y = a + gx * fu + gz * fv; } else { gx = e - d; gz = e - b; y = e + gx * (fu - 1) + gz * (fv - 1); }
    gx /= c; gz /= c; const l = 1 / Math.sqrt(gx * gx + gz * gz + 1); this.nx = -gx * l; this.ny = l; this.nz = -gz * l; return y;
  }
  surf(x, z) { const n = this.n, c = this.cell; const i = clamp(Math.round((x - this.ox) / c), 0, n), j = clamp(Math.round((z - this.oz) / c), 0, n); return this.s[j * (n + 1) + i]; }
}

// ---------- triangle pieces ----------
export class TriMesh {
  constructor(surf = SURF.metal.id) { this.t = []; this.cells = new Map(); this.surf = surf; this.cs = 4; }
  add(ax, ay, az, bx, by, bz, cx, cy, cz, surf) {
    const e1x = bx - ax, e1y = by - ay, e1z = bz - az, e2x = cx - ax, e2y = cy - ay, e2z = cz - az;
    let nx = e1y * e2z - e1z * e2y, ny = e1z * e2x - e1x * e2z, nz = e1x * e2y - e1y * e2x; const l = Math.hypot(nx, ny, nz); if (l < 1e-9) return; nx /= l; ny /= l; nz /= l;
    const id = this.t.length; this.t.push([ax, ay, az, e1x, e1y, e1z, e2x, e2y, e2z, nx, ny, nz, surf ?? this.surf]);
    const c = this.cs, x0 = Math.floor((Math.min(ax, bx, cx) - .5) / c), x1 = Math.floor((Math.max(ax, bx, cx) + .5) / c), z0 = Math.floor((Math.min(az, bz, cz) - .5) / c), z1 = Math.floor((Math.max(az, bz, cz) + .5) / c);
    for (let i = x0; i <= x1; i++) for (let j = z0; j <= z1; j++) { const k = i * 73856 + j; let a = this.cells.get(k); if (!a) this.cells.set(k, a = []); a.push(id); }
  }
  quad(a, b, c, d, surf) { this.add(...a, ...b, ...c, surf); this.add(...a, ...c, ...d, surf); }
  near(x, z) { return this.cells.get(Math.floor(x / this.cs) * 73856 + Math.floor(z / this.cs)); }
  ray(ox, oy, oz, dx, dy, dz, max, out) { // short rays only: looks in the cells of both ends
    const c = this.cs, k0 = Math.floor(ox / c) * 73856 + Math.floor(oz / c), ex = ox + dx * max, ez = oz + dz * max, k1 = Math.floor(ex / c) * 73856 + Math.floor(ez / c);
    let best = max, hit = null;
    for (let pass = 0; pass < 2; pass++) {
      if (pass && k1 === k0) break; const list = this.cells.get(pass ? k1 : k0); if (!list) continue;
      for (let q = 0; q < list.length; q++) {
        const t = this.t[list[q]], px = dy * t[8] - dz * t[7], py = dz * t[6] - dx * t[8], pz = dx * t[7] - dy * t[6], det = t[3] * px + t[4] * py + t[5] * pz;
        if (det > -1e-9 && det < 1e-9) continue; const inv = 1 / det, sx = ox - t[0], sy = oy - t[1], sz = oz - t[2], u = (sx * px + sy * py + sz * pz) * inv; if (u < -.001 || u > 1.001) continue;
        const qx = sy * t[5] - sz * t[4], qy = sz * t[3] - sx * t[5], qz = sx * t[4] - sy * t[3], v = (dx * qx + dy * qy + dz * qz) * inv; if (v < -.001 || u + v > 1.001) continue;
        const d = (t[6] * qx + t[7] * qy + t[8] * qz) * inv; if (d >= 0 && d < best) { best = d; hit = t; }
      }
    }
    if (!hit) return false; const s = (dx * hit[9] + dy * hit[10] + dz * hit[11]) > 0 ? -1 : 1;
    out.d = best; out.nx = hit[9] * s; out.ny = hit[10] * s; out.nz = hit[11] * s; out.surf = hit[12]; return true;
  }
}

// ---------- box vs box ----------
const OUT = []; for (let i = 0; i < 16; i++) OUT.push({ x: 0, y: 0, z: 0, d: 0 });
let OUTN = 0, NX = 0, NY = 0, NZ = 0;
const ca = [0, 0, 0], cb = [0, 0, 0], ea = [0, 0, 0], eb = [0, 0, 0], Rr = new Float64Array(9), Ar = new Float64Array(9), tA = [0, 0, 0], tB = [0, 0, 0];
const poly = new Float64Array(48), poly2 = new Float64Array(48);
function boxBox(A, ba, B, bb) { // normal from B toward A
  A.toWorld(ba.cx || 0, ba.cy || 0, ba.cz || 0, ca); B.toWorld(bb.cx || 0, bb.cy || 0, bb.cz || 0, cb);
  const dx = cb[0] - ca[0], dy = cb[1] - ca[1], dz = cb[2] - ca[2], U = A.R, V = B.R;
  ea[0] = ba.hx; ea[1] = ba.hy; ea[2] = ba.hz; eb[0] = bb.hx; eb[1] = bb.hy; eb[2] = bb.hz;
  const ra0 = Math.hypot(ea[0], ea[1], ea[2]) + Math.hypot(eb[0], eb[1], eb[2]); if (dx * dx + dy * dy + dz * dz > ra0 * ra0) return 0;
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) { const v = U[i * 3] * V[j * 3] + U[i * 3 + 1] * V[j * 3 + 1] + U[i * 3 + 2] * V[j * 3 + 2]; Rr[i * 3 + j] = v; Ar[i * 3 + j] = Math.abs(v) + 1e-6; }
  for (let i = 0; i < 3; i++) { tA[i] = dx * U[i * 3] + dy * U[i * 3 + 1] + dz * U[i * 3 + 2]; tB[i] = dx * V[i * 3] + dy * V[i * 3 + 1] + dz * V[i * 3 + 2]; }
  let best = 1e9, axis = -1;
  for (let i = 0; i < 3; i++) { const p = ea[i] + eb[0] * Ar[i * 3] + eb[1] * Ar[i * 3 + 1] + eb[2] * Ar[i * 3 + 2] - Math.abs(tA[i]); if (p < 0) return 0; if (p < best) { best = p; axis = i; } }
  for (let i = 0; i < 3; i++) { const p = eb[i] + ea[0] * Ar[i] + ea[1] * Ar[3 + i] + ea[2] * Ar[6 + i] - Math.abs(tB[i]); if (p < 0) return 0; if (p < best * .98) { best = p; axis = 3 + i; } }
  let en = null;
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
    const i1 = (i + 1) % 3, i2 = (i + 2) % 3, j1 = (j + 1) % 3, j2 = (j + 2) % 3; const l = Math.sqrt(Math.max(0, 1 - Rr[i * 3 + j] * Rr[i * 3 + j])); if (l < 1e-3) continue;
    const r = ea[i1] * Ar[i2 * 3 + j] + ea[i2] * Ar[i1 * 3 + j] + eb[j1] * Ar[i * 3 + j2] + eb[j2] * Ar[i * 3 + j1], t = Math.abs(tA[i2] * Rr[i1 * 3 + j] - tA[i1] * Rr[i2 * 3 + j]), p = (r - t) / l;
    if (p < 0) return 0; if (p < best * .9 - .01) { best = p; axis = 6 + i * 3 + j; en = l; }
  }
  OUTN = 0;
  if (axis >= 6) {
    const i = ((axis - 6) / 3) | 0, j = (axis - 6) % 3, ux = U[i * 3], uy = U[i * 3 + 1], uz = U[i * 3 + 2], vx = V[j * 3], vy = V[j * 3 + 1], vz = V[j * 3 + 2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = 1 / Math.hypot(nx, ny, nz); nx *= l; ny *= l; nz *= l; if (nx * dx + ny * dy + nz * dz > 0) { nx = -nx; ny = -ny; nz = -nz; }
    NX = nx; NY = ny; NZ = nz; let ax = ca[0], ay = ca[1], az = ca[2], bx = cb[0], by = cb[1], bz = cb[2];
    for (let k = 0; k < 3; k++) {
      if (k !== i) { const s = (U[k * 3] * nx + U[k * 3 + 1] * ny + U[k * 3 + 2] * nz) > 0 ? -1 : 1; ax += U[k * 3] * ea[k] * s; ay += U[k * 3 + 1] * ea[k] * s; az += U[k * 3 + 2] * ea[k] * s; }
      if (k !== j) { const s = (V[k * 3] * nx + V[k * 3 + 1] * ny + V[k * 3 + 2] * nz) > 0 ? 1 : -1; bx += V[k * 3] * eb[k] * s; by += V[k * 3 + 1] * eb[k] * s; bz += V[k * 3 + 2] * eb[k] * s; }
    }
    const wx = ax - bx, wy = ay - by, wz = az - bz, b = ux * vx + uy * vy + uz * vz, d = ux * wx + uy * wy + uz * wz, e = vx * wx + vy * wy + vz * wz, den = 1 - b * b, s = (b * e - d) / den, t = (e - b * d) / den, o = OUT[0];
    o.x = (ax + ux * s + bx + vx * t) / 2; o.y = (ay + uy * s + by + vy * t) / 2; o.z = (az + uz * s + bz + vz * t) / 2; o.d = best; OUTN = 1; return 1;
  }
  // face contact: clip the incident face against the reference face
  const flip = axis >= 3, RM = flip ? V : U, IM = flip ? U : V, rc = flip ? cb : ca, ic = flip ? ca : cb, re = flip ? eb : ea, ie = flip ? ea : eb, k = axis % 3;
  let nx = RM[k * 3], ny = RM[k * 3 + 1], nz = RM[k * 3 + 2]; const td = flip ? -tB[k] : tA[k]; if (td < 0) { nx = -nx; ny = -ny; nz = -nz; } // points ref -> incident
  let m = 0, bd = 0; for (let i = 0; i < 3; i++) { const v = IM[i * 3] * nx + IM[i * 3 + 1] * ny + IM[i * 3 + 2] * nz; if (Math.abs(v) > Math.abs(bd)) { bd = v; m = i; } }
  const s = bd > 0 ? -1 : 1, m1 = (m + 1) % 3, m2 = (m + 2) % 3, fx = ic[0] + IM[m * 3] * ie[m] * s, fy = ic[1] + IM[m * 3 + 1] * ie[m] * s, fz = ic[2] + IM[m * 3 + 2] * ie[m] * s;
  let cnt = 4, P = poly, Q = poly2;
  for (let i = 0; i < 4; i++) { const a = (i === 0 || i === 3) ? 1 : -1, b = i < 2 ? 1 : -1; P[i * 3] = fx + IM[m1 * 3] * ie[m1] * a + IM[m2 * 3] * ie[m2] * b; P[i * 3 + 1] = fy + IM[m1 * 3 + 1] * ie[m1] * a + IM[m2 * 3 + 1] * ie[m2] * b; P[i * 3 + 2] = fz + IM[m1 * 3 + 2] * ie[m1] * a + IM[m2 * 3 + 2] * ie[m2] * b; }
  for (let e = 0; e < 4; e++) {
    const ax = (k + 1 + (e >> 1)) % 3, sg = e & 1 ? -1 : 1, px = RM[ax * 3] * sg, py = RM[ax * 3 + 1] * sg, pz = RM[ax * 3 + 2] * sg, off = px * rc[0] + py * rc[1] + pz * rc[2] + re[ax]; let o = 0;
    for (let i = 0; i < cnt; i++) {
      const j = (i + 1) % cnt, x0 = P[i * 3], y0 = P[i * 3 + 1], z0 = P[i * 3 + 2], x1 = P[j * 3], y1 = P[j * 3 + 1], z1 = P[j * 3 + 2], d0 = px * x0 + py * y0 + pz * z0 - off, d1 = px * x1 + py * y1 + pz * z1 - off;
      if (d0 <= 0) { Q[o * 3] = x0; Q[o * 3 + 1] = y0; Q[o * 3 + 2] = z0; o++; }
      if ((d0 < 0 && d1 > 0) || (d0 > 0 && d1 < 0)) { const t = d0 / (d0 - d1); Q[o * 3] = x0 + (x1 - x0) * t; Q[o * 3 + 1] = y0 + (y1 - y0) * t; Q[o * 3 + 2] = z0 + (z1 - z0) * t; o++; }
    }
    cnt = o; const T = P; P = Q; Q = T; if (!cnt) return 0;
  }
  const off = nx * rc[0] + ny * rc[1] + nz * rc[2] + re[k];
  for (let i = 0; i < cnt && OUTN < 8; i++) { const d = off - (nx * P[i * 3] + ny * P[i * 3 + 1] + nz * P[i * 3 + 2]); if (d > 0) { const o = OUT[OUTN++]; o.x = P[i * 3]; o.y = P[i * 3 + 1]; o.z = P[i * 3 + 2]; o.d = d; } }
  if (flip) { NX = nx; NY = ny; NZ = nz; } else { NX = -nx; NY = -ny; NZ = -nz; }
  return OUTN;
}

const W = [0, 0, 0], HIT = { d: 0, nx: 0, ny: 1, nz: 0, surf: 0 };

export class World {
  constructor() {
    this.bodies = []; this.statics = []; this.cars = []; this.terrain = null; this.mesh = null; this.grid = new Map(); this.gs = 10;
    this.contacts = []; this.nc = 0; this.impacts = []; this.time = 0; this.wet = 0; this.deathY = -60; this.water = null;
    this.pairs = new Map(); this.trailers = []; this.kins = []; this.joints = [];
  }
  addStatic(b) {
    this.statics.push(b); const c = this.gs, r = b.radius; b.stamp = 0;
    const lx = Math.min(r, this.ext(b, 0)), lz = Math.min(r, this.ext(b, 2));
    for (let i = Math.floor((b.px - lx) / c); i <= Math.floor((b.px + lx) / c); i++) for (let j = Math.floor((b.pz - lz) / c); j <= Math.floor((b.pz + lz) / c); j++) { const k = i * 73856 + j; let a = this.grid.get(k); if (!a) this.grid.set(k, a = []); a.push(b); }
    return b;
  }
  ext(b, a) { let m = 0; for (const s of b.boxes) { const R = b.R; m = Math.max(m, Math.abs(R[a]) * (s.hx + Math.abs(s.cx || 0)) + Math.abs(R[3 + a]) * (s.hy + Math.abs(s.cy || 0)) + Math.abs(R[6 + a]) * (s.hz + Math.abs(s.cz || 0))); } return m + .2; }
  add(b) { this.bodies.push(b); if (b.isCar) this.cars.push(b); return b; }
  remove(b) { let i = this.bodies.indexOf(b); if (i >= 0) this.bodies.splice(i, 1); i = this.cars.indexOf(b); if (i >= 0) this.cars.splice(i, 1); }
  contact(A, B, x, y, z, nx, ny, nz, d, mu, rest) {
    let c = this.contacts[this.nc]; if (!c) this.contacts[this.nc] = c = {};
    this.nc++; c.A = A; c.B = B; c.x = x; c.y = y; c.z = z; c.nx = nx; c.ny = ny; c.nz = nz; c.d = d; c.mu = mu; c.rest = rest; c.jn = 0; c.j1 = 0; c.j2 = 0; c.surf = -1; return c;
  }
  ballBox(S, B) { // sphere against boxes: push out from the nearest point
    let any = false; B.toLocal(S.px, S.py, S.pz, W); const cx = W[0], cy = W[1], cz = W[2]; for (const b of B.boxes) { const x = cx - (b.cx || 0), y = cy - (b.cy || 0), z = cz - (b.cz || 0), qx = clamp(x, -b.hx, b.hx), qy = clamp(y, -b.hy, b.hy), qz = clamp(z, -b.hz, b.hz); let nx = x - qx, ny = y - qy, nz = z - qz, d = Math.hypot(nx, ny, nz); if (d >= S.r) continue; if (d < 1e-4) { const e = [b.hx - Math.abs(x), b.hy - Math.abs(y), b.hz - Math.abs(z)], m = e.indexOf(Math.min(...e)); nx = m === 0 ? Math.sign(x) || 1 : 0; ny = m === 1 ? Math.sign(y) || 1 : 0; nz = m === 2 ? Math.sign(z) || 1 : 0; d = -e[m]; } else { nx /= d; ny /= d; nz /= d; } const R = B.R, X = R[0] * nx + R[3] * ny + R[6] * nz, Y = R[1] * nx + R[4] * ny + R[7] * nz, Z = R[2] * nx + R[5] * ny + R[8] * nz; this.contact(S, B, S.px - X * Math.max(0, d), S.py - Y * Math.max(0, d), S.pz - Z * Math.max(0, d), X, Y, Z, Math.min(.5, S.r - d), .4, .45); any = true; } return any;
  }
  collideBoxes(A, B) {
    if (A.isBall) return this.ballBox(A, B); if (B.isBall) return this.ballBox(B, A);
    let any = false; const both = A.boxes.length > 1 && B.boxes.length > 1;
    for (let ia = 0; ia < A.boxes.length; ia++) for (let ib = 0; ib < B.boxes.length; ib++) { const a = A.boxes[ia], b = B.boxes[ib]; if (both && any && ia + ib > 0) continue; if (boxBox(A, a, B, b)) { any = true;
      if (both && OUT[0].d > .45) { // badly overlapped: push apart along the line between centres
        let nx = A.px - B.px, nz = A.pz - B.pz; const l = Math.hypot(nx, nz) || 1; nx /= l; nz /= l; this.contact(A, B, (A.px + B.px) / 2, (A.py + B.py) / 2, (A.pz + B.pz) / 2, nx, 0, nz, .2, .2, 0); continue; } const mu = Math.sqrt(A.mu * B.mu), e = Math.max(A.rest, B.rest); for (let i = 0; i < OUTN; i++) { const o = OUT[i]; this.contact(A, B, o.x, o.y, o.z, NX, NY, NZ, o.d, mu, e); } } }
    return any;
  }
  groundContacts(b) {
    const T = this.terrain, M = this.mesh, pts = b.pts; if (b.isBall) { const h = T.height(b.px, b.pz), nx = T.nx, ny = T.ny, nz = T.nz, d = (b.py - h) * ny; if (d < b.r) { const c = this.contact(b, null, b.px - nx * b.r, b.py - ny * b.r, b.pz - nz * b.r, nx, ny, nz, Math.min(.5, b.r - d), .6, .48); c.surf = T.surf(b.px, b.pz); } return; } if (!pts) return;
    for (let i = 0; i < pts.length; i += 3) {
      b.toWorld(pts[i], pts[i + 1], pts[i + 2], W); const x = W[0], y = W[1], z = W[2];
      if (T) { const h = T.height(x, z); if (y < h) { const c = this.contact(b, null, x, y, z, T.nx, T.ny, T.nz, (h - y) * T.ny, b.isCar ? .42 : .6, b.isCar ? .08 : b.rest); c.surf = T.surf(x, z); } }
      if (M && !(b.looping > 0) && M.near(x, z)) {
        const dx = x - b.px, dy = y - b.py, dz = z - b.pz, l = Math.hypot(dx, dy, dz);
        if (l > .01 && M.ray(b.px, b.py, b.pz, dx / l, dy / l, dz / l, l, HIT)) { const pen = (l - HIT.d) * Math.abs((dx * HIT.nx + dy * HIT.ny + dz * HIT.nz) / l); const c = this.contact(b, null, x, y, z, HIT.nx, HIT.ny, HIT.nz, pen, .35, .05); c.surf = HIT.surf; }
      }
    }
  }
  step(dt) {
    const bs = this.bodies, n = bs.length; this.time += dt; this.nc = 0; this.impacts.length = 0;
    for (const c of this.cars) if (c.netStep) c.netStep(c, dt); else if (!c.sleep) c.forces(dt, this);
    for (const t of this.trailers) if (!t.sleep) t.roll(dt, this);
    for (let i = 0; i < n; i++) bs[i].integrateV(dt);
    // find contacts
    for (let i = 0; i < n; i++) {
      const a = bs[i]; if (a.ghost) { if (!a.sleep) this.groundContacts(a); continue; }
      for (let j = i + 1; j < n; j++) {
        const b = bs[j]; if (b.ghost || (a.sleep && b.sleep)) continue; const dx = a.px - b.px, dz = a.pz - b.pz, dy = a.py - b.py, r = a.radius + b.radius;
        if (dx * dx + dy * dy + dz * dz < r * r) { if ((a.sleep || b.sleep) && a.speed < .3 && b.speed < .3) continue; if (this.collideBoxes(a, b)) { if (a.sleep) a.wake(); if (b.sleep) b.wake(); } }
      }
      if (a.sleep) continue; this.groundContacts(a);
      const g = this.gs, k0 = Math.floor(a.px / g), k1 = Math.floor(a.pz / g); this.stamp = (this.stamp || 0) + 1;
      for (let u = -1; u <= 1; u++) for (let v = -1; v <= 1; v++) {
        const l = this.grid.get((k0 + u) * 73856 + k1 + v); if (!l) continue;
        for (const s of l) { if (s.stamp === this.stamp || s.dead) continue; s.stamp = this.stamp; const dx = a.px - s.px, dz = a.pz - s.pz, r = a.radius + s.radius; if (dx * dx + dz * dz < r * r) this.collideBoxes(a, s); }
      }
    }
    for (const k of this.kins) for (let i = 0; i < n; i++) { const a = bs[i]; if (a.ghost) continue; const dx = a.px - k.px, dy = a.py - k.py, dz = a.pz - k.pz, r = a.radius + k.radius; if (dx * dx + dy * dy + dz * dz < r * r && this.collideBoxes(a, k) && a.sleep) a.wake(); }
    this.solve(dt);
    for (let i = 0; i < n; i++) {
      const b = bs[i]; b.integrateP(dt);
      if (!b.isCar && b.im && !b.sleep && !b.hitched) { if (b.speed < .12 && Math.abs(b.wx) + Math.abs(b.wy) + Math.abs(b.wz) < .25) { b.still += dt; if (b.still > .6) { b.sleep = true; b.vx = b.vy = b.vz = b.wx = b.wy = b.wz = 0; } } else b.still = 0; }
    }
  }
  solve(dt) {
    const C = this.contacts, nc = this.nc;
    for (let i = 0; i < nc; i++) {
      const c = C[i], A = c.A, B = c.B, rax = c.rax = c.x - A.px, ray = c.ray = c.y - A.py, raz = c.raz = c.z - A.pz; let rbx = 0, rby = 0, rbz = 0; const dyn = B && (B.im > 0 || B.kin); c.dyn = dyn;
      if (dyn) { rbx = c.x - B.px; rby = c.y - B.py; rbz = c.z - B.pz; } c.rbx = rbx; c.rby = rby; c.rbz = rbz;
      const { nx, ny, nz } = c;
      let vx = A.vx + A.wy * raz - A.wz * ray, vy = A.vy + A.wz * rax - A.wx * raz, vz = A.vz + A.wx * ray - A.wy * rax;
      if (dyn) { vx -= B.vx + B.wy * rbz - B.wz * rby; vy -= B.vy + B.wz * rbx - B.wx * rbz; vz -= B.vz + B.wx * rby - B.wy * rbx; }
      const vn = vx * nx + vy * ny + vz * nz; c.vn = vn;
      let tx = vx - vn * nx, ty = vy - vn * ny, tz = vz - vn * nz, tl = Math.hypot(tx, ty, tz); c.vt = tl;
      if (tl < 1e-4) { if (Math.abs(nx) < .7) { tx = 0; ty = nz; tz = -ny; } else { tx = -nz; ty = 0; tz = nx; } tl = Math.hypot(tx, ty, tz); }
      tx /= tl; ty /= tl; tz /= tl; c.tx = tx; c.ty = ty; c.tz = tz; const ux = ny * tz - nz * ty, uy = nz * tx - nx * tz, uz = nx * ty - ny * tx; c.ux = ux; c.uy = uy; c.uz = uz;
      c.jmax = A.mass * 32; c.mn = 1 / this.k(c, nx, ny, nz); c.mt = 1 / this.k(c, tx, ty, tz); c.mu2 = 1 / this.k(c, ux, uy, uz);
      c.bias = Math.min(4, .18 / dt * Math.max(0, c.d - .012)); if (vn < -1) c.bias = Math.max(c.bias, -c.rest * vn);
    }
    for (const j of this.joints) j.prep(dt);
    for (let it = 0; it < 8; it++) { for (const j of this.joints) j.solve(this); for (let i = 0; i < nc; i++) {
      const c = C[i], A = c.A, B = c.B, { rax, ray, raz, rbx, rby, rbz, dyn } = c;
      let vx = A.vx + A.wy * raz - A.wz * ray, vy = A.vy + A.wz * rax - A.wx * raz, vz = A.vz + A.wx * ray - A.wy * rax;
      if (dyn) { vx -= B.vx + B.wy * rbz - B.wz * rby; vy -= B.vy + B.wz * rbx - B.wx * rbz; vz -= B.vz + B.wx * rby - B.wy * rbx; }
      let j = (c.bias - (vx * c.nx + vy * c.ny + vz * c.nz)) * c.mn; const o = c.jn; c.jn = clamp(o + j, 0, c.jmax); j = c.jn - o;
      const m = c.mu * c.jn; let a = -(vx * c.tx + vy * c.ty + vz * c.tz) * c.mt; const o1 = c.j1; c.j1 = clamp(o1 + a, -m, m); a = c.j1 - o1;
      let b = -(vx * c.ux + vy * c.uy + vz * c.uz) * c.mu2; const o2 = c.j2; c.j2 = clamp(o2 + b, -m, m); b = c.j2 - o2;
      const px = c.nx * j + c.tx * a + c.ux * b, py = c.ny * j + c.ty * a + c.uy * b, pz = c.nz * j + c.tz * a + c.uz * b;
      this.app(A, px, py, pz, rax, ray, raz); if (dyn) this.app(B, -px, -py, -pz, rbx, rby, rbz);
    } }
    // merge contacts of one pair into one impact
    const P = this.pairs; P.clear();
    for (let i = 0; i < nc; i++) {
      const c = C[i]; if (c.jn <= 0) continue; const key = c.A.id * 65536 + (c.B ? c.B.id : 0); let p = P.get(key);
      if (!p) { P.set(key, p = { A: c.A, B: c.B, x: 0, y: 0, z: 0, nx: 0, ny: 0, nz: 0, j: 0, vn: 0, vt: 0, surf: c.surf }); }
      p.x += c.x * c.jn; p.y += c.y * c.jn; p.z += c.z * c.jn; p.nx += c.nx * c.jn; p.ny += c.ny * c.jn; p.nz += c.nz * c.jn; p.j += c.jn; p.vn = Math.min(p.vn, c.vn); p.vt = Math.max(p.vt, c.vt);
    }
    for (const p of P.values()) { const k = 1 / p.j; p.x *= k; p.y *= k; p.z *= k; const l = 1 / (Math.hypot(p.nx, p.ny, p.nz) || 1); p.nx *= l; p.ny *= l; p.nz *= l; this.impacts.push(p); }
  }
  k(c, x, y, z) {
    const f = (b, rx, ry, rz) => { const a = ry * z - rz * y, d = rz * x - rx * z, e = rx * y - ry * x, I = b.I; return b.im + a * (I[0] * a + I[1] * d + I[2] * e) + d * (I[1] * a + I[3] * d + I[4] * e) + e * (I[2] * a + I[4] * d + I[5] * e); };
    return f(c.A, c.rax, c.ray, c.raz) + (c.dyn ? f(c.B, c.rbx, c.rby, c.rbz) : 0);
  }
  app(b, jx, jy, jz, rx, ry, rz) {
    b.vx += jx * b.im; b.vy += jy * b.im; b.vz += jz * b.im; const tx = ry * jz - rz * jy, ty = rz * jx - rx * jz, tz = rx * jy - ry * jx, I = b.I;
    b.wx += I[0] * tx + I[1] * ty + I[2] * tz; b.wy += I[1] * tx + I[3] * ty + I[4] * tz; b.wz += I[2] * tx + I[4] * ty + I[5] * tz;
  }
}

// a ball joint between two bodies, used for tow bars
export class Joint {
  constructor(A, a, B, b) { this.A = A; this.B = B; this.a = a; this.b = b; this.m = [0, 0, 0]; this.s = [0, 0, 0]; this.j = [0, 0, 0]; }
  prep(dt) { const { A, B } = this, p = [0, 0, 0], q = [0, 0, 0]; A.toWorld(...this.a, p); B.toWorld(...this.b, q); this.rax = p[0] - A.px; this.ray = p[1] - A.py; this.raz = p[2] - A.pz; this.rbx = q[0] - B.px; this.rby = q[1] - B.py; this.rbz = q[2] - B.pz; const c = { A, B, dyn: true, rax: this.rax, ray: this.ray, raz: this.raz, rbx: this.rbx, rby: this.rby, rbz: this.rbz }, k = World.prototype.k; for (let i = 0; i < 3; i++) { this.m[i] = 1 / k(c, i === 0 ? 1 : 0, i === 1 ? 1 : 0, i === 2 ? 1 : 0); this.s[i] = clamp((q[i] - p[i]) * .16 / dt, -6, 6); this.j[i] = 0; } if (A.sleep !== B.sleep) { A.wake(); B.wake(); } }
  solve(W) { const { A, B, rax, ray, raz, rbx, rby, rbz } = this; for (let i = 0; i < 3; i++) { const v = i === 0 ? A.vx + A.wy * raz - A.wz * ray - B.vx - B.wy * rbz + B.wz * rby : i === 1 ? A.vy + A.wz * rax - A.wx * raz - B.vy - B.wz * rbx + B.wx * rbz : A.vz + A.wx * ray - A.wy * rax - B.vz - B.wx * rby + B.wy * rbx, j = (this.s[i] - v) * this.m[i], x = i === 0 ? j : 0, y = i === 1 ? j : 0, z = i === 2 ? j : 0; this.j[i] += j; W.app(A, x, y, z, rax, ray, raz); W.app(B, -x, -y, -z, rbx, rby, rbz); } }
  get pull() { return Math.hypot(...this.j); }
}
// a very large football
export class Ball extends Body {
  constructor(r, mass) { super({ mass, kind: 'ball', mat: 'soft', mu: .55, rest: .5 }); this.isBall = true; this.r = this.radius = r; this.iix = this.iiy = this.iiz = 1 / (mass * r * r * .55); this.updateRot(); }
}
// two wheels, no engine, no opinion
export class Trailer extends Body {
  constructor(o) { super({ mass: o.mass, kind: 'van', mat: 'soft', mu: .35, rest: .15, boxes: [{ cx: 0, cy: o.cy, cz: 0, hx: o.hx, hy: o.hy, hz: o.hz }] }); this.isVan = true; this.o = o; this.cg = o.cg; this.corners(); this.comp = [.15, .15]; this.braking = 0; this.hp = 1; this.hitched = null; }
  corners() { const b = this.boxes[0], p = []; for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 0, 1]) p.push(x * b.hx, b.cy + y * b.hy, z * b.hz); this.pts = new Float64Array(p); }
  strip() { this.mass = 300; this.im = 1 / 300; const b = this.boxes[0]; b.cy = -.5; b.hy = .09; this.finishShape(1, .3, 2); this.corners(); this.mat = 'metal'; }
  place(x, y, z, yaw) { this.px = x; this.py = y; this.pz = z; this.setYaw(yaw); this.vx = this.vy = this.vz = this.wx = this.wy = this.wz = 0; this.wake(); }
  roll(dt, world) {
    const T = world.terrain, M = world.mesh, R = this.R, ux = R[3], uy = R[4], uz = R[5], r = this.o.r, k = this.mass * 95, c = this.mass * 9; this.wheelsDown = 0; if (uy < .2) return;
    for (let i = 0; i < 2; i++) {
      const sx = i ? -.93 : .93; this.toWorld(sx, -this.cg + r + .3, -.05, H); const len = r + .45; let d = 1e9, nx = 0, ny = 1, nz = 0, sf = 0; const h = T.height(H[0], H[2]); d = (H[1] - h) / uy; nx = T.nx; ny = T.ny; nz = T.nz; sf = T.surf(H[0], H[2]); if (M && M.near(H[0], H[2]) && M.ray(H[0], H[1], H[2], -ux, -uy, -uz, len, HIT) && HIT.d < d) { d = HIT.d; nx = HIT.nx; ny = HIT.ny; nz = HIT.nz; sf = HIT.surf; }
      const p = this.comp[i], q = this.comp[i] = clamp(len - d, 0, .5); if (q <= 0) continue; this.wheelsDown++; const F = clamp(q * k * (1 + (q > .3 ? (q - .3) * 8 : 0)) + clamp((q - p) / dt, -4, 4) * c, 0, this.mass * 45), x = H[0] - ux * d, y = H[1] - uy * d, z = H[2] - uz * d; this.force(nx * F, ny * F, nz * F, x, y, z);
      const rx = x - this.px, ry = y - this.py, rz = z - this.pz, vx = this.vx + this.wy * rz - this.wz * ry, vy = this.vy + this.wz * rx - this.wx * rz, vz = this.vz + this.wx * ry - this.wy * rx, vl = vx * R[0] + vy * R[1] + vz * R[2], vf = vx * R[6] + vy * R[7] + vz * R[8], mu = SURF_BY_ID[sf].mu * .82, lat = clamp(-vl * this.mass * 11, -mu * F, mu * F), lon = clamp(-vf * this.mass * 2, -F, F) * (.02 + .3 * this.braking); this.force(R[0] * lat + R[6] * lon, R[1] * lat + R[7] * lon, R[2] * lat + R[8] * lon, x, y + .25, z);
    }
  }
}

// steering that follows a loop's sideways drift, so drivers only need to keep their foot in
export const loopLane = u => { u = sat(u); return u < .12 ? u * u / .24 / .88 : u > .88 ? 1 - (1 - u) * (1 - u) / .24 / .88 : (u - .06) / .88; };
export function loopAt(loops, c) { for (const L of loops) { const dx = c.px - L.x, dz = c.pz - L.z, a = dx * L.f[0] + dz * L.f[1], l = dx * L.l[0] + dz * L.l[1], h = c.py - L.y; if (Math.abs(a) < L.R + 2 && h < L.R * 2 + 2 && l > Math.min(0, L.shift) - L.w && l < Math.max(0, L.shift) + L.w) { let th = Math.atan2(a, L.R - h); if (th < 0) th += Math.PI * 2; return { L, u: th / (Math.PI * 2), l, h, a }; } } return null; }
function loopGuide(loops, c) { const q = loopAt(loops, c); if (!q) return null; const { L, u, l } = q, want = L.shift * loopLane(u), slope = L.shift * (loopLane(u + .02) - loopLane(u - .02)) / (.04 * Math.PI * 2 * L.R), ey = c.R[6] * L.l[0] + c.R[8] * L.l[1], e = slope + clamp((want - l) * .13, -.25, .25) - ey; return clamp(e * 2.6, -.8, .8); }

// ---------- cars ----------
const H = [0, 0, 0], C0 = [0, 0, 0];
const curve = (s, tail) => s < 1 ? s * (2 - s) * (1 + .15 * s * (1 - s)) : tail + (1 - tail) * Math.exp(-(s - 1) * .9);

const TCR = .75, TCF = 1, TCK = .85, GK = 1.09; // how firmly wheelspin is held back while turning, rear-drive and the rest
export class Car extends Body {
  // spec: see cars.js
  constructor(spec, tune = {}) {
    super({ mass: spec.mass + (tune.addMass || 0), kind: 'car', mat: 'metal', mu: .3, rest: .12 });
    this.isCar = true; this.spec = spec; const s = spec; this.tune = tune;
    const L = s.len / 2, Wd = s.wid / 2, cg = s.cg; // boxes are placed relative to centre of mass
    this.cg = cg;
    this.boxes = [{ cx: 0, cy: (s.sill + s.belt) / 2 - cg, cz: s.zc || 0, hx: Wd - .03, hy: (s.belt - s.sill) / 2, hz: L - .05 },
      { cx: 0, cy: (s.belt + s.roof) / 2 - cg, cz: (s.cabF + s.cabR) / 2, hx: s.roofW / 2, hy: (s.roof - s.belt) / 2, hz: Math.max(.2, (s.cabF - s.cabR) / 2) }];
    this.base = this.boxes.map(b => ({ ...b }));
    this.finishShape(Wd * .92, .62 * (s.inertiaH || 1), L * .86);
    const p = [], b0 = this.boxes[0], b1 = this.boxes[1];
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) { p.push(sx * b0.hx, b0.cy - b0.hy, b0.cz + sz * b0.hz, sx * b0.hx, b0.cy + b0.hy, b0.cz + sz * b0.hz, sx * b1.hx * .92, b1.cy + b1.hy, b1.cz + sz * b1.hz * .8); }
    for (const sx of [-1, 1]) p.push(sx * b0.hx, b0.cy - b0.hy, b0.cz, sx * b0.hx, b0.cy + b0.hy, b0.cz);
    this.pts = new Float64Array(p); this.pts0 = this.pts.slice();
    this.wheels = [];
    const kf = s.spring ?? 1;
    for (const w of s.wheels) this.wheels.push({ x: w.x, y: w.y - cg, z: w.z, r: w.r, w: w.w, front: w.z > 0, steer: w.steer ?? (w.z > 0 ? 1 : 0), drive: w.drive ?? 0, hand: w.z < 0 ? 1 : 0,
      omega: 0, spin: 0, comp: 0, pcomp: 0, load: 0, ground: false, surf: 0, sr: 0, sa: 0, slip: 0, slipV: 0, cx: 0, cy: 0, cz: 0, nx: 0, ny: 1, nz: 0, hubY: 0, lost: false, flat: false, bend: 0, camber: 0, hp: 1, travel: w.travel ?? .26, k: 0, c: 0, angle: 0 });
    const nw = this.wheels.length, per = this.mass / nw, f = (s.freq || 1.75) * kf * (tune.spring || 1);
    for (const w of this.wheels) { w.k = per * (f * 2 * Math.PI) ** 2; w.c = 2 * (s.zeta || .42) * (tune.damp || 1) * Math.sqrt(w.k * per); w.rest = per * G / w.k; }
    this.drives = this.wheels.filter(w => w.drive > 0).length || 1;
    this.yawK = (s.len / 4.6) ** 2; this.steer = 0; this.throttle = 0; this.brake = 0; this.handbrake = 0; this.steerIn = 0; this.boost = 0;
    this.gear = 1; this.rpm = s.idle; this.shiftT = 0; this.manual = false; this.limiter = 0; this.clutchKick = 0;
    this.assist = { steer: 1, abs: true, tc: .5, stab: .4, save: 1 }; this.loose = 0; // save 1: the car is never allowed to spin on its own; below that, only a driver steering into the slide is helped
    this.hp = { engine: 1, radiator: 1, gearbox: 1, steering: 1, front: 1, rear: 1, left: 1, right: 1, roof: 1 };
    this.power = 1; this.grip = tune.grip || 1; this.wrecked = false; this.fwd = 0; this.lat = 0; this.air = 0; this.onGround = nw; this.heat = 0; this.wetness = 0;
    this.gears = s.gears; this.final = s.final * (tune.final || 1); this.roll = 0;
  }
  place(x, y, z, yaw) { this.px = x; this.py = y; this.pz = z; this.setYaw(yaw); this.vx = this.vy = this.vz = this.wx = this.wy = this.wz = 0; for (const w of this.wheels) { w.omega = 0; w.comp = w.rest; } this.gear = 1; this.wake(); }
  torqueAt(rpm) { const s = this.spec, u = rpm / s.redline; const p = s.peak || .62; return s.torque * clamp(1 - .62 * ((u - p) / p) ** 2, .25, 1) * (rpm > s.redline ? 0 : 1); }
  forces(dt, world) {
    const s = this.spec, R = this.R, T = world.terrain, M = world.mesh, ux = R[3], uy = R[4], uz = R[5], fx = R[6], fy = R[7], fz = R[8], lx = R[0], ly = R[1], lz = R[2];
    const vF = this.fwd = this.vx * fx + this.vy * fy + this.vz * fz, vL = this.lat = this.vx * lx + this.vy * ly + this.vz * lz, av = Math.abs(vF);
    // steering: easier at low speed, tighter limits at high speed, gentle automatic countersteer
    const drift = av > 3 ? Math.atan2(vL, av) : 0, maxS = s.maxSteer || .6, fs = SURF_BY_ID[this.wheels[0].surf], wb = this.wheels[0].z - this.wheels[this.wheels.length - 1].z, lim = this.steerLim = Math.min(maxS, (wb * fs.mu * this.grip * G * .95) / Math.max(av * av, 9) + fs.peak * 1.15 * Math.max(.42, Math.min(1, (wb + .1) / 3.6)));
    const cd = this.steerIn * sign(drift), cnt = sat(cd * 1.6), into = Math.abs(drift) > .06 ? sat(-cd * 1.6) : 0, safe = this.assist.save >= 1; if (this.loose > 0) this.loose -= dt; const lo = this.loose > 0 ? .12 : 1;
    const held = (safe ? 1 : this.assist.save * (cnt + (1 - cnt) * (1 - into) * .45)) * lo; // how much of the slide help is on
    let target = clamp(this.steerIn, -1, 1) * lim * (1 - .45 * sat((Math.abs(drift) - .25) * 2) * (this.steerIn * drift < 0 ? 1 : 0)) * (vF < -1 ? 1.3 : 1); if (vF > 4) target += drift * (safe ? .72 : .72 - .5 * into) * this.assist.steer; if (this.looping > 0 && world.loops) { const e = loopGuide(world.loops, this); if (e != null) target = e * maxS + clamp(this.steerIn, -1, 1) * .04; } else if (world.loops && vF > 9) for (const L of world.loops) { const dx = this.px - L.x, dz = this.pz - L.z, a = dx * L.f[0] + dz * L.f[1], l = dx * L.l[0] + dz * L.l[1], ey = fx * L.l[0] + fz * L.l[1]; if (a < 1 && a > -52 && Math.abs(l) < 6.5 && Math.abs(ey) < .5 && Math.abs(this.py - L.y) < 3) { target += clamp(clamp(-l * .05, -.16, .16) - ey, -.3, .3) * .75; break; } } target = clamp(target, -maxS, maxS);
    const rate = (s.steerRate || 3.4) * (.55 + .45 * this.hp.steering); this.steer += clamp(target - this.steer, -rate * dt, rate * dt);
    // gearbox
    let thr = this.wrecked ? 0 : clamp(this.throttle, 0, 1), brk = clamp(this.brake, 0, 1), hb = this.handbrake;
    if (!this.manual) { if (this.gear >= 0 && brk > .1 && vF < 1.2 && thr < .1) { this.gear = -1; } else if (this.gear < 0 && thr > .1 && vF > -1.2) this.gear = 1; if (this.gear < 0) { const t = thr; thr = brk; brk = t; } }
    if (this.wrecked) thr = 0;
    const ratio = (this.gear > 0 ? this.gears[this.gear - 1] : this.gear < 0 ? -(s.rev || this.gears[0] * 1.05) : 0) * this.final;
    let wd = 0, dn = 0; for (const w of this.wheels) if (w.drive && !w.lost) { wd += w.omega; dn++; } wd = dn ? wd / dn : 0;
    const shaft = Math.abs(wd * ratio) * 9.5493; const launch = s.idle + thr * (s.redline * .42 - s.idle); let trpm = Math.max(shaft, s.idle, ratio && shaft < launch ? launch * (this.shiftT > 0 ? .6 : 1) : 0); if (this.gear === 0) trpm = s.idle + thr * (s.redline * 1.02 - s.idle);
    this.rpm += (Math.min(trpm, s.redline * 1.04) - this.rpm) * Math.min(1, dt * 22);
    if (this.shiftT > 0) this.shiftT -= dt;
    else if (!this.manual && this.gear > 0) {
      const gN = this.gears.length, slipOK = this.wheels.some(w => w.drive && w.ground), vsh = av / (this.wheels[this.wheels.length - 1].r) * this.final * 9.5493;
      if (this.gear < gN && this.rpm > s.redline * lerp(.72, .94, thr) && slipOK && vsh * this.gears[this.gear - 1] > s.redline * .74) this.shift(this.gear + 1);
      else if (this.gear > 1 && vsh * this.gears[this.gear - 2] < s.redline * lerp(.46, .66, thr)) this.shift(this.gear - 1);
    }
    const reving = shaft > s.redline; if (reving) this.limiter = .05; else this.limiter = Math.max(0, this.limiter - dt);
    let tq = 0; if (ratio && this.shiftT <= 0) tq = this.torqueAt(Math.max(this.rpm, 1000)) * thr * this.power * (this.boost ? 1.5 : 1) * (this.limiter > 0 ? 0 : 1) * (this.tune.torque || 1);
    const ebrake = ratio && thr < .05 ? s.torque * .16 * sat(shaft / 2500) : 0;
    const slideCut = this.assist.tc > 0 && this.gear > 0 && av > 5 && !hb ? 1 - sat((Math.abs(drift) - .28) * 2.4) * .8 * Math.min(1, this.assist.tc * 1.6) * (s.drive === 'fwd' ? 0 : 1) * held : 1; const drv = tq * ratio * .88 * slideCut, eI = (s.engI || .16) * ratio * ratio;
    this.driveTorque = tq;
    // suspension
    let grounded = 0; const nw = this.wheels.length;
    for (let i = 0; i < nw; i++) {
      const w = this.wheels[i]; w.pcomp = w.comp; w.ground = false; w.load = 0; if (w.lost) { w.comp = 0; continue; }
      const r = w.flat ? w.r * .86 : w.r, top = w.travel * .5 + .1; this.toWorld(w.x, w.y + top, w.z, H); const len = top + w.travel * .6 + r; let d = 1e9, nx = 0, ny = 1, nz = 0, sf = 0;
      if (uy > .15 && T) { let t = (H[1] - T.height(H[0], H[2])) / uy; for (let k = 0; k < 2; k++) { const h = T.height(H[0] - ux * t, H[2] - uz * t); t += (H[1] - uy * t - h) * (T.ny / Math.max(.2, T.nx * ux + T.ny * uy + T.nz * uz)); } if (t < len && t > -1.2) { d = t; nx = T.nx; ny = T.ny; nz = T.nz; sf = T.surf(H[0] - ux * t, H[2] - uz * t); } }
      if (M && M.near(H[0], H[2]) && M.ray(H[0], H[1], H[2], -ux, -uy, -uz, len, HIT) && HIT.d < d) { d = HIT.d; nx = HIT.nx; ny = HIT.ny; nz = HIT.nz; sf = HIT.surf; }
      if (d < len) { // comp measured from full droop
        const comp = len - d; w.comp = comp; w.ground = true; grounded++; w.nx = nx; w.ny = ny; w.nz = nz; w.surf = sf; w.cx = H[0] - ux * d; w.cy = H[1] - uy * d; w.cz = H[2] - uz * d;
      } else w.comp += (0 - w.comp) * Math.min(1, dt * 14);
    }
    // each wheel sits at rest with ride height equal to its design position: droop travel = .6*travel
    const arb = (s.arb ?? .35) * .55 * (this.tune.arb || 1);
    for (let i = 0; i < nw; i++) {
      const w = this.wheels[i]; if (!w.ground) continue; const o = this.wheels[i ^ 1]; const x = w.comp - w.travel * .6 + w.rest;
      let F = x * w.k; const lim = w.travel * .5 + w.rest; if (x > lim) F += (x - lim) * w.k * 6;
      F += clamp((w.comp - w.pcomp) / dt, -4, 4) * w.c; if (o && !o.lost) F += (w.comp - o.comp) * w.k * arb;
      w.load = clamp(F, 0, this.mass * G * (this.looping > 0 ? 6 : 2.2)) * (w.hp < .5 ? .9 : 1);
      const nd = clamp(w.nx * ux + w.ny * uy + w.nz * uz, .3, 1); this.force(w.nx * w.load * nd, w.ny * w.load * nd, w.nz * w.load * nd, w.cx, w.cy, w.cz);
    }
    // tyres
    const wet = world.wet; let odd = 0;
    const mq = this.mass / nw; let lsd = 0; const dl = this.wheels.filter(w => w.drive && !w.lost); if (dl.length >= 2) lsd = 1;
    let slipMax = 0, contactDrag = 0;
    for (let i = 0; i < nw; i++) {
      const w = this.wheels[i]; if (w.lost) continue; const r = w.flat ? w.r * .86 : w.r, Iw = 1.1 * r * r * (w.w * 60 + 6) * .5 + (w.drive && ratio ? eI / dn : 0);
      const ang = w.steer * this.steer * (w.front ? 1 : 1) + w.bend; w.angle = ang; const cs = Math.cos(ang), sn = Math.sin(ang);
      let tDrive = w.drive ? drv / dn : 0; if (w.drive && ebrake) tDrive -= sign(w.omega) * Math.min(ebrake * Math.abs(ratio) / dn, Math.abs(w.omega) * Iw / dt);
      if (w.drive && lsd) { const oth = dl.find(q => q !== w && (q.z > 0) === (w.z > 0)); if (oth) tDrive += clamp((oth.omega - w.omega) * Iw * (s.lsd ?? .5) * .25 / dt, -900, 900); }
      let bt = brk * (s.brake || 1) * this.mass * 4.3 * r * (w.front ? 1.2 : .8) * (this.tune.brake || 1) * (4 / nw); if (hb && w.hand) bt += this.mass * 6 * r;
      if (!w.ground) { w.omega += tDrive * dt / Iw; const b = bt * dt / Iw; w.omega = Math.abs(w.omega) < b ? 0 : w.omega - sign(w.omega) * b; w.omega *= 1 - .3 * dt; w.slip = 0; w.slipV = 0; w.spin += w.omega * dt; continue; }
      const S = SURF_BY_ID[w.surf];
      // wheel directions on the ground plane
      let hx = fx * cs + lx * sn, hy = fy * cs + ly * sn, hz = fz * cs + lz * sn; const dn1 = hx * w.nx + hy * w.ny + hz * w.nz; hx -= dn1 * w.nx; hy -= dn1 * w.ny; hz -= dn1 * w.nz; const hl = 1 / Math.hypot(hx, hy, hz); hx *= hl; hy *= hl; hz *= hl;
      const sx = w.ny * hz - w.nz * hy, sy = w.nz * hx - w.nx * hz, sz = w.nx * hy - w.ny * hx; // left
      const rx = w.cx - this.px, ry = w.cy - this.py, rz = w.cz - this.pz, vx = this.vx + this.wy * rz - this.wz * ry, vy = this.vy + this.wz * rx - this.wx * rz, vz = this.vz + this.wx * ry - this.wy * rx;
      const vlong = vx * hx + vy * hy + vz * hz, vlat = vx * sx + vy * sy + vz * sz, den = Math.max(Math.abs(vlong), 3.2);
      let om = w.omega + tDrive * dt / Iw; const b = bt * dt / Iw; let lock = false;
      let mu = S.mu * this.grip * (w.flat ? .62 : 1) * (s.grip || 1) * (.5 + .5 * w.hp); if (wet) mu *= 1 - wet * (S.id === 0 || S.id === 9 ? .24 : S.id === 1 ? .18 : .1); if (this.tune.offroad && S.dust) mu *= 1 + this.tune.offroad;
      if (!safe) mu *= GK * (w.front ? 1.025 : s.drive === 'rwd' ? .99 : 1 - .02 - .06 * (1 - thr) * sat(Math.abs(this.steerIn) * 1.4) * sat((av - 5) / 6)); // noses bite; front and four wheel drives tuck in when you lift
      mu *= 1 - .06 * clamp(w.load / (mq * G) - 1, -1, 2); // load sensitivity
      const pk = S.peak;
      // brakes, with a simple ABS
      let bk = b; if (this.assist.abs && brk > 0 && !(hb && w.hand) && Math.abs(vlong) > 4) { const wantSlip = pk * 1.05 * Math.abs(vlong) / r; const minOm = Math.abs(vlong) / r - wantSlip; if (Math.abs(om) - bk < minOm) bk = Math.max(0, Math.abs(om) - minOm) + 0; }
      if (bk > 0 && Math.abs(w.omega) < .05 && w.locked) { om = 0; lock = true; }
      if (this.assist.tc && w.drive && thr > 0 && !hb && Math.abs(om * r) > Math.abs(vlong) + 2) { const tn = sat(Math.abs(this.steerIn) * 1.6 - .15) * sat(av / 7) * Math.min(1, this.assist.tc * 1.7) * (s.drive === 'rwd' ? (safe ? TCR : TCR * TCK) : TCF), mx = (Math.abs(vlong) * (1 + pk * (2.2 - 1.25 * tn)) + 3.5 - 2.6 * tn) / r; if (Math.abs(om) > mx) om = sign(om) * lerp(Math.abs(om), mx, this.assist.tc * .5); }
      const vs = om * r - vlong, sr = vs / den, sa = -vlat / den; const nsx = sr / pk, nsy = sa / (pk * 1.05), sm = Math.hypot(nsx, nsy); let Fx = 0, Fy = 0;
      if (sm > 1e-5) { const F = mu * w.load * curve(sm, S.tail); Fx = F * nsx / sm; Fy = F * nsy / sm; }
      const cap = Math.abs(vs) / (dt * (r * r / Iw + 1 / mq)); if (Math.abs(Fx) > cap && !lock) Fx = sign(Fx) * cap; else if (lock) { const c2 = Math.abs(vlong) * mq / dt; if (Math.abs(Fx) > c2) Fx = sign(Fx) * c2; }
      const cy = Math.abs(vlat) * mq * .8 / dt; if (Math.abs(Fy) > cy) Fy = sign(Fy) * cy;
      let nom = om - Fx * r * dt / Iw; w.locked = bk > 0 && Math.abs(nom) <= bk; w.omega = nom = w.locked ? 0 : nom - sign(nom) * bk; if (!isFinite(w.omega)) w.omega = 0;
      w.sr = sr; w.sa = sa; w.slip = sm; w.slipV = Math.hypot(vs, vlat); w.spin += w.omega * dt; if (sm > slipMax) slipMax = sm;
      const roll = -sign(vlong) * Math.min(w.load * (S.drag + (w.flat ? .06 : 0)) * (1 + Math.abs(vlong) * .02), Math.abs(vlong) * mq / dt); Fx += roll;
      // lift the force line a little toward the centre of mass so cars slide before they roll
      const up = (this.cg) * (s.rollc ?? .2); this.force(hx * Fx + sx * Fy, hy * Fx + sy * Fy, hz * Fx + sz * Fy, w.cx + ux * up, w.cy + uy * up, w.cz + uz * up);
    }
    if (world.loops && grounded > 1 && uy < .97) { let on = 0; for (const w of this.wheels) if (w.ground && w.surf === 8) on++; if (on > 1) { const V = Math.hypot(this.vx, this.vy, this.vz), k = this.mass * 13 * sat(V / 9) * sat((19 - V) / 6); this.fx -= ux * k; this.fy -= uy * k; this.fz -= uz * k; const q = this.throttle > .4 && this.gear > 0 ? this.mass * 5.5 : 0; this.fx += fx * q; this.fy += fy * q; this.fz += fz * q; this.looping = .3; } } if (this.looping > 0) this.looping -= dt;
    this.onGround = grounded; this.air = grounded ? 0 : this.air + dt; this.slipMax = slipMax;
    // drag, downforce, stability help
    const v = Math.hypot(this.vx, this.vy, this.vz), dg = .5 * 1.2 * (s.cda || .85) * v; this.fx -= this.vx * dg; this.fy -= this.vy * dg; this.fz -= this.vz * dg;
    if (grounded >= 2) { const yaw = this.wx * ux + this.wy * uy + this.wz * uz, ad = Math.abs(drift); let d = -yaw * this.assist.stab * (safe ? 1 : .8) * lo * this.mass * (.5 + .5 * sat(ad * 2)) * 1.1 * this.yawK;
      // slides are free up to about 20 degrees; past that the car is eased back in line before it can spin
      const help = this.assist.stab * 2.5 * this.yawK * sat((av - 3) / 8) * held; if (help > 0 && ad > .3) { const over = Math.min(ad - .3, .9); if (yaw * drift < 0) d -= sign(yaw) * Math.min(Math.abs(yaw), 1.5) * over * this.mass * 16 * help; d += sign(drift) * over * over * this.mass * 9 * help; }
      this.tx += ux * d; this.ty += uy * d; this.tz += uz * d; }
    else if (!grounded) { this.tx -= this.wx * this.mass * .5; this.ty -= this.wy * this.mass * .5; this.tz -= this.wz * this.mass * .5; }
  }
  shift(g) { if (g === this.gear) return; this.gear = g; this.shiftT = this.spec.shift || .22; this.shifted = true; }
}
