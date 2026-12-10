'use strict';
/* ======================================================================
   Progress: long-term tracking. Everything is computed from the logs.
   ====================================================================== */

const tip = document.createElement('div');
tip.className = 'tip';
document.body.appendChild(tip);
document.addEventListener('mousemove', (e) => {
  const el = e.target.closest?.('[data-tip]');
  if (!el) { tip.style.opacity = 0; return; }
  tip.innerHTML = el.dataset.tip;
  tip.style.opacity = 1;
  const r = tip.getBoundingClientRect();
  let x = e.clientX + 12, y = e.clientY - r.height - 10;
  if (x + r.width > innerWidth - 8) x = e.clientX - r.width - 12;
  if (y < 8) y = e.clientY + 16;
  tip.style.transform = `translate(${x}px, ${y}px)`;
});

let progOpen = { dsa: false };

function weekMins(startKey, pid) {
  let n = 0; for (let i = 0; i < 7; i++) n += minsOn(addDays(startKey, i), 'focus', pid); return n;
}
function counterTotal(pid) {
  return Object.values(state.days).reduce((n, d) => n + (d.counters?.[pid] || 0), 0);
}

function renderProgressTab() {
  const el = $('#progress');
  if (!el.closest('.pane').classList.contains('active')) return;
  const keepScroll = el.scrollTop;
  const st = streaks();
  const lvl = levelOf(state.xp), a = xpFor(lvl), b = xpFor(lvl + 1);
  const cur = appDayKey();
  const wk = weekKey(cur), lastWk = addDays(wk, -7);

  const urges = state.urges;
  const surfed = urges.filter((u) => u.outcome === 'surfed').length;
  const lapsed = urges.length - surfed;

  el.innerHTML = `
    <div class="pcard">
      <div class="lvl-row"><b>Level ${lvl}</b><span class="faint small">${state.xp - a} / ${b - a} XP to level ${lvl + 1}</span></div>
      <div class="xpbar"><span style="width:${((state.xp - a) / (b - a)) * 100}%"></span></div>
    </div>

    <div class="pcard">
      <h4>Recovery</h4>
      <div class="stat-row">
        <div class="stat"><div class="stat-n">${st.current}</div><div class="stat-l">days clean now</div></div>
        <div class="stat"><div class="stat-n">${st.clean30}<small>/${st.tracked30}</small></div><div class="stat-l">clean, last 30 days</div></div>
        <div class="stat"><div class="stat-n">${surfed}</div><div class="stat-l">urges surfed</div></div>
      </div>
      ${dotStrip(st)}
      <p class="faint small">Best run: ${st.best} day${st.best === 1 ? '' : 's'}. ${urges.length ? `You've ridden out ${Math.round((surfed / urges.length) * 100)}% of the urges you logged.` : 'Press SOS the next time an urge shows up. Every one you log shows you its pattern.'}</p>
    </div>

    <div class="pcard">
      <h4>When urges hit</h4>
      ${urges.length ? urgeClock() + triggerList() : '<p class="faint small">No urges logged yet. After a few, this shows your riskiest hours so you can plan around them.</p>'}
    </div>

    <div class="pcard">
      <h4>This week</h4>
      ${state.projects.map((p) => goalRow(p, wk)).join('')}
    </div>

    <div class="pcard">
      <h4>Focus, last 14 days</h4>
      ${focusBars(cur)}
    </div>

    <div class="pcard">
      <h4>Focus, last 16 weeks</h4>
      ${heatmap(cur)}
    </div>

    <div class="pcard">
      <h4>Sleep window, last 14 nights</h4>
      ${sleepChart(cur)}
    </div>

    <div class="pcard">
      <h4>DSA plan · ${state.dsa.done.length}/${DSA_PLAN.length} items</h4>
      <div class="xpbar dsa"><span style="width:${(state.dsa.done.length / DSA_PLAN.length) * 100}%"></span></div>
      ${dsaUpcoming()}
      <button class="text-btn small" id="progDsaToggle">${progOpen.dsa ? 'Hide' : 'Show'} the whole plan</button>
      ${progOpen.dsa ? dsaFull() : ''}
    </div>

    <div class="pcard">
      <h4>Week vs last week</h4>
      ${weekTable(wk, lastWk)}
    </div>

    <div class="pcard">
      <h4>Last few reviews</h4>
      ${reviews()}
    </div>`;
  el.scrollTop = keepScroll;
}

function dotStrip(st) {
  const cur = appDayKey();
  const cells = [];
  for (let i = 29; i >= 0; i--) {
    const k = addDays(cur, -i);
    const pre = k < state.meta.installed;
    const lapse = st.lapses.has(k);
    const cls = pre ? 'pre' : lapse ? 'lapse' : 'clean';
    const label = parseKey(k).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
    cells.push(`<span class="dot30 ${cls}" data-tip="${label}<br>${pre ? 'Before tracking' : lapse ? 'Slipped' : 'Clean'}"></span>`);
  }
  return `<div class="dots30">${cells.join('')}</div>
    <div class="legend"><span><i class="dot30 clean"></i>Clean</span><span><i class="dot30 lapse"></i>Slipped</span><span><i class="dot30 pre"></i>Not tracked</span></div>`;
}

function urgeClock() {
  const by = Array.from({ length: 24 }, () => ({ s: 0, l: 0 }));
  state.urges.forEach((u) => { const h = new Date(u.t).getHours(); by[h][u.outcome === 'surfed' ? 's' : 'l']++; });
  const max = Math.max(1, ...by.map((x) => x.s + x.l));
  const W = 340, H = 90, bw = W / 24;
  const bars = by.map((x, h) => {
    const hs = (x.s / max) * (H - 4), hl = (x.l / max) * (H - 4);
    const tipTxt = `${pad(h)}:00–${pad((h + 1) % 24)}:00<br>${x.s} surfed · ${x.l} slipped`;
    return `<g data-tip="${tipTxt}">
      <rect x="${h * bw}" y="0" width="${bw}" height="${H}" fill="transparent"/>
      ${x.s ? `<rect x="${h * bw + 1.5}" y="${H - hs}" width="${bw - 3}" height="${hs}" rx="2" fill="${GOOD}"/>` : ''}
      ${x.l ? `<rect x="${h * bw + 1.5}" y="${H - hs - hl - (x.s ? 2 : 0)}" width="${bw - 3}" height="${hl}" rx="2" fill="${BAD}"/>` : ''}
    </g>`;
  }).join('');
  const ticks = [0, 6, 12, 18].map((h) => `<text x="${h * bw + 1}" y="${H + 13}" class="axis">${h === 0 ? '12a' : h === 12 ? '12p' : h < 12 ? h + 'a' : h - 12 + 'p'}</text>`).join('');
  return `<svg class="chart" viewBox="0 0 ${W} ${H + 16}"><line x1="0" x2="${W}" y1="${H + .5}" y2="${H + .5}" class="base"/>${bars}${ticks}</svg>
    <div class="legend"><span><i class="sw" style="background:${GOOD}"></i>Surfed</span><span><i class="sw" style="background:${BAD}"></i>Slipped</span></div>`;
}
function triggerList() {
  const c = {};
  state.urges.forEach((u) => (u.triggers || []).forEach((t) => { c[t] = (c[t] || 0) + 1; }));
  const top = Object.entries(c).sort((a, b) => b[1] - a[1]).slice(0, 5);
  if (!top.length) return '';
  const fixes = state.urges.filter((u) => u.fix).slice(-3).reverse();
  return `<div class="trig">${top.map(([t, n]) => `<span class="chip static">${esc(t)} <b>${n}</b></span>`).join('')}</div>
    ${fixes.length ? `<div class="mini-head">Your own fixes</div><ul class="plain">${fixes.map((u) => `<li>${esc(u.fix)}</li>`).join('')}</ul>` : ''}`;
}

function goalRow(p, wk) {
  const m = weekMins(wk, p.id) + (state.timer?.mode === 'focus' && state.timer.project === p.id ? timerElapsed() : 0);
  const goal = (p.goalH || 0) * 60;
  const pct = goal ? clamp(m / goal, 0, 1) : 0;
  const daysLeft = 7 - ((parseKey(appDayKey()).getDay() + 6) % 7);
  const need = goal > m ? (goal - m) / daysLeft : 0;
  const cnt = dayRec(today).counters[p.id] || 0;
  return `<div class="goal">
    <div class="goal-top"><span class="ptag" style="--pc:${p.color}">${esc(p.name)}</span>
      <span class="small">${fmtH(m)}${goal ? ` / ${p.goalH}h` : ''}</span></div>
    <div class="goal-bar" data-tip="${esc(p.name)}: ${fmtDur(m) || '0m'} this week${goal ? `<br>${need ? fmtDur(need) + '/day to hit the goal' : 'Goal hit!'}` : ''}"><span style="width:${pct * 100}%;background:${p.color}"></span></div>
    <div class="goal-cnt faint small">
      <span>${counterTotal(p.id)} ${esc(p.unit || 'done')} total · ${cnt} today</span>
      <span><button class="cnt-btn" data-cnt="${p.id}" data-d="-1">−</button><button class="cnt-btn" data-cnt="${p.id}" data-d="1">+</button></span>
    </div>
  </div>`;
}

function focusBars(cur) {
  const W = 340, H = 110, n = 14, bw = W / n;
  const days = Array.from({ length: n }, (_, i) => addDays(cur, i - n + 1));
  const data = days.map((k) => {
    const per = state.projects.map((p) => ({ p, m: minsOn(k, 'focus', p.id) }));
    const other = minsOn(k) - per.reduce((s, x) => s + x.m, 0);
    if (other > 0) per.push({ p: { name: 'Other', color: '#8b8f9a' }, m: other });
    return { k, per, total: per.reduce((s, x) => s + x.m, 0) };
  });
  const max = Math.max(120, ...data.map((d) => d.total));
  const bars = data.map((d, i) => {
    let y = H;
    const segs = d.per.filter((x) => x.m > 0).map((x) => {
      const h = Math.max(2, (x.m / max) * (H - 6));
      y -= h;
      const r = `<rect x="${i * bw + 3}" y="${y}" width="${bw - 6}" height="${h}" rx="2" fill="${x.p.color}"/>`;
      y -= 2;
      return r;
    }).join('');
    const lbl = parseKey(d.k).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric' });
    const t = `${lbl}<br>${d.per.filter((x) => x.m).map((x) => `${esc(x.p.name)} ${fmtDur(x.m)}`).join('<br>') || 'No focus'}<br><b>${fmtDur(d.total) || '0m'}</b>`;
    return `<g data-tip="${t}"><rect x="${i * bw}" y="0" width="${bw}" height="${H}" fill="transparent"/>${segs}</g>`;
  }).join('');
  const hLines = [60, 120, 180, 240, 300, 360].filter((m) => m < max).map((m) =>
    `<line x1="0" x2="${W}" y1="${H - (m / max) * (H - 6)}" y2="${H - (m / max) * (H - 6)}" class="grid"/><text x="${W}" y="${H - (m / max) * (H - 6) - 2}" class="axis end">${m / 60}h</text>`).join('');
  const xl = [0, 7, 13].map((i) => `<text x="${i * bw + bw / 2}" y="${H + 13}" class="axis mid">${parseKey(days[i]).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}</text>`).join('');
  const legend = state.projects.map((p) => `<span><i class="sw" style="background:${p.color}"></i>${esc(p.name)}</span>`).join('');
  const total = data.reduce((s, d) => s + d.total, 0);
  return `<svg class="chart" viewBox="0 0 ${W} ${H + 16}">${hLines}<line x1="0" x2="${W}" y1="${H + .5}" y2="${H + .5}" class="base"/>${bars}${xl}</svg>
    <div class="legend">${legend}</div>
    <p class="faint small">${fmtH(total)} in 14 days · ${fmtDur(total / 14) || '0m'} a day on average</p>`;
}

function heatmap(cur) {
  const end = parseKey(cur);
  const start = parseKey(weekKey(cur)); start.setDate(start.getDate() - 15 * 7);
  const cs = 13, gap = 3;
  const cells = [];
  let best = 0, totalDays = 0;
  for (let w = 0; w < 16; w++) for (let d = 0; d < 7; d++) {
    const dt = new Date(start); dt.setDate(dt.getDate() + w * 7 + d);
    if (dt > end) continue;
    const k = dateKey(dt);
    const m = minsOn(k);
    best = Math.max(best, m); if (m >= 60) totalDays++;
    const lvl = m === 0 ? 0 : m < 60 ? 1 : m < 150 ? 2 : m < 270 ? 3 : 4;
    cells.push(`<rect x="${w * (cs + gap)}" y="${d * (cs + gap)}" width="${cs}" height="${cs}" rx="3" class="hm l${lvl}" data-tip="${dt.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })}<br>${fmtDur(m) || 'No focus'}"/>`);
  }
  const W = 16 * (cs + gap), H = 7 * (cs + gap);
  return `<svg class="chart heat" viewBox="0 0 ${W} ${H}">${cells.join('')}</svg>
    <div class="legend"><span>Less</span>${[0, 1, 2, 3, 4].map((l) => `<i class="hmk l${l}"></i>`).join('')}<span>More</span>
    <span class="faint">· 1h, 2.5h, 4.5h steps</span></div>
    <p class="faint small">${totalDays} day${totalDays === 1 ? '' : 's'} with 1h+ focus · best day ${fmtDur(best) || '0m'}</p>`;
}

function sleepChart(cur) {
  // Axis from 20:00 to 12:00 next day (16h)
  const W = 340, rowH = 13, n = 14;
  const lx = 42, cw = W - lx;
  const ax0 = 20 * 60, span = 16 * 60;
  const xOf = (t) => { let m = toMin(t); if (m < ax0) m += 1440; return lx + ((m - ax0) / span) * cw; };
  const rows = [];
  let sum = 0, cnt = 0, wakeSum = 0, wakeCnt = 0;
  for (let i = 0; i < n; i++) {
    const night = addDays(cur, -n + i);       // evening of this day
    const morning = addDays(night, 1);
    const slept = state.days[night]?.slept, wake = state.days[morning]?.wake;
    const y = i * rowH;
    const lbl = parseKey(morning).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric' });
    rows.push(`<text x="0" y="${y + 10}" class="axis">${lbl}</text>`);
    if (slept && wake) {
      const x1 = xOf(slept), x2 = xOf(wake);
      let dur = toMin(wake) - toMin(slept); if (dur < 0) dur += 1440;
      sum += dur; cnt++;
      rows.push(`<rect x="${x1}" y="${y + 3}" width="${Math.max(3, x2 - x1)}" height="${rowH - 5}" rx="3" class="sleepbar" data-tip="${lbl}<br>${fmtTime(slept)} → ${fmtTime(wake)}<br>${fmtDur(dur)} asleep"/>`);
    } else if (wake) {
      rows.push(`<circle cx="${xOf(wake)}" cy="${y + rowH / 2}" r="4" class="wakedot" data-tip="${lbl}<br>Woke ${fmtTime(wake)}"/>`);
    }
    if (wake) { let w = toMin(wake); wakeSum += w; wakeCnt++; }
  }
  const H = n * rowH;
  const goalBed = xOf(state.settings.dayEnd), goalWake = xOf(state.settings.dayStart);
  const ticks = ['22:00', '00:00', '02:00', '06:00', '08:00', '10:00'].map((t) => `<text x="${xOf(t)}" y="${H + 12}" class="axis mid">${fmtTime(t).replace(':00', '')}</text>`).join('');
  return `<svg class="chart" viewBox="0 0 ${W} ${H + 16}">
      <rect x="${goalBed}" y="0" width="${Math.max(0, goalWake - goalBed)}" height="${H}" class="goalband"/>
      ${rows.join('')}${ticks}</svg>
    <div class="legend"><span><i class="sw sleep"></i>Asleep (from launch + bedtime logs)</span><span><i class="sw band"></i>Your target</span></div>
    <p class="faint small">${cnt ? `Average ${fmtDur(sum / cnt)} a night` : 'Log bedtime ("Going to bed now") and your morning launch to fill this in.'}${wakeCnt ? ` · average wake ${fmtTime(fromMin(wakeSum / wakeCnt))}` : ''}</p>`;
}

function dsaUpcoming() {
  const t = dsaToday();
  const up = state.dsa.redos.filter((r) => !r.done).sort((a, b) => a.due.localeCompare(b.due)).slice(0, 6);
  const when = t.doneToday ? (t.jan ? 'Next session' : 'Tomorrow') : t.jan ? 'This session' : 'Today';
  const nxt = t.item
    ? `<div class="small"><span class="faint">${dsaLabel(t)} · ${when}:</span> ${esc(t.item.text)}${t.slid ? ` <span class="faint">(slid ${t.slid}d)</span>` : ''}</div>`
      + (t.jan ? `<div class="faint small">${t.weekSessions}/${DSA_WEEKLY_SESSIONS} sessions this week (internship pace, about 5-6 h)</div>` : '')
    : '<div class="small">Plan complete. Next in plan.md: binary search on the answer, harder sliding window, greedy (March).</div>';
  return nxt + (up.length ? `<div class="mini-head">Redo queue</div><div class="trig">${up.map((r) =>
    `<span class="chip static${r.due <= today ? ' due' : ''}" data-tip="Solved ${r.solved}<br>+${r.round}-day redo${r.retry ? ' (retry)' : ''}">LC ${r.p} · ${r.due === today ? 'today' : parseKey(r.due).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}</span>`).join('')}</div>` : '');
}
function dsaFull() {
  const t = dsaToday();
  const fmtD = (k) => parseKey(k).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric' });
  const li = (it, i) => {
    const d = state.dsa.done.find((x) => x.idx === i);
    let when;
    if (d) when = fmtD(d.date);
    else if (it.phase === 'jan') when = `S${i - DSA_DEC_LEN + 1}`;
    else when = fmtD(t.notStarted ? addDays(state.dsa.start, i) : addDays(today, i - t.idx + (t.doneToday ? 1 : 0)));
    return `<li class="${d ? 'done' : i === t.idx ? 'cur' : ''}"><span class="faint dl-when">${when}</span> ${esc(it.text)}${it.check ? ' <span class="faint">· weekly check</span>' : ''}</li>`;
  };
  const dec = DSA_PLAN.slice(0, DSA_DEC_LEN).map((it, i) => li(it, i)).join('');
  const jan = DSA_PLAN.slice(DSA_DEC_LEN).map((it, i) => li(it, i + DSA_DEC_LEN)).join('');
  return `<div class="mini-head">December · one a day, slides when missed</div><ol class="dsa-list">${dec}</ol>
    <div class="mini-head">January → Feb · internship pace, ${DSA_WEEKLY_SESSIONS} sessions a week</div><ol class="dsa-list">${jan}</ol>
    <p class="faint small">Sources: ${esc(DSA_SOURCE)} and ${esc(DSA_PLAN_SOURCE)}</p>`;
}
function weekStats(wk) {
  const a = parseKey(wk).getTime(), b = a + 7 * 86400000;
  const s = { focus: 0, sessions: 0, surfed: 0, lapsed: 0, launches: 0, bed: 0, tasks: 0 };
  state.sessions.forEach((x) => { if (x.kind === 'focus' && x.start >= a && x.start < b) { s.focus += x.mins; s.sessions++; } });
  state.urges.forEach((u) => { if (u.t >= a && u.t < b) s[u.outcome === 'surfed' ? 'surfed' : 'lapsed']++; });
  for (let i = 0; i < 7; i++) {
    const r = state.days[addDays(wk, i)]; if (!r) continue;
    if (r.launchDone) s.launches++;
    if (r.windDone) s.bed++;
  }
  return s;
}
function weekTable(wk, lastWk) {
  const a = weekStats(wk), b = weekStats(lastWk);
  const row = (label, x, y, fmt = (v) => v, goodUp = true) => {
    const diff = x - y;
    const cls = diff === 0 ? '' : (diff > 0) === goodUp ? 'up' : 'down';
    return `<tr><td>${label}</td><td>${fmt(x)}</td><td class="faint">${fmt(y)}</td><td class="${cls}">${diff === 0 ? '·' : diff > 0 ? '▲' : '▼'}</td></tr>`;
  };
  return `<table class="wk"><thead><tr><th></th><th>This</th><th>Last</th><th></th></tr></thead><tbody>
    ${row('Focus', a.focus, b.focus, (v) => fmtH(v))}
    ${row('Sessions', a.sessions, b.sessions)}
    ${row('Urges surfed', a.surfed, b.surfed)}
    ${row('Slips', a.lapsed, b.lapsed, undefined, false)}
    ${row('Morning launches', a.launches, b.launches)}
    ${row('Bedtimes logged', a.bed, b.bed)}
  </tbody></table>`;
}
function reviews() {
  const ks = Object.keys(state.days).filter((k) => state.days[k].review && (state.days[k].review.win || state.days[k].review.fix)).sort().slice(-4).reverse();
  if (!ks.length) return '<p class="faint small">Fill in the wind-down review each night. Patterns show up here.</p>';
  return ks.map((k) => {
    const r = state.days[k].review;
    return `<div class="rev"><div class="faint small">${parseKey(k).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })}</div>
      ${r.win ? `<div>✓ ${esc(r.win)}</div>` : ''}${r.fix ? `<div class="faint">→ ${esc(r.fix)}</div>` : ''}</div>`;
  }).join('');
}

$('#progress').addEventListener('click', (e) => {
  const c = e.target.closest('[data-cnt]');
  if (c) { bumpCounter(c.dataset.cnt, +c.dataset.d); if (+c.dataset.d > 0) addXP(5); commit(); return; }
  if (e.target.closest('#progDsaToggle')) { progOpen.dsa = !progOpen.dsa; renderProgressTab(); }
});

renderers.push(renderProgressTab);
