'use strict';
/* ======================================================================
   Today: header progress, context cards, tasks, DSA plan, dates
   ====================================================================== */

function renderClock() {
  const n = new Date();
  const h = n.getHours(), m = n.getMinutes();
  const t = $('#clockTime');
  if (state.settings.clock24) t.textContent = `${pad(h)}:${pad(m)}`;
  else t.innerHTML = `${h % 12 || 12}:${pad(m)}<small>${h < 12 ? 'AM' : 'PM'}</small>`;
  $('#clockDate').textContent = n.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
}

function renderProgress() {
  const s = state.settings;
  let a = toMin(s.dayStart), b = toMin(s.dayEnd), now = nowMin();
  if (b <= a) b += 1440;
  if (b > 1440 && now < a && now + 1440 < b) now += 1440;
  const p = Math.min(1, Math.max(0, (now - a) / (b - a)));

  $('#dayFill').style.clipPath = `inset(0 ${(100 - p * 100).toFixed(2)}% 0 0 round 99px)`;
  const dot = $('#dayNow');
  dot.style.left = `${(p * 100).toFixed(2)}%`;
  dot.style.opacity = now < a || now >= b ? 0 : 1;
  $('#dayBar').setAttribute('aria-valuenow', Math.round(p * 100));
  $('#dayPct').textContent = `${Math.round(p * 100)}% of your day`;
  $('#dayLeft').textContent =
    now < a ? `Your day starts at ${fmtTime(s.dayStart)}` :
    now >= b ? 'Past lights out' :
    `${fmtDur(b - now)} until lights out`;

  const total = state.tasks.length;
  const done = state.tasks.filter((t) => t.doneOn === today).length;
  $('#tasksFill').style.width = total ? `${(done / total) * 100}%` : '0%';
  $('#tasksDone').textContent = total ? `${done} of ${total} tasks done` : 'No tasks today';
  const fm = Math.round(minsOn(today) + liveFocusMins() + (state.timer?.mode === 'focus' ? state.timer.accum || 0 : 0));
  $('#focusToday').textContent = `${fmtDur(fm) || '0m'} focused · ${funBank()}m fun left`;
}

/* ---------------- what's happening right now ---------------- */
function currentTask() {
  const now = nowMin();
  return state.tasks.slice().sort(byTime).find((t) => {
    if (t.doneOn === today) return false;
    const s = toMin(t.start), e = endOf(t);
    return s != null && e != null && now >= s && now < e;
  });
}
function nextTask() {
  const now = nowMin();
  return state.tasks.slice().sort(byTime).find((t) => t.doneOn !== today && toMin(t.start) != null && toMin(t.start) > now);
}
function activeDanger() {
  const m = Math.floor(nowMin());
  return state.settings.danger.find((d) => inWindow(m, d.from, d.to));
}

function renderNowStrip() {
  const el = $('#nowStrip');
  const t = state.timer;
  if (t) {
    const left = timerLeft();
    const name = t.mode === 'focus' ? (project(t.project)?.name || 'Focus') : t.mode === 'break' ? 'Break' : 'Fun time';
    el.hidden = false;
    el.className = `now-strip mode-${t.mode}${t.running ? '' : ' paused'}`;
    el.innerHTML = `<span class="dot"></span><b>${esc(name)}</b> ${t.running ? '' : '(paused) '}· ${fmtClock(left)} left`;
    return;
  }
  const cur = currentTask();
  if (cur) {
    el.hidden = false;
    el.className = 'now-strip';
    el.innerHTML = `<span class="dot idle"></span>Now: <b>${esc(cur.title)}</b> · ${ICON.play} start focus`;
    el.dataset.task = cur.id;
    return;
  }
  el.hidden = true;
}
$('#nowStrip').addEventListener('click', () => {
  if (state.timer) { switchTab('focus'); return; }
  const t = state.tasks.find((x) => x.id === $('#nowStrip').dataset.task);
  if (t) startFocusForTask(t);
});

