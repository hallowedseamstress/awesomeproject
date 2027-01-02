<script setup>
import { onMounted } from 'vue'

/* ===== 游戏逻辑：原独立 HTML 版本迁移到此，挂载后初始化 ===== */
onMounted(() => {
  'use strict';

  /* ======================= 基础设置 ======================= */
  const W = 960, H = 600, WALL = 34;
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');

  function fitCanvas() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
  }
  fitCanvas();
  window.addEventListener('resize', fitCanvas);

  const el = {
    score: document.getElementById('score'),
    best: document.getElementById('best'),
    level: document.getElementById('level'),
    time: document.getElementById('time'),
    lives: document.getElementById('lives'),
    streakChip: document.getElementById('streakChip'),
    streakVal: document.getElementById('streakVal'),
    pinChip: document.getElementById('pinChip'),
    pinVal: document.getElementById('pinVal'),
    boostChip: document.getElementById('boostChip'),
    boostVal: document.getElementById('boostVal'),
    bestStart: document.getElementById('bestStart'),
    startScreen: document.getElementById('startScreen'),
    pauseScreen: document.getElementById('pauseScreen'),
    overScreen: document.getElementById('overScreen'),
    overScore: document.getElementById('overScore'),
    overTime: document.getElementById('overTime'),
    overLevel: document.getElementById('overLevel'),
    overBestLine: document.getElementById('overBestLine'),
    flash: document.getElementById('flash'),
    toast: document.getElementById('toast'),
    btnPause: document.getElementById('btnPause'),
    btnMute: document.getElementById('btnMute')
  };

  /* ======================= 数学 & 绘制小工具 ======================= */
  const clamp = (v, a, b) => v < a ? a : (v > b ? b : v);
  const rand = (a, b) => a + Math.random() * (b - a);
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

  function rr(c, x, y, w, h, r) {
    r = Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2);
    c.beginPath();
    c.moveTo(x + r, y);
    c.arcTo(x + w, y, x + w, y + h, r);
    c.arcTo(x + w, y + h, x, y + h, r);
    c.arcTo(x, y + h, x, y, r);
    c.arcTo(x, y, x + w, y, r);
    c.closePath();
  }
  function circle(c, x, y, r) {
    c.beginPath();
    c.arc(x, y, r, 0, Math.PI * 2);
    c.closePath();
  }
  function ellipse(c, x, y, rx, ry) {
    c.beginPath();
    c.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    c.closePath();
  }

  /* ======================= 场景数据 ======================= */
  const furniture = [
    { x: 120, y: 96,  w: 250, h: 120, type: 'table' },
    { x: 648, y: 88,  w: 236, h: 118, type: 'sofa'  },
    { x: 64,  y: 392, w: 150, h: 148, type: 'shelf' },
    { x: 452, y: 266, w: 112, h: 112, type: 'chair' },
    { x: 800, y: 392, w: 92,  h: 120, type: 'plant' },
    { x: 296, y: 474, w: 96,  h: 72,  type: 'stool' },
    { x: 604, y: 330, w: 118, h: 70,  type: 'box'   }
  ];

  const rug = { x: 326, y: 396, w: 306, h: 138 };

  const holes = [
    { x: 36,  y: 150, dir: 'left',  pair: 3 },
    { x: 36,  y: 432, dir: 'left',  pair: 2 },
    { x: 924, y: 150, dir: 'right', pair: 1 },
    { x: 924, y: 432, dir: 'right', pair: 0 }
  ];

  /* ======================= 寻路网格 ======================= */
  const CS = 24;
  const COLS = Math.ceil(W / CS), ROWS = Math.ceil(H / CS);
  const NCELL = COLS * ROWS;
  const grid = new Uint8Array(NCELL);

  function buildGrid() {
    for (let gy = 0; gy < ROWS; gy++) {
      for (let gx = 0; gx < COLS; gx++) {
        const cx = gx * CS + CS / 2, cy = gy * CS + CS / 2;
        let blocked = 0;
        if (cx < WALL + 14 || cx > W - WALL - 14 || cy < WALL + 14 || cy > H - WALL - 14) blocked = 1;
        if (!blocked) {
          for (const f of furniture) {
            if (cx > f.x - 17 && cx < f.x + f.w + 17 && cy > f.y - 17 && cy < f.y + f.h + 17) { blocked = 1; break; }
          }
        }
        grid[gy * COLS + gx] = blocked;
      }
    }
  }
  buildGrid();

  const gScore = new Float32Array(NCELL);
  const fScore = new Float32Array(NCELL);
  const cameFrom = new Int32Array(NCELL);
  const closedSet = new Uint8Array(NCELL);
  const DIRS = [[1,0,1],[-1,0,1],[0,1,1],[0,-1,1],[1,1,1.4142],[1,-1,1.4142],[-1,1,1.4142],[-1,-1,1.4142]];

  function cellOf(x, y) {
    const gx = clamp(Math.floor(x / CS), 0, COLS - 1);
    const gy = clamp(Math.floor(y / CS), 0, ROWS - 1);
    return gy * COLS + gx;
  }
  function cellCenter(i) {
    return { x: (i % COLS) * CS + CS / 2, y: Math.floor(i / COLS) * CS + CS / 2 };
  }
  function nearestFree(i) {
    if (!grid[i]) return i;
    const gx = i % COLS, gy = Math.floor(i / COLS);
    for (let r = 1; r < 9; r++) {
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
          const nx = gx + dx, ny = gy + dy;
          if (nx < 0 || ny < 0 || nx >= COLS || ny >= ROWS) continue;
          const ni = ny * COLS + nx;
          if (!grid[ni]) return ni;
        }
      }
    }
    return -1;
  }
  function heuristic(a, b) {
    const ax = a % COLS, ay = Math.floor(a / COLS);
    const bx = b % COLS, by = Math.floor(b / COLS);
    const dx = Math.abs(ax - bx), dy = Math.abs(ay - by);
    return (dx + dy) + (1.4142 - 2) * Math.min(dx, dy);
  }
  function findPath(sx, sy, tx, ty) {
    let s = nearestFree(cellOf(sx, sy));
    let t = nearestFree(cellOf(tx, ty));
    if (s < 0 || t < 0) return [];
    if (s === t) return [cellCenter(t)];

    gScore.fill(1e9);
    fScore.fill(1e9);
    cameFrom.fill(-1);
    closedSet.fill(0);

    const open = [s];
    gScore[s] = 0;
    fScore[s] = heuristic(s, t);
    let guard = 0;

    while (open.length && guard++ < 4000) {
      let bi = 0;
      for (let i = 1; i < open.length; i++) if (fScore[open[i]] < fScore[open[bi]]) bi = i;
      const cur = open.splice(bi, 1)[0];
      if (cur === t) break;
      if (closedSet[cur]) continue;
      closedSet[cur] = 1;

      const cx = cur % COLS, cy = Math.floor(cur / COLS);
      for (const d of DIRS) {
        const nx = cx + d[0], ny = cy + d[1];
        if (nx < 0 || ny < 0 || nx >= COLS || ny >= ROWS) continue;
        const ni = ny * COLS + nx;
        if (grid[ni] || closedSet[ni]) continue;
        if (d[0] !== 0 && d[1] !== 0 && (grid[cy * COLS + nx] || grid[ny * COLS + cx])) continue;
        const ng = gScore[cur] + d[2];
        if (ng < gScore[ni] - 1e-6) {
          gScore[ni] = ng;
          cameFrom[ni] = cur;
          fScore[ni] = ng + heuristic(ni, t);
          open.push(ni);
        }
      }
    }

    if (cameFrom[t] === -1) return [];
    const path = [];
    let node = t;
    let safety = 0;
    while (node !== -1 && node !== s && safety++ < 2000) {
      path.push(cellCenter(node));
      node = cameFrom[node];
    }
    path.reverse();
    return path;
  }
  function losClear(x1, y1, x2, y2) {
    const d = Math.hypot(x2 - x1, y2 - y1);
    const steps = Math.max(1, Math.ceil(d / 14));
    for (let i = 1; i < steps; i++) {
      const px = x1 + (x2 - x1) * (i / steps);
      const py = y1 + (y2 - y1) * (i / steps);
      for (const f of furniture) {
        if (px > f.x - 14 && px < f.x + f.w + 14 && py > f.y - 14 && py < f.y + f.h + 14) return false;
      }
    }
    return true;
  }

  /* ======================= 音效 ======================= */
  let actx = null;
  let muted = false;
  function ac() {
    if (!actx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      actx = new AC();
    }
    if (actx.state === 'suspended') actx.resume();
    return actx;
  }
  function tone(freq, dur, type, vol, slideTo) {
    if (muted) return;
    const a = ac();
    if (!a) return;
    const o = a.createOscillator();
    const g = a.createGain();
    o.type = type || 'sine';
    const t0 = a.currentTime;
    o.frequency.setValueAtTime(freq, t0);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(40, slideTo), t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol || 0.12, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g).connect(a.destination);
    o.start(t0);
    o.stop(t0 + dur + 0.03);
  }
  function sfx(name) {
    switch (name) {
      case 'cheese': tone(880, 0.09, 'triangle', 0.12, 1180); setTimeout(() => tone(1320, 0.1, 'triangle', 0.1, 1500), 55); break;
      case 'gold': tone(784, 0.1, 'square', 0.08, 900); setTimeout(() => tone(1046, 0.1, 'square', 0.08, 1100), 80); setTimeout(() => tone(1318, 0.16, 'square', 0.08, 1400), 160); break;
      case 'pin': tone(420, 0.09, 'square', 0.08, 700); break;
      case 'milk': tone(520, 0.12, 'sine', 0.1, 880); break;
      case 'med': tone(660, 0.12, 'triangle', 0.12, 880); setTimeout(() => tone(990, 0.18, 'triangle', 0.1, 1100), 90); break;
      case 'throw': tone(300, 0.1, 'sawtooth', 0.07, 640); break;
      case 'stun': tone(600, 0.28, 'triangle', 0.14, 180); break;
      case 'hit': tone(160, 0.28, 'sawtooth', 0.14, 70); setTimeout(() => tone(110, 0.3, 'square', 0.1, 60), 90); break;
      case 'hole': tone(900, 0.2, 'sine', 0.1, 220); break;
      case 'level': tone(523, 0.11, 'square', 0.08, 600); setTimeout(() => tone(659, 0.11, 'square', 0.08, 700), 100); setTimeout(() => tone(784, 0.2, 'square', 0.09, 800), 200); break;
      case 'over': tone(392, 0.2, 'triangle', 0.13, 300); setTimeout(() => tone(330, 0.22, 'triangle', 0.13, 260), 170); setTimeout(() => tone(247, 0.45, 'triangle', 0.13, 180), 360); break;
      case 'dash': tone(240, 0.16, 'sawtooth', 0.05, 420); break;
      case 'clang': tone(1100, 0.12, 'square', 0.06, 500); break;
    }
  }
  muted = localStorage.getItem('tj_muted') === '1';
  el.btnMute.textContent = muted ? '🔇' : '🔊';

  /* ======================= 游戏状态 ======================= */
  const state = {
    running: false,
    paused: false,
    over: false,
    time: 0,
    score: 0,
    best: parseInt(localStorage.getItem('tj_best_v1') || '0', 10) || 0,
    lives: 3,
    maxLives: 3,
    level: 1,
    streak: 0,
    streakTimer: 0,
    shake: 0,
    flash: 0,
    spawnT: { cheese: 0, pin: 0, milk: 0, gold: 0, med: 0 }
  };

  const jerry = {
    x: 480, y: 500, r: 16,
    vx: 0, vy: 0, face: 1, anim: 0,
    invul: 0, boost: 0, pins: 0, holeCd: 0,
    dustT: 0
  };

  let cats = [];
  let items = [];
  let pins = [];
  let particles = [];
  let texts = [];

  const CAT_COLORS = ['#8FA6B8', '#D9A066', '#B3ADD9'];

  function makeCat(i) {
    const spots = [
      { x: 180, y: 300 }, { x: 760, y: 300 }, { x: 480, y: 130 }, { x: 200, y: 520 }
    ];
    const s = spots[i % spots.length];
    return {
      x: s.x, y: s.y, r: 22,
      vx: 0, vy: 0, face: -1, anim: 0,
      dashTime: 0, dashCd: rand(1.5, 3),
      stun: 0, taunt: 0,
      path: null, pathTimer: 0,
      color: CAT_COLORS[i % CAT_COLORS.length],
      dustT: 0
    };
  }

  function findFreeSpot(marginFromCats) {
    for (let i = 0; i < 240; i++) {
      const x = rand(WALL + 46, W - WALL - 46);
      const y = rand(WALL + 46, H - WALL - 46);
      let ok = true;
      for (const f of furniture) {
        if (x > f.x - 30 && x < f.x + f.w + 30 && y > f.y - 30 && y < f.y + f.h + 30) { ok = false; break; }
      }
      if (!ok) continue;
      if (Math.hypot(x - jerry.x, y - jerry.y) < 80) continue;
      for (const c of cats) {
        if (Math.hypot(x - c.x, y - c.y) < (marginFromCats || 90)) { ok = false; break; }
      }
      if (ok) return { x, y };
    }
    return { x: WALL + 80, y: H - WALL - 80 };
  }

  function spawnItem(type) {
    const p = findFreeSpot(70);
    items.push({
      type, x: p.x, y: p.y,
      r: type === 'pin' ? 16 : (type === 'milk' ? 15 : (type === 'med' ? 15 : 14)),
      born: state.time,
      life: type === 'gold' ? 9 : (type === 'pin' ? 14 : (type === 'milk' ? 12 : (type === 'med' ? 18 : Infinity))),
      phase: rand(0, 6.28)
    });
  }

  /* ======================= 粒子 / 文字 ======================= */
  function burst(x, y, n, color, speed, size) {
    for (let i = 0; i < n; i++) {
      const a = rand(0, 6.283), v = rand(0.3, 1) * (speed || 160);
      particles.push({
        x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v,
        life: rand(0.3, 0.7), max: 0.7,
        size: rand(2, (size || 4)), color
      });
    }
  }
  function dust(x, y, color) {
    particles.push({
      x: x + rand(-6, 6), y: y + rand(-4, 8),
      vx: rand(-22, 22), vy: rand(-18, -4),
      life: 0.45, max: 0.45, size: rand(2.5, 5), color: color || 'rgba(196,160,116,.75)'
    });
  }
  function floatText(x, y, text, color, size) {
    texts.push({ x, y, text, color: color || '#FFF3DC', size: size || 20, life: 1.05, max: 1.05, vy: -46 });
  }

  /* ======================= 重置 / 开局 / 结束 ======================= */
  function reset() {
    state.running = false;
    state.paused = false;
    state.over = false;
    state.time = 0;
    state.score = 0;
    state.lives = state.maxLives;
    state.level = 1;
    state.streak = 0;
    state.streakTimer = 0;
    state.shake = 0;
    state.flash = 0;
    state.spawnT = { cheese: 0, pin: 3, milk: 6, gold: 8, med: 9 };

    jerry.x = 480; jerry.y = 500; jerry.vx = 0; jerry.vy = 0;
    jerry.face = 1; jerry.invul = 0; jerry.boost = 0; jerry.pins = 0; jerry.holeCd = 0;

    cats = [makeCat(0)];
    items = [];
    pins = [];
    particles = [];
    texts = [];

    for (let i = 0; i < 4; i++) spawnItem('cheese');
    syncHUD(true);
  }

  function startGame() {
    reset();
    state.running = true;
    el.startScreen.classList.add('hidden');
    el.overScreen.classList.add('hidden');
    el.pauseScreen.classList.add('hidden');
    el.btnPause.textContent = '⏸';
    ac();
    sfx('level');
    syncHUD(true);
  }

  function gameOver() {
    state.over = true;
    state.running = false;
    if (state.score > state.best) {
      state.best = state.score;
      localStorage.setItem('tj_best_v1', String(state.best));
    }
    el.overScore.textContent = state.score;
    el.overTime.textContent = fmtTime(state.time);
    el.overLevel.textContent = state.level;
    el.overBestLine.textContent = '历史最高分：' + state.best;
    el.overScreen.classList.remove('hidden');
    el.btnPause.textContent = '⏸';
    sfx('over');
    syncHUD(true);
  }

  function togglePause() {
    if (!state.running || state.over) return;
    state.paused = !state.paused;
    el.pauseScreen.classList.toggle('hidden', !state.paused);
    el.btnPause.textContent = state.paused ? '▶' : '⏸';
  }

  function fmtTime(t) {
    const m = Math.floor(t / 60), s = Math.floor(t % 60);
    return String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0');
  }

  /* ======================= HUD 同步 ======================= */
  let hudCache = {};
  function syncHUD(force) {
    const map = {
      score: state.score,
      best: Math.max(state.best, state.score),
      level: state.level,
      time: fmtTime(state.time)
    };
    for (const k in map) {
      if (force || hudCache[k] !== map[k]) {
        el[k].textContent = map[k];
        hudCache[k] = map[k];
      }
    }
    if (force || hudCache.lives !== state.lives) {
      let html = '';
      for (let i = 0; i < state.maxLives; i++) {
        html += '<span class="life' + (i < state.lives ? '' : ' dead') + '">❤</span>';
      }
      el.lives.innerHTML = html;
      hudCache.lives = state.lives;
    }
    const showStreak = state.streak > 1;
    el.streakChip.classList.toggle('hidden', !showStreak);
    if (showStreak) el.streakVal.textContent = 'x' + multiplier();
    el.pinChip.classList.toggle('hidden', jerry.pins <= 0);
    if (jerry.pins > 0) el.pinVal.textContent = String(jerry.pins);
    const showBoost = jerry.boost > 0;
    el.boostChip.classList.toggle('hidden', !showBoost);
    if (showBoost) el.boostVal.textContent = jerry.boost.toFixed(1);
  }

  function multiplier() {
    return Math.min(5, 1 + Math.floor(Math.max(0, state.streak - 1) / 2));
  }

  /* ======================= 提示条 ======================= */
  let toastTimer = 0;
  function showToast(msg) {
    el.toast.textContent = msg;
    el.toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.toast.classList.remove('show'), 1700);
  }

  /* ======================= 输入 ======================= */
  const keys = new Set();
  const touchVec = { x: 0, y: 0 };
  const lastDir = { x: 1, y: 0 };

  function throwPin() {
    if (!state.running || state.paused || state.over) return;
    if (jerry.pins <= 0) {
      showToast('没有擀面杖了，等它刷出来吧');
      return;
    }
    jerry.pins--;
    const d = { x: lastDir.x, y: lastDir.y };
    const len = Math.hypot(d.x, d.y) || 1;
    pins.push({
      x: jerry.x + d.x / len * 22,
      y: jerry.y + d.y / len * 22,
      vx: d.x / len * 620,
      vy: d.y / len * 620,
      rot: 0, spin: 22, life: 1.05
    });
    burst(jerry.x, jerry.y, 6, 'rgba(255,236,200,.9)', 110, 3);
    sfx('throw');
    syncHUD();
  }

  function tryHole() {
    if (!state.running || state.paused || state.over) return;
    if (jerry.holeCd > 0) {
      showToast('老鼠洞还在冷却 ' + jerry.holeCd.toFixed(1) + 's');
      return;
    }
    let best = -1, bd = Infinity;
    holes.forEach((h, i) => {
      const d = Math.hypot(jerry.x - h.x, jerry.y - h.y);
      if (d < bd) { bd = d; best = i; }
    });
    if (bd > 62) {
      showToast('靠近墙上黑黑的老鼠洞再按 E');
      return;
    }
    const from = holes[best];
    const to = holes[from.pair];
    burst(jerry.x, jerry.y, 14, 'rgba(90,70,50,.75)', 200, 5);
    jerry.x = to.dir === 'left' ? to.x + 46 : to.x - 46;
    jerry.y = to.y;
    jerry.vx = 0; jerry.vy = 0;
    jerry.holeCd = 3.6;
    jerry.invul = Math.max(jerry.invul, 0.9);
    burst(jerry.x, jerry.y, 16, 'rgba(255,233,184,.9)', 220, 5);
    for (const c of cats) { c.path = null; c.pathTimer = 0.35; }
    floatText(jerry.x, jerry.y - 30, '嗖！', '#FFE9B8', 22);
    sfx('hole');
    syncHUD();
  }

  window.addEventListener('keydown', (e) => {
    const k = e.key.toLowerCase();
    if (k === 'arrowup' || k === 'arrowdown' || k === 'arrowleft' || k === 'arrowright' || k === ' ') e.preventDefault();
    if (k === ' ') {
      if (!state.running) { if (!state.over) startGame(); return; }
      throwPin();
      return;
    }
    if (k === 'enter' && !state.running) { startGame(); return; }
    if (k === 'p' || k === 'escape') { togglePause(); return; }
    if (k === 'e') { tryHole(); return; }
    if (k === 'm') { toggleMute(); return; }
    keys.add(k);
  });
  window.addEventListener('keyup', (e) => { keys.delete(e.key.toLowerCase()); });
  window.addEventListener('blur', () => { keys.clear(); touchVec.x = 0; touchVec.y = 0; });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && state.running && !state.paused && !state.over) togglePause();
  });

  el.btnPause.addEventListener('click', togglePause);
  document.getElementById('btnStart').addEventListener('click', startGame);
  document.getElementById('btnResume').addEventListener('click', togglePause);
  document.getElementById('btnRestart1').addEventListener('click', startGame);
  document.getElementById('btnRestart2').addEventListener('click', startGame);

  function toggleMute() {
    muted = !muted;
    localStorage.setItem('tj_muted', muted ? '1' : '0');
    el.btnMute.textContent = muted ? '🔇' : '🔊';
    if (!muted) sfx('pin');
  }
  el.btnMute.addEventListener('click', toggleMute);

  /* ---- 触屏 ---- */
  const isTouch = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
  if (isTouch) document.body.classList.add('touch');

  const stick = document.getElementById('stick');
  const knob = document.getElementById('knob');
  let stickId = null;
  function stickMove(e) {
    const r = stick.getBoundingClientRect();
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    let dx = e.clientX - cx, dy = e.clientY - cy;
    const max = r.width / 2 - 16;
    const d = Math.hypot(dx, dy);
    if (d > max) { dx *= max / d; dy *= max / d; }
    knob.style.transform = 'translate(' + dx + 'px,' + dy + 'px)';
    let nx = dx / max, ny = dy / max;
    const l = Math.hypot(nx, ny);
    if (l > 1) { nx /= l; ny /= l; }
    touchVec.x = nx; touchVec.y = ny;
  }
  stick.addEventListener('pointerdown', (e) => {
    stickId = e.pointerId;
    stick.setPointerCapture(e.pointerId);
    stickMove(e);
  });
  stick.addEventListener('pointermove', (e) => { if (e.pointerId === stickId) stickMove(e); });
  function stickEnd(e) {
    if (e.pointerId !== stickId) return;
    stickId = null;
    touchVec.x = 0; touchVec.y = 0;
    knob.style.transform = 'translate(0,0)';
  }
  stick.addEventListener('pointerup', stickEnd);
  stick.addEventListener('pointercancel', stickEnd);

  document.getElementById('btnPinTouch').addEventListener('pointerdown', (e) => { e.preventDefault(); ac(); throwPin(); });
  document.getElementById('btnHoleTouch').addEventListener('pointerdown', (e) => { e.preventDefault(); ac(); tryHole(); });

  /* ======================= 物理 ======================= */
  function resolveCircleRect(e, f) {
    const cx = clamp(e.x, f.x, f.x + f.w);
    const cy = clamp(e.y, f.y, f.y + f.h);
    let dx = e.x - cx, dy = e.y - cy;
    const d = Math.hypot(dx, dy);
    if (d < e.r) {
      if (d < 0.0001) {
        const left = e.x - f.x, right = f.x + f.w - e.x;
        const top = e.y - f.y, bottom = f.y + f.h - e.y;
        const m = Math.min(left, right, top, bottom);
        if (m === left) e.x = f.x - e.r;
        else if (m === right) e.x = f.x + f.w + e.r;
        else if (m === top) e.y = f.y - e.r;
        else e.y = f.y + f.h + e.r;
      } else {
        const push = (e.r - d) / d;
        e.x += dx * push;
        e.y += dy * push;
        const nx = dx / d, ny = dy / d;
        const vn = e.vx * nx + e.vy * ny;
        if (vn < 0) { e.vx -= vn * nx; e.vy -= vn * ny; }
      }
    }
  }
  function collide(e) {
    e.x = clamp(e.x, WALL + e.r, W - WALL - e.r);
    e.y = clamp(e.y, WALL + e.r, H - WALL - e.r);
    for (const f of furniture) resolveCircleRect(e, f);
    e.x = clamp(e.x, WALL + e.r, W - WALL - e.r);
    e.y = clamp(e.y, WALL + e.r, H - WALL - e.r);
  }

  /* ======================= 更新：杰瑞 ======================= */
  function updateJerry(dt) {
    let ix = 0, iy = 0;
    if (keys.has('a') || keys.has('arrowleft')) ix -= 1;
    if (keys.has('d') || keys.has('arrowright')) ix += 1;
    if (keys.has('w') || keys.has('arrowup')) iy -= 1;
    if (keys.has('s') || keys.has('arrowdown')) iy += 1;
    ix += touchVec.x; iy += touchVec.y;
    const l = Math.hypot(ix, iy);
    if (l > 1) { ix /= l; iy /= l; }
    if (l > 0.1) {
      const nl = Math.hypot(ix, iy) || 1;
      lastDir.x = ix / nl; lastDir.y = iy / nl;
    }

    const boostMul = jerry.boost > 0 ? 1.42 : 1;
    const speed = 262 * boostMul;
    jerry.vx += (ix * speed - jerry.vx) * Math.min(1, dt * 13);
    jerry.vy += (iy * speed - jerry.vy) * Math.min(1, dt * 13);
    if (l < 0.05) { jerry.vx *= 0.86; jerry.vy *= 0.86; }

    jerry.x += jerry.vx * dt;
    jerry.y += jerry.vy * dt;
    collide(jerry);

    const spd = Math.hypot(jerry.vx, jerry.vy);
    jerry.anim += dt * (0.6 + spd / 240);
    if (Math.abs(jerry.vx) > 14) jerry.face = jerry.vx > 0 ? 1 : -1;

    if (spd > 150) {
      jerry.dustT -= dt;
      if (jerry.dustT <= 0) {
        jerry.dustT = 0.085;
        dust(jerry.x, jerry.y + 12, 'rgba(190,150,105,.6)');
      }
    }
    if (jerry.invul > 0) jerry.invul -= dt;
    if (jerry.boost > 0) jerry.boost = Math.max(0, jerry.boost - dt);
    if (jerry.holeCd > 0) jerry.holeCd = Math.max(0, jerry.holeCd - dt);

    if (state.streakTimer > 0) {
      state.streakTimer -= dt;
      if (state.streakTimer <= 0) state.streak = 0;
    }
  }

  /* ======================= 更新：猫 ======================= */
  function updateCat(c, dt) {
    c.anim += dt;

    if (c.stun > 0) {
      c.stun -= dt;
      c.vx *= 0.86; c.vy *= 0.86;
      c.x += c.vx * dt; c.y += c.vy * dt;
      collide(c);
      if (c.stun <= 0) c.path = null;
      return;
    }
    if (c.taunt > 0) {
      c.taunt -= dt;
      c.vx *= 0.84; c.vy *= 0.84;
      c.x += c.vx * dt; c.y += c.vy * dt;
      collide(c);
      return;
    }

    c.dashCd -= dt;
    if (c.dashTime > 0) {
      c.dashTime -= dt;
    } else if (c.dashCd <= 0) {
      const d = Math.hypot(jerry.x - c.x, jerry.y - c.y);
      if (d < 320 && losClear(c.x, c.y, jerry.x, jerry.y)) {
        c.dashTime = 0.5;
        c.dashCd = rand(2.6, 4.2);
        sfx('dash');
      } else {
        c.dashCd = 0.4;
      }
    }

    c.pathTimer -= dt;
    if (c.pathTimer <= 0) {
      c.pathTimer = 0.42;
      if (losClear(c.x, c.y, jerry.x, jerry.y)) c.path = null;
      else c.path = findPath(c.x, c.y, jerry.x, jerry.y);
    }

    let aimX = jerry.x, aimY = jerry.y;
    if (c.path && c.path.length) {
      while (c.path.length > 1 && Math.hypot(c.x - c.path[0].x, c.y - c.path[0].y) < 22) c.path.shift();
      aimX = c.path[0].x; aimY = c.path[0].y;
    }

    const dx = aimX - c.x, dy = aimY - c.y;
    const len = Math.hypot(dx, dy) || 1;
    // 只有一只猫，速度随等级上升但设上限，保证还能跑得掉
    const baseSpeed = Math.min(300, 198 + (state.level - 1) * 7) * (1 + (c.speedMul || 0));
    const sp = baseSpeed * (c.dashTime > 0 ? 1.85 : 1);

    c.vx += ((dx / len) * sp - c.vx) * Math.min(1, dt * 7);
    c.vy += ((dy / len) * sp - c.vy) * Math.min(1, dt * 7);

    c.x += c.vx * dt;
    c.y += c.vy * dt;
    collide(c);

    if (Math.abs(c.vx) > 12) c.face = c.vx > 0 ? 1 : -1;
    c.anim += Math.hypot(c.vx, c.vy) / 300 * dt * 8;

    const spd = Math.hypot(c.vx, c.vy);
    if (spd > 120) {
      c.dustT -= dt;
      if (c.dustT <= 0) {
        c.dustT = 0.12;
        dust(c.x, c.y + 16, 'rgba(180,170,160,.5)');
      }
    }
  }

  function separateCats() {
    for (let i = 0; i < cats.length; i++) {
      for (let j = i + 1; j < cats.length; j++) {
        const a = cats[i], b = cats[j];
        const dx = b.x - a.x, dy = b.y - a.y;
        const d = Math.hypot(dx, dy);
        const minD = a.r + b.r;
        if (d > 0.001 && d < minD) {
          const push = (minD - d) / d * 0.5;
          a.x -= dx * push; a.y -= dy * push;
          b.x += dx * push; b.y += dy * push;
        }
      }
    }
  }

  /* ======================= 更新：道具 / 擀面杖 / 粒子 ======================= */
  function updateItems(dt) {
    const cheeseCount = items.filter(i => i.type === 'cheese').length;
    const targetCheese = Math.min(6, 3 + Math.floor(state.level / 3));
    if (cheeseCount < targetCheese) {
      state.spawnT.cheese -= dt;
      if (state.spawnT.cheese <= 0) {
        state.spawnT.cheese = 0.7;
        spawnItem('cheese');
      }
    }

    state.spawnT.pin -= dt;
    if (state.spawnT.pin <= 0) {
      state.spawnT.pin = rand(11, 15);
      if (items.filter(i => i.type === 'pin').length === 0 && jerry.pins < 2) spawnItem('pin');
    }
    state.spawnT.milk -= dt;
    if (state.spawnT.milk <= 0) {
      state.spawnT.milk = rand(15, 20);
      if (items.filter(i => i.type === 'milk').length === 0) spawnItem('milk');
    }
    state.spawnT.gold -= dt;
    if (state.spawnT.gold <= 0) {
      state.spawnT.gold = rand(13, 18);
      if (items.filter(i => i.type === 'gold').length === 0) spawnItem('gold');
    }
    // 药品：只在掉血后出现，捡到恢复一条命
    state.spawnT.med -= dt;
    if (state.spawnT.med <= 0) {
      state.spawnT.med = rand(14, 19);
      if (state.lives < state.maxLives && items.filter(i => i.type === 'med').length === 0) spawnItem('med');
    }

    for (let i = items.length - 1; i >= 0; i--) {
      const it = items[i];
      it.phase += dt * 2.2;
      if (it.life !== Infinity) {
        it.life -= dt;
        if (it.life <= 0) {
          burst(it.x, it.y, 6, 'rgba(255,240,210,.6)', 90, 3);
          items.splice(i, 1);
          continue;
        }
      }
      if (Math.hypot(it.x - jerry.x, it.y - jerry.y) < it.r + jerry.r + 4) {
        collect(it);
        items.splice(i, 1);
      }
    }
  }

  function collect(it) {
    if (it.type === 'cheese' || it.type === 'gold') {
      state.streak = Math.min(9, state.streak + 1);
      state.streakTimer = 2.3;
      const mult = multiplier();
      const base = it.type === 'gold' ? 40 : 10;
      const gain = base * mult;
      state.score += gain;
      burst(it.x, it.y, it.type === 'gold' ? 16 : 9, '#FFD166', 170, 4);
      floatText(it.x, it.y - 16, '+' + gain + (mult > 1 ? ' x' + mult : ''), it.type === 'gold' ? '#FFE16B' : '#FFF3DC', it.type === 'gold' ? 24 : 19);
      sfx(it.type === 'gold' ? 'gold' : 'cheese');
    } else if (it.type === 'pin') {
      jerry.pins = Math.min(3, jerry.pins + 1);
      burst(it.x, it.y, 10, 'rgba(255,255,255,.9)', 150, 4);
      floatText(it.x, it.y - 16, '擀面杖 +1', '#CFE3F2', 18);
      sfx('pin');
    } else if (it.type === 'milk') {
      jerry.boost = 6;
      burst(it.x, it.y, 12, 'rgba(207,227,242,.95)', 160, 4);
      floatText(it.x, it.y - 16, '速度提升！', '#CFE3F2', 19);
      sfx('milk');
    } else if (it.type === 'med') {
      if (state.lives < state.maxLives) {
        state.lives++;
        burst(it.x, it.y, 16, 'rgba(120,220,180,.95)', 170, 4);
        floatText(it.x, it.y - 16, '恢复 1 条命', '#8FE3BF', 20);
      } else {
        state.score += 20;
        burst(it.x, it.y, 12, 'rgba(120,220,180,.95)', 150, 4);
        floatText(it.x, it.y - 16, '满血 +20', '#8FE3BF', 18);
      }
      sfx('med');
    }
    syncHUD();
  }

  function updatePins(dt) {
    for (let i = pins.length - 1; i >= 0; i--) {
      const p = pins[i];
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += p.spin * dt;

      let dead = p.life <= 0;
      if (!dead) {
        for (const f of furniture) {
          if (p.x > f.x - 6 && p.x < f.x + f.w + 6 && p.y > f.y - 6 && p.y < f.y + f.h + 6) {
            burst(p.x, p.y, 7, 'rgba(255,240,210,.8)', 120, 3);
            sfx('clang');
            dead = true;
            break;
          }
        }
      }
      if (!dead && (p.x < WALL || p.x > W - WALL || p.y < WALL || p.y > H - WALL)) {
        burst(p.x, p.y, 7, 'rgba(255,240,210,.8)', 120, 3);
        dead = true;
      }
      if (!dead) {
        for (const c of cats) {
          if (c.stun > 0) continue;
          if (Math.hypot(p.x - c.x, p.y - c.y) < c.r + 12) {
            c.stun = 2.3;
            c.vx = p.vx * 0.18;
            c.vy = p.vy * 0.18;
            c.path = null;
            state.score += 50;
            burst(c.x, c.y, 18, '#FFE16B', 220, 5);
            floatText(c.x, c.y - 30, '砰！+50', '#FFE16B', 22);
            sfx('stun');
            dead = true;
            syncHUD();
            break;
          }
        }
      }
      if (dead) pins.splice(i, 1);
    }
  }

  function updateParticles(dt) {
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.life -= dt;
      if (p.life <= 0) { particles.splice(i, 1); continue; }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.94;
      p.vy *= 0.94;
    }
    for (let i = texts.length - 1; i >= 0; i--) {
      const t = texts[i];
      t.life -= dt;
      if (t.life <= 0) { texts.splice(i, 1); continue; }
      t.y += t.vy * dt;
      t.vy *= 0.94;
    }
  }

  /* ======================= 命中判定 ======================= */
  function checkHit() {
    if (jerry.invul > 0 || state.over) return;
    for (const c of cats) {
      if (c.stun > 0 || c.taunt > 0) continue;
      if (Math.hypot(c.x - jerry.x, c.y - jerry.y) < c.r + jerry.r - 5) {
        onHit(c);
        break;
      }
    }
  }

  function onHit(c) {
    state.lives--;
    state.streak = 0;
    state.streakTimer = 0;
    jerry.invul = 2.4;
    state.shake = 16;
    state.flash = 0.6;
    const ang = Math.atan2(jerry.y - c.y, jerry.x - c.x);
    jerry.vx = Math.cos(ang) * 340;
    jerry.vy = Math.sin(ang) * 340;
    c.taunt = 0.9;
    c.vx = -Math.cos(ang) * 60;
    c.vy = -Math.sin(ang) * 60;
    c.path = null;
    c.dashTime = 0;
    burst(jerry.x, jerry.y, 16, 'rgba(226,87,76,.9)', 230, 5);
    floatText(jerry.x, jerry.y - 34, state.lives > 0 ? '被抓到了！' : '啊！', '#FF9A8E', 22);
    floatText(c.x, c.y - 40, '喵！', '#F7C6C6', 22);
    sfx('hit');
    if (state.lives <= 0) {
      state.lives = 0;
      syncHUD();
      setTimeout(gameOver, 260);
    }
    syncHUD(true);
  }

  /* ======================= 升级 ======================= */
  function levelUp() {
    state.level++;
    sfx('level');
    showToast('等级 ' + state.level + ' · 汤姆变快了！');
    burst(jerry.x, jerry.y, 20, '#FFE16B', 200, 5);
    syncHUD(true);
  }

  /* ======================= 主更新 ======================= */
  function update(dt) {
    if (state.running && !state.paused && !state.over) {
      state.time += dt;
      updateJerry(dt);
      for (const c of cats) updateCat(c, dt);
      separateCats();
      checkHit();
      updatePins(dt);
      updateItems(dt);
      updateParticles(dt);
      syncHUD(false);

      const newLevel = 1 + Math.floor(state.time / 20);
      if (newLevel > state.level) levelUp();
    }

    state.shake = Math.max(0, state.shake - dt * 55);
    state.flash = Math.max(0, state.flash - dt * 2.4);
    el.flash.style.opacity = String(Math.min(1, state.flash));
  }

  /* ======================= 绘制：房间 ======================= */
  function drawRoom(t) {
    ctx.fillStyle = '#F8E7C8';
    ctx.fillRect(0, 0, W, H);

    const ts = 64;
    for (let y = 0; y < H; y += ts) {
      for (let x = 0; x < W; x += ts) {
        if (((x / ts) + (y / ts)) % 2 === 0) {
          ctx.fillStyle = 'rgba(198,152,98,0.14)';
          ctx.fillRect(x, y, ts, ts);
        }
      }
    }
    ctx.strokeStyle = 'rgba(198,152,98,0.12)';
    ctx.lineWidth = 1;
    for (let x = 0; x <= W; x += ts) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke();
    }
    for (let y = 0; y <= H; y += ts) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke();
    }

    // 地毯
    ctx.save();
    ctx.shadowColor = 'rgba(120,70,40,.22)';
    ctx.shadowBlur = 16;
    rr(ctx, rug.x, rug.y, rug.w, rug.h, 26);
    ctx.fillStyle = '#C9553F';
    ctx.fill();
    ctx.restore();
    rr(ctx, rug.x + 12, rug.y + 12, rug.w - 24, rug.h - 24, 20);
    ctx.strokeStyle = 'rgba(255,222,180,.7)';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,222,180,.35)';
    for (let i = 0; i < 5; i++) {
      const bx = rug.x + 46 + i * 52;
      ctx.save();
      ctx.translate(bx, rug.y + rug.h / 2);
      ctx.rotate(Math.PI / 4);
      ctx.fillRect(-9, -9, 18, 18);
      ctx.restore();
    }

    // 墙
    ctx.fillStyle = '#BE8E5E';
    ctx.fillRect(0, 0, W, WALL);
    ctx.fillRect(0, H - WALL, W, WALL);
    ctx.fillRect(0, 0, WALL, H);
    ctx.fillRect(W - WALL, 0, WALL, H);

    ctx.fillStyle = 'rgba(255,236,205,.16)';
    ctx.fillRect(0, 0, W, 7);
    ctx.fillRect(0, 0, 7, H);
    ctx.fillStyle = 'rgba(70,42,24,.22)';
    ctx.fillRect(0, WALL - 8, W, 8);
    ctx.fillRect(0, H - WALL, W, 8);
    ctx.fillRect(WALL - 8, 0, 8, H);
    ctx.fillRect(W - WALL, 0, 8, H);

    // 墙板木纹
    ctx.strokeStyle = 'rgba(120,74,42,.18)';
    ctx.lineWidth = 1;
    for (let x = 0; x < W; x += 46) {
      ctx.beginPath(); ctx.moveTo(x, 2); ctx.lineTo(x, WALL - 9); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(x, H - WALL + 8); ctx.lineTo(x, H - 2); ctx.stroke();
    }

    drawFurniture(t);
  }

  function drawFurniture(t) {
    for (const f of furniture) {
      ctx.save();
      ctx.shadowColor = 'rgba(90,55,30,.28)';
      ctx.shadowBlur = 18;
      ctx.shadowOffsetY = 9;

      if (f.type === 'table') {
        rr(ctx, f.x, f.y, f.w, f.h, 18);
        ctx.fillStyle = '#A9693A';
        ctx.fill();
        ctx.restore();
        ctx.save();
        rr(ctx, f.x + 9, f.y + 9, f.w - 18, f.h - 18, 13);
        ctx.fillStyle = '#C98A4B';
        ctx.fill();
        ctx.strokeStyle = 'rgba(120,74,42,.28)';
        ctx.lineWidth = 2;
        for (let i = 1; i < 4; i++) {
          ctx.beginPath();
          ctx.moveTo(f.x + 18, f.y + 20 + i * 24);
          ctx.bezierCurveTo(f.x + 90, f.y + 14 + i * 24, f.x + 160, f.y + 28 + i * 24, f.x + f.w - 18, f.y + 20 + i * 24);
          ctx.stroke();
        }
        // 盘子 + 奶酪
        ctx.fillStyle = '#F4EDE1';
        ellipse(ctx, f.x + f.w - 66, f.y + f.h / 2, 34, 24);
        ctx.fill();
        ctx.fillStyle = '#E9DCC8';
        ellipse(ctx, f.x + f.w - 66, f.y + f.h / 2 + 2, 24, 16);
        ctx.fill();
        ctx.fillStyle = '#F5C542';
        ctx.beginPath();
        ctx.moveTo(f.x + f.w - 82, f.y + f.h / 2 + 10);
        ctx.lineTo(f.x + f.w - 50, f.y + f.h / 2 + 10);
        ctx.lineTo(f.x + f.w - 66, f.y + f.h / 2 - 10);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = 'rgba(190,130,40,.55)';
        circle(ctx, f.x + f.w - 70, f.y + f.h / 2 + 3, 2.5); ctx.fill();
        circle(ctx, f.x + f.w - 60, f.y + f.h / 2 + 6, 2); ctx.fill();
        ctx.restore();
      } else if (f.type === 'sofa') {
        rr(ctx, f.x, f.y, f.w, f.h, 22);
        ctx.fillStyle = '#7A93A8';
        ctx.fill();
        ctx.restore();
        ctx.save();
        rr(ctx, f.x + 10, f.y + 12, f.w - 20, 34, 14);
        ctx.fillStyle = '#8FA9BD';
        ctx.fill();
        rr(ctx, f.x + 14, f.y + 50, (f.w - 34) / 2, f.h - 62, 14);
        ctx.fillStyle = '#A6BFD1';
        ctx.fill();
        rr(ctx, f.x + 14 + (f.w - 34) / 2 + 6, f.y + 50, (f.w - 34) / 2, f.h - 62, 14);
        ctx.fillStyle = '#9CB7CB';
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,.35)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(f.x + 26, f.y + 46);
        ctx.lineTo(f.x + f.w - 26, f.y + 46);
        ctx.stroke();
        ctx.restore();
      } else if (f.type === 'shelf') {
        rr(ctx, f.x, f.y, f.w, f.h, 12);
        ctx.fillStyle = '#8C5A34';
        ctx.fill();
        ctx.restore();
        ctx.save();
        const cols = ['#E2574C', '#F2B33D', '#4CAF7D', '#6C8FD9', '#C9553F', '#9C7BC9'];
        for (let s = 0; s < 4; s++) {
          const sy = f.y + 12 + s * 34;
          rr(ctx, f.x + 10, sy, f.w - 20, 26, 6);
          ctx.fillStyle = 'rgba(60,36,20,.35)';
          ctx.fill();
          let bx = f.x + 16;
          let ci = s;
          while (bx < f.x + f.w - 26) {
            const bw = 10 + ((ci * 5 + s * 3) % 9);
            ctx.fillStyle = cols[(ci + s) % cols.length];
            rr(ctx, bx, sy + 3, bw, 20 - (ci % 3) * 3, 3);
            ctx.fill();
            ctx.fillStyle = 'rgba(255,255,255,.35)';
            ctx.fillRect(bx + 2, sy + 6, bw - 4, 2);
            bx += bw + 5;
            ci++;
          }
        }
        ctx.restore();
      } else if (f.type === 'chair') {
        rr(ctx, f.x, f.y, f.w, f.h, 20);
        ctx.fillStyle = '#9C6236';
        ctx.fill();
        ctx.restore();
        ctx.save();
        rr(ctx, f.x + 10, f.y + 10, f.w - 20, f.h - 20, 16);
        ctx.fillStyle = '#D9A066';
        ctx.fill();
        ctx.strokeStyle = 'rgba(120,74,42,.3)';
        ctx.lineWidth = 2;
        rr(ctx, f.x + 22, f.y + 22, f.w - 44, f.h - 44, 12);
        ctx.stroke();
        ctx.restore();
      } else if (f.type === 'plant') {
        rr(ctx, f.x, f.y + f.h - 46, f.w, 46, 12);
        ctx.fillStyle = '#B5733F';
        ctx.fill();
        ctx.restore();
        ctx.save();
        ctx.fillStyle = '#4CAF7D';
        for (let i = 0; i < 7; i++) {
          const a = (i / 7) * Math.PI * 2 + Math.sin(t * 0.8 + i) * 0.06;
          const lx = f.x + f.w / 2 + Math.cos(a) * 24;
          const ly = f.y + 44 + Math.sin(a) * 22;
          ctx.save();
          ctx.translate(lx, ly);
          ctx.rotate(a);
          ellipse(ctx, 0, 0, 22, 10);
          ctx.fillStyle = i % 2 ? '#4CAF7D' : '#3E9668';
          ctx.fill();
          ctx.restore();
        }
        ctx.fillStyle = '#F2B33D';
        circle(ctx, f.x + f.w / 2, f.y + 40, 9);
        ctx.fill();
        ctx.restore();
      } else if (f.type === 'stool') {
        ellipse(ctx, f.x + f.w / 2, f.y + f.h / 2, f.w / 2, f.h / 2);
        ctx.fillStyle = '#A9693A';
        ctx.fill();
        ctx.restore();
        ctx.save();
        ellipse(ctx, f.x + f.w / 2, f.y + f.h / 2 - 4, f.w / 2 - 12, f.h / 2 - 12);
        ctx.fillStyle = '#C98A4B';
        ctx.fill();
        ctx.strokeStyle = 'rgba(120,74,42,.3)';
        ctx.lineWidth = 2;
        ellipse(ctx, f.x + f.w / 2, f.y + f.h / 2 - 4, f.w / 2 - 24, f.h / 2 - 24);
        ctx.stroke();
        ctx.restore();
      } else if (f.type === 'box') {
        rr(ctx, f.x, f.y, f.w, f.h, 8);
        ctx.fillStyle = '#C9A273';
        ctx.fill();
        ctx.restore();
        ctx.save();
        ctx.strokeStyle = 'rgba(140,100,60,.5)';
        ctx.lineWidth = 2;
        rr(ctx, f.x + 6, f.y + 6, f.w - 12, f.h - 12, 6);
        ctx.stroke();
        ctx.fillStyle = 'rgba(255,246,225,.7)';
        ctx.fillRect(f.x + f.w / 2 - 6, f.y + 6, 12, f.h - 12);
        ctx.fillStyle = '#8C5A34';
        ctx.font = '700 15px ui-rounded, system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('易碎', f.x + f.w / 2, f.y + f.h / 2 + 6);
        ctx.restore();
      } else {
        ctx.restore();
      }
    }
  }

  /* ======================= 绘制：老鼠洞 ======================= */
  function drawHoles() {
    for (const h of holes) {
      const inward = h.dir === 'left' ? 1 : -1;
      ctx.save();
      ctx.translate(h.x + inward * 6, h.y);
      ctx.fillStyle = '#3B2417';
      ctx.beginPath();
      ctx.ellipse(0, 0, 15, 23, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#170E09';
      ctx.beginPath();
      ctx.ellipse(inward * 2, 0, 11, 18, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,236,205,.25)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(-inward * 2, 0, 15, 23, 0, -Math.PI / 2, Math.PI / 2, inward < 0);
      ctx.stroke();
      ctx.restore();

      // 靠近提示
      const d = Math.hypot(jerry.x - h.x, jerry.y - h.y);
      if (d < 70 && state.running && !state.over) {
        ctx.save();
        ctx.globalAlpha = 0.55 + Math.sin(state.time * 8) * 0.25;
        ctx.strokeStyle = jerry.holeCd > 0 ? 'rgba(255,120,110,.9)' : '#FFE9B8';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(h.x + inward * 30, h.y, 30, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = '#FFE9B8';
        ctx.font = '800 14px ui-rounded, system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('E', h.x + inward * 30, h.y + 48);
        ctx.restore();
      }
    }
  }

  /* ======================= 绘制：道具 ======================= */
  function drawItems(t) {
    for (const it of items) {
      const bob = Math.sin(state.time * 3 + it.phase) * 2.5;
      const fade = it.life !== Infinity && it.life < 2 ? (Math.sin(state.time * 14) * 0.5 + 0.5) : 1;
      ctx.save();
      ctx.globalAlpha = 0.35 + fade * 0.65;
      ctx.translate(it.x, it.y + bob);

      // 光晕
      const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, 30);
      const col = it.type === 'gold' ? '242,179,61' : (it.type === 'pin' ? '180,200,220' : (it.type === 'milk' ? '207,227,242' : (it.type === 'med' ? '120,220,180' : '245,197,66')));
      glow.addColorStop(0, 'rgba(' + col + ',.45)');
      glow.addColorStop(1, 'rgba(' + col + ',0)');
      ctx.fillStyle = glow;
      circle(ctx, 0, 0, 30);
      ctx.fill();

      if (it.type === 'cheese' || it.type === 'gold') {
        ctx.save();
        ctx.rotate(-0.12);
        ctx.shadowColor = it.type === 'gold' ? 'rgba(242,179,61,.9)' : 'rgba(240,170,50,.6)';
        ctx.shadowBlur = 14;
        ctx.fillStyle = it.type === 'gold' ? '#FFD54A' : '#F5C542';
        ctx.beginPath();
        ctx.moveTo(-14, 11);
        ctx.lineTo(15, 11);
        ctx.lineTo(-14, -12);
        ctx.closePath();
        ctx.fill();
        ctx.shadowBlur = 0;
        ctx.strokeStyle = 'rgba(180,120,30,.55)';
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.fillStyle = 'rgba(170,110,20,.45)';
        circle(ctx, -4, 5, 2.6); ctx.fill();
        circle(ctx, 5, 7, 2); ctx.fill();
        circle(ctx, -7, -2, 1.8); ctx.fill();
        ctx.restore();
        if (it.type === 'gold') {
          ctx.fillStyle = 'rgba(255,250,200,.85)';
          const sp = state.time * 3 + it.phase;
          for (let i = 0; i < 3; i++) {
            const a = sp + i * 2.1;
            circle(ctx, Math.cos(a) * 22, Math.sin(a) * 16, 2);
            ctx.fill();
          }
        }
      } else if (it.type === 'pin') {
        ctx.save();
        ctx.rotate(state.time * 1.2);
        ctx.fillStyle = '#D9A066';
        rr(ctx, -20, -6, 40, 12, 6);
        ctx.fill();
        ctx.fillStyle = '#B5733F';
        rr(ctx, -24, -4, 8, 8, 4);
        ctx.fill();
        rr(ctx, 16, -4, 8, 8, 4);
        ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,.35)';
        rr(ctx, -16, -4, 32, 3, 2);
        ctx.fill();
        ctx.restore();
      } else if (it.type === 'milk') {
        ctx.fillStyle = '#F7FAFF';
        rr(ctx, -8, -8, 16, 22, 5);
        ctx.fill();
        ctx.fillStyle = '#E2574C';
        rr(ctx, -6, -15, 12, 7, 3);
        ctx.fill();
        ctx.fillStyle = '#8FB7D6';
        rr(ctx, -8, 2, 16, 8, 2);
        ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,.8)';
        circle(ctx, -3, 0, 2);
        ctx.fill();
      } else if (it.type === 'med') {
        // 药瓶：绿色药液 + 白盖 + 红十字
        ctx.fillStyle = 'rgba(255,255,255,.85)';
        rr(ctx, -10, -8, 20, 24, 6);
        ctx.fill();
        ctx.fillStyle = '#8FE3BF';
        rr(ctx, -8, 1, 16, 13, 4);
        ctx.fill();
        ctx.fillStyle = '#F7FAFF';
        rr(ctx, -7, -13, 14, 6, 3);
        ctx.fill();
        ctx.fillStyle = '#E2574C';
        rr(ctx, -2, -5, 4, 11, 1.5);
        ctx.fill();
        rr(ctx, -5.5, -1.5, 11, 4, 1.5);
        ctx.fill();
        ctx.strokeStyle = 'rgba(60,140,110,.5)';
        ctx.lineWidth = 1.6;
        rr(ctx, -10, -8, 20, 24, 6);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  /* ======================= 绘制：擀面杖飞行物 ======================= */
  function drawPins() {
    for (const p of pins) {
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.shadowColor = 'rgba(0,0,0,.25)';
      ctx.shadowBlur = 8;
      ctx.fillStyle = '#D9A066';
      rr(ctx, -18, -5.5, 36, 11, 5);
      ctx.fill();
      ctx.fillStyle = '#B5733F';
      rr(ctx, -24, -3.5, 8, 7, 3);
      ctx.fill();
      rr(ctx, 16, -3.5, 8, 7, 3);
      ctx.fill();
      ctx.restore();
    }
  }

  /* ======================= 绘制：杰瑞 ======================= */
  function drawJerry(t) {
    const blink = jerry.invul > 0 && Math.floor(state.time * 14) % 2 === 0;
    ctx.save();
    if (blink) ctx.globalAlpha = 0.45;

    // 影子
    ctx.fillStyle = 'rgba(70,45,25,.18)';
    ellipse(ctx, jerry.x, jerry.y + 14, 16, 6);
    ctx.fill();

    if (jerry.boost > 0) {
      ctx.strokeStyle = 'rgba(143,183,214,.55)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(jerry.x, jerry.y + 6, 26, 20, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.translate(jerry.x, jerry.y);
    ctx.scale(jerry.face, 1);

    const walk = Math.sin(jerry.anim * 6);
    const squash = 1 + walk * 0.04;

    // 尾巴
    ctx.save();
    ctx.strokeStyle = '#C08048';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(-11, 2);
    ctx.quadraticCurveTo(-24, 2 + walk * 5, -32, -9 + walk * 7);
    ctx.stroke();
    ctx.restore();

    // 后脚
    ctx.fillStyle = '#B3733B';
    ellipse(ctx, -4, 12, 7, 4.5);
    ctx.fill();
    ellipse(ctx, 6, 12, 7, 4.5);
    ctx.fill();

    // 身体
    ctx.save();
    ctx.scale(1, squash);
    ctx.fillStyle = '#CB8A4B';
    ellipse(ctx, -1, 1, 15.5, 11.5);
    ctx.fill();
    // 肚皮
    ctx.fillStyle = '#F4D7A6';
    ellipse(ctx, 2, 4, 9.5, 7);
    ctx.fill();
    ctx.restore();

    // 耳朵
    ctx.fillStyle = '#CB8A4B';
    circle(ctx, -2, -14, 8.5); ctx.fill();
    circle(ctx, 9, -15, 7); ctx.fill();
    ctx.fillStyle = '#F0A0A0';
    circle(ctx, -2, -14, 4.6); ctx.fill();
    circle(ctx, 9, -15, 3.8); ctx.fill();

    // 头
    ctx.fillStyle = '#D5975A';
    ellipse(ctx, 6, -7, 10, 9);
    ctx.fill();

    // 脸
    ctx.fillStyle = '#F4D7A6';
    ellipse(ctx, 12, -4, 6.5, 5.5);
    ctx.fill();
    ctx.fillStyle = '#E2574C';
    circle(ctx, 17.5, -5, 2.6);
    ctx.fill();
    ctx.fillStyle = '#000';
    circle(ctx, 18.5, -5, 1.1);
    ctx.fill();

    // 眼睛
    ctx.fillStyle = '#FFFDF6';
    circle(ctx, 8, -10, 3.6); ctx.fill();
    ctx.fillStyle = '#2A1B12';
    circle(ctx, 9.2, -10, 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.9)';
    circle(ctx, 9.8, -10.8, 0.8); ctx.fill();

    // 胡须
    ctx.strokeStyle = 'rgba(60,38,24,.55)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(17, -6); ctx.lineTo(27, -10);
    ctx.moveTo(17, -4); ctx.lineTo(28, -4);
    ctx.moveTo(17, -2); ctx.lineTo(27, 2);
    ctx.stroke();

    // 前爪
    ctx.fillStyle = '#C08048';
    ellipse(ctx, 11, 8, 4.5, 3.5);
    ctx.fill();
    ctx.restore();

    // 擀面杖数量气泡
    if (jerry.pins > 0) {
      ctx.save();
      ctx.font = '800 12px ui-rounded, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(58,42,30,.75)';
      rr(ctx, jerry.x - 20, jerry.y - 44, 40, 18, 9);
      ctx.fill();
      ctx.fillStyle = '#FFE9B8';
      ctx.fillText('棒 x' + jerry.pins, jerry.x, jerry.y - 31);
      ctx.restore();
    }
  }

  /* ======================= 绘制：猫 ======================= */
  function drawCat(c) {
    const stunned = c.stun > 0;
    ctx.save();

    ctx.fillStyle = 'rgba(60,50,45,.2)';
    ellipse(ctx, c.x, c.y + 20, 24, 8);
    ctx.fill();

    if (c.dashTime > 0) {
      const ang = Math.atan2(c.vy, c.vx);
      ctx.save();
      ctx.translate(c.x, c.y);
      ctx.rotate(ang);
      ctx.strokeStyle = 'rgba(120,140,160,.45)';
      ctx.lineWidth = 3;
      for (let i = 0; i < 3; i++) {
        ctx.beginPath();
        ctx.moveTo(-26 - i * 8, -8 + i * 8);
        ctx.lineTo(-48 - i * 8, -10 + i * 8);
        ctx.stroke();
      }
      ctx.restore();
    }

    ctx.translate(c.x, c.y);
    ctx.scale(c.face, 1);
    if (stunned) ctx.rotate(Math.sin(state.time * 18) * 0.1);

    const walk = Math.sin(c.anim * 7);
    const color = c.color;
    const dark = 'rgba(40,50,60,.35)';

    // 尾巴
    ctx.strokeStyle = color;
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(-18, 4);
    ctx.quadraticCurveTo(-34, 2 + walk * 6, -42, -14 + walk * 9);
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,.45)';
    circle(ctx, -42, -14 + walk * 9, 3.4);
    ctx.fill();

    // 后腿
    ctx.fillStyle = color;
    ellipse(ctx, -8, 17, 9, 6);
    ctx.fill();
    ellipse(ctx, 8, 17, 9, 6);
    ctx.fill();

    // 身体
    ctx.fillStyle = color;
    ellipse(ctx, -1, 3, 22, 16);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.7)';
    ellipse(ctx, 6, 7, 12, 10);
    ctx.fill();

    // 背纹
    ctx.strokeStyle = dark;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(-6, 0, 14, Math.PI * 1.05, Math.PI * 1.5);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(-10, 2, 16, Math.PI * 1.1, Math.PI * 1.45);
    ctx.stroke();

    // 耳朵
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(-2, -18); ctx.lineTo(-9, -34); ctx.lineTo(7, -27); ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(23, -22); ctx.lineTo(27, -36); ctx.lineTo(33, -22); ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#F3B7BE';
    ctx.beginPath();
    ctx.moveTo(-1, -20); ctx.lineTo(-6, -30); ctx.lineTo(4, -26); ctx.closePath();
    ctx.fill();

    // 头
    ctx.fillStyle = color;
    ellipse(ctx, 16, -11, 15, 13);
    ctx.fill();
    // 脸颊毛
    ctx.fillStyle = 'rgba(255,255,255,.6)';
    ellipse(ctx, 20, -3, 8, 6.5);
    ctx.fill();

    // 鼻子 & 嘴
    ctx.fillStyle = '#E2574C';
    circle(ctx, 29, -6, 2.8);
    ctx.fill();
    ctx.strokeStyle = 'rgba(40,50,60,.5)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(27, -1); ctx.quadraticCurveTo(23, 2, 19, -1);
    ctx.stroke();

    // 胡须
    ctx.strokeStyle = 'rgba(40,50,60,.45)';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(30, -4); ctx.lineTo(44, -9);
    ctx.moveTo(30, -2); ctx.lineTo(45, -1);
    ctx.moveTo(30, 0); ctx.lineTo(43, 5);
    ctx.stroke();

    // 眼睛
    if (stunned) {
      ctx.strokeStyle = '#2A1B12';
      ctx.lineWidth = 2.2;
      const ex = 18, ey = -15;
      ctx.beginPath();
      ctx.moveTo(ex - 4, ey - 4); ctx.lineTo(ex + 4, ey + 4);
      ctx.moveTo(ex + 4, ey - 4); ctx.lineTo(ex - 4, ey + 4);
      ctx.stroke();
    } else {
      const eyeCol = c.dashTime > 0 ? '#FFD166' : '#E9F5C9';
      ctx.fillStyle = eyeCol;
      ellipse(ctx, 19, -16, 5, 6);
      ctx.fill();
      ctx.fillStyle = '#22160F';
      ellipse(ctx, 20.5, -15, 2.2, 4.4);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,.9)';
      circle(ctx, 21.2, -17, 1.2);
      ctx.fill();
      // 眉毛
      ctx.strokeStyle = c.dashTime > 0 ? '#C0392B' : 'rgba(50,60,70,.7)';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(12, c.dashTime > 0 ? -26 : -24);
      ctx.lineTo(24, c.dashTime > 0 ? -21 : -23);
      ctx.stroke();
    }

    // 前爪
    ctx.fillStyle = color;
    ellipse(ctx, 18, 14, 8, 5);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.75)';
    ellipse(ctx, 22, 15, 4, 3);
    ctx.fill();

    ctx.restore();

    // 眩晕星星
    if (stunned) {
      ctx.save();
      for (let i = 0; i < 3; i++) {
        const a = state.time * 6 + i * 2.1;
        const sx = c.x + Math.cos(a) * 22;
        const sy = c.y - 34 + Math.sin(a) * 7;
        ctx.fillStyle = '#FFE16B';
        ctx.beginPath();
        for (let k = 0; k < 5; k++) {
          const ang = -Math.PI / 2 + k * (Math.PI * 2 / 5);
          const r = k % 2 ? 2.6 : 6;
          ctx.lineTo(sx + Math.cos(ang) * r, sy + Math.sin(ang) * r);
        }
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }
  }

  /* ======================= 绘制：粒子 / 文字 ======================= */
  function drawParticles() {
    for (const p of particles) {
      ctx.globalAlpha = Math.max(0, p.life / p.max);
      ctx.fillStyle = p.color;
      circle(ctx, p.x, p.y, p.size);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function drawTexts() {
    for (const t of texts) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, t.life / t.max * 1.8);
      ctx.font = '900 ' + t.size + 'px ui-rounded, "PingFang SC", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.lineWidth = 5;
      ctx.strokeStyle = 'rgba(48,32,20,.85)';
      ctx.strokeText(t.text, t.x, t.y);
      ctx.fillStyle = t.color;
      ctx.fillText(t.text, t.x, t.y);
      ctx.restore();
    }
  }

  /* ======================= 绘制：整帧 ======================= */
  function draw() {
    ctx.save();
    if (state.shake > 0.5) {
      ctx.translate(rand(-state.shake, state.shake) * 0.4, rand(-state.shake, state.shake) * 0.4);
    }

    drawRoom(state.time);
    drawItems(state.time);
    drawHoles();
    drawPins();
    for (const c of cats) drawCat(c);
    drawJerry(state.time);
    drawParticles();
    drawTexts();

    ctx.restore();

    // 边缘暗角
    const vg = ctx.createRadialGradient(W / 2, H / 2, H * 0.45, W / 2, H / 2, H * 0.95);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, 'rgba(40,20,10,.28)');
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, W, H);

    if (state.flash > 0) {
      ctx.fillStyle = 'rgba(226,87,76,' + (state.flash * 0.4) + ')';
      ctx.fillRect(0, 0, W, H);
    }
  }

  /* ======================= 主循环 ======================= */
  let last = performance.now();
  function loop(now) {
    let dt = (now - last) / 1000;
    last = now;
    if (dt > 0.05) dt = 0.05;
    if (dt < 0) dt = 0;
    update(dt);
    draw();
    requestAnimationFrame(loop);
  }

  /* ======================= 初始化 ======================= */
  reset();
  el.bestStart.textContent = state.best;
  el.best.textContent = state.best;
  if (state.best > 0) el.overBestLine.textContent = '历史最高分：' + state.best;
  requestAnimationFrame(loop);

});
</script>

