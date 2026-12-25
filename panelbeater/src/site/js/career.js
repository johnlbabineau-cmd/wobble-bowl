// The season, the shop, prize money and saved progress.
import { CARS, CAR, rating } from './specs.js';
import { TRACKS } from './tracks.js';
import { liveryFrom } from './carmesh.js';
import { clamp, rng } from './util.js';

export const UPS = {
  engine: { name: 'Engine', max: 5, cost: .16, info: 'More shove. Each stage adds 8% torque.' },
  tyres: { name: 'Tyres', max: 4, cost: .1, info: 'Softer rubber. 3% more grip a stage.' },
  armour: { name: 'Armour', max: 4, cost: .09, info: 'Welded plate and pipe. Takes hits better, weighs 35 kg a stage.' },
  susp: { name: 'Suspension', max: 3, cost: .08, info: 'Stiffer springs and thicker bars. Less wallow.' },
  brakes: { name: 'Brakes', max: 3, cost: .06, info: 'Bigger discs, 12% more bite a stage.' },
  diet: { name: 'Strip-out', max: 3, cost: .08, info: 'Seats, carpets, dignity: all gone. 3% lighter a stage.' },
};
export const upCost = (id, k, lv) => Math.round((Math.max(CAR[id].price, 2200) * UPS[k].cost * (1 + lv * .75)) / 10) * 10;
export function tuneOf(c) { const u = c.up || {}, t = c.tune || {}, s = CAR[c.id]; return { torque: 1 + (u.engine || 0) * .08, grip: 1 + (u.tyres || 0) * .03, addMass: (u.armour || 0) * 35 * (s.mass / 1500) - (u.diet || 0) * .03 * s.mass, spring: (1 + (u.susp || 0) * .13) * (t.spring || 1), damp: 1 + (u.susp || 0) * .1, arb: (1 + (u.susp || 0) * .22) * (t.arb || 1), brake: 1 + (u.brakes || 0) * .12, final: t.final || 1, offroad: t.mud ? .07 : 0 }; }
export const armourOf = c => (c.up?.armour || 0) * .24;
export const carRating = c => rating(CAR[c.id], tuneOf(c));

