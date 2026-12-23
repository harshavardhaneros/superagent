import type { ImageCostTable } from "../cost/image-costs.ts";
import type { ReviewCard } from "./decisions.ts";
import type { ProjectStageSnapshot } from "../workflows/stage-progress.ts";

function escapeHtml(value: string): string {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
}

function expressionChecklistTableHtml(
  rows: Array<{ label: string; mustPass: boolean; expected: string; answer: string; evidence: string; gap?: string }>,
  resultHeader: string,
): string {
  const body = rows
    .filter((row) => row.answer !== "n/a" || row.mustPass)
    .map((row) => {
      const rule = row.mustPass ? "required" : "optional";
      const gapCell = row.gap ? escapeHtml(row.gap) : row.answer === "pass" ? "—" : escapeHtml(row.evidence);
      return `<tr><td>${escapeHtml(row.label)}</td><td>${escapeHtml(rule)}</td><td>${escapeHtml(row.expected)}</td><td class="qc-answer-${escapeHtml(row.answer)}">${escapeHtml(row.answer.toUpperCase())}</td><td>${escapeHtml(row.evidence)}</td><td class="gap-col">${gapCell}</td></tr>`;
    })
    .join("");
  return `<table class="qc-table vision-checklist"><thead><tr><th>Checklist item</th><th>Rule</th><th>Expected (spec)</th><th>${escapeHtml(resultHeader)}</th><th>Evidence</th><th>Gap vs spec</th></tr></thead><tbody>${body}</tbody></table>`;
}

const V2_SEMANTIC = new Set(["character_identity", "requested_expression_present"]);
const TECHNICAL = new Set(["image_readable", "aspect_ratio", "not_blank", "no_unwanted_text", "no_watermark", "colour_match", "format"]);

function visionPanelRows(v: NonNullable<ReviewCard["expressionVisionReeval"]>) {
  if (v.checklistVersion === "v2_simple") {
    return v.checklist.filter((row) => row.checkable && (V2_SEMANTIC.has(row.item) || TECHNICAL.has(row.item)));
  }
  return v.checklist.filter((row) => row.checkable);
}

function expressionQcPanelHtml(card: ReviewCard): string {
  const v = card.expressionVisionReeval;
  const legacy = card.expressionVisionReevalLegacy;
  if (v) {
    const css = v.uncertainPipeline ? "vision-reeval uncertain" : v.reevalVerdict === "fail" ? "vision-reeval fail" : "vision-reeval";
    const failedSummary = v.failedMandatory.length
      ? `<p class="qc-note"><strong>Why this image failed re-QC:</strong> ${v.failedMandatory.map((row) => `${escapeHtml(row.label)} — ${escapeHtml(row.gap ?? row.evidence)}`).join(" ")}</p>`
      : v.reevalVerdict === "pass"
        ? `<p class="qc-note"><strong>Re-QC pass.</strong> Mandatory checklist items were satisfied in the live vision review.</p>`
        : "";
    const title = v.checklistVersion === "v2_simple"
      ? `Expression vision re-QC (<code>v2_simple</code>)`
      : "Expression vision re-QC (v1_detailed)";
    const legacyBlock = legacy
      ? `<details class="vision-legacy"><summary>Historical v1_detailed re-eval (${escapeHtml(legacy.reevalVerdict)})</summary>
      <p class="qc-note">Batch <code>${escapeHtml(legacy.batchId)}</code>. Not used for current policy.</p>
      ${expressionChecklistTableHtml(legacy.checklist.filter((row) => row.checkable && (row.item.startsWith("expression_") || row.item === "mark_side" || row.item.startsWith("identity"))), "v1 result")}
      </details>`
      : "";
    return `<div class="${css}">
      <p><strong>${title}</strong> (${escapeHtml(v.model)}, batch <code>${escapeHtml(v.batchId)}</code>, ${escapeHtml(v.createdAt.slice(0, 19))}Z)</p>
      <p>Checklist version: <code>${escapeHtml(v.checklistVersion)}</code>. Stored <code>qc.json</code>: <strong>${escapeHtml(v.authoritativeVerdict)}</strong> (unchanged). Re-eval: <strong class="qc-answer-${escapeHtml(v.reevalVerdict)}">${escapeHtml(v.reevalVerdict.toUpperCase())}</strong>${v.providerCallId ? ` — call <code>${escapeHtml(v.providerCallId)}</code>` : ""}.</p>
      ${failedSummary}
      <p class="qc-note">${escapeHtml(v.summary)}</p>
      <div class="checklist-scroll">${expressionChecklistTableHtml(visionPanelRows(v), "Result")}</div>
      ${legacyBlock}
    </div>`;
  }
  const s = card.expressionStoredQc;
  if (!s) return "";
  const css = s.verdict === "fail" ? "vision-reeval fail" : "vision-reeval";
  const failed = s.checklist.filter((row) => row.gap && row.answer === "fail");
  const failedSummary = failed.length
    ? `<p class="qc-note"><strong>Why QC failed:</strong> ${failed.map((row) => `${escapeHtml(row.label)} — ${escapeHtml(row.gap ?? row.evidence)}`).join(" ")}</p>`
    : "";
  return `<div class="${css}">
    <p><strong>Expression QC checklist</strong> (from stored <code>qc.json</code> + character expression spec)</p>
    <p>Stored verdict: <strong class="qc-answer-${escapeHtml(s.verdict)}">${escapeHtml(String(s.verdict).toUpperCase())}</strong></p>
    ${failedSummary}
    <p class="qc-note">${escapeHtml(s.summary)}</p>
    ${expressionChecklistTableHtml(s.checklist, "QC result")}
  </div>`;
}

