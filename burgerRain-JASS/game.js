// ============================================================
// BURGER RAIN — Cyberpunk Arcade
// Single-file game logic. Canvas drawing + DOM HUD.
// ============================================================

(() => {
'use strict';

// --------- Cabinet scaling: fit to viewport ----------
const cabinet = document.getElementById('cabinet');
function fitCabinet() {
  const pad = 16;
  const W = window.innerWidth - pad * 2;
  const H = window.innerHeight - pad * 2;
  const baseW = 900, baseH = baseW * (1402/1122);
  const scale = Math.min(W / baseW, H / baseH, 1.2);
  cabinet.style.transform = `scale(${scale})`;
}
window.addEventListener('resize', fitCabinet);
fitCabinet();

// --------- Canvas setup ----------
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
ctx.imageSmoothingEnabled = false;

// Player on a separate canvas so it renders smooth (not pixelated)
const pCanvas = document.getElementById('game-player');
const pctx = pCanvas.getContext('2d');
pctx.imageSmoothingEnabled = true;
pctx.imageSmoothingQuality = 'high';

// Logical resolution for the game (pixel-art canvas)
const GW = 360; // game width
const GH = 460; // game height (vertical-ish to match cabinet area)
canvas.width = GW;
canvas.height = GH;
pCanvas.width = GW * 2;  // 2x for crisp player
pCanvas.height = GH * 2;

// --------- State ----------
const state = {
  screen: 'title', // title | playing | levelup | gameover | paused
  prev:   'title',
  t: 0,
  dt: 0,
  lastTime: performance.now(),
  // player
  player: {
    x: GW/2, y: GH - 70, w: 22, h: 36,
    vx: 0, speed: 130, dir: 1,
    facingT: 0,
    catchRadius: 22,
    hp: 3, maxHp: 3,
    invuln: 0,
    flash: 0,
    eatT: 0,
    dashCD: 0, dashing: 0,
  },
  // game stats
  score: 0,
  hiScore: parseInt(localStorage.getItem('br_hiscore') || '100000', 10),
  combo: 0,
  comboT: 0,
  comboMax: 0,
  level: 1,
  xp: 0,
  xpNeeded: 10,
  survTime: 0,
  // counters
  cntNormal: 0,
  cntToxic: 0,
  // spawn
  spawnTimer: 0,
  spawnInterval: 0.85,
  // entities
  burgers: [],
  particles: [],
  drops: [], // rain
  popups: [], // floating score
  trails: [],
  // events
  activeEvent: null, // { name, duration, t }
  eventCD: 8,
  // powerups (timed)
  pups: {}, // name -> {t, dur, color}
  // upgrades acquired
  ups: {
    speed: 0, hp: 0, magnet: 0, combo: 0, poisonRes: 0, dash: 0,
    slowtime: 0, crit: 0, shield: 0, autoheal: 0, revive: 0, radius: 0,
  },
  god: false,
  // input
  keys: {},
  // shake
  shake: 0,
  // tweaks
  tw: { spawn: 1, speed: 1, toxic: 0.2, rain: 'medium', crt: 'on' },
};

// --------- Audio (Web Audio API tiny synth) ----------
let actx = null;
function audio() {
  if (!actx) { try { actx = new (window.AudioContext || window.webkitAudioContext)(); } catch(_) {} }
  return actx;
}
function beep(freq, dur, type='square', vol=0.06, attack=0.005, slide=0) {
  const a = audio(); if (!a) return;
  const o = a.createOscillator();
  const g = a.createGain();
  o.type = type;
  o.frequency.value = freq;
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, freq+slide), a.currentTime + dur);
  g.gain.value = 0;
  g.gain.linearRampToValueAtTime(vol, a.currentTime + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, a.currentTime + dur);
  o.connect(g).connect(a.destination);
  o.start(); o.stop(a.currentTime + dur + 0.05);
}
const SFX = {
  eat:   () => { beep(660, 0.06, 'square', 0.05); setTimeout(()=>beep(880, 0.06, 'square', 0.05), 40); },
  toxic: () => { beep(160, 0.18, 'sawtooth', 0.08, 0.005, -100); },
  gold:  () => { for (let i=0;i<4;i++) setTimeout(()=>beep(880+i*140, 0.07, 'triangle', 0.05), i*50); },
  level: () => { [523,659,784,1047].forEach((f,i)=>setTimeout(()=>beep(f,0.12,'triangle',0.06),i*80)); },
  hit:   () => { beep(120, 0.22, 'square', 0.1, 0.005, -60); },
  start: () => { [392,523,659].forEach((f,i)=>setTimeout(()=>beep(f,0.1,'square',0.06),i*70)); },
  combo: (n) => { beep(440 + n*40, 0.06, 'square', 0.04); },
  event: () => { [220, 330, 220].forEach((f,i)=>setTimeout(()=>beep(f,0.14,'sawtooth',0.06),i*80)); },
};

// --------- Burger sprites (offscreen pre-render) ----------
const BURGER_TYPES = {
  normal:      { weight: 70, color: '#e0a854', accent: '#c2772a', glow: 'rgba(255,180,40,0.45)' },
  toxic:       { weight: 20, color: '#5fff3d', accent: '#1e9c0a', glow: 'rgba(120,255,80,0.6)' },
  golden:      { weight: 4,  color: '#ffd400', accent: '#a07000', glow: 'rgba(255,212,0,0.7)' },
  giant:       { weight: 3,  color: '#ff8c3d', accent: '#a04020', glow: 'rgba(255,140,60,0.6)' },
  spicy:       { weight: 2,  color: '#ff3355', accent: '#7a0010', glow: 'rgba(255,80,80,0.6)' },
  frozen:      { weight: 2,  color: '#9fe6ff', accent: '#3a7090', glow: 'rgba(160,220,255,0.6)' },
  radioactive: { weight: 1,  color: '#b855ff', accent: '#5a1a90', glow: 'rgba(180,80,255,0.7)' },
  rainbow:     { weight: 1,  color: '#ff2bd6', accent: '#2a0a3a', glow: 'rgba(255,200,255,0.7)' },
};

function makeBurgerSprite(type) {
  const t = BURGER_TYPES[type];
  const c = document.createElement('canvas');
  c.width = 24; c.height = 18;
  const g = c.getContext('2d');
  g.imageSmoothingEnabled = false;

  // Top bun (dome)
  g.fillStyle = t.color;
  drawPixels(g, 1, 0, [
    '....BBBBBBBBBBBB....',
    '..BBBBBBBBBBBBBBBB..',
    '.BBBBBBBBBBBBBBBBBB.',
    'BBBBBBBBBBBBBBBBBBBB',
  ], { B: t.color });

  // shading on bun
  drawPixels(g, 1, 0, [
    '....HHHH............',
    '..HHHHH.............',
    '.HHHH...............',
    'HHHH................',
  ], { H: shade(t.color, 1.2) });

  // sesame seeds
  g.fillStyle = '#fff5d0';
  if (type === 'toxic') g.fillStyle = '#d6ffb0';
  if (type === 'golden') g.fillStyle = '#fff';
  g.fillRect(7, 1, 2, 1);
  g.fillRect(13, 1, 2, 1);
  g.fillRect(10, 2, 2, 1);
  g.fillRect(16, 2, 2, 1);

  // bun bottom shadow line
  g.fillStyle = shade(t.color, 0.7);
  g.fillRect(1, 4, 22, 1);

  // cheese
  g.fillStyle = type === 'toxic' ? '#a8ff5a' : (type === 'frozen' ? '#cfe7ff' : '#ffcc3a');
  drawPixels(g, 0, 0, [
    '....................',
    '....................',
    '....................',
    '....................',
    '.CCCCCCCCCCCCCCCCCC.',
    'CCCCCCCCCCCCCCCCCCCC',
  ], { C: g.fillStyle });

  // lettuce
  g.fillStyle = type === 'toxic' ? '#3acc1a' : '#9eff5b';
  drawPixels(g, 0, 0, [
    '....................',
    '....................',
    '....................',
    '....................',
    '....................',
    '....................',
    'LLLLLLLLLLLLLLLLLLLL',
    '.L.LL.L.LL.L.LL.L.L.',
  ], { L: g.fillStyle });

  // patty
  g.fillStyle = type === 'toxic' ? '#1a4a08' : (type === 'spicy' ? '#7a0010' : (type === 'frozen' ? '#5a7a90' : '#3a1a08'));
  drawPixels(g, 0, 0, [
    '....................',
    '....................',
    '....................',
    '....................',
    '....................',
    '....................',
    '....................',
    '....................',
    'PPPPPPPPPPPPPPPPPPPP',
    'PPPPPPPPPPPPPPPPPPPP',
  ], { P: g.fillStyle });

  // bottom bun
  g.fillStyle = t.color;
  drawPixels(g, 0, 0, [
    '....................',
    '....................',
    '....................',
    '....................',
    '....................',
    '....................',
    '....................',
    '....................',
    '....................',
    '....................',
    'BBBBBBBBBBBBBBBBBBBB',
    'BBBBBBBBBBBBBBBBBBBB',
    '.BBBBBBBBBBBBBBBBBB.',
    '..BBBBBBBBBBBBBBBB..',
  ], { B: t.color });
  // bottom bun shading
  drawPixels(g, 0, 0, [
    '....................',
    '....................',
    '....................',
    '....................',
    '....................',
    '....................',
    '....................',
    '....................',
    '....................',
    '....................',
    'HHH.................',
    'HHH.................',
    '.HH.................',
    '..H.................',
  ], { H: shade(t.color, 0.7) });

  // toxic skull mark
  if (type === 'toxic') {
    g.fillStyle = '#0a0a0a';
    // tiny skull
    g.fillRect(10, 6, 4, 3);
    g.fillRect(11, 8, 1, 1);
    g.fillRect(12, 8, 1, 1);
  }
  // golden sparkle
  if (type === 'golden') {
    g.fillStyle = '#fff';
    g.fillRect(3, 2, 1, 1);
    g.fillRect(20, 6, 1, 1);
  }
  // rainbow stripes
  if (type === 'rainbow') {
    const colors = ['#ff2bd6','#ffd400','#5fff3d','#00f0ff','#b855ff'];
    for (let i=0;i<colors.length;i++) {
      g.fillStyle = colors[i];
      g.fillRect(2 + i*4, 10, 4, 1);
    }
  }
  return c;
}

