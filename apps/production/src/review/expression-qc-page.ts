import type { ProjectFixture } from "../schemas.ts";
import type { FileAssetStore } from "../storage/fs-store.ts";
import { loadExpressionQcDashboardData, PAGE_BUILD, type ExpressionQcDashboardPayload } from "./expression-qc-dashboard-data.ts";

function escapeHtml(value: string): string {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
}

export function loadExpressionQcDashboardForRequest(input: {
  store: FileAssetStore;
  projectId: string;
  project: ProjectFixture;
  batchId?: string;
}): ExpressionQcDashboardPayload {
  return loadExpressionQcDashboardData(input);
}

export function renderExpressionQcPage(input: { store: FileAssetStore; projectId: string; project: ProjectFixture; batchId?: string }): string {
  const payload = loadExpressionQcDashboardForRequest(input);
  const dataJson = JSON.stringify(payload).replaceAll("<", "\\u003c");
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>The Last Letter — Expression Vision QC</title>
  <meta name="eros-expression-qc-build" content="${PAGE_BUILD}">
  <style>
    :root {
      --bg: #0c0e12;
      --panel: #151a22;
      --panel2: #1c2330;
      --border: #2a3444;
      --text: #e8e4dc;
      --muted: #9aa3b5;
      --pass: #3d9b6a;
      --fail: #c44b4b;
      --uncertain: #c9923a;
      --accent: #8b5a6b;
    }
    * { box-sizing: border-box; }
    body { margin: 0; font-family: "Segoe UI", system-ui, sans-serif; background: radial-gradient(ellipse at top, #1a1520 0%, var(--bg) 55%); color: var(--text); min-height: 100vh; }
    a { color: #c9a8b4; }
    header { padding: 20px 24px 12px; border-bottom: 1px solid var(--border); background: rgba(12,14,18,.92); position: sticky; top: 0; z-index: 10; backdrop-filter: blur(8px); }
    h1 { margin: 0 0 4px; font-size: 1.5rem; font-weight: 600; letter-spacing: 0.02em; }
    .sub { color: var(--muted); font-size: 0.9rem; }
    main { padding: 20px 24px 80px; max-width: 1120px; margin: 0 auto; width: 100%; overflow-x: hidden; }
    .preflight-banner { background: #1a222e; border: 1px solid var(--uncertain); border-left: 4px solid var(--uncertain); border-radius: 10px; padding: 16px 18px; margin: 0 0 20px; line-height: 1.5; font-size: 0.9rem; }
    .preflight-banner strong { color: #f0d090; }
    .metrics { display: grid; grid-template-columns: repeat(auto-fill, minmax(140px, 1fr)); gap: 12px; margin: 16px 0 24px; }
    .metric { background: var(--panel); border: 1px solid var(--border); border-radius: 8px; padding: 12px 14px; }
    .metric b { display: block; font-size: 1.4rem; margin-top: 4px; }
    .metric span { font-size: 0.75rem; text-transform: uppercase; letter-spacing: 0.06em; color: var(--muted); }
    .toolbar { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; margin-bottom: 20px; background: var(--panel); padding: 12px; border-radius: 8px; border: 1px solid var(--border); }
    .toolbar input, .toolbar select { background: var(--panel2); border: 1px solid var(--border); color: var(--text); padding: 8px 10px; border-radius: 6px; min-width: 120px; }
    .toolbar button { background: var(--accent); border: 0; color: #fff; padding: 8px 14px; border-radius: 6px; cursor: pointer; }
    #pending-banner { display: block; width: 100%; margin-bottom: 16px; border-left: 4px solid var(--uncertain); }
    /* Root cause fix: auto-fill + minmax(360px) created 3–4 squeezed columns; cards used row flex without min-width:0 on table parents. */
    .results-grid { display: grid; grid-template-columns: 1fr; gap: 20px; width: 100%; align-items: stretch; }
    @media (min-width: 720px) { .results-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
    .card {
      display: flex; flex-direction: column; align-items: stretch;
      background: var(--panel); border: 1px solid var(--border); border-radius: 12px;
      overflow: hidden; cursor: pointer; transition: border-color .15s, box-shadow .15s;
      min-width: 0; max-width: 100%; isolation: isolate; contain: layout paint;
    }
    .card:hover { border-color: var(--accent); box-shadow: 0 8px 28px rgba(0,0,0,.35); }
    .card-thumb {
      flex: none; width: 100%; min-height: 200px; max-height: 280px;
      background: #12151a; border-bottom: 1px solid var(--border);
      display: flex; align-items: center; justify-content: center; padding: 12px;
    }
    .card-thumb img { width: 100%; max-height: 256px; object-fit: contain; display: block; }
    .card-body { flex: 1; min-width: 0; padding: 14px 16px 16px; display: flex; flex-direction: column; gap: 10px; }
    .card-summary { display: grid; gap: 6px; font-size: 0.8rem; line-height: 1.45; }
    .card-summary div { display: flex; justify-content: space-between; gap: 12px; border-bottom: 1px solid rgba(42,52,68,.6); padding-bottom: 4px; }
    .card-summary dt { color: var(--muted); margin: 0; flex: 0 0 42%; }
    .card-summary dd { margin: 0; text-align: right; overflow-wrap: anywhere; word-break: break-word; flex: 1; }
    .card h2 { margin: 0; font-size: 1.05rem; line-height: 1.3; }
    .card-headline { font-size: 0.8rem; color: #f0d090; line-height: 1.4; margin: 0; }
    .badges { display: flex; flex-wrap: wrap; gap: 6px; }
    .badge { font-size: 0.68rem; font-weight: 700; text-transform: uppercase; padding: 4px 8px; border-radius: 4px; letter-spacing: 0.04em; white-space: nowrap; }
    .badge.pass { background: rgba(61,155,106,.2); color: #7dd4a3; }
    .badge.fail { background: rgba(196,75,75,.25); color: #f0a0a0; }
    .badge.uncertain { background: rgba(201,146,58,.2); color: #f0d090; }
    .badge.orig { background: rgba(120,130,150,.2); color: #c0c8d8; }
    .mono { font-family: ui-monospace, monospace; font-size: 0.65rem; line-height: 1.45; word-break: break-all; color: var(--muted); margin: 0; }
    .card-cta { margin-top: auto; font-size: 0.75rem; color: var(--accent); }
    .modal { display: none; position: fixed; inset: 0; background: rgba(0,0,0,.82); z-index: 100; overflow: auto; padding: 16px; }
    .modal.open { display: block; }
    .modal-inner {
      max-width: 1280px; margin: 0 auto; background: var(--panel); border: 1px solid var(--border);
      border-radius: 14px; padding: 0; overflow: hidden;
      max-height: min(92vh, 960px); display: flex; flex-direction: column;
    }
    .modal-header { display: flex; justify-content: space-between; align-items: center; padding: 16px 20px; border-bottom: 1px solid var(--border); background: var(--panel2); flex-shrink: 0; }
    .modal-header h2 { margin: 0; font-size: 1.25rem; }
    .modal-close { background: transparent; border: 1px solid var(--border); color: var(--text); padding: 8px 14px; border-radius: 6px; cursor: pointer; }
    .modal-layout {
      display: grid; grid-template-columns: minmax(220px, 260px) minmax(0, 1fr);
      flex: 1; min-height: 0; overflow: hidden;
    }
    @media (max-width: 900px) {
      .modal-layout { grid-template-columns: 1fr; grid-template-rows: auto 1fr; }
      .card { flex-direction: column; }
      .card-thumb { flex: none; width: 100%; min-height: 200px; border-right: 0; border-bottom: 1px solid var(--border); }
    }
    .modal-aside {
      padding: 16px; background: #10141c; border-right: 1px solid var(--border);
      overflow-y: auto; min-height: 0;
    }
    .modal-aside img { width: 100%; border-radius: 8px; background: #0a0c10; border: 1px solid var(--border); }
    .modal-main { padding: 16px 20px 24px; min-width: 0; overflow-y: auto; overflow-x: hidden; min-height: 0; }
    .version-pill { display: inline-block; font-size: 0.72rem; padding: 4px 10px; border-radius: 999px; background: rgba(139,90,107,.35); margin-bottom: 12px; }
    .semantic-cards { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 12px; margin: 16px 0; }
    .semantic-card { background: var(--panel2); border: 1px solid var(--border); border-radius: 8px; padding: 12px 14px; }
    .semantic-card h4 { margin: 0 0 8px; font-size: 0.85rem; color: var(--muted); text-transform: uppercase; letter-spacing: 0.05em; }
    .verdict-box { background: var(--panel2); border: 1px solid var(--border); border-radius: 8px; padding: 14px 16px; margin-bottom: 16px; line-height: 1.55; font-size: 0.9rem; }
    .meta-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); gap: 10px; margin: 12px 0 20px; font-size: 0.82rem; }
    .meta-grid div { background: rgba(255,255,255,.03); padding: 10px 12px; border-radius: 6px; border: 1px solid var(--border); }
    .meta-grid strong { display: block; color: var(--muted); font-size: 0.7rem; text-transform: uppercase; margin-bottom: 4px; }
    .tabs { display: flex; gap: 6px; flex-wrap: wrap; margin-bottom: 12px; }
    .tab-btn { background: var(--panel2); border: 1px solid var(--border); color: var(--text); padding: 8px 14px; border-radius: 6px; cursor: pointer; font-size: 0.85rem; }
    .tab-btn.active { background: var(--accent); border-color: var(--accent); color: #fff; }
    .tab-panel { display: none; }
    .tab-panel.active { display: block; }
    .table-scroll { overflow-x: auto; margin: 12px 0; border: 1px solid var(--border); border-radius: 8px; max-width: 100%; -webkit-overflow-scrolling: touch; }
    table.qc-detail-table { width: 100%; border-collapse: collapse; font-size: 0.78rem; table-layout: fixed; min-width: 640px; }
    table.qc-detail-table th, table.qc-detail-table td { border-bottom: 1px solid var(--border); padding: 10px 10px; text-align: left; vertical-align: top; overflow-wrap: anywhere; word-break: break-word; line-height: 1.45; }
    table.qc-detail-table th { background: var(--panel2); color: var(--muted); font-weight: 600; }
    table.qc-detail-table col.col-item { width: 14%; } table.qc-detail-table col.col-must { width: 7%; }
    table.qc-detail-table col.col-expected { width: 18%; } table.qc-detail-table col.col-answer { width: 9%; }
    table.qc-detail-table col.col-evidence { width: 28%; } table.qc-detail-table col.col-reason { width: 14%; } table.qc-detail-table col.col-source { width: 10%; }
    .compare-section { margin-top: 32px; }
    pre.spec { font-size: 0.72rem; overflow: auto; max-height: 200px; background: #0e1118; padding: 12px; border-radius: 8px; border: 1px solid var(--border); }
    .ans-pass { color: #7dd4a3; font-weight: 700; }
    .ans-fail, .ans-not_visible { color: #f0a0a0; font-weight: 700; }
    .provenance { font-size: 0.75rem; color: var(--muted); margin-top: 24px; padding: 12px; border: 1px dashed var(--border); border-radius: 8px; }
    .hidden { display: none !important; }
    @media (max-width: 600px) { .metrics { grid-template-columns: repeat(2, 1fr); } }
  </style>
</head>
<body>
  <header>
    <a href="/the-last-letter">← Studio review</a>
    <h1>The Last Letter — Expression Vision QC</h1>
    <p class="sub">Read-only dashboard · build <code>${PAGE_BUILD}</code> · <span id="loaded-at"></span></p>
  </header>
  <main>
    <div id="pending-banner" class="metric hidden"></div>
    <div id="preflight-banner" class="preflight-banner hidden"></div>
    <div class="metrics" id="metrics"></div>
    <div class="toolbar">
      <select id="batch-select" aria-label="Batch"></select>
      <select id="f-character"><option value="">All characters</option><option value="CHAR_KAVYA">Kavya</option><option value="CHAR_ARJUN">Arjun</option></select>
      <select id="f-expression"><option value="">All expressions</option></select>
      <select id="f-orig"><option value="">Original QC</option><option value="pass">Orig pass</option><option value="fail">Orig fail</option></select>
      <select id="f-vision"><option value="">Vision QC</option><option value="pass">Vision pass</option><option value="fail">Vision fail</option></select>
      <select id="f-outcome"><option value="">Outcome</option><option value="pass">Pass</option><option value="fail_genuine">Genuine fail</option><option value="fail_uncertain">Uncertain</option></select>
      <input id="f-search" type="search" placeholder="Asset ID search" />
    </div>
    <section class="results-grid" id="cards"></section>
    <section class="compare-section" id="compare-section"></section>
    <div class="provenance" id="provenance"></div>
  </main>
  <div class="modal" id="modal" role="dialog" aria-modal="true">
    <div class="modal-inner">
      <div class="modal-header">
        <h2 id="modal-title">Inspection</h2>
        <button type="button" class="modal-close" id="modal-close">Close</button>
      </div>
      <div id="modal-content"></div>
    </div>
  </div>
  <script id="dashboard-data" type="application/json">${dataJson}</script>
  <script>
    const payload = JSON.parse(document.getElementById("dashboard-data").textContent);
    function escape(t) { return String(t).replace(/&/g,"&amp;").replace(/</g,"&lt;"); }
    document.getElementById("loaded-at").textContent = "Data generated " + payload.generatedAt;
    const pending = payload.assets.filter(a => a.pendingAuthorizedReeval);
    const pb = document.getElementById("pending-banner");
    if (pending.length) {
      pb.innerHTML = "<span>Pending authorized re-eval (not run)</span><b>" + pending.map(a => a.characterName + " " + a.expression).join(" · ") + "</b><span class=mono>v1 batch below shows validator uncertainty — not a new evaluation.</span>";
    } else pb.classList.add("hidden");

    const pf = payload.v2SimplePreflight;
    const pfb = document.getElementById("preflight-banner");
    if (payload.v2SimpleBatchId) {
      pfb.classList.remove("hidden");
      pfb.style.borderColor = "var(--pass)";
      pfb.innerHTML = "<strong>v2_simple batch complete</strong> · <code>" + escape(payload.v2SimpleBatchId) + "</code> · " +
        payload.assets.filter(a => a.v2Simple.status === "complete" && a.v2Simple.verdict === "pass").length + "/10 pass under v2_simple (non-authoritative). v1 batch <code>" + escape(payload.v1LegacyBatchId) + "</code> preserved.";
    } else if (pf.visionCallCount > 0) {
      pfb.classList.remove("hidden");
      pfb.innerHTML = "<strong>v2_simple semantic re-evaluation: preflight only (not authorized)</strong><br>" +
        "Checklist <code>" + escape(pf.checklistVersion) + "</code> · Model <code>" + escape(pf.model) + "</code> · " +
        pf.visionCallCount + " Gemini call(s) needed · est. <strong>$" + escape(pf.estimateTotalUsd) + "</strong> total ($" + escape(pf.estimatePerCallUsd) + "/call) · " +
        "Ledger remaining <strong>$" + escape(pf.ledger.remainingUsd) + "</strong> · phrase: <code>" + escape(pf.authorizationPhrase) + "</code><br>" +
        "<span class=mono>" + escape(pf.note) + "</span>";
    }

    const s = payload.summary;
    document.getElementById("metrics").innerHTML = [
      ["Batch", s.batchId.slice(0, 28) + "…"],
      ["Evaluated", s.evaluated],
      ["Pass", s.verdicts.pass],
      ["Fail", s.verdicts.fail],
      ["Uncertain", s.uncertainCount],
      ["Reconcile", s.needsReconcileCount],
      ["Verdict Δ", s.verdictChangedCount],
      ["Batch cost USD", s.batchCostUsd],
      ["Model", s.model || "—"],
    ].map(([label, val]) => "<div class=metric><span>" + label + "</span><b>" + val + "</b></div>").join("");

    const batchSel = document.getElementById("batch-select");
    payload.batches.forEach(b => {
      const opt = document.createElement("option");
      opt.value = b.batchId;
      opt.textContent = b.batchId + (b.complete ? "" : " (incomplete)");
      if (b.batchId === payload.selectedBatchId) opt.selected = true;
      batchSel.appendChild(opt);
    });
    batchSel.addEventListener("change", () => {
      location.href = "/the-last-letter/expression-qc?batch=" + encodeURIComponent(batchSel.value);
    });

    const exprSet = new Set(payload.assets.map(a => a.expression));
    const fExpr = document.getElementById("f-expression");
    [...exprSet].sort().forEach(e => {
      const o = document.createElement("option"); o.value = e; o.textContent = e; fExpr.appendChild(o);
    });

    function badge(cls, text) { return '<span class="badge ' + cls + '">' + text + '</span>'; }
    function outcomeBadge(o) {
      if (o === "pass") return badge("pass", "PASS");
      if (o === "fail_genuine") return badge("fail", "FAIL");
      return badge("uncertain", "UNCERTAIN");
    }

    function renderCards() {
      const fc = document.getElementById("f-character").value;
      const fe = document.getElementById("f-expression").value;
      const fo = document.getElementById("f-orig").value;
      const fv = document.getElementById("f-vision").value;
      const fout = document.getElementById("f-outcome").value;
      const q = document.getElementById("f-search").value.trim().toLowerCase();
      const root = document.getElementById("cards");
      root.innerHTML = "";
      payload.assets.filter(a => {
        if (fc && a.characterCode !== fc) return false;
        if (fe && a.expression !== fe) return false;
        if (fo && a.originalQc.verdict !== fo) return false;
        if (fv && a.visionReeval.verdict !== fv) return false;
        if (fout && a.outcome !== fout) return false;
        if (q && !a.assetId.toLowerCase().includes(q)) return false;
        return true;
      }).forEach(a => {
        const el = document.createElement("article");
        el.className = "card";
        el.dataset.assetId = a.assetId;
        const v2Label = a.v2Simple.status === "complete" ? (a.v2Simple.verdict || "—") : "awaiting authorization";
        const techLocal = a.localTechnical.allPass ? "pass (local CPU)" : "fail: " + a.localTechnical.fails.join(", ");
        const techV1 = a.v1Vision.technicalAllPass ? "pass" : "see detail";
        el.innerHTML =
          '<div class=card-thumb><img src="' + a.imageUrl + '" alt="" loading=lazy></div>' +
          "<div class=card-body>" +
          "<h2>" + a.characterName + " · " + a.expression + "</h2>" +
          "<div class=badges>" + badge("orig", "qc.json " + a.originalQc.verdict) +
          badge(a.v1Vision.verdict === "pass" ? "pass" : "fail", "v1 " + (a.v1Vision.verdict || "—")) +
          badge(a.v2Simple.status === "complete" && a.v2Simple.verdict === "pass" ? "pass" : "uncertain", "v2 " + v2Label) + "</div>" +
          "<dl class=card-summary>" +
          "<div><dt>Asset ID</dt><dd class=mono>" + escape(a.assetId) + "</dd></div>" +
          "<div><dt>v1 identity</dt><dd>" + escape(a.v1Vision.characterIdentity || "—") + "</dd></div>" +
          "<div><dt>v1 expression</dt><dd>" + escape(a.v1Vision.expressionPresent || "—") + "</dd></div>" +
          "<div><dt>v2 identity</dt><dd>" + escape(a.v2Simple.characterIdentity || "—") + "</dd></div>" +
          "<div><dt>v2 expression</dt><dd>" + escape(a.v2Simple.expressionPresent || "—") + "</dd></div>" +
          "<div><dt>Technical</dt><dd>" + escape(a.v2Simple.status === "complete" ? (a.v2Simple.technicalAllPass ? "pass" : "fail") : techLocal) + " · v1 batch " + techV1 + "</dd></div>" +
          "</dl>" +
          (a.failureHeadline ? "<p class=card-headline>" + escape(a.failureHeadline) + "</p>" : "") +
          '<span class="card-cta">Open full QC detail →</span></div>';
        el.addEventListener("click", () => openModal(a));
        root.appendChild(el);
      });
    }

    function rowTable(rows, title) {
      if (!rows.length) return "<p>No rows.</p>";
      let h = "<h3>" + title + "</h3><div class=table-scroll><table class=qc-detail-table><colgroup>" +
        "<col class=col-item><col class=col-must><col class=col-expected><col class=col-answer><col class=col-evidence><col class=col-reason><col class=col-source></colgroup>" +
        "<thead><tr><th>Item</th><th>Must pass</th><th>Expected</th><th>Answer</th><th>Evidence</th><th>Reason</th><th>Source</th></tr></thead><tbody>";
      rows.forEach(r => {
        h += "<tr><td><strong>" + escape(r.label) + "</strong><br><code>" + r.item + "</code></td><td>" + (r.mustPass ? "yes" : "no") + "</td><td>" + escape(r.expected) + "</td><td class=ans-" + r.answer + ">" + r.answer + "</td><td>" + escape(r.evidence) + "</td><td>" + escape(r.reason) + "</td><td>" + escape(r.specSource) + "</td></tr>";
      });
      return h + "</tbody></table></div>";
    }

    function openModal(a) {
      document.getElementById("modal-title").textContent = a.characterName + " — " + a.expression;
      const mc = document.getElementById("modal-content");
      const comp = a.comparison.filter(c => c.changed);
      const compTable = comp.length
        ? "<div class=table-scroll><table class=qc-detail-table><thead><tr><th>Item</th><th>Original</th><th>Vision</th><th>Note</th></tr></thead><tbody>" +
          comp.map(c => "<tr><td>" + escape(c.label) + "</td><td>" + c.originalAnswer + "</td><td>" + c.visionAnswer + "</td><td>" + escape(c.note) + "</td></tr>").join("") + "</tbody></table></div>"
        : "<p>No checklist answer changes between stored qc.json and this vision batch.</p>";
      mc.innerHTML =
        "<div class=modal-layout>" +
        "<aside class=modal-aside>" +
        '<img src="' + a.imageUrl + '" alt="">' +
        "<p class=mono style=margin-top:12px>" + a.assetId + "</p>" +
        "<p class=mono>sha256<br>" + a.sha256 + "</p>" +
        "<div class=badges style=margin-top:12px>" + outcomeBadge(a.outcome) + "</div>" +
        "</aside>" +
        "<div class=modal-main>" +
        "<span class=version-pill>v1 batch checklist: " + escape(a.checklistVersion) + " · Active pipeline: " + escape(a.activePipelineVersion) + " · v2 status: " + escape(a.v2Simple.status) + "</span>" +
        "<div class=verdict-box><strong>Verdict explanation</strong><br>" + escape(a.verdictExplanation) + "</div>" +
        "<div class=semantic-cards>" +
        (a.semanticSimple.characterIdentity ? "<div class=semantic-card><h4>Character identity</h4><p class=ans-" + a.semanticSimple.characterIdentity.answer + "><strong>" + a.semanticSimple.characterIdentity.answer.toUpperCase() + "</strong></p><p>" + escape(a.semanticSimple.characterIdentity.evidence) + "</p></div>" : "") +
        (a.semanticSimple.expressionPresent ? "<div class=semantic-card><h4>Requested expression (" + escape(a.expression) + ")</h4><p class=ans-" + a.semanticSimple.expressionPresent.answer + "><strong>" + a.semanticSimple.expressionPresent.answer.toUpperCase() + "</strong></p><p>" + escape(a.semanticSimple.expressionPresent.evidence) + "</p></div>" : "") +
        "</div>" +
        "<div class=meta-grid>" +
        "<div><strong>Original qc.json</strong>" + a.originalQc.verdict + "</div>" +
        "<div><strong>Effective QC</strong>" + a.effectiveQcVerdict + (a.originalQc.promoted ? " (promotion on file)" : "") + "</div>" +
        "<div><strong>Vision re-eval</strong>" + (a.visionReeval.verdict || "—") + "</div>" +
        "<div><strong>Semantic QC</strong>" + (a.visionReeval.semanticAvailable ? "available" : "not available") + "</div>" +
        "<div><strong>Technical</strong>" + (a.visionReeval.technicalAllPass ? "all pass" : "see checklist") + "</div>" +
        "<div><strong>Provider call</strong>" + (a.visionReeval.providerCallState || "—") + "</div>" +
        "</div>" +
        "<p><strong>Character marks:</strong> " + escape(a.characterMarks) + "</p>" +
        (a.expressionSpec ? "<pre class=spec>" + escape(JSON.stringify(a.expressionSpec, null, 2)) + "</pre>" : "") +
        "<div class=tabs>" +
        '<button type=button class="tab-btn active" data-tab=tab-v2simple>v2_simple checklist</button>' +
        '<button type=button class="tab-btn" data-tab=tab-vision>v1 batch table</button>' +
        '<button type=button class="tab-btn" data-tab=tab-tech>Technical QC</button>' +
        '<button type=button class="tab-btn" data-tab=tab-orig>Original qc.json</button>' +
        (a.checklistVersion.indexOf("v1") >= 0 ? '<button type=button class="tab-btn" data-tab=tab-legacy>Legacy detail items</button>' : "") +
        '<button type=button class="tab-btn" data-tab=tab-diff>Comparison</button>' +
        '<button type=button class="tab-btn" data-tab=tab-repair>Repair history</button>' +
        "</div>" +
        '<div id=tab-v2simple class="tab-panel active">' + (a.v2SimpleChecklist.length ? rowTable(a.v2SimpleChecklist.filter(r => r.checkable), "v2_simple evaluation (latest batch)") : "<p>No v2_simple evaluation on disk for this asset.</p>") + "</div>" +
        '<div id=tab-vision class="tab-panel">' + rowTable(a.visionChecklist.filter(r => r.checkable && !["image_readable","aspect_ratio","not_blank","no_unwanted_text","no_watermark","colour_match","format"].includes(r.item)), "Historical v1_detailed vision batch (" + escape(a.v1Vision.batchId) + ")") + "</div>" +
        '<div id=tab-tech class="tab-panel">' + rowTable(a.v2SimpleChecklist.length ? a.v2SimpleChecklist.filter(r => ["image_readable","aspect_ratio","not_blank","no_unwanted_text","no_watermark","colour_match","format"].includes(r.item)) : a.technicalRows, "Technical QC") + "</div>" +
        (a.checklistVersion.indexOf("v1") >= 0 ? "<div id=tab-legacy class=tab-panel><p class=version-pill>Historical v1_detailed micro-feature rows (not required by current pipeline).</p>" + rowTable(a.visionChecklist.filter(r => r.item.startsWith("expression_") && r.item !== "expression_framing"), "Legacy expression micro-checks") + "</div>" : "") +
        "<div id=tab-orig class=tab-panel>" + rowTable(a.originalChecklist.filter(r => r.checkable), "Stored qc.json merged with spec") + "</div>" +
        "<div id=tab-diff class=tab-panel><h3>Changed items</h3>" + compTable + "</div>" +
        "<div id=tab-repair class=tab-panel>" +
        (a.repairHistory && a.repairHistory.length ? "<ul>" + a.repairHistory.map(e => "<li>#" + e.attemptNo + " " + e.repairAction + " → " + e.assetId + " QC " + e.qcVerdict + "</li>").join("") + "</ul>" : "<p>No repair ladder recorded for this expression slot.</p>") +
        "</div>" +
        "<p class=mono style=margin-top:20px>Provenance: " + (a.provenance.reevalFile || "—") + " · " + a.provenance.placeholderQc + "</p>" +
        "</div></div>";
      mc.querySelectorAll(".tab-btn").forEach(btn => btn.addEventListener("click", () => {
        mc.querySelectorAll(".tab-btn").forEach(b => b.classList.remove("active"));
        mc.querySelectorAll(".tab-panel").forEach(p => p.classList.remove("active"));
        btn.classList.add("active");
        document.getElementById(btn.dataset.tab).classList.add("active");
      }));
      document.getElementById("modal").classList.add("open");
      document.body.style.overflow = "hidden";
    }

    function closeModal() {
      document.getElementById("modal").classList.remove("open");
      document.body.style.overflow = "";
    }
    document.getElementById("modal-close").onclick = closeModal;
    document.getElementById("modal").onclick = (e) => { if (e.target.id === "modal") closeModal(); };
    ["f-character","f-expression","f-orig","f-vision","f-outcome","f-search"].forEach(id => document.getElementById(id).addEventListener("input", renderCards));
    const cmp = document.getElementById("compare-section");
    cmp.innerHTML = "<h2>v1_detailed vs v2_simple</h2><p class=sub>Checklist v2_simple: mandatory semantic <code>character_identity</code> + <code>requested_expression_present</code>; technical CPU checks separate.</p><div class=table-scroll><table class=qc-detail-table><thead><tr><th>Image</th><th>qc.json</th><th>v1 batch</th><th>v2 identity</th><th>v2 expression</th><th>v2 technical</th><th>v2 final</th></tr></thead><tbody>" +
      payload.assets.map(a => "<tr><td>" + escape(a.characterName + " " + a.expression) + "<br><code>" + escape(a.assetId) + "</code></td>" +
        "<td>" + escape(a.originalQc.verdict) + "</td><td>" + escape(a.v1Vision.verdict || "—") + "</td>" +
        "<td>" + escape(a.v2Simple.characterIdentity || "—") + "</td><td>" + escape(a.v2Simple.expressionPresent || "—") + "</td>" +
        "<td>" + (a.v2Simple.technicalAllPass === true ? "pass" : a.v2Simple.technicalAllPass === false ? "fail" : "—") + "</td><td><strong>" + (a.v2Simple.verdict || "not run") + "</strong></td></tr>").join("") +
      "</tbody></table></div>";
    renderCards();

    document.getElementById("provenance").innerHTML = "<strong>Data provenance</strong><br>Store root: <code>" + payload.dataRoots.storeRoot + "</code><br>Vision dir: <code>" + payload.dataRoots.visionProjectDir + "</code><br>" +
      "Batch pointer: <code>" + s.provenance.latestBatchPointer + "</code><br>Batch dir: <code>" + s.provenance.batchDir + "</code><br>Summary: <code>" + (s.provenance.batchSummaryPath || "missing") + "</code><br>Ledger: <code>" + s.provenance.ledgerPath + "</code><br>" +
      "Reload with <code>?batch=</code> to inspect history. API: <code>/the-last-letter/expression-qc/data</code>";
  </script>
</body>
</html>`;
}