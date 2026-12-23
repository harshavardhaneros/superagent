import {
  loadPrj1147Gallery,
  type GalleryDeliverableSlot,
  type GalleryImageRow,
  type GalleryStageBlock,
  type SlotOutcomeBucket,
} from "./prj-1147-gallery-data.ts";
import type { FileAssetStore } from "../storage/fs-store.ts";
import type { ProjectFixture } from "../schemas.ts";
import { prj1147ApprovedDesignAssetId } from "../qc/prj-1147-approved-designs.ts";
import { prj1147ApprovedDesignAssetId } from "../qc/prj-1147-approved-designs.ts";

type GalleryPayload = ReturnType<typeof loadPrj1147Gallery>;

function esc(s: string): string {
  return s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll('"', "&quot;");
}

const OUTCOME_LABEL: Record<SlotOutcomeBucket, string> = {
  pass_first: "Pass · first generation",
  pass_after_repair: "Pass · after repair",
  fail_first: "Fail · not repaired",
  fail_after_repair: "Fail · still failing after repair",
  pending_review: "Pending · QC in progress",
  missing: "Missing · not generated",
};

const OUTCOME_CLASS: Record<SlotOutcomeBucket, string> = {
  pass_first: "badge pass",
  pass_after_repair: "badge pass-repair",
  fail_first: "badge fail",
  fail_after_repair: "badge fail-repair",
  pending_review: "badge pending",
  missing: "badge missing",
};

const BUCKET_ORDER: SlotOutcomeBucket[] = [
  "pass_first",
  "pass_after_repair",
  "fail_first",
  "fail_after_repair",
  "pending_review",
  "missing",
];

function thumb(row: GalleryImageRow, small = false): string {
  const cls = small ? "thumb sm" : "thumb";
  return `<a class="${cls}" href="${row.imageUrl}" target="_blank" rel="noopener"><img src="${row.imageUrl}" alt="" loading="lazy"/></a>`;
}

function verdictCell(row: GalleryImageRow): string {
  return `<span class="v g">${esc(row.geminiVerdict ?? "—")}</span>
    <span class="v ch">${esc(row.claudeHistoricalVerdict ?? "—")}</span>
    <span class="v cc">${esc(row.claudeCorrectedVerdict ?? "—")}</span>
    <span class="v e">${esc(row.effectiveVerdict ?? "—")}</span>
    <span class="v src">${esc(row.qcVerdictSource ?? "—")}</span>`;
}

function slotRow(slot: GalleryDeliverableSlot): string {
  const c = slot.canonical;
  const failText = c?.claudeFailureSummary ?? c?.geminiFailureSummary ?? "";
  const designId = slot.stageId === "reference_views" && c ? prj1147ApprovedDesignAssetId(c.entityCode) : undefined;
  const designThumb = designId
    ? `<div class="meta-line">Stage 1 design: <a href="/image/PRJ_1147_CALL/${designId}" target="_blank" rel="noopener">${esc(designId.slice(0, 16))}…</a></div>`
    : "";
  const designId = slot.stageId === "reference_views" && c ? prj1147ApprovedDesignAssetId(c.entityCode) : undefined;
  const designThumb = designId
    ? `<div class="meta-line">Stage 1 design: <a href="/image/PRJ_1147_CALL/${designId}" target="_blank" rel="noopener">${esc(designId.slice(0, 16))}…</a></div>`
    : "";
  const historyBlock =
    slot.history.length > 0
      ? `<details class="hist"><summary>${slot.history.length} prior attempt(s)</summary><div class="history">${slot.history.map((h) => thumb(h, true)).join("")}</div></details>`
      : "";

  return `<tr class="slot ${esc(slot.outcome)}">
    <td class="preview">${c ? thumb(c) : `<span class="no-img">—</span>`}</td>
    <td class="id">
      <strong>${esc(slot.title)}</strong>
      <span class="deliv">${esc(slot.deliverableId)}</span>
      ${slot.requiredVisual ? `<span class="req"><strong>Expected:</strong> ${esc(slot.requiredVisual.slice(0, 180))}${slot.requiredVisual.length > 180 ? "…" : ""}</span>` : ""}
      ${designThumb}
      ${designThumb}
      ${c?.geminiFailureSummary && c.geminiFailureSummary.toLowerCase().includes("laptop") && slot.stageId === "props" && !(slot.requiredVisual ?? "").toLowerCase().includes("laptop") ? `<span class="warn-hist">Historical Gemini QC used wrong prop requirement (laptop); use corrected Claude column.</span>` : ""}
      ${historyBlock}
    </td>
    <td><span class="${OUTCOME_CLASS[slot.outcome]}">${esc(OUTCOME_LABEL[slot.outcome])}</span>
      ${slot.repairAttemptCount > 0 ? `<div class="meta-line">${slot.repairAttemptCount} repair step(s)</div>` : ""}</td>
    <td class="verdicts">${c ? verdictCell(c) : "—"}</td>
    <td class="reason">${failText ? esc(failText.slice(0, 280)) : "<span class='muted'>—</span>"}
      ${c && c.criterionAnswers.length ? `<details class="crit"><summary>Criterion detail (${c.criterionAnswers.length})</summary><ul>${c.criterionAnswers.map((a) => `<li><strong>${esc(a.item)}</strong> · ${esc(a.answer)} — ${esc(a.evidence.slice(0, 200))}</li>`).join("")}</ul></details>` : ""}</td>
  </tr>`;
}