function drawPixels(g, ox, oy, rows, palette) {
  for (let y = 0; y < rows.length; y++) {
    for (let x = 0; x < rows[y].length; x++) {
      const ch = rows[y][x];
      if (ch !== '.') {
        g.fillStyle = palette[ch] || '#fff';
        g.fillRect(ox + x, oy + y, 1, 1);
      }
    }
  }
}

function shade(hex, factor) {
  // Quick HSL shade
  const c = hex.replace('#','');
  const r = parseInt(c.slice(0,2),16), gC = parseInt(c.slice(2,4),16), b = parseInt(c.slice(4,6),16);
  const nr = Math.min(255, Math.max(0, Math.round(r*factor)));
  const ng = Math.min(255, Math.max(0, Math.round(gC*factor)));
  const nb = Math.min(255, Math.max(0, Math.round(b*factor)));
  return `rgb(${nr},${ng},${nb})`;
}

const SPRITES = {};
for (const k of Object.keys(BURGER_TYPES)) SPRITES[k] = makeBurgerSprite(k);

// --------- City background pre-render (parallax bands) ----------
function makeCity() {
  const c = document.createElement('canvas');
  c.width = GW; c.height = GH;
  const g = c.getContext('2d');
  g.imageSmoothingEnabled = false;

  // Sky gradient
  const sky = g.createLinearGradient(0, 0, 0, GH);
  sky.addColorStop(0, '#0a0420');
  sky.addColorStop(0.5, '#180a3a');
  sky.addColorStop(1, '#2a0a40');
  g.fillStyle = sky;
  g.fillRect(0, 0, GW, GH);

  // distant skyline
  const rng = mulberry32(123);
  for (let i = 0; i < 50; i++) {
    const bx = Math.floor(rng() * GW);
    const bh = Math.floor(20 + rng() * 50);
    const bw = Math.floor(8 + rng() * 14);
    g.fillStyle = `rgba(40,18,70,${0.5 + rng()*0.3})`;
    g.fillRect(bx, GH * 0.45 - bh, bw, bh + 40);
    // windows
    for (let wy = 0; wy < bh; wy += 4) {
      for (let wx = 1; wx < bw - 1; wx += 3) {
        if (rng() > 0.5) {
          const c2 = ['#ffd400','#ff2bd6','#00f0ff','#b855ff'][Math.floor(rng()*4)];
          g.fillStyle = c2;
          g.globalAlpha = 0.3 + rng()*0.5;
          g.fillRect(bx + wx, GH * 0.45 - bh + wy, 1, 1);
        }
      }
    }
    g.globalAlpha = 1;
  }

  // mid skyline
  for (let i = 0; i < 24; i++) {
    const bx = Math.floor(rng() * GW);
    const bh = Math.floor(40 + rng() * 90);
    const bw = Math.floor(16 + rng() * 26);
    g.fillStyle = `rgba(20,8,40,${0.85})`;
    g.fillRect(bx, GH * 0.6 - bh, bw, bh + 30);
    // windows
    for (let wy = 2; wy < bh - 2; wy += 5) {
      for (let wx = 2; wx < bw - 2; wx += 4) {
        if (rng() > 0.4) {
          const c2 = ['#ffd400','#ff2bd6','#00f0ff','#5fff3d','#b855ff'][Math.floor(rng()*5)];
          g.fillStyle = c2;
          g.globalAlpha = 0.5 + rng()*0.45;
          g.fillRect(bx + wx, GH * 0.6 - bh + wy, 2, 2);
        }
      }
    }
    g.globalAlpha = 1;
  }

  // Neon billboards
  drawBillboard(g, 8, 80, 60, 36, '#ff2bd6', 'BURGER');
  drawBillboard(g, 8, 122, 60, 18, '#ff2bd6', 'HEAVEN');
  drawBillboard(g, GW - 70, 90, 60, 40, '#b855ff', 'YUMMY');
  drawBillboard(g, GW - 70, 140, 60, 24, '#5fff3d', 'TOXIC');
  drawBillboard(g, 30, GH - 200, 36, 30, '#ffd400', 'EAT!');
  drawBillboard(g, GW/2 - 22, 180, 44, 38, '#5fff3d', 'TOXIC');

  // Street horizon
  g.fillStyle = '#0a0214';
  g.fillRect(0, GH - 90, GW, 90);

  // Wet street reflections (checker)
  for (let y = GH - 84; y < GH; y += 8) {
    for (let x = 0; x < GW; x += 16) {
      g.fillStyle = ((Math.floor(x/16) + Math.floor(y/8)) % 2 === 0) ? 'rgba(255,255,255,0.025)' : 'rgba(255,80,255,0.04)';
      g.fillRect(x, y, 8, 4);
    }
  }
  // street neon glow lines
  g.fillStyle = 'rgba(255,43,214,0.15)';
  g.fillRect(0, GH - 92, GW, 1);
  g.fillStyle = 'rgba(0,240,255,0.1)';
  g.fillRect(0, GH - 88, GW, 1);

  // Lamp posts
  for (let i=0;i<3;i++) {
    const lx = 30 + i * 110;
    g.fillStyle = '#1a0a26';
    g.fillRect(lx, GH - 130, 2, 50);
    g.fillStyle = '#ffd400';
    g.fillRect(lx - 3, GH - 132, 8, 4);
    // glow halo
    const halo = g.createRadialGradient(lx+1, GH - 130, 0, lx+1, GH - 130, 18);
    halo.addColorStop(0, 'rgba(255,212,0,0.35)');
    halo.addColorStop(1, 'rgba(255,212,0,0)');
    g.fillStyle = halo;
    g.fillRect(lx - 18, GH - 148, 38, 36);
  }
  return c;
}

function drawBillboard(g, x, y, w, h, color, text) {
  g.fillStyle = '#000';
  g.fillRect(x-1, y-1, w+2, h+2);
  g.strokeStyle = color;
  g.lineWidth = 1;
  g.strokeRect(x, y, w, h);
  // glow
  g.fillStyle = color;
  g.globalAlpha = 0.18;
  g.fillRect(x-3, y-3, w+6, h+6);
  g.globalAlpha = 1;
  g.fillStyle = color;
  g.font = '8px "Press Start 2P", monospace';
  g.textBaseline = 'middle';
  g.textAlign = 'center';
  g.fillText(text, x + w/2, y + h/2);
}