/* ---------------- context cards ---------------- */
function renderCards() {
  const cards = [];
  const s = state.settings;
  const m = nowMin();
  const rec = dayRec(today);
  const wake = toMin(s.dayStart), bed = toMin(s.dayEnd);
  const pastBed = bed > 240 ? (m >= bed || m < 240) : (m >= bed && m < 240);

  // Morning launch: from 4 AM until done (and it nags until noon)
  if (!rec.launchDone && m >= 240 && m < 13 * 60) {
    const done = LAUNCH_STEPS.filter((x) => rec.launch[x.id]).length;
    cards.push(`
      <div class="card launch" data-open="launch">
        <div class="card-ic">${ICON.sun}</div>
        <div class="card-body">
          <div class="card-title">Morning launch · ${done}/${LAUNCH_STEPS.length}</div>
          <div class="card-text">${m > wake + 30 ? 'The day hasn\'t started until this is done. Go.' : 'Out of bed first. Everything else follows.'}</div>
        </div>
        <span class="card-cta">Open</span>
      </div>`);
  }

  // High-risk window banner
  const d = activeDanger();
  if (d) {
    cards.push(`
      <div class="card danger">
        <div class="card-ic">${ICON.shield}</div>
        <div class="card-body">
          <div class="card-title">High-risk window · ${esc(d.label)} <span class="faint">until ${fmtTime(d.to)}</span></div>
          <div class="card-text">${esc(d.plan)}</div>
        </div>
        <button class="card-cta sos-mini" data-act="sos">SOS</button>
      </div>`);
  }

  // First thing (written last night)
  if (rec.firstThing && !rec.firstThingDone) {
    cards.push(`
      <div class="card first">
        <div class="card-ic">${ICON.play}</div>
        <div class="card-body">
          <div class="card-title">First thing today</div>
          <div class="card-text">${esc(rec.firstThing)}</div>
        </div>
        <button class="card-cta" data-act="first">Start</button>
      </div>`);
  }

  cards.push(dsaCardHTML());

  // Wind-down from one hour before lights out
  const windFrom = (bed - 60 + 1440) % 1440;
  const inWind = inWindow(Math.floor(m), fromMin(windFrom), '04:00');
  const eve = dayRec(appDayKey());
  if (inWind && !eve.windDone) {
    const done = WIND_STEPS.filter((x) => eve.wind[x.id]).length;
    cards.push(`
      <div class="card wind" data-open="wind">
        <div class="card-ic">${ICON.moon}</div>
        <div class="card-body">
          <div class="card-title">${pastBed ? 'Past lights out' : 'Wind down'} · ${done}/${WIND_STEPS.length}</div>
          <div class="card-text">${pastBed ? 'Every hour now comes out of tomorrow morning. Phone out, lights off.' : 'Phone out of the room, plan tomorrow, close the laptop.'}</div>
        </div>
        <span class="card-cta">Open</span>
      </div>`);
  }
  $('#cards').innerHTML = cards.join('');
}
$('#cards').addEventListener('click', (e) => {
  const act = e.target.closest('[data-act]')?.dataset.act;
  if (act === 'sos') return openSOS();
  if (act === 'first') {
    const rec = dayRec(today);
    rec.firstThingDone = true;
    startFocus({ mode: 'focus', project: rec.firstThingProject || null, step: rec.firstThing });
    return;
  }
  if (act === 'dsa-done') return dsaDone();
  if (act === 'dsa-focus') return startFocus({ mode: 'focus', project: 'dsa', step: dsaToday().item?.text || '' });
  if (act === 'redo-pass' || act === 'redo-fail') return redoMark(e.target.closest('[data-redo]').dataset.redo, act === 'redo-pass');
  if (act === 'dsa-check') return openWeeklyCheck();
  const open = e.target.closest('[data-open]')?.dataset.open;
  if (open === 'launch') openLaunch();
  if (open === 'wind') openWindDown();
});

