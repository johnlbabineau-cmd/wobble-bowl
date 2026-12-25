// Online play when the game is hosted outside Claude, such as on GitHub Pages: browsers connect straight to each other through PeerJS.
// It has the same shape as the room the Claude version uses, so net.js does not care which one it was given.
const PRE = 'panelbeater1-', MAX = 12, QUIET = 15000, KEYS = new Set(['n', 't', 'h', 'car', 'up', 'tn', 'lv', 'q', 'go', 'c', 'h2']), HOSTONLY = ['h', 'q', 'go'];
const ICE = { config: { iceServers: [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] }, { urls: ['turn:eu-0.turn.peerjs.com:3478', 'turn:us-0.turn.peerjs.com:3478'], username: 'peerjs', credential: 'peerjsp' }], sdpSemantics: 'unified-plan' } };
const BLOCKED = 'Could not connect. Some school and work networks block this. Try another network, or have someone else host.';
let lib = null;
const load = () => self.Peer ? Promise.resolve() : lib ||= new Promise((ok, no) => { const s = document.createElement('script'); s.src = new URL('lib/peerjs.min.js', document.baseURI); s.onload = ok; s.onerror = () => { lib = null; no(new Error('Online play could not load. Check the connection and reload.')); }; document.head.append(s); });
export const newCode = () => Array.from({ length: 5 }, () => 'abcdefghjkmnpqrstuvwxyz'[Math.random() * 23 | 0]).join('');
export const cleanCode = s => String(s || '').toLowerCase().replace(/^.*join=/, '').replace(/[^a-z0-9]/g, '').slice(0, 12);
export const inviteUrl = code => location.origin + location.pathname + '#join=' + code;

