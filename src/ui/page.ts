/**
 * The dashboard page: one self-contained HTML document, no external requests.
 */

export function dashboardHtml(version: string): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>GeoLeads — Google Maps leads</title>
<style>
  :root {
    --bg: #f6f7f9; --panel: #fff; --text: #1d2330; --muted: #667085; --line: #e4e7ec;
    --accent: #2f6fde; --accent-soft: #e8f0fe; --good: #12805c; --warn: #b54708; --bad: #c4320a;
  }
  @media (prefers-color-scheme: dark) {
    :root { --bg: #0f1218; --panel: #171b23; --text: #e6e9ef; --muted: #98a2b3; --line: #2a303c; --accent: #6a9cff; --accent-soft: #1d2a44; }
  }
  * { box-sizing: border-box; }
  body { margin: 0; font: 14px/1.45 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; background: var(--bg); color: var(--text); }
  header { display: flex; align-items: baseline; gap: 12px; padding: 18px 28px; border-bottom: 1px solid var(--line); background: var(--panel); }
  header h1 { margin: 0; font-size: 20px; }
  header span { color: var(--muted); }
  main { display: grid; grid-template-columns: 340px 1fr; gap: 20px; padding: 20px 28px; align-items: start; }
  @media (max-width: 900px) { main { grid-template-columns: 1fr; } }
  .panel { background: var(--panel); border: 1px solid var(--line); border-radius: 10px; padding: 18px; }
  label { display: block; font-weight: 600; margin: 14px 0 5px; }
  label:first-child { margin-top: 0; }
  label small { font-weight: 400; color: var(--muted); }
  input[type=text], input[type=number], textarea, select {
    width: 100%; padding: 8px 10px; border: 1px solid var(--line); border-radius: 7px; background: var(--bg); color: var(--text); font: inherit;
  }
  textarea { min-height: 62px; resize: vertical; }
  .row { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
  .check { display: flex; gap: 8px; align-items: center; font-weight: 400; margin: 8px 0 0; }
  details { margin-top: 14px; }
  summary { cursor: pointer; font-weight: 600; color: var(--accent); }
  button { font: inherit; font-weight: 600; border-radius: 7px; padding: 9px 14px; border: 1px solid var(--line); background: var(--panel); color: var(--text); cursor: pointer; }
  button.primary { background: var(--accent); border-color: var(--accent); color: #fff; width: 100%; margin-top: 18px; padding: 11px; }
  button:disabled { opacity: .5; cursor: default; }
  .toolbar { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; margin-bottom: 12px; }
  .toolbar .stat { margin-right: auto; color: var(--muted); }
  .toolbar .stat b { color: var(--text); font-size: 18px; }
  table { width: 100%; border-collapse: collapse; }
  th, td { text-align: left; padding: 8px; border-bottom: 1px solid var(--line); vertical-align: top; }
  th { font-size: 12px; text-transform: uppercase; letter-spacing: .03em; color: var(--muted); }
  td a { color: var(--accent); text-decoration: none; }
  .score { display: inline-block; min-width: 34px; text-align: center; border-radius: 6px; padding: 2px 6px; font-weight: 700; }
  .s-high { background: #d1fadf; color: #05603a; } .s-mid { background: #fef0c7; color: #93370d; } .s-low { background: #fee4e2; color: #912018; }
  .why { color: var(--muted); font-size: 12px; }
  .empty { color: var(--muted); text-align: center; padding: 40px; }
  #log { margin-top: 16px; max-height: 160px; overflow: auto; font: 12px/1.5 ui-monospace, Consolas, monospace; color: var(--muted); white-space: pre-wrap; }
  .lw { color: var(--warn); } .le { color: var(--bad); } .ls { color: var(--good); }
  .note { color: var(--muted); font-size: 12px; margin-top: 10px; }
  .table-wrap { overflow-x: auto; }
</style>
</head>
<body>
<header><h1>GeoLeads</h1><span>Google Maps leads · v${version}</span></header>
<main>
  <form class="panel" id="form">
    <label for="what">What <small>one per line for several</small></label>
    <textarea id="what" name="what" placeholder="dentists" required></textarea>
    <label for="where">Where <small>one city per line, or a list</small></label>
    <textarea id="where" name="where" placeholder="Jaipur"></textarea>
    <select id="lists" aria-label="Built-in city lists"><option value="">…or pick a built-in city list</option></select>
    <div class="row">
      <div><label for="limit">Per city</label><input type="number" id="limit" name="limit" value="20" min="1" max="120"></div>
      <div><label for="format">File</label><select id="format" name="format"><option>xlsx</option><option>csv</option><option>json</option></select></div>
    </div>
    <label for="score">I sell</label>
    <select id="score" name="score">
      <option value="general">Anything (general score)</option>
      <option value="web-design">Websites</option>
      <option value="seo">SEO</option>
      <option value="social-media">Social media</option>
    </select>
    <label class="check"><input type="checkbox" name="emails" checked> Find emails on websites <small>(slower)</small></label>
    <details>
      <summary>Filters and more</summary>
      <label for="website">Website</label>
      <select id="website" name="website"><option value="any">Any</option><option value="without">Only without a website</option><option value="with">Only with a website</option></select>
      <div class="row">
        <div><label for="minRating">Min rating</label><input type="number" id="minRating" name="minRating" step="0.1" min="0" max="5"></div>
        <div><label for="grid">Grid km <small>whole city</small></label><input type="number" id="grid" name="grid" step="0.5" min="0"></div>
      </div>
      <label class="check"><input type="checkbox" name="hasPhone"> Only with a phone</label>
      <label class="check"><input type="checkbox" name="hasEmail"> Only with an email</label>
      <label class="check"><input type="checkbox" name="newOnly"> Only new (not found before)</label>
      <label for="concurrency">Browsers in parallel</label>
      <input type="number" id="concurrency" name="concurrency" value="1" min="1" max="5">
      <label for="message">Message template <small>{name}, {category}, {city}…</small></label>
      <textarea id="message" name="message" placeholder="Hi {name}, I noticed..."></textarea>
    </details>
    <button class="primary" id="start" type="submit">Find leads</button>
    <div class="note" id="output"></div>
  </form>

  <section class="panel">
    <div class="toolbar">
      <div class="stat"><b id="count">0</b> leads <span id="progress"></span></div>
      <button id="pause" type="button" disabled>Pause</button>
      <button id="stop" type="button" disabled>Stop</button>
      <button type="button" data-dl="xlsx">Excel</button>
      <button type="button" data-dl="csv">CSV</button>
      <button type="button" data-dl="json">JSON</button>
    </div>
    <div class="table-wrap">
      <table>
        <thead><tr><th>Score</th><th>Business</th><th>Rating</th><th>Phone</th><th>Email</th><th>Website</th></tr></thead>
        <tbody id="rows"><tr><td colspan="6" class="empty">Results appear here as they are found.</td></tr></tbody>
      </table>
    </div>
    <div id="log"></div>
  </section>
</main>
<script>
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const safeUrl = (u) => /^(https?:|mailto:)/i.test(u || '') ? u : '';
let leads = [];

function scoreClass(s) { return s >= 70 ? 's-high' : s >= 40 ? 's-mid' : 's-low'; }
function render() {
  $('#count').textContent = leads.length;
  if (!leads.length) { $('#rows').innerHTML = '<tr><td colspan="6" class="empty">Results appear here as they are found.</td></tr>'; return; }
  const sorted = [...leads].sort((a, b) => (b.score ?? 0) - (a.score ?? 0));
  $('#rows').innerHTML = sorted.map((b) => '<tr>' +
    '<td><span class="score ' + scoreClass(b.score) + '">' + esc(b.score ?? '') + '</span></td>' +
    '<td><b>' + (safeUrl(b.mapsUrl) ? '<a href="' + esc(b.mapsUrl) + '" target="_blank" rel="noopener">' + esc(b.name) + '</a>' : esc(b.name)) + '</b><br><span class="why">' + esc([b.category, b.city].filter(Boolean).join(' · ')) + '</span><br><span class="why">' + esc(b.scoreReasons) + '</span></td>' +
    '<td>' + (b.rating ? esc(b.rating) + '★ <span class="why">(' + esc(b.reviews ?? 0) + ')</span>' : '') + '</td>' +
    '<td>' + esc(b.phoneIntl || b.phone) + (safeUrl(b.whatsapp) ? '<br><a href="' + esc(b.whatsapp) + '" target="_blank" rel="noopener">WhatsApp</a>' : '') + '</td>' +
    '<td>' + (b.email ? '<a href="mailto:' + esc(b.email) + '">' + esc(b.email) + '</a>' : '') + '</td>' +
    '<td>' + (safeUrl(b.website) ? '<a href="' + esc(b.website) + '" target="_blank" rel="noopener">' + esc(b.website.replace(/^https?:\\/\\/(www\\.)?/, '').replace(/\\/$/, '')) + '</a><br><span class="why">' + esc(b.websiteStatus || '') + '</span>' : '<span class="why">no website</span>') + '</td>' +
    '</tr>').join('');
}
function log(event) {
  const div = document.createElement('div');
  div.className = { warn: 'lw', error: 'le', success: 'ls' }[event.level] || '';
  div.textContent = event.time.slice(11, 19) + '  ' + event.message;
  $('#log').append(div);
  $('#log').scrollTop = $('#log').scrollHeight;
}
function setRunning(running, paused) {
  $('#start').disabled = running;
  $('#stop').disabled = !running;
  $('#pause').disabled = !running;
  $('#pause').textContent = paused ? 'Resume' : 'Pause';
}

fetch('/api/info').then((r) => r.json()).then((info) => {
  for (const name of info.lists) $('#lists').insertAdjacentHTML('beforeend', '<option value="@' + esc(name) + '">@' + esc(name) + '</option>');
  leads = info.leads || [];
  render();
  setRunning(info.running, info.paused);
});
$('#lists').addEventListener('change', (e) => { if (e.target.value) $('#where').value = e.target.value; });

const events = new EventSource('/api/events');
events.addEventListener('lead', (e) => { leads.push(JSON.parse(e.data)); render(); });
events.addEventListener('log', (e) => log(JSON.parse(e.data)));
events.addEventListener('progress', (e) => { const p = JSON.parse(e.data); $('#progress').textContent = '· ' + p.done + '/' + p.total + ' searches'; });
events.addEventListener('state', (e) => { const s = JSON.parse(e.data); setRunning(s.running, s.paused); if (s.output) $('#output').textContent = 'Saving to ' + s.output; });
events.addEventListener('done', (e) => { const d = JSON.parse(e.data); $('#output').textContent = (d.incomplete ? 'Stopped. ' : 'Done. ') + 'Saved: ' + d.files.join(', '); });
events.addEventListener('failed', (e) => log({ level: 'error', time: new Date().toISOString(), message: JSON.parse(e.data).message }));

$('#form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const data = Object.fromEntries(new FormData(e.target));
  for (const k of ['emails', 'hasPhone', 'hasEmail', 'newOnly']) data[k] = !!data[k];
  leads = []; render(); $('#log').innerHTML = ''; $('#progress').textContent = '';
  const res = await fetch('/api/run', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
  const body = await res.json();
  if (!res.ok) log({ level: 'error', time: new Date().toISOString(), message: body.error });
});
$('#stop').addEventListener('click', () => fetch('/api/stop', { method: 'POST' }));
$('#pause').addEventListener('click', () => fetch('/api/pause', { method: 'POST' }));
document.querySelectorAll('[data-dl]').forEach((b) => b.addEventListener('click', () => { location.href = '/api/download?format=' + b.dataset.dl; }));
</script>
</body>
</html>`;
}