/* ---------------- DSA plan ---------------- */
function dsaToday() {
  const d = state.dsa;
  const idx = d.done.length;
  const item = DSA_PLAN[idx];
  const doneToday = d.done.some((x) => x.date === today);
  const jan = item ? item.phase === 'jan' : idx >= DSA_DEC_LEN;
  // December slides by calendar day; January is counted in sessions, so there's no "behind"
  const plannedDate = addDays(d.start, idx);
  const slid = jan ? 0 : Math.max(0, dayDiff(plannedDate, today) - (doneToday ? 1 : 0));
  const wk = weekKey();
  const weekSessions = d.done.filter((x) => x.date >= wk && x.date < addDays(wk, 7)).length;
  const blockPos = jan ? idx - DSA_DEC_LEN + 1 : idx + 1;
  const blockLen = jan ? DSA_PLAN.length - DSA_DEC_LEN : DSA_DEC_LEN;
  return { idx, item, plannedDate, doneToday, slid, jan, weekSessions, blockPos, blockLen, notStarted: today < d.start };
}
function dsaLabel(t) {
  return t.jan ? `Jan block · session ${t.blockPos}/${t.blockLen}` : `Dec · day ${t.blockPos}/${t.blockLen}`;
}
function redosDue() {
  return state.dsa.redos.filter((r) => !r.done && r.due <= today).sort((a, b) => a.due.localeCompare(b.due));
}
function dsaCardHTML() {
  const t = dsaToday();
  const due = redosDue();
  if (!t.item && !due.length) return '';
  let main = '';
  if (t.notStarted) {
    main = `<div class="card-title">DSA plan starts ${parseKey(state.dsa.start).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })}</div>
            <div class="card-text">First up: ${esc(DSA_PLAN[0].text)}</div>`;
  } else if (t.doneToday) {
    const nxt = DSA_PLAN[t.idx];
    const wkLine = t.jan ? ` · ${t.weekSessions}/${DSA_WEEKLY_SESSIONS} sessions this week` : '';
    main = `<div class="card-title">DSA: today's item done ✓<span class="faint">${wkLine}</span></div>
            <div class="card-text">${nxt ? (t.jan ? 'Next session: ' : 'Tomorrow: ') + esc(nxt.text) + '. Don\'t double up.' : 'Plan complete! Time to add Feb–Mar from plan.md.'}</div>`;
  } else if (t.item) {
    const extra = t.jan
      ? ` <span class="faint">· ${t.weekSessions}/${DSA_WEEKLY_SESSIONS} this week</span>`
      : t.slid ? ` <span class="faint">· slid ${t.slid}d, that's fine</span>` : '';
    main = `<div class="card-title">DSA · ${dsaLabel(t)}${extra}</div>
            <div class="card-text">${esc(t.item.text)}</div>
            ${t.item.files ? `<div class="card-files">${esc(t.item.files)}</div>` : ''}
            <div class="card-row">
              <button class="chip on" data-act="dsa-focus">${ICON.play} Focus on it</button>
              <button class="chip" data-act="dsa-done">${ICON.check} Done</button>
              ${t.item.check || parseKey(today).getDay() === 0 ? '<button class="chip" data-act="dsa-check">Weekly check</button>' : ''}
            </div>`;
  }
  const redoHTML = due.length ? `
    <div class="redos">
      <div class="redo-head">Redos due from blank</div>
      ${due.map((r) => `
        <div class="redo" data-redo="${r.id}">
          <span>LC ${r.p} <span class="faint">+${r.round}d${r.due < today ? ' · late' : ''}</span></span>
          <span><button class="chip" data-act="redo-pass">Passed</button><button class="chip" data-act="redo-fail">Failed</button></span>
        </div>`).join('')}
    </div>` : '';
  return `<div class="card dsa"><div class="card-ic">${ICON.code}</div><div class="card-body">${main}${redoHTML}</div></div>`;
}
function dsaDone() {
  const t = dsaToday();
  if (!t.item || t.doneToday) return;
  state.dsa.done.push({ idx: t.idx, date: today });
  t.item.probs.forEach((p) => {
    state.dsa.redos.push({ id: uid(), p, solved: today, due: addDays(today, 3), round: 3 });
    state.dsa.redos.push({ id: uid(), p, solved: today, due: addDays(today, 10), round: 10 });
  });
  if (t.item.probs.length) bumpCounter('dsa', t.item.probs.length);
  chime('done');
  addXP(40, 'DSA day');
  if (t.idx + 1 === DSA_DEC_LEN) setTimeout(() => toast('December block done! January switches to sessions: about 5 a week.'), 3600);
  toast(t.item.probs.length ? `Logged. Redos set for ${t.item.probs.length > 1 ? 'these' : 'LC ' + t.item.probs[0]} in 3 and 10 days.` : 'Logged. See you tomorrow.');
  commit();
}
function redoMark(id, passed) {
  const r = state.dsa.redos.find((x) => x.id === id);
  if (!r) return;
  r.done = today; r.passed = passed;
  if (!passed) state.dsa.redos.push({ id: uid(), p: r.p, solved: r.solved, due: addDays(today, 3), round: r.round, retry: true });
  addXP(passed ? 20 : 10, passed ? 'redo passed' : 'honest redo');
  toast(passed ? `LC ${r.p} redo passed` : `LC ${r.p} comes back in 3 days. That's how it sticks.`);
  commit();
}
function weekKey(k = today) { const d = parseKey(k); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return dateKey(d); }
function openWeeklyCheck() {
  const wk = weekKey();
  const got = state.dsa.checks[wk] || {};
  const active = new Set();
  for (let i = 0; i < 7; i++) { const k = addDays(wk, i); if (minsOn(k, 'focus', 'dsa') >= 20 || state.dsa.done.some((x) => x.date === k)) active.add(k); }
  $('#ritualTitle').textContent = 'DSA weekly check';
  $('#ritualBody').innerHTML = `
    <p class="faint small">Week of ${parseKey(wk).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}. Active DSA days tracked here: <b>${active.size}</b>.</p>
    <ul class="steps">${WEEKLY_CHECK.map((c, i) => `
      <li class="step${got[i] ? ' on' : ''}" data-i="${i}"><span class="check">${ICON.check}</span><span>${esc(c)}</span></li>`).join('')}
    </ul>
    <p class="faint small">December schedule and redo tracker: ${esc(DSA_SOURCE)}<br>Plan to Nov 2027: ${esc(DSA_PLAN_SOURCE)}</p>`;
  $('#ritualBody').onclick = (e) => {
    const li = e.target.closest('.step'); if (!li) return;
    const c = (state.dsa.checks[wk] ||= {});
    c[li.dataset.i] = !c[li.dataset.i];
    li.classList.toggle('on', !!c[li.dataset.i]);
    if (WEEKLY_CHECK.every((_, i) => c[i]) && !c.xp) { c.xp = true; addXP(60, 'weekly check'); chime('done'); }
    save();
  };
  openSheet('ritualSheet');
}