function mulberry32(a) {
  return function() {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    let t = a;
    t = Math.imul(t ^ t >>> 15, t | 1);
    t ^= t + Math.imul(t ^ t >>> 7, t | 61);
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  }
}

const CITY = makeCity();

// --------- Player sprite — drawn smooth to its own canvas with cel-shaded anime style ----------
function drawPlayer(g, p) {
  // p.x, p.y are in game-canvas coords (GW×GH). Player canvas is 2× resolution.
  const cx = p.x * 2;
  const cy = p.y * 2;
  g.save();
  g.translate(cx, cy);

  const dir = p.dir; // -1 or 1
  if (dir < 0) g.scale(-1, 1);

  // walk bob
  const moving = (state.keys['arrowleft'] || state.keys['arrowright'] || state.keys['a'] || state.keys['d'] || touchDir !== 0);
  const bob = moving ? Math.sin(state.t * 14) * 1.2 : Math.sin(state.t * 2) * 0.5;
  g.translate(0, bob);

  // Scale: sprite designed in a ~80px tall coordinate system
  const S = 1.1; // overall size multiplier on player canvas (which is 2x game canvas)
  g.scale(S, S);

  // Damage flash overlay
  const flashing = p.flash > 0 && Math.floor(state.t * 18) % 2 === 0;

  // ---- Palette ----
  const SKIN     = '#ffd6b5';
  const SKIN_SH  = '#e0a878';
  const SKIN_HI  = '#fff0d8';
  const HOODIE   = flashing ? '#ffffff' : '#cc2a2a';
  const HOODIE_S = flashing ? '#dcdcdc' : '#8a1818';
  const HOODIE_H = flashing ? '#ffffff' : '#ff5050';
  const HAIR     = '#1a1014';
  const HAIR_H   = '#3a2030';
  const JEANS    = '#2d3a55';
  const JEANS_S  = '#1a2238';
  const JEANS_H  = '#4a5878';
  const SHOE     = '#c62828';
  const SHOE_S   = '#7a1818';
  const SOLE     = '#f5f0e8';
  const STITCH   = '#fff';
  const LINE     = '#000';

  g.lineCap = 'round';
  g.lineJoin = 'round';

  // ============ SHADOW ============
  g.fillStyle = 'rgba(0,0,0,0.5)';
  g.beginPath();
  g.ellipse(0, 50, 22, 4, 0, 0, Math.PI * 2);
  g.fill();

  // ============ LEGS ============
  // Back leg
  g.fillStyle = JEANS_S;
  g.beginPath();
  g.moveTo(-2, 12);
  g.lineTo(-10, 14);
  g.lineTo(-12, 44);
  g.lineTo(-4, 45);
  g.closePath();
  g.fill();
  // Front leg
  g.fillStyle = JEANS;
  g.beginPath();
  g.moveTo(2, 12);
  g.lineTo(10, 14);
  g.lineTo(11, 44);
  g.lineTo(3, 45);
  g.closePath();
  g.fill();
  // leg highlight
  g.fillStyle = JEANS_H;
  g.fillRect(6, 18, 1.5, 22);
  // belt
  g.fillStyle = '#1a0f0a';
  g.fillRect(-11, 10, 22, 2.5);
  g.fillStyle = '#c2a05a';
  g.fillRect(-2, 10, 4, 2.5);
  // outline legs
  g.strokeStyle = LINE;
  g.lineWidth = 0.8;
  g.beginPath();
  g.moveTo(-12, 44); g.lineTo(-10, 14);
  g.moveTo(11, 44); g.lineTo(10, 14);
  g.moveTo(-4, 45); g.lineTo(-2, 14);
  g.moveTo(4, 45); g.lineTo(2, 14);
  g.stroke();

  // ============ SHOES ============
  // Back shoe
  g.fillStyle = SHOE_S;
  g.beginPath();
  g.moveTo(-13, 44); g.lineTo(-3, 44); g.lineTo(-3, 49); g.lineTo(-13, 49);
  g.closePath(); g.fill();
  // Front shoe
  g.fillStyle = SHOE;
  g.beginPath();
  g.moveTo(2, 44); g.lineTo(13, 44); g.lineTo(14, 47); g.lineTo(13, 49); g.lineTo(2, 49);
  g.closePath(); g.fill();
  // tip highlight
  g.fillStyle = '#ff5050';
  g.fillRect(9, 45, 4, 1.5);
  // soles
  g.fillStyle = SOLE;
  g.fillRect(-14, 48.5, 11, 1.8);
  g.fillRect(2, 48.5, 12, 1.8);
  // laces stitching
  g.strokeStyle = STITCH;
  g.lineWidth = 0.4;
  for (let i = 0; i < 2; i++) {
    g.beginPath();
    g.moveTo(4 + i*2, 45.5); g.lineTo(7 + i*2, 45.5);
    g.stroke();
  }
  // outline shoes
  g.strokeStyle = LINE; g.lineWidth = 0.8;
  g.strokeRect(-13, 44, 10, 5);
  g.strokeRect(2, 44, 12, 5);

  // ============ HOODIE BODY ============
  // back/shadow side of hoodie
  g.fillStyle = HOODIE_S;
  g.beginPath();
  g.moveTo(-13, -8);
  g.lineTo(-14, 12);
  g.lineTo(13, 12);
  g.lineTo(13, -8);
  g.quadraticCurveTo(0, -14, -13, -8);
  g.fill();

  // main hoodie front
  g.fillStyle = HOODIE;
  g.beginPath();
  g.moveTo(-12, -6);
  g.lineTo(-13, 11);
  g.lineTo(12, 11);
  g.lineTo(12, -6);
  g.quadraticCurveTo(0, -12, -12, -6);
  g.fill();

  // V-neck / hood opening shadow
  g.fillStyle = HOODIE_S;
  g.beginPath();
  g.moveTo(-5, -9);
  g.quadraticCurveTo(0, -2, 5, -9);
  g.lineTo(3, -10);
  g.quadraticCurveTo(0, -5, -3, -10);
  g.closePath();
  g.fill();

  // hoodie highlight
  g.fillStyle = HOODIE_H;
  g.fillRect(-11, -4, 2, 14);

  // kangaroo pouch line
  g.strokeStyle = HOODIE_S;
  g.lineWidth = 0.8;
  g.beginPath();
  g.moveTo(-9, 4); g.quadraticCurveTo(0, 9, 9, 4);
  g.stroke();

  // drawstrings
  g.strokeStyle = '#f0eadd';
  g.lineWidth = 0.9;
  g.beginPath();
  g.moveTo(-3, -8); g.lineTo(-3.5, 3);
  g.moveTo(3, -8);  g.lineTo(3.8, 4);
  g.stroke();
  // string tips
  g.fillStyle = '#f0eadd';
  g.beginPath(); g.arc(-3.5, 3.5, 0.9, 0, Math.PI*2); g.fill();
  g.beginPath(); g.arc(3.8, 4.5, 0.9, 0, Math.PI*2); g.fill();

  // outline hoodie
  g.strokeStyle = LINE; g.lineWidth = 0.8;
  g.beginPath();
  g.moveTo(-12, -6);
  g.lineTo(-13, 11);
  g.lineTo(12, 11);
  g.lineTo(12, -6);
  g.quadraticCurveTo(0, -12, -12, -6);
  g.stroke();

  // ============ ARMS ============
  const armRaised = p.eatT > 0;
  if (armRaised) {
    // both arms up, holding burger
    // back arm
    g.fillStyle = HOODIE_S;
    g.beginPath();
    g.moveTo(-12, -6); g.lineTo(-16, -18); g.lineTo(-12, -22); g.lineTo(-9, -8); g.closePath();
    g.fill();
    // front arm
    g.fillStyle = HOODIE;
    g.beginPath();
    g.moveTo(11, -6); g.lineTo(16, -18); g.lineTo(12, -22); g.lineTo(8, -7); g.closePath();
    g.fill();
    // hands (skin)
    g.fillStyle = SKIN;
    g.beginPath(); g.arc(-14, -22, 2.4, 0, Math.PI*2); g.fill();
    g.beginPath(); g.arc(14, -22, 2.4, 0, Math.PI*2); g.fill();
    g.strokeStyle = LINE; g.lineWidth = 0.7;
    g.beginPath(); g.arc(-14, -22, 2.4, 0, Math.PI*2); g.stroke();
    g.beginPath(); g.arc(14, -22, 2.4, 0, Math.PI*2); g.stroke();
    // arm outlines
    g.beginPath();
    g.moveTo(-12, -6); g.lineTo(-16, -18); g.lineTo(-12, -22);
    g.moveTo(11, -6); g.lineTo(16, -18); g.lineTo(12, -22);
    g.stroke();
  } else {
    // arms hanging
    // back arm
    g.fillStyle = HOODIE_S;
    g.beginPath();
    g.moveTo(-12, -4); g.lineTo(-14, 9); g.lineTo(-10, 10); g.lineTo(-9, -4); g.closePath();
    g.fill();
    // front arm
    g.fillStyle = HOODIE;
    g.beginPath();
    g.moveTo(11, -4); g.lineTo(13, 9); g.lineTo(9, 10); g.lineTo(8, -4); g.closePath();
    g.fill();
    // hoodie cuff
    g.fillStyle = HOODIE_S;
    g.fillRect(-14, 8, 4, 2);
    g.fillRect(9, 8, 4, 2);
    // hands
    g.fillStyle = SKIN;
    g.beginPath(); g.arc(-12, 11, 2.2, 0, Math.PI*2); g.fill();
    g.beginPath(); g.arc(11, 11, 2.2, 0, Math.PI*2); g.fill();
    g.strokeStyle = LINE; g.lineWidth = 0.7;
    g.beginPath(); g.arc(-12, 11, 2.2, 0, Math.PI*2); g.stroke();
    g.beginPath(); g.arc(11, 11, 2.2, 0, Math.PI*2); g.stroke();
    // arm outlines
    g.beginPath();
    g.moveTo(-12, -4); g.lineTo(-14, 9);
    g.moveTo(-9, -4); g.lineTo(-10, 10);
    g.moveTo(11, -4); g.lineTo(13, 9);
    g.moveTo(8, -4); g.lineTo(9, 10);
    g.stroke();
  }

  // ============ HOOD (behind head) ============
  g.fillStyle = HOODIE_S;
  g.beginPath();
  g.moveTo(-13, -8);
  g.quadraticCurveTo(-14, -22, 0, -23);
  g.quadraticCurveTo(14, -22, 13, -8);
  g.quadraticCurveTo(8, -14, 0, -14);
  g.quadraticCurveTo(-8, -14, -13, -8);
  g.fill();
  g.strokeStyle = LINE; g.lineWidth = 0.8;
  g.beginPath();
  g.moveTo(-13, -8);
  g.quadraticCurveTo(-14, -22, 0, -23);
  g.quadraticCurveTo(14, -22, 13, -8);
  g.stroke();

  // ============ HEAD ============
  // face
  g.fillStyle = SKIN;
  g.beginPath();
  g.moveTo(-7, -10);
  g.quadraticCurveTo(-8, -18, -5, -21);
  g.quadraticCurveTo(0, -23, 5, -21);
  g.quadraticCurveTo(8, -18, 7, -10);
  g.quadraticCurveTo(5, -7, 0, -7);
  g.quadraticCurveTo(-5, -7, -7, -10);
  g.fill();

  // chin/jaw shadow
  g.fillStyle = SKIN_SH;
  g.beginPath();
  g.moveTo(-6, -9);
  g.quadraticCurveTo(0, -6.5, 6, -9);
  g.quadraticCurveTo(3, -8, 0, -8);
  g.quadraticCurveTo(-3, -8, -6, -9);
  g.closePath();
  g.fill();
  // cheek
  g.fillStyle = 'rgba(255,140,140,0.35)';
  g.beginPath();
  g.ellipse(4, -12, 1.6, 1, 0, 0, Math.PI*2);
  g.fill();
  g.beginPath();
  g.ellipse(-4, -12, 1.6, 1, 0, 0, Math.PI*2);
  g.fill();

  // ============ HAIR — spiky bangs + side tufts ============
  g.fillStyle = HAIR;
  // main mass
  g.beginPath();
  g.moveTo(-7, -16);
  g.lineTo(-8, -19);
  g.lineTo(-5, -20);
  g.lineTo(-6, -22);
  g.lineTo(-2, -21);
  g.lineTo(-1, -23);
  g.lineTo(2, -21);
  g.lineTo(4, -23);
  g.lineTo(5, -20);
  g.lineTo(8, -19);
  g.lineTo(7, -16);
  // forehead bangs
  g.lineTo(6, -15);
  g.lineTo(3, -17);
  g.lineTo(1, -14);
  g.lineTo(-2, -17);
  g.lineTo(-4, -14);
  g.lineTo(-6, -16);
  g.closePath();
  g.fill();
  // side spike
  g.beginPath();
  g.moveTo(-7, -14);
  g.lineTo(-9, -10);
  g.lineTo(-6, -12);
  g.closePath();
  g.fill();
  g.beginPath();
  g.moveTo(7, -14);
  g.lineTo(9, -10);
  g.lineTo(6, -12);
  g.closePath();
  g.fill();
  // hair highlights
  g.fillStyle = HAIR_H;
  g.fillRect(-3, -20, 1.2, 3);
  g.fillRect(2, -19, 1, 2);

  // ============ EYES ============
  if (armRaised) {
    // closed/squinting joy eyes
    g.strokeStyle = LINE; g.lineWidth = 1;
    g.beginPath();
    g.moveTo(-4.5, -13); g.quadraticCurveTo(-3, -14.5, -1.5, -13);
    g.moveTo(1.5, -13);  g.quadraticCurveTo(3, -14.5, 4.5, -13);
    g.stroke();
  } else {
    // big anime eyes
    // eye whites
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.ellipse(-3, -13, 1.6, 2.2, 0, 0, Math.PI*2);
    g.fill();
    g.beginPath();
    g.ellipse(3, -13, 1.6, 2.2, 0, 0, Math.PI*2);
    g.fill();
    // iris (dark)
    g.fillStyle = '#3a1a0a';
    g.beginPath();
    g.ellipse(-3, -12.8, 1.3, 1.8, 0, 0, Math.PI*2);
    g.fill();
    g.beginPath();
    g.ellipse(3, -12.8, 1.3, 1.8, 0, 0, Math.PI*2);
    g.fill();
    // pupil
    g.fillStyle = LINE;
    g.beginPath();
    g.ellipse(-3, -12.6, 0.55, 1, 0, 0, Math.PI*2);
    g.fill();
    g.beginPath();
    g.ellipse(3, -12.6, 0.55, 1, 0, 0, Math.PI*2);
    g.fill();
    // shine
    g.fillStyle = '#ffffff';
    g.beginPath(); g.arc(-2.5, -13.6, 0.5, 0, Math.PI*2); g.fill();
    g.beginPath(); g.arc(3.5, -13.6, 0.5, 0, Math.PI*2); g.fill();
    // eyelash upper
    g.strokeStyle = LINE; g.lineWidth = 0.8;
    g.beginPath();
    g.moveTo(-4.6, -14); g.quadraticCurveTo(-3, -15.2, -1.4, -14);
    g.moveTo(1.4, -14);  g.quadraticCurveTo(3, -15.2, 4.6, -14);
    g.stroke();
    // brows
    g.lineWidth = 0.9;
    g.beginPath();
    g.moveTo(-5, -16.5); g.lineTo(-1.5, -16);
    g.moveTo(1.5, -16);  g.lineTo(5, -16.5);
    g.stroke();
  }

  // ============ MOUTH ============
  if (armRaised) {
    // open mouth eating
    g.fillStyle = '#5a1010';
    g.beginPath();
    g.ellipse(0, -9.5, 2.2, 1.6, 0, 0, Math.PI*2);
    g.fill();
    // tongue
    g.fillStyle = '#ff7a8a';
    g.beginPath();
    g.ellipse(0, -9, 1.6, 0.9, 0, 0, Math.PI*2);
    g.fill();
    // teeth top
    g.fillStyle = '#fff';
    g.fillRect(-1.8, -10.6, 3.6, 0.7);
    // mouth outline
    g.strokeStyle = LINE; g.lineWidth = 0.8;
    g.beginPath();
    g.ellipse(0, -9.5, 2.2, 1.6, 0, 0, Math.PI*2);
    g.stroke();
  } else {
    // closed determined mouth
    g.strokeStyle = LINE; g.lineWidth = 0.9;
    g.beginPath();
    g.moveTo(-1.6, -9.5); g.quadraticCurveTo(0, -8.8, 1.6, -9.5);
    g.stroke();
  }

  // face outline
  g.strokeStyle = LINE; g.lineWidth = 0.9;
  g.beginPath();
  g.moveTo(-7, -10);
  g.quadraticCurveTo(-8, -18, -5, -21);
  g.quadraticCurveTo(0, -23, 5, -21);
  g.quadraticCurveTo(8, -18, 7, -10);
  g.quadraticCurveTo(5, -7, 0, -7);
  g.quadraticCurveTo(-5, -7, -7, -10);
  g.stroke();

  // hair outline (over face)
  g.strokeStyle = LINE; g.lineWidth = 0.7;
  g.beginPath();
  g.moveTo(-7, -16);
  g.lineTo(-8, -19);
  g.lineTo(-5, -20);
  g.lineTo(-6, -22);
  g.lineTo(-2, -21);
  g.lineTo(-1, -23);
  g.lineTo(2, -21);
  g.lineTo(4, -23);
  g.lineTo(5, -20);
  g.lineTo(8, -19);
  g.lineTo(7, -16);
  g.lineTo(6, -15);
  g.lineTo(3, -17);
  g.lineTo(1, -14);
  g.lineTo(-2, -17);
  g.lineTo(-4, -14);
  g.lineTo(-6, -16);
  g.closePath();
  g.stroke();

  g.restore();

  // ============ FX RINGS (drawn unscaled so they read on canvas) ============
  if (state.ups.radius || state.ups.magnet) {
    g.save();
    g.translate(cx, cy);
    g.strokeStyle = `rgba(0,240,255,${0.18 + Math.sin(state.t*4)*0.06})`;
    g.lineWidth = 1.6;
    g.beginPath();
    g.arc(0, 0, (p.catchRadius + (state.ups.magnet ? 12 : 0)) * 2, 0, Math.PI*2);
    g.stroke();
    g.restore();
  }
  if (state.pups.shield) {
    g.save();
    g.translate(cx, cy);
    const r = 44 + Math.sin(state.t*6)*1.5;
    const grad = g.createRadialGradient(0, -2, r * 0.6, 0, -2, r);
    grad.addColorStop(0, 'rgba(0,240,255,0)');
    grad.addColorStop(0.7, 'rgba(0,240,255,0.18)');
    grad.addColorStop(1, 'rgba(0,240,255,0.7)');
    g.fillStyle = grad;
    g.beginPath(); g.arc(0, -4, r, 0, Math.PI*2); g.fill();
    g.strokeStyle = 'rgba(0,240,255,0.8)';
    g.lineWidth = 1.4;
    g.beginPath(); g.arc(0, -4, r, 0, Math.PI*2); g.stroke();
    g.restore();
  }
  if (state.pups.invincible) {
    g.save();
    g.translate(cx, cy);
    const hue = (state.t * 360) % 360;
    for (let i = 0; i < 3; i++) {
      g.strokeStyle = `hsla(${(hue + i*120) % 360}, 100%, 60%, ${0.5 - i*0.13})`;
      g.lineWidth = 1.6;
      g.beginPath();
      g.arc(0, -4, 42 + i*4, 0, Math.PI*2);
      g.stroke();
    }
    g.restore();
  }
}

