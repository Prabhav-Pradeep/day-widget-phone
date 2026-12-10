'use strict';
/* ======================================================================
   Core: storage bridge, helpers, state, defaults, XP, alerts.
   Every other script uses the globals declared here.
   ====================================================================== */
const api = window.widget || {
  load: async () => { try { return JSON.parse(localStorage.getItem('day-widget') || 'null'); } catch { return null; } },
  save: async (d) => { try { localStorage.setItem('day-widget', JSON.stringify(d)); } catch {} },
  // Phone / browser: download the file instead of writing to Downloads
  exportData: async (d) => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(d, null, 2)], { type: 'application/json' }));
    a.download = `day-widget-export-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    return a.download;
  },
  getSize: async () => ({ width: innerWidth, height: innerHeight }),
  resizeTo: () => {}, hide: () => {}, show: () => {}, attention: () => {},
  getLogin: async () => false, setLogin: async (on) => on,
  relaunch: () => location.reload(),
  shutdown: async () => false, cancelShutdown: async () => false,
  onCommand: () => {},
};

/* ---------------- helpers ---------------- */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const pad = (n) => String(n).padStart(2, '0');
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const dateKey = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parseKey = (k) => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); };
const addDays = (k, n) => { const d = parseKey(k); d.setDate(d.getDate() + n); return dateKey(d); };
const dayDiff = (a, b) => Math.round((parseKey(b) - parseKey(a)) / 86400000); // b - a in days
const toMin = (t) => { if (!t) return null; const [h, m] = t.split(':').map(Number); return h * 60 + m; };
const fromMin = (m) => { m = ((Math.round(m) % 1440) + 1440) % 1440; return `${pad(Math.floor(m / 60))}:${pad(m % 60)}`; };
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const nowMin = () => { const n = new Date(); return n.getHours() * 60 + n.getMinutes() + n.getSeconds() / 60; };
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const hhmm = (d = new Date()) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;

// Is minute-of-day `m` inside a window that may wrap past midnight?
function inWindow(m, from, to) {
  const a = toMin(from), b = toMin(to);
  return a <= b ? m >= a && m < b : m >= a || m < b;
}

const ICON = {
  check: '<svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
  edit: '<svg viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16v4z"/><path d="M13.5 6.5l4 4"/></svg>',
  del: '<svg viewBox="0 0 24 24"><path d="M4 7h16"/><path d="M10 11v6M14 11v6"/><path d="M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12"/><path d="M9 7V4h6v3"/></svg>',
  repeat: '<svg viewBox="0 0 24 24"><path d="M17 2l4 4-4 4"/><path d="M3 11V9a3 3 0 0 1 3-3h15"/><path d="M7 22l-4-4 4-4"/><path d="M21 13v2a3 3 0 0 1-3 3H3"/></svg>',
  chevron: '<svg viewBox="0 0 24 24"><path d="M9 6l6 6-6 6"/></svg>',
  clock: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
  play: '<svg viewBox="0 0 24 24"><path d="M8 5.5v13l10-6.5z"/></svg>',
  sun: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>',
  moon: '<svg viewBox="0 0 24 24"><path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/></svg>',
  shield: '<svg viewBox="0 0 24 24"><path d="M12 3l8 3v6c0 4.5-3.4 8.3-8 9-4.6-.7-8-4.5-8-9V6z"/></svg>',
  code: '<svg viewBox="0 0 24 24"><path d="M8 7l-5 5 5 5M16 7l5 5-5 5"/></svg>',
};

const ACCENTS = ['#f2c48d', '#9fd3ff', '#b69cff', '#8fe3c4', '#ffadc4', '#e9e6df'];
// Validated categorical order for the dark glass surface (see dataviz palette)
const PROJECT_COLORS = ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#0aac23', '#9887ef', '#eb6263'];
const GOOD = '#0aac23', BAD = '#eb6263';

const DEFAULT_SETTINGS = {
  dayStart: '07:30', dayEnd: '23:00', clock24: false,
  alpha: 0.9, accent: '#b69cff', glass: 'tinted', showDone: false,
  focusLen: 50, breakLen: 10, leisureBase: 30, leisureRate: 3,
  notify: true, sound: true, pop: true, shutdown: false,
  danger: [
    { id: 'night', from: '22:30', to: '02:00', label: 'Night, in bed',
      plan: 'Phone charges outside the room. Urge in bed? Get up, leave the room, hit SOS. Never negotiate lying down.' },
    { id: 'morning', from: '07:30', to: '10:30', label: 'Morning, home alone',
      plan: 'Feet on the floor right away. Out of the bedroom, door open. Brush, then straight to the desk for DSA.' },
  ],
};

const DEFAULT_PROJECTS = [
  { id: 'dsa', name: 'DSA', color: PROJECT_COLORS[0], goalH: 10, unit: 'problems' },
  { id: 'hack', name: 'Hackathon', color: PROJECT_COLORS[1], goalH: 10, unit: 'features' },
  { id: 'chess', name: 'Chess engine', color: PROJECT_COLORS[2], goalH: 7, unit: 'commits' },
  { id: 'btc', name: 'Bitcoin', color: PROJECT_COLORS[3], goalH: 5, unit: 'chapters' },
];

const DEFAULT_PLANS = [
  { if: 'I feel an urge in bed', then: 'I get up right away, go to the kitchen, drink a glass of water and open SOS.' },
  { if: 'I wake up', then: 'Feet on the floor within 60 seconds. The phone stays on the charger outside my room.' },
  { if: 'my parents leave for office', then: 'I go to my desk with the door open and start the first DSA problem.' },
  { if: 'I catch myself searching or "ranking"', then: 'that IS the compulsion. Close the tab, stand up, open SOS.' },
  { if: 'I want to watch a movie', then: 'I start Fun time from my bank so a timer is running.' },
  { if: 'I slip', then: 'I log it in 30 seconds, shower, and start a 10-minute focus. One slip is not a lost day.' },
];

const DEFAULT_SWAPS = [
  'Leave the room. Go where people are',
  'Cold water on face and wrists for 30 s',
  '20 push-ups or squats',
  'A 10-minute walk outside',
  'Shower',
  'Solve one chess puzzle',
  'Text or call a friend',
];

// The default day. Your DSA block sits on top of the riskiest window (parents just left).
const DEFAULT_DAY = [
  { title: 'Breakfast, not in the bedroom', start: '08:00', end: '08:25', project: null, step: 'Walk to the kitchen' },
  { title: 'DSA: today\'s plan item', start: '08:30', end: '10:00', project: 'dsa', step: 'Open the practice file for today' },
  { title: 'Sunlight + walk break', start: '10:00', end: '10:15', project: null, step: 'Shoes on, step outside' },
  { title: 'Hackathon deep work', start: '10:15', end: '12:15', project: 'hack', step: 'Open the repo and read yesterday\'s last note' },
  { title: 'Lunch', start: '13:00', end: '13:40', project: null, step: '' },
  { title: 'Chess engine', start: '13:45', end: '15:15', project: 'chess', step: 'Run the engine once and pick one bug or feature' },
  { title: 'Bitcoin learning / project', start: '15:30', end: '16:30', project: 'btc', step: 'Open the book or repo at the bookmark' },
  { title: 'Exercise', start: '16:45', end: '17:30', project: null, step: 'Put on gym clothes' },
  { title: 'Flex block: hackathon or DSA redos', start: '17:45', end: '19:00', project: 'hack', step: 'Pick from the parking lot' },
];

const LAUNCH_STEPS = [
  { id: 'up', text: 'Feet on the floor. Out of bed, phone stays put' },
  { id: 'brush', text: 'Brush teeth + wash face' },
  { id: 'water', text: 'Bathroom + 500 ml water' },
  { id: 'light', text: 'Curtains open / 5 min of daylight' },
  { id: 'dress', text: 'Real clothes on, no pyjamas' },
  { id: 'desk', text: 'Leave the bedroom. Sit at the desk, door open' },
];
const WIND_STEPS = [
  { id: 'plan', text: 'Write tomorrow\'s first task (below)' },
  { id: 'phone', text: 'Phone charging OUTSIDE the bedroom' },
  { id: 'brush', text: 'Brush teeth' },
  { id: 'screens', text: 'Laptop closed by lights-out' },
  { id: 'light', text: 'Lights out at your time. If you can\'t sleep in 20 min, get up and read, not in bed' },
];

/* ---------------- DSA curriculum ---------------- */
// December (from the DSA tutoring session): one item per calendar day; a missed day slides everything down.
// January onwards (cf/notes/plan.md): internship pace, about 5-6 h a week. One item per study
// session, never two in a day, tracked against a weekly session target instead of dates.
const DSA_SOURCE = 'C:\\Users\\Prabhav Pradeep\\Downloads\\cf\\practice\\README.md';
const DSA_PLAN_SOURCE = 'C:\\Users\\Prabhav Pradeep\\Downloads\\cf\\notes\\plan.md';
const DSA_WEEKLY_SESSIONS = 5;
const DSA_DEC = [
  { text: 'Graph lesson 1: storing a graph', files: 'notes/graphs_lesson1.md, dec10/g1_build_graph.cpp', probs: [] },
  { text: 'Graph lesson 2: BFS', files: 'notes/graphs_lesson2.md, graphs/01_g2_bfs.cpp', probs: [] },
  { text: 'Graph lesson 3: DFS', files: 'notes/graphs_lesson3.md, graphs/02_g3_dfs.cpp', probs: [], check: true },
  { text: 'Graph lesson 4: components, cycles, grids', files: 'notes/graphs_lesson4.md, graphs/03_g4_components.cpp', probs: [] },
  { text: 'LC 1971, 997, 841 · redo 113 + 124', files: 'graphs/04, 05, 06', probs: [1971, 997, 841] },
  { text: 'Tree recall round (98, 110, 1026, 701, 662, 106), then LC 200', files: 'graphs/07_p200_islands.cpp', probs: [200] },
  { text: 'LC 547 · redo 105', files: 'graphs/08', probs: [547] },
  { text: 'LC 133', files: 'graphs/09', probs: [133] },
  { text: 'LC 785 · first unrated virtual contest (~90 min)', files: 'graphs/10', probs: [785] },
  { text: 'Graph lesson 5: topological sort · LC 207', files: 'notes/graphs_lesson5_topo.md, graphs/11', probs: [207], check: true },
  { text: 'LC 210 · 450', files: 'graphs/12, trees/01', probs: [210, 450] },
  { text: 'Buffer / catch-up · redos due', files: '', probs: [] },
  { text: 'Heaps lesson · LC 1046', files: 'notes/heaps_lesson.md, heaps/01, 02', probs: [1046] },
  { text: 'LC 703 · 215', files: 'heaps/03, 04', probs: [703, 215] },
  { text: 'LC 347 · 973', files: 'heaps/05, 06', probs: [347, 973] },
  { text: 'Stack + prefix-sum lesson · LC 496', files: 'notes/stack_prefix_lesson.md, stack_prefix/01, 02', probs: [496] },
  { text: 'LC 739 · 560', files: 'stack_prefix/03, 04', probs: [739, 560], check: true },
  { text: 'Graph recall: 200, 207, 785 from a blank file', files: '', probs: [] },
  { text: 'Buffer / catch-up · redos due', files: '', probs: [] },
  { text: 'Tree recall round 2: 6 random tree problems', files: '', probs: [] },
  { text: 'All 7 lesson MCQ sets again from blank · rest', files: '', probs: [] },
];
const DSA_JAN = [
  // Shortest paths
  { text: 'Shortest paths lesson: Dijkstra (why BFS breaks with weights, min-heap of {dist, node}) · LC 743', probs: [743] },
  { text: 'LC 1631: Dijkstra on a grid (the edge weight is the height difference)', probs: [1631] },
  // DSU
  { text: 'DSU lesson: union-find with path compression + union by size · LC 684', probs: [684] },
  { text: 'LC 1319: count components with DSU, compare with your DFS version', probs: [1319] },
  { text: 'Graph recall round: 3 random graph problems from December, from a blank file', probs: [], check: true },
  // Backtracking
  { text: 'Backtracking lesson: choose → explore → un-choose · LC 78 (subsets)', probs: [78] },
  { text: 'LC 46: permutations (track used[])', probs: [46] },
  { text: 'LC 39: combination sum (reuse allowed, start index)', probs: [39] },
  { text: 'LC 79: word search (grid DFS + backtracking)', probs: [79], check: true },
  { text: 'Buffer · redos due · write cards for anything missing', probs: [] },
  { text: 'Tree recall round 3 (1-month gap): 6 random from the 23 tree problems', probs: [] },
  // DP kicks off (runs Jan-Feb): "ask the children, combine" + memory, like trees
  { text: 'DP lesson: recursion → memo → table · LC 70 (climbing stairs) + 198 (house robber)', probs: [70, 198] },
  { text: 'LC 322: coin change (min over choices)', probs: [322], check: true },
  { text: 'LC 300: longest increasing subsequence (O(n²) first)', probs: [300] },
  { text: 'Buffer · redos due', probs: [] },
  { text: 'LC 1143: longest common subsequence (2-D state)', probs: [1143] },
  { text: 'LC 62 + 64: grid paths and min path sum', probs: [62, 64] },
  { text: 'LC 416: partition equal subset sum (0/1 knapsack)', probs: [416], check: true },
  { text: 'LC 72: edit distance', probs: [72] },
  { text: 'DP recall: 322, 300, 1143 from a blank file', probs: [] },
];
const DSA_PLAN = [
  ...DSA_DEC.map((x) => ({ ...x, phase: 'dec' })),
  ...DSA_JAN.map((x) => ({ files: '', ...x, phase: 'jan' })),
];
const DSA_DEC_LEN = DSA_DEC.length;
const WEEKLY_CHECK = [
  '5+ active days this week',
  'A card for every problem',
  'Redos done on schedule',
  'Most redos passed',
  'Traced one input by hand before each submit',
];

/* ---------------- state ---------------- */
function freshState() {
  return {
    version: 2,
    tasks: [], reminders: [],
    settings: structuredClone(DEFAULT_SETTINGS),
    projects: structuredClone(DEFAULT_PROJECTS),
    plans: structuredClone(DEFAULT_PLANS),
    swaps: DEFAULT_SWAPS.slice(),
    sessions: [], urges: [], days: {}, inbox: [],
    xp: 0, timer: null,
    dsa: { start: '2026-12-11', done: [], redos: [], checks: {} },
    meta: { installed: dateKey() },
  };
}
let state = freshState();
let today = dateKey();
const glassMode = new URLSearchParams(location.search).get('glass') || 'tinted';

function seedDayPlan() {
  const now = Date.now();
  DEFAULT_DAY.forEach((d, i) => state.tasks.push({
    id: uid(), title: d.title, start: d.start, end: d.end, dur: spanOf(d), daily: true, date: today,
    doneOn: null, created: now + i, project: d.project, step: d.step,
  }));
}

function migrate(saved) {
  const s = freshState();
  if (!saved || typeof saved !== 'object') { state = s; seedDayPlan(); return; }
  const v1 = !saved.version;
  state = {
    ...s, ...saved,
    tasks: Array.isArray(saved.tasks) ? saved.tasks : [],
    reminders: Array.isArray(saved.reminders) ? saved.reminders : [],
    settings: { ...s.settings, ...(saved.settings || {}) },
    dsa: { ...s.dsa, ...(saved.dsa || {}) },
    meta: { ...s.meta, ...(saved.meta || {}) },
    version: 2,
  };
  for (const k of ['projects', 'plans', 'swaps', 'sessions', 'urges', 'inbox']) if (!Array.isArray(state[k])) state[k] = s[k];
  if (!state.days || typeof state.days !== 'object') state.days = {};
  if (v1) {
    // v1 defaulted to 07:00-23:00; move to the new defaults unless changed by hand
    if (saved.settings?.dayStart === '07:00') state.settings.dayStart = DEFAULT_SETTINGS.dayStart;
    if (!state.tasks.length) seedDayPlan();
  }
}

/* ---------------- formatting ---------------- */
function fmtTime(t) {
  if (!t) return '';
  const m = toMin(t), h = Math.floor(m / 60), mm = m % 60;
  if (state.settings.clock24) return `${pad(h)}:${pad(mm)}`;
  return `${h % 12 || 12}:${pad(mm)} ${h < 12 ? 'AM' : 'PM'}`;
}
function fmtDur(m) {
  m = Math.round(m);
  if (!m || m <= 0) return '';
  const h = Math.floor(m / 60), r = m % 60;
  return h ? (r ? `${h}h ${r}m` : `${h}h`) : `${r}m`;
}
const fmtH = (m) => (m / 60).toFixed(m >= 600 ? 0 : 1) + 'h';
function spanOf(t) {
  const s = toMin(t.start), e = toMin(t.end);
  if (s != null && e != null) { let d = e - s; if (d <= 0) d += 1440; return d; }
  return t.dur || 0;
}
function endOf(t) {
  const s = toMin(t.start);
  if (s == null) return null;
  const d = spanOf(t);
  return d ? s + d : null;
}
const project = (id) => state.projects.find((p) => p.id === id);

/* ---------------- day records ---------------- */
// The "app day" rolls over at 4 AM, so 1 AM still belongs to the evening before.
function appDayKey(d = new Date()) {
  const x = new Date(d); if (x.getHours() < 4) x.setDate(x.getDate() - 1);
  return dateKey(x);
}
function dayRec(k = today) {
  if (!state.days[k]) state.days[k] = { launch: {}, wind: {}, counters: {} };
  const r = state.days[k];
  r.launch ||= {}; r.wind ||= {}; r.counters ||= {};
  return r;
}

/* ---------------- metrics shared across tabs ---------------- */
function sessionsOn(k, kind = 'focus') {
  const a = parseKey(k).getTime(), b = a + 86400000;
  return state.sessions.filter((s) => s.kind === kind && s.start >= a && s.start < b);
}
const minsOn = (k, kind = 'focus', proj) =>
  sessionsOn(k, kind).filter((s) => !proj || s.project === proj).reduce((n, s) => n + s.mins, 0);

function liveFocusMins() {
  const t = state.timer;
  if (!t || t.mode !== 'focus' || !t.segStart) return 0;
  return t.running ? (Date.now() - t.segStart) / 60000 : 0;
}
function funBank() {
  const s = state.settings;
  const earned = Math.floor((minsOn(today) + (state.timer?.accum || 0) * (state.timer?.mode === 'focus') + liveFocusMins()) / Math.max(1, s.leisureRate));
  const spent = minsOn(today, 'leisure') + (state.timer?.mode === 'leisure' ? (state.timer.accum || 0) + (state.timer.running ? (Date.now() - state.timer.segStart) / 60000 : 0) : 0);
  return Math.round(s.leisureBase + earned - spent);
}

function lapseDays() {
  const set = new Set();
  state.urges.filter((u) => u.outcome === 'lapsed').forEach((u) => set.add(appDayKey(new Date(u.t))));
  return set;
}
function streaks() {
  const lapses = lapseDays();
  const start = state.meta.installed;
  const cur = appDayKey();
  let current = 0, best = 0, run = 0;
  for (let k = start; k <= cur; k = addDays(k, 1)) {
    if (lapses.has(k)) { run = 0; } else { run++; best = Math.max(best, run); }
  }
  current = run;
  let clean30 = 0, tracked30 = 0;
  for (let i = 0; i < 30; i++) {
    const k = addDays(cur, -i);
    if (k < start) break;
    tracked30++;
    if (!lapses.has(k)) clean30++;
  }
  return { current, best, clean30, tracked30, lapses };
}

/* ---------------- XP ---------------- */
const levelOf = (xp) => Math.floor(Math.sqrt(xp / 60)) + 1;
const xpFor = (lvl) => 60 * (lvl - 1) ** 2;
function addXP(n, why) {
  if (!n) return;
  const before = levelOf(state.xp);
  state.xp = Math.max(0, state.xp + Math.round(n));
  const after = levelOf(state.xp);
  floatXP(`+${Math.round(n)} XP${why ? ' · ' + why : ''}`);
  if (after > before) { chime('level'); setTimeout(() => toast(`Level ${after}! Keep stacking days.`), 900); }
  renderLevel();
}
function renderLevel() {
  const l = levelOf(state.xp);
  $('#lvlChip').textContent = `Lv ${l}`;
}
function floatXP(text) {
  const el = document.createElement('div');
  el.className = 'xp-float';
  el.textContent = text;
  $('#panel').appendChild(el);
  setTimeout(() => el.remove(), 1600);
}

/* ---------------- sound ---------------- */
let actx = null;
function chime(kind = 'soft') {
  if (!state.settings.sound) return;
  try {
    actx ||= new AudioContext();
    const seqs = {
      soft: [[660, 0], [880, 0.14]],
      done: [[523, 0], [659, 0.12], [784, 0.24], [1047, 0.36]],
      alarm: [[880, 0], [660, 0.18], [880, 0.36], [660, 0.54]],
      level: [[523, 0], [784, 0.1], [1047, 0.2], [1319, 0.32]],
      calm: [[392, 0], [523, 0.3]],
    };
    const t0 = actx.currentTime + 0.02;
    for (const [f, dt] of seqs[kind] || seqs.soft) {
      const o = actx.createOscillator(), g = actx.createGain();
      o.type = 'sine'; o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t0 + dt);
      g.gain.exponentialRampToValueAtTime(0.22, t0 + dt + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dt + 0.5);
      o.connect(g).connect(actx.destination);
      o.start(t0 + dt); o.stop(t0 + dt + 0.55);
    }
  } catch {}
}

/* ---------------- notifications ---------------- */
function notify(title, body, onClick) {
  if (!state.settings.notify || typeof Notification === 'undefined') return;
  // Phones only allow notifications through the service worker
  if (!window.widget) {
    if (Notification.permission === 'granted' && navigator.serviceWorker) {
      navigator.serviceWorker.ready.then((r) => r.showNotification(title, { body, icon: 'assets/icon.png', tag: title })).catch(() => {});
    }
    return;
  }
  try {
    const n = new Notification(title, { body, silent: true });
    n.onclick = () => { api.show(); onClick && onClick(); };
  } catch {}
}

/* ---------------- toast ---------------- */
let toastTimer = null, toastFn = null;
function toast(msg, label, fn) {
  const el = $('#toast');
  el.querySelector('span').textContent = msg;
  const b = $('#undoBtn');
  if (typeof label === 'function') { fn = label; label = 'Undo'; }
  toastFn = fn || null;
  b.textContent = label || 'Undo';
  b.hidden = !fn;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.classList.remove('show'); toastFn = null; }, fn ? 6000 : 3500);
}

/* ---------------- alarm overlay ---------------- */
// buttons: [{label, cls, fn}]
let alarmTick = null;
function alarm(title, text, buttons, { attention = false, overrunFrom = null } = {}) {
  $('#alarmTitle').textContent = title;
  const textEl = $('#alarmText');
  textEl.innerHTML = text;
  const box = $('#alarmBtns');
  box.innerHTML = '';
  buttons.forEach((b) => {
    const el = document.createElement('button');
    el.className = b.cls || 'solid-btn';
    el.textContent = b.label;
    el.addEventListener('click', () => { closeAlarm(); b.fn && b.fn(); });
    box.appendChild(el);
  });
  const a = $('#alarm');
  a.classList.add('open'); a.setAttribute('aria-hidden', 'false');
  clearInterval(alarmTick);
  if (overrunFrom) {
    // Count up how long the alarm has been ignored, re-chime every minute
    let last = 0;
    const base = text;
    alarmTick = setInterval(() => {
      const over = Math.floor((Date.now() - overrunFrom) / 60000);
      textEl.innerHTML = base + (over ? `<div class="overrun">Over by ${over} min</div>` : '');
      if (over > last) { last = over; chime('alarm'); if (attention && state.settings.pop) api.attention(true); }
    }, 1000);
  }
  if (attention && state.settings.pop) api.attention(true);
}
function closeAlarm() {
  clearInterval(alarmTick);
  $('#alarm').classList.remove('open');
  $('#alarm').setAttribute('aria-hidden', 'true');
  api.attention(false);
}

/* ---------------- sheets ---------------- */
function openSheet(id) {
  const el = document.getElementById(id);
  el.classList.add('open'); el.setAttribute('aria-hidden', 'false');
}
function closeSheet(id) {
  const el = document.getElementById(id);
  el.classList.remove('open'); el.setAttribute('aria-hidden', 'true');
}

/* ---------------- persistence ---------------- */
function normalize() {
  today = dateKey();
  state.tasks = state.tasks.filter((t) => t.daily || !(t.doneOn && t.doneOn < today));
  state.reminders = state.reminders.filter((r) => r.date >= today);
  state.inbox = state.inbox.filter((i) => !i.done || Date.now() - i.done < 7 * 86400000);
}
let renderers = [];
function render() { renderers.forEach((fn) => fn()); }
function save() { api.save(state); if (typeof syncSoon === 'function') syncSoon(); }
function commit() { normalize(); save(); render(); }
