'use strict';
/* ======================================================================
   App: tabs, settings, scheduler, commands, boot
   ====================================================================== */

/* ---------------- tabs ---------------- */
const TABS = ['today', 'focus', 'progress', 'dates'];
function switchTab(name) {
  $$('.tab').forEach((t) => t.classList.toggle('active', t.dataset.tab === name));
  $$('.pane').forEach((p) => p.classList.toggle('active', p.id === `pane-${name}`));
  $('#tabInd').style.transform = `translateX(${TABS.indexOf(name) * 100}%)`;
  if (name === 'progress') renderProgressTab();
}
$$('.tab').forEach((tab) => tab.addEventListener('click', () => switchTab(tab.dataset.tab)));

/* ---------------- settings ---------------- */
function applyLook() {
  const root = document.documentElement.style;
  root.setProperty('--alpha', glassMode === 'acrylic' ? Math.max(0.05, state.settings.alpha - 0.3) : state.settings.alpha);
  root.setProperty('--accent', state.settings.accent);
}

function renderSettingsLists() {
  const s = state.settings;
  $('#sDanger').innerHTML = s.danger.map((d, i) => `
    <div class="ed" data-i="${i}">
      <div class="row">
        <label class="field"><span>Name</span><input data-k="label" value="${esc(d.label)}" maxlength="40"></label>
        <label class="field narrow"><span>From</span><input type="time" data-k="from" value="${d.from}"></label>
        <label class="field narrow"><span>To</span><input type="time" data-k="to" value="${d.to}"></label>
      </div>
      <label class="field wide"><span>Plan</span><input data-k="plan" value="${esc(d.plan)}" maxlength="220"></label>
      <button class="text-btn small del-row" data-del="danger">Remove</button>
    </div>`).join('');
  $('#sPlans').innerHTML = state.plans.map((p, i) => `
    <div class="ed" data-i="${i}">
      <label class="field wide"><span>If</span><input data-k="if" value="${esc(p.if)}" maxlength="120"></label>
      <label class="field wide"><span>Then</span><input data-k="then" value="${esc(p.then)}" maxlength="220"></label>
      <button class="text-btn small del-row" data-del="plans">Remove</button>
    </div>`).join('');
  $('#sProjects').innerHTML = state.projects.map((p, i) => `
    <div class="ed" data-i="${i}">
      <div class="row">
        <label class="field"><span><i class="sw" style="background:${p.color}"></i> Name</span><input data-k="name" value="${esc(p.name)}" maxlength="30"></label>
        <label class="field narrow"><span>h/week</span><input type="number" min="0" max="80" data-k="goalH" value="${p.goalH}"></label>
        <label class="field narrow"><span>Counts</span><input data-k="unit" value="${esc(p.unit || '')}" maxlength="16"></label>
      </div>
      ${p.id === 'dsa' ? '' : '<button class="text-btn small del-row" data-del="projects">Remove</button>'}
    </div>`).join('');
}
function bindList(sel, getArr, numeric = []) {
  const box = $(sel);
  box.addEventListener('change', (e) => {
    const inp = e.target.closest('[data-k]'); if (!inp) return;
    const item = getArr()[+inp.closest('.ed').dataset.i]; if (!item) return;
    const k = inp.dataset.k;
    if (inp.type === 'time' && !inp.value) return;
    item[k] = numeric.includes(k) ? +inp.value : inp.value;
    commit();
  });
  box.addEventListener('click', (e) => {
    const b = e.target.closest('[data-del]'); if (!b) return;
    const arr = getArr(); const i = +b.closest('.ed').dataset.i;
    const [gone] = arr.splice(i, 1);
    commit(); renderSettingsLists();
    toast('Removed', () => { arr.splice(i, 0, gone); commit(); renderSettingsLists(); });
  });
}
bindList('#sDanger', () => state.settings.danger);
bindList('#sPlans', () => state.plans);
bindList('#sProjects', () => state.projects, ['goalH']);
$('#sDangerAdd').addEventListener('click', () => {
  state.settings.danger.push({ id: uid(), from: '21:00', to: '22:00', label: 'New window', plan: 'What I will do instead' });
  commit(); renderSettingsLists();
});
$('#sPlanAdd').addEventListener('click', () => { state.plans.push({ if: '', then: '' }); commit(); renderSettingsLists(); });
$('#sProjAdd').addEventListener('click', () => {
  const used = new Set(state.projects.map((p) => p.color));
  const color = PROJECT_COLORS.find((c) => !used.has(c)) || PROJECT_COLORS[state.projects.length % PROJECT_COLORS.length];
  state.projects.push({ id: uid(), name: 'New project', color, goalH: 3, unit: 'done' });
  commit(); renderSettingsLists();
});

