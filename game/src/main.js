// Mochi Drop Run — game state, flight model, input and the autopilot
// that flies the screenshot states through the real simulation.
import {
  ROUTES, RUNWAY_S, PARCELS_PER_ROUTE,
  makeParcel, stepParcel, predictLanding, predictPath, predictParcel, judgeDrop, judgeTouchdown,
} from './logic.js';
import { createRenderer, W, H } from './render.js';

const canvas = document.getElementById('game');
const dpr = Math.min(2, window.devicePixelRatio || 1);
canvas.width = W * dpr;
canvas.height = H * dpr;
canvas.style.width = '100vw';
canvas.style.height = '100vh';
const ctx = canvas.getContext('2d');
ctx.scale(dpr, dpr);
const render = createRenderer(canvas);

function freshState(route = 0) {
  return {
    screen: 'title', route, time: 0,
    plane: { s: -260, x: 0, alt: 46, speed: 36, latVel: 0, climb: 2.5, bank: 0, pitchVis: 0 },
    heading: ROUTES[route].heading,
    phase: 'drop', zoneIndex: 0, parcelsLeft: PARCELS_PER_ROUTE,
    parcels: [], results: [null, null, null],
    dropsDone: 0, delivered: 0, score: 0, accuracy: 0, hull: 100, fuel: 260,
    lead: { s: 0, x: 0 }, leadDist: 999,
    feedback: null, bayOpen: 0, outcome: null, endLine: '', touchdownLine: '',
    keys: {}, mouseX: 0.5, cooldown: 0,
  };
}
let st = freshState(0);

function startRun(route) {
  const keep = st.time;
  st = freshState(route);
  st.time = keep;
  st.screen = 'fly';
  say('TAKE OFF', `${ROUTES[route].name} · 3 parcels aboard`, '#fff3df');
}
function say(text, sub, color) {
  st.feedback = { text, sub, color, at: st.time };
}

// tiny synth blips; created on first user gesture only
let audio = null;
function blip(freq, dur = 0.14, type = 'sine', gain = 0.05) {
  if (!audio) return;
  const o = audio.createOscillator(), g = audio.createGain();
  o.type = type; o.frequency.value = freq;
  g.gain.setValueAtTime(gain, audio.currentTime);
  g.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + dur);
  o.connect(g).connect(audio.destination);
  o.start(); o.stop(audio.currentTime + dur);
}

function dropParcel() {
  if (st.screen !== 'fly' || st.phase !== 'drop' || st.parcelsLeft <= 0 || st.cooldown > 0) return;
  const p = makeParcel(st.plane);
  p.zone = st.zoneIndex;
  p.dropAlt = st.plane.alt;
  st.parcels.push(p);
  st.parcelsLeft--;
  st.cooldown = 1.1;
  st.bayOpen = 1.4;
  blip(520, 0.18, 'triangle');
}

function finishMission(win, line) {
  st.screen = 'end';
  st.outcome = win ? 'win' : 'lose';
  st.endLine = line;
  const accs = st.results.filter(Boolean).map((r) => r.accuracy);
  st.accuracy = accs.length ? accs.reduce((a, b) => a + b, 0) / PARCELS_PER_ROUTE : 0;
  blip(win ? 880 : 220, 0.4, 'triangle', 0.07);
}