function qcChecklistHtml(card: ReviewCard): string {
  if (!card.qcChecklist?.length) return "";
  const technical = card.qcChecklist.filter((row) => row.source === "deterministic");
  const visual = card.qcChecklist.filter((row) => row.source !== "deterministic");
  const rows = [...technical, ...visual].map((row) => {
    const mandatory = row.mustPass ? "required" : "optional";
    return `<tr><td>${escapeHtml(row.label)}</td><td class="qc-answer-${escapeHtml(row.answer)}">${escapeHtml(row.answer.toUpperCase())}</td><td>${escapeHtml(mandatory)}</td><td>${escapeHtml(row.evidence)}</td></tr>`;
  }).join("");
  const failedMandatory = card.qcChecklist.filter((row) => row.mustPass && row.answer !== "pass" && !row.evidence.includes("No image-understanding reviewer is connected"));
  const summary = card.studioDisplay
    ? `<p class="qc-note"><strong>${escapeHtml(card.studioDisplay.primaryTitle)}</strong><br>${escapeHtml(card.studioDisplay.automatedQcLine)}${card.studioDisplay.reasonLine ? `<br>${escapeHtml(card.studioDisplay.reasonLine)}` : ""}<br>${escapeHtml(card.studioDisplay.studioApprovalLine)}<br>Review state: ${escapeHtml(card.userFacingWorkflow ?? card.studioDisplay.workflowState)}${card.automatedAuditLine ? `<br><span class="audit">${escapeHtml(card.automatedAuditLine)}</span>` : ""}</p>`
    : card.qcStatus === "pending"
    ? `<p class="qc-note">Overall: QC PENDING. Technical checks may have passed; independent visual identity observation has not been completed for this asset. This is not the same as a judged scar fail.</p>`
    : failedMandatory.length
      ? `<p class="qc-note">Overall QC ${escapeHtml(card.qcStatus.toUpperCase())}. One failed identity requirement can fail the whole image. Failed required: ${failedMandatory.map((row) => escapeHtml(row.label)).join(", ")}. QC pass does not approve the image.</p>`
      : `<p class="qc-note">Independent visual QC and technical checks are listed below. QC pass does not approve the image.</p>`;
  return `${summary}<table class="qc-table"><thead><tr><th>Check</th><th>Result</th><th>Rule</th><th>Evidence</th></tr></thead><tbody>${rows}</tbody></table>`;
}

function referenceViewsSection(projectId: string, views: ReviewCard[], studioUi?: { paidExecutionCapable?: boolean; projectId?: string; confirmPhrase?: string }): string {
  if (projectId !== "THE_LAST_LETTER") {
    return `<section class="row">${views.map((card) => cardHtml(card, studioUi)).join("")}</section>`;
  }
  const groups: ReviewCard[][] = [];
  let batch: ReviewCard[] = [];
  let groupName = "";
  for (const card of views) {
    const name = card.label.includes(" — ") ? card.label.split(" — ")[0]! : card.label;
    if (name !== groupName) {
      if (batch.length) groups.push(batch);
      batch = [card];
      groupName = name;
    } else {
      batch.push(card);
    }
  }
  if (batch.length) groups.push(batch);
  return groups
    .map((cards) => {
      const name = cards[0]!.label.includes(" — ") ? cards[0]!.label.split(" — ")[0]! : cards[0]!.label;
      const missing = cards.some((card) => !card.assetId);
      const note = missing
        ? "Some views are still generating or were interrupted. Use “Generate the missing reference views” or refresh after approving the design."
        : "Four views for the Studio-approved design.";
      return `<h2 class="ref-character">${escapeHtml(name)}</h2><p class="ref-character-note">${escapeHtml(note)}</p><section class="row">${cards.map((c) => cardHtml(c, studioUi)).join("")}</section>`;
    })
    .join("");
}

