// Headless harness for Turbo Pitch: stubs DOM + canvas, runs the real <script> from index.html,
// clicks through the UI via its listeners and simulates complete matches at 844x390.
// Usage: node test/harness.js [throw-storage]
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const variant = process.argv[2] || 'normal';
const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const script = html.match(/<script>([\s\S]*)<\/script>/)[1];
const ids = new Set([...html.matchAll(/\sid="([^"]+)"/g)].map(m => m[1]));

let failures = 0;
function check(cond, msg) { console.log((cond ? 'PASS ' : 'FAIL ') + msg); if (!cond) failures++; }

// ---------- canvas stub that validates the arguments a real canvas would reject ----------
function finite(name, args) { for (const a of args) if (typeof a === 'number' && !Number.isFinite(a)) throw new Error(`ctx.${name} got non-finite arg ${a}`); }
let drawCalls = 0;
function makeCtx() {
  const target = {
    createLinearGradient: (...a) => { finite('createLinearGradient', a); return { addColorStop() {} }; },
    createRadialGradient: (...a) => { finite('createRadialGradient', a); if (a[2] < 0 || a[5] < 0) throw new Error('IndexSizeError radial'); return { addColorStop() {} }; },
    arc: (...a) => { finite('arc', a); drawCalls++; if (a[2] < 0) throw new Error('IndexSizeError: arc radius ' + a[2]); },
    ellipse: (...a) => { finite('ellipse', a); drawCalls++; if (a[2] < 0 || a[3] < 0) throw new Error('IndexSizeError: ellipse radius'); },
    measureText: () => ({ width: 10 }),
    drawImage: (img) => { if (!img || !img.getContext) throw new Error('drawImage with bad source'); drawCalls++; },
  };
  return new Proxy(target, {
    get(t, k) { if (k in t) return t[k]; return (...a) => { finite(String(k), a); drawCalls++; }; },
    set(t, k, v) { t[k] = v; return true; },
  });
}

// ---------- DOM stub ----------
class ClassList {
  constructor(init) { this.s = new Set(init); }
  add(c) { this.s.add(c); } remove(c) { this.s.delete(c); } contains(c) { return this.s.has(c); }
  toggle(c, f) { const on = f === undefined ? !this.s.has(c) : !!f; if (on) this.s.add(c); else this.s.delete(c); return on; }
}
const elements = {};
function initialClasses(id) {
  const m = html.match(new RegExp(`id="${id}"[^>]*class="([^"]*)"`)) || html.match(new RegExp(`class="([^"]*)"[^>]*id="${id}"`));
  return m ? m[1].split(/\s+/) : [];
}
function makeEl(id, tag) {
  const listeners = {};
  const el = {
    id, tagName: (tag || 'div').toUpperCase(), textContent: '', innerHTML: '', offsetWidth: 100,
    style: { setProperty(k, v) { this[k] = v; } },
    classList: new ClassList(initialClasses(id)),
    addEventListener(t, fn) { (listeners[t] = listeners[t] || []).push(fn); },
    removeEventListener() {},
    setPointerCapture() {}, releasePointerCapture() {},
    click() { this.dispatch('click', {}); },
    dispatch(t, ev) {
      ev = Object.assign({ type: t, target: el, preventDefault() {}, stopPropagation() {} }, ev);
      for (const fn of listeners[t] || []) fn(ev);
    },
    _listeners: listeners,
  };
  if (id === 'game' || tag === 'canvas') { el.width = 300; el.height = 150; const c = makeCtx(); el.getContext = () => c; }
  return el;
}
const docListeners = {};
const document = {
  hidden: false, fullscreenElement: null,
  documentElement: { requestFullscreen: () => Promise.resolve() },
  getElementById(id) { if (!ids.has(id)) return null; return elements[id] || (elements[id] = makeEl(id)); },
  createElement(tag) { return makeEl('', tag); },
  addEventListener(t, fn) { (docListeners[t] = docListeners[t] || []).push(fn); },
};
const winListeners = {};
let rafQueue = [];
const errors = [];
const window = {
  innerWidth: 844, innerHeight: 390, devicePixelRatio: 3,
  matchMedia: (q) => ({ matches: false, media: q, addEventListener() {} }),
  requestAnimationFrame: (fn) => { rafQueue.push(fn); return rafQueue.length; },
  addEventListener(t, fn) { (winListeners[t] = winListeners[t] || []).push(fn); },
  AudioContext: undefined,
};
if (variant === 'throw-storage') {
  Object.defineProperty(window, 'localStorage', { get() { throw new Error('SecurityError: storage disabled'); } });
} else {
  const mem = {};
  window.localStorage = { getItem: k => (k in mem ? mem[k] : null), setItem: (k, v) => { mem[k] = String(v); } };
}
const navigator = { vibrate: () => true };
const screen = { orientation: { lock: () => Promise.resolve() } };
const sandbox = { window, document, navigator, screen, console, Math, JSON, Promise, setTimeout, clearTimeout, Object, Array, String, Number, Error };
window.window = window; window.document = document;
vm.createContext(sandbox);

// ---------- boot ----------
try { vm.runInContext(script, sandbox, { filename: 'index.html<script>' }); }
catch (e) { console.log('FAIL top-level threw: ' + e.stack); process.exit(1); }
check(true, `[${variant}] top level executed`);
const TP = window.TurboPitch;
check(!!TP, 'debug hook exposed');

let now = 0;
function frames(n) {
  for (let i = 0; i < n; i++) {
    now += 1000 / 60;
    const q = rafQueue; rafQueue = [];
    for (const fn of q) {
      try { fn(now); } catch (e) { errors.push(e.stack); if (errors.length < 3) console.log('FRAME ERROR ' + e.stack); }
    }
  }
}
const E = id => elements[id];
const hidden = id => E(id).classList.contains('hidden');
function finiteState() {
  const objs = [TP.ball, ...TP.cars];
  return objs.every(o => ['x', 'y', 'z', 'vx', 'vy', 'vz'].every(k => Number.isFinite(o[k])));
}

// ---------- layout at 844x390 ----------
const v = TP.view, d = TP.dims;
const fieldLeft = v.ox - d.GD * v.s, fieldRight = v.ox + (d.FW + d.GD) * v.s, fieldTop = v.oy, fieldBottom = v.oy + d.FH * v.s;
console.log(`layout: scale=${v.s.toFixed(3)} field px x:[${fieldLeft.toFixed(0)},${fieldRight.toFixed(0)}] y:[${fieldTop.toFixed(0)},${fieldBottom.toFixed(0)}]`);
check(fieldLeft >= 0 && fieldRight <= 844 && fieldTop >= 38 && fieldBottom <= 390, 'field incl. goals fits 844x390 below the HUD');
check(E('game').width === Math.round(844 * 2.5) && E('game').height === Math.round(390 * 2.5), 'canvas backing store sized to DPR (capped 2.5)');

// ---------- attract mode behind menu ----------
frames(600);
check(errors.length === 0, 'demo mode runs 10s with no frame errors');
check(!hidden('menu') && hidden('hud') && hidden('controls'), 'menu visible, HUD/controls hidden in demo');
check(drawCalls > 1000, 'renderer issues draw calls (' + drawCalls + ')');

// ---------- start a 1-minute match against Rookie, drive with autopilot ----------
E('dRookie').click(); E('t1').click();
check(TP.prefs.diff === 'rookie' && TP.prefs.len === 1, 'menu option buttons update prefs');
E('playBtn').click();
check(TP.G.mode === 'match' && TP.G.state === 'countdown', 'PLAY starts a match at kickoff countdown');
check(hidden('menu') && !hidden('hud') && !hidden('controls'), 'HUD + touch controls shown in match');
check(E('timer').textContent === '1:00', 'timer shows 1:00 (got ' + E('timer').textContent + ')');
const c0 = TP.cars[0];
const kick = { x: c0.x, y: c0.y };
frames(120);
check(TP.G.state === 'countdown' && c0.x === kick.x, 'cars frozen during countdown');
frames(70);
check(TP.G.state === 'play', 'countdown -> play');

// touch controls: joystick drag right + boost + jump
const sz = E('stickZone');
sz.dispatch('pointerdown', { pointerId: 7, clientX: 100, clientY: 300 });
sz.dispatch('pointermove', { pointerId: 7, clientX: 160, clientY: 300 });
check(Math.abs(TP.touch.mx - 1) < 1e-6 && TP.touch.my === 0, 'joystick drag right -> mx=1');
const ang0 = c0.ang;
frames(30);
check(Math.abs(Math.cos(c0.ang)) > 0.9 && c0.ang !== ang0 || Math.cos(c0.ang) > 0.95, 'car steers toward joystick direction');
const boost0 = c0.boost;
E('btnBoost').dispatch('pointerdown', { pointerId: 8 });
frames(30);
check(c0.boosting || c0.boost < boost0, `BOOST button consumes boost (${boost0.toFixed(1)} -> ${c0.boost.toFixed(1)})`);
check(E('btnBoost').style['--b'] === String(Math.floor(c0.boost)), 'boost meter on button updates');
E('btnBoost').dispatch('pointerup', { pointerId: 8 });
E('btnJump').dispatch('pointerdown', { pointerId: 9 });
frames(10);
check(c0.z > 10, 'JUMP button lifts the car (z=' + c0.z.toFixed(1) + ')');
E('btnJump').dispatch('pointerup', { pointerId: 9 });
sz.dispatch('pointerup', { pointerId: 7 });
check(TP.touch.mx === 0 && TP.touch.stickId === null, 'joystick release resets input');

// keyboard
const keydown = code => winListeners.keydown.forEach(f => f({ code, repeat: false, preventDefault() {} }));
const keyup = code => winListeners.keyup.forEach(f => f({ code, preventDefault() {} }));
keydown('ArrowUp'); frames(40); check(Math.sin(c0.ang) < -0.8, 'keyboard ArrowUp steers car up'); keyup('ArrowUp');

// pause / resume
E('pauseBtn').click();
const clk = TP.G.clock; frames(60);
check(!hidden('pauseScreen') && TP.G.clock === clk, 'pause freezes the clock');
E('resumeBtn').click(); frames(5);
check(hidden('pauseScreen') && TP.G.clock < clk, 'resume continues');

// play the rest of the match on autopilot
TP.G.autopilot = true;
let goals = 0, lastTotal = 0, sawGoalState = false, sawTimeup = false, kickoffsAfterGoal = 0, maxFrames = 60 * 200;
let prevState = TP.G.state;
for (let i = 0; i < maxFrames && TP.G.state !== 'over'; i++) {
  frames(1);
  const st = TP.G.state;
  if (st === 'goal') sawGoalState = true;
  if (st === 'timeup') sawTimeup = true;
  if (prevState === 'goal' && st === 'countdown') kickoffsAfterGoal++;
  prevState = st;
  const total = TP.G.score[0] + TP.G.score[1];
  if (total !== lastTotal) { goals++; lastTotal = total; }
  if (!finiteState()) { check(false, 'state became non-finite'); break; }
}
console.log(`match: score YOU ${TP.G.score[0]} - ${TP.G.score[1]} CPU, goals=${goals}, kickoffs after goals=${kickoffsAfterGoal}`);
check(errors.length === 0, 'no frame errors during match');
check(goals > 0 && sawGoalState, 'goals were scored and counted');
check(E('sYou').textContent === String(TP.G.score[0]) && E('sCpu').textContent === String(TP.G.score[1]), 'scoreboard DOM matches score');
check(kickoffsAfterGoal > 0, 'kickoff countdown after a goal');
check(sawTimeup || TP.G.clock <= 0, 'timer expired');
check(E('timer').textContent === '0:00', 'timer shows 0:00');
check(TP.G.state === 'over' && !hidden('result'), 'result screen shown');
const expect = TP.G.score[0] > TP.G.score[1] ? 'VICTORY' : TP.G.score[0] < TP.G.score[1] ? 'DEFEAT' : 'DRAW';
check(E('resTitle').textContent === expect, 'result title ' + E('resTitle').textContent);
check(E('resYou').textContent === String(TP.G.score[0]) && /Goals/.test(E('resStats').innerHTML), 'result score + stats filled');
check(hidden('controls'), 'touch controls hidden on result');
console.log('stats YOU', JSON.stringify(TP.cars[0].stats), '\nstats CPU', JSON.stringify(TP.cars[1].stats));

// play again
E('againBtn').click();
check(TP.G.state === 'countdown' && TP.G.score[0] === 0 && TP.G.score[1] === 0 && hidden('result'), 'PLAY AGAIN restarts at 0-0');
check(E('sYou').textContent === '0' && E('timer').textContent === '1:00', 'HUD reset for new match');
frames(300);
check(TP.G.state === 'play' && errors.length === 0, 'second match plays');

// AI-vs-AI balance sample at each difficulty (player on autopilot = Ace driver)
for (const diff of ['rookie', 'pro', 'ace']) {
  E('pauseBtn').click(); E('quitBtn').click();
  check(!hidden('menu') && TP.G.mode === 'demo', 'quit returns to menu');
  E({ rookie: 'dRookie', pro: 'dPro', ace: 'dAce' }[diff]).click(); E('t3').click(); E('playBtn').click();
  TP.G.autopilot = true;
  let n = 0; while (TP.G.state !== 'over' && n++ < 60 * 400) frames(1);
  console.log(`  3-min autopilot(Ace) vs CPU ${diff}: ${TP.G.score[0]}-${TP.G.score[1]} (touches ${TP.cars[0].stats.touches}/${TP.cars[1].stats.touches})`);
  check(TP.G.state === 'over' && errors.length === 0, `full 3-min match vs ${diff} completes`);
}
E('menuBtn').click();
check(!hidden('menu'), 'MENU from result returns to menu');

// portrait / resize to other phone sizes
for (const [w, h] of [[667, 375], [932, 430], [568, 320]]) {
  window.innerWidth = w; window.innerHeight = h;
  winListeners.resize.forEach(f => f());
  frames(5);
  const fl = v.ox - d.GD * v.s, fr = v.ox + (d.FW + d.GD) * v.s, fb = v.oy + d.FH * v.s;
  check(fl >= 0 && fr <= w && fb <= h && errors.length === 0, `resize ${w}x${h}: field fits, no errors`);
}

console.log(failures ? `\n${failures} FAILURE(S)` : '\nALL CHECKS PASSED');
process.exit(failures ? 1 : 0);