<template>
  <div class="game">
  
    <!-- ===== 顶部信息栏 ===== -->
    <div class="hud">
      <div class="hud-group">
        <div class="chip"><span class="label">得分</span><b id="score">0</b></div>
        <div class="chip"><span class="label">最高</span><b id="best">0</b></div>
        <div class="chip hidden" id="streakChip"><span class="label">连击</span><b id="streakVal">x1</b></div>
      </div>
      <div class="hud-group">
        <div class="chip"><span class="label">等级</span><b id="level">1</b></div>
        <div class="chip"><span class="label">时间</span><b id="time">00:00</b></div>
        <div class="chip hidden" id="pinChip"><span class="label">擀面杖</span><b id="pinVal">0</b></div>
        <div class="chip hidden" id="boostChip"><span class="label">加速</span><b id="boostVal">0.0</b></div>
      </div>
      <div class="hud-group">
        <div class="lives" id="lives"></div>
        <button class="icon-btn" id="btnMute" title="音效开关">🔊</button>
        <button class="icon-btn" id="btnPause" title="暂停 / 继续">⏸</button>
      </div>
    </div>
  
    <!-- ===== 游戏舞台 ===== -->
    <div class="stage">
      <canvas id="game" width="960" height="600"></canvas>
      <div class="flash" id="flash"></div>
      <div class="toast" id="toast"></div>
  
      <!-- 开始界面 -->
      <div class="overlay" id="startScreen">
        <h1 class="title">Tom <span>&amp;</span> Jerry</h1>
        <p class="subtitle">奶酪大逃亡</p>
        <p class="story">杰瑞偷走了厨房里最后一块奶酪，汤姆气炸了。<br>在厨房里绕着桌子、沙发、书架跑起来——捡奶酪、扔擀面杖、钻老鼠洞，掉血了就去捡药瓶。<br>全场只有一只猫，放心遛它。</p>
        <div class="controls">
          <div><span class="k">W A S D</span>移动</div>
          <div><span class="k">↑ ↓ ← →</span>移动</div>
          <div><span class="k">空格</span>扔擀面杖</div>
          <div><span class="k">E</span>钻老鼠洞</div>
          <div><span class="k">P</span>暂停</div>
          <div><span class="k">M</span>静音</div>
        </div>
        <p class="best-line">历史最高分：<b id="bestStart">0</b></p>
        <button class="btn" id="btnStart">开始追逐</button>
      </div>
  
      <!-- 暂停界面 -->
      <div class="overlay hidden" id="pauseScreen">
        <h1 class="title">暂停中</h1>
        <p class="subtitle">喘口气，汤姆也在门外等着</p>
        <button class="btn" id="btnResume">继续跑</button>
        <button class="btn ghost" id="btnRestart1" style="margin-top:12px;">重新开始</button>
      </div>
  
      <!-- 结算界面 -->
      <div class="overlay hidden" id="overScreen">
        <h1 class="title">被逮住啦</h1>
        <p class="subtitle">汤姆心满意足地舔了舔爪子</p>
        <div class="stats">
          <div class="stat"><span class="v" id="overScore">0</span><span class="n">得分</span></div>
          <div class="stat"><span class="v" id="overTime">00:00</span><span class="n">坚持时间</span></div>
          <div class="stat"><span class="v" id="overLevel">1</span><span class="n">等级</span></div>
        </div>
        <p class="best-line" id="overBestLine">历史最高分：0</p>
        <button class="btn" id="btnRestart2">再来一局</button>
      </div>
    </div>
  
    <div class="hint">方向键 / <b>WASD</b> 移动 · <b>空格</b> 扔擀面杖 · <b>E</b> 钻老鼠洞 · <b>P</b> 暂停</div>
  </div>
  
  <!-- ===== 触屏控件 ===== -->
  <div class="touch-ui" id="touchUI">
    <div class="stick" id="stick"><div class="knob" id="knob"></div></div>
    <div class="touch-btns">
      <button class="tbtn alt" id="btnHoleTouch">钻洞</button>
      <button class="tbtn" id="btnPinTouch">擀面杖</button>
    </div>
  </div>