// --------- Input ----------
const keys = state.keys;
window.addEventListener('keydown', (e) => {
  keys[e.key.toLowerCase()] = true;
  if (e.key === ' ' || e.code === 'Space') {
    e.preventDefault();
    keys[' '] = true;
    onSpace();
  }
  if (e.key.toLowerCase() === 'p') togglePause();
  if (e.key === '1' || e.key === '2' || e.key === '3') {
    if (state.screen === 'levelup') chooseUpgrade(parseInt(e.key,10) - 1);
  }
});
window.addEventListener('keyup', (e) => {
  keys[e.key.toLowerCase()] = false;
  if (e.code === 'Space') keys[' '] = false;
});
// Touch: tap left/right halves of stage
const stage = document.getElementById('stage');
let touchDir = 0;
stage.addEventListener('touchstart', (e) => {
  const r = stage.getBoundingClientRect();
  const t = e.touches[0];
  const x = t.clientX - r.left;
  touchDir = x < r.width/2 ? -1 : 1;
  if (state.screen === 'title' || state.screen === 'gameover') onSpace();
});
stage.addEventListener('touchend', () => { touchDir = 0; });

function onSpace() {
  audio();
  if (state.screen === 'title') startGame();
  else if (state.screen === 'gameover') startGame();
  else if (state.screen === 'paused') togglePause();
}
function togglePause() {
  if (state.screen === 'playing') {
    state.screen = 'paused';
    document.getElementById('screen-pause').classList.remove('hidden');
  } else if (state.screen === 'paused') {
    state.screen = 'playing';
    document.getElementById('screen-pause').classList.add('hidden');
  }
}