function step(dt) {
  st.time += dt;
  const r = ROUTES[st.route];
  const pl = st.plane;
  st.cooldown = Math.max(0, st.cooldown - dt);
  st.bayOpen = Math.max(0, st.bayOpen - dt);
  if (st.screen !== 'fly' && st.screen !== 'title') return;

  // --- controls (autopilot writes the same fields a player would) ---
  const ctl = st.control || { steer: 0, pitch: 0, throttle: 0 };
  pl.bank += (ctl.steer * 0.85 - pl.bank) * Math.min(1, dt * 4.5);
  pl.latVel += (pl.bank * 26 - pl.latVel) * Math.min(1, dt * 2.6);
  const targetClimb = ctl.pitch * 13;
  pl.climb += (targetClimb - pl.climb) * Math.min(1, dt * 2.4);
  pl.pitchVis += (ctl.pitch - pl.pitchVis) * Math.min(1, dt * 3);
  pl.speed = Math.max(24, Math.min(54, pl.speed + ctl.throttle * 9 * dt - pl.climb * 0.16 * dt));
  pl.s += pl.speed * dt;
  pl.x = Math.max(-460, Math.min(460, pl.x + pl.latVel * dt));
  pl.alt += pl.climb * dt;
  if (pl.alt > 230) { pl.alt = 230; pl.climb = Math.min(pl.climb, 0); }
  st.heading = (r.heading + Math.atan2(pl.latVel, pl.speed) * 57.3 + 360) % 360;

  // parcels in the air
  for (const p of st.parcels) {
    if (p.landed) continue;
    p.trail.push({ s: p.s, x: p.x, alt: p.alt });
    if (p.trail.length > 46) p.trail.shift();
    stepParcel(p, r.wind, dt);
    if (p.landed && !p.judged) {
      p.judged = true;
      const zone = r.zones[p.zone];
      const dist = Math.hypot(p.s - zone.s, p.x - zone.x);
      const res = judgeDrop(dist, p.dropAlt);
      res.distance = dist; // shown on the results card so accuracy is derivable
      st.results[p.zone] = res;
      st.dropsDone++;
      if (res.delivered) st.delivered++;
      st.score += res.points;
      const colors = { BULLSEYE: '#ffe08a', PERFECT: '#a8ffc0', GOOD: '#aee6ff', MISS: '#ffab96' };
      say(
        res.points ? `${res.band} +${res.points}` : 'MISS',
        res.lowPass ? 'LOW PASS ×2 · parcel delivered' : res.delivered ? 'Parcel delivered' : 'Parcel in the sea',
        colors[res.band],
      );
      blip(res.delivered ? 740 : 240, 0.22, 'triangle', 0.06);
      if (st.dropsDone >= PARCELS_PER_ROUTE && st.phase === 'drop') {
        st.phase = 'return';
        setTimeout(() => { if (st.screen === 'fly') say('RETURN HOME', 'Land slow on the home strip', '#ffd9a8'); }, 2400);
      }
    }
  }

  // lead ring + arc: honest prediction from the same integrator. While a
  // parcel is falling the arc continues from the parcel itself.
  const falling = st.parcels.find((p) => !p.landed);
  if (falling) {
    const pred = predictParcel(falling, r.wind);
    st.lead = pred; st.leadPath = pred.path; st.leadFromParcel = true;
  } else {
    st.lead = predictLanding(pl, r.wind);
    st.leadPath = predictPath(pl, r.wind); st.leadFromParcel = false;
  }
  if (st.phase === 'drop') {
    const zone = r.zones[st.zoneIndex];
    st.leadDist = Math.hypot(st.lead.s - zone.s, st.lead.x - zone.x);
    // flew past the zone with parcels still aboard: that delivery is lost
    if (pl.s > zone.s + 520 && st.parcelsLeft > 0 && !st.parcels.some((p) => !p.landed && p.zone === st.zoneIndex)) {
      st.results[st.zoneIndex] = judgeDrop(999, pl.alt);
      st.dropsDone++;
      st.parcelsLeft--;
      say('MISSED THE ISLAND', 'Parcel still aboard — next zone', '#ffab96');
      if (st.dropsDone >= PARCELS_PER_ROUTE) st.phase = 'return';
    }
    if (st.results[st.zoneIndex] && st.zoneIndex < 2) st.zoneIndex++;
  }

  if (st.screen !== 'fly') return;
  if (st.phase === 'landed') {
    pl.speed = Math.max(0, pl.speed - 11 * dt);
    pl.alt = 6; pl.climb = 0;
    if (st.time - st.landedAt > 2.4) {
      if (st.delivered === 0) finishMission(false, 'Home safe — but every parcel missed.');
      else finishMission(true, `${st.delivered} of 3 parcels delivered. Tea is on.`);
    }
    return;
  }
  st.fuel -= dt;
  if (st.fuel <= 0) { finishMission(false, 'Out of fuel over the bay.'); return; }

  // ground contact
  if (pl.alt <= 7) {
    const nearStrip = Math.abs(pl.s - RUNWAY_S) < 210;
    if (st.phase === 'return' && nearStrip) {
      const t = judgeTouchdown({ x: pl.x, speed: pl.speed, climb: pl.climb, alt: pl.alt });
      if (t.ok) {
        st.score += t.bonus;
        st.touchdownLine = `${t.reason} +${t.bonus}`;
        st.phase = 'landed'; st.landedAt = st.time;
        pl.alt = 6; pl.climb = 0;
        say(t.reason, `+${t.bonus} · home strip`, '#a8ffc0');
      } else {
        st.hull -= 46;
        pl.alt = 26; pl.climb = 9; pl.speed = Math.max(30, pl.speed);
        say('BOUNCED!', `${t.reason} — go around`, '#ffab96');
        if (st.hull <= 0) finishMission(false, 'The little plane gave up.');
      }
    } else if (pl.alt <= 4) {
      st.hull = 0;
      st.touchdownLine = 'DITCHED';
      finishMission(false, 'A splash, a sigh, a soggy parcel.');
    }
  }
  if (st.phase === 'return' && pl.s > RUNWAY_S + 900) {
    finishMission(false, 'The home strip rushed past astern.');
  }
}