function cardHtml(card: ReviewCard, studioUi?: { paidExecutionCapable?: boolean; projectId?: string; confirmPhrase?: string }): string {
  const isReferenceView = Boolean(card.parentDesignImageUrl && card.fullImageUrl);
  const image = isReferenceView
    ? ""
    : card.imageUrl
      ? `<figure class="card-figure"><img src="${escapeHtml(card.imageUrl)}" alt="${escapeHtml(card.label)}" loading="lazy"></figure>`
      : `<p class="empty">No image yet</p>`;
  const hint = card.approval === "approved"
    ? `<p class="hint">Approved${card.approvedBy ? ` by ${escapeHtml(card.approvedBy)}` : ""}. This is the selected image.</p>`
    : card.approval === "rejected"
      ? `<p class="hint rejected">Rejected${card.approvedBy ? ` by ${escapeHtml(card.approvedBy)}` : ""}.</p>`
      : card.approval === "pending" && card.approvedBy
        ? `<p class="hint revision">Revision requested by ${escapeHtml(card.approvedBy)}.</p>`
        : "";
  const referenceExtras = isReferenceView
    ? `<div class="ref-compare">
         <figure class="ref-full"><img src="${escapeHtml(card.fullImageUrl!)}" alt="${escapeHtml(card.label)}"><figcaption>Reference view (full image)</figcaption></figure>
         <figure class="ref-full"><img src="${escapeHtml(card.parentDesignImageUrl!)}" alt="Parent design"><figcaption>Approved parent design (full image)</figcaption></figure>
       </div>`
    : "";
  const markVerification = card.showMarkVerification
    ? `<fieldset class="mark-verify"><legend>Identity mark verification (Studio)</legend>
       <p>This does not approve the image. It records QC evidence only.</p>
       <label>Note <input name="mark-note" form="mark-${escapeHtml(card.assetId)}" required minlength="8" placeholder="What you see on the own-right eyebrow"></label>
       <button type="submit" form="mark-${escapeHtml(card.assetId)}" name="outcome" value="mark_correct_own_right">Mark correct on own-right</button>
       <button type="submit" form="mark-${escapeHtml(card.assetId)}" name="outcome" value="mark_wrong_or_absent">Mark absent or wrong side</button>
       <button type="submit" form="mark-${escapeHtml(card.assetId)}" name="outcome" value="mark_not_verifiable">Cannot verify from image</button>
       <form id="mark-${escapeHtml(card.assetId)}" class="mark-decision"></form></fieldset>`
    : card.markVerificationOutcome
      ? `<p class="qc-note">Identity mark verification recorded: <code>${escapeHtml(card.markVerificationOutcome)}</code></p>`
      : "";
  const expressionQcPanel = expressionQcPanelHtml(card);
  const repair = card.repairLadder;
  const repairBlock = repair
    ? `<div class="repair-ladder">
         <p><strong>Repair ladder:</strong> attempt ${repair.completedAttempts}/${repair.maxAttempts} — phase <code>${escapeHtml(repair.phase)}</code>${repair.patchSupported ? "" : " (targeted patch unsupported)"}.</p>
         ${repair.statusLine ? `<p class="qc-note">${escapeHtml(repair.statusLine)}</p>` : ""}
         ${repair.entries.length ? `<ul>${repair.entries.map((e) => `<li>#${e.attemptNo} ${escapeHtml(e.repairAction)} — <a href="/assets/${escapeHtml(e.assetId)}/image.png">${escapeHtml(e.assetId.slice(0, 14))}…</a> QC ${escapeHtml(e.qcVerdict)}</li>`).join("")}</ul>` : ""}
         ${repair.phase === "repair_eligible" || repair.phase === "qc_failed" || repair.phase === "studio_review_pending"
    ? studioUi?.paidExecutionCapable
      ? `<p class="qc-note paid-safety">Paid repair requires operator authorization (<code>${escapeHtml(studioUi.confirmPhrase ?? "AUTHORIZE PAID REPAIR")}</code>). GET requests and page loads never spend.</p>
         <button type="button" class="repair-authorize" data-character="${escapeHtml(card.entityCode ?? "")}" data-view="${escapeHtml(card.view ?? "")}">Authorize paid repair</button>
         <button type="button" class="repair-run" disabled data-character="${escapeHtml(card.entityCode ?? "")}" data-view="${escapeHtml(card.view ?? "")}">Run automatic repair</button>`
      : `<p class="qc-note">Repair planning is available. Start the review server with <code>--live --confirm-paid</code> to enable authorized paid repair.</p>`
    : ""}
       </div>`
    : "";
  const qual = card.studioQualification;
  const qualNote = qual
    ? qual.hardBlocked
      ? `<p class="qc-note hard-block"><strong>Hard blocker.</strong> ${escapeHtml(qual.blockerMessage ?? "This view cannot be approved until QC is repaired or re-evaluated.")} Automated QC still contains failures and they cannot be creatively accepted.</p>`
      : qual.status === "human_accepted_with_deviation" || card.approval === "approved"
        ? ""
        : qual.allowCreativeAcceptance
          ? `<p class="qc-note">Automated QC failed on non-mandatory creative items only. You may accept with acknowledged deviations, or reject. QC records stay failed.</p>`
          : qual.allowApprove
            ? ""
            : qual.blockerMessage
              ? `<p class="qc-note">${escapeHtml(qual.blockerMessage)}</p>`
              : ""
    : "";
  const failedList = qual?.failedItems?.length
    ? `<ul class="qc-fail-list">${qual.failedItems.map((row) => `<li><code>${escapeHtml(row.item)}</code>${row.hardBlock ? " (hard)" : ""}: ${escapeHtml(row.evidence)}</li>`).join("")}</ul>`
    : "";
  const creativeForm = qual?.allowCreativeAcceptance
    ? `<fieldset class="creative-accept"><legend>Accept with acknowledged deviations</legend>
       <p>Check every failed item you are accepting. QC verdict is not changed.</p>
       ${qual.failedItems?.filter((f) => !f.hardBlock).map((row) => `<label><input type="checkbox" required name="ack-${escapeHtml(row.item)}" form="cacc-${escapeHtml(card.assetId)}" value="${escapeHtml(row.item)}"> ${escapeHtml(row.label)}</label>`).join("") ?? ""}
       <label>Acceptance reason (required) <input name="accept-reason" form="cacc-${escapeHtml(card.assetId)}" required minlength="8"></label>
       <button type="submit" form="cacc-${escapeHtml(card.assetId)}">Accept with acknowledged deviations</button>
       <form id="cacc-${escapeHtml(card.assetId)}" class="creative-decision"></form></fieldset>`
    : "";
  const approveDisabled = qual
    ? !qual.allowApprove || qual.hardBlocked
    : card.studioDisplay?.primaryLabel === "repair_required";
  const actions = card.assetId
    ? `${markVerification}
       ${qualNote}
       ${failedList}
       ${creativeForm}
       <label>Approval note <input name="note" form="${escapeHtml(card.assetId)}"></label>
       <button type="submit" form="${escapeHtml(card.assetId)}" name="decision" value="approve" ${approveDisabled ? `disabled title="${escapeHtml(qual?.blockerMessage ?? "Hard technical failure — repair before approval")}"` : ""}>Approve this image</button>
       <button type="submit" form="${escapeHtml(card.assetId)}" name="decision" value="reject">Reject</button>
       <button type="submit" form="${escapeHtml(card.assetId)}" name="decision" value="revision_requested">Request revision</button>
       <form id="${escapeHtml(card.assetId)}" class="decision"></form>`
    : "";
  return `<article class="card ${escapeHtml(card.approval)}">
    ${hint}
    ${repairBlock}
    ${referenceExtras}
    ${image}
    <h2>${escapeHtml(card.label)}</h2>
    <p>${escapeHtml(card.description)}</p>
    <dl>
      <dt>Asset</dt><dd><code>${escapeHtml(card.assetId || "none")}</code></dd>
      <dt>Studio QC display</dt><dd>${escapeHtml(card.studioDisplay?.primaryTitle ?? card.qcStatus)}</dd>
      <dt>QC verdict</dt><dd>${escapeHtml(card.studioDisplay?.qcVerdict ?? card.qcStatus)}</dd>
      <dt>Human approval</dt><dd>${escapeHtml(card.approval)}</dd>
      <dt>Generation</dt><dd>${escapeHtml(card.generationStatus)}</dd>
      <dt>Recommendation</dt><dd>${escapeHtml(card.recommendation)}</dd>
      <dt>Lineage</dt><dd>${escapeHtml(card.lineage)}</dd>
      ${card.sha256 ? `<dt>Hash</dt><dd><code>${escapeHtml(card.sha256)}</code></dd>` : ""}
      ${card.workflowState ? `<dt>Review state</dt><dd>${escapeHtml(card.userFacingWorkflow ?? card.workflowState)}</dd>` : ""}
      ${card.automatedAuditLine ? `<dt>Automated QC (audit)</dt><dd>${escapeHtml(card.automatedAuditLine)}</dd>` : ""}
      ${card.sources ? `<dt>Sources</dt><dd><code>${escapeHtml(card.sources)}</code></dd>` : ""}
      ${card.generationPrompt ? `<dt>Generation prompt</dt><dd><details class="gen-prompt-details"><summary>Full Nano Banana prompt</summary><pre class="gen-prompt">${escapeHtml(card.generationPrompt)}</pre></details></dd>` : ""}
      ${card.packetId ? `<dt>Packet</dt><dd><code>${escapeHtml(card.packetId)}</code></dd>` : ""}
      ${card.reviewer ? `<dt>Reviewer</dt><dd>${escapeHtml(card.reviewer)}</dd>` : ""}
      ${card.eligible ? `<dt>Next stage</dt><dd>${escapeHtml(card.eligible)}</dd>` : ""}
    </dl>
    ${card.studioDisplay ? `<p class="qc ${escapeHtml(card.studioDisplay.cssClass)}">${escapeHtml(card.studioDisplay.primaryTitle)}</p>` : card.qcStatus ? `<p class="qc qc-${escapeHtml(card.qcStatus)}">Overall: QC ${escapeHtml(card.qcStatus)}</p>` : ""}
    ${expressionQcPanel || qcChecklistHtml(card)}
    ${!expressionQcPanel && !card.qcChecklist?.length && (card.evidence ? `<p class="observation">${escapeHtml(card.evidence)}</p>` : `<p class="observation">${escapeHtml(card.observation)}</p>`)}
    ${card.hostNote && !expressionQcPanel ? `<p class="observation">${escapeHtml(card.hostNote)}</p>` : ""}
    ${card.fullImageUrl ? `<p><a href="${escapeHtml(card.fullImageUrl)}">Full resolution</a></p>` : ""}
    ${actions}
  </article>`;
}

