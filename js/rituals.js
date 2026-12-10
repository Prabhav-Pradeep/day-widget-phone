'use strict';
/* ======================================================================
   Morning launch + wind-down. The two hinge points of the day.
   ====================================================================== */

function stepsHTML(steps, got) {
  return `<ul class="steps" id="ritSteps">${steps.map((x) => `
    <li class="step${got[x.id] ? ' on' : ''}" data-id="${x.id}"><span class="check">${ICON.check}</span><span>${esc(x.text)}</span></li>`).join('')}</ul>`;
}
function scaleHTML(id, val, labels) {
  return `<div class="scale" id="${id}">${[1, 2, 3, 4, 5].map((n) =>
    `<button class="chip${val === n ? ' on' : ''}" data-v="${n}" title="${labels[n - 1]}">${n}</button>`).join('')}</div>`;
}

let ritualTick = null;
function stopRitualTick() { clearInterval(ritualTick); ritualTick = null; }

/* ---------------- morning ---------------- */
function openLaunch() {
  const rec = dayRec(today);
  if (!rec.wake) rec.wake = hhmm();
  const prev = state.days[addDays(today, -1)];
  if (!rec.slept && prev?.slept) rec.slept = prev.slept;
  save();

  const t = dsaToday();
  $('#ritualTitle').textContent = 'Morning launch';
  $('#ritualBody').innerHTML = `
    <div class="rit-top">
      <div><div class="stat-n" id="ritElapsed">0m</div><div class="stat-l">since you woke</div></div>
      <div class="faint small">Target: everything done in 30 min. You're out of the danger zone once you're dressed and at the desk.</div>
    </div>
    ${stepsHTML(LAUNCH_STEPS, rec.launch)}
    <div class="row">
      <label class="field"><span>Woke up at</span><input type="time" id="ritWake" value="${rec.wake || ''}"></label>
      <label class="field"><span>Fell asleep around</span><input type="time" id="ritSlept" value="${rec.slept || ''}"></label>
    </div>
    <div class="row">
      <div class="field"><span>Mood</span>${scaleHTML('ritMood', rec.mood, ['awful', 'low', 'ok', 'good', 'great'])}</div>
      <div class="field"><span>Energy</span>${scaleHTML('ritEnergy', rec.energy, ['empty', 'low', 'ok', 'good', 'full'])}</div>
    </div>
    ${rec.firstThing ? `<div class="plan-box"><span class="faint small">Last night you said first thing is</span><div>${esc(rec.firstThing)}</div></div>` : ''}
    ${t.item && !t.notStarted ? `<div class="plan-box"><span class="faint small">DSA today</span><div>${esc(t.item.text)}</div></div>` : ''}
    <button class="solid-btn big wide-btn" id="ritDone">Launch complete</button>`;

  const tickEl = () => {
    const w = toMin(rec.wake); if (w == null) return;
    const el = $('#ritElapsed'); if (!el) return stopRitualTick();
    el.textContent = fmtDur(Math.max(0, nowMin() - w)) || '0m';
  };
  stopRitualTick(); tickEl(); ritualTick = setInterval(tickEl, 15000);

  $('#ritSteps').onclick = (e) => {
    const li = e.target.closest('.step'); if (!li) return;
    const on = !rec.launch[li.dataset.id];
    rec.launch[li.dataset.id] = on ? Date.now() : 0;
    li.classList.toggle('on', on);
    if (on) { chime('soft'); addXP(5); }
    save(); renderCards();
  };
  $('#ritWake').onchange = (e) => { rec.wake = e.target.value; tickEl(); save(); };
  $('#ritSlept').onchange = (e) => {
    rec.slept = e.target.value;
    const p = dayRec(addDays(today, -1)); p.slept = e.target.value;
    save();
  };
  bindScale('ritMood', (v) => { rec.mood = v; save(); });
  bindScale('ritEnergy', (v) => { rec.energy = v; save(); });
  $('#ritDone').onclick = () => {
    LAUNCH_STEPS.forEach((x) => { rec.launch[x.id] ||= Date.now(); });
    rec.launchDone = Date.now();
    const took = toMin(rec.wake) != null ? nowMin() - toMin(rec.wake) : 99;
    chime('done');
    addXP(took <= 35 ? 50 : 30, took <= 35 ? 'fast launch' : 'launched');
    stopRitualTick();
    closeSheet('ritualSheet');
    commit();
    const first = rec.firstThing;
    toast(first ? `Now: ${first}` : 'Launched. Start the first block.', 'Start focus', () => {
      if (first) rec.firstThingDone = true;
      startFocus({ mode: 'focus', ...(first ? { project: rec.firstThingProject || null, step: first } : nextWork()) });
    });
  };
  openSheet('ritualSheet');
}
function bindScale(id, fn) {
  $('#' + id).onclick = (e) => {
    const c = e.target.closest('.chip'); if (!c) return;
    $$('#' + id + ' .chip').forEach((x) => x.classList.toggle('on', x === c));
    fn(+c.dataset.v);
  };
}

