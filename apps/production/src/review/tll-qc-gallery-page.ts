import type { TllGalleryPayload } from "./tll-qc-gallery-data.ts";

function escapeHtml(value: string): string {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
}

export function renderTllQcGalleryHtml(payload: TllGalleryPayload): string {
  const dataJson = JSON.stringify(payload).replaceAll("<", "\\u003c");
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>THE LAST LETTER — Claude QC gallery</title>
  <style>
    :root { --bg:#0a0c10; --panel:#12161e; --border:#2a3444; --text:#e8e4dc; --muted:#8a93a8; --pass:#3d9b6a; --fail:#c44b4b; --warn:#c9923a; --pending:#5a6a85; }
    * { box-sizing: border-box; }
    html, body { height: 100%; margin: 0; overflow: hidden; font-family: system-ui, sans-serif; background: var(--bg); color: var(--text); }
    .shell { display: flex; flex-direction: column; height: 100vh; }
    header { flex: 0 0 auto; padding: 12px 16px; border-bottom: 1px solid var(--border); }
    header h1 { margin: 0 0 6px; font-size: 1.1rem; }
    header p { margin: 0; font-size: 0.78rem; color: var(--muted); }
    .metrics { display: flex; flex-wrap: wrap; gap: 10px; margin-top: 10px; }
    .metric { background: var(--panel); border: 1px solid var(--border); border-radius: 6px; padding: 6px 10px; font-size: 0.72rem; }
    .metric b { display: block; font-size: 0.95rem; }
    main { flex: 1 1 auto; display: flex; flex-direction: column; min-height: 0; padding: 8px 12px 12px; gap: 8px; }
    .section { flex: 1 1 0; min-height: 0; display: flex; flex-direction: column; }
    .section h2 { flex: 0 0 auto; margin: 0 0 4px; font-size: 0.8rem; color: var(--muted); text-transform: uppercase; letter-spacing: 0.04em; }
    .strip { flex: 1 1 auto; display: flex; flex-direction: row; gap: 10px; overflow-x: auto; overflow-y: hidden; align-items: stretch; padding-bottom: 4px; }
    .card { flex: 0 0 auto; width: 168px; background: var(--panel); border: 3px solid var(--border); border-radius: 8px; display: flex; flex-direction: column; cursor: pointer; }
    .card-pass { border-color: var(--pass); }
    .card-fail { border-color: var(--fail); }
    .card-warn { border-color: var(--warn); }
    .card-pending { border-color: var(--pending); }
    .card:hover { filter: brightness(1.05); }
    .card img { width: 100%; height: 120px; object-fit: contain; background: #080a0e; border-radius: 5px 5px 0 0; }
    .card .meta { padding: 6px 8px; font-size: 0.65rem; line-height: 1.35; }
    .card .title { font-weight: 600; font-size: 0.7rem; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .fail-hint { color: var(--fail); font-size: 0.58rem; margin-top: 4px; display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; }
    .warn-hint { color: var(--warn); font-size: 0.58rem; margin-top: 3px; }
    .badge { display: inline-block; padding: 1px 5px; border-radius: 4px; font-weight: 600; text-transform: uppercase; font-size: 0.58rem; }
    .badge-pass { background: rgba(61,155,106,.2); color: var(--pass); }
    .badge-fail { background: rgba(196,75,75,.2); color: var(--fail); }
    .badge-warn { background: rgba(201,146,58,.2); color: var(--warn); }
    .badge-pending { background: rgba(90,106,133,.25); color: var(--pending); }
    dialog { border: 1px solid var(--border); border-radius: 12px; background: #0e1118; color: var(--text); max-width: 720px; width: 92vw; }
    dialog::backdrop { background: rgba(0,0,0,.65); }
    #detail { font-size: 0.85rem; }
    #detail img { max-width: 100%; max-height: 50vh; object-fit: contain; }
    .answer { border-left: 3px solid var(--border); padding: 6px 10px; margin: 6px 0; background: #12151a; font-size: 0.8rem; }
    .answer-pass { border-left-color: var(--pass); }
    .answer-fail { border-left-color: var(--fail); }
    .answer-warn { border-left-color: var(--warn); }
    .note { background: #1a2030; border: 1px solid var(--border); border-radius: 8px; padding: 8px 10px; margin: 10px 0; font-size: 0.78rem; color: var(--muted); }
    .note strong { color: var(--text); }
  </style>
</head>
<body>
<div class="shell">
<header>
  <h1>THE LAST LETTER — Claude Opus QC</h1>
  <p>Batch <span id="batch-id"></span> · green = pass · red = fail · amber = QC uncertainty (not G1) · click for full evidence</p>
  <div class="metrics" id="metrics"></div>
</header>
<main id="main"></main>
</div>
<dialog id="dlg"><form method="dialog"><button style="float:right">Close</button></form><div id="detail"></div></dialog>
<script type="application/json" id="payload">${dataJson}</script>
<script>
const data = JSON.parse(document.getElementById('payload').textContent);
document.getElementById('batch-id').textContent = data.batchId || '(latest submissions)';
const s = data.summary;
document.getElementById('metrics').innerHTML = [
  ['Images', s.images], ['Reviewed', s.reviewed], ['Pass', s.pass], ['Fail', s.fail],
  ['QC uncertainty', s.needsPerson],
  ['Total USD', s.totalCostUsd.toFixed(4)], ['Input tok', s.totalInputTokens], ['Output tok', s.totalOutputTokens],
  ['Cache read', s.totalCacheRead], ['Cache create', s.totalCacheCreate],
].map(([l,v]) => \`<div class="metric"><span>\${l}</span><b>\${v}</b></div>\`).join('');
function badge(v, ws) {
  if (v === 'pass') return '<span class="badge badge-pass">pass</span>';
  if (v === 'fail' || v === 'fix') return '<span class="badge badge-fail">' + (v || 'fail') + '</span>';
  if (v === 'needs_person' || ws === 'needs_person') return '<span class="badge badge-warn">qc?</span>';
  return '<span class="badge badge-pending">pending</span>';
}
function esc(s) { return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;'); }
const dlg = document.getElementById('dlg');
const detail = document.getElementById('detail');
function openItem(it) {
  const cost = it.costUsd != null ? '$' + it.costUsd.toFixed(4) : '—';
  const tok = [it.inputTokens != null ? 'in ' + it.inputTokens : '', it.outputTokens != null ? 'out ' + it.outputTokens : '', it.cacheReadInputTokens ? 'cacheR ' + it.cacheReadInputTokens : ''].filter(Boolean).join(' · ');
  const notes = [it.verdictNote, it.qcUncertaintyNote].filter(Boolean).map(n => '<div class="note">' + esc(n) + '</div>').join('');
  const tech = (it.technical || []).map(t => {
    const cls = t.result === 'pass' ? 'answer-pass' : (t.result === 'fail' ? 'answer-fail' : 'answer');
    return '<div class="answer ' + cls + '"><strong>technical · ' + esc(t.item) + '</strong> ' + esc(t.result) + '<div>' + esc(t.evidence) + '</div></div>';
  }).join('');
  const sem = (it.answers || []).map(a => {
    const cls = a.answer === 'pass' ? 'answer-pass' : (a.answer === 'fail' || a.answer === 'not_visible' ? 'answer-fail' : 'answer-warn');
    return '<div class="answer ' + cls + '"><strong>' + esc(a.item) + '</strong> ' + esc(a.answer) + '<div>' + esc(a.evidence) + '</div></div>';
  }).join('');
  detail.innerHTML = \`<h3>\${esc(it.characterName)} · \${esc(it.stage)}</h3>
    <p>\${esc(it.deliverableType)} · \${badge(it.verdict || 'pending', it.workflowState)} · workflow: \${esc(it.workflowState || '—')} · \${esc(it.submissionId || 'no submission')}</p>
    <p><strong>Cost:</strong> \${cost} · <strong>Tokens:</strong> \${tok || '—'} · <strong>Turns:</strong> \${it.numTurns ?? '—'} · <strong>Checklist:</strong> \${esc(it.checklistVersion || '—')}</p>
    \${notes}
    <figure><img src="\${it.thumbUrl}" alt=""></figure>
    <h4>Fail reasons</h4>
    <ul>\${(it.failReasons && it.failReasons.length) ? it.failReasons.map(r => '<li>' + esc(r) + '</li>').join('') : '<li>None listed (see technical + semantic below).</li>'}</ul>
    <h4>Technical (deterministic)</h4>\${tech || '<p>None recorded.</p>'}
    <h4>Semantic (Claude)</h4>\${sem || '<p>No checklist answers.</p>'}\`;
  dlg.showModal();
}
const main = document.getElementById('main');
for (const sec of data.sections) {
  const wrap = document.createElement('div');
  wrap.className = 'section';
  wrap.innerHTML = '<h2>' + sec.label + ' (' + sec.items.length + ')</h2>';
  const strip = document.createElement('div');
  strip.className = 'strip';
  for (const it of sec.items) {
    const card = document.createElement('div');
    const b = it.border || 'pending';
    card.className = 'card card-' + b;
    const cost = it.costUsd != null ? '$' + it.costUsd.toFixed(3) : '';
    const hint = (it.failReasons && it.failReasons[0]) ? '<div class="fail-hint">' + esc(it.failReasons[0]) + '</div>' : '';
    const warn = it.qcUncertaintyNote ? '<div class="warn-hint">QC uncertainty (not G1)</div>' : '';
    card.innerHTML = '<img src="' + it.thumbUrl + '" loading="lazy" alt=""><div class="meta"><div class="title">' + esc(it.characterName) + ' · ' + esc(it.stage) + '</div>' + badge(it.verdict || 'pending', it.workflowState) + ' ' + cost + hint + warn + '</div>';
    card.onclick = () => openItem(it);
    strip.appendChild(card);
  }
  wrap.appendChild(strip);
  main.appendChild(wrap);
}
</script>
</body>
</html>`;
}