function stageSummaryCards(stage: GalleryStageBlock): string {
  return `<div class="stage-stats">
    <div class="mini"><span class="n">${stage.manifestTotal}</span><span class="l">Slots</span></div>
    <div class="mini pass"><span class="n">${stage.finalPass}</span><span class="l">Final pass</span></div>
    <div class="mini fail"><span class="n">${stage.finalFail}</span><span class="l">Final fail</span></div>
    <div class="mini"><span class="n">${stage.passAfterRepair}</span><span class="l">Fixed by repair</span></div>
    <div class="mini warn"><span class="n">${stage.failAfterRepair}</span><span class="l">Failed after repair</span></div>
    <div class="mini"><span class="n">${stage.pendingReview}</span><span class="l">Pending QC</span></div>
    <div class="mini"><span class="n">${stage.missing}</span><span class="l">Missing</span></div>
  </div>`;
}

function stageSection(stage: GalleryStageBlock): string {
  const groups = BUCKET_ORDER.map((bucket) => ({
    bucket,
    slots: stage.slots.filter((s) => s.outcome === bucket),
  })).filter((g) => g.slots.length > 0);

  const groupHtml = groups
    .map(
      (g) => `<div class="outcome-group">
      <h3><span class="${OUTCOME_CLASS[g.bucket]}">${esc(OUTCOME_LABEL[g.bucket])}</span> (${g.slots.length})</h3>
      <table class="slots"><thead><tr>
        <th>Image</th><th>Deliverable</th><th>Status</th><th>Gemini / Claude hist / Claude corrected / Effective</th><th>Failure reason</th>
      </tr></thead><tbody>${g.slots.map(slotRow).join("")}</tbody></table>
    </div>`,
    )
    .join("");

  return `<section class="stage" id="stage-${esc(stage.stageId)}">
    <header class="stage-head">
      <h2>${esc(stage.title)}</h2>
      ${stageSummaryCards(stage)}
    </header>
    ${groupHtml || `<p class="muted">No manifest slots in this stage.</p>`}
  </section>`;
}

function globalSummary(totals: GalleryPayload["totals"]): string {
  return `<div class="hero-stats">
    <div class="hero-card total"><span class="big">${totals.manifestSlots}</span><span>Manifest images</span></div>
    <div class="hero-card pass"><span class="big">${totals.finalPass}</span><span>Final passed</span></div>
    <div class="hero-card fail"><span class="big">${totals.finalFail}</span><span>Final failed</span></div>
    <div class="hero-card"><span class="big">${totals.passFirst}</span><span>Pass on 1st try</span></div>
    <div class="hero-card"><span class="big">${totals.passAfterRepair}</span><span>Pass after repair</span></div>
    <div class="hero-card warn"><span class="big">${totals.failAfterRepair}</span><span>Fail after repair</span></div>
    <div class="hero-card"><span class="big">${totals.failFirst}</span><span>Fail · no repair yet</span></div>
    <div class="hero-card"><span class="big">${totals.pendingReview}</span><span>Pending QC</span></div>
    <div class="hero-card"><span class="big">${totals.repairSlotsTouched}</span><span>Slots with repairs</span></div>
  </div>`;
}