function bumpCounter(pid, n = 1) {
  const c = dayRec(today).counters;
  c[pid] = Math.max(0, (c[pid] || 0) + n);
}

/* ---------------- tasks ---------------- */
function byTime(a, b) {
  const sa = toMin(a.start), sb = toMin(b.start);
  if (sa == null && sb == null) return a.created - b.created;
  if (sa == null) return 1;
  if (sb == null) return -1;
  return sa - sb || a.created - b.created;
}

function taskHTML(t) {
  const done = t.doneOn === today;
  const now = nowMin();
  const s = toMin(t.start), e = endOf(t);
  const isNow = !done && s != null && e != null && now >= s && now < e;
  const isLate = !done && !isNow && ((e != null && now >= e) || (e == null && s != null && now >= s + 1));
  const carried = !t.daily && t.date && t.date < today;
  const p = project(t.project);

  let when = '';
  if (t.start && t.end) when = `${fmtTime(t.start)} – ${fmtTime(t.end)}`;
  else if (t.start) when = fmtTime(t.start);
  const dur = fmtDur(spanOf(t));
  const logged = t.project ? state.sessions.filter((x) => x.taskId === t.id && x.start >= parseKey(today).getTime()).reduce((n, x) => n + x.mins, 0) : 0;

  const meta = [
    isNow ? `<span class="tag now-tag">Now</span>` : '',
    p ? `<span class="ptag" style="--pc:${p.color}">${esc(p.name)}</span>` : '',
    when ? `<span class="tm">${when}</span>` : '',
    dur ? `<span class="tag">${ICON.clock}${dur}</span>` : '',
    logged ? `<span class="tag logged">${fmtDur(logged)} focused</span>` : '',
    t.daily ? `<span class="tag daily">${ICON.repeat}</span>` : '',
    carried ? `<span class="tag">From ${parseKey(t.date).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })}</span>` : '',
  ].join('');

  return `
    <li class="task${done ? ' done' : ''}${isNow ? ' now' : ''}${isLate ? ' late' : ''}" data-id="${t.id}">
      <button class="check" data-act="toggle" aria-label="${done ? 'Mark not done' : 'Mark done'}">${ICON.check}</button>
      <div class="body">
        <div class="title">${esc(t.title)}</div>
        ${meta ? `<div class="meta">${meta}</div>` : ''}
        ${isNow && t.step ? `<div class="step-hint">First step: ${esc(t.step)}</div>` : ''}
      </div>
      <div class="actions">
        ${done ? '' : `<button data-act="focus" title="Start focus on this" aria-label="Start focus">${ICON.play}</button>`}
        <button data-act="edit" title="Edit" aria-label="Edit task">${ICON.edit}</button>
        <button class="del" data-act="delete" title="Delete" aria-label="Delete task">${ICON.del}</button>
      </div>
    </li>`;
}