function openSettings() {
  const s = state.settings;
  $('#sStart').value = s.dayStart; $('#sEnd').value = s.dayEnd;
  $('#s24').checked = s.clock24; $('#sAlpha').value = s.alpha; $('#sGlass').value = s.glass;
  $('#sFocus').value = s.focusLen; $('#sBreak').value = s.breakLen;
  $('#sLeisureBase').value = s.leisureBase; $('#sLeisureRate').value = s.leisureRate;
  $('#sNotify').checked = s.notify; $('#sSound').checked = s.sound; $('#sPop').checked = s.pop; $('#sShutdown').checked = s.shutdown;
  $('#restartRow').hidden = s.glass === glassMode;
  $('#swatches').innerHTML = ACCENTS.map((c) =>
    `<button class="swatch${c === s.accent ? ' on' : ''}" data-c="${c}" style="background:${c}" aria-label="Accent ${c}"></button>`).join('');
  renderSettingsLists();
  renderSyncBox();
  api.getLogin().then((on) => { $('#sLogin').checked = !!on; });
  openSheet('settings');
}
$('#openSettings').addEventListener('click', openSettings);
$('#settings [data-close]').addEventListener('click', () => closeSheet('settings'));
$('#hideBtn').addEventListener('click', () => {
  toast('Hiding. Ctrl+Alt+D or the tray icon brings it back; it also returns when you unlock the laptop.');
  setTimeout(() => api.hide(), 1800);
});

const setNum = (id, key, lo, hi) => $(id).addEventListener('change', (e) => {
  const v = +e.target.value; if (!Number.isFinite(v)) return;
  state.settings[key] = clamp(Math.round(v), lo, hi); e.target.value = state.settings[key]; commit();
});
setNum('#sFocus', 'focusLen', 5, 180); setNum('#sBreak', 'breakLen', 1, 60);
setNum('#sLeisureBase', 'leisureBase', 0, 300); setNum('#sLeisureRate', 'leisureRate', 1, 10);
const setBool = (id, key) => $(id).addEventListener('change', (e) => { state.settings[key] = e.target.checked; commit(); });
setBool('#s24', 'clock24'); setBool('#sNotify', 'notify'); setBool('#sSound', 'sound'); setBool('#sPop', 'pop'); setBool('#sShutdown', 'shutdown');
$('#sNotify').addEventListener('change', async (e) => {
  if (!e.target.checked) return;
  if (IS_WEB && typeof Notification !== 'undefined' && Notification.permission === 'default') {
    try { await Notification.requestPermission(); } catch {}
  }
  notify('Notifications on', 'You\'ll get a nudge at each block, break end and bedtime.');
});
$('#sStart').addEventListener('change', (e) => { if (e.target.value) { state.settings.dayStart = e.target.value; commit(); } });
$('#sEnd').addEventListener('change', (e) => { if (e.target.value) { state.settings.dayEnd = e.target.value; commit(); } });
$('#sAlpha').addEventListener('input', (e) => { state.settings.alpha = +e.target.value; applyLook(); });
$('#sAlpha').addEventListener('change', save);
$('#swatches').addEventListener('click', (e) => {
  const sw = e.target.closest('.swatch'); if (!sw) return;
  state.settings.accent = sw.dataset.c;
  $$('.swatch').forEach((x) => x.classList.toggle('on', x === sw));
  applyLook(); save();
});
$('#sGlass').addEventListener('change', (e) => {
  state.settings.glass = e.target.value; save();
  $('#restartRow').hidden = state.settings.glass === glassMode;
});
$('#restartBtn').addEventListener('click', async () => { await api.save(state); api.relaunch(); });
$('#sLogin').addEventListener('change', (e) => api.setLogin(e.target.checked));
$('#sExport').addEventListener('click', async () => {
  const p = await api.exportData(state);
  toast(p ? 'Exported' : 'Export failed');
});
$('#sReplan').addEventListener('click', () => {
  const old = state.tasks.slice();
  state.tasks = state.tasks.filter((t) => !t.daily);
  seedDayPlan();
  commit();
  toast('Default day plan loaded', () => { state.tasks = old; commit(); });
});