// --- autopilot: flies the same controls, used for title cruise + shots ---
function autopilot(dt) {
  const r = ROUTES[st.route];
  const pl = st.plane;
  let targetX = 0, targetAlt = 64, targetSpeed = 38;
  if (st.screen === 'title') {
    targetX = Math.sin(st.time * 0.14) * 130;
    targetAlt = 96;
    if (pl.s > 2600) { pl.s = -260; }
  } else if (st.phase === 'drop') {
    const zone = r.zones[st.zoneIndex];
    // aim the lead ring, not the nose: offset for wind and fall time
    const lead = predictLanding(pl, r.wind);
    targetX = pl.x + (zone.x - lead.x);
    targetAlt = st.cruiseAlt || 58; // inside LOW PASS, above the rooftops
    targetSpeed = 37;
    const dist = Math.hypot(lead.s - zone.s, lead.x - zone.x);
    const parcelAirborne = st.parcels.some((p) => !p.landed);
    if (dist < 26 && st.parcelsLeft > 0 && st.cooldown <= 0 && pl.s < zone.s && !parcelAirborne) dropParcel();
  } else if (st.phase === 'landed') {
    targetX = pl.x; targetAlt = 6; targetSpeed = 0;
  } else {
    targetX = 0;
    const distHome = RUNWAY_S - pl.s;
    targetAlt = Math.max(6, Math.min(120, distHome * 0.16));
    targetSpeed = distHome < 700 ? 31 : 40;
  }
  let steer = Math.max(-1, Math.min(1, (targetX - pl.x) / 90));
  if (st.screen === 'title') steer *= 0.24;
  const pitch = Math.max(-1, Math.min(1, (targetAlt - pl.alt) / 26));
  const throttle = Math.max(-1, Math.min(1, (targetSpeed - pl.speed) / 6));
  st.control = { steer, pitch, throttle };
  step(dt);
}

function playerControl() {
  const k = st.keys;
  let steer = (k.ArrowRight || k.KeyD ? 1 : 0) - (k.ArrowLeft || k.KeyA ? 1 : 0);
  if (!steer && st.mouseSteer) steer = Math.max(-1, Math.min(1, (st.mouseX - 0.5) * 2.4));
  const pitch = (k.ArrowUp || k.KeyW ? 1 : 0) - (k.ArrowDown || k.KeyS ? 1 : 0);
  const throttle = (k.ShiftLeft || k.Equal ? 1 : 0) - (k.ControlLeft || k.Minus ? 1 : 0) + pitch * 0.25;
  st.control = { steer, pitch, throttle };
}