const E = (id, name, track, mode, o) => ({ id, name, track, mode, n: 12, skill: .9, aggr: .45, cash: 900, goal: 3, laps: undefined, time: 'day', cls: 'C', ...o });
export const SEASON = [
  { id: 'c1', name: 'Fairground nobodies', need: 0, blurb: 'Borrowed cars, borrowed helmets. Nobody knows your name yet.', ev: [
    E('c1a', 'First timers\' heat', 'cinder', 'race', { n: 8, laps: 4, skill: .76, aggr: .25, cash: 600, tip: 'Finish in the top three. Lift off before the bends and let the slide do the turning.' }),
    E('c1b', 'Mudbowl virgins', 'mudbowl', 'derby', { n: 8, aggr: .4, cash: 800, tip: 'Hit people with your boot, not your bonnet. Your engine lives in the bonnet.' }),
    E('c1c', 'Crosskeys scramble', 'crosskeys', 'race', { n: 10, laps: 3, skill: .77, time: 'gold', cash: 900 }),
    E('c1d', 'Mower madness', 'cinder', 'race', { n: 12, laps: 3, lend: 'mower', cars: ['mower'], cash: 700, skill: .75, tip: 'Mowers supplied. Do not eat the grass.' }),
    E('c1e', 'Park day', 'millrace', 'race', { n: 10, laps: 2, skill: .78, time: 'grey', cash: 1000 }) ] },
  { id: 'c2', name: 'County regulars', need: 9, blurb: 'You have a number on your door and at least one enemy.', ev: [
    E('c2a', 'Quarry quickstep', 'bonepit', 'race', { n: 12, laps: 3, skill: .85, cash: 1500 }),
    E('c2b', 'Last one out', 'cinder', 'elim', { n: 12, skill: .9, time: 'night', cash: 1600, tip: 'Every 20 seconds the car in last place is scrapped. Do not be that car.' }),
    E('c2c', 'Scrap heap scuffle', 'heap', 'scrap', { n: 12, cash: 1700, tip: 'Three minutes, most points wins. Wrecks are worth 250.' }),
    E('c2d', 'Timber run', 'fell', 'race', { n: 12, laps: 2, skill: .85, cls: 'B', time: 'gold', cash: 1900 }),
    E('c2e', 'Three wheels good', 'crosskeys', 'race', { n: 12, laps: 2, lend: 'trilby', cars: ['trilby'], cash: 1400, skill: .82, tip: 'Trilbies supplied. Two hands on the wheel, two eyes on the horizon.' }),
    E('c2g', 'Sofa so good', 'millrace', 'race', { n: 12, laps: 2, lend: 'settee', cars: ['settee'], cash: 1500, skill: .83, tip: 'Sofas supplied. Three seats, one seatbelt.' }),
    E('c2k', 'Barn dance', 'hollow', 'race', { n: 12, laps: 2, skill: .85, time: 'gold', cash: 1700, tip: 'The barns are wide enough for two and a half cars. The corn is a shortcut only if you hit nothing in it.' }),
    E('c2f', 'Loaf derby', 'drum', 'derby', { n: 10, lend: 'bremer', cars: ['bremer'], cash: 1500 }) ] },
  { id: 'c3', name: 'Known to the marshals', need: 20, blurb: 'The crowd cheer when you arrive, mostly in anticipation.', ev: [
    E('c3a', 'Dockside dash', 'switchyard', 'race', { n: 14, laps: 3, skill: .93, cls: 'B', time: 'dusk', cash: 2600 }),
    E('c3b', 'Dogbone duel', 'dogbone', 'race', { n: 14, laps: 3, skill: .92, aggr: .6, time: 'haze', cash: 2800, tip: 'The straight is shared. Keep to your side, or do not.' }),
    E('c3c', 'Pond hockey', 'pond', 'derby', { n: 14, time: 'snow', cash: 2600 }),
    E('c3d', 'Teams of idiots', 'crosskeys', 'teamrace', { n: 16, laps: 3, team: 1, cash: 2700, goal: 1, tip: 'Your team scores together. Look at the roof colours before you ram.' }),
    E('c3e', 'Ice breaker', 'frostmere', 'race', { n: 14, laps: 2, skill: .92, cls: 'B', time: 'snow', cash: 3000 }),
    E('c3g', 'Loop virgins', 'madhaven', 'race', { n: 10, laps: 2, skill: .9, cls: 'B', time: 'gold', cash: 3000, tip: 'Hit the loop flat out in the marked lane and keep your foot in. The car steers itself round. The jump does not.' }),
    E('c3k', 'Round-up', 'corral', 'derby', { n: 14, cls: 'C', time: 'gold', cash: 2500 }),
    E('c3f', 'School run', 'thunderdish', 'race', { n: 10, laps: 3, lend: 'cheese', cars: ['cheese'], cash: 2600, tip: 'Eleven tonnes, one brake pedal.' }) ] },
  { id: 'c4', name: 'Heavy metal', need: 34, blurb: 'Proper engines, proper prize money, improper driving.', ev: [
    E('c4a', 'Thunder 100', 'thunderdish', 'race', { n: 20, laps: 5, skill: .97, cls: 'A', time: 'night', cash: 4600 }),
    E('c4b', 'Saltlick sprint', 'saltlick', 'race', { n: 16, laps: 2, skill: .96, cls: 'B', time: 'haze', cash: 4200 }),
    E('c4c', 'Pier pressure', 'slab', 'derby', { n: 12, time: 'dusk', cash: 4000, tip: 'No walls. If you cannot wreck them, push them.' }),
    E('c4k', 'Cleared for take-off', 'airfield', 'race', { n: 20, laps: 3, skill: .97, cls: 'A', time: 'storm', cash: 4600 }),
    E('c4d', 'Wet Wednesday', 'millrace', 'race', { n: 16, laps: 3, skill: .96, cls: 'B', time: 'rain', cash: 4300 }),
    E('c4e', 'Buses versus everybody', 'mudbowl', 'derby', { n: 14, cars: ['cheese', 'pico', 'pico', 'trilby', 'pico', 'mower'], cash: 4400, time: 'night' }),
    E('c4g', 'Monster muster', 'heap', 'derby', { n: 10, lend: 'kong', cars: ['kong', 'dray', 'halden', 'pico', 'longbed'], time: 'gold', cash: 4300, tip: 'You get the monster truck. Try to look surprised.' }),
    E('c4h', 'Harvest festival', 'mudbowl', 'scrap', { n: 14, lend: 'reaper', cars: ['reaper', 'cone', 'limo', 'hearse', 'bremer'], cash: 4200, time: 'gold', tip: 'Combine harvester supplied. Front end first, for once.' }),
    E('c4f', 'Quarry elimination', 'bonepit', 'elim', { n: 16, skill: .96, cls: 'B', time: 'gold', cash: 4500 }) ] },
  { id: 'c5', name: 'The Harrow Cup', need: 49, blurb: 'Last weekend of the season. Win it and they engrave your name, probably spelt wrong.', ev: [
    E('c5a', 'Cup round one: Fell', 'fell', 'race', { n: 18, laps: 3, skill: 1.0, cls: 'A', time: 'rain', cash: 7000 }),
    E('c5b', 'Cup round two: Drum', 'drum', 'derby', { n: 14, aggr: .8, cls: 'B', time: 'night', cash: 7000 }),
    E('c5c', 'Cup round three: Eight', 'crosskeys', 'race', { n: 24, laps: 4, skill: 1.0, aggr: .7, cls: 'A', time: 'night', cash: 8000 }),
    E('c5e', 'Cup round four: Madhaven', 'madhaven', 'race', { n: 20, laps: 4, skill: 1.0, aggr: .6, cls: 'A', time: 'dusk', cash: 9000 }),
    E('c5d', 'Cup final: Thunderdish', 'thunderdish', 'race', { n: 24, laps: 8, skill: 1.02, aggr: .65, cls: 'A', time: 'gold', cash: 15000, goal: 1, tip: 'Win it. That is the whole plan.' }) ] },
];
const rd = (track, mode, time, laps) => ({ track, mode, time, laps });
const cup = (c, id, name, cash, o) => SEASON[c].ev.push(E(id, name, o.rounds[0].track, o.rounds[0].mode, { cash, ...o }));
cup(0, 'k1', 'Harvest Fayre Trophy', 1600, { n: 10, skill: .86, tip: 'Three rounds, same drivers, points for every finish. Your car is patched up between rounds.', rounds: [rd('cinder', 'race', 'day', 3), rd('mudbowl', 'derby', 'gold'), rd('crosskeys', 'race', 'dusk', 3)] });
cup(1, 'k2', 'County Cup', 3000, { n: 12, skill: .91, rounds: [rd('bonepit', 'race', 'day', 2), rd('drum', 'bomb', 'grey'), rd('cinder', 'race', 'night', 5)] });
cup(2, 'k3', 'Winter Wobble', 5200, { n: 14, skill: .94, cls: 'B', rounds: [rd('frostmere', 'race', 'snow', 2), rd('pond', 'king', 'day'), rd('switchyard', 'race', 'grey', 3)] });
cup(3, 'k4', 'Scrap Iron Series', 8500, { n: 16, skill: .97, cls: 'B', rounds: [rd('madhaven', 'race', 'day', 2), rd('heap', 'derby', 'gold'), rd('dogbone', 'race', 'haze', 3), rd('slab', 'bomb', 'dusk')] });
SEASON[1].ev.push(E('c2h', 'Pass the parcel', 'mudbowl', 'bomb', { n: 12, cash: 1600, time: 'gold', tip: 'If you have the bomb, hit someone. If you do not, be somewhere else.' }));
SEASON[2].ev.push(E('c3h', 'King of the heap', 'heap', 'king', { n: 12, cash: 2700, tip: 'You only score while you are alone in the ring. Evict everybody.' }));
SEASON[2].ev.push(E('c3y', 'Health and safety', 'breaker', 'derby', { n: 12, cls: 'B', cash: 2900, tip: 'The wrecking balls swing on a timetable. Learn it, then park somebody under it.' }));
SEASON[3].ev.push(E('c4y', 'Danger money', 'breaker', 'scrap', { n: 14, cls: 'B', time: 'night', cash: 4800 }));
SEASON[1].ev.push(E('c2b2', 'Bath night', 'crosskeys', 'race', { n: 14, laps: 2, lend: 'tub', cars: ['tub'], cash: 1500, skill: .82, time: 'gold', tip: 'Baths supplied. Please do not lose the duck.' }));
SEASON[2].ev.push(E('c3n', 'Blue light run', 'switchyard', 'race', { n: 10, laps: 2, lend: 'blaze', cars: ['blaze', 'cheese'], cash: 2900, skill: .92, time: 'dusk', tip: 'Fire engines against school buses, on the narrowest track there is.' }));
SEASON[1].ev.push(E('c2q', 'Public enemy', 'heap', 'hunt', { n: 6, aggr: .8, cash: 1900, tip: 'They all want you and nobody else. Keep moving, use the mounds, and let them hit each other.' }));
SEASON[3].ev.push(E('c4q', 'Reaped', 'corral', 'hunt', { n: 4, cars: ['reaper'], cash: 4700, time: 'dusk', tip: 'Three combine harvesters. You. A field. Two minutes.' }));
SEASON[1].ev.push(E('c2r', 'Road closed', 'highst', 'race', { n: 12, laps: 2, skill: .85, cash: 1800, tip: 'Kerbs, phone boxes and somebody\'s cafe tables. Only the houses will stop you.' }));
SEASON[3].ev.push(E('c4r', 'Late-night shopping', 'highst', 'race', { n: 18, laps: 3, skill: .98, aggr: .7, cls: 'A', time: 'night', cash: 5000 }));
SEASON[1].ev.push(E('c2f2', 'Sunday league', 'pitch', 'ball', { n: 6, team: 1, skill: .85, cash: 1900, tip: 'Hit the ball low and hard. The one in goal is on your side, allegedly.' }));
SEASON[2].ev.push(E('c3f2', 'Cup replay', 'pitch', 'ball', { n: 8, team: 1, skill: .97, cls: 'B', time: 'night', cash: 3000 }));
SEASON[1].ev.push(E('c2w', 'Crazy golf', 'golf', 'race', { n: 12, laps: 2, skill: .87, cash: 1800, tip: 'The windmill only covers the middle. The edges are safe, unless somebody else has read this too.' }));
SEASON[3].ev.push(E('c4w', 'Hole in one', 'golf', 'race', { n: 18, laps: 4, skill: .98, aggr: .7, cls: 'A', time: 'gold', cash: 4900 }));
SEASON[1].ev.push(E('c2t', 'Bank holiday traffic', 'cinder', 'tow', { n: 10, laps: 4, skill: .84, aggr: .5, cash: 1900, tip: 'Everyone has a caravan. Yours is worth money if it survives. Theirs are worth points if they do not.' }));
SEASON[3].ev.push(E('c4t', 'Site full', 'airfield', 'tow', { n: 14, laps: 2, skill: .96, aggr: .75, cls: 'B', cash: 4600, time: 'gold', tip: 'Fourteen caravans, two laps, no pitches left.' }));
export const CUP_PTS = [15, 12, 10, 8, 7, 6, 5, 4, 3, 2, 1];
export function daily(now = new Date()) { // one event a day, the same for everybody
  const key = now.getFullYear() * 10000 + (now.getMonth() + 1) * 100 + now.getDate(), R = rng(key), arena = R() < .4, t = R.pick(TRACKS.filter(q => !q.custom && (q.kind === 'arena') === arena)), mode = arena ? t.arena.pitch ? 'ball' : R.pick(['derby', 'scrap', 'bomb', 'king', 'hunt']) : R.pick(['race', 'race', 'elim', 'teamrace']), car = R.pick(CARS), times = t.theme === 'snow' ? ['snow', 'day', 'night'] : t.theme === 'desert' ? ['haze', 'gold', 'dusk'] : ['day', 'gold', 'rain', 'dusk', 'night', 'grey', 'storm', 'fog']; const S = car.cls === 'S' || R() < .35; return { id: 'daily', key, name: 'Today\'s event', track: t.id, mode, n: R.int(8, 16), laps: arena || mode === 'elim' ? undefined : Math.max(1, Math.round((t.laps || 3) * .7)), time: R.pick(times), lend: car.id, cars: S ? [car.id] : CARS.filter(c => c.cls === car.cls).map(c => c.id), skill: .94, aggr: R.range(.3, .8), cash: 1200, team: mode === 'teamrace' || mode === 'ball' ? 1 : 0, reverse: !arena && R() < .25 && t.id !== 'switchyard' && !t.stunts, rule: R() < .55 ? R.pick(['drums', 'moon', 'bumper', 'glass', 'ice']) : '' };
}
export const EVENTS = Object.fromEntries(SEASON.flatMap(c => c.ev.map(e => [e.id, { ...e, chapter: c.id }])));
export const MEDALS = { cinder: [22.6, 24.4, 26.8], crosskeys: [36.6, 39.6, 43.4], millrace: [51.6, 55.8, 61.3], fell: [74.5, 79.5, 86], bonepit: [59.7, 64.6, 72], switchyard: [49.7, 53.8, 59], frostmere: [78.9, 85.3, 93.6], thunderdish: [25, 27, 29.6], dogbone: [38.9, 42.1, 46.9], saltlick: [77.5, 83.8, 92], madhaven: [46.2, 50, 57.2], hollow: [61.6, 66.6, 73.1], airfield: [60, 64.8, 71.1], golf: [51, 55.1, 60.5], highst: [47.8, 51.7, 56.7] }; // gold, silver, bronze lap in seconds
export const MNAME = ['Gold', 'Silver', 'Bronze'], MCASH = [2500, 1200, 600];
export const medalFor = (id, t) => { const m = MEDALS[id]; if (!m || !t) return -1; return m.findIndex(q => t <= q); };
export const starsFor = pos => pos === 1 ? 3 : pos === 2 ? 2 : pos === 3 ? 1 : 0;