function stageNav(stages: GalleryStageBlock[]): string {
  return `<nav class="stage-nav">${stages
    .map(
      (s) =>
        `<a href="#stage-${esc(s.stageId)}">${esc(s.title)} <span class="pill ${s.finalFail > 0 ? "bad" : "ok"}">${s.finalPass}/${s.manifestTotal}</span></a>`,
    )
    .join("")}</nav>`;
}

export function renderPrj1147GalleryPage(payload: GalleryPayload): string {
  const binding = payload.handoffBinding;
  const body = payload.stagePipeline.map(stageSection).join("");
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/>
  <title>PRJ_1147_CALL · Look-dev dashboard</title>
  <style>
  :root{--bg:#0a0c10;--panel:#12161e;--border:#2a3340;--text:#e8ecf2;--muted:#8b97a8;--pass:#3dba7a;--pass-dim:#1a3d2e;--fail:#e85d5d;--fail-dim:#3d1a1a;--warn:#e8b84a;--pending:#6aa8ff}
  *{box-sizing:border-box}
  body{font-family:system-ui,-apple-system,sans-serif;background:var(--bg);color:var(--text);margin:0;line-height:1.45}
  a{color:#7eb8ff}
  .wrap{max-width:1200px;margin:0 auto;padding:16px 20px 48px}
  h1{font-size:1.35rem;font-weight:650;margin:0 0 6px}
  .sub{color:var(--muted);font-size:0.85rem;margin-bottom:16px}
  .hero-stats{display:grid;grid-template-columns:repeat(auto-fill,minmax(130px,1fr));gap:10px;margin:16px 0 24px}
  .hero-card{background:var(--panel);border:1px solid var(--border);border-radius:10px;padding:12px;text-align:center}
  .hero-card .big{display:block;font-size:1.75rem;font-weight:700;font-variant-numeric:tabular-nums}
  .hero-card span{font-size:0.72rem;color:var(--muted);text-transform:uppercase;letter-spacing:.04em}
  .hero-card.pass .big{color:var(--pass)}
  .hero-card.fail .big{color:var(--fail)}
  .hero-card.warn .big{color:var(--warn)}
  .hero-card.total .big{color:#c4d4ff}
  .stage-nav{display:flex;flex-wrap:wrap;gap:8px;position:sticky;top:0;z-index:5;background:rgba(10,12,16,.92);backdrop-filter:blur(8px);padding:10px 0;border-bottom:1px solid var(--border);margin-bottom:20px}
  .stage-nav a{font-size:0.8rem;color:var(--text);text-decoration:none;padding:6px 10px;border-radius:8px;border:1px solid var(--border);background:var(--panel)}
  .stage-nav a:hover{border-color:#4a5a70}
  .pill{font-size:0.68rem;margin-left:4px;padding:2px 6px;border-radius:999px;background:#1e2836}
  .pill.ok{color:var(--pass)}
  .pill.bad{color:var(--fail)}
  .stage{margin-bottom:40px}
  .stage-head{margin-bottom:16px}
  .stage-head h2{font-size:1.05rem;margin:0 0 12px;font-weight:600}
  .stage-stats{display:flex;flex-wrap:wrap;gap:8px}
  .mini{background:var(--panel);border:1px solid var(--border);border-radius:8px;padding:8px 12px;min-width:88px}
  .mini .n{display:block;font-size:1.25rem;font-weight:700;font-variant-numeric:tabular-nums}
  .mini .l{font-size:0.65rem;color:var(--muted);text-transform:uppercase}
  .mini.pass .n{color:var(--pass)}
  .mini.fail .n{color:var(--fail)}
  .mini.warn .n{color:var(--warn)}
  .outcome-group{margin-bottom:20px}
  .outcome-group h3{font-size:0.82rem;font-weight:600;margin:0 0 8px}
  table.slots{width:100%;border-collapse:collapse;font-size:0.78rem;background:var(--panel);border:1px solid var(--border);border-radius:10px;overflow:hidden}
  table.slots th,table.slots td{padding:10px;border-bottom:1px solid var(--border);vertical-align:top;text-align:left}
  table.slots th{background:#161b24;color:var(--muted);font-weight:600;font-size:0.7rem;text-transform:uppercase}
  table.slots tr:last-child td{border-bottom:none}
  .thumb{display:block;width:72px;border-radius:6px;overflow:hidden;border:1px solid var(--border)}
  .thumb.sm{width:48px;display:inline-block;margin:2px}
  .thumb img{width:100%;aspect-ratio:3/4;object-fit:cover;background:#222}
  .id strong{display:block}
  .deliv{color:var(--muted);font-size:0.68rem;word-break:break-all}
  .req{display:block;color:#9aa8bb;font-size:0.68rem;margin-top:4px}
  .badge{display:inline-block;padding:3px 8px;border-radius:6px;font-size:0.68rem;font-weight:600}
  .badge.pass{background:var(--pass-dim);color:var(--pass)}
  .badge.pass-repair{background:#1a3340;color:#5dceae}
  .badge.fail{background:var(--fail-dim);color:var(--fail)}
  .badge.fail-repair{background:#402020;color:#ff9999}
  .badge.pending{background:#1a2840;color:var(--pending)}
  .badge.missing{background:#282828;color:#aaa}
  .verdicts .v{display:block;font-variant-numeric:tabular-nums}
  .verdicts .g::before{content:"Gemini ";color:var(--muted);font-size:0.65rem}
  .verdicts .c::before{content:"Claude ";color:var(--muted);font-size:0.65rem}
  .verdicts .ch::before{content:"Claude hist ";color:var(--muted);font-size:0.65rem}
  .verdicts .cc::before{content:"Claude fix ";color:var(--muted);font-size:0.65rem}
  .verdicts .e::before{content:"Effective ";color:var(--muted);font-size:0.65rem}
  .verdicts .src::before{content:"Source ";color:var(--muted);font-size:0.65rem}
  .warn-hist{display:block;color:var(--warn);font-size:0.68rem;margin-top:4px}
  .reason{color:#d4a8a8;max-width:320px}
  .muted{color:var(--muted)}
  .meta-line{font-size:0.65rem;color:var(--muted);margin-top:4px}
  .hist{margin-top:6px;font-size:0.68rem}
  .hist summary{cursor:pointer;color:#7eb8ff}
  .history{display:flex;flex-wrap:wrap;gap:4px;margin-top:6px}
  .no-img{color:var(--muted)}
  </style></head><body><div class="wrap">
  <h1>PRJ_1147_CALL · Stage look-dev dashboard</h1>
  <p class="sub">One row per manifest deliverable (88 slots). <strong>Expressions</strong> are not in manifest scope (handoff rev 57 has no expression-sheet deliverables; 161 items await G1). Effective QC = corrected Claude → historical Claude → Gemini (historical, may be wrong on props before packet fix).
    Hand-off rev ${esc(String(binding?.bibleRev ?? "?"))} · sha ${esc(binding?.sha256?.slice(0, 12) ?? "?")}…
    ${payload.opusBatchId ? ` · Opus batch ${esc(payload.opusBatchId)}` : ""}</p>
  ${payload.publicGalleryNote ? `<p class="sub"><strong>Public mirror:</strong> <a href="${esc(payload.publicGalleryNote)}/prj1147">${esc(payload.publicGalleryNote)}/prj1147</a></p>` : ""}
  ${globalSummary(payload.totals)}
  ${stageNav(payload.stagePipeline)}
  ${body}
  </div></body></html>`;
}

export function prj1147GalleryPayload(store: FileAssetStore, project: ProjectFixture): GalleryPayload {
  return loadPrj1147Gallery(store, project);
}