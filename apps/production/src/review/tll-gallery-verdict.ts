export interface GalleryAnswer {
  item: string;
  answer: string;
  evidence: string;
  confidence?: number;
}

export interface GalleryTechnical {
  item: string;
  result: string;
  evidence: string;
}

export function buildGalleryFailReasons(input: {
  verdict: string | null;
  workflowState: string | null;
  answers: GalleryAnswer[];
  technical: GalleryTechnical[];
}): {
  failReasons: string[];
  verdictNote: string | null;
  qcUncertaintyNote: string | null;
} {
  const failReasons: string[] = [];
  for (const row of input.technical) {
    if (row.result === "fail") {
      failReasons.push(`Technical · ${row.item}: ${shorten(row.evidence, 120)}`);
    }
  }
  for (const row of input.answers) {
    if (row.answer === "fail") {
      failReasons.push(`Semantic · ${row.item}: ${shorten(row.evidence, 120)}`);
    }
    if (row.answer === "not_visible") {
      failReasons.push(`Semantic · ${row.item}: not visible — ${shorten(row.evidence, 100)}`);
    }
  }

  const semanticPass = input.answers.length > 0 && input.answers.every((a) => a.answer === "pass");
  const technicalFail = input.technical.some((t) => t.result === "fail");
  let verdictNote: string | null = null;
  if ((input.verdict === "fail" || input.verdict === "fix") && semanticPass && technicalFail) {
    verdictNote =
      "Overall fail: every semantic checklist item passed, but a deterministic technical check failed (see Technical section). The tile list only showed semantic rows before this update.";
  } else if ((input.verdict === "fail" || input.verdict === "fix") && failReasons.length === 0) {
    verdictNote = "Overall fail: see checklist answers and technical measurements below.";
  }

  let qcUncertaintyNote: string | null = null;
  if (input.workflowState === "needs_person") {
    const lowConf = input.answers.filter((a) => a.answer === "pass" && a.confidence !== undefined && a.confidence < 0.6);
    const notVisibleMandatory = input.answers.filter((a) => a.answer === "not_visible");
    const parts: string[] = [
      "QC uncertainty flag (workflowState needs_person) — not G1 Look & Voice Lock.",
      "Under g1_only, human studio approval is not required for each image until the G1 gate.",
    ];
    if (notVisibleMandatory.length) {
      parts.push(`Required semantic item(s) not visible: ${notVisibleMandatory.map((a) => a.item).join(", ")}.`);
    }
    if (lowConf.length) {
      parts.push(`Low confidence on pass (<0.6): ${lowConf.map((a) => a.item).join(", ")}.`);
    }
    if (!notVisibleMandatory.length && !lowConf.length) {
      parts.push("Mandatory checklist gap or policy rule triggered uncertainty.");
    }
    qcUncertaintyNote = parts.join(" ");
  }

  return { failReasons, verdictNote, qcUncertaintyNote };
}

function shorten(text: string, max: number): string {
  const t = text.trim();
  return t.length <= max ? t : `${t.slice(0, max - 1)}…`;
}

export function galleryBorderClass(verdict: string | null, workflowState: string | null): "pass" | "fail" | "warn" | "pending" {
  if (verdict === "pass") return "pass";
  if (verdict === "fail" || verdict === "fix") return "fail";
  if (workflowState === "needs_person") return "warn";
  if (verdict === "needs_person") return "warn";
  return "pending";
}