// --------- Game flow ----------
function startGame() {
  resetState();
  state.screen = 'playing';
  hideAllOverlays();
  SFX.start();
}
function hideAllOverlays() {
  ['screen-title','screen-levelup','screen-gameover','screen-pause'].forEach(id => {
    document.getElementById(id).classList.add('hidden');
  });
}
function resetState() {
  state.score = 0; state.combo = 0; state.comboMax = 0; state.comboT = 0;
  state.level = 1; state.xp = 0; state.xpNeeded = 10;
  state.survTime = 0; state.spawnTimer = 0; state.spawnInterval = 0.85;
  state.burgers.length = 0; state.particles.length = 0; state.popups.length = 0;
  state.trails.length = 0;
  state.player.hp = 3; state.player.maxHp = 3;
  state.player.x = GW/2; state.player.invuln = 0; state.player.flash = 0;
  state.player.speed = 130; state.player.catchRadius = 22;
  state.player.eatT = 0; state.player.dashCD = 0; state.player.dashing = 0;
  state.cntNormal = 0; state.cntToxic = 0;
  state.activeEvent = null; state.eventCD = 8;
  state.pups = {};
  state.ups = { speed: 0, hp: 0, magnet: 0, combo: 0, poisonRes: 0, dash: 0, slowtime: 0, crit: 0, shield: 0, autoheal: 0, revive: 0, radius: 0 };
  state.shake = 0;
}

function gameOver() {
  if (state.ups.revive && !state.god) {
    state.ups.revive -= 1;
    state.player.hp = 2;
    state.player.invuln = 2;
    state.player.flash = 1.5;
    flashScreen(0.6);
    showEvent('★ REVIVED ★', 'var(--neon-cyan)');
    return;
  }
  state.screen = 'gameover';
  if (state.score > state.hiScore) {
    state.hiScore = state.score;
    localStorage.setItem('br_hiscore', state.hiScore.toString());
  }
  document.getElementById('go-score').textContent = pad(state.score, 7);
  document.getElementById('go-time').textContent  = Math.floor(state.survTime) + 's';
  document.getElementById('go-combo').textContent = 'x' + state.comboMax;
  document.getElementById('go-level').textContent = state.level;
  document.getElementById('screen-gameover').classList.remove('hidden');
}

// --------- Spawning ----------
function rollBurgerType() {
  const tw = state.tw;
  // forced toxic rate
  const toxicChance = tw.toxic + (state.activeEvent && state.activeEvent.name === 'TOXIC STORM' ? 0.5 : 0);
  if (Math.random() < toxicChance) return 'toxic';
  // weighted special
  const r = Math.random();
  if (state.activeEvent && state.activeEvent.name === 'HAPPY HOUR' && r < 0.25) return 'golden';
  if (r < 0.04) return 'golden';
  if (r < 0.07) return 'giant';
  if (r < 0.10) return 'spicy';
  if (r < 0.13) return 'frozen';
  if (r < 0.145) return 'radioactive';
  if (r < 0.155) return 'rainbow';
  return 'normal';
}

function spawnBurger(forceType) {
  const type = forceType || rollBurgerType();
  const margin = 12;
  const b = {
    x: margin + Math.random() * (GW - margin * 2),
    y: -16,
    vy: (40 + Math.random() * 30 + state.level * 4) * state.tw.speed,
    vx: (Math.random() - 0.5) * 8,
    type,
    spin: (Math.random() - 0.5) * 0.04,
    rot: 0,
    size: type === 'giant' ? 1.6 : 1.0,
    age: 0,
    glow: BURGER_TYPES[type].glow,
  };
  state.burgers.push(b);
}