const KEY = 'panelbeater.save.v1';
export const DEF_SET = { quality: 'high', units: 'mph', master: .8, sfx: 1, engine: .8, music: .45, crowd: .7, cam: 'chase', damage: 1, difficulty: 1, catchup: 1, abs: true, tc: .5, stab: .4, manual: false, slowmo: true, talk: true, voice: false, demo: true, reel: true, blur: 1, hudScale: 1, sens: 1, names: true, shake: 1 };
export function fresh() { return { v: 1, name: 'You', cash: 1500, xp: 0, cars: [{ id: 'dray', up: {}, tune: {}, lv: { ...liveryFrom(4), a: '#ec6a1c', b: '#fff4d8', c: '#ffffff', pattern: 'stripe', num: 27, rust: .35, rim: '#e8e8e8', rimStyle: 0 } }], cur: 0, done: {}, best: {}, riv: {}, day: {}, coach: {}, ghosts: {}, stats: { races: 0, wins: 0, wrecks: 0, derbies: 0, metres: 0, parts: 0 }, ach: {}, set: { ...DEF_SET }, keys: null, quick: null }; }
export class Save {
  constructor() { this.d = fresh(); this.ok = true; try { const s = localStorage.getItem(KEY); if (s) this.merge(JSON.parse(s)); } catch { this.ok = false; } }
  merge(o) { const f = fresh(); this.d = { ...f, ...o, set: { ...f.set, ...(o.set || {}) }, stats: { ...f.stats, ...(o.stats || {}) } }; this.d.cars = (this.d.cars || []).filter(c => CAR[c.id]); if (!this.d.cars.length) this.d.cars = f.cars; this.d.cur = clamp(this.d.cur | 0, 0, this.d.cars.length - 1); }
  write() { try { localStorage.setItem(KEY, JSON.stringify(this.d)); this.ok = true; } catch { this.ok = false; } }
  get car() { return this.d.cars[this.d.cur]; }
  get points() { return Object.values(this.d.done).reduce((a, e) => a + starsFor(e.pos), 0); }
  level() { return 1 + Math.floor(Math.sqrt(this.d.xp / 260)); }
  code() { return btoa(unescape(encodeURIComponent(JSON.stringify({ ...this.d, ghosts: {} })))); }
  load(code) { const o = JSON.parse(decodeURIComponent(escape(atob(code.trim())))); if (!o || o.v !== 1) throw 0; this.merge(o); this.write(); }
}
export function payout(sim, d, ev) { // prize breakdown after an event
  const n = sim.drivers.length, p = d.pos, base = ev?.cash || 1100, dnf = d.out && sim.m.kind === 'race'; const place = Math.round(base * (dnf ? .12 : p === 1 ? 1 : p === 2 ? .7 : p === 3 ? .5 : Math.max(.12, .42 * (1 - p / n))) / 10) * 10, dmg = Math.round(Math.min(900, d.dealt * 5) / 10) * 10, wr = d.wrecks * 120, clean = sim.m.kind === 'race' && !dnf && d.health > .85 ? 150 : 0; const rows = [['Finishing ' + (dnf ? 'nowhere' : 'place'), place]]; if (dmg > 0) rows.push(['Damage dealt', dmg]); if (wr) rows.push([`Wrecks caused (${d.wrecks})`, wr]); if (clean) rows.push(['Car still car-shaped', clean]); if (sim.goals) { const g = sim.goals; rows.push(...(g[d.team] ? [[`Team goals (${g[d.team]})`, g[d.team] * 60]] : [])); if (g[d.team] > g[1 - d.team]) rows.push(['Win bonus', Math.round(base * .06) * 10]); } if (sim.m.hunt) rows.push(['Seconds survived', Math.round((d.lasted || 0) * 5)]); if (sim.vans) { if (d.vans) rows.push([`Caravans ruined (${d.vans})`, d.vans * 90]); if (d.van.hitched && d.fin) rows.push([d.van.hp > 0 ? 'Caravan, slightly used' : 'One caravan floor', d.van.hp > 0 ? Math.round(120 + d.van.hp * 480) : 60]); } return { rows, total: rows.reduce((a, r) => a + r[1], 0), xp: Math.round(60 + (n - p) * 12 + d.score * .16 + (p === 1 ? 80 : 0)) };
}
export const ACH = [
  ['first', 'First blood', 'Wreck somebody'], ['win', 'Tin cup', 'Win any event'], ['roll', 'Rubber side up', 'Land on your roof'], ['three', 'Tripod', 'Finish a race on three wheels'], ['naked', 'Topless', 'Lose your bonnet, boot and both doors in one event'], ['five', 'Scrap merchant', 'Wreck five cars in one event'], ['fly', 'Air miles', 'Four seconds of air time in one event'], ['mower', 'Lawn enforcement', 'Win on a mower'], ['bus', 'Class dismissed', 'Wreck three cars with the bus'], ['clean', 'Sunday driver', 'Win a race without a scratch'], ['sunk', 'Swim club', 'End up in the sea'], ['trophy', 'Mantelpiece', 'Win any trophy series'], ['bomb', 'Hot hands', 'Win Hot potato'], ['king', 'Heap king', 'Win King of the heap'], ['loop', 'Full circle', 'Finish a race at Madhaven'], ['cup', 'Name on the cup', 'Win the Harrow Cup final'], ['all', 'Full garage', 'Own every vehicle'], ['fire', 'Well done', 'Finish a race on fire'], ['flat', 'Flat-pack', 'Destroy three caravans in one race'], ['tourer', 'Site inspector', 'Get your caravan home more or less whole'], ['seat', 'Ejector seat', 'Get thrown off something'], ['duck', 'Squeaky clean', 'Win in the bath'], ['hard', 'Hard hat', 'Win at the Breaker\'s Yard'], ['fore', 'Fore', 'Win at Crackpot Links'], ['medal', 'Gold standard', 'Earn a gold time on any track'], ['goal', 'Promotion', 'Win a game of Banger football'], ['hunt', 'Most wanted', 'Win Public enemy'], ['storm', 'Lightning rod', 'Win in a thunderstorm'], ['boom', 'Short fuse', 'Set off three explosive barrels in one event'],
];