function renderTasks() {
  const sorted = state.tasks.slice().sort(byTime);
  const open = sorted.filter((t) => t.doneOn !== today);
  const done = sorted.filter((t) => t.doneOn === today);

  $('#taskList').innerHTML = open.map(taskHTML).join('');
  $('#doneList').innerHTML = done.map(taskHTML).join('');
  $('#taskEmpty').style.display = sorted.length ? 'none' : '';
  $('#todayCount').textContent = open.length || '';

  const tog = $('#doneToggle');
  tog.style.display = done.length ? '' : 'none';
  tog.innerHTML = `${ICON.chevron}Completed ${done.length}`;
  tog.classList.toggle('open', state.settings.showDone);
  $('#doneList').classList.toggle('open', state.settings.showDone);
}

function onTaskClick(e) {
  const btn = e.target.closest('[data-act]');
  if (!btn) return;
  const li = btn.closest('.task');
  const id = li.dataset.id;
  const t = state.tasks.find((x) => x.id === id);
  if (!t) return;
  const act = btn.dataset.act;

  if (act === 'toggle') {
    const nowDone = t.doneOn !== today;
    t.doneOn = nowDone ? today : null;
    li.classList.add(nowDone ? 'checking' : 'unchecking');
    if (nowDone) {
      chime('soft');
      addXP(10, 'task');
      // Planned project work done without the timer? Offer to log it so the stats stay honest
      const focused = state.sessions.some((x) => x.taskId === t.id && x.start >= parseKey(today).getTime());
      if (t.project && spanOf(t) && !focused) {
        const mins = spanOf(t);
        setTimeout(() => toast(`Log ${fmtDur(mins)} to ${project(t.project)?.name}?`, 'Log it', () => {
          const end = Date.now();
          state.sessions.push({ id: uid(), kind: 'focus', project: t.project, taskId: t.id, title: t.title, start: end - mins * 60000, end, mins, manual: true });
          addXP(mins, 'focus');
          commit();
        }), 350);
      }
    } else addXP(-10);
    setTimeout(commit, 320);
  } else if (act === 'focus') {
    startFocusForTask(t);
  } else if (act === 'edit') {
    startEditTask(t);
  } else if (act === 'delete') {
    const idx = state.tasks.indexOf(t);
    state.tasks.splice(idx, 1);
    if (editingTask === id) resetTaskForm();
    commit();
    toast(t.daily ? 'Daily task deleted' : 'Task deleted', () => { state.tasks.splice(idx, 0, t); commit(); });
  }
}
$('#taskList').addEventListener('click', onTaskClick);
$('#doneList').addEventListener('click', onTaskClick);
$('#doneToggle').addEventListener('click', () => { state.settings.showDone = !state.settings.showDone; commit(); });

function startFocusForTask(t) {
  const left = endOf(t) != null && toMin(t.start) <= nowMin() ? Math.round(endOf(t) - nowMin()) : 0;
  const len = left >= 10 ? Math.min(left, state.settings.focusLen) : state.settings.focusLen;
  startFocus({ mode: 'focus', project: t.project || null, taskId: t.id, step: t.step || '', mins: len });
}

/* ---------------- task composer ---------------- */
const tForm = $('#taskForm'), tTitle = $('#tTitle'), tStart = $('#tStart'), tEnd = $('#tEnd'), tDaily = $('#tDaily'), tStep = $('#tStep');
let editingTask = null, formDur = 0, formProject = null;