// --------- Random events ----------
const EVENTS = [
  { name: 'TOXIC STORM',        color: 'var(--neon-green)', dur: 8 },
  { name: 'BURGER FRENZY',      color: 'var(--neon-yellow)', dur: 6 },
  { name: 'HAPPY HOUR',         color: 'var(--neon-pink)', dur: 8 },
  { name: 'GLITCH MODE',        color: 'var(--neon-purple)', dur: 5 },
  { name: 'METEOR RAIN',        color: 'var(--neon-red)', dur: 6 },
];
function triggerEvent() {
  const ev = { ...EVENTS[Math.floor(Math.random() * EVENTS.length)] };
  ev.t = 0;
  state.activeEvent = ev;
  showEvent('!! ' + ev.name + ' !!', ev.color);
  SFX.event();
  state.shake = 0.5;
}
function showEvent(text, color) {
  const el = document.getElementById('event-banner');
  el.style.color = color;
  el.textContent = text;
  el.classList.add('show');
  clearTimeout(showEvent._t);
  showEvent._t = setTimeout(() => el.classList.remove('show'), 1800);
}

// --------- Particles ----------
function emit(x, y, color, count = 8, speed = 60, life = 0.6) {
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    state.particles.push({
      x, y,
      vx: Math.cos(a) * speed * (0.4 + Math.random()*0.8),
      vy: Math.sin(a) * speed * (0.4 + Math.random()*0.8) - 20,
      life, age: 0, color, size: 1 + Math.random() * 2,
    });
  }
}
function emitScore(x, y, text, color) {
  state.popups.push({ x, y, text, color, life: 1.0, age: 0, vy: -30 });
}

function flashScreen(intensity = 0.4) {
  const f = document.getElementById('dmg-flash');
  f.classList.add('on');
  f.style.background = `rgba(255,51,85,${intensity})`;
  setTimeout(() => f.classList.remove('on'), 120);
}

// --------- Upgrades / Level Up ----------
const UPGRADES = [
  { id: 'speed',     name: 'PIES VELOCES',    desc: '+20% velocidad de movimiento', icon: '⚡' },
  { id: 'hp',        name: 'CORAZÓN +',        desc: '+1 vida máxima y cura completa', icon: '♥' },
  { id: 'magnet',    name: 'IMÁN DE BURGER',  desc: 'Atrae burgers cercanas hacia ti', icon: '✦' },
  { id: 'combo',     name: 'COMBO BOOST',     desc: 'Combos duran 50% más tiempo',     icon: '★' },
  { id: 'poisonRes', name: 'ANTI-TÓXICO',     desc: 'Reduce daño tóxico a la mitad',   icon: '☣' },
  { id: 'radius',    name: 'GRAN BOCADO',     desc: 'Radio de captura +30%',            icon: '◯' },
  { id: 'slowtime',  name: 'TIEMPO LENTO',    desc: 'Las burgers caen 15% más lento',  icon: '⧗' },
  { id: 'crit',      name: 'CRÍTICO',         desc: '25% chance de x3 puntos',          icon: '✸' },
  { id: 'shield',    name: 'ESCUDO NEÓN',     desc: 'Inmune al próximo daño',           icon: '◈' },
  { id: 'autoheal',  name: 'AUTO-HEAL',       desc: '+1 vida cada 25 burgers',          icon: '✚' },
  { id: 'revive',    name: 'REVIVIR x1',      desc: 'Renaces al morir (1 vez)',         icon: '☥' },
  { id: 'dash',      name: 'DASH',            desc: 'Esquive rápido (auto)',            icon: '»' },
];

function offerLevelUp() {
  state.screen = 'levelup';
  state.prev = 'playing';
  SFX.level();
  // pick 3 random
  const pool = UPGRADES.slice();
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i+1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  const choices = pool.slice(0, 3);
  const cardsEl = document.getElementById('levelup-cards');
  cardsEl.innerHTML = '';
  choices.forEach((u, i) => {
    const c = document.createElement('div');
    c.className = 'card';
    c.innerHTML = `
      <div class="num">${i+1}/3</div>
      <div class="icon" style="color: hsl(${i*120 + 40}, 90%, 60%);">${u.icon}</div>
      <div class="name">${u.name}</div>
      <div class="desc">${u.desc}</div>
    `;
    c.addEventListener('click', () => applyUpgrade(u.id));
    cardsEl.appendChild(c);
  });
  document.getElementById('levelup-sub').textContent = `LVL ${state.level} ▸ CHOOSE 1 OF 3`;
  document.getElementById('screen-levelup').classList.remove('hidden');
}
function chooseUpgrade(i) {
  const cards = document.querySelectorAll('#levelup-cards .card');
  if (cards[i]) cards[i].click();
}
function applyUpgrade(id) {
  state.ups[id] = (state.ups[id] || 0) + 1;
  // immediate effects
  if (id === 'speed') state.player.speed *= 1.2;
  if (id === 'hp') { state.player.maxHp += 1; state.player.hp = state.player.maxHp; }
  if (id === 'radius') state.player.catchRadius *= 1.3;
  // close levelup
  document.getElementById('screen-levelup').classList.add('hidden');
  state.screen = 'playing';
  SFX.start();
}

// --------- HUD updates ----------
function pad(n, w) { return String(Math.max(0,Math.floor(n))).padStart(w, '0'); }
function updateHUD() {
  document.getElementById('hud-score').textContent   = pad(state.score, 7);
  document.getElementById('hud-points').textContent  = pad(state.score, 7);
  document.getElementById('hud-hiscore').textContent = pad(state.hiScore, 7);
  document.getElementById('hud-level').textContent   = pad(state.level, 2);
  document.getElementById('hud-time').textContent    = pad(state.survTime, 2);
  // hearts
  renderHearts('hearts');
  renderHearts('hearts-bottom');
  // counts
  document.getElementById('cnt-normal').textContent = 'x ' + pad(state.cntNormal, 2);
  document.getElementById('cnt-toxic').textContent  = 'x ' + pad(state.cntToxic, 2);
  // xp
  const xpPct = Math.min(100, (state.xp / state.xpNeeded) * 100);
  document.getElementById('xp-fill').style.width = xpPct + '%';
  // combo
  const cp = document.getElementById('combo-pop');
  if (state.combo >= 2) {
    cp.classList.add('show');
    document.getElementById('combo-n').textContent = 'x' + state.combo;
    document.getElementById('combo-mult').textContent = '+' + (state.combo * 10) + '% PTS';
  } else cp.classList.remove('show');
  // powerups
  renderPowerups();
}
function renderHearts(id) {
  const el = document.getElementById(id);
  el.innerHTML = '';
  for (let i = 0; i < state.player.maxHp; i++) {
    const h = document.createElement('div');
    h.className = 'heart' + (i >= state.player.hp ? ' empty' : '');
    el.appendChild(h);
  }
}
function renderPowerups() {
  const el = document.getElementById('powerups');
  el.innerHTML = '';
  for (const k of Object.keys(state.pups)) {
    const p = state.pups[k];
    const chip = document.createElement('div');
    chip.className = 'pchip';
    chip.style.color = p.color;
    const pct = Math.max(0, (1 - p.t/p.dur)) * 100;
    chip.innerHTML = `<span>${p.label}</span><div class="bar"><i style="width:${pct}%"></i></div>`;
    el.appendChild(chip);
  }
}

// --------- Mini icons (bottom HUD) ----------
function drawMini(id, type) {
  const c = document.getElementById(id);
  const g = c.getContext('2d');
  g.imageSmoothingEnabled = false;
  g.clearRect(0,0,c.width,c.height);
  g.drawImage(SPRITES[type], 4, 2, 24, 18);
}
drawMini('mini-normal', 'normal');
drawMini('mini-toxic', 'toxic');