function costSection(table?: ImageCostTable): string {
  if (!table?.present) return "<p>No provider-call ledger is stored for this run.</p>";
  const rows = table.rows.map((row) => `<tr><td>${escapeHtml(row.image)}</td><td>${escapeHtml(row.stage)}</td><td>${escapeHtml(row.model)}</td><td>${escapeHtml(row.resolution)}</td><td>${escapeHtml(row.inputTokens)}</td><td>${escapeHtml(row.outputTextTokens)}</td><td>${escapeHtml(row.imageTokens)}</td><td>${escapeHtml(row.estimated)}</td><td>${escapeHtml(row.usage)}</td><td>${escapeHtml(row.billing)}</td></tr>`).join("");
  const stages = table.byStage.map((stage) => `${escapeHtml(stage.stage)} ${stage.calls} ${escapeHtml(stage.estimatedUsd)}`).join("; ");
  return `<table><thead><tr><th>Image</th><th>Stage</th><th>Model</th><th>Resolution</th><th>Input tokens</th><th>Output text tokens</th><th>Image tokens</th><th>Estimated cost</th><th>Usage-based cost</th><th>Billing status</th></tr></thead><tbody>${rows}</tbody></table>
  <p>Estimated ${escapeHtml(table.estimatedUsd)}. Usage-calculated ${escapeHtml(table.usageCalculatedUsd)}. Invoice-confirmed ${escapeHtml(table.invoiceConfirmedUsd)}. Pending reconciliation ${escapeHtml(table.pendingUsd)}. Successful ${table.successfulCalls}. Failed ${table.failedCalls}. Repairs ${table.repairCalls}. Average ${escapeHtml(table.averageUsd)}. Approved-image average ${escapeHtml(table.approvedAverageUsd)}. Reserved ${escapeHtml(table.reservedUsd)}. Remaining dollars ${escapeHtml(table.remainingUsd)}. Remaining slots ${table.remainingSlots}. By stage: ${stages || "none"}.</p>`;
}

function stagePanelHtml(snapshot?: ProjectStageSnapshot, live?: boolean): string {
  if (!snapshot) return "";
  const rows = snapshot.characters.map((row) => `<tr>
    <td>${escapeHtml(row.characterName)}</td>
    <td>${escapeHtml(row.design.lifecycle)} (${row.design.completed}/${row.design.required})</td>
    <td>${escapeHtml(row.reference.lifecycle)} (${row.reference.completed}/${row.reference.required})</td>
    <td>${escapeHtml(row.expressions.lifecycle)}</td>
    <td>${row.design.approved ? "yes" : "no"}</td>
    <td>${row.reference.approved ? "yes" : "no"}</td>
  </tr>`).join("");
  const expressionButtons = live && snapshot.g1Locked
    ? snapshot.characters.map((row) => row.expressions.lifecycle === "eligible"
      ? `<button type="button" class="stage-expr" data-character="${escapeHtml(row.characterCode)}">Generate expressions — ${escapeHtml(row.characterName)}</button>`
      : "").filter(Boolean).join(" ")
    : "";
  return `<section class="stage-panel">
    <h2>Stage workflow</h2>
    <p><strong>Next:</strong> ${escapeHtml(snapshot.nextAction)}</p>
    <p>G1 ${snapshot.g1Locked ? "locked" : snapshot.g1Eligible ? "eligible (records on Studio approval)" : "not ready"}. Expressions ${snapshot.expressionsEligible ? "eligible" : "blocked"}.</p>
  <table><thead><tr><th>Character</th><th>Designs</th><th>Reference views</th><th>Expressions</th><th>Design approved</th><th>Reference gate</th></tr></thead><tbody>${rows}</tbody></table>
  ${snapshot.blockers.length ? `<ul>${snapshot.blockers.map((b) => `<li>${escapeHtml(b)}</li>`).join("")}</ul>` : ""}
  ${expressionButtons ? `<p>${expressionButtons}</p>` : ""}
  </section>`;
}

function pickConceptForPrompt(concepts: ReviewCard[], entityCode: string): ReviewCard | undefined {
  const pool = concepts.filter((card) => card.entityCode === entityCode && card.generationPrompt);
  return pool.find((card) => card.approval === "approved")
    ?? pool.find((card) => card.qcStatus === "pass")
    ?? pool[0];
}

function characterGenerationPromptsPanel(projectId: string, concepts: ReviewCard[]): string {
  if (projectId !== "THE_LAST_LETTER") return "";
  const specs: Array<{ code: string; name: string }> = [
    { code: "CHAR_ARJUN", name: "Arjun Dev" },
    { code: "CHAR_KAVYA", name: "Kavya Raman" },
  ];
  const blocks = specs.map(({ code, name }) => {
    const picked = pickConceptForPrompt(concepts, code);
    if (!picked?.generationPrompt) return "";
    return `<div class="gen-prompt-block">
      <h3>${escapeHtml(name)} <span class="gen-prompt-meta">(<code>${escapeHtml(code)}</code> · design ${escapeHtml(picked.assetId)})</span></h3>
      <pre class="gen-prompt">${escapeHtml(picked.generationPrompt)}</pre>
    </div>`;
  }).filter(Boolean);
  if (!blocks.length) return "";
  return `<section class="gen-prompt-panel">
    <h2>Character generation prompts</h2>
    <p class="qc-note">Stored Nano Banana prompt text from <code>prompt.txt</code> for one design option per character. Independent QC reviewers never receive this text.</p>
    ${blocks.join("")}
  </section>`;
}