window.addEventListener('keydown', (e) => {
  if (!audio) { try { audio = new (window.AudioContext || window.webkitAudioContext)(); } catch { audio = null; } }
  st.keys[e.code] = true;
  if (e.code === 'Space') { e.preventDefault(); dropParcel(); }
  if (st.screen === 'title' && (e.code === 'Enter' || e.code === 'Space')) st.screen = 'routes';
  else if (st.screen === 'routes') {
    if (e.code === 'ArrowRight' || e.code === 'KeyD') st.route = (st.route + 1) % ROUTES.length;
    if (e.code === 'ArrowLeft' || e.code === 'KeyA') st.route = (st.route + ROUTES.length - 1) % ROUTES.length;
    if (e.code === 'Enter') startRun(st.route);
  } else if (st.screen === 'end' && e.code === 'Enter') {
    const route = st.route;
    st = freshState(route);
    st.screen = 'routes';
  }
});
window.addEventListener('keyup', (e) => { st.keys[e.code] = false; });
canvas.addEventListener('mousemove', (e) => {
  st.mouseX = e.clientX / window.innerWidth;
  st.mouseSteer = true;
});
canvas.addEventListener('click', () => {
  if (!audio) { try { audio = new (window.AudioContext || window.webkitAudioContext)(); } catch { audio = null; } }
  if (st.screen === 'title') st.screen = 'routes';
  else if (st.screen === 'fly') dropParcel();
});

// --- screenshot states: the autopilot really flies there -----------------
const params = new URLSearchParams(location.search);
const shot = params.get('shot');
if (shot) {
  const dt = 1 / 60;
  if (shot === 'title') {
    st = freshState(1); // Violet Fjord scenery behind the title
    st.plane.s = -120; st.plane.alt = 96;
    for (let i = 0; i < 60 * 7; i++) autopilot(dt);
    st.screen = 'title';
  } else if (shot === 'routes') {
    st = freshState(0);
    st.screen = 'routes';
  } else if (shot === 'cover') {
    startRun(0);
    // second delivery: chase aim frame, arc running to the double ring
    let guard = 0;
    while (guard++ < 60 * 240) {
      autopilot(dt);
      const zone = ROUTES[0].zones[st.zoneIndex];
      const falling = st.parcels.find((p) => !p.landed && p.zone === st.zoneIndex);
      if (st.dropsDone >= 1 && falling && falling.open >= 1 && zone.s - st.plane.s < 205) break;
      if (st.screen === 'end') break;
    }
  } else if (shot === 'wind') {
    startRun(0); // same run as cover: third drop, Mochi Village rooftops
    st.cruiseAlt = 25; // rooftop-skimming low pass, unlike the cover frame
    let guard = 0;
    while (guard++ < 60 * 360) {
      autopilot(dt);
      const zone = ROUTES[0].zones[st.zoneIndex];
      const falling = st.parcels.find((p) => !p.landed && p.zone === st.zoneIndex);
      if (st.zoneIndex === 2 && st.dropsDone >= 2 && zone.s - st.plane.s < 125
        && st.plane.alt < 34 && falling && falling.open >= 1) break;
      if (st.screen === 'end') break;
    }
  } else if (shot === 'land') {
    startRun(0);
    let guard = 0;
    while (guard++ < 60 * 420) {
      autopilot(dt);
      if (st.phase === 'landed' && st.time - st.landedAt > 0.45) break;
      if (st.screen === 'end') break;
    }
  } else if (shot === 'end') {
    startRun(0);
    let guard = 0;
    while (st.screen === 'fly' && guard++ < 60 * 420) autopilot(dt);
  }
  render(st);
  window.__shotReady = true;
} else {
  let last = performance.now();
  const frame = (now) => {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (st.screen === 'title') autopilot(dt);
    else if (st.screen === 'fly') { playerControl(); step(dt); }
    else st.time += dt;
    render(st);
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}
