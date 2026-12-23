import type { ProjectFixture } from "../schemas.ts";
import type { FileAssetStore } from "../storage/fs-store.ts";
import { loadClaudeQcDashboardData, CLAUDE_QC_DASHBOARD_BUILD, type ClaudeQcDashboardPayload } from "./claude-qc-dashboard-data.ts";

function escapeHtml(value: string): string {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
}

export function renderClaudeQcDashboardHtml(payload: ClaudeQcDashboardPayload): string {
  const dataJson = JSON.stringify(payload).replaceAll("<", "\\u003c");
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Claude Opus QC — The Last Letter</title>
  <meta name="eros-claude-qc-build" content="${CLAUDE_QC_DASHBOARD_BUILD}">
  <style>
    :root { --bg:#0c0e12; --panel:#151a22; --border:#2a3444; --text:#e8e4dc; --muted:#9aa3b5; --pass:#3d9b6a; --fail:#c44b4b; --warn:#c9923a; }
    body { margin:0; font-family:system-ui,sans-serif; background:var(--bg); color:var(--text); }
    header { padding:20px 24px; border-bottom:1px solid var(--border); position:sticky; top:0; background:rgba(12,14,18,.95); }
  main { max-width:1100px; margin:0 auto; padding:24px; }
    .metrics { display:grid; grid-template-columns:repeat(auto-fill,minmax(130px,1fr)); gap:12px; margin:16px 0; }
    .metric { background:var(--panel); border:1px solid var(--border); border-radius:8px; padding:12px; }
    .metric b { font-size:1.3rem; display:block; }
    .metric span { font-size:.72rem; color:var(--muted); text-transform:uppercase; }
    .card { background:var(--panel); border:1px solid var(--border); border-radius:12px; margin-bottom:24px; overflow:hidden; }
    .card h2 { margin:16px 16px 8px; font-size:1.15rem; }
    .images { display:grid; gap:16px; padding:16px; grid-template-columns:1fr; }
    @media(min-width:800px){ .images { grid-template-columns:1fr 1fr; } }
    figure { margin:0; background:#0a0c10; border:1px solid var(--border); border-radius:8px; padding:8px; }
    figure figcaption { font-size:.75rem; color:var(--muted); margin-bottom:8px; }
    figure img { width:100%; height:auto; max-height:480px; object-fit:contain; display:block; cursor:zoom-in; }
    table { width:100%; border-collapse:collapse; font-size:.85rem; }
    th,td { border-top:1px solid var(--border); padding:8px 12px; vertical-align:top; }
    th { text-align:left; color:var(--muted); width:28%; }
    .verdict-pass { color:var(--pass); }
    .verdict-fail { color:var(--fail); }
    .verdict-warn { color:var(--warn); }
    .answers { padding:0 16px 16px; }
    .answer { border-left:3px solid var(--border); padding:8px 12px; margin:8px 0; background:#12151a; }
  </style>
</head>
<body>
<header>
  <h1>Claude Opus QC results</h1>
  <p class="sub">The Last Letter · batch <span id="batch-id"></span> · build ${escapeHtml(CLAUDE_QC_DASHBOARD_BUILD)}</p>
</header>
<main id="app"></main>
<script type="application/json" id="payload">${dataJson}</script>
<script>
const data = JSON.parse(document.getElementById('payload').textContent);
document.getElementById('batch-id').textContent = data.batchId || '(latest)';
const app = document.getElementById('app');
const s = data.summary;
app.innerHTML = \`<div class="metrics">
  <div class="metric"><span>Reviewed</span><b>\${s.reviewed}</b></div>
  <div class="metric"><span>Pass</span><b class="verdict-pass">\${s.pass}</b></div>
  <div class="metric"><span>Fail</span><b class="verdict-fail">\${s.fail}</b></div>
  <div class="metric"><span>Needs person</span><b class="verdict-warn">\${s.needsPerson}</b></div>
  <div class="metric"><span>Pending</span><b>\${s.blockedOrPending}</b></div>
  <div class="metric"><span>QC spend USD</span><b>\${s.totalCostUsd.toFixed(4)}</b></div>
</div>\`;
for (const row of data.rows) {
  const vc = row.verdict === 'pass' ? 'verdict-pass' : (row.verdict === 'fail' || row.verdict === 'fix') ? 'verdict-fail' : 'verdict-warn';
  const imgs = [
    \`<figure><figcaption>Target · \${row.stage}</figcaption><img src="\${row.targetImageUrl}" alt="target" loading="lazy"></figure>\`,
    ...row.referenceImageUrls.map(r => \`<figure><figcaption>Reference · \${r.label}</figcaption><img src="\${r.url}" alt="ref" loading="lazy"></figure>\`),
    ...row.faceCropUrls.map(c => \`<figure><figcaption>Face crop · \${c.label}</figcaption><img src="\${c.url}" alt="crop" loading="lazy"></figure>\`),
  ].join('');
  const answers = row.answers.map(a => \`<div class="answer"><strong>\${a.item}</strong> · \${a.answer} · conf \${a.confidence ?? '—'}<div>\${a.evidence}</div></div>\`).join('') || '<p>No Claude Opus submission yet.</p>';
  const card = document.createElement('section');
  card.className = 'card';
  card.innerHTML = \`<h2>\${row.characterName}</h2>
    <table>
      <tr><th>Asset</th><td>\${row.assetId}</td></tr>
      <tr><th>Stage</th><td>\${row.stage} (\${row.deliverableType})</td></tr>
      <tr><th>Claude verdict</th><td class="\${vc}">\${row.verdict || 'pending'}</td></tr>
      <tr><th>Workflow</th><td>\${row.workflowState || '—'}</td></tr>
      <tr><th>Historical qc.json</th><td>\${row.historicalQcVerdict}</td></tr>
      <tr><th>Submission</th><td>\${row.submissionId || '—'}</td></tr>
      <tr><th>Recorded</th><td>\${row.recordedAt || '—'}</td></tr>
      <tr><th>Model</th><td>\${row.model}</td></tr>
      <tr><th>Target hash</th><td style="font-size:.75rem;word-break:break-all">\${row.targetSha256}</td></tr>
      <tr><th>Live cost USD</th><td>\${row.liveCostUsd != null ? row.liveCostUsd.toFixed(4) : '—'}</td></tr>
      <tr><th>Submission history</th><td>\${(row.submissionHistory || []).map(h => h.submissionId + ' · ' + h.verdict + ' · ' + h.recordedAt).join('<br>') || '—'}</td></tr>
    </table>
    <div class="images">\${imgs}</div>
    <div class="answers"><h3>Checklist answers</h3>\${answers}</div>\`;
  app.appendChild(card);
}
document.querySelectorAll('figure img').forEach(img => img.addEventListener('click', () => window.open(img.src, '_blank')));
</script>
</body>
</html>`;
}

export function renderClaudeQcDashboardPage(input: {
  store: FileAssetStore;
  project: ProjectFixture;
  batchId?: string;
  assetIds: string[];
}): string {
  return renderClaudeQcDashboardHtml(loadClaudeQcDashboardData(input));
}