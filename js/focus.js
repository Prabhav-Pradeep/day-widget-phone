'use strict';
/* ======================================================================
   Focus timer, breaks, fun-time bank, distraction parking lot.
   The timer is stored as timestamps, so it survives restarts and sleep.
   ====================================================================== */

const PRESETS = { focus: [25, 50, 90], break: [5, 10, 15], leisure: [15, 30, 45] };
const fui = { mode: 'focus', mins: null, project: null, taskId: '' };

function fmtClock(min) {
  const s = Math.max(0, Math.round(min * 60));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
  return h ? `${h}:${pad(m)}:${pad(r)}` : `${pad(m)}:${pad(r)}`;
}
function timerElapsed(t = state.timer) {
  if (!t) return 0;
  return (t.accum || 0) + (t.running ? (Date.now() - t.segStart) / 60000 : 0);
}
function timerLeft(t = state.timer) { return t ? t.total - timerElapsed(t) : 0; }

function startFocus({ mode = 'focus', project: pid = null, taskId = '', step = '', mins } = {}) {
  if (state.timer) finishTimer(true);
  closeAlarm();
  const s = state.settings;
  if (mode === 'leisure') {
    const bank = funBank();
    mins = mins || clamp(bank, 5, 45);
    if (bank <= 0) toast('Fun bank is empty. This goes on the record as overdraft.');
  }
  mins = mins || (mode === 'focus' ? s.focusLen : s.breakLen);
  const now = Date.now();
  state.timer = { mode, total: mins, accum: 0, segStart: now, startedAt: now, running: true, project: pid, taskId, step };
  fui.mode = mode;
  chime('calm');
  switchTab('focus');
  commit();
}

function pauseTimer() {
  const t = state.timer; if (!t) return;
  if (t.running) { t.accum = timerElapsed(t); t.running = false; }
  else { t.segStart = Date.now(); t.running = true; }
  commit();
}

// Ends the current timer and logs it. early=true means the user stopped it.
function finishTimer(early = false) {
  const t = state.timer; if (!t) return;
  const mins = Math.round(Math.min(t.total, timerElapsed(t)));
  state.timer = null;
  const task = state.tasks.find((x) => x.id === t.taskId);
  if (mins >= 1) {
    state.sessions.push({
      id: uid(), kind: t.mode, project: t.mode === 'focus' ? t.project : null, taskId: t.taskId || '',
      title: task?.title || '', start: t.startedAt, end: Date.now(), mins, early,
    });
    if (t.mode === 'focus') addXP(mins, 'focus');
  }
  commit();
  if (early) return;

  const s = state.settings;
  const p = project(t.project);
  if (t.mode === 'focus') {
    chime('done');
    const earned = Math.floor(mins / Math.max(1, s.leisureRate));
    notify('Focus session done', `${mins} min${p ? ' on ' + p.name : ''}. +${earned} min fun time earned.`);
    alarm('Session done', `<b>${mins} min</b>${p ? ' on ' + esc(p.name) : ''}. You earned <b>${earned} min</b> of fun time.<br>Stand up, water, look out a window.`, [
      { label: `Start ${s.breakLen}-min break`, fn: () => startFocus({ mode: 'break', project: t.project, taskId: t.taskId }) },
      { label: 'Keep going +25', cls: 'text-btn', fn: () => startFocus({ mode: 'focus', project: t.project, taskId: t.taskId, step: t.step, mins: 25 }) },
      { label: 'Done for now', cls: 'text-btn' },
    ]);
  } else {
    chime('alarm');
    const isFun = t.mode === 'leisure';
    const back = p ? `Back to <b>${esc(p.name)}</b>.` : 'Back to the plan.';
    const nxt = currentTask() || nextTask();
    notify(isFun ? 'Fun time is over' : 'Break is over', isFun ? 'Pause the movie. The next block is waiting.' : 'Back to it.');
    alarm(isFun ? 'Fun time is over' : 'Break is over',
      `${isFun ? 'Pause it <b>now</b>, mid-scene is fine. ' : ''}${back}${nxt ? `<div class="faint small">Next up: ${esc(nxt.title)}</div>` : ''}`, [
        { label: 'Start focus', fn: () => startFocus({ mode: 'focus', project: t.project || nxt?.project || null, taskId: t.taskId || nxt?.id || '', step: nxt?.step || t.step }) },
        { label: '2 more minutes', cls: 'text-btn', fn: () => startFocus({ mode: t.mode, project: t.project, taskId: t.taskId, mins: 2 }) },
      ], { attention: true, overrunFrom: Date.now() });
  }
}