// --------- Update loop ----------
function update(dt) {
  if (state.screen !== 'playing') return;
  state.t += dt;
  state.survTime += dt;
  state.spawnTimer += dt;
  if (state.activeEvent) {
    state.activeEvent.t += dt;
    if (state.activeEvent.t >= state.activeEvent.dur) state.activeEvent = null;
  } else {
    state.eventCD -= dt;
    if (state.eventCD <= 0) {
      state.eventCD = 10 + Math.random() * 14;
      if (state.survTime > 12) triggerEvent();
    }
  }
  // difficulty over time
  const diffMul = 1 + state.survTime / 80 + state.level * 0.05;
  const interval = Math.max(0.18, (state.spawnInterval / diffMul) / state.tw.spawn);
  if (state.activeEvent && state.activeEvent.name === 'BURGER FRENZY') {
    if (state.spawnTimer > interval * 0.4) {
      spawnBurger(); state.spawnTimer = 0;
    }
  } else if (state.spawnTimer > interval) {
    spawnBurger();
    state.spawnTimer = 0;
  }
  // meteor rain occasional bursts of giant
  if (state.activeEvent && state.activeEvent.name === 'METEOR RAIN' && Math.random() < 0.02 * diffMul) {
    spawnBurger('giant');
  }

  // Player movement
  const p = state.player;
  let mv = 0;
  if (keys['arrowleft'] || keys['a']) mv -= 1;
  if (keys['arrowright'] || keys['d']) mv += 1;
  mv += touchDir;
  if (state.pups.reverse) mv = -mv;
  if (mv !== 0) p.dir = mv > 0 ? 1 : -1;

  // dash
  if (state.ups.dash && p.dashCD <= 0 && Math.abs(mv) > 0) {
    // auto-dash when threat near
    for (const b of state.burgers) {
      if (b.type === 'toxic' && Math.abs(b.x - p.x) < 14 && b.y > p.y - 60 && b.y < p.y) {
        p.dashing = 0.15; p.dashCD = 1.2; break;
      }
    }
  }
  p.dashCD -= dt;
  let speedMul = 1;
  if (p.dashing > 0) { speedMul = 3.5; p.dashing -= dt; }
  if (state.pups.slow) speedMul *= 0.5;

  p.x += mv * p.speed * speedMul * dt;
  p.x = Math.max(p.w/2, Math.min(GW - p.w/2, p.x));
  p.invuln = Math.max(0, p.invuln - dt);
  p.flash = Math.max(0, p.flash - dt);
  p.eatT = Math.max(0, p.eatT - dt);

  // Burgers
  const slowtimeMul = state.ups.slowtime ? Math.pow(0.85, state.ups.slowtime) : 1;
  for (let i = state.burgers.length - 1; i >= 0; i--) {
    const b = state.burgers[i];
    b.age += dt;
    let mul = slowtimeMul;
    if (state.pups.frozen) mul *= 0.45;
    b.y += b.vy * mul * dt;
    b.x += b.vx * dt;
    b.rot += b.spin;
    // magnet
    if (state.ups.magnet) {
      const dx = p.x - b.x, dy = (p.y - b.y);
      const d = Math.sqrt(dx*dx + dy*dy);
      if (d < 60 + state.ups.magnet * 10) {
        const pull = 70 + state.ups.magnet * 30;
        b.x += (dx/d) * pull * dt;
        b.y += (dy/d) * pull * dt * 0.6;
      }
    }
    // trail
    if (b.age > 0.05) { b.age = 0; state.trails.push({ x: b.x, y: b.y, color: b.glow, life: 0.5, age: 0, size: b.size * 4 }); }

    // collision with player
    const dx = b.x - p.x, dy = b.y - p.y;
    const r = p.catchRadius * (b.size > 1 ? 1.2 : 1);
    if (Math.abs(dx) < r && Math.abs(dy) < r * 0.8) {
      consumeBurger(b);
      state.burgers.splice(i, 1);
      continue;
    }
    // off screen
    if (b.y > GH + 20) {
      // missed normal = combo break
      if (b.type === 'normal' || b.type === 'golden') breakCombo();
      state.burgers.splice(i, 1);
    }
  }

  // Trails / particles / popups
  for (let i = state.trails.length - 1; i >= 0; i--) {
    const t = state.trails[i]; t.age += dt;
    if (t.age >= t.life) state.trails.splice(i, 1);
  }
  for (let i = state.particles.length - 1; i >= 0; i--) {
    const pp = state.particles[i]; pp.age += dt;
    pp.vy += 120 * dt; pp.x += pp.vx * dt; pp.y += pp.vy * dt;
    if (pp.age >= pp.life) state.particles.splice(i, 1);
  }
  for (let i = state.popups.length - 1; i >= 0; i--) {
    const u = state.popups[i]; u.age += dt; u.y += u.vy * dt; u.vy += 30 * dt;
    if (u.age >= u.life) state.popups.splice(i, 1);
  }

  // Combo decay
  state.comboT -= dt;
  if (state.comboT <= 0) breakCombo();

  // Powerup timers
  for (const k of Object.keys(state.pups)) {
    const pu = state.pups[k]; pu.t += dt;
    if (pu.t >= pu.dur) delete state.pups[k];
  }

  // Shake decay
  state.shake = Math.max(0, state.shake - dt * 2);

  // Rain drops
  if (state.tw.rain !== 'off') {
    const r = state.tw.rain === 'heavy' ? 6 : 3;
    for (let i = 0; i < r; i++) {
      state.drops.push({ x: Math.random()*GW, y: -4, vy: 320 + Math.random()*180, len: 8 + Math.random()*8 });
    }
  }
  for (let i = state.drops.length - 1; i >= 0; i--) {
    const d = state.drops[i]; d.y += d.vy * dt;
    if (d.y > GH) state.drops.splice(i, 1);
  }

  // XP / level up
  if (state.xp >= state.xpNeeded) {
    state.xp = 0;
    state.level += 1;
    state.xpNeeded = Math.floor(state.xpNeeded * 1.5 + 4);
    offerLevelUp();
  }

  // Auto-heal trigger
  if (state.ups.autoheal && state.cntNormal > 0 && state.cntNormal % 25 === 0 && state.player.hp < state.player.maxHp) {
    state._lastAutoHealAt = state._lastAutoHealAt || -1;
    if (state._lastAutoHealAt !== state.cntNormal) {
      state.player.hp = Math.min(state.player.maxHp, state.player.hp + 1);
      emitScore(p.x, p.y - 20, '+HEAL', '#5fff3d');
      state._lastAutoHealAt = state.cntNormal;
    }
  }
}

function consumeBurger(b) {
  const p = state.player;
  p.eatT = 0.3;
  if (b.type === 'toxic') {
    state.cntToxic += 1;
    if (state.pups.invincible || state.pups.shield) {
      // negate
      if (state.pups.shield) delete state.pups.shield;
      emit(b.x, b.y, '#00f0ff', 14, 90);
      emitScore(b.x, b.y, 'BLOCK!', '#00f0ff');
      SFX.eat();
      return;
    }
    const dmg = state.ups.poisonRes ? 0.5 : 1;
    if (!state.god) p.hp -= dmg;
    p.invuln = 0.8; p.flash = 0.4;
    flashScreen(0.35);
    state.shake = 0.4;
    SFX.toxic();
    emit(b.x, b.y, '#5fff3d', 16, 90);
    emitScore(b.x, b.y, '-HP', '#5fff3d');
    breakCombo();
    // toxic debuffs
    const debuff = ['slow','reverse','glitch'][Math.floor(Math.random()*3)];
    state.pups[debuff] = { t: 0, dur: 3, color: '#5fff3d', label: debuff.toUpperCase() };
    if (p.hp <= 0) { p.hp = 0; gameOver(); return; }
  } else {
    // good burger
    let pts = 10;
    if (b.type === 'golden')      { pts = 100; SFX.gold(); }
    else if (b.type === 'giant')  { pts = 50; p.hp = Math.min(p.maxHp, p.hp + 1); state.cntNormal += 1; SFX.gold(); emitScore(b.x, b.y, '+HEAL', '#ff8c3d'); }
    else if (b.type === 'spicy')  { pts = 30; state.pups.spicy = { t:0, dur: 4, color:'#ff3355', label:'SPEED' }; SFX.combo(3); }
    else if (b.type === 'frozen') { pts = 30; state.pups.frozen = { t:0, dur: 4, color:'#9fe6ff', label:'SLOW MO' }; SFX.combo(2); }
    else if (b.type === 'radioactive') {
      pts = 80;
      // area explosion: clear all toxic on screen
      for (let i = state.burgers.length - 1; i >= 0; i--) {
        const o = state.burgers[i];
        if (o.type === 'toxic') {
          emit(o.x, o.y, '#b855ff', 12, 120);
          state.burgers.splice(i,1);
        }
      }
      state.shake = 0.6; SFX.gold();
    }
    else if (b.type === 'rainbow') {
      pts = 60;
      state.pups.invincible = { t:0, dur: 5, color:'#ff2bd6', label:'INVINCIBLE' };
      SFX.gold();
    }
    else { state.cntNormal += 1; SFX.eat(); }
    // combo
    state.combo += 1;
    state.comboMax = Math.max(state.comboMax, state.combo);
    state.comboT = 2 + (state.ups.combo ? state.ups.combo * 1 : 0);
    const comboMul = 1 + state.combo * 0.1;
    let total = Math.round(pts * comboMul);
    // crit
    if (state.ups.crit && Math.random() < state.ups.crit * 0.25) { total *= 3; emitScore(b.x, b.y - 6, 'CRIT!', '#ffd400'); }
    // happy hour 2x
    if (state.activeEvent && state.activeEvent.name === 'HAPPY HOUR') total *= 2;
    state.score += total;
    state.xp += b.type === 'golden' ? 5 : (b.type === 'giant' ? 3 : 1);
    emit(b.x, b.y, BURGER_TYPES[b.type].glow.replace('rgba','rgb').replace(/,[\d.]+\)/, ')'), 10, 80);
    emitScore(b.x, b.y - 8, '+' + total, '#ffd400');
    if (state.combo >= 2 && state.combo % 5 === 0) SFX.combo(state.combo);
  }
}
function breakCombo() {
  if (state.combo > 0) state.combo = 0;
  state.comboT = 0;
}

