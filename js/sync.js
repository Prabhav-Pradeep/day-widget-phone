'use strict';
/* ======================================================================
   Sync between the desktop widget and the phone, through one secret
   GitHub gist. Each device keeps the last state both sides agreed on
   (the "base") and does a three-way merge on every sync:
   - records with an id (tasks, sessions, urges, redos...) merge per item,
     deletions included
   - XP and daily counters are added up, so both devices' points count
   - anything else changed on both sides: this device's edit wins
   The token and gist id stay in this device's local storage, never in the gist.
   ====================================================================== */

const IS_WEB = !window.widget;
const SYNC_KEY = 'dw-sync', BASE_KEY = 'dw-sync-base';
const GIST_FILE = 'day-widget.json';
const GIST_DESC = 'Day Widget sync (private data, do not share)';
const PHONE_REPO = 'day-widget-phone';
const TOKEN_URL = 'https://github.com/settings/personal-access-tokens/new';

let syncCfg = (() => { try { return JSON.parse(localStorage.getItem(SYNC_KEY) || 'null') || {}; } catch { return {}; } })();
const saveSyncCfg = () => { try { localStorage.setItem(SYNC_KEY, JSON.stringify(syncCfg)); } catch {} };
const loadBase = () => { try { return JSON.parse(localStorage.getItem(BASE_KEY) || 'null'); } catch { return null; } };
const saveBase = (b) => { try { localStorage.setItem(BASE_KEY, JSON.stringify(b)); } catch {} };
const syncOn = () => !!(syncCfg.token && syncCfg.gist);

/* ---------------- three-way merge ---------------- */
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
function canon(v) {
  if (Array.isArray(v)) return '[' + v.map(canon).join(',') + ']';
  if (isObj(v)) return '{' + Object.keys(v).filter((k) => v[k] !== undefined).sort().map((k) => JSON.stringify(k) + ':' + canon(v[k])).join(',') + '}';
  return v === undefined ? 'u' : JSON.stringify(v);
}
const same = (a, b) => canon(a) === canon(b);
const ADDITIVE = /^(xp|days\.[^.]+\.counters\.[^.]+)$/;
const keyed = (a) => a.every((x) => isObj(x) && (x.id != null || x.idx != null));
const keyOf = (x) => (x.id != null ? 'i' + x.id : 'x' + x.idx);

function merge3(base, local, remote, path = '') {
  if (same(local, remote)) return local;
  if (same(base, local)) return remote;
  if (same(base, remote)) return local;
  if (typeof local === 'number' && typeof remote === 'number' && ADDITIVE.test(path)) {
    return local + remote - (typeof base === 'number' ? base : 0);
  }
  if (isObj(local) && isObj(remote)) {
    const b = isObj(base) ? base : {};
    const out = {};
    for (const k of new Set([...Object.keys(local), ...Object.keys(remote)])) {
      const v = merge3(b[k], local[k], remote[k], path ? `${path}.${k}` : k);
      if (v !== undefined) out[k] = v;
    }
    return out;
  }
  if (Array.isArray(local) && Array.isArray(remote) && keyed(local) && keyed(remote)) {
    const b = Array.isArray(base) ? base.filter(isObj) : [];
    const bm = new Map(b.map((x) => [keyOf(x), x]));
    const lm = new Map(local.map((x) => [keyOf(x), x]));
    const rm = new Map(remote.map((x) => [keyOf(x), x]));
    const order = [...remote.map(keyOf), ...local.map(keyOf).filter((k) => !rm.has(k))];
    const out = [];
    for (const k of order) {
      const v = merge3(bm.get(k), lm.get(k), rm.get(k), path + '[]');
      if (v !== undefined) out.push(v);
    }
    return out;
  }
  return local;
}

/* ---------------- GitHub API ---------------- */
async function gh(path, opts = {}) {
  const r = await fetch('https://api.github.com' + path, {
    ...opts, cache: 'no-store',
    headers: {
      Authorization: 'Bearer ' + syncCfg.token,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      ...(opts.body ? { 'Content-Type': 'application/json' } : {}),
    },
  });
  if (!r.ok) {
    const e = new Error('GitHub ' + r.status);
    e.status = r.status;
    try { e.message = `GitHub ${r.status}: ${(await r.json()).message}`; } catch {}
    throw e;
  }
  return r.status === 204 ? null : r.json();
}
async function readRemote() {
  const g = await gh('/gists/' + syncCfg.gist);
  const f = g.files?.[GIST_FILE];
  if (!f) return null;
  let text = f.content;
  if (f.truncated) text = await (await fetch(f.raw_url, { cache: 'no-store' })).text();
  return text ? JSON.parse(text) : null;
}
const writeRemote = (data) => gh('/gists/' + syncCfg.gist, {
  method: 'PATCH', body: JSON.stringify({ files: { [GIST_FILE]: { content: JSON.stringify(data) } } }),
});