/* ---------------- toast + alarm wiring ---------------- */
$('#undoBtn').addEventListener('click', () => {
  const fn = toastFn; toastFn = null;
  $('#toast').classList.remove('show');
  if (fn) fn();
});

/* ---------------- keyboard ---------------- */
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  if ($('#alarm').classList.contains('open')) return; // alarms need a real answer
  if ($('#sosSheet').classList.contains('open')) return closeSOS();
  if ($('#ritualSheet').classList.contains('open')) { stopRitualTick(); closeSheet('ritualSheet'); return render(); }
  if ($('#settings').classList.contains('open')) return closeSheet('settings');
  if (tForm.contains(document.activeElement)) { resetTaskForm(); document.activeElement.blur(); }
  else if (rForm.contains(document.activeElement)) { resetRemForm(); document.activeElement.blur(); }
});

/* ---------------- resize grip ---------------- */
const grip = $('#grip');
grip.addEventListener('pointerdown', async (e) => {
  e.preventDefault();
  grip.setPointerCapture(e.pointerId);
  const sx = e.screenX, sy = e.screenY;
  const size = await api.getSize();
  let raf = 0, last = null;
  const move = (ev) => {
    last = [size.width + ev.screenX - sx, size.height + ev.screenY - sy];
    if (!raf) raf = requestAnimationFrame(() => { raf = 0; api.resizeTo(last[0], last[1]); });
  };
  const up = () => {
    grip.removeEventListener('pointermove', move);
    grip.removeEventListener('pointerup', up);
    grip.removeEventListener('pointercancel', up);
  };
  grip.addEventListener('pointermove', move);
  grip.addEventListener('pointerup', up);
  grip.addEventListener('pointercancel', up);
});

/* ---------------- scheduler ---------------- */
const fired = new Set();
function once(key, fn) { const k = `${today}|${key}`; if (fired.has(k)) return; fired.add(k); fn(); }
const sheetOpen = () => $$('.sheet').some((x) => x.classList.contains('open'));

function maybeMorning() {
  const m = nowMin();
  const rec = dayRec(today);
  if (!rec.launchDone && m >= 240 && m < 12 * 60 && !sheetOpen()) openLaunch();
}