function savedBanner(concepts: ReviewCard[], savedAssetId?: string): string {
  const saved = concepts.find((card) => card.assetId === savedAssetId);
  if (!saved) return "";
  if (saved.approval === "approved" && saved.qcStatus !== "pass") {
    return `<p class="saved">Approved: ${escapeHtml(saved.label)}. QC is ${escapeHtml(saved.qcStatus)}. The next images were not started.</p>`;
  }
  const verb = saved.approval === "approved" ? "Approved" : saved.approval === "rejected" ? "Rejected" : "Revision requested for";
  return `<p class="saved">${verb}: ${escapeHtml(saved.label)}. Your decision is saved.</p>`;
}

export function renderReviewPage(input: {
  projectId: string;
  concepts: ReviewCard[];
  views: ReviewCard[];
  expressionsBlocked: boolean;
  expressions?: ReviewCard[];
  expressionVisionReevalBanner?: string;
  expressionV2SimpleBanner?: string;
  deliverables?: ReviewCard[];
  savedAssetId?: string;
  elementSources?: Array<{ role: string; assetId: string; sha256: string }>;
  g1Locked?: boolean;
  g1By?: string;
  expressionSetComplete?: boolean;
  generationMode?: string;
  overview?: string;
  costs?: ImageCostTable;
  capacity?: ImageCostTable;
  live?: boolean;
  paidExecutionCapable?: boolean;
  paidRepairConfirmPhrase?: string;
  paidGenerationConfirmPhrase?: string;
  g1Eligibility?: { canRecordG1: boolean; g1Recorded: boolean; expressionsReady: boolean; blockers: string[]; views: Array<{ view: string; qcPass: boolean; studioApproved: boolean; humanVerificationPending: boolean }> };
  stageSnapshot?: ProjectStageSnapshot;
}): string {
  const studioUi = {
    paidExecutionCapable: input.paidExecutionCapable === true,
    projectId: input.projectId,
    confirmPhrase: input.paidRepairConfirmPhrase ?? "AUTHORIZE PAID REPAIR",
  };
  const missingViews = input.views.some((card) => !card.assetId);
  const selectedPass = input.concepts.some((card) => card.approval === "approved" && card.qcStatus === "pass");
  const approvedFail = input.concepts.some((card) => card.approval === "approved" && card.qcStatus !== "pass");
  const stageStatus = !input.live
    ? "Not generating. Live generation is off."
    : selectedPass && missingViews
      ? "Not generating yet. The QC-pass approval can start the reference views."
      : approvedFail
        ? "Not generating. The approved image failed QC, so the reference views stay empty."
        : "Not generating.";
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>${escapeHtml(input.projectId)} local look review</title>
  <style>
    body { font-family: "Segoe UI", system-ui, sans-serif; margin: 0; background: linear-gradient(165deg, #f7f4ef 0%, #e8eef5 45%, #f4f1ea 100%); color: #1a1714; max-width: 1200px; padding: 0 24px 48px; overflow-x: hidden; }
    * { box-sizing: border-box; }
    .banner { background: linear-gradient(90deg, #2c3548, #3d4a5c); color: #f8fafc; padding: 14px 18px; margin: 0 -24px 16px; box-shadow: 0 2px 12px rgba(0,0,0,.12); }
    .banner.paid-safe { background: linear-gradient(90deg, #1f4d3a, #2d6a4f); }
    .repair-authorize, .repair-run { background: #2d6a4f; color: white; border: 0; padding: 10px 14px; border-radius: 6px; cursor: pointer; margin-right: 8px; }
    .repair-run:disabled { background: #9ca3af; cursor: not-allowed; }
    .paid-safety { background: #ecfdf5; border-left: 4px solid #2d6a4f; padding: 8px 10px; }
    table { border-collapse: collapse; width: 100%; background: white; }
    th, td { border: 1px solid #d9d1c4; padding: 6px 8px; text-align: left; font-size: 14px; }
    .row { display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 16px; align-items: start; width: 100%; }
    .card { background: white; padding: 12px; border: 1px solid #d9d1c4; min-width: 0; max-width: 100%; }
    .card-figure { margin: 0 0 8px; max-width: 100%; }
    .card-figure img { display: block; width: 100%; max-width: 100%; max-height: min(52vh, 420px); height: auto; object-fit: contain; background: #ddd; }
    .card.approved { border: 3px solid #1f7a3a; background: #f3faf4; }
    .hint { margin: 0 0 8px; padding: 8px 10px; background: #1f7a3a; color: white; font-weight: bold; }
    .hint.rejected { background: #8a2b2b; }
    .hint.revision { background: #8a5a12; }
    .saved { background: #1f7a3a; color: white; padding: 12px 16px; font-weight: bold; }
    img { max-width: 100%; height: auto; background: #ddd; }
    code { font-size: 12px; word-break: break-all; }
    button { display: block; margin-top: 8px; }
    #stage-status { padding: 10px 14px; font-weight: bold; color: white; border: 0; }
    #stage-status.idle { background: #666; }
    #stage-status.busy { background: #8a5a12; }
    .observation { font-size: 14px; }
    .qc { display: inline-block; padding: 4px 8px; font-weight: bold; }
    .qc-needs_person { background: #8a5a12; color: white; }
    .qc-fail, .qc-fix { background: #8a2b2b; color: white; }
    .qc-pass { background: #1f7a3a; color: white; }
    .qc-human-verification { background: #6b4c12; color: white; }
    .qc-pending { background: #5a5a8a; color: white; }
    .qc-missing { background: #666; color: white; }
    .ref-compare { display: grid; grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); gap: 12px; margin: 8px 0; width: 100%; }
    .ref-full { margin: 0; min-width: 0; max-width: 100%; }
    .ref-full img { display: block; width: 100%; max-width: 100%; max-height: min(45vh, 360px); height: auto; object-fit: contain; }
    .stage-panel { background: white; border: 1px solid #d9d1c4; padding: 12px 16px; margin: 16px 0; }
    .stage-panel table { margin-top: 8px; font-size: 13px; }
    .mark-verify { border: 1px solid #6b4c12; padding: 8px; margin: 8px 0; }
    .qc-table { width: 100%; font-size: 13px; margin: 8px 0; }
    .qc-table td, .qc-table th { border: 1px solid #d9d1c4; padding: 4px 6px; text-align: left; vertical-align: top; }
    .qc-answer-pass { color: #1f7a3a; font-weight: bold; }
    .qc-answer-fail, .qc-answer-not_visible { color: #8a2b2b; font-weight: bold; }
    .qc-note { font-size: 13px; margin: 6px 0; }
    .vision-reeval { border-left: 4px solid #3d4a5c; padding: 10px 12px; margin: 0 0 10px; background: #f0f4fa; }
    .vision-reeval.fail { border-color: #8a2b2b; background: #fdf5f5; }
    .vision-reeval.uncertain { border-color: #8a5a12; background: #fffaf0; }
    .vision-checklist { font-size: 12px; }
    .gap-col { color: #6b2d2d; font-size: 12px; max-width: 220px; }
    .expression-reeval-banner { background: #e8eef5; border: 1px solid #9aa8bc; padding: 12px 14px; margin: 8px 0 16px; font-size: 14px; }
    .expression-v2-banner { background: #e8f5ec; border: 1px solid #6a9f7a; padding: 12px 14px; margin: 8px 0 12px; font-size: 14px; }
    .expression-row { display: grid; grid-template-columns: 1fr; gap: 16px; align-items: start; width: 100%; }
    @media (min-width: 720px) { .expression-row { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
    .checklist-scroll { overflow-x: auto; max-width: 100%; margin: 6px 0; }
    .vision-checklist { table-layout: fixed; min-width: 520px; width: 100%; }
    .vision-checklist td, .vision-checklist th { overflow-wrap: anywhere; word-break: break-word; }
    .vision-legacy { margin-top: 10px; font-size: 13px; }
    .gen-prompt-panel { background: #fff; border: 1px solid #9aa8bc; padding: 14px 16px; margin: 16px 0; }
    .gen-prompt-panel h2 { margin: 0 0 8px; font-size: 1.1rem; }
    .gen-prompt-block { margin: 12px 0 0; }
    .gen-prompt-block h3 { margin: 0 0 6px; font-size: 1rem; }
    .gen-prompt-meta { font-weight: normal; font-size: 0.85rem; color: #4a5568; }
    pre.gen-prompt { white-space: pre-wrap; word-break: break-word; font-size: 13px; line-height: 1.45; background: #f4f6fa; border: 1px solid #d9d1c4; padding: 10px 12px; margin: 0; max-height: 280px; overflow-y: auto; }
  </style>
</head>
<body>
  <p class="banner${input.paidExecutionCapable ? " paid-safe" : ""}">${input.live ? (input.paidExecutionCapable ? "EROS Studio (live). Paid repair and bulk advance require an explicit authorization step before any provider reservation. Studio approve still records your decision first." : "Studio review. Approving a QC-pass image starts the next Nano Banana 3 images. A QC fail is saved and does not start them.") : "Local development review. This is not EROS Studio. Live generation is off, so an approval is recorded and the next images are not started."}</p>
  ${input.generationMode === "mock" || input.projectId === "ANAYA_DEMO" || input.projectId === "MEERA_DEMO" || input.projectId === "MEERA_GATING" ? "<p class=\"banner\">MOCK — NOT A REAL GENERATED IMAGE. This demonstration did not call Nano Banana.</p>" : ""}
  ${input.projectId === "AARAV_DEMO" && !input.concepts.some((card) => card.assetId) ? "<p class=\"banner\">Aarav has no generated image yet.</p>" : ""}
  ${input.projectId === "AARAV_DEMO" && input.concepts.some((card) => card.assetId) ? "<p class=\"banner\">These Aarav designs are real Nano Banana 3 images. A recommendation is not a selection.</p>" : ""}
  ${input.overview ? `<h1>Character</h1><p>${escapeHtml(input.overview)}</p>` : ""}
  ${stagePanelHtml(input.stageSnapshot, input.live)}
  ${characterGenerationPromptsPanel(input.projectId, input.concepts)}
  ${savedBanner(input.concepts, input.savedAssetId)}
  <h1>${escapeHtml(input.projectId)} character concepts</h1>
  <p>${input.concepts.some((card) => card.approval === "approved") ? "The card with the green border is the approved concept." : "The recommendation is marked on the card. It is not selected until you approve one."}</p>
  <p>${input.live ? "Approving a QC-pass design starts the four reference views. Approving a QC-fail design saves the decision and leaves those views empty." : "Approving an image records your selection. Live generation is off, so the next images stay empty."}</p>
  <p>QC fail is a review of the picture. It is not caused by leaving the approval pending.</p>
  <button id="stage-status" class="idle" type="button" disabled>${escapeHtml(stageStatus)}</button>
  ${input.live && selectedPass && missingViews ? `<form id="continue-views"><button type="submit">Generate the missing reference views</button></form>` : ""}
  <label>Reviewer name, entered once <input id="reviewer" name="reviewer" autocomplete="name"></label>
  <section class="row">${input.concepts.map((card) => cardHtml(card)).join("")}</section>
  <h1>Reference views</h1>
  ${input.projectId === "AARAV_DEMO" ? '<p><a href="/aarav/reference-qc-review">Open reference QC human inspection panel</a> (full images, optional eyebrow detail crops, Gemini evidence — approvals stay on this page).</p>' : ""}
  <p>${input.expressionsBlocked
    ? input.projectId === "AARAV_DEMO"
      ? "Expressions stay blocked until all four reference views pass hard technical validation, receive genuine Studio approval, and G1 is locked."
      : input.projectId === "THE_LAST_LETTER"
        ? "Expressions stay blocked until all eight reference views have Studio approval (QC pass or eligible creative acceptance with acknowledged deviations). Hard QC failures stay blocked."
        : "Expressions stay blocked until all four reference views have authoritative QC pass, completed human verification where required, Studio approval, and a recorded G1 lock."
    : "Expression library prerequisites are satisfied."}</p>
  ${referenceViewsSection(input.projectId, input.views, studioUi)}
  <h1>Element sources</h1>
  <p>${(input.elementSources ?? []).length ? (input.elementSources ?? []).map((source) => `${escapeHtml(source.role)} ${escapeHtml(source.assetId)} ${escapeHtml(source.sha256)}`).join("; ") : "No element-source record is stored."}</p>
  <h1>G1</h1>
  <p>${input.g1Locked ? `G1 record is stored${input.g1By ? ` by ${escapeHtml(input.g1By)}` : ""}.` : "G1 Look and Voice lock is not recorded."}</p>
  ${input.g1Eligibility ? `<ul>${input.g1Eligibility.blockers.map((b) => `<li>${escapeHtml(b)}</li>`).join("") || "<li>All four views are ready for G1 when Studio-approved.</li>"}</ul>
  <table class="qc-table"><thead><tr><th>View</th><th>QC pass</th><th>Human verify</th><th>Studio approved</th></tr></thead><tbody>
  ${input.g1Eligibility.views.map((v) => `<tr><td>${escapeHtml(v.view)}</td><td>${v.qcPass ? "yes" : "no"}</td><td>${v.humanVerificationPending ? "pending" : "ok"}</td><td>${v.studioApproved ? "yes" : "no"}</td></tr>`).join("")}
  </tbody></table>` : ""}
  <h1>Expressions</h1>
  ${input.projectId === "THE_LAST_LETTER" ? `<p><a href="/the-last-letter/expression-qc"><strong>Expression Vision QC Dashboard</strong></a> — latest batch, full checklists, filters (read-only; <code>no-store</code>).</p>` : ""}
  <!-- expression-qc-detail-panel -->
  ${input.expressionV2SimpleBanner ? `<div class="expression-v2-banner">${input.expressionV2SimpleBanner}</div>` : ""}
  ${input.expressionVisionReevalBanner ? `<div class="expression-reeval-banner">${input.expressionVisionReevalBanner}</div>` : ""}
  <p>Expression-set completion: ${input.expressionSetComplete ? "complete in the stored manifest" : "not complete"}. ${(input.expressions ?? []).length > 0 && (input.expressions ?? []).every((card) => card.qcStatus === "pass") ? "Every stored expression QC is pass. That does not approve the images and it does not lock G1." : "A required expression is unresolved. QC does not approve these images."}</p>
  <section class="expression-row">${(input.expressions ?? []).map((card) => cardHtml(card)).join("")}</section>
  <h1>Per-image cost</h1>
  ${costSection(input.costs)}
  ${input.capacity ? `<h2>Generation ledger capacity</h2><p>Successful calls ${input.capacity.successfulCalls}. Remaining call slots ${input.capacity.remainingSlots}. Remaining dollars ${escapeHtml(input.capacity.remainingUsd)}. Reserved ${escapeHtml(input.capacity.reservedUsd)}. This is the stored generation ledger. Historical rows stay in place.</p>` : ""}
  <h1>Later deliverables</h1>
  <p>Each stored costume, prop, location, scene key, storyboard frame, and keyframe stays pending until you approve it. QC pass does not approve it.</p>
  <section class="row">${(input.deliverables ?? []).map((card) => cardHtml(card)).join("")}</section>
  <script>
    const reviewer = document.querySelector("#reviewer");
    const storedReviewer = localStorage.getItem("eros-reviewer");
    if (storedReviewer) reviewer.value = storedReviewer;
    reviewer.addEventListener("change", () => localStorage.setItem("eros-reviewer", reviewer.value.trim()));
    const REPAIR_CONFIRM = ${JSON.stringify(studioUi.confirmPhrase)};
    const GEN_CONFIRM = ${JSON.stringify(input.paidGenerationConfirmPhrase ?? "AUTHORIZE PAID GENERATION")};
    const PAID_CAPABLE = ${input.paidExecutionCapable === true ? "true" : "false"};
    const grantKey = (char, view) => "eros-repair-grant:" + char + ":" + view;
    const GEN_GRANT_KEY = "eros-generation-grant";
    async function ensureGenerationGrant(reviewerName) {
      if (!PAID_CAPABLE) return null;
      let grantId = sessionStorage.getItem(GEN_GRANT_KEY);
      if (grantId) return grantId;
      const phrase = prompt("Type exactly to authorize paid generation:\\n" + GEN_CONFIRM);
      if (phrase !== GEN_CONFIRM) { alert("Authorization cancelled."); return null; }
      const response = await fetch("/api/paid-execution/authorize", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ projectId: ${JSON.stringify(input.projectId)}, reviewer: reviewerName, scope: "generation", confirmPhrase: phrase }),
      });
      const body = await response.json();
      if (!response.ok) { alert(body.error || "Authorization refused."); return null; }
      sessionStorage.setItem(GEN_GRANT_KEY, body.grantId);
      return body.grantId;
    }
    document.querySelectorAll("button.repair-authorize").forEach((button) => {
      button.addEventListener("click", async () => {
        const reviewerName = reviewer.value.trim();
        if (!reviewerName) { alert("Enter your reviewer name."); return; }
        const characterCode = button.getAttribute("data-character");
        const view = button.getAttribute("data-view");
        const phrase = prompt("Type exactly to authorize one paid repair run:\\n" + REPAIR_CONFIRM);
        if (phrase !== REPAIR_CONFIRM) { alert("Authorization cancelled."); return; }
        const response = await fetch("/api/paid-execution/authorize", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ projectId: ${JSON.stringify(input.projectId)}, reviewer: reviewerName, scope: "repair", confirmPhrase: phrase, characterCode, view }),
        });
        const body = await response.json();
        if (!response.ok) { alert(body.error || "Authorization refused."); return; }
        sessionStorage.setItem(grantKey(characterCode, view), body.grantId);
        const runBtn = button.parentElement.querySelector("button.repair-run");
        if (runBtn) { runBtn.disabled = false; }
        alert("Paid repair authorized until " + body.expiresAt + ". Now click Run automatic repair.");
      });
    });
    document.querySelectorAll("button.repair-run").forEach((button) => {
      const characterCode = button.getAttribute("data-character");
      const view = button.getAttribute("data-view");
      const existing = sessionStorage.getItem(grantKey(characterCode, view));
      if (existing) button.disabled = false;
      button.addEventListener("click", async () => {
        const reviewerName = reviewer.value.trim();
        if (!reviewerName) { alert("Enter your reviewer name."); return; }
        const grantId = sessionStorage.getItem(grantKey(characterCode, view));
        if (!grantId) { alert("Authorize paid repair first."); return; }
        button.disabled = true;
        button.textContent = "Running repair…";
        const response = await fetch("/api/repair-ladder", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ projectId: ${JSON.stringify(input.projectId)}, characterCode, view, reviewer: reviewerName, grantId, operatorAck: true }),
        });
        const body = await response.json();
        if (!response.ok) { alert(body.error || "Repair refused."); button.disabled = false; button.textContent = "Run automatic repair"; return; }
        sessionStorage.removeItem(grantKey(characterCode, view));
        alert(body.message || "Repair finished.");
        location.reload();
      });
    });
    document.querySelectorAll("form.creative-decision").forEach((form) => {
      form.addEventListener("submit", async (event) => {
        event.preventDefault();
        const reviewerName = reviewer.value.trim();
        if (!reviewerName) { alert("Enter your reviewer name."); return; }
        const assetId = form.id.replace(/^cacc-/, "");
        const card = form.closest("article");
        if (!form.reportValidity()) return;
        const boxes = card?.querySelectorAll("input[form='" + form.id + "'][type=checkbox]") ?? [];
        const acknowledgedItemIds = [...boxes].map((el) => el.value);
        const reason = card?.querySelector("input[form='" + form.id + "'][name=accept-reason]")?.value?.trim() ?? "";
        if (reason.length < 8) { alert("Acceptance reason must be at least 8 characters."); return; }
        const response = await fetch("/api/creative-acceptance", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ projectId: ${JSON.stringify(input.projectId)}, assetId, reviewer: reviewerName, reason, acknowledgedItemIds }),
        });
        const body = await response.json();
        if (!response.ok) { alert(body.error || "Creative acceptance refused."); return; }
        location.href = location.pathname + "?saved=" + encodeURIComponent(assetId);
      });
    });
    document.querySelectorAll("form.decision").forEach((form) => {
      form.addEventListener("submit", async (event) => {
        event.preventDefault();
        const submitter = event.submitter;
        const originalLabel = submitter?.textContent ?? "";
        const reviewerName = reviewer.value.trim();
        if (!reviewerName) {
          alert("Enter your reviewer name once. It will be kept in this browser.");
          reviewer.focus();
          return;
        }
        localStorage.setItem("eros-reviewer", reviewerName);
        const status = document.querySelector("#stage-status");
        const cardQc = form.parentElement.querySelector(".qc")?.className ?? "";
        const generating = ${input.live ? "true" : "false"} && submitter?.value === "approve";
        if (submitter) {
          submitter.disabled = true;
          submitter.textContent = generating ? "Generating the next images…" : "Saving…";
        }
        if (status) {
          status.className = generating ? "busy" : "idle";
          status.textContent = generating ? "Generating the next images…" : "Not generating. This decision does not start the next images.";
        }
        const note = form.parentElement.querySelector("input[name=note]")?.value ?? "";
        const response = await fetch("/api/decisions", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ projectId: ${JSON.stringify(input.projectId)}, assetId: form.id, decision: submitter?.value, reviewer: reviewerName, note }),
        });
        const body = await response.json();
        if (!response.ok) {
          if (submitter) { submitter.disabled = false; submitter.textContent = originalLabel; }
          alert(body.error || "The decision was refused.");
          return;
        }
        if (body.advance && (!body.advance.generated || body.advance.generated.length === 0)) alert(body.advance.message);
        location.href = location.pathname + "?saved=" + encodeURIComponent(form.id);
      });
    });
    document.querySelectorAll("form.mark-decision").forEach((form) => {
      form.addEventListener("submit", async (event) => {
        event.preventDefault();
        const submitter = event.submitter;
        const reviewerName = reviewer.value.trim();
        if (!reviewerName) { alert("Enter your reviewer name."); return; }
        const note = form.parentElement?.querySelector("input[name=mark-note]")?.value ?? "";
        const response = await fetch("/api/identity-mark-verification", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ projectId: ${JSON.stringify(input.projectId)}, assetId: form.id.replace(/^mark-/, ""), reviewer: reviewerName, outcome: submitter?.value, note }),
        });
        const body = await response.json();
        if (!response.ok) { alert(body.error || "Verification refused."); return; }
        location.href = location.pathname + "?saved=" + encodeURIComponent(form.id.replace(/^mark-/, ""));
      });
    });
    document.querySelectorAll(".stage-expr").forEach((button) => {
      button.addEventListener("click", async () => {
        const reviewerName = reviewer.value.trim();
        if (!reviewerName) { alert("Enter your reviewer name."); return; }
        const characterCode = button.getAttribute("data-character");
        const grantId = await ensureGenerationGrant(reviewerName);
        if (PAID_CAPABLE && !grantId) return;
        button.disabled = true;
        button.textContent = "Generating expressions…";
        const response = await fetch("/api/stage-action", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ projectId: ${JSON.stringify(input.projectId)}, action: "generate_expressions", characterCode, reviewer: reviewerName, grantId }),
        });
        const body = await response.json();
        if (!response.ok) { alert(body.error || "Stage action refused."); button.disabled = false; return; }
        if (body.advance?.message) alert(body.advance.message);
        location.reload();
      });
    });
    const continueViews = document.querySelector("#continue-views");
    if (continueViews) {
      continueViews.addEventListener("submit", async (event) => {
        event.preventDefault();
        const button = continueViews.querySelector("button");
        const status = document.querySelector("#stage-status");
        const reviewerName = reviewer.value.trim();
        if (!reviewerName) { alert("Enter your reviewer name."); return; }
        const grantId = await ensureGenerationGrant(reviewerName);
        if (PAID_CAPABLE && !grantId) return;
        if (button) { button.disabled = true; button.textContent = "Generating the next images…"; }
        if (status) { status.className = "busy"; status.textContent = "Generating the next images…"; }
        const response = await fetch("/api/advance", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ projectId: ${JSON.stringify(input.projectId)}, reviewer: reviewerName, grantId }),
        });
        const body = await response.json();
        if (!response.ok) {
          if (button) { button.disabled = false; button.textContent = "Generate the missing reference views"; }
          alert(body.error || "The next images were not started.");
          return;
        }
        if (body.advance && (!body.advance.generated || body.advance.generated.length === 0)) alert(body.advance.message);
        location.href = location.pathname;
      });
    }
  </script>
</body>
</html>`;
}