/* ---------------- sync loop ---------------- */
let syncing = null, again = false, syncTimer = null, syncErr = '';
const snapshot = () => JSON.parse(JSON.stringify({ ...state, timer: state.timer ?? null }));

function syncSoon(ms = 4000) {
  if (!syncOn()) return;
  clearTimeout(syncTimer);
  syncTimer = setTimeout(() => syncNow(), ms);
}

async function syncNow() {
  if (!syncOn()) return;
  if (syncing) { again = true; return syncing; }
  syncing = (async () => {
    setSyncStatus('Syncing…');
    try {
      const local = snapshot();
      const remote = await readRemote();
      const base = loadBase();
      let merged;
      if (!remote) merged = local;
      // A device joining for the first time takes what's in the gist, unless it has real history of its own
      else if (!base) merged = (local.sessions.length || local.urges.length) ? merge3({}, local, remote) : remote;
      else merged = merge3(base, local, remote);
      if (!remote || !same(merged, remote)) await writeRemote(merged);
      saveBase(merged);
      // Anything changed here while we were talking to GitHub is merged on top
      const now = snapshot();
      const next = same(now, local) ? merged : merge3(local, now, merged);
      if (!same(next, now)) {
        const before = canon(now);
        migrate(next);
        normalize();
        api.save(state);
        if (canon(snapshot()) !== before) { render(); renderLevel(); }
      }
      syncCfg.last = Date.now(); saveSyncCfg();
      syncErr = '';
      setSyncStatus();
    } catch (e) {
      syncErr = e.status === 401 ? 'Token rejected or expired. Paste a new one.' : e.status === 404 ? 'Sync gist not found (deleted?). Reconnect.' : navigator.onLine === false ? 'Offline. Will sync when back online.' : String(e.message || e);
      setSyncStatus();
    } finally {
      syncing = null;
      if (again) { again = false; syncSoon(1500); }
    }
  })();
  return syncing;
}

function setSyncStatus(text) {
  const el = $('#syncStatus');
  if (!el) return;
  if (text) { el.textContent = text; el.className = 'small faint'; return; }
  if (syncErr) { el.textContent = syncErr; el.className = 'small err'; return; }
  el.textContent = syncCfg.last ? `Synced ${new Date(syncCfg.last).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}` : 'Not synced yet';
  el.className = 'small faint';
}

/* ---------------- connecting ---------------- */
async function connectSync(token, gistId) {
  syncCfg = { token: token.trim(), gist: gistId || null };
  const me = await gh('/user');
  syncCfg.login = me.login;
  if (!syncCfg.gist) {
    const list = await gh('/gists?per_page=100');
    const found = list.find((g) => g.files?.[GIST_FILE] && g.description === GIST_DESC);
    if (found) syncCfg.gist = found.id;
    else {
      const g = await gh('/gists', { method: 'POST', body: JSON.stringify({ description: GIST_DESC, public: false, files: { [GIST_FILE]: { content: JSON.stringify(snapshot()) } } }) });
      syncCfg.gist = g.id;
      saveBase(snapshot());
    }
  }
  saveSyncCfg();
  await syncNow();
}
function disconnectSync() {
  syncCfg = {}; saveSyncCfg();
  try { localStorage.removeItem(BASE_KEY); } catch {}
}