function schedule() {
  const s = state.settings;
  const m = Math.floor(nowMin());
  const at = (t) => toMin(t) === m;
  const bed = toMin(s.dayEnd);
  const eve = dayRec(appDayKey());

  if (at(s.dayStart)) once('wake', () => {
    if (dayRec(today).launchDone) return;
    chime('soft');
    notify('Good morning. Feet on the floor.', 'Phone stays on the charger. Open the morning launch.', openLaunch);
    api.show();
    if (!sheetOpen()) openLaunch();
  });

  if (m === (bed - 60 + 1440) % 1440) once('wind', () => {
    if (eve.windDone) return;
    chime('calm');
    notify('Wind-down starts now', 'One hour to lights out. Phone out of the bedroom, plan tomorrow.', openWindDown);
    api.show();
    if (!sheetOpen()) openWindDown();
  });

  if (at(s.dayEnd)) once('bed', () => {
    if (eve.windDone) return;
    chime('alarm');
    notify('Lights out', 'Close the laptop. Phone stays outside the room.');
    if (s.shutdown) {
      api.shutdown(300);
      alarm('Lights out · shutting down in 5 min', 'Save your work. Phone outside, lights off.', [
        { label: 'Going to bed', fn: openWindDown },
        { label: 'Cancel shutdown', cls: 'text-btn', fn: () => { api.cancelShutdown(); toast('Shutdown cancelled. Logged as a late night.'); eve.lateNight = true; save(); } },
      ], { attention: true });
    } else {
      alarm('Lights out', `It's ${fmtTime(s.dayEnd)}. Tomorrow's 8 AM starts now.`, [
        { label: 'Going to bed', fn: openWindDown },
        { label: '15 more min', cls: 'text-btn', fn: () => { eve.lateNight = true; save(); } },
      ], { attention: true });
    }
  });

  // Still on the PC after lights out: nag every 20 minutes until 4 AM
  const minsPast = ((m - bed) + 1440) % 1440;
  if (!eve.windDone && minsPast % 20 === 0 && inWindow(m, fromMin(bed + 20), '04:00')) {
    once('late' + m, () => {
      eve.lateNight = true; save();
      chime('alarm');
      alarm(`It's ${fmtTime(hhmm())}`, `You're ${fmtDur(minsPast)} past lights out. Every hour now comes out of tomorrow's first study block.`, [
        { label: 'Going to bed now', fn: openWindDown },
        { label: 'Urge? SOS', cls: 'text-btn', fn: openSOS },
      ], { attention: true });
    });
  }

  s.danger.forEach((d) => {
    if (at(d.from)) once('danger' + d.id + d.from, () => {
      chime('soft');
      notify(`High-risk window: ${d.label}`, d.plan);
      renderCards();
    });
  });

  state.tasks.forEach((t) => {
    if (t.doneOn === today || !t.start || !at(t.start)) return;
    once('task' + t.id, () => {
      if (state.timer?.mode === 'focus') return; // already working, don't interrupt
      chime('soft');
      notify(`Now: ${t.title}`, t.step ? `First step: ${t.step}` : 'Click to start a focus session.', () => startFocusForTask(t));
      toast(`Now: ${t.title}`, 'Start focus', () => startFocusForTask(t));
    });
  });

  state.reminders.forEach((r) => {
    if (r.date === today && r.time && at(r.time)) once('rem' + r.id, () => { chime('soft'); notify(r.title, r.note || 'Saved date, now.'); });
  });
}

/* ---------------- tick ---------------- */
let lastMinute = -1;
function tick() {
  if (dateKey() !== today) { commit(); lastMinute = new Date().getMinutes(); return; }
  tickTimer();
  const m = new Date().getMinutes();
  if (m !== lastMinute) { lastMinute = m; render(); schedule(); }
  else { renderProgress(); renderNowStrip(); renderFocusClock(); }
}

/* ---------------- commands from main (hotkeys, tray, power) ---------------- */
api.onCommand((cmd) => {
  if (cmd === 'sos') openSOS();
  if (cmd === 'focus') {
    if (state.timer) switchTab('focus');
    else startFocus({ mode: 'focus', ...nextWork() });
  }
  if (cmd === 'capture') { switchTab('focus'); setTimeout(() => { $('#inboxIn').focus(); $('#focusScroll').scrollTop = 9999; }, 50); }
  if (cmd === 'wake') { tick(); setTimeout(maybeMorning, 800); }
});

/* ---------------- boot ---------------- */
(async function init() {
  if (glassMode === 'acrylic') document.body.classList.add('acrylic');
  migrate(await api.load());
  applyLook();
  renderLevel();
  commit();
  // A timer that ran out while the app was closed
  if (state.timer?.running && timerLeft() <= 0) finishTimer(false);
  setInterval(tick, 1000);
  window.addEventListener('focus', tick);
  setTimeout(maybeMorning, 1200);
  syncBoot();
})();
