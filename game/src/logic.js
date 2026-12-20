// Mochi Drop Run — pure game logic: route data, parcel physics, judging.
// No DOM here, so the same module runs in the browser and in node tests.

export const LOW_PASS_ALT = 70; // metres: drop below this for the x2 bonus
export const PARCELS_PER_ROUTE = 3;

// Six dusk postal routes. Each has three island drop zones (18 total),
// its own palette and a steady crosswind the lead ring must correct for.
export const ROUTES = [
  {
    name: 'Apricot Bay', heading: 42, wind: 3.2,
    sky: ['#2e2a5e', '#7a4a7e', '#e8836b', '#ffc98a'], sea: ['#274b73', '#17365c'],
    sun: '#ffd9a0', land: '#3f7d5a', landHi: '#67a86b', sand: '#f2d5a0',
    zones: [
      { island: 'Pudding Isle', s: 950, x: -90, r: 210 },
      { island: 'Lantern Rock', s: 2150, x: 110, r: 190, lighthouse: true },
      { island: 'Mochi Village', s: 3350, x: -40, r: 240 },
    ],
  },
  {
    name: 'Violet Fjord', heading: 118, wind: -4.6,
    sky: ['#241f52', '#5b3a7d', '#c65d8f', '#ffb08a'], sea: ['#223f6e', '#142c52'],
    sun: '#ffc4a3', land: '#35685c', landHi: '#57997a', sand: '#e8cfa4',
    zones: [
      { island: 'Plum Holm', s: 900, x: 120, r: 200 },
      { island: 'Beacon Skerry', s: 2100, x: -120, r: 180, lighthouse: true },
      { island: 'Grape Harbour', s: 3300, x: 60, r: 235 },
    ],
  },
  {
    name: 'Peach Lagoon', heading: 205, wind: 5.4,
    sky: ['#3a2a63', '#96507c', '#f08a6d', '#ffd29b'], sea: ['#2b5a7d', '#1a4066'],
    sun: '#ffe3ae', land: '#4c8a58', landHi: '#7cb56a', sand: '#f6ddae',
    zones: [
      { island: 'Peach Atoll', s: 1000, x: -60, r: 230 },
      { island: 'Coral Post', s: 2200, x: 90, r: 185, lighthouse: true },
      { island: 'Sorbet Town', s: 3400, x: -110, r: 225 },
    ],
  },
  {
    name: 'Indigo Strait', heading: 286, wind: -6.2,
    sky: ['#1d1c4a', '#463a75', '#9a5b8f', '#f2a488'], sea: ['#1e3a66', '#10264a'],
    sun: '#ffbe96', land: '#2f6257', landHi: '#4c8f6f', sand: '#dfc69c',
    zones: [
      { island: 'Inkwell Isle', s: 920, x: 80, r: 195 },
      { island: 'Signal Rock', s: 2080, x: -90, r: 175, lighthouse: true },
      { island: 'Midnight Quay', s: 3280, x: 30, r: 240 },
    ],
  },
  {
    name: 'Rosewater Coast', heading: 164, wind: 2.4,
    sky: ['#40265e', '#a34f7d', '#ef7f7a', '#ffcf9e'], sea: ['#33547f', '#1f3a63'],
    sun: '#ffe0b0', land: '#55855a', landHi: '#86b96e', sand: '#f8e2b2',
    zones: [
      { island: 'Rose Holm', s: 980, x: -120, r: 215 },
      { island: 'Petal Light', s: 2180, x: 70, r: 190, lighthouse: true },
      { island: 'Jam Jar Port', s: 3380, x: 100, r: 230 },
    ],
  },
  {
    name: 'Amber Channel', heading: 331, wind: -3.8,
    sky: ['#33245c', '#7d4472', '#dd7a63', '#ffca8f'], sea: ['#2a4a74', '#18335c'],
    sun: '#ffd6a2', land: '#477a52', landHi: '#74a964', sand: '#f0d6a4',
    zones: [
      { island: 'Amber Cay', s: 940, x: 50, r: 205 },
      { island: 'Honey Beacon', s: 2120, x: -70, r: 185, lighthouse: true },
      { island: 'Toffee Village', s: 3320, x: -30, r: 245 },
    ],
  },
];

export const RUNWAY_S = 4650; // home strip, past the last drop zone
export const totalIslands = () => ROUTES.reduce((n, r) => n + r.zones.length, 0);

