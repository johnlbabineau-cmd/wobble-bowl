// What a caravan looks like, before and after.
import * as THREE from '../lib/three.module.min.js';
import { clamp } from './util.js';
const Q = new THREE.Quaternion(), V = new THREE.Vector3(), O = [0, 0, 0];
const NAMES = ['Dunroamin', 'The Weekender', 'Breezy 400', 'Costa Notmuch', 'Mildew Classic', 'Wanderlost', 'Drizzle Deluxe', 'Nana\'s Pride', 'Lay-by Royale', 'Sunny Interval', 'Damp Squire', 'Tin Holiday'];
export const VAN = { hx: 1.0, hy: .98, hz: 2.0, cy: .42, cg: .95, r: .33 };
function skin(col, k) {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 512; const x = c.getContext('2d'); const cream = ['#efe9d8', '#e4e6e0', '#f3e6c4', '#dfe7ea'][k % 4]; x.fillStyle = cream; x.fillRect(0, 0, 1024, 512);
  const win = (a, b, w, h) => { x.fillStyle = '#22292e'; x.fillRect(a - 5, b - 5, w + 10, h + 10); const g = x.createLinearGradient(a, b, a + w, b + h); g.addColorStop(0, '#6d8b98'); g.addColorStop(.5, '#2f4450'); g.addColorStop(1, '#4d6a78'); x.fillStyle = g; x.fillRect(a, b, w, h); x.fillStyle = ['#d98a5a', '#b7c46b', '#d8c25a', '#c97f9d'][k % 4]; for (const s of [0, 1]) { x.beginPath(); const p = s ? a + w : a, d = s ? -1 : 1; x.moveTo(p, b); x.lineTo(p + d * w * .3, b); x.quadraticCurveTo(p + d * w * .12, b + h * .6, p + d * w * .14, b + h); x.lineTo(p, b + h); x.fill(); } };
  // side, 640 x 512
  x.fillStyle = col; x.fillRect(0, 300, 640, 46); x.fillStyle = '#26262a'; x.fillRect(0, 354, 640, 9); x.strokeStyle = 'rgba(0,0,0,.13)'; x.lineWidth = 2; for (let y = 372; y < 512; y += 16) { x.beginPath(); x.moveTo(0, y); x.lineTo(640, y); x.stroke(); } win(60, 130, 170, 120); win(430, 130, 150, 120); x.fillStyle = '#d9d3c1'; x.fillRect(285, 90, 104, 372); x.strokeStyle = '#55524a'; x.lineWidth = 4; x.strokeRect(285, 90, 104, 372); win(305, 130, 64, 86); x.fillStyle = '#333'; x.fillRect(366, 280, 12, 30);
  x.fillStyle = '#26262a'; x.font = '700 34px "Barlow Condensed", sans-serif'; x.fillText(NAMES[k % NAMES.length], 56, 290); for (let i = 0; i < 26; i++) { x.fillStyle = `rgba(96,72,40,${.05 + (i % 5) * .02})`; const X = (i * 97 + k * 31) % 640; x.fillRect(X, 460 - (i * 13) % 60, 3 + i % 4, 60); }
  // ends, 384 x 512
  x.fillStyle = col; x.fillRect(640, 300, 384, 46); win(700, 110, 264, 140); x.fillStyle = '#b6281e'; x.fillRect(664, 420, 40, 26); x.fillRect(960, 420, 40, 26); x.fillStyle = '#f0d23a'; x.fillRect(782, 408, 100, 38); x.fillStyle = '#222'; x.font = '700 30px "Barlow Condensed", sans-serif'; x.textAlign = 'center'; x.fillText('SL0W 1', 832, 437);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
function shell() {
  const { hx, hy, hz, cy } = VAN, g = new THREE.BoxGeometry(hx * 2, hy * 2, hz * 2, 7, 8, 14), P = g.attributes.position, U = g.attributes.uv, N = g.attributes.normal, r = .62;
  for (let i = 0; i < P.count; i++) {
    let x = P.getX(i), y = P.getY(i), z = P.getZ(i); const nx = N.getX(i), ny = N.getY(i), nz = N.getZ(i); if (Math.abs(nx) > .5) U.setXY(i, (nx > 0 ? .5 - z / hz / 2 : .5 + z / hz / 2) * .625, .5 + y / hy / 2); else if (Math.abs(nz) > .5) U.setXY(i, .625 + (.5 + x / hx / 2 * Math.sign(nz)) * .375, .5 + y / hy / 2); else U.setXY(i, .02, .97);
    for (const top of [1, 0]) { const R = top ? r : .25, a = Math.abs(z) - (hz - R), b = (top ? y : -y) - (hy - R); if (a > 0 && b > 0) { const k = Math.max(a, b) / Math.hypot(a, b); z = Math.sign(z) * (hz - R + a * k); y = (top ? 1 : -1) * (hy - R + b * k); } } x *= 1 - .05 * clamp((y + hy) / hy - 1, 0, 1); P.setXYZ(i, x, y + cy, z);
  } g.computeVertexNormals(); return g;
}
let SH, JUNK; const FR = new THREE.MeshStandardMaterial({ color: 0x2a2b2e, roughness: .7, metalness: .5 }), TY = new THREE.MeshStandardMaterial({ color: 0x17171a, roughness: .9 }), HB = new THREE.MeshStandardMaterial({ color: 0xcfcfca, roughness: .5, metalness: .4 });
const m = c => new THREE.MeshStandardMaterial({ color: c, roughness: .75 });
export class VanView {
  constructor(van, livery, k) {
    this.van = van; this.prev = new Float64Array(7); this.root = new THREE.Group(); this.mat = new THREE.MeshStandardMaterial({ map: skin(livery?.a || '#d8371f', k), roughness: .5, metalness: .08, side: THREE.DoubleSide, flatShading: true }); SH ||= shell(); this.body = new THREE.Mesh(SH.clone(), this.mat); this.body.castShadow = this.body.receiveShadow = true;
    const box = (w, h, l, x, y, z, ry = 0) => { const q = new THREE.Mesh(new THREE.BoxGeometry(w, h, l), FR); q.position.set(x, y, z); q.rotation.y = ry; q.castShadow = true; this.root.add(q); }; const y = -.56; this.floor = new THREE.Mesh(new THREE.BoxGeometry(1.9, .05, 3.9), m(0x8a6a42)); this.floor.position.y = y + .07; this.floor.castShadow = true; this.root.add(this.floor); box(.09, .1, 4, .6, y, 0); box(.09, .1, 4, -.6, y, 0); box(.08, .09, 1.3, .3, y, 2.52, -.48); box(.08, .09, 1.3, -.3, y, 2.52, .48); box(1.8, .08, .08, 0, y - .03, 0); box(.12, .3, .12, 0, y, 3.1);
    this.wh = [1, -1].map(s => { const q = new THREE.Group(), t = new THREE.Mesh(new THREE.CylinderGeometry(VAN.r, VAN.r, .19, 18), TY), h = new THREE.Mesh(new THREE.CylinderGeometry(.17, .17, .2, 10), HB); t.rotation.z = h.rotation.z = Math.PI / 2; t.castShadow = true; q.add(t, h); q.position.set(s * .93, -VAN.cg + VAN.r, -.05); this.root.add(q); return q; }); this.root.add(this.body); this.spin = 0; this.bust = false;
  }
  reset() { this.bust = false; this.body.visible = true; this.body.geometry.dispose(); this.body.geometry = SH.clone(); }
  dent(x, y, z, dx, dy, dz, dv) { const P = this.body.geometry.attributes.position, a = P.array, r = clamp(.55 + dv * .07, .6, 1.5), k = clamp(dv * .055, .04, .5); for (let i = 0; i < a.length; i += 3) { const d = Math.hypot(a[i] - x, a[i + 1] - y, a[i + 2] - z); if (d > r) continue; const f = (1 - d / r) ** 1.2 * k * (.7 + .5 * Math.abs(Math.sin(a[i] * 7.1 + a[i + 1] * 9.3 + a[i + 2] * 5.7))); a[i] = clamp(a[i] + dx * f, -1.1, 1.1); a[i + 1] = clamp(a[i + 1] + dy * f, -.6, 1.45); a[i + 2] = clamp(a[i + 2] + dz * f, -2.05, 2.05); } P.needsUpdate = true; }
  pop(deb) { // everything comes out
    if (this.bust) return; this.bust = true; this.body.visible = false; const b = this.van, q = Q.set(b.qx, b.qy, b.qz, b.qw).clone(), fly = (geo, mat, x, y, z, size, k = 1) => { b.toWorld(x, y, z, O); const l = Math.hypot(x, z) || 1; b.dirWorld(x / l * 4 * k, 0, z / l * 3 * k, V); deb.add(new THREE.Mesh(geo, mat), O[0], O[1], O[2], q, b.vx * .75 + V.x + (Math.random() - .5) * 3, b.vy + 2.5 + Math.random() * 4, b.vz * .75 + V.z + (Math.random() - .5) * 3, size); };
    const uv = (g, u0, u1, v0, v1) => { const U = g.attributes.uv; for (let i = 0; i < U.count; i++) U.setXY(i, u0 + (u1 - u0) * U.getX(i), v0 + (v1 - v0) * U.getY(i)); return g; };
    for (const s of [1, -1]) for (const h of [0, 1]) fly(uv(new THREE.BoxGeometry(.04, 1.8, 1.95), h * .3125, h * .3125 + .3125, 0, 1), this.mat, s, .4, (h ? -1 : 1) * s, [.02, .9, .97]);
    for (const s of [1, -1]) fly(uv(new THREE.BoxGeometry(1.9, 1.6, .04), .625, 1, 0, 1), this.mat, 0, .4, s * 2, [.95, .8, .02]); for (const s of [1, -1]) fly(uv(new THREE.BoxGeometry(1.9, .04, 1.9), 0, .02, .95, .99), this.mat, .1, 1.3, s, [.95, .02, .95]);
    JUNK ||= [[() => new THREE.BoxGeometry(1.3, .2, 1.9), m(0xd9c9d6), [.65, .1, .95]], [() => new THREE.CylinderGeometry(.2, .16, .42, 12), m(0xf4f4f0), [.2, .21, .2]], [() => new THREE.BoxGeometry(.5, .8, .5), m(0xeeeeea), [.25, .4, .25]], [() => new THREE.BoxGeometry(.7, .05, 1.1), m(0x8a5a30), [.35, .03, .55]], [() => new THREE.ConeGeometry(.16, .5, 9), m(0xd23a26), [.16, .25, .16]], [() => new THREE.BoxGeometry(.5, .4, .1), m(0x24262a), [.25, .2, .05]], [() => new THREE.BoxGeometry(.45, .3, .3), m(0x2f7fb8), [.22, .15, .15]], [() => new THREE.CylinderGeometry(.13, .13, .5, 10), m(0x3a62b8), [.13, .25, .13]]];
    for (const [g, mt, sz] of JUNK) if (Math.random() < .8) fly(g(), mt, (Math.random() - .5) * 1.4, .1, (Math.random() - .5) * 3, sz, .7);
  }
  save() { const b = this.van, p = this.prev; p[0] = b.px; p[1] = b.py; p[2] = b.pz; p[3] = b.qx; p[4] = b.qy; p[5] = b.qz; p[6] = b.qw; }
  update(dt, a) { const b = this.van, p = this.prev; if (Math.abs(p[0] - b.px) + Math.abs(p[2] - b.pz) > 3) this.save(); this.root.position.set(p[0] + (b.px - p[0]) * a, p[1] + (b.py - p[1]) * a, p[2] + (b.pz - p[2]) * a); Q.set(p[3], p[4], p[5], p[6]); this.root.quaternion.set(b.qx, b.qy, b.qz, b.qw); Q.slerp(this.root.quaternion, a); this.root.quaternion.copy(Q); this.spin += (b.vx * b.R[6] + b.vz * b.R[8]) / VAN.r * dt; for (let i = 0; i < 2; i++) { this.wh[i].rotation.x = this.spin; const y = -VAN.cg + VAN.r + clamp((b.comp?.[i] ?? .15) - .15, -.12, .16); this.wh[i].position.y += (y - this.wh[i].position.y) * Math.min(1, dt * 20 || 1); } }
  dispose() { this.mat.map.dispose(); this.mat.dispose(); }
}