// --------- Render ----------
function render() {
  // shake
  const sx = (Math.random() - 0.5) * state.shake * 6;
  const sy = (Math.random() - 0.5) * state.shake * 6;

  ctx.save();
  ctx.translate(sx, sy);

  // city background
  ctx.drawImage(CITY, 0, 0);

  // rain
  if (state.tw.rain !== 'off') {
    ctx.strokeStyle = 'rgba(160,200,255,0.35)';
    ctx.lineWidth = 1;
    for (const d of state.drops) {
      ctx.beginPath();
      ctx.moveTo(d.x, d.y);
      ctx.lineTo(d.x - 1, d.y + d.len);
      ctx.stroke();
    }
  }

  // event tints
  if (state.activeEvent) {
    if (state.activeEvent.name === 'GLITCH MODE' && Math.random() < 0.1) {
      ctx.fillStyle = 'rgba(184,85,255,0.12)';
      ctx.fillRect(0, Math.random()*GH, GW, 6);
    }
    if (state.activeEvent.name === 'TOXIC STORM') {
      ctx.fillStyle = 'rgba(95,255,61,0.06)';
      ctx.fillRect(0, 0, GW, GH);
    }
  }

  // trails
  for (const t of state.trails) {
    const a = 1 - t.age / t.life;
    ctx.fillStyle = t.color.replace(/,[\d.]+\)/, ',' + (a * 0.35) + ')');
    ctx.fillRect(t.x - t.size/2, t.y - t.size/2, t.size, t.size);
  }

  // burgers
  for (const b of state.burgers) {
    const s = SPRITES[b.type];
    const sz = b.size;
    const w = s.width * sz, h = s.height * sz;
    // glow
    ctx.save();
    ctx.globalAlpha = 0.6;
    ctx.fillStyle = b.glow;
    ctx.fillRect(b.x - w/2 - 2, b.y - h/2 - 2, w + 4, h + 4);
    ctx.restore();
    // streak above
    const grad = ctx.createLinearGradient(b.x, b.y - 40, b.x, b.y);
    grad.addColorStop(0, 'rgba(0,0,0,0)');
    grad.addColorStop(1, b.glow);
    ctx.fillStyle = grad;
    ctx.fillRect(b.x - 1, b.y - 50, 2, 50);
    // sprite
    ctx.drawImage(s, Math.round(b.x - w/2), Math.round(b.y - h/2), w, h);
  }

  // player (drawn to its own smooth canvas)
  pctx.save();
  pctx.clearRect(0, 0, pCanvas.width, pCanvas.height);
  pctx.translate(sx * 2, sy * 2);
  drawPlayer(pctx, state.player);
  pctx.restore();

  // particles
  for (const p of state.particles) {
    const a = 1 - p.age / p.life;
    ctx.fillStyle = p.color;
    ctx.globalAlpha = a;
    ctx.fillRect(p.x - p.size/2, p.y - p.size/2, p.size, p.size);
    ctx.globalAlpha = 1;
  }

  // floating popups
  for (const u of state.popups) {
    const a = 1 - u.age / u.life;
    ctx.globalAlpha = a;
    ctx.fillStyle = u.color;
    ctx.font = '7px "Press Start 2P", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(u.text, u.x, u.y);
    ctx.globalAlpha = 1;
  }

  ctx.restore();
}

// --------- Main loop ----------
function loop(now) {
  const dt = Math.min(0.05, (now - state.lastTime) / 1000);
  state.lastTime = now;
  update(dt);
  render();
  updateHUD();
  requestAnimationFrame(loop);
}
requestAnimationFrame((t) => { state.lastTime = t; loop(t); });

// --------- Tweaks panel wiring ----------
const tweaks = document.getElementById('tweaks');
const tweaksToggle = document.getElementById('tweaks-toggle');
let tweaksOpen = false;
function setTweaks(open) {
  tweaksOpen = open;
  tweaks.classList.toggle('show', open);
  tweaksToggle.textContent = open ? '× CLOSE' : 'TWEAKS';
}
tweaksToggle.addEventListener('click', () => setTweaks(!tweaksOpen));

function bindRange(id, key, fmt) {
  const r = document.getElementById(id);
  const v = document.getElementById(id + '-v');
  r.value = state.tw[key];
  v.textContent = fmt(parseFloat(r.value));
  r.addEventListener('input', () => {
    state.tw[key] = parseFloat(r.value);
    v.textContent = fmt(state.tw[key]);
  });
}
bindRange('tw-spawn', 'spawn', v => v.toFixed(1));
bindRange('tw-speed', 'speed', v => v.toFixed(1));
bindRange('tw-toxic', 'toxic', v => Math.round(v * 100) + '%');
document.getElementById('tw-rain').addEventListener('change', e => state.tw.rain = e.target.value);
document.getElementById('tw-crt').addEventListener('change', e => {
  state.tw.crt = e.target.value;
  document.querySelector('.crt').style.display = e.target.value === 'off' ? 'none' : '';
  document.querySelector('.scan-flicker').style.display = e.target.value === 'off' ? 'none' : '';
});
document.getElementById('tw-screen').addEventListener('change', e => {
  const v = e.target.value;
  hideAllOverlays();
  if (v === 'title') { state.screen = 'title'; document.getElementById('screen-title').classList.remove('hidden'); }
  else if (v === 'levelup') { offerLevelUp(); }
  else if (v === 'gameover') { state.screen = 'gameover'; document.getElementById('go-score').textContent = pad(state.score, 7); document.getElementById('screen-gameover').classList.remove('hidden'); }
  else if (v === 'game') { startGame(); }
});
document.getElementById('tw-reset').addEventListener('click', () => {
  state.tw = { spawn: 1, speed: 1, toxic: 0.2, rain: 'medium', crt: 'on' };
  document.getElementById('tw-spawn').value = 1; document.getElementById('tw-spawn-v').textContent = '1.0';
  document.getElementById('tw-speed').value = 1; document.getElementById('tw-speed-v').textContent = '1.0';
  document.getElementById('tw-toxic').value = 0.2; document.getElementById('tw-toxic-v').textContent = '20%';
  document.getElementById('tw-rain').value = 'medium';
  document.getElementById('tw-crt').value = 'on';
  document.querySelector('.crt').style.display = '';
  document.querySelector('.scan-flicker').style.display = '';
});
document.getElementById('tw-godmode').addEventListener('click', (e) => {
  state.god = !state.god;
  e.target.textContent = state.god ? 'GOD: ON' : 'GODMODE';
});

// Edit mode protocol
window.addEventListener('message', (e) => {
  if (!e.data || !e.data.type) return;
  if (e.data.type === '__activate_edit_mode') setTweaks(true);
  if (e.data.type === '__deactivate_edit_mode') setTweaks(false);
});
window.parent.postMessage({ type: '__edit_mode_available' }, '*');

// Initial HUD
updateHUD();

})();