function tickTimer() {
  const t = state.timer;
  if (t && t.running && timerLeft(t) <= 0) finishTimer(false);
}

/* ---------------- render ---------------- */
function renderFocusClock() {
  const t = state.timer;
  const mode = t ? t.mode : fui.mode;
  const total = t ? t.total : fui.mins || 1;
  const left = t ? timerLeft(t) : fui.mins || 0;
  $('#fTime').textContent = fmtClock(left);
  const fg = $('#ringFg');
  const C = 2 * Math.PI * 88;
  fg.style.strokeDasharray = C;
  fg.style.strokeDashoffset = C * (1 - clamp(left / total, 0, 1));
  fg.dataset.mode = mode;
  const p = project(t ? t.project : fui.project);
  $('#fLabel').textContent = t
    ? (t.running ? (mode === 'focus' ? (p?.name || 'Focus') : mode === 'break' ? 'Break' : 'Fun time') : 'Paused')
    : mode === 'leisure' ? `${funBank()} min in your fun bank` : 'Ready';
}

function renderFocus() {
  const t = state.timer;
  const s = state.settings;
  const mode = t ? t.mode : fui.mode;
  $$('#fMode button').forEach((b) => { b.classList.toggle('on', b.dataset.mode === mode); b.disabled = !!t; });

  const presets = PRESETS[mode].slice();
  const def = mode === 'focus' ? s.focusLen : mode === 'break' ? s.breakLen : clamp(funBank(), 5, 45);
  if (!presets.includes(def) && mode !== 'leisure') presets.splice(1, 0, def);
  if (fui.mins == null || !t && !presets.includes(fui.mins) && fui.mins !== def) fui.mins = def;
  $('#fPresets').innerHTML = t ? '' : presets.sort((a, b) => a - b).map((m) =>
    `<button class="chip${m === fui.mins ? ' on' : ''}" data-m="${m}">${fmtDur(m)}</button>`).join('');

  renderFocusClock();

  $('#fSetup').hidden = !!t || mode !== 'focus';
  if (!t && mode === 'focus') {
    $('#fProject').innerHTML = [{ id: null, name: 'Any', color: 'transparent' }, ...state.projects].map((x) =>
      `<button class="chip pchip${(x.id ?? null) === fui.project ? ' on' : ''}" data-p="${x.id ?? ''}" style="--pc:${x.color}">${esc(x.name)}</button>`).join('');
    const open = state.tasks.filter((x) => x.doneOn !== today && (!fui.project || x.project === fui.project)).sort(byTime);
    const sel = $('#fTask');
    const cur = fui.taskId;
    sel.innerHTML = `<option value="">Nothing specific</option>` + open.map((x) => `<option value="${x.id}">${esc(x.title)}</option>`).join('');
    sel.value = open.some((x) => x.id === cur) ? cur : '';
  }
  const stepEl = $('#fStepShow');
  stepEl.hidden = !(t && t.step);
  if (t && t.step) stepEl.innerHTML = `<span class="faint">First step</span> ${esc(t.step)}`;

  $('#fStart').hidden = !!t;
  $('#fStart').textContent = mode === 'focus' ? 'Start focus' : mode === 'break' ? 'Start break' : 'Start fun time';
  $('#fPause').hidden = $('#fPlus').hidden = $('#fStop').hidden = !t;
  if (t) $('#fPause').textContent = t.running ? 'Pause' : 'Resume';
  if (t) $('#fStop').textContent = mode === 'focus' ? 'Finish' : 'End now';

  renderFocusStats();
  renderInbox();
}