class PeerRoom {
  constructor(host) { this.host = host; this.P = new Map(); this.C = new Map(); this.cb = null; this.err = null; this.id = null; this.n = 0; this.seen = new Map(); this.dead = false; }
  open(code) {
    return new Promise((ok, no) => {
      let done = false; const opt = self.PEER_OPTS || ICE, p = this.peer = this.host ? new Peer(PRE + code, opt) : new Peer(opt);
      const fail = m => { if (done) return; done = true; this.leave(); no(new Error(m)); }; this.tm = setTimeout(() => fail(BLOCKED), 20000);
      const good = () => { if (done) return; done = true; clearTimeout(this.tm); this.beat = setInterval(() => this.pulse(), 2500); ok(this); };
      p.on('error', e => { if (!done) fail(e.type === 'peer-unavailable' ? 'No game with that code. Check it, or ask your friend to host again.' : e.type === 'unavailable-id' ? 'That code is in use. Try hosting again.' : BLOCKED); });
      p.on('disconnected', () => { if (!this.dead && !p.destroyed) setTimeout(() => { try { if (!this.dead) p.reconnect(); } catch { } }, 2000); }); // only the introduction service; games carry on
      p.on('open', id => { if (this.id) return; this.id = id; this.P.set(id, {}); if (this.host) { p.on('connection', c => this.guest(c)); good(); } else { this.wire(p.connect(PRE + code, { label: 'main', reliable: true, serialization: 'json' }), good); this.wire(p.connect(PRE + code, { label: 'fast', reliable: false, serialization: 'json' })); } });
    });
  }
  guest(c) { // host side: somebody has arrived
    if (c.label === 'main' && this.C.size >= MAX - 1 && !this.C.has(c.peer)) { c.on('open', () => { c.send({ full: 1 }); setTimeout(() => c.close(), 400); }); return; }
    this.wire(c, () => { if (c.label !== 'main') return; this.P.set(c.peer, {}); c.send({ all: [...this.P].filter(q => q[0] !== c.peer), host: this.id }); this.emit(); });
  }
  wire(c, opened) {
    c.on('open', () => { const o = this.C.get(c.peer) || {}; o[c.label === 'fast' ? 'fast' : 'main'] = c; o.t = performance.now(); this.C.set(c.peer, o); opened?.(); });
    c.on('data', d => { const o = this.C.get(c.peer); if (o) o.t = performance.now(); if (d && typeof d === 'object') this.got(c.peer, d, c.label === 'fast'); });
    if (c.label === 'main') { c.on('close', () => this.gone(c.peer)); c.on('error', () => this.gone(c.peer)); }
  }
  got(from, d, fast) {
    if (d.full) { this.fatal('That game is full.'); return; }
    if (this.host) { if (!d.p || typeof d.p !== 'object') return; for (const k of HOSTONLY) delete d.p[k]; if (this.late(from, d)) return; this.merge(from, d.p); this.cast({ i: from, p: d.p, s: d.s }, fast, from); this.emit(); return; }
    if (Array.isArray(d.all)) { this.hostId = from; for (const e of d.all) if (Array.isArray(e) && typeof e[0] === 'string') this.merge(e[0], e[1] || {}); }
    else if (typeof d.x === 'string') this.P.delete(d.x);
    else if (typeof d.i === 'string' && d.p && typeof d.p === 'object' && d.i !== this.id) { if (d.i !== from) for (const k of HOSTONLY) delete d.p[k]; if (this.late(d.i, d)) return; this.merge(d.i, d.p); } else return;
    this.emit();
  }
  late(id, d) { if (typeof d.s !== 'number') return false; if (d.s <= (this.seen.get(id) || 0)) return true; this.seen.set(id, d.s); return false; } // fast messages can overtake each other
  merge(id, p) { let o = this.P.get(id); if (!o) { if (this.host || this.P.size > 32) return; this.P.set(id, o = {}); } for (const k of Object.keys(p)) if (KEYS.has(k)) { if (p[k] === null) delete o[k]; else o[k] = p[k]; } }
  cast(m, fast, but) { for (const [id, o] of this.C) { if (id === but) continue; const c = fast && o.fast?.open ? o.fast : o.main; if (fast && c?.dataChannel?.bufferedAmount > 60000) continue; try { if (c?.open) c.send(m); } catch { } } }
  async presence(p) { if (this.dead) return; this.merge(this.id, p); const fast = Object.keys(p).every(k => k === 'c' || k === 'h2') && p.c !== null; const m = { p }; if (fast) m.s = ++this.n; if (this.host) m.i = this.id; this.cast(m, fast); this.emit(); }
  onPeers(cb, err) { this.cb = cb; this.err = err; this.emit(); return () => { this.cb = this.err = null; }; }
  emit() { if (this.queued) return; this.queued = true; queueMicrotask(() => { this.queued = false; this.cb?.({ peers: [...this.P].map(([peer, presence]) => ({ peer, sameTab: peer === this.id, kind: 'viewer', presence })) }); }); }
  pulse() { const now = performance.now(); if (this.lastBeat && now - this.lastBeat > 9000) for (const o of this.C.values()) o.t = now; this.lastBeat = now; this.cast({ b: 1 }); for (const [id, o] of [...this.C]) if (now - o.t > QUIET) this.gone(id); } // a laptop waking up is not everybody leaving
  gone(id) { if (this.dead || !this.C.has(id)) return; const o = this.C.get(id); this.C.delete(id); try { o.main?.close(); o.fast?.close(); } catch { } if (!this.host) return this.fatal(); this.P.delete(id); this.seen.delete(id); this.cast({ x: id }); this.emit(); }
  fatal(m) { const e = this.err; this.leave(); e?.(m); }
  async leave() { if (this.dead) return; this.dead = true; clearInterval(this.beat); clearTimeout(this.tm); const p = this.peer; setTimeout(() => { try { p?.destroy(); } catch { } }, 60); }
}
export const peerLobby = () => load().then(() => ({ peer: true, onPeers(cb) { cb({ peers: [] }); return () => { }; }, async presence() { }, join: (code, host) => new PeerRoom(host).open(code) }));
