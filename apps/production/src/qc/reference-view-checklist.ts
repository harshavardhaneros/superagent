import type { IndependentChecklistItem } from "./checklist-v2.ts";

const FACE_IDENTITY_ITEMS = new Set(["character_identity", "age_general_appearance", "face_skin_hair_body", "identifying_marks_own_side", "identity_matches_reference", "age_appearance", "eye_colour"]);

const HEAD_SHOULDERS_NA = "Head-and-shoulders reference framing: full-body height is not scored on this view.";

/** Reference-sheet QC: view-specific applicability and orientation checks. */
export function adjustReferenceViewChecks(items: IndependentChecklistItem[], view?: string): IndependentChecklistItem[] {
  if (!view) return items;
  let sized = items.map((entry) => {
    if (entry.item !== "appearance_proportions" && entry.item !== "body_proportions") return entry;
    if (view === "front" || view === "profile") {
      return {
        ...entry,
        description: "Visible head-and-shoulders proportions match the design reference (full body height not required).",
        checkable: entry.referenceAssetIds.length > 0,
        mustPass: true,
        unavailableReason: undefined,
      };
    }
    return entry;
  });

  if (view === "back") {
    sized = sized.map((entry) => {
      if (entry.item === "requested_view_match") {
        return { ...entry, expected: "back view (subject turned away, hair and shoulders visible)" };
      }
      if (entry.item === "character_identity" || entry.item === "identity_matches_reference") {
        return {
          ...entry,
          description: "Hair, build, and silhouette match the approved identity from behind.",
          expected: "Same person as the parent design from behind: haircut, shoulders, and build continuity.",
        };
      }
      if (FACE_IDENTITY_ITEMS.has(entry.item) && entry.item !== "character_identity") {
        return {
          ...entry,
          checkable: false,
          mustPass: false,
          unavailableReason: "Back view: the face is not visible; this item is not evaluated on this image.",
        };
      }
      return entry;
    });
  }

  if (view === "profile_left" || view === "profile_right") {
    const sideLabel = view === "profile_left" ? "character's own left side toward camera" : "character's own right side toward camera";
    sized = sized.map((entry) => {
      if (entry.item === "requested_view_match") {
        return {
          ...entry,
          expected: `true ${view === "profile_left" ? "left" : "right"} profile (${sideLabel}; one eye visible; not three-quarter)`,
        };
      }
      if (entry.item === "character_identity" || entry.item === "identity_matches_reference") {
        return {
          ...entry,
          description: `Profile silhouette matches the parent design (${sideLabel}).`,
        };
      }
      return entry;
    });
  }

  if (view === "profile") {
    sized = sized.map((entry) => {
      if (entry.item === "requested_view_match") {
        return { ...entry, expected: "side profile view (subject perpendicular to camera)" };
      }
      if (entry.item === "character_identity" || entry.item === "identity_matches_reference") {
        return {
          ...entry,
          description: "Profile silhouette, nose, jaw, and forehead match the parent design.",
        };
      }
      return entry;
    });
  }

  if (view === "three_quarter") {
    sized = sized.map((entry) => {
      if (entry.item === "requested_view_match") {
        return {
          ...entry,
          expected: "three-quarter view (head turned roughly 30–60°; not straight-on front or pure profile)",
        };
      }
      return entry;
    });
  }

  if (view === "front") {
    sized = sized.map((entry) => {
      if (entry.item === "requested_view_match") {
        return { ...entry, expected: "front view (subject faces camera)" };
      }
      return entry;
    });
  }

  return sized;
}

export function bodyProportionsNotApplicableReason(view?: string): string | undefined {
  if (view === "front" || view === "profile") return HEAD_SHOULDERS_NA;
  return undefined;
}