function syncChips() {
  $$('#durChips .chip').forEach((c) => c.classList.toggle('on', +c.dataset.min === formDur));
  $('#tProject').innerHTML = [{ id: null, name: 'No project', color: 'transparent' }, ...state.projects].map((p) =>
    `<button type="button" class="chip pchip${p.id === formProject ? ' on' : ''}" data-p="${p.id ?? ''}" style="--pc:${p.color}">${esc(p.name)}</button>`).join('');
}
function setDaily(on) { tDaily.setAttribute('aria-pressed', on ? 'true' : 'false'); }

$('#tProject').addEventListener('click', (e) => {
  const c = e.target.closest('.chip'); if (!c) return;
  formProject = c.dataset.p || null; syncChips();
});
$('#durChips').addEventListener('click', (e) => {
  const c = e.target.closest('.chip');
  if (!c) return;
  const m = +c.dataset.min;
  formDur = formDur === m ? 0 : m;
  if (formDur && tStart.value) tEnd.value = fromMin(toMin(tStart.value) + formDur);
  syncChips();
});
tStart.addEventListener('change', () => {
  if (tStart.value && formDur) tEnd.value = fromMin(toMin(tStart.value) + formDur);
  else if (tStart.value && tEnd.value) { formDur = spanOf({ start: tStart.value, end: tEnd.value }); syncChips(); }
});
tEnd.addEventListener('change', () => {
  if (tStart.value && tEnd.value) formDur = spanOf({ start: tStart.value, end: tEnd.value });
  syncChips();
});
tDaily.addEventListener('click', () => setDaily(tDaily.getAttribute('aria-pressed') !== 'true'));

function openComposer(form) { form.classList.add('open'); }
function maybeCloseComposer(form, title, editing) {
  setTimeout(() => {
    if (!form.contains(document.activeElement) && !title.value.trim() && !editing()) form.classList.remove('open');
  }, 120);
}
tForm.addEventListener('focusin', () => { if (!tForm.classList.contains('open')) syncChips(); openComposer(tForm); });
tForm.addEventListener('focusout', () => maybeCloseComposer(tForm, tTitle, () => editingTask));

function resetTaskForm() {
  editingTask = null; formDur = 0; formProject = null;
  tTitle.value = ''; tStart.value = ''; tEnd.value = ''; tStep.value = '';
  setDaily(false); syncChips();
  $('#tSave').textContent = 'Add task';
  tForm.classList.remove('open');
}
function startEditTask(t) {
  editingTask = t.id;
  tTitle.value = t.title;
  tStart.value = t.start || '';
  tEnd.value = t.end || '';
  tStep.value = t.step || '';
  formDur = spanOf(t);
  formProject = t.project || null;
  setDaily(!!t.daily); syncChips();
  $('#tSave').textContent = 'Save changes';
  openComposer(tForm);
  tTitle.focus();
  tTitle.select();
}
$('#tCancel').addEventListener('click', resetTaskForm);

tForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const title = tTitle.value.trim();
  if (!title) { tTitle.focus(); return; }
  const start = tStart.value || '';
  const end = start ? (tEnd.value || '') : '';
  const dur = start && end ? spanOf({ start, end }) : formDur;
  const daily = tDaily.getAttribute('aria-pressed') === 'true';
  const step = tStep.value.trim();

  if (editingTask) {
    const t = state.tasks.find((x) => x.id === editingTask);
    if (t) {
      if (t.daily && !daily) t.date = today;
      Object.assign(t, { title, start, end, dur, daily, project: formProject, step });
    }
    resetTaskForm();
  } else {
    state.tasks.push({ id: uid(), title, start, end, dur, daily, date: today, doneOn: null, created: Date.now(), project: formProject, step });
    tTitle.value = ''; tStart.value = ''; tEnd.value = ''; tStep.value = ''; formDur = 0; syncChips(); setDaily(false);
    tTitle.focus();
  }
  commit();
});

/* ---------------- save the date ---------------- */
function countdown(dateStr) {
  const d = Math.round((parseKey(dateStr) - parseKey(today)) / 86400000);
  if (d <= 0) return ['Today', true];
  if (d === 1) return ['Tomorrow', true];
  if (d < 7) return [`In ${d} days`, d <= 3];
  if (d < 35) { const w = Math.round(d / 7); return [`In ${w} week${w > 1 ? 's' : ''}`, false]; }
  if (d < 365) { const mo = Math.round(d / 30.44); return [`In ${mo} month${mo > 1 ? 's' : ''}`, false]; }
  const y = Math.round(d / 365); return [`In ${y} year${y > 1 ? 's' : ''}`, false];
}