function renderFocusStats() {
  const rows = state.projects.map((p) => ({ p, m: minsOn(today, 'focus', p.id) + (state.timer?.mode === 'focus' && state.timer.project === p.id ? timerElapsed() : 0) }));
  const other = minsOn(today, 'focus') - rows.reduce((n, r) => n + minsOn(today, 'focus', r.p.id), 0) + (state.timer?.mode === 'focus' && !state.timer.project ? timerElapsed() : 0);
  const total = rows.reduce((n, r) => n + r.m, 0) + other;
  const max = Math.max(60, ...rows.map((r) => r.m), other);
  const count = sessionsOn(today).length;
  const bank = funBank();
  $('#fStats').innerHTML = `
    <div class="stat-row">
      <div class="stat"><div class="stat-n">${fmtDur(total) || '0m'}</div><div class="stat-l">focused today</div></div>
      <div class="stat"><div class="stat-n">${count}</div><div class="stat-l">sessions</div></div>
      <div class="stat"><div class="stat-n${bank < 0 ? ' neg' : ''}">${bank}m</div><div class="stat-l">fun bank</div></div>
    </div>
    <div class="pbars">
      ${rows.map(({ p, m }) => `
        <div class="pbar" title="${esc(p.name)}: ${fmtDur(m) || '0m'} today">
          <span class="pbar-name">${esc(p.name)}</span>
          <span class="pbar-track"><span class="pbar-fill" style="width:${(m / max) * 100}%;background:${p.color}"></span></span>
          <span class="pbar-v">${fmtDur(m) || '–'}</span>
        </div>`).join('')}
    </div>
    <p class="faint small">Every ${state.settings.leisureRate} min of focus earns 1 min of fun time, on top of ${state.settings.leisureBase} free minutes a day.</p>`;
}

$('#fMode').addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b || state.timer) return;
  fui.mode = b.dataset.mode; fui.mins = null; renderFocus();
});
$('#fPresets').addEventListener('click', (e) => {
  const c = e.target.closest('.chip'); if (!c) return;
  fui.mins = +c.dataset.m; renderFocus();
});
$('#fProject').addEventListener('click', (e) => {
  const c = e.target.closest('.chip'); if (!c) return;
  fui.project = c.dataset.p || null; fui.taskId = ''; renderFocus();
});
$('#fTask').addEventListener('change', (e) => {
  fui.taskId = e.target.value;
  const t = state.tasks.find((x) => x.id === fui.taskId);
  if (t) { if (t.project) fui.project = t.project; if (t.step && !$('#fStep').value) $('#fStep').value = t.step; }
  renderFocus();
});
$('#fStart').addEventListener('click', () => {
  startFocus({ mode: fui.mode, project: fui.mode === 'focus' ? fui.project : null, taskId: fui.mode === 'focus' ? fui.taskId : '', step: $('#fStep').value.trim(), mins: fui.mins });
  $('#fStep').value = '';
});
$('#fPause').addEventListener('click', pauseTimer);
$('#fPlus').addEventListener('click', () => { if (state.timer) { state.timer.total += 5; commit(); } });
$('#fStop').addEventListener('click', () => {
  const t = state.timer; if (!t) return;
  const wasFocus = t.mode === 'focus';
  const mins = Math.round(timerElapsed(t));
  finishTimer(true);
  if (wasFocus && mins >= 1) toast(`Logged ${fmtDur(mins)}. Nice.`);
});

/* ---------------- parking lot ---------------- */
function renderInbox() {
  const items = state.inbox.slice().sort((a, b) => (!!a.done - !!b.done) || b.t - a.t);
  $('#inboxList').innerHTML = items.map((i) => `
    <li class="inbox-item${i.done ? ' done' : ''}" data-id="${i.id}">
      <button class="check" data-act="done" aria-label="Handled">${ICON.check}</button>
      <span class="body">${esc(i.text)}</span>
      <span class="actions">
        ${i.done ? '' : `<button data-act="task" title="Make it a task for today">+ task</button>`}
        <button class="del" data-act="del" title="Delete">${ICON.del}</button>
      </span>
    </li>`).join('') || '<li class="faint small pad">Empty. Good.</li>';
}
$('#inboxForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const v = $('#inboxIn').value.trim(); if (!v) return;
  state.inbox.push({ id: uid(), text: v, t: Date.now() });
  $('#inboxIn').value = '';
  addXP(2);
  toast(state.timer?.mode === 'focus' ? 'Parked. Back to it.' : 'Parked.');
  commit();
});
$('#inboxList').addEventListener('click', (e) => {
  const b = e.target.closest('[data-act]'); if (!b) return;
  const i = state.inbox.find((x) => x.id === b.closest('.inbox-item').dataset.id); if (!i) return;
  if (b.dataset.act === 'done') i.done = i.done ? 0 : Date.now();
  if (b.dataset.act === 'del') state.inbox.splice(state.inbox.indexOf(i), 1);
  if (b.dataset.act === 'task') {
    state.tasks.push({ id: uid(), title: i.text, start: '', end: '', dur: 0, daily: false, date: today, doneOn: null, created: Date.now(), project: null, step: '' });
    i.done = Date.now();
    toast('Added to today');
  }
  commit();
});

renderers.push(renderFocus);