/* ---------------- evening ---------------- */
function openWindDown() {
  const k = appDayKey();
  const rec = dayRec(k);
  const tom = dayRec(addDays(k, 1));
  rec.review ||= {};
  let firstProj = tom.firstThingProject || null;
  const focus = minsOn(k);
  const st = streaks();

  $('#ritualTitle').textContent = 'Wind down';
  $('#ritualBody').innerHTML = `
    <div class="rit-top">
      <div><div class="stat-n">${fmtDur(focus) || '0m'}</div><div class="stat-l">focused today</div></div>
      <div><div class="stat-n">${st.current}</div><div class="stat-l">days clean</div></div>
      <div><div class="stat-n">${fmtTime(state.settings.dayEnd)}</div><div class="stat-l">lights out</div></div>
    </div>
    ${stepsHTML(WIND_STEPS, rec.wind)}
    <label class="field wide"><span>Tomorrow, the very first task is</span><input id="revFirst" maxlength="140" placeholder="e.g. Graph lesson 2 notes, at the desk by 8:30" value="${esc(tom.firstThing || '')}"></label>
    <div class="chips" id="revProj">${state.projects.map((p) => `<button class="chip pchip${p.id === firstProj ? ' on' : ''}" data-p="${p.id}" style="--pc:${p.color}">${esc(p.name)}</button>`).join('')}</div>
    <label class="field wide"><span>One win from today</span><input id="revWin" maxlength="160" value="${esc(rec.review.win || '')}"></label>
    <label class="field wide"><span>One thing to do better tomorrow</span><input id="revFix" maxlength="160" value="${esc(rec.review.fix || '')}"></label>
    <button class="solid-btn big wide-btn" id="revBed">Going to bed now</button>
    <p class="faint small center">Urge in bed later? Don't negotiate lying down. Get up and press Ctrl+Alt+U, or just leave the room.</p>`;

  $('#ritSteps').onclick = (e) => {
    const li = e.target.closest('.step'); if (!li) return;
    const on = !rec.wind[li.dataset.id];
    rec.wind[li.dataset.id] = on ? Date.now() : 0;
    li.classList.toggle('on', on);
    if (on) { chime('soft'); addXP(5); }
    save(); renderCards();
  };
  $('#revFirst').oninput = (e) => { tom.firstThing = e.target.value.trim(); tom.firstThingDone = false; if (tom.firstThing) rec.wind.plan ||= Date.now(); save(); };
  $('#revProj').onclick = (e) => {
    const c = e.target.closest('.chip'); if (!c) return;
    firstProj = firstProj === c.dataset.p ? null : c.dataset.p;
    tom.firstThingProject = firstProj;
    $$('#revProj .chip').forEach((x) => x.classList.toggle('on', x.dataset.p === firstProj));
    save();
  };
  $('#revWin').oninput = (e) => { rec.review.win = e.target.value; save(); };
  $('#revFix').oninput = (e) => { rec.review.fix = e.target.value; save(); };
  $('#revBed').onclick = () => {
    rec.slept = hhmm();
    rec.windDone = Date.now();
    const onTime = nowMin() <= toMin(state.settings.dayEnd) + 5 && nowMin() > 12 * 60;
    if (state.timer) finishTimer(true);
    chime('calm');
    addXP(onTime ? 50 : 25, onTime ? 'on-time bedtime' : 'bedtime');
    closeSheet('ritualSheet');
    commit();
    if (state.settings.shutdown) {
      api.shutdown(60);
      alarm('Shutting down in 60 s', 'Good night. Phone stays outside.', [
        { label: 'Cancel shutdown', cls: 'text-btn', fn: () => api.cancelShutdown() },
      ]);
    } else {
      toast('Good night. Laptop closed, phone outside the room.');
    }
  };
  openSheet('ritualSheet');
}

$('#ritualSheet [data-close]').addEventListener('click', () => { stopRitualTick(); closeSheet('ritualSheet'); render(); });
