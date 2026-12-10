'use strict';
/* ======================================================================
   Urge SOS: notice -> interrupt -> surf the wave -> log.
   Built on urge surfing (mindfulness-based relapse prevention),
   stimulus control, and a no-shame lapse flow to avoid the
   "what the hell" spiral that turns one slip into a lost day.
   ====================================================================== */

const TRIGGERS = ['In bed', 'Home alone', 'Bored', 'Stressed', 'Tired', 'Lonely', 'Avoiding work', 'Saw something', 'Started browsing', 'Just woke up'];
const SURF_PROMPTS = [
  'Urges rise, peak and fall like a wave. Most pass within 15 to 20 minutes if you don\'t feed them.',
  'Where do you feel it? Chest, stomach, hands, jaw? Just notice it. No need to fix it.',
  'Rate it 1 to 10 in your head. Watch the number move. It always moves.',
  'You don\'t have to make it go away. You only have to not act on it for the next minute.',
  'The searching and ranking is the compulsion, not desire. It\'s your brain chasing novelty. Starve it.',
  'Play the tape forward: an hour gone, a bad stomach, the study block lost, feeling flat all day.',
  'Name it: "This is an urge. It\'s temporary. I don\'t have to obey it."',
  'Bodies in motion don\'t spiral. If you\'re sitting, stand. If you\'re in the bedroom, leave it.',
  'Every urge you ride out weakens the loop a little. This one counts.',
];
const INTERRUPTS = [
  { id: 'leave', text: 'Stand up and leave this room. Door open' },
  { id: 'cold', text: 'Cold water on face and wrists, 30 s' },
  { id: 'move', text: '20 push-ups or squats' },
  { id: 'phone', text: 'Phone face-down in another room' },
];

let sos = null;          // the flow in progress
let sosTimer = null;

function openSOS() {
  closeAlarm();
  sos = { step: 'start', intensity: 6, triggers: autoTriggers(), done: {}, t: Date.now() };
  renderSOS();
  openSheet('sosSheet');
}
function autoTriggers() {
  const tr = [];
  const m = nowMin();
  const d = activeDanger();
  if (d?.id === 'night' || m >= 22 * 60 || m < 4 * 60) tr.push('In bed');
  if (d?.id === 'morning') tr.push('Home alone');
  if (m >= 240 && m < toMin(state.settings.dayStart) + 45 && !dayRec(today).launchDone) tr.push('Just woke up');
  return tr;
}
function closeSOS() {
  clearInterval(sosTimer);
  // Closing mid-surf counts as a surfed urge: you're still here
  if (sos && sos.step === 'surf' && (Date.now() - sos.surfStart) > 60000) logUrge('surfed', true);
  sos = null;
  closeSheet('sosSheet');
}

function chipsHTML(list, on, attr) {
  return list.map((x) => `<button class="chip${on.includes(x) ? ' on' : ''}" data-${attr}="${esc(x)}">${esc(x)}</button>`).join('');
}