// --- parcel physics -------------------------------------------------------
// A parcel leaves with the plane's velocity, free-falls briefly, then the
// canopy opens: fall rate eases to a gentle terminal descent and the wind
// takes over horizontally. One integrator drives both the real parcel and
// the lead-ring prediction, so the ring is honest.
export function makeParcel(plane) {
  return {
    s: plane.s, x: plane.x, alt: plane.alt - 3,
    vs: plane.speed, vx: plane.latVel, valt: plane.climb,
    age: 0, open: 0, landed: false, trail: [],
  };
}

export function stepParcel(p, wind, dt) {
  p.age += dt;
  p.open = Math.min(1, Math.max(0, (p.age - 0.4) / 0.5));
  const g = 9.8;
  if (p.open < 1) {
    p.valt -= g * dt * (1 - p.open * 0.85);
  }
  // canopy drag pulls vertical speed toward a soft descent
  const terminal = -7.5;
  p.valt += (terminal - p.valt) * Math.min(1, dt * 2.2) * p.open;
  // horizontal: inertia fades, wind wins
  const k = Math.min(1, dt * (0.25 + p.open * 1.5));
  // the canopy keeps a little forward glide, so even a high drop lands ahead
  p.vs += (wind * 0.25 + 6.5 - p.vs) * k * 0.4;
  p.vx += (wind - p.vx) * k;
  p.s += p.vs * dt;
  p.x += p.vx * dt;
  p.alt += p.valt * dt;
  if (p.alt <= 0) { p.alt = 0; p.landed = true; }
  return p;
}

// Where would a parcel dropped right now come down?
export function predictLanding(plane, wind) {
  const p = makeParcel(plane);
  let guard = 0;
  while (!p.landed && guard++ < 4000) stepParcel(p, wind, 1 / 60);
  return { s: p.s, x: p.x, flightTime: p.age };
}

// The full predicted arc, sampled for drawing: same integrator, so the
// dashed line the player aims with is the path the parcel will take.
export function predictPath(plane, wind) {
  const p = makeParcel(plane);
  const pts = [{ s: p.s, x: p.x, alt: p.alt }];
  let guard = 0;
  while (!p.landed && guard++ < 4000) {
    stepParcel(p, wind, 1 / 30);
    if (guard % 3 === 0 || p.landed) pts.push({ s: p.s, x: p.x, alt: p.alt });
  }
  return pts;
}

// Where will a parcel already in the air come down? (arc continues from it)
export function predictParcel(p0, wind) {
  const p = { ...p0, trail: [] };
  const pts = [{ s: p.s, x: p.x, alt: p.alt }];
  let guard = 0;
  while (!p.landed && guard++ < 4000) {
    stepParcel(p, wind, 1 / 30);
    if (guard % 3 === 0 || p.landed) pts.push({ s: p.s, x: p.x, alt: p.alt });
  }
  return { s: p.s, x: p.x, flightTime: p.age, path: pts };
}

// --- judging --------------------------------------------------------------
export function judgeDrop(distance, dropAlt) {
  let band, points;
  if (distance <= 18) { band = 'BULLSEYE'; points = 300; }
  else if (distance <= 42) { band = 'PERFECT'; points = 200; }
  else if (distance <= 80) { band = 'GOOD'; points = 100; }
  else { band = 'MISS'; points = 0; }
  const lowPass = dropAlt < LOW_PASS_ALT && points > 0;
  if (lowPass) points *= 2;
  const accuracy = Math.max(0, Math.min(100, 100 - distance * 1.15));
  return { band, points, lowPass, accuracy, delivered: points > 0 };
}

export function judgeTouchdown({ x, speed, climb, alt }) {
  const aligned = Math.abs(x) <= 55;
  const gentle = climb >= -6;
  const slow = speed <= 40;
  if (alt > 9) return { ok: false, reason: 'still airborne' };
  if (!aligned) return { ok: false, reason: 'off the strip' };
  if (!slow) return { ok: false, reason: 'too fast' };
  if (!gentle) return { ok: false, reason: 'hard arrival' };
  const quality = Math.abs(x) <= 20 && speed <= 34 ? 'GREASED IT' : 'TOUCHDOWN';
  return { ok: true, reason: quality, bonus: quality === 'GREASED IT' ? 250 : 150 };
}

// Deterministic little rng so scenery is stable between frames and shots.
export function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