</template>

<style>
:root{
    --cream:#FFF3DC;
    --cream2:#FFE3B8;
    --wood:#8C5A34;
    --wood2:#B5733F;
    --ink:#3A2A1E;
    --red:#E2574C;
    --gold:#F2B33D;
  }
  *{box-sizing:border-box;-webkit-tap-highlight-color:transparent;}
  html,body{height:100%;margin:0;}
  body{
    background:radial-gradient(120% 90% at 50% 0%, #4b3327 0%, #2b1d16 55%, #170f0b 100%);
    color:var(--ink);
    font-family:ui-rounded,"PingFang SC","Hiragino Sans GB","Microsoft YaHei",system-ui,sans-serif;
    display:flex;justify-content:center;align-items:flex-start;
    padding:14px 14px 10px;
    overflow:hidden;
    -webkit-user-select:none;user-select:none;
  }
  .game{width:min(1060px,100%);display:flex;flex-direction:column;gap:10px;}

  /* ===== HUD ===== */
  .hud{
    display:flex;align-items:center;justify-content:space-between;gap:10px;
    background:linear-gradient(180deg,#FFF7E8,#FFE9C8);
    border:3px solid #6E4326;
    border-radius:18px;
    padding:8px 12px;
    box-shadow:0 6px 0 rgba(0,0,0,.28), inset 0 2px 0 rgba(255,255,255,.8);
  }
  .hud-group{display:flex;align-items:center;gap:8px;flex-wrap:wrap;}
  .chip{
    display:flex;align-items:baseline;gap:6px;
    background:rgba(181,115,63,.14);
    border:2px solid rgba(140,90,52,.35);
    border-radius:999px;
    padding:3px 12px;
    font-size:14px;
    line-height:1.4;
  }
  .chip .label{font-size:12px;color:#8A6444;font-weight:700;letter-spacing:.5px;}
  .chip b{font-size:17px;color:#5A3A22;font-variant-numeric:tabular-nums;}
  .chip.hidden{display:none;}
  .lives{display:flex;gap:3px;font-size:20px;line-height:1;}
  .lives .life{filter:drop-shadow(0 1px 0 rgba(0,0,0,.2));transition:transform .18s;}
  .lives .life.dead{opacity:.25;transform:scale(.85);}
  .icon-btn{
    width:38px;height:38px;border-radius:12px;cursor:pointer;
    border:2px solid #6E4326;
    background:linear-gradient(180deg,#FFD48A,#F2B33D);
    color:#5A3A22;font-size:17px;line-height:1;
    box-shadow:0 3px 0 rgba(110,67,38,.55);
    display:grid;place-items:center;
    transition:transform .08s, box-shadow .08s;
  }
  .icon-btn:hover{transform:translateY(-1px);}
  .icon-btn:active{transform:translateY(2px);box-shadow:0 1px 0 rgba(110,67,38,.55);}

  /* ===== 舞台 ===== */
  .stage{position:relative;border-radius:22px;overflow:hidden;
    box-shadow:0 16px 40px rgba(0,0,0,.5), 0 0 0 4px #6E4326, 0 0 0 8px rgba(255,227,184,.12);
    background:#F7E4C3;
  }
  canvas{display:block;width:100%;aspect-ratio:8/5;touch-action:none;}
  .flash{position:absolute;inset:0;background:radial-gradient(circle at 50% 50%,rgba(226,87,76,0),rgba(226,87,76,.55));opacity:0;pointer-events:none;}
  .toast{
    position:absolute;left:50%;top:16px;transform:translate(-50%,-18px);
    background:linear-gradient(180deg,#FFE9B8,#F6C66B);
    border:2px solid #6E4326;color:#5A3A22;
    padding:7px 18px;border-radius:999px;font-weight:800;font-size:14px;
    box-shadow:0 4px 0 rgba(110,67,38,.5);
    opacity:0;transition:opacity .25s, transform .25s;white-space:nowrap;pointer-events:none;
  }
  .toast.show{opacity:1;transform:translate(-50%,0);}

  /* ===== 遮罩层 ===== */
  .overlay{
    position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;
    padding:18px;text-align:center;
    background:radial-gradient(circle at 50% 40%,rgba(30,18,12,.55),rgba(20,12,8,.82));
    backdrop-filter:blur(3px);
    transition:opacity .22s;
  }
  .overlay.hidden{display:none;}
  .title{
    font-size:clamp(26px,4.6vw,46px);font-weight:900;letter-spacing:1px;line-height:1.05;
    color:#FFE9B8;margin:0 0 2px;
    text-shadow:0 3px 0 #8C5A34, 0 0 22px rgba(242,179,61,.55);
  }
  .title span{color:#F6C66B;}
  .subtitle{
    font-size:clamp(13px,1.8vw,17px);font-weight:800;color:#F2C99A;letter-spacing:3px;margin:6px 0 0;
  }
  .story{max-width:560px;margin:16px auto 6px;color:#F3DFC4;font-size:clamp(13px,1.6vw,15px);line-height:1.75;}
  .controls{
    display:grid;grid-template-columns:repeat(2,minmax(0,auto));gap:7px 16px;
    margin:16px auto 6px;color:#EFD9BD;font-size:13.5px;
  }
  .controls .k{
    display:inline-block;min-width:26px;text-align:center;
    background:#FFE9B8;color:#5A3A22;border-radius:7px;padding:2px 8px;font-weight:800;margin-right:7px;
    box-shadow:0 2px 0 rgba(0,0,0,.3);
  }
  .best-line{margin:8px 0 0;color:#F2C99A;font-weight:700;font-size:14px;}
  .btn{
    margin-top:16px;cursor:pointer;
    font-family:inherit;font-weight:900;font-size:18px;color:#4A2E1A;
    padding:13px 42px;border-radius:16px;border:3px solid #6E4326;
    background:linear-gradient(180deg,#FFD98F,#F0A93B);
    box-shadow:0 6px 0 #8C5A34, 0 12px 22px rgba(0,0,0,.35);
    transition:transform .09s, box-shadow .09s;
    letter-spacing:1px;
  }
  .btn:hover{transform:translateY(-2px);box-shadow:0 8px 0 #8C5A34,0 14px 24px rgba(0,0,0,.4);}
  .btn:active{transform:translateY(4px);box-shadow:0 2px 0 #8C5A34;}
  .btn.ghost{
    background:linear-gradient(180deg,#F1DDC4,#D9B98E);
    padding:11px 26px;font-size:15px;box-shadow:0 5px 0 #8C5A34;
    margin-left:0;
  }
  .stats{display:flex;gap:26px;justify-content:center;margin:16px 0 0;flex-wrap:wrap;}
  .stat{color:#F0DCC2;}
  .stat .v{font-size:30px;font-weight:900;color:#FFE9B8;display:block;line-height:1.1;font-variant-numeric:tabular-nums;}
  .stat .n{font-size:12px;letter-spacing:2px;color:#E0C4A4;}

  .hint{
    text-align:center;color:#C9AE92;font-size:12.5px;letter-spacing:.5px;padding-bottom:2px;
  }
  .hint b{color:#F2C99A;}

  /* ===== 触屏控件 ===== */
  .touch-ui{display:none;}
  body.touch .touch-ui{
    display:flex;position:fixed;bottom:14px;left:0;right:0;padding:0 18px;
    align-items:center;justify-content:space-between;pointer-events:none;z-index:40;
  }
  body.touch{padding-bottom:126px;}
  .stick{
    width:118px;height:118px;border-radius:50%;
    background:radial-gradient(circle,rgba(255,247,232,.28),rgba(255,247,232,.12));
    border:2px solid rgba(255,233,184,.55);
    display:grid;place-items:center;pointer-events:auto;touch-action:none;
    box-shadow:0 8px 18px rgba(0,0,0,.35);
  }
  .knob{
    width:52px;height:52px;border-radius:50%;
    background:linear-gradient(180deg,#FFD98F,#EDA135);
    border:2px solid #6E4326;
    box-shadow:0 4px 10px rgba(0,0,0,.45);
    transition:transform .05s;
  }
  .touch-btns{display:flex;gap:12px;pointer-events:auto;}
  .tbtn{
    width:78px;height:78px;border-radius:50%;
    font-family:inherit;font-weight:900;font-size:15px;color:#4A2E1A;
    border:3px solid #6E4326;
    background:linear-gradient(180deg,#FFE9B8,#F0A93B);
    box-shadow:0 6px 0 #8C5A34,0 8px 16px rgba(0,0,0,.4);
    touch-action:none;cursor:pointer;
    line-height:1.15;
  }
  .tbtn.alt{background:linear-gradient(180deg,#CFE3F2,#8FB7D6);}
  .tbtn:active{transform:translateY(3px);box-shadow:0 3px 0 #8C5A34;}

  @media (max-width:700px){
    .hud{padding:6px 8px;gap:6px;border-width:2px;}
    .chip{padding:2px 8px;font-size:12px;}
    .chip b{font-size:14px;}
    .chip .label{font-size:11px;}
    .icon-btn{width:32px;height:32px;font-size:14px;border-radius:10px;}
    .lives{font-size:16px;}
    .controls{grid-template-columns:1fr;}
    .story{margin-top:12px;}
  }
</style>