function renderReminders() {
  const list = state.reminders.slice().sort((a, b) =>
    a.date.localeCompare(b.date) || (a.time || '99').localeCompare(b.time || '99'));
  $('#remList').innerHTML = list.map((r) => {
    const d = parseKey(r.date);
    const [label, soon] = countdown(r.date);
    const when = d.toLocaleDateString(undefined, { weekday: 'long', year: d.getFullYear() !== new Date().getFullYear() ? 'numeric' : undefined })
      + (r.time ? `, ${fmtTime(r.time)}` : '');
    return `
      <li class="rem${soon ? ' soon' : ''}" data-id="${r.id}">
        <div class="datebox">
          <span class="mon">${d.toLocaleDateString(undefined, { month: 'short' })}</span>
          <span class="dd">${d.getDate()}</span>
        </div>
        <div class="body">
          <div class="title">${esc(r.title)}</div>
          <div class="meta">${when}</div>
          ${r.note ? `<div class="note">${esc(r.note)}</div>` : ''}
        </div>
        <div class="right">
          <span class="badge">${label}</span>
          <div class="actions">
            <button data-act="edit" title="Edit" aria-label="Edit date">${ICON.edit}</button>
            <button class="del" data-act="delete" title="Delete" aria-label="Delete date">${ICON.del}</button>
          </div>
        </div>
      </li>`;
  }).join('');
  $('#remEmpty').style.display = list.length ? 'none' : '';
  $('#datesCount').textContent = list.length || '';
}

const rForm = $('#remForm'), rTitle = $('#rTitle'), rDate = $('#rDate'), rTime = $('#rTime'), rNote = $('#rNote');
let editingRem = null;
rForm.addEventListener('focusin', () => { rDate.min = today; openComposer(rForm); });
rForm.addEventListener('focusout', () => maybeCloseComposer(rForm, rTitle, () => editingRem));
function resetRemForm() {
  editingRem = null;
  rTitle.value = ''; rDate.value = ''; rTime.value = ''; rNote.value = '';
  $('#rHint').textContent = '';
  $('#rSave').textContent = 'Save date';
  rForm.classList.remove('open');
}
$('#rCancel').addEventListener('click', resetRemForm);
$('#remList').addEventListener('click', (e) => {
  const btn = e.target.closest('[data-act]');
  if (!btn) return;
  const id = btn.closest('.rem').dataset.id;
  const r = state.reminders.find((x) => x.id === id);
  if (!r) return;
  if (btn.dataset.act === 'edit') {
    editingRem = id;
    rTitle.value = r.title; rDate.value = r.date; rTime.value = r.time || ''; rNote.value = r.note || '';
    $('#rSave').textContent = 'Save changes';
    openComposer(rForm);
    rTitle.focus();
  } else if (btn.dataset.act === 'delete') {
    const idx = state.reminders.indexOf(r);
    state.reminders.splice(idx, 1);
    if (editingRem === id) resetRemForm();
    commit();
    toast('Date removed', () => { state.reminders.splice(idx, 0, r); commit(); });
  }
});
rForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const title = rTitle.value.trim();
  const hint = $('#rHint');
  if (!title) { rTitle.focus(); return; }
  if (!rDate.value) { hint.textContent = 'Pick a date'; rDate.focus(); return; }
  if (rDate.value < today) { hint.textContent = 'That date has passed'; rDate.focus(); return; }
  hint.textContent = '';
  const data = { title, date: rDate.value, time: rTime.value || '', note: rNote.value.trim() };
  if (editingRem) {
    const r = state.reminders.find((x) => x.id === editingRem);
    if (r) Object.assign(r, data);
  } else {
    state.reminders.push({ id: uid(), ...data, created: Date.now() });
  }
  resetRemForm();
  commit();
});

renderers.push(renderLevel, renderClock, renderProgress, renderNowStrip, renderCards, renderTasks, renderReminders);