function renderSOS() {
  const body = $('#sosBody');
  clearInterval(sosTimer);
  const st = streaks();
  const surfed = state.urges.filter((u) => u.outcome === 'surfed').length;

  if (sos.step === 'start') {
    body.innerHTML = `
      <p class="lead">You noticed the urge. <b>That's the whole skill.</b> Now ride it out.</p>
      <label class="field wide"><span>How strong, 1 to 10 <b id="sosIntV">${sos.intensity}</b></span>
        <input type="range" id="sosInt" min="1" max="10" step="1" value="${sos.intensity}"></label>
      <div class="field wide"><span>What's going on?</span><div class="chips" id="sosTrig">${chipsHTML(TRIGGERS, sos.triggers, 'tr')}</div></div>
      <button class="solid-btn big wide-btn" id="sosGo">Ride it out · 10 min</button>
      <div class="sos-foot">
        <span class="faint small">${surfed} urge${surfed === 1 ? '' : 's'} surfed so far · ${st.current} day${st.current === 1 ? '' : 's'} clean</span>
        <button class="text-btn small" id="sosSlip">I already slipped</button>
      </div>`;
    $('#sosInt').oninput = (e) => { sos.intensity = +e.target.value; $('#sosIntV').textContent = sos.intensity; };
    $('#sosTrig').onclick = (e) => {
      const c = e.target.closest('.chip'); if (!c) return;
      const v = c.dataset.tr;
      sos.triggers = sos.triggers.includes(v) ? sos.triggers.filter((x) => x !== v) : [...sos.triggers, v];
      c.classList.toggle('on');
    };
    $('#sosGo').onclick = () => { sos.step = 'surf'; sos.surfStart = Date.now(); sos.surfLen = 10; renderSOS(); };
    $('#sosSlip').onclick = () => { sos.step = 'lapse'; renderSOS(); };
    return;
  }

  if (sos.step === 'surf') {
    const d = activeDanger();
    const plan = d ? d.plan : (state.plans.find((p) => /urge|search/i.test(p.if)) || state.plans[0])?.then;
    body.innerHTML = `
      <div class="interrupts">
        <div class="mini-head">Do these first, right now</div>
        <ul class="steps compact" id="sosInt2">${INTERRUPTS.map((x) => `
          <li class="step${sos.done[x.id] ? ' on' : ''}" data-id="${x.id}"><span class="check">${ICON.check}</span><span>${esc(x.text)}</span></li>`).join('')}
        </ul>
      </div>
      <div class="breath">
        <div class="breath-orb" id="orb"></div>
        <div class="breath-txt">
          <div class="surf-time" id="surfTime">10:00</div>
          <div class="faint small" id="breathCue">Breathe in…</div>
        </div>
      </div>
      <p class="surf-prompt" id="surfPrompt">${esc(SURF_PROMPTS[0])}</p>
      ${plan ? `<div class="plan-box"><span class="faint small">Your plan</span><div>${esc(plan)}</div></div>` : ''}
      <div class="field wide"><span>Swap it for</span><div class="chips">${state.swaps.map((s) => `<span class="chip static">${esc(s)}</span>`).join('')}</div></div>
      <div class="sos-btns">
        <button class="solid-btn" id="sosPassed">It passed</button>
        <button class="text-btn" id="sosMore">+5 min</button>
        <button class="text-btn" id="sosSlip2">I slipped</button>
      </div>`;
    $('#sosInt2').onclick = (e) => {
      const li = e.target.closest('.step'); if (!li) return;
      sos.done[li.dataset.id] = !sos.done[li.dataset.id];
      li.classList.toggle('on');
    };
    $('#sosPassed').onclick = () => { sos.step = 'end'; renderSOS(); };
    $('#sosMore').onclick = () => { sos.surfLen += 5; };
    $('#sosSlip2').onclick = () => { sos.step = 'lapse'; renderSOS(); };
    let pi = 0, lastPrompt = Date.now();
    const cycle = 8000; // cyclic sighing: inhale, top-up inhale, long exhale
    const step = () => {
      if (!sos || sos.step !== 'surf') return;
      const left = sos.surfLen - (Date.now() - sos.surfStart) / 60000;
      $('#surfTime').textContent = fmtClock(Math.max(0, left));
      const ph = (Date.now() - sos.surfStart) % cycle;
      $('#breathCue').textContent = ph < 2000 ? 'Breathe in through the nose…' : ph < 3000 ? '…a second short sip in' : 'Long slow exhale through the mouth';
      $('#orb').className = 'breath-orb ' + (ph < 2000 ? 'in' : ph < 3000 ? 'top' : 'out');
      if (Date.now() - lastPrompt > 25000) {
        lastPrompt = Date.now(); pi = (pi + 1) % SURF_PROMPTS.length;
        const p = $('#surfPrompt'); p.classList.add('fade');
        setTimeout(() => { p.textContent = SURF_PROMPTS[pi]; p.classList.remove('fade'); }, 300);
      }
      if (left <= 0) { chime('calm'); sos.step = 'end'; renderSOS(); }
    };
    step();
    sosTimer = setInterval(step, 250);
    return;
  }

  if (sos.step === 'end') {
    sos.after = sos.after ?? Math.max(1, sos.intensity - 3);
    body.innerHTML = `
      <p class="lead">How strong is it now?</p>
      <label class="field wide"><span>Started at ${sos.intensity}, now <b id="sosAfterV">${sos.after}</b></span>
        <input type="range" id="sosAfter" min="0" max="10" step="1" value="${sos.after}"></label>
      <div class="sos-btns col">
        <button class="solid-btn big" id="sosWin">I rode it out</button>
        <button class="text-btn" id="sosAgain">Still strong, another round</button>
        <button class="text-btn" id="sosSlip3">I slipped</button>
      </div>`;
    $('#sosAfter').oninput = (e) => { sos.after = +e.target.value; $('#sosAfterV').textContent = sos.after; };
    $('#sosWin').onclick = () => { logUrge('surfed'); sos.step = 'won'; renderSOS(); };
    $('#sosAgain').onclick = () => { sos.step = 'surf'; sos.surfStart = Date.now(); sos.surfLen = 5; renderSOS(); };
    $('#sosSlip3').onclick = () => { sos.step = 'lapse'; renderSOS(); };
    return;
  }

  if (sos.step === 'won') {
    const n = state.urges.filter((u) => u.outcome === 'surfed').length;
    body.innerHTML = `
      <div class="won">
        <div class="won-n">${n}</div>
        <div class="won-l">urge${n === 1 ? '' : 's'} surfed</div>
      </div>
      <p class="lead center">That's a rep. The loop just got a little weaker.</p>
      <p class="faint small center">Don't go back to where it started. Use the energy now:</p>
      <div class="sos-btns col">
        <button class="solid-btn big" id="sosFocus">Start a 25-min focus</button>
        <button class="text-btn" id="sosClose">Close</button>
      </div>`;
    $('#sosFocus').onclick = () => { closeSOS(); startFocus({ mode: 'focus', mins: 25, ...nextWork() }); };
    $('#sosClose').onclick = closeSOS;
    return;
  }

  if (sos.step === 'lapse') {
    sos.fix = sos.fix || '';
    body.innerHTML = `
      <p class="lead">OK. <b>A slip is data, not a verdict.</b></p>
      <p class="faint small">The real damage is rarely the slip. It's the "day's ruined anyway" feeling that follows. You're stopping that right here.</p>
      <div class="field wide"><span>What set it up?</span><div class="chips" id="lapTrig">${chipsHTML(TRIGGERS, sos.triggers, 'tr')}</div></div>
      <label class="field wide"><span>One thing you'll change next time</span>
        <input id="lapFix" maxlength="160" placeholder="e.g. phone charges in the hall tonight" value="${esc(sos.fix)}"></label>
      <div class="mini-head">Reset, in this order</div>
      <ul class="steps compact" id="lapReset">
        ${['Shower', 'Glass of water', 'Out of the bedroom', 'Start a 10-min focus'].map((x, i) => `<li class="step" data-i="${i}"><span class="check">${ICON.check}</span><span>${x}</span></li>`).join('')}
      </ul>
      <div class="sos-btns col">
        <button class="solid-btn big" id="lapDone">Log it and reset</button>
      </div>
      <p class="faint small center">${st.clean30}/${st.tracked30} clean days in the last 30 still stand. One day doesn't erase them.</p>`;
    $('#lapTrig').onclick = (e) => {
      const c = e.target.closest('.chip'); if (!c) return;
      const v = c.dataset.tr;
      sos.triggers = sos.triggers.includes(v) ? sos.triggers.filter((x) => x !== v) : [...sos.triggers, v];
      c.classList.toggle('on');
    };
    $('#lapFix').oninput = (e) => { sos.fix = e.target.value; };
    $('#lapReset').onclick = (e) => { const li = e.target.closest('.step'); if (li) li.classList.toggle('on'); };
    $('#lapDone').onclick = () => {
      logUrge('lapsed');
      addXP(15, 'honest log');
      closeSOS();
      toast('Logged. Next 10 minutes: shower, water, desk.', 'Start 10-min focus', () => startFocus({ mode: 'focus', mins: 10, ...nextWork() }));
    };
  }
}

function nextWork() {
  const t = currentTask() || nextTask();
  return t ? { project: t.project, taskId: t.id, step: t.step } : {};
}

function logUrge(outcome, silent) {
  if (!sos || sos.logged) return;
  sos.logged = true;
  state.urges.push({
    id: uid(), t: sos.t, intensity: sos.intensity, after: sos.after ?? null,
    triggers: sos.triggers, outcome, fix: sos.fix || '',
    surfMins: sos.surfStart ? Math.round((Date.now() - sos.surfStart) / 60000) : 0,
  });
  if (outcome === 'surfed') { addXP(50, 'urge surfed'); chime('done'); }
  if (!silent) commit(); else save();
}

$('#sosBtn').addEventListener('click', openSOS);
$('#sosSheet [data-close]').addEventListener('click', closeSOS);
