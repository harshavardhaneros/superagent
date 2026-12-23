import type { TllV2ReqcDashboardPayload } from "./tll-v2-reqc-dashboard-data.ts";
import { TLL_V2_REQC_DASHBOARD_BUILD } from "./tll-v2-reqc-dashboard-data.ts";

function escapeHtml(value: string): string {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
}

export function renderTllV2ReqcDashboardPage(payload: TllV2ReqcDashboardPayload): string {
  const dataJson = JSON.stringify(payload).replaceAll("<", "\\u003c");
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>EROS look-dev QC — TLL + Blue Hour</title>
  <meta name="eros-tll-v2-reqc-build" content="${TLL_V2_REQC_DASHBOARD_BUILD}">
  <style>
    :root { --bg:#0a0d11; --panel:#141a24; --border:#2c384c; --text:#ece8df; --muted:#97a3b8; --pass:#3d9b6a; --fail:#c44b4b; --warn:#c9923a; }
    * { box-sizing: border-box; }
    body { margin:0; font-family:system-ui,sans-serif; background:var(--bg); color:var(--text); padding:12px 14px 24px; }
    header { border-bottom:1px solid var(--border); padding-bottom:10px; margin-bottom:14px; }
    header h1 { margin:0 0 6px; font-size:1.05rem; }
    .meta { font-size:.75rem; color:var(--muted); line-height:1.5; }
    .summary { display:flex; flex-wrap:wrap; gap:8px 18px; font-size:.8rem; margin-top:8px; }
  .summary b.pass { color:var(--pass); }
    .summary b.fail { color:var(--fail); }
    section { margin-bottom:22px; }
    h2 { font-size:.78rem; text-transform:uppercase; letter-spacing:.06em; color:var(--muted); margin:0 0 8px; }
    .row {
      display:grid;
      grid-template-columns: repeat(auto-fill, minmax(168px, 1fr));
      gap:10px;
    }
    .card {
      background:var(--panel); border:1px solid var(--border); border-radius:10px;
      display:flex; flex-direction:column; cursor:pointer; overflow:hidden; min-height:220px;
    }
    .card.is-fail { border-color:rgba(196,75,75,.55); }
    .card.is-excluded { opacity:.82; border-style:dashed; }
    .card-head { padding:6px 8px; font-size:.62rem; }
    .card-head .title { font-weight:600; }
    .card-head .sub { color:var(--muted); margin-top:2px; }
    .badges { display:flex; gap:5px; align-items:center; margin-top:4px; }
    .badge { font-size:.58rem; font-weight:700; text-transform:uppercase; padding:1px 5px; border-radius:4px; }
    .badge-pass { background:rgba(61,155,106,.2); color:var(--pass); }
    .badge-fail { background:rgba(196,75,75,.2); color:var(--fail); }
    .badge-pending { background:rgba(107,124,255,.15); color:#8b9cff; }
    .badge-excluded { background:rgba(201,146,58,.15); color:var(--warn); }
    .cost { margin-left:auto; font-variant-numeric:tabular-nums; color:var(--muted); }
    .imgbox { flex:1; min-height:120px; background:#0c1018; display:flex; align-items:center; justify-content:center; padding:4px; }
    .imgbox img { max-width:100%; max-height:140px; object-fit:contain; }
    .snippet { font-size:.55rem; color:var(--muted); padding:4px 8px 8px; line-height:1.25; max-height:2.5em; overflow:hidden; }
    #modal { display:none; position:fixed; inset:0; background:rgba(0,0,0,.72); align-items:center; justify-content:center; z-index:20; padding:16px; }
    #modal.open { display:flex; }
    .modal-panel { background:var(--panel); border:1px solid var(--border); border-radius:12px; max-width:720px; width:100%; max-height:90vh; overflow:auto; padding:14px 16px; }
    .modal-panel h3 { margin:0 0 8px; font-size:.95rem; }
    .modal-panel pre { font-size:.7rem; white-space:pre-wrap; background:#0c1018; padding:8px; border-radius:8px; }
    .check { margin:8px 0; padding:8px; border:1px solid var(--border); border-radius:8px; font-size:.72rem; }
  </style>
</head>
<body>
<header>
  <h1>THE LAST LETTER · Claude Opus re-QC</h1>
  <div class="meta">Batch <strong id="batch-id"></strong> · dry manifest <span id="dry-id"></span>
    <span id="hist"></span></div>
  <div class="summary" id="summary"></div>
</header>
<div id="sections"></div>
<div id="modal" role="dialog"><div class="modal-panel" id="modal-body"></div></div>
<script type="application/json" id="payload">${dataJson}</script>
<script>
const data = JSON.parse(document.getElementById('payload').textContent);
document.getElementById('batch-id').textContent = data.liveBatchId;
document.getElementById('dry-id').textContent = data.dryManifestBatchId;
if (data.historicalLiveBatchId) {
  document.getElementById('hist').innerHTML = ' · historical <code>'+data.historicalLiveBatchId+'</code> (unchanged)';
}
const s = data.summary;
document.getElementById('summary').innerHTML =
  'Total <b>'+s.totalAssets+'</b> · Opus <b class="pass">'+s.pass+' pass</b> / <b class="fail">'+s.fail+' fail</b> · '+
  'Audit pass <b class="pass">'+(s.auditPass??'—')+'</b> / fail <b class="fail">'+(s.auditFail??'—')+'</b> / uncertain '+(s.auditUncertain??'—')+
  ' · Groups A/B/C/D '+(s.groupA??0)+'/'+(s.groupB??0)+'/'+(s.groupC??0)+'/'+(s.groupD??0)+
  ' · $'+s.totalCostUsd.toFixed(2)+' · tokens in/out/cacheR/cacheC '+
  s.totalInputTokens+'/'+s.totalOutputTokens+'/'+s.totalCacheReadTokens+'/'+s.totalCacheCreationTokens;
function addProjectHeader(dataBlock, title) {
  if (!dataBlock) return;
  const ld = dataBlock.lookDev;
  const counts = Object.entries(dataBlock.assetCounts).map(([k,v])=>k+': '+v+(dataBlock.qcPassByType[k]!=null?' ('+dataBlock.qcPassByType[k]+' pass)':'')).join(' · ');
  const rev = dataBlock.handoffBinding ? (' · hand-off rev '+dataBlock.handoffBinding.bibleRev) : '';
  const hdr = document.createElement('header');
  hdr.innerHTML = '<h1>'+title+'</h1><div class="meta">G1-ready: <strong>'+(ld.complete?'yes':'no')+'</strong> · blockers: '+(ld.blockers.length||'none')+rev+'</div><div class="summary">Assets: '+counts+'</div>';
  document.body.insertBefore(hdr, document.getElementById('sections'));
}
addProjectHeader(data.prj1147, 'PRJ_1147_CALL · pipeline status');
addProjectHeader(data.blueHour, 'THE BLUE HOUR · pipeline status');

function badge(row) {
  if (row.eligibility==='excluded') return '<span class="badge badge-excluded">excluded</span>';
  const v = row.verdict;
  if (v==='pass') return '<span class="badge badge-pass">pass</span>';
  if (v==='fail'||v==='fix') return '<span class="badge badge-fail">fail</span>';
  if (row.workflowState==='needs_person') return '<span class="badge badge-pending">needs_person</span>';
  return '<span class="badge badge-pending">pending</span>';
}

function snippet(row) {
  if (row.eligibility==='excluded') return row.exclusionReason || 'Technical exclusion';
  const fails = (row.answers||[]).filter(a=>a.answer==='fail'||a.answer==='not_visible');
  if (!fails.length) return row.verdict==='pass' ? 'Checks passed' : '';
  return fails.map(a=>a.item+': '+a.evidence.slice(0,80)).join(' · ');
}

function card(row) {
  const cost = row.liveCostUsd != null ? '$'+row.liveCostUsd.toFixed(3) : '—';
  const img = row.eligibility==='excluded' ? '' :
    '<div class="imgbox"><img src="'+row.targetImageUrl+'" alt=""></div>';
  const cls = 'card'+(row.verdict==='fail'?' is-fail':'')+(row.eligibility==='excluded'?' is-excluded':'');
  return '<article class="'+cls+'" data-id="'+row.assetId+'">'+
    '<div class="card-head"><div class="title">'+row.characterName+'</div>'+
    '<div class="sub">'+row.stage+' · '+row.assetId.slice(4,12)+'…'+(row.validatedClassification?' · '+row.validatedClassification:'')+'</div>'+
    '<div class="badges">'+badge(row)+'<span class="cost">'+cost+'</span></div></div>'+
    img+'<div class="snippet">'+snippet(row)+'</div></article>';
}

function section(title, rows) {
  return '<section><h2>'+title+' ('+rows.length+')</h2><div class="row">'+rows.map(card).join('')+'</div></section>';
}

const sec = data.sections;
document.getElementById('sections').innerHTML =
  section('Character design options', sec.character_design)+
  section('Reference views', sec.reference_views)+
  section('Expression sets', sec.expression_sets);

const allRows = [...sec.character_design,...sec.reference_views,...sec.expression_sets];
const byId = Object.fromEntries(allRows.map(r=>[r.assetId,r]));

document.querySelectorAll('.card').forEach(el=>{
  el.addEventListener('click', ()=>{
    const row = byId[el.getAttribute('data-id')];
    if (!row) return;
    let refs = row.referenceImageUrls.map(r=>r.assetId.slice(4,12)+' ('+r.label+')').join(', ') || '—';
    if (data.canonicalApprovedDesign && data.canonicalApprovedDesign[row.entityCode]) {
      refs = 'canonical design '+data.canonicalApprovedDesign[row.entityCode].assetId.slice(4,12)+'…';
    }
    let body = '<h3>'+row.characterName+' · '+row.stage+'</h3>'+
      '<p>Asset <code>'+row.assetId+'</code> · checklist '+row.checklistVersion+' · identity ref: '+refs+'</p>'+
      '<p><strong>Opus verdict:</strong> '+(row.opusBatchVerdict||row.verdict||'—')+
      (row.independentVerdict?' · <strong>Audit:</strong> '+row.independentVerdict+' ('+(row.validatedClassification||'')+')':'')+
      (row.opusFailureJustified===false?' · <em>Opus fail not justified</em>':row.opusFailureJustified===true?' · Opus fail justified':'')+'</p>';
    if (row.auditExplanation) body += '<div class="check"><strong>Independent assessment</strong><pre>'+escapeHtml(row.auditExplanation)+'</pre></div>';
    if (row.repairFeedback) body += '<div class="check"><strong>Repair feedback (Group B)</strong><pre>'+escapeHtml(row.repairFeedback)+'</pre></div>';
    if (row.productionReqcVerdict) {
      body += '<p><strong>Production re-QC:</strong> '+row.productionReqcVerdict+'</p>';
    }
    if (row.adjudicatedVerdict) {
      body += '<p><strong>Adjudicated verdict:</strong> '+row.adjudicatedVerdict+' (append-only; historical Opus unchanged)</p>';
    }
    if (row.effectiveVerdict) {
      body += '<p><strong>Effective status:</strong> '+row.effectiveVerdict+(row.humanReviewRequired?' · <em>human review required</em>':'')+'</p>';
    }
    if (row.currentAcceptedAssetId && row.currentAcceptedAssetId !== row.assetId) {
      body += '<p><strong>Accepted asset:</strong> <code>'+row.currentAcceptedAssetId+'</code></p>';
    }
    if (row.repairSmoke && row.repairSmoke.childImageUrl) {
      body += '<p><strong>Scar repair smoke</strong> · '+row.repairSmoke.repairStatus+' · post-repair QC '+row.repairSmoke.postRepairVerdict+
        ' · gen $'+(row.repairSmoke.generationCostUsd??0)+' + QC $'+(row.repairSmoke.postRepairQcCostUsd??0)+'</p>'+
        '<div style="display:flex;gap:8px;flex-wrap:wrap"><figure><figcaption>Original</figcaption><img src="'+row.targetImageUrl+'" style="max-height:200px"></figure>'+
        '<figure><figcaption>Repaired</figcaption><img src="'+row.repairSmoke.childImageUrl+'" style="max-height:200px"></figure></div>';
    }
    if (row.costBreakdown) {
      const delta = row.costBreakdown.reconciliationDeltaUsd;
      body += '<p>Cost: input $'+row.costBreakdown.inputCostUsd.toFixed(4)+' · output $'+
        row.costBreakdown.outputCostUsd.toFixed(4)+' · cache read $'+row.costBreakdown.cacheReadCostUsd.toFixed(4)+
        ' · cache create $'+row.costBreakdown.cacheCreationCostUsd.toFixed(4)+' · token-derived $'+
        (row.costBreakdown.tokenDerivedTotalUsd?.toFixed(4) ?? '—')+' · provider total $'+
        row.costBreakdown.totalActualUsd.toFixed(4)+' ('+row.costBreakdown.usageSource+')'+
        (delta != null ? ' · reconciliation Δ $'+delta.toFixed(4)+' (provider uses bundled/discounted pricing)' : '')+'</p>';
    }
    if (row.checklistVersionLabelMismatch) {
      body += '<p><strong>Checklist label:</strong> persisted version id differs from <code>character_design_v2_simple</code>; semantic items matched spec.</p>';
    }
    if (row.tokenUsage) {
      body += '<p>Tokens in/out/cacheR/cacheC: '+[row.tokenUsage.input,row.tokenUsage.output,row.tokenUsage.cacheRead,row.tokenUsage.cacheCreation].join(' / ')+'</p>';
    }
    (row.answers||[]).forEach(a=>{
      body += '<div class="check"><strong>'+a.item+'</strong> → '+a.answer+(a.confidence!=null?' ('+a.confidence+')':'')+
        '<pre>'+a.evidence+'</pre></div>';
    });
  if ((row.technicalResults||[]).length) {
      body += '<p><strong>Technical</strong></p>';
      row.technicalResults.forEach(t=>{
        body += '<div class="check">'+t.item+': '+t.result+' <pre>'+(t.evidence||'')+'</pre></div>';
      });
    }
    document.getElementById('modal-body').innerHTML = body;
    document.getElementById('modal').classList.add('open');
  });
});
document.getElementById('modal').addEventListener('click', e=>{
  if (e.target.id==='modal') document.getElementById('modal').classList.remove('open');
});
</script>
</body>
</html>`;
}