const b64url = (s) => btoa(unescape(encodeURIComponent(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64url = (s) => decodeURIComponent(escape(atob(s.replace(/-/g, '+').replace(/_/g, '/'))));
const phoneBase = () => `https://${syncCfg.login.toLowerCase()}.github.io/${PHONE_REPO}/`;
const phoneLink = () => phoneBase() + '#dwlink=' + b64url(JSON.stringify({ t: syncCfg.token, g: syncCfg.gist }));

// Phone side: a link from the desktop QR code carries the token in the #fragment (never sent to a server)
async function takeLinkFromHash() {
  const m = /#dwlink=([\w-]+)/.exec(location.hash);
  if (!m) return false;
  history.replaceState(null, '', location.pathname + location.search);
  try {
    const { t, g } = JSON.parse(unb64url(m[1]));
    try { localStorage.removeItem(BASE_KEY); } catch {}
    await connectSync(t, g);
    toast('Phone linked. Everything is synced.');
  } catch (e) { toast('Could not link: ' + (e.message || e)); }
  return true;
}

/* ---------------- publishing the phone app (desktop only) ---------------- */
const TOKEN_EDIT_URL = 'https://github.com/settings/personal-access-tokens';
// Returns 'live' if Pages is (being) switched on, or 'manual' if the user has to flip it on in the repo settings.
async function publishPhoneApp(onStep) {
  const owner = syncCfg.login, repo = PHONE_REPO;
  let info;
  try { info = await gh(`/repos/${owner}/${repo}`); }
  catch (e) {
    if (e.status === 404) throw new Error(`Can't see a repository named "${repo}". Create it (public), or edit the token and add it under Repository access.`);
    throw e;
  }
  const branch = info.default_branch || 'main';
  const files = await api.phoneFiles();
  files.push({ path: '.nojekyll', b64: '' });
  let i = 0;
  for (const f of files) {
    onStep && onStep(`Uploading ${++i}/${files.length}: ${f.path}`);
    let sha;
    try { sha = (await gh(`/repos/${owner}/${repo}/contents/${f.path}?ref=${branch}`)).sha; }
    catch (e) { if (e.status === 403) throw contentsErr(); if (e.status !== 404 && e.status !== 409) throw e; }
    try {
      await gh(`/repos/${owner}/${repo}/contents/${f.path}`, {
        method: 'PUT', body: JSON.stringify({ message: `Day Widget phone app: ${f.path}`, content: f.b64, branch, ...(sha ? { sha } : {}) }),
      });
    } catch (e) { if (e.status === 403) throw contentsErr(); throw e; }
  }
  syncCfg.published = Date.now(); saveSyncCfg();
  onStep && onStep('Turning on GitHub Pages…');
  try { await gh(`/repos/${owner}/${repo}/pages`); return 'live'; } catch {}
  try {
    await gh(`/repos/${owner}/${repo}/pages`, { method: 'POST', body: JSON.stringify({ build_type: 'legacy', source: { branch, path: '/' } }) });
    return 'live';
  } catch (e) {
    if (e.status === 409) return 'live';            // already on
    if (e.status === 403 || e.status === 404) return 'manual'; // token may not switch Pages on: fine, it's one click
    throw e;
  }
}
function contentsErr() {
  return new Error(`Step "upload files" was refused: the token can't write to ${PHONE_REPO}. Edit the token (link at the end), make sure ${PHONE_REPO} is under Repository access and Contents is "Read and write", save, then press Publish again. The token itself doesn't change.`);
}

/* ---------------- settings UI ---------------- */
function qrSVG(text) {
  try { const q = qrcode(0, 'M'); q.addData(text); q.make(); return q.createSvgTag({ cellSize: 4, margin: 3, scalable: true }); }
  catch { return ''; }
}

function renderSyncBox() {
  const box = $('#syncBox');
  if (!box) return;
  if (!syncOn()) {
    box.innerHTML = IS_WEB ? `
      <p class="faint small">Scan the QR code from the desktop widget (Settings → Phone sync) to link this phone. Or paste the token and gist id here.</p>
      <label class="field wide"><span>GitHub token</span><input type="password" id="syTok" autocomplete="off"></label>
      <label class="field wide"><span>Gist id</span><input id="syGist" autocomplete="off"></label>
      <div class="row"><button class="solid-btn" id="syConnect">Link</button></div>
      <p class="small" id="syncStatus"></p>` : `
      <ol class="sync-steps small">
        <li>On GitHub, create a <b>public</b> repository named <code>${PHONE_REPO}</code> (<a href="https://github.com/new" target="_blank">github.com/new</a>). It holds only the app's code, none of your data.</li>
        <li>Create a <a href="${TOKEN_URL}" target="_blank">fine-grained token</a>. Under <i>Repository access</i>, pick <b>Only select repositories → ${PHONE_REPO}</b>. Under <i>Repository permissions</i>, set <b>Contents</b> to Read and write (Pages too, if you want the app to switch Pages on by itself). Under <i>Account permissions</i>, set <b>Gists</b> to Read and write. Give it the longest expiry offered.</li>
        <li>Paste it here. Your data goes to a <b>secret gist</b>: unlisted, but readable by anyone who gets its URL.</li>
      </ol>
      <label class="field wide"><span>GitHub token</span><input type="password" id="syTok" placeholder="github_pat_…" autocomplete="off"></label>
      <div class="row"><button class="solid-btn" id="syConnect">Connect</button></div>
      <p class="small" id="syncStatus"></p>`;
    $('#syConnect').onclick = async () => {
      const t = $('#syTok').value.trim(); if (!t) return;
      setSyncStatus('Connecting…');
      try { await connectSync(t, IS_WEB ? $('#syGist').value.trim() : null); renderSyncBox(); toast('Sync connected'); }
      catch (e) { disconnectSync(); syncErr = String(e.message || e); setSyncStatus(); }
    };
    setSyncStatus();
    return;
  }
  box.innerHTML = `
    <div class="sync-row"><span>Connected as <b>@${esc(syncCfg.login || '?')}</b></span><span id="syncStatus" class="small faint"></span></div>
    <div class="row wrap">
      <button class="text-btn" id="sySync">Sync now</button>
      ${IS_WEB ? '' : `<button class="solid-btn" id="syPublish">${syncCfg.published ? 'Update phone app' : 'Publish phone app'}</button>`}
      ${IS_WEB || !syncCfg.published ? '' : '<button class="text-btn" id="syQR">Link phone (QR)</button>'}
      <button class="text-btn" id="syOff">Disconnect</button>
    </div>
    <p class="small faint" id="syStep"></p>
    <div id="syQRBox"></div>`;
  setSyncStatus();
  $('#sySync').onclick = () => syncNow();
  $('#syOff').onclick = () => { disconnectSync(); renderSyncBox(); toast('Sync disconnected on this device'); };
  $('#syPublish') && ($('#syPublish').onclick = async (e) => {
    e.target.disabled = true;
    try {
      const how = await publishPhoneApp((s) => { $('#syStep').textContent = s; });
      renderSyncBox();
      if (how === 'manual') {
        $('#syStep').innerHTML = `Files uploaded. One click left: open <a href="https://github.com/${esc(syncCfg.login)}/${PHONE_REPO}/settings/pages" target="_blank">the repo's Pages settings</a>, set <b>Source: Deploy from a branch</b>, <b>Branch: main</b>, folder <b>/ (root)</b>, and press <b>Save</b>. Wait a minute, then scan the QR code below.`;
      } else {
        $('#syStep').textContent = 'Published. GitHub takes about a minute to put it online the first time.';
      }
      showQR();
    } catch (err) {
      $('#syStep').innerHTML = esc(String(err.message || err)) + (/token/i.test(String(err.message)) ? ` <a href="${TOKEN_EDIT_URL}" target="_blank">Your tokens</a>` : '');
      $('#syStep').className = 'small err';
    }
    e.target.disabled = false;
  });
  $('#syQR') && ($('#syQR').onclick = showQR);
}
function showQR() {
  const link = phoneLink();
  $('#syQRBox').innerHTML = `
    <div class="qr">${qrSVG(link)}</div>
    <p class="small">Scan with your phone's camera. The link carries your token, so <b>don't share or screenshot it</b>. After it opens, use the browser menu → <b>Add to Home screen</b>.</p>
    <div class="row wrap"><button class="text-btn" id="syCopy">Copy link</button><button class="text-btn" id="syHideQR">Hide</button></div>
    <p class="faint small">App address: ${esc(phoneBase())}</p>`;
  $('#syCopy').onclick = async () => { try { await navigator.clipboard.writeText(link); toast('Copied. Paste it only on your own phone.'); } catch { toast('Copy failed'); } };
  $('#syHideQR').onclick = () => { $('#syQRBox').innerHTML = ''; };
}

/* ---------------- boot ---------------- */
async function syncBoot() {
  if (IS_WEB) {
    document.body.classList.add('web');
    if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
    if (await takeLinkFromHash()) return;
  }
  // syncNow() is a no-op until sync is connected, so these are safe to set up regardless
  setInterval(() => { if (document.visibilityState === 'visible') syncNow(); }, 60000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') syncNow(); });
  window.addEventListener('online', () => syncNow());
  await syncNow();
}
