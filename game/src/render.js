// Mochi Drop Run — canvas renderer.
// One low dusk sun (left of centre) lights everything: plane rim, island
// high ground, house windows and the glitter path on the sea all agree.
// Distance blends colour toward the sky (atmospheric perspective), and
// only the drop zone, parcel canopy, lighthouse and runway lights glow.
import { ROUTES, RUNWAY_S, LOW_PASS_ALT, seeded } from './logic.js';

export const W = 1280, H = 720;
const HORIZON = 168; // top ~23%: sea is a mid band, terrain fills below
const SUN_X = 352;

function hexRgb(h) {
  return [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
}
function mix(a, b, t) {
  const A = hexRgb(a), B = hexRgb(b);
  const c = A.map((v, i) => Math.round(v + (B[i] - v) * t));
  return `rgb(${c[0]},${c[1]},${c[2]})`;
}
function rgba(h, a) {
  const c = hexRgb(h);
  return `rgba(${c[0]},${c[1]},${c[2]},${a})`;
}

// Pre-rendered finish layers: vignette + grain, blitted once per frame.
let finishLayer = null;
function makeFinish() {
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d');
  const vg = g.createRadialGradient(W / 2, H / 2, H * 0.42, W / 2, H / 2, H * 0.95);
  vg.addColorStop(0, 'rgba(20,8,32,0)');
  vg.addColorStop(1, 'rgba(20,8,32,0.15)');
  g.fillStyle = vg;
  g.fillRect(0, 0, W, H);
  const rnd = seeded(777);
  g.fillStyle = 'rgba(255,240,220,0.05)';
  for (let i = 0; i < 2600; i++) g.fillRect(rnd() * W, rnd() * H, 1.4, 1.4);
  g.fillStyle = 'rgba(10,4,24,0.05)';
  for (let i = 0; i < 1800; i++) g.fillRect(rnd() * W, rnd() * H, 1.4, 1.4);
  return c;
}

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  if (!finishLayer) finishLayer = makeFinish();

  // World (s along route, x lateral, alt) -> screen. Chase camera sits
  // behind and a little above the plane, looking into the depth.
  // Chase geometry: camera behind/above the tail, world receding to the
  // horizon. Ground ahead sits above the plane in frame; near ground
  // sweeps past below it. Plane anchor is lower-third (PLANE_Y).
  const PLANE_Y = 512;
  let horizonY = HORIZON; // dips when skimming low: camera drops with the plane
  const PLANE_X = W / 2 - 96;
  function project(st, s, x, alt) {
    const dz = s - st.plane.s;
    const scale = 880 / (Math.max(dz, -160) + 430);
    const camAlt = st.plane.alt + 26;
    return {
      x: W / 2 + (x - st.plane.x) * scale * 1.38,
      y: horizonY + (camAlt - alt) * scale * 1.58 - st.plane.pitchVis * 20,
      scale, dz,
    };
  }

  function skyAndSea(st) {
    const r = ROUTES[st.route];
    const sky = ctx.createLinearGradient(0, 0, 0, horizonY + 30);
    sky.addColorStop(0, r.sky[0]);
    sky.addColorStop(0.45, r.sky[1]);
    sky.addColorStop(0.78, r.sky[2]);
    sky.addColorStop(1, r.sky[3]);
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, horizonY + 30);

    // sun: low, left of centre, the one light source
    const sunY = horizonY - 58;
    const glow = ctx.createRadialGradient(SUN_X, sunY, 4, SUN_X, sunY, 300);
    glow.addColorStop(0, rgba(r.sun, 0.95));
    glow.addColorStop(0.16, rgba(r.sun, 0.55));
    glow.addColorStop(1, rgba(r.sun, 0));
    ctx.fillStyle = glow;
    ctx.fillRect(SUN_X - 310, sunY - 310, 620, 620);
    ctx.fillStyle = '#fff3d8';
    ctx.beginPath(); ctx.arc(SUN_X, sunY, 30, 0, 7); ctx.fill();

    // clouds: soft dusk bands, lit from the sun side
    const rnd = seeded(41 + st.route * 13);
    for (let i = 0; i < 15; i++) {
      const cx = ((rnd() * 1700 - st.plane.s * 0.012 * (1 + i % 3)) % 1700 + 1700) % 1700 - 210;
      const cy = 36 + rnd() * 215;
      const cw = 90 + rnd() * 230;
      const warm = Math.max(0, 1 - Math.abs(cx - SUN_X) / 760);
      ctx.fillStyle = mix(r.sky[1], '#ffd9c2', 0.25 + warm * 0.5);
      ctx.globalAlpha = 0.34 + rnd() * 0.3;
      for (let k = 0; k < 4; k++) {
        ctx.beginPath();
        ctx.ellipse(cx + (k - 1.5) * cw * 0.24, cy + Math.sin(k * 2.1 + i) * 5, cw * (0.34 - k * 0.045), 11 + rnd() * 9, 0, 0, 7);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }

    // far headlands: silhouettes already most of the way to sky colour
    for (const [layer, base, amp, tone] of [[0, horizonY + 4, 74, 0.72], [1, horizonY + 8, 44, 0.5]]) {
      const rr = seeded(900 + layer * 37 + st.route);
      ctx.fillStyle = mix(r.sky[0], r.sky[3], 1 - tone);
      ctx.globalAlpha = 0.85;
      ctx.beginPath();
      ctx.moveTo(-40, base);
      let px = -40 - ((st.plane.s * (0.008 + layer * 0.01)) % 160);
      while (px < W + 60) {
        const peak = 18 + rr() * amp;
        ctx.lineTo(px + 55 + rr() * 60, base - peak);
        ctx.lineTo(px + 120 + rr() * 70, base - peak * 0.32);
        px += 150 + rr() * 90;
      }
      ctx.lineTo(W + 40, base);
      ctx.closePath();
      ctx.fill();
      ctx.globalAlpha = 1;
    }

    // sea
    const sea = ctx.createLinearGradient(0, horizonY, 0, H);
    sea.addColorStop(0, mix(r.sea[0], r.sky[3], 0.38));
    sea.addColorStop(0.25, r.sea[0]);
    sea.addColorStop(1, r.sea[1]);
    ctx.fillStyle = sea;
    ctx.fillRect(0, horizonY, W, H - horizonY);

    // glitter path toward the sun: seeded short strokes, longer and
    // brighter nearer the viewer, batched into two paths.
    const gr = seeded(2024);
    for (const [count, col, spread] of [[240, r.sun, 1], [90, '#bcd6ff', 3.4]]) {
      ctx.strokeStyle = col;
      ctx.beginPath();
      for (let i = 0; i < count; i++) {
        const t = Math.pow(gr(), 1.6);
        const y = horizonY + 6 + t * (H - horizonY - 16);
        const drift = ((st.time * (6 + t * 26) + gr() * 40) % 46) - 23;
        const cx = SUN_X + (gr() - 0.5) * 2 * (34 + t * 330) * spread + drift * t;
        const len = 4 + t * 34 * (0.5 + gr());
        const tw = 0.35 + 0.65 * Math.abs(Math.sin(st.time * 1.7 + i * 2.39));
        ctx.globalAlpha = (0.14 + t * 0.62) * tw;
        ctx.lineWidth = 1 + t * 2.2;
        ctx.moveTo(cx - len / 2, y);
        ctx.lineTo(cx + len / 2, y);
        ctx.stroke();
        ctx.beginPath();
      }
      ctx.globalAlpha = 1;
    }
  }

  function islandShape(st, cx, cs, r, seedN, lift = 0) {
    const pts = [];
    for (let i = 0; i < 26; i++) {
      const a = (i / 26) * Math.PI * 2;
      const wob = 1 + 0.15 * Math.sin(3 * a + seedN) + 0.09 * Math.sin(5 * a + seedN * 2.7) + 0.05 * Math.sin(8 * a + seedN * 5.1);
      // raised landmass: the far rim lifts toward the horizon so an island
      // reads as ground with height, not a flat pancake on the sea
      const alt = lift * (0.35 + 0.65 * Math.max(0, Math.sin(a)));
      pts.push(project(st, cs + Math.sin(a) * r * 0.62 * wob, cx + Math.cos(a) * r * wob, alt));
    }
    return pts;
  }
  function trace(pts) {
    ctx.beginPath();
    pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
    ctx.closePath();
  }

  function drawIsland(st, isl, seedN, isRunway) {
    const r = ROUTES[st.route];
    const c = project(st, isl.s, isl.x, 0);
    if (c.dz < -190 || c.dz > 3400) return;
    const haze = Math.min(0.78, Math.max(0, c.dz / 3000) * 0.85);
    const layers = [
      [1.16, mix('#3f8ea6', r.sky[3], haze), 0.5, 0],
      [1.02, mix(r.sand, r.sky[3], haze), 1, 3],
      [0.9, mix('#8a6a4e', r.sky[3], haze), 1, 7],
      [0.86, mix(r.land, r.sky[3], haze), 1, 13],
      [0.66, mix(r.landHi, r.sky[3], haze), 1, 21],
    ];
    for (const [k, col, alpha, lift] of layers) {
      ctx.globalAlpha = alpha;
      ctx.fillStyle = col;
      trace(islandShape(st, isl.x - (1 - k) * 26, isl.s, isl.r * k * 0.74, seedN, lift));
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    if (c.dz > 1900) return;

    // tree clusters and houses, only where they can be read
    const rnd = seeded(seedN * 131 + 7);
    const treeCol = mix('#26513c', r.sky[3], haze);
    ctx.fillStyle = treeCol;
    for (let i = 0; i < 34; i++) {
      const a = rnd() * Math.PI * 2, d = Math.sqrt(rnd()) * 0.78;
      const p = project(st, isl.s + Math.sin(a) * isl.r * 0.55 * d, isl.x + Math.cos(a) * isl.r * d, 15);
      const rad = Math.max(1.2, 7.5 * p.scale);
      ctx.beginPath(); ctx.arc(p.x, p.y - rad * 0.5, rad, 0, 7); ctx.fill();
    }
    const houses = isRunway ? 5 : 8;
    for (let i = 0; i < houses; i++) {
      const a = rnd() * Math.PI * 2, d = 0.25 + rnd() * 0.5;
      const p = project(st, isl.s + Math.sin(a) * isl.r * 0.5 * d, isl.x + Math.cos(a) * isl.r * d, 14);
      const w = Math.max(2, 23 * p.scale), h = w * 0.72;
      ctx.fillStyle = 'rgba(30,16,40,0.35)';
      ctx.fillRect(p.x - w / 2 + w * 0.22, p.y - h * 0.32, w, h * 0.4);
      ctx.fillStyle = mix('#fff1dd', r.sky[3], haze);
      ctx.fillRect(p.x - w / 2, p.y - h, w, h);
      ctx.fillStyle = mix('#b5503f', r.sky[3], haze);
      ctx.beginPath();
      ctx.moveTo(p.x - w * 0.62, p.y - h);
      ctx.lineTo(p.x, p.y - h * 1.55);
      ctx.lineTo(p.x + w * 0.62, p.y - h);
      ctx.closePath(); ctx.fill();
      if (c.dz < 1500) {
        ctx.fillStyle = '#ffd98a';
        ctx.fillRect(p.x - w * 0.16, p.y - h * 0.62, w * 0.32, h * 0.34);
      }
    }
    if (isl.lighthouse) drawLighthouse(st, isl);
    if (isRunway) drawRunway(st, isl);
  }

  function drawLighthouse(st, isl) {
    const base = project(st, isl.s + 30, isl.x + isl.r * 0.52, 0);
    const top = project(st, isl.s + 30, isl.x + isl.r * 0.52, 46);
    const w = Math.max(3, 13 * base.scale);
    // sweeping beam (glow budget: lighthouse)
    const ang = Math.sin(st.time * 0.55) * 0.85 - 0.25;
    const bx = top.x + Math.cos(ang) * 330 * top.scale * 2.2;
    const by = top.y + Math.sin(ang) * 60 * top.scale * 2.2 + 26;
    const beam = ctx.createLinearGradient(top.x, top.y, bx, by);
    const arcLive = st.screen === 'fly' && st.phase === 'drop';
    beam.addColorStop(0, arcLive ? 'rgba(255,226,150,0.14)' : 'rgba(255,226,150,0.5)');
    beam.addColorStop(1, 'rgba(255,226,150,0)');
    ctx.fillStyle = beam;
    ctx.beginPath();
    ctx.moveTo(top.x, top.y);
    ctx.lineTo(bx, by - 17 * top.scale * 2);
    ctx.lineTo(bx, by + 17 * top.scale * 2);
    ctx.closePath(); ctx.fill();
    for (let i = 0; i < 4; i++) {
      const y0 = base.y - (base.y - top.y) * (i / 4);
      const y1 = base.y - (base.y - top.y) * ((i + 1) / 4);
      const ww = w * (1 - i * 0.13);
      ctx.fillStyle = i % 2 ? '#e4574f' : '#fff4e2';
      ctx.fillRect(base.x - ww / 2, y1, ww, y0 - y1 + 1);
    }
    ctx.fillStyle = '#3a2b4d';
    ctx.fillRect(base.x - w * 0.42, top.y - w * 0.5, w * 0.84, w * 0.5);
    ctx.save();
    ctx.shadowColor = '#ffe29a'; ctx.shadowBlur = 26;
    ctx.fillStyle = '#ffeeb8';
    ctx.beginPath(); ctx.arc(base.x, top.y - w * 0.24, Math.max(2.4, w * 0.3), 0, 7); ctx.fill();
    ctx.restore();
  }

  function drawRunway(st, isl) {
    const corners = [
      project(st, isl.s - 185, isl.x - 27, 0), project(st, isl.s - 185, isl.x + 27, 0),
      project(st, isl.s + 185, isl.x + 27, 0), project(st, isl.s + 185, isl.x - 27, 0),
    ];
    ctx.fillStyle = '#453a55';
    trace(corners); ctx.fill();
    ctx.strokeStyle = 'rgba(255,244,220,0.85)';
    ctx.lineWidth = Math.max(1, 2.4 * corners[0].scale);
    ctx.setLineDash([14, 12]);
    ctx.beginPath();
    const m0 = project(st, isl.s - 170, isl.x, 0), m1 = project(st, isl.s + 170, isl.x, 0);
    ctx.moveTo(m0.x, m0.y); ctx.lineTo(m1.x, m1.y); ctx.stroke();
    ctx.setLineDash([]);
    drawRunwayLights(st, isl);
  }

  function drawRunwayLights(st, isl) {
    // edge lights (glow budget: runway) — drawn again after the dusk
    // grade so they stay bright as the light deepens
    ctx.save();
    ctx.shadowColor = '#ffd98a'; ctx.shadowBlur = 12;
    ctx.fillStyle = '#ffe6ae';
    for (let i = 0; i <= 8; i++) {
      for (const side of [-30, 30]) {
        const p = project(st, isl.s - 180 + i * 45, isl.x + side, 0);
        ctx.beginPath(); ctx.arc(p.x, p.y, Math.max(1.4, 3.4 * p.scale), 0, 7); ctx.fill();
      }
    }
    ctx.restore();
  }

  function drawZone(st, zone, active, done) {
    const c = project(st, zone.s, zone.x, 0);
    if (c.dz < -170 || c.dz > 3200) return;
    const rx = Math.min(168, Math.max(8, 52 * c.scale * 1.38));
    const ry = rx * 0.3;
    if (active) {
      const pulse = 1 + Math.sin(st.time * 3.2) * 0.07;
      // beacon pillar so the target reads from far off
      const top = project(st, zone.s, zone.x, 120);
      const pillar = ctx.createLinearGradient(0, top.y, 0, c.y);
      pillar.addColorStop(0, 'rgba(255,205,110,0)');
      pillar.addColorStop(1, 'rgba(255,205,110,0.34)');
      ctx.fillStyle = pillar;
      ctx.fillRect(c.x - rx * 0.26, top.y, rx * 0.52, c.y - top.y);
      ctx.save();
      ctx.shadowColor = '#ffcf6e'; ctx.shadowBlur = 30;
      ctx.strokeStyle = '#ffd873';
      ctx.lineWidth = Math.max(3, 7 * c.scale);
      ctx.beginPath(); ctx.ellipse(c.x, c.y, rx * pulse, ry * pulse, 0, 0, 7); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,244,205,0.95)';
      ctx.lineWidth = Math.max(1.2, 2.4 * c.scale);
      ctx.beginPath(); ctx.ellipse(c.x, c.y, rx * 0.62, ry * 0.62, 0, 0, 7); ctx.stroke();
      ctx.restore();
      ctx.fillStyle = '#fff0c4';
      ctx.beginPath(); ctx.arc(c.x, c.y, Math.max(2, 4.5 * c.scale), 0, 7); ctx.fill();
      if (c.dz < 1500 && c.dz > 300 && st.screen === 'fly') {
        ctx.font = `700 ${Math.max(12, 21 * c.scale)}px system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.fillStyle = 'rgba(255,240,210,0.96)';
        ctx.shadowColor = 'rgba(40,14,40,0.8)'; ctx.shadowBlur = 6;
        ctx.fillText(zone.island.toUpperCase(), c.x, c.y - ry - 52 * c.scale - 8);
        ctx.shadowBlur = 0;
      }
    } else {
      ctx.strokeStyle = done ? 'rgba(140,255,190,0.75)' : 'rgba(255,220,150,0.4)';
      ctx.lineWidth = Math.max(1.2, 2.6 * c.scale);
      ctx.beginPath(); ctx.ellipse(c.x, c.y, rx, ry, 0, 0, 7); ctx.stroke();
      if (done) {
        ctx.fillStyle = 'rgba(160,255,200,0.95)';
        ctx.font = `800 ${Math.max(13, 30 * c.scale)}px system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.fillText('✓', c.x, c.y + 8 * c.scale);
      }
    }
  }

  function drawLead(st) {
    if (st.screen !== 'fly' || st.phase !== 'drop') return;
    if (!st.leadFromParcel && st.parcelsLeft <= 0) return;
    const r = ROUTES[st.route];
    const p = project(st, st.lead.s, st.lead.x, 0);
    const rx = Math.min(148, Math.max(12, 40 * p.scale * 1.38)), ry = rx * 0.32;
    const good = st.leadDist <= 80;
    // predicted arc: belly (or the falling parcel) -> lead ring, thick
    // high-contrast dashes, the one focal line in the frame
    const pts = (st.leadPath || []).map((q) => project(st, q.s, q.x, q.alt));
    if (pts.length > 1) {
      const start = st.leadFromParcel ? { x: pts[0].x, y: pts[0].y - 20 } : { x: PLANE_X, y: PLANE_Y + 22 };
      const line = [start, ...pts.slice(st.leadFromParcel ? 1 : 0)];
      for (const [col, wdt] of [['rgba(16,22,52,0.85)', 9], [good ? '#8dffab' : '#7deaff', 5.4]]) {
        ctx.strokeStyle = col; ctx.lineWidth = wdt; ctx.lineCap = 'round';
        ctx.setLineDash([16, 11]);
        ctx.beginPath();
        line.forEach((q, k) => (k ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y)));
        ctx.stroke();
      }
      ctx.setLineDash([]);
      // wind arrow riding the arc midpoint, big enough to read at 320px
      const mid = line[Math.floor(line.length * 0.55)];
      const dir = r.wind >= 0 ? 1 : -1;
      const alen = 34 + Math.abs(r.wind) * 9;
      ctx.strokeStyle = 'rgba(16,22,52,0.9)'; ctx.lineWidth = 10; ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(mid.x - dir * alen / 2, mid.y - 26); ctx.lineTo(mid.x + dir * alen / 2, mid.y - 26);
      ctx.stroke();
      ctx.strokeStyle = '#aee6ff'; ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(mid.x - dir * alen / 2, mid.y - 26); ctx.lineTo(mid.x + dir * alen / 2, mid.y - 26);
      ctx.lineTo(mid.x + dir * (alen / 2 - 13), mid.y - 36);
      ctx.moveTo(mid.x + dir * alen / 2, mid.y - 26);
      ctx.lineTo(mid.x + dir * (alen / 2 - 13), mid.y - 16);
      ctx.stroke();
      ctx.font = '900 19px system-ui, sans-serif'; ctx.textAlign = 'center';
      ctx.fillStyle = '#dff4ff';
      ctx.shadowColor = 'rgba(16,22,52,0.95)'; ctx.shadowBlur = 6;
      ctx.fillText(`WIND ${Math.abs(r.wind).toFixed(1)}`, mid.x + dir * (alen / 2 + 44), mid.y - 20);
      ctx.shadowBlur = 0;
    }
    // lead ring over gold target ring: overlap/offset is the decision
    ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(18,24,52,0.9)'; ctx.lineWidth = 10;
    ctx.setLineDash([15, 9]);
    ctx.beginPath(); ctx.ellipse(p.x, p.y, rx, ry, 0, 0, 7); ctx.stroke();
    ctx.strokeStyle = good ? '#7dff9e' : '#6fe3ff'; ctx.lineWidth = 6.2;
    ctx.beginPath(); ctx.ellipse(p.x, p.y, rx, ry, 0, 0, 7); ctx.stroke();
    ctx.setLineDash([]);
    ctx.strokeStyle = 'rgba(18,24,52,0.9)'; ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(p.x - rx * 0.42, p.y); ctx.lineTo(p.x + rx * 0.42, p.y);
    ctx.moveTo(p.x, p.y - ry * 1.7); ctx.lineTo(p.x, p.y + ry * 1.7);
    ctx.stroke();
    ctx.strokeStyle = good ? '#baffce' : '#d6f8ff'; ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(p.x - rx * 0.42, p.y); ctx.lineTo(p.x + rx * 0.42, p.y);
    ctx.moveTo(p.x, p.y - ry * 1.7); ctx.lineTo(p.x, p.y + ry * 1.7);
    ctx.stroke();
    ctx.font = '900 19px system-ui, sans-serif'; ctx.textAlign = 'center';
    const label = good ? 'LEAD \u2713' : 'LEAD';
    const lw = ctx.measureText(label).width + 20;
    ctx.fillStyle = 'rgba(18,24,52,0.9)';
    ctx.beginPath(); ctx.roundRect(p.x - rx - 60 - lw / 2, p.y - 15, lw, 29, 14); ctx.fill();
    ctx.fillStyle = good ? '#baffce' : '#d6f8ff';
    ctx.fillText(label, p.x - rx - 60, p.y + 6);
  }

  function drawParcel(st, p) {
    const pr = project(st, p.s, p.x, p.alt);
    pr.y -= 20; // breathing room: canopy clears the ring top in frame
    const size = Math.max(11, Math.min(54, 42 * pr.scale)); // canopy ~10% of frame width
    // trail arc
    if (p.trail.length > 1) {
      ctx.strokeStyle = 'rgba(255,240,215,0.6)';
      ctx.lineWidth = 2.6;
      ctx.setLineDash([1, 8]);
      ctx.lineCap = 'round';
      ctx.beginPath();
      p.trail.forEach((t, i) => {
        const q = project(st, t.s, t.x, t.alt);
        i ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y);
      });
      ctx.lineTo(pr.x, pr.y);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    // faint guide line down to the sea
    const ground = project(st, p.s, p.x, 0);
    ctx.strokeStyle = 'rgba(255,230,180,0.4)';
    ctx.lineWidth = 1.6;
    ctx.setLineDash([4, 7]);
    ctx.beginPath(); ctx.moveTo(pr.x, pr.y + size * 0.6); ctx.lineTo(ground.x, ground.y); ctx.stroke();
    ctx.setLineDash([]);
    if (p.open > 0.03) {
      const cw = size * 2.5 * p.open, ch = size * 1.05 * p.open;
      const cy = pr.y - size * 1.55;
      ctx.strokeStyle = 'rgba(255,248,235,0.9)';
      ctx.lineWidth = Math.max(1, size * 0.07);
      for (const fx of [-0.92, -0.45, 0, 0.45, 0.92]) {
        ctx.beginPath();
        ctx.moveTo(pr.x + fx * cw / 2, cy + ch * 0.42);
        ctx.lineTo(pr.x, pr.y - size * 0.42);
        ctx.stroke();
      }
      // canopy: pink and cream gores, warm rim on the sun side (glow budget)
      ctx.save();
      ctx.shadowColor = 'rgba(255,170,150,0.85)';
      ctx.shadowBlur = 18;
      for (let i = 0; i < 6; i++) {
        const a0 = Math.PI + (i / 6) * Math.PI, a1 = Math.PI + ((i + 1) / 6) * Math.PI;
        ctx.fillStyle = i % 2 ? '#fffdf6' : '#ffa26e';
        ctx.beginPath();
        ctx.moveTo(pr.x, cy + ch * 0.46);
        ctx.ellipse(pr.x, cy + ch * 0.46, cw / 2, ch, 0, a0, a1);
        ctx.closePath(); ctx.fill();
      }
      ctx.restore();
      // thin dark outline so the canopy edge survives the light pillar
      ctx.strokeStyle = 'rgba(84,34,56,0.88)';
      ctx.lineWidth = Math.max(1.8, size * 0.09);
      ctx.beginPath();
      ctx.ellipse(pr.x, cy + ch * 0.46, cw / 2, ch, 0, Math.PI, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,236,200,1)';
      ctx.lineWidth = Math.max(2, size * 0.13);
      ctx.beginPath();
      ctx.ellipse(pr.x, cy + ch * 0.46, cw / 2, ch, 0, Math.PI * 1.02, Math.PI * 1.42);
      ctx.stroke();
    }
    // the parcel itself: bright cream box with coral ribbon, deliberately
    // lighter than the pink plane so it pops at thumbnail size, warm halo
    const bw = size * 1.05, bh = size * 0.86;
    ctx.save();
    ctx.shadowColor = 'rgba(255,190,110,0.95)';
    ctx.shadowBlur = 22;
    ctx.strokeStyle = 'rgba(255,214,140,0.95)';
    ctx.lineWidth = Math.max(2, size * 0.09);
    ctx.beginPath();
    ctx.ellipse(pr.x, pr.y, bw * 0.78, bh * 0.82, 0, 0, 7);
    ctx.stroke();
    ctx.restore();
    const grad = ctx.createLinearGradient(pr.x - bw / 2, 0, pr.x + bw / 2, 0);
    grad.addColorStop(0, '#fffdf4');
    grad.addColorStop(0.55, '#ffeecf');
    grad.addColorStop(1, '#f2c184');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.roundRect(pr.x - bw / 2, pr.y - bh / 2, bw, bh, size * 0.16);
    ctx.fill();
    ctx.strokeStyle = 'rgba(146,74,44,0.55)';
    ctx.lineWidth = Math.max(1.2, size * 0.05);
    ctx.stroke();
    ctx.fillStyle = '#ff7a59';
    ctx.fillRect(pr.x - bw * 0.09, pr.y - bh / 2, bw * 0.18, bh);
    ctx.fillRect(pr.x - bw / 2, pr.y - bh * 0.09, bw, bh * 0.18);
    ctx.fillStyle = '#ffd9e4';
    ctx.beginPath(); ctx.arc(pr.x, pr.y, size * 0.17, 0, 7); ctx.fill();
    ctx.fillStyle = '#e4577f';
    ctx.beginPath(); ctx.arc(pr.x - size * 0.055, pr.y - size * 0.02, size * 0.028, 0, 7); ctx.fill();
    ctx.beginPath(); ctx.arc(pr.x + size * 0.055, pr.y - size * 0.02, size * 0.028, 0, 7); ctx.fill();
  }

  function drawPlane(st) {
    const pl = st.plane;
    // soft shadow sweeping over the water below: height + speed cue
    const sh = project(st, pl.s + 30, pl.x, 0);
    const shA = Math.max(0.04, 0.24 - pl.alt / 650);
    ctx.fillStyle = `rgba(16,10,38,${shA})`;
    ctx.beginPath();
    ctx.ellipse(sh.x + 26, Math.min(sh.y, H - 108), 128 * sh.scale, 17 * sh.scale, 0, 0, 7);
    ctx.fill();

    // TRUE TAIL VIEW: camera behind the plane, lower third. Nose is the
    // small far end at top-centre; wings sweep back toward the viewer;
    // the pink fin + stabiliser are nearest the camera at the bottom.
    ctx.save();
    ctx.translate(PLANE_X, PLANE_Y + Math.sin(st.time * 1.6) * 3 - pl.pitchVis * 14);
    ctx.scale(0.9, 0.9); // wingspan ~35% of frame width
    ctx.rotate(pl.bank * 0.3 - 0.11); // gentle bank, right wing lifted clear of the ring

    // main wing, swept: roots forward (up-frame), tips back toward camera
    const wing = ctx.createLinearGradient(-250, 0, 250, 0);
    wing.addColorStop(0, '#ffe9d2'); wing.addColorStop(0.42, '#fff6e8');
    wing.addColorStop(0.76, '#f3c6cf'); wing.addColorStop(1, '#d99aab');
    ctx.fillStyle = wing;
    ctx.beginPath();
    ctx.moveTo(-252, 26);            // left tip, near camera
    ctx.quadraticCurveTo(-150, -34, -30, -52);  // leading edge to root
    ctx.lineTo(30, -52);
    ctx.quadraticCurveTo(150, -34, 252, 26);    // right tip
    ctx.quadraticCurveTo(256, 42, 238, 46);
    ctx.quadraticCurveTo(130, 6, 32, -6);       // trailing edge
    ctx.lineTo(-32, -6);
    ctx.quadraticCurveTo(-130, 6, -238, 46);
    ctx.quadraticCurveTo(-256, 42, -252, 26);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(190,110,140,0.3)';
    ctx.beginPath();
    ctx.moveTo(-252, 26); ctx.quadraticCurveTo(-130, 10, -32, -6);
    ctx.lineTo(32, -6); ctx.quadraticCurveTo(130, 10, 252, 26);
    ctx.quadraticCurveTo(256, 42, 238, 46); ctx.quadraticCurveTo(130, 6, 32, -6);
    ctx.lineTo(-32, -6); ctx.quadraticCurveTo(-130, 6, -238, 46);
    ctx.quadraticCurveTo(-256, 42, -252, 26);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(150,90,115,0.45)'; ctx.lineWidth = 2;
    for (const fx of [-186, -104, 104, 186]) {
      ctx.beginPath(); ctx.moveTo(fx, -18); ctx.lineTo(fx * 1.03, 30); ctx.stroke();
    }
    for (const fx of [-160, 160]) {
      ctx.fillStyle = '#f78fb0';
      ctx.beginPath(); ctx.ellipse(fx, 2, 27, 12, fx < 0 ? 0.32 : -0.32, 0, 7); ctx.fill();
      ctx.fillStyle = '#fff6e8';
      ctx.beginPath(); ctx.ellipse(fx, 1, 14, 6.4, fx < 0 ? 0.32 : -0.32, 0, 7); ctx.fill();
    }
    ctx.strokeStyle = 'rgba(255,205,150,0.95)'; ctx.lineWidth = 3.6;
    ctx.beginPath();
    ctx.moveTo(-252, 26); ctx.quadraticCurveTo(-150, -34, -30, -52);
    ctx.stroke();
    // wingtip lights
    for (const [fx, col] of [[-252, '#ff6b6b'], [252, '#7dff9e']]) {
      ctx.save(); ctx.shadowColor = col; ctx.shadowBlur = 14;
      ctx.fillStyle = col;
      ctx.beginPath(); ctx.arc(fx, 30, 5, 0, 7); ctx.fill(); ctx.restore();
    }
    // engines slung under the wing, exhausts facing the camera
    for (const fx of [-112, 112]) {
      const eg = ctx.createLinearGradient(fx - 18, 0, fx + 18, 0);
      eg.addColorStop(0, '#ffe2c8'); eg.addColorStop(0.5, '#f6b8c6'); eg.addColorStop(1, '#b96a86');
      ctx.fillStyle = eg;
      ctx.beginPath(); ctx.ellipse(fx, 22, 19, 16, 0, 0, 7); ctx.fill();
      ctx.fillStyle = '#4a3350';
      ctx.beginPath(); ctx.ellipse(fx, 27, 12, 10, 0, 0, 7); ctx.fill();
      ctx.fillStyle = 'rgba(255,240,220,0.55)';
      ctx.beginPath(); ctx.ellipse(fx, 27, 6.4, 5, 0, 0, 7); ctx.fill();
    }

    // fuselage foreshortened: small nose far up-frame, widening to tail
    const body = ctx.createLinearGradient(-40, 0, 40, 0);
    body.addColorStop(0, '#ffe9d2'); body.addColorStop(0.38, '#fff8ec');
    body.addColorStop(0.78, '#f2bcc9'); body.addColorStop(1, '#cf8ba0');
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.moveTo(0, -104);                       // nose, far away
    ctx.quadraticCurveTo(17, -96, 24, -64);
    ctx.quadraticCurveTo(34, -18, 38, 26);
    ctx.quadraticCurveTo(38, 52, 20, 64);
    ctx.quadraticCurveTo(0, 72, -20, 64);
    ctx.quadraticCurveTo(-38, 52, -38, 26);
    ctx.quadraticCurveTo(-34, -18, -24, -64);
    ctx.quadraticCurveTo(-17, -96, 0, -104);
    ctx.closePath(); ctx.fill();
    // pink cheatline along the spine toward the tail
    ctx.fillStyle = '#f78fb0';
    ctx.beginPath();
    ctx.moveTo(-9, -88); ctx.quadraticCurveTo(0, -94, 9, -88);
    ctx.quadraticCurveTo(15, -20, 17, 40);
    ctx.quadraticCurveTo(10, 62, 0, 66);
    ctx.quadraticCurveTo(-10, 62, -17, 40);
    ctx.quadraticCurveTo(-15, -20, -9, -88);
    ctx.closePath(); ctx.fill();
    // canopy near the nose with one sun glint
    const glass = ctx.createLinearGradient(-14, -96, 14, -70);
    glass.addColorStop(0, '#8fd0e8'); glass.addColorStop(0.55, '#4a7fa8'); glass.addColorStop(1, '#2e4f78');
    ctx.fillStyle = glass;
    ctx.beginPath(); ctx.ellipse(0, -82, 12, 9, 0, 0, 7); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    ctx.beginPath(); ctx.ellipse(-4.4, -86, 3.6, 2.1, -0.6, 0, 7); ctx.fill();
    ctx.fillStyle = '#ffe6ae';
    for (const fy of [-58, -42, -26]) {
      for (const fx of [-24, 24]) {
        ctx.beginPath(); ctx.ellipse(fx, fy, 3.2, 4.2, 0, 0, 7); ctx.fill();
      }
    }
    if (st.bayOpen > 0) {
      ctx.fillStyle = '#5a3a52';
      ctx.beginPath(); ctx.ellipse(0, 46, 16, 10, 0, 0, 7); ctx.fill();
      ctx.fillStyle = '#f78fb0';
      ctx.beginPath(); ctx.ellipse(-18, 44, 6, 12, 0.5, 0, 7); ctx.fill();
      ctx.beginPath(); ctx.ellipse(18, 44, 6, 12, -0.5, 0, 7); ctx.fill();
    }
    // vertical fin: nearest the camera, rises from the tail toward viewer
    const fin = ctx.createLinearGradient(-13, 0, 13, 0);
    fin.addColorStop(0, '#ffb3c8'); fin.addColorStop(0.5, '#f78fb0'); fin.addColorStop(1, '#c95d84');
    ctx.fillStyle = fin;
    ctx.beginPath();
    ctx.moveTo(-5, 70);
    ctx.quadraticCurveTo(-14, 22, -6, -16);
    ctx.quadraticCurveTo(0, -28, 7, -16);
    ctx.quadraticCurveTo(14, 24, 7, 70);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(255,214,170,0.95)'; ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.moveTo(-5, 70); ctx.quadraticCurveTo(-14, 22, -6, -16);
    ctx.stroke();
    ctx.fillStyle = '#fff6e8';
    ctx.beginPath(); ctx.ellipse(0, 30, 9, 12, 0, 0, 7); ctx.fill();
    ctx.fillStyle = '#e4577f';
    ctx.beginPath(); ctx.arc(-3.2, 28, 1.8, 0, 7); ctx.fill();
    ctx.beginPath(); ctx.arc(3.2, 28, 1.8, 0, 7); ctx.fill();
    ctx.strokeStyle = '#e4577f'; ctx.lineWidth = 1.7;
    ctx.beginPath(); ctx.arc(0, 33, 3.4, 0.25, Math.PI - 0.25); ctx.stroke();
    // horizontal stabiliser, closest of all, swept toward camera
    const stab = ctx.createLinearGradient(-105, 0, 105, 0);
    stab.addColorStop(0, '#ffe9d2'); stab.addColorStop(0.5, '#fff6e8'); stab.addColorStop(1, '#d99aab');
    ctx.fillStyle = stab;
    ctx.beginPath();
    ctx.moveTo(-108, 82);
    ctx.quadraticCurveTo(-46, 58, 0, 60);
    ctx.quadraticCurveTo(46, 58, 108, 82);
    ctx.quadraticCurveTo(110, 93, 96, 95);
    ctx.quadraticCurveTo(0, 78, -96, 95);
    ctx.quadraticCurveTo(-110, 93, -108, 82);
    ctx.closePath(); ctx.fill();
    ctx.restore();
  }

  function panel(x, y, w, h, alpha = 0.62) {
    ctx.fillStyle = `rgba(34,20,52,${alpha})`;
    ctx.beginPath(); ctx.roundRect(x, y, w, h, 16); ctx.fill();
    ctx.strokeStyle = 'rgba(255,214,180,0.35)';
    ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.roundRect(x, y, w, h, 16); ctx.stroke();
  }

  function drawHUD(st) {
    const r = ROUTES[st.route];
    const pl = st.plane;
    // objective, top left and right — small, out of the focal path
    ctx.textAlign = 'left';
    ctx.font = '900 27px system-ui, sans-serif';
    ctx.fillStyle = '#fff3df';
    ctx.shadowColor = 'rgba(30,10,40,0.85)'; ctx.shadowBlur = 7;
    const dropNo = Math.min(3, st.dropsDone + (st.phase === 'drop' ? 1 : 0));
    ctx.fillText(st.phase === 'landed' ? 'HOME' : st.phase === 'return' ? 'RETURN HOME' : `DROP ${dropNo} / 3`, 34, 48);
    ctx.font = '600 16px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(255,236,214,0.92)';
    ctx.fillText(`${r.name} · ${st.phase === 'return' || st.phase === 'landed' ? 'Home Strip' : r.zones[st.zoneIndex].island}`, 34, 74);
    ctx.textAlign = 'right';
    ctx.font = '900 27px system-ui, sans-serif';
    ctx.fillStyle = '#fff3df';
    ctx.fillText(`SCORE ${st.score}`, W - 34, 48);
    ctx.font = '600 16px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(255,236,214,0.92)';
    const windTxt = `WIND ${r.wind > 0 ? '→' : '←'} ${Math.abs(r.wind).toFixed(1)} m/s`;
    ctx.fillText(windTxt, W - 34, 74);
    ctx.shadowBlur = 0;

    // decision banner, transparent, top safe zone: distance or window
    ctx.textAlign = 'center';
    if (st.phase === 'drop') {
      const zone = r.zones[st.zoneIndex];
      const dist = Math.max(0, Math.round(zone.s - pl.s));
      const inWindow = st.leadDist <= 80;
      ctx.font = `900 ${inWindow ? 34 : 40}px system-ui, sans-serif`;
      ctx.fillStyle = inWindow ? '#8dffab' : '#fff3df';
      ctx.shadowColor = 'rgba(30,10,40,0.9)'; ctx.shadowBlur = 10;
      ctx.fillText(inWindow ? 'DROP WINDOW — RELEASE NOW' : `${dist}m TO DROP ZONE`, W / 2, 52);
      if (pl.alt < LOW_PASS_ALT) { // lit whenever low, incl. parcel already away
        ctx.font = '900 33px system-ui, sans-serif';
        const lw = ctx.measureText('LOW PASS ×2').width + 34;
        ctx.shadowBlur = 0;
        ctx.fillStyle = 'rgba(90,52,8,0.55)';
        ctx.beginPath(); ctx.roundRect(W / 2 - lw / 2, 60, lw, 42, 21); ctx.fill();
        ctx.strokeStyle = '#ffe08a'; ctx.lineWidth = 2.6;
        ctx.beginPath(); ctx.roundRect(W / 2 - lw / 2, 60, lw, 42, 21); ctx.stroke();
        ctx.fillStyle = '#ffe08a';
        ctx.shadowColor = 'rgba(255,190,80,0.9)'; ctx.shadowBlur = 14;
        ctx.fillText('LOW PASS ×2', W / 2, 92);
      }
      ctx.shadowBlur = 0;
    } else if (st.phase === 'return') {
      const dist = Math.max(0, Math.round(4650 - pl.s));
      ctx.font = '900 38px system-ui, sans-serif';
      ctx.fillStyle = '#ffe6ae';
      ctx.shadowColor = 'rgba(30,10,40,0.9)'; ctx.shadowBlur = 10;
      ctx.fillText(`${dist}m TO HOME STRIP`, W / 2, 52);
      ctx.shadowBlur = 0;
    }
    // compass strip, <=8% of frame height
    ctx.save();
    ctx.beginPath(); ctx.rect(W / 2 - 230, 108, 460, 30); ctx.clip();
    ctx.font = '800 16px system-ui, sans-serif';
    for (let d = -60; d <= 60; d += 15) {
      const tick = Math.round(st.heading / 15) * 15 + d;
      const hdg = ((tick % 360) + 360) % 360;
      // ▼ at centre reads exactly st.heading: tick offset from heading
      const x = W / 2 + (tick - st.heading) * 3.4;
      ctx.strokeStyle = 'rgba(255,240,220,0.75)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(x, 112); ctx.lineTo(x, 122); ctx.stroke();
      ctx.fillStyle = 'rgba(255,240,220,0.92)';
      if (x > W / 2 - 204 && x < W / 2 + 204) ctx.fillText(String(hdg).padStart(3, '0'), x, 136);
    }
    ctx.restore();
    ctx.fillStyle = '#ffe08a';
    ctx.beginPath();
    ctx.moveTo(W / 2 - 7, 106); ctx.lineTo(W / 2 + 7, 106); ctx.lineTo(W / 2, 116);
    ctx.closePath(); ctx.fill();

    // instrument strip: altitude, speed, heading always lit together
    const bw = 760, bx = (W - bw) / 2, by = H - 92;
    panel(bx, by, bw, 72, 0.58);
    const cells = [
      ['ALT', `${Math.round(pl.alt)}`, 'm'],
      ['SPD', `${Math.round(pl.speed * 3.6)}`, 'km/h'],
      ['HDG', `${String(Math.round(st.heading)).padStart(3, '0')}°`, ''],
      ['PARCELS', '', ''],
      ['HULL', `${Math.round(st.hull)}%`, ''],
    ];
    cells.forEach(([label, value, unit], i) => {
      const cx = bx + 78 + i * 152;
      ctx.textAlign = 'center';
      ctx.font = '700 14px system-ui, sans-serif';
      ctx.fillStyle = 'rgba(255,214,180,0.85)';
      ctx.fillText(label, cx, by + 24);
      ctx.font = '900 31px system-ui, sans-serif';
      ctx.fillStyle = label === 'HULL' && st.hull < 35 ? '#ff9d8a' : '#fff6e8';
      if (label === 'PARCELS') {
        for (let pi = 0; pi < 3; pi++) {
          const px = cx - 42 + pi * 32, py = by + 36;
          ctx.fillStyle = pi < st.parcelsLeft ? '#f78fb0' : 'rgba(255,240,220,0.18)';
          ctx.beginPath(); ctx.roundRect(px, py, 24, 20, 4); ctx.fill();
          if (pi < st.parcelsLeft) {
            ctx.fillStyle = '#fff3df';
            ctx.fillRect(px + 10, py, 4, 20);
            ctx.fillRect(px, py + 8, 24, 4);
          }
        }
      } else {
        ctx.fillText(unit ? `${value}` : value, cx - (unit ? 12 : 0), by + 58);
      }
      if (unit) {
        ctx.font = '700 15px system-ui, sans-serif';
        ctx.fillStyle = 'rgba(255,236,214,0.85)';
        ctx.textAlign = 'left';
        ctx.fillText(unit, cx + ctx.measureText(value).width * 0.62, by + 58);
      }
      if (i < cells.length - 1) {
        ctx.strokeStyle = 'rgba(255,214,180,0.22)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(bx + 152 + i * 152, by + 13);
        ctx.lineTo(bx + 152 + i * 152, by + 59);
        ctx.stroke();
      }
    });

    // event feedback: one big readable line
    if (st.feedback && st.time - st.feedback.at < 2.6) {
      const age = st.time - st.feedback.at;
      const pop = 1 + Math.max(0, 0.35 - age) * 0.9;
      ctx.save();
      ctx.translate(W / 2, 196);
      ctx.scale(pop, pop);
      ctx.globalAlpha = age > 2.1 ? 1 - (age - 2.1) / 0.5 : 1;
      ctx.textAlign = 'center';
      ctx.font = '900 58px system-ui, sans-serif';
      ctx.fillStyle = st.feedback.color;
      ctx.shadowColor = 'rgba(40,12,44,0.9)'; ctx.shadowBlur = 16;
      ctx.fillText(st.feedback.text, 0, 0);
      if (st.feedback.sub) {
        ctx.font = '800 24px system-ui, sans-serif';
        ctx.fillStyle = '#fff3df';
        ctx.fillText(st.feedback.sub, 0, 38);
      }
      ctx.restore();
    }
  }


  // Foreground coast: seeded islets/reefs streaking past at the frame
  // edges so the lower half is terrain, not empty sea. Pure scenery,
  // deterministic from distance travelled.
  function drawForeground(st) {
    const r = ROUTES[st.route];
    const base = Math.floor(st.plane.s / 420);
    for (let i = -1; i < 5; i++) {
      const idx = base + i;
      const rnd = seeded(idx * 977 + st.route * 61 + 5);
      const side = idx % 2 === 0 ? -1 : 1;
      const isl = {
        s: idx * 420 + rnd() * 180,
        x: side * (360 + rnd() * 220),
        r: 120 + rnd() * 110,
      };
      drawIsland(st, isl, 300 + Math.abs(idx) % 40, false);
    }
    // near shore wedges sweeping in at the bottom corners
    for (const side of [-1, 1]) {
      const off = ((st.plane.s * 0.9) % 520);
      ctx.fillStyle = mix(r.land, '#ffe0b0', 0.12);
      ctx.beginPath();
      ctx.moveTo(side < 0 ? 0 : W, H);
      ctx.lineTo(side < 0 ? 0 : W, H - 168 - (side < 0 ? off * 0.05 : 26));
      ctx.quadraticCurveTo(W / 2 + side * 330, H - 64, W / 2 + side * 470, H);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = mix(r.sand, '#fff0d0', 0.15);
      ctx.beginPath();
      ctx.moveTo(side < 0 ? 0 : W, H - 166 - (side < 0 ? off * 0.05 : 26));
      ctx.quadraticCurveTo(W / 2 + side * 330, H - 62, W / 2 + side * 470, H - 4);
      ctx.lineTo(W / 2 + side * 470, H);
      ctx.quadraticCurveTo(W / 2 + side * 320, H - 46, side < 0 ? 0 : W, H - 96);
      ctx.closePath(); ctx.fill();
    }
  }

  // Rooftops streaking past the bottom corners on a low pass: the
  // 25 m skim reads in the foreground, not just on the altimeter.
  function drawLowRooftops(st) {
    if (st.screen !== 'fly' || st.phase !== 'drop' || st.plane.alt >= 40) return;
    const slide = (st.plane.s * 2.6) % 340;
    for (const side of [-1, 1]) {
      for (let i = 0; i < 2; i++) {
        const w = 190 - i * 46, h = 96 - i * 22;
        const cx = side < 0 ? -30 + i * 196 - slide * 0.35 : W + 30 - i * 196 + slide * 0.35;
        const baseY = H + 14 - i * 34;
        const topY = baseY - h;
        ctx.fillStyle = i ? '#f3e3c8' : '#fff1dd';
        ctx.fillRect(cx - w / 2, topY + h * 0.34, w, h * 0.66);
        ctx.fillStyle = i ? '#a84a3c' : '#b5503f';
        ctx.beginPath();
        ctx.moveTo(cx - w * 0.58, topY + h * 0.38);
        ctx.lineTo(cx, topY);
        ctx.lineTo(cx + w * 0.58, topY + h * 0.38);
        ctx.closePath(); ctx.fill();
        ctx.fillStyle = 'rgba(255,205,110,0.95)';
        ctx.shadowColor = '#ffcf6e'; ctx.shadowBlur = 12;
        ctx.fillRect(cx - w * 0.26, topY + h * 0.52, w * 0.17, h * 0.24);
        ctx.fillRect(cx + w * 0.1, topY + h * 0.52, w * 0.17, h * 0.24);
        ctx.shadowBlur = 0;
      }
    }
  }

  // Minimal side instruments: left vertical ALT/SPD tapes, right route
  // mini-map (three islands + home strip, progress dots). Thumb-sized,
  // edges only — the centre belongs to island, parcel and rings.
  function drawSideHUD(st) {
    if (st.screen !== 'fly') return;
    const r = ROUTES[st.route];
    const pl = st.plane;
    panel(18, 196, 64, 330, 0.5);
    ctx.textAlign = 'center';
    for (const [label, frac, val, y0] of [
      ['ALT', Math.min(1, pl.alt / 160), `${Math.round(pl.alt)}m`, 224],
      ['SPD', Math.min(1, pl.speed / 54), `${Math.round(pl.speed * 3.6)}`, 392],
    ]) {
      ctx.font = '800 13px system-ui, sans-serif';
      ctx.fillStyle = 'rgba(255,214,180,0.9)';
      ctx.fillText(label, 50, y0);
      ctx.fillStyle = 'rgba(255,240,220,0.18)';
      ctx.fillRect(44, y0 + 10, 12, 96);
      ctx.fillStyle = label === 'ALT' && pl.alt < LOW_PASS_ALT ? '#ffe08a' : '#8fd0e8';
      ctx.fillRect(44, y0 + 10 + 96 * (1 - frac), 12, 96 * frac);
      ctx.font = '900 16px system-ui, sans-serif';
      ctx.fillStyle = '#fff6e8';
      ctx.fillText(val, 50, y0 + 130);
    }
    // route mini-map
    const mx = W - 118, my = 196, mw = 100, mh = 196;
    panel(mx, my, mw, mh, 0.5);
    ctx.font = '800 12px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(255,214,180,0.92)';
    ctx.fillText('ROUTE', mx + mw / 2, my + 20);
    ctx.font = '700 10.5px system-ui, sans-serif';
    ctx.fillText('6 routes · 18 isles', mx + mw / 2, my + 36);
    const yFor = (sv) => my + mh - 22 - (Math.max(-300, Math.min(4900, sv)) + 300) / 5200 * (mh - 70);
    const xFor = (xv) => mx + mw / 2 + Math.max(-1, Math.min(1, xv / 300)) * 34;
    ctx.strokeStyle = 'rgba(255,240,220,0.4)'; ctx.lineWidth = 2;
    ctx.setLineDash([4, 5]);
    ctx.beginPath();
    ctx.moveTo(xFor(0), yFor(-260));
    for (const z of r.zones) ctx.lineTo(xFor(z.x), yFor(z.s));
    ctx.lineTo(xFor(0), yFor(RUNWAY_S));
    ctx.stroke(); ctx.setLineDash([]);
    r.zones.forEach((z, i) => {
      const done = st.results[i] && st.results[i].delivered;
      const active = st.phase === 'drop' && i === st.zoneIndex;
      ctx.fillStyle = done ? '#7dff9e' : active ? '#ffd873' : 'rgba(255,240,220,0.75)';
      ctx.beginPath(); ctx.arc(xFor(z.x), yFor(z.s), active ? 7 : 5.5, 0, 7); ctx.fill();
      ctx.strokeStyle = 'rgba(30,16,48,0.8)'; ctx.lineWidth = 1.6; ctx.stroke();
    });
    ctx.fillStyle = '#ffe6ae';
    ctx.font = '900 14px system-ui, sans-serif';
    ctx.fillText('⌂', xFor(0), yFor(RUNWAY_S) + 5);
    // plane marker
    const px = xFor(pl.x), py = yFor(pl.s);
    ctx.fillStyle = '#f78fb0';
    ctx.beginPath();
    ctx.moveTo(px, py - 9); ctx.lineTo(px - 6, py + 6); ctx.lineTo(px, py + 2); ctx.lineTo(px + 6, py + 6);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#fff6e8'; ctx.lineWidth = 1.4; ctx.stroke();
  }

  function drawWorld(st) {
    // low skim: camera drops ~10% with the plane, horizon sinks,
    // island and rooftops loom larger in the lower frame
    horizonY = HORIZON + (st.screen === 'fly' && st.phase === 'drop' && st.plane.alt < 40
      ? (40 - st.plane.alt) * 0.6 : 0);
    skyAndSea(st);
    const r = ROUTES[st.route];
    const items = r.zones.map((z, i) => ({ isl: z, seed: 11 + i * 7 + st.route * 3, runway: false, zone: i }));
    items.push({ isl: { s: RUNWAY_S, x: 0, r: 265 }, seed: 55 + st.route, runway: true, zone: -1 });
    items.sort((a, b) => b.isl.s - a.isl.s);
    for (const it of items) {
      drawIsland(st, it.isl, it.seed, it.runway);
      if (it.zone >= 0) {
        drawZone(st, it.isl, st.screen === 'fly' && st.phase === 'drop' && it.zone === st.zoneIndex,
          st.results[it.zone] && st.results[it.zone].delivered);
      }
    }
    // home strip marker while returning
    if (st.phase === 'return' && st.screen === 'fly') {
      const c = project(st, RUNWAY_S, 0, 0);
      if (c.dz > -200) {
        ctx.font = '800 19px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#ffe6ae';
        ctx.shadowColor = 'rgba(40,14,40,0.85)'; ctx.shadowBlur = 7;
        ctx.fillText('⌂ HOME STRIP — LAND SLOW & LOW', c.x, Math.max(120, c.y - 120 * c.scale - 14));
        ctx.shadowBlur = 0;
      }
    }
    drawForeground(st);
    drawLowRooftops(st);
    // speed streaks at the frame edges
    ctx.strokeStyle = 'rgba(255,240,220,0.35)'; ctx.lineWidth = 2.4; ctx.lineCap = 'round';
    const sr = seeded(99);
    for (let i = 0; i < 26; i++) {
      const side = i % 2 ? 1 : -1;
      const y = 330 + ((sr() * 340 + st.time * (180 + sr() * 160)) % 340);
      const x = W / 2 + side * (430 + sr() * 190);
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + side * 14, y + 34); ctx.stroke();
    }
    // dusk deepens monotonically across the run: gold at the second
    // drop, deeper at the third, deepest on the home strip. Grade is
    // stronger toward the sky; plane, parcel, HUD and runway lights
    // are drawn after it and keep their brightness.
    const grade = [0, 0.024, 0.088, 0.12][Math.min(3, st.dropsDone)]
      + (st.phase === 'return' || st.phase === 'landed' ? 0.05 : 0);
    if (grade > 0) {
      const g = ctx.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, `rgba(46,24,84,${grade + 0.05})`);
      g.addColorStop(0.55, `rgba(52,28,86,${grade})`);
      g.addColorStop(1, `rgba(40,22,74,${grade * 0.8})`);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
      if (st.phase === 'return' || st.phase === 'landed') {
        drawRunwayLights(st, { s: RUNWAY_S, x: 0, r: 265 });
      }
    }
    drawPlane(st);
    drawLead(st);
    for (const p of st.parcels) if (!p.landed) drawParcel(st, p);
    ctx.drawImage(finishLayer, 0, 0);
  }

  function bigTitle(lines, y) {
    ctx.textAlign = 'center';
    lines.forEach(([text, size, color, weight], i) => {
      ctx.font = `${weight || 900} ${size}px system-ui, sans-serif`;
      ctx.fillStyle = color;
      ctx.shadowColor = 'rgba(34,12,48,0.9)';
      ctx.shadowBlur = 18;
      ctx.fillText(text, W / 2, y + i * (size * 1.22));
    });
    ctx.shadowBlur = 0;
  }

  function drawTitle(st) {
    drawWorld(st);
    ctx.fillStyle = 'rgba(26,14,46,0.24)';
    ctx.fillRect(0, 0, W, H);
    bigTitle([
      ['MOCHI DROP RUN', 86, '#fff6e8'],
      ['Drop low ×2 — lead the ring', 29, '#ffd9a8', 700],
    ], 128);
    panel(W / 2 - 330, 470, 660, 158, 0.66);
    ctx.textAlign = 'center';
    ctx.font = '700 22px system-ui, sans-serif';
    ctx.fillStyle = '#fff3df';
    ctx.fillText('6 dusk routes · 18 island drop zones · 3 parcels a run', W / 2, 512);
    ctx.font = '600 19px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(255,236,214,0.94)';
    ctx.fillText('Steer A/D or mouse · climb & speed W/S · SPACE drops', W / 2, 546);
    ctx.fillText('Drop low for LOW PASS ×2, then land back home.', W / 2, 576);
    ctx.font = '900 25px system-ui, sans-serif';
    ctx.fillStyle = '#ffe08a';
    ctx.fillText('PRESS ENTER', W / 2, 614);
  }

  function drawRoutes(st) {
    const r = ROUTES[st.route];
    // dusk backdrop from the highlighted route
    const sky = ctx.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, r.sky[0]); sky.addColorStop(0.55, r.sky[1]);
    sky.addColorStop(0.8, r.sky[2]); sky.addColorStop(1, r.sea[1]);
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, H);
    bigTitle([['CHOOSE YOUR ROUTE', 52, '#fff6e8']], 86);
    ctx.textAlign = 'center';
    ctx.font = '600 20px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(255,240,220,0.95)';
    ctx.fillText('6 routes · 18 islands · every run ends back at the home strip', W / 2, 124);
    ROUTES.forEach((rt, i) => {
      const col = i % 3, row = Math.floor(i / 3);
      const x = 92 + col * 378, y = 156 + row * 238, w = 346, h = 208;
      const sel = i === st.route;
      panel(x, y, w, h, sel ? 0.78 : 0.52);
      if (sel) {
        ctx.strokeStyle = '#ffd873'; ctx.lineWidth = 3.4;
        ctx.beginPath(); ctx.roundRect(x, y, w, h, 16); ctx.stroke();
      }
      // mini coast strip in the route's own palette
      const mini = ctx.createLinearGradient(x, y + 14, x, y + 96);
      mini.addColorStop(0, rt.sky[0]); mini.addColorStop(0.38, rt.sky[2]); mini.addColorStop(0.62, rt.sky[3]); mini.addColorStop(0.64, rt.sea[0]); mini.addColorStop(1, rt.sea[1]);
      ctx.fillStyle = mini;
      ctx.beginPath(); ctx.roundRect(x + 16, y + 14, w - 32, 82, 10); ctx.fill();
      // sun sits where this route's heading puts it; ridge silhouette is
      // seeded per route so no two cards share a skyline
      const sunX = x + 40 + ((rt.heading % 360) / 360) * (w - 110);
      const ridge = seeded(700 + i * 131);
      ctx.fillStyle = 'rgba(38,24,66,0.55)';
      ctx.beginPath();
      ctx.moveTo(x + 16, y + 68);
      for (let px = 0; px <= 8; px++) {
        ctx.lineTo(x + 16 + px * ((w - 32) / 8), y + 68 - 8 - ridge() * 26);
      }
      ctx.lineTo(x + w - 16, y + 68);
      ctx.closePath(); ctx.fill();
      ctx.save();
      ctx.shadowColor = rt.sun; ctx.shadowBlur = 16;
      ctx.fillStyle = rt.sun;
      ctx.beginPath(); ctx.arc(sunX, y + 54, 12, 0, 7); ctx.fill();
      ctx.restore();
      // islands plotted from their real route data: along-track s across
      // the card, lateral x up/down, radius from the zone size
      rt.zones.forEach((z) => {
        const ix = x + 44 + ((z.s - 850) / 2700) * (w - 92);
        const iy = y + 80 + (z.x / 140) * 7;
        const ir = 26 + (z.r - 175) * 0.22;
        ctx.fillStyle = rt.sand;
        ctx.beginPath(); ctx.ellipse(ix, iy, ir, ir * 0.26, 0, 0, 7); ctx.fill();
        ctx.fillStyle = rt.land;
        ctx.beginPath(); ctx.ellipse(ix - 2, iy - 2.5, ir * 0.78, ir * 0.2, 0, 0, 7); ctx.fill();
        ctx.fillStyle = rt.landHi;
        ctx.beginPath(); ctx.ellipse(ix - 4, iy - 4, ir * 0.52, ir * 0.14, 0, 0, 7); ctx.fill();
        ctx.strokeStyle = '#ffd873'; ctx.lineWidth = 2.4;
        ctx.beginPath(); ctx.ellipse(ix, iy - 2, 12, 4.2, 0, 0, 7); ctx.stroke();
        if (z.lighthouse) {
          ctx.fillStyle = '#fff4e2';
          ctx.fillRect(ix + ir * 0.55, iy - 27, 6, 23);
          ctx.fillStyle = '#e4574f';
          ctx.fillRect(ix + ir * 0.55, iy - 20, 6, 6);
          ctx.fillStyle = 'rgba(255,232,170,0.5)';
          ctx.beginPath();
          ctx.moveTo(ix + ir * 0.55 + 3, iy - 27);
          ctx.lineTo(ix + ir * 0.55 + 34, iy - 34);
          ctx.lineTo(ix + ir * 0.55 + 34, iy - 20);
          ctx.closePath(); ctx.fill();
        }
      });
      // wind arrow in the thumbnail itself, length by real wind speed
      const wDir = rt.wind > 0 ? 1 : -1;
      const wLen = 16 + Math.abs(rt.wind) * 6;
      const wx = wDir > 0 ? x + 30 : x + w - 30;
      ctx.strokeStyle = '#aee6ff'; ctx.lineWidth = 3; ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(wx, y + 30); ctx.lineTo(wx + wDir * wLen, y + 30);
      ctx.moveTo(wx + wDir * wLen, y + 30);
      ctx.lineTo(wx + wDir * (wLen - 8), y + 24);
      ctx.moveTo(wx + wDir * wLen, y + 30);
      ctx.lineTo(wx + wDir * (wLen - 8), y + 36);
      ctx.stroke();
      ctx.textAlign = 'left';
      ctx.font = '900 25px system-ui, sans-serif';
      ctx.fillStyle = '#fff6e8';
      ctx.fillText(`${i + 1}. ${rt.name}`, x + 20, y + 132);
      ctx.fillStyle = 'rgba(255,236,214,0.94)';
      // shrink island line to fit inside the card with padding both sides
      const islLine = rt.zones.map((z) => z.island).join(' → ');
      let islSize = 14.5;
      ctx.font = `600 ${islSize}px system-ui, sans-serif`;
      while (ctx.measureText(islLine).width > w - 44 && islSize > 10) {
        islSize -= 0.5;
        ctx.font = `600 ${islSize}px system-ui, sans-serif`;
      }
      ctx.fillText(islLine, x + 20, y + 160);
      ctx.font = '600 14.5px system-ui, sans-serif';
      ctx.fillText(`Wind ${rt.wind > 0 ? '→' : '←'} ${Math.abs(rt.wind).toFixed(1)} m/s · heading ${String(rt.heading).padStart(3, '0')}°`, x + 20, y + 186);
    });
    ctx.textAlign = 'center';
    ctx.font = '800 21px system-ui, sans-serif';
    ctx.fillStyle = '#ffe08a';
    ctx.fillText('← → choose · ENTER take off', W / 2, H - 34);
    ctx.drawImage(finishLayer, 0, 0);
  }

  function drawEnd(st) {
    drawWorld(st);
    ctx.fillStyle = 'rgba(24,12,44,0.42)';
    ctx.fillRect(0, 0, W, H);
    const win = st.outcome === 'win';
    // result panel (the real flight) beside the flight-over card
    panel(120, 108, 620, 500, 0.78);
    panel(780, 108, 380, 500, 0.6);
    ctx.textAlign = 'center';
    ctx.font = '900 54px system-ui, sans-serif';
    ctx.fillStyle = win ? '#a8ffc0' : '#ffab96';
    ctx.fillText(win ? 'MISSION COMPLETE' : 'FLIGHT OVER', 430, 182);
    ctx.font = '700 23px system-ui, sans-serif';
    ctx.fillStyle = '#ffd9a8';
    ctx.fillText(st.endLine || '', 430, 222);
    ctx.font = '600 21px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(255,240,220,0.96)';
    const rows = [
      `Deliveries   ${st.delivered} / 3`,
      `Drop accuracy   ${Math.round(st.accuracy)}%`,
      `Touchdown   ${st.touchdownLine || '—'}`,
      `Hull   ${Math.round(st.hull)}%`,
    ];
    const rowY = [272, 312, 366, 406];
    rows.forEach((row, i) => ctx.fillText(row, 430, rowY[i]));
    ctx.font = '600 15px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(255,236,214,0.8)';
    ctx.fillText('accuracy = landing distance to centre (100% dead centre)', 430, 336);
    st.results.forEach((res, i) => {
      if (!res) return;
      ctx.font = '700 19px system-ui, sans-serif';
      ctx.fillStyle = res.delivered ? '#baffce' : '#ffb59d';
      const distTxt = typeof res.distance === 'number' ? ` · ${Math.round(res.distance)}m from centre` : '';
      ctx.fillText(`${ROUTES[st.route].zones[i].island}: ${res.band}${res.points ? ` +${res.points}` : ''}${distTxt}`, 430, 478 + i * 34);
    });
    ctx.font = '900 40px system-ui, sans-serif';
    ctx.fillStyle = '#ffe08a';
    ctx.fillText(`SCORE ${st.score}`, 430, 592);

    ctx.font = '900 33px system-ui, sans-serif';
    ctx.fillStyle = '#ffab96';
    ctx.fillText('FLIGHT OVER', 970, 182);
    ctx.font = '600 19px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(255,240,220,0.94)';
    const failRows = [
      'The run ends early if…',
      '',
      '· all 3 parcels miss',
      '· hull reaches 0%',
      '· you ditch in the sea',
      '· the strip rushes past',
      '',
      'Lead the ring, drop low,',
      'come home slow.',
    ];
    failRows.forEach((row, i) => ctx.fillText(row, 970, 238 + i * 38));
    ctx.font = '900 23px system-ui, sans-serif';
    ctx.fillStyle = '#ffe08a';
    ctx.fillText('ENTER — fly again', W / 2, H - 36);
  }

  return function render(st) {
    if (st.screen === 'title') drawTitle(st);
    else if (st.screen === 'routes') drawRoutes(st);
    else if (st.screen === 'end') drawEnd(st);
    else { drawWorld(st); drawSideHUD(st); drawHUD(st); }
  };
}
