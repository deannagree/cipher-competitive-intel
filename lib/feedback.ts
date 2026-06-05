import type { Segment } from "@/lib/data"

// ----------------------------------------------------------------------------
// Feedback / intel capture — shared model used by the client modal AND the
// /api/submit-intel route, so both sides agree on the payload shape. No secrets
// and no server-only imports live here.
// ----------------------------------------------------------------------------

export type IntelType =
  | "card-correction"
  | "missing-intel"
  | "new-competitor"
  | "field-note"
  | "response-quality"
  | "feature-request"
  | "bug-report"

// how the COMPETITOR field behaves for a given type
export type CompetitorMode = "required" | "freetext" | "hidden"

export interface IntelTypeMeta {
  label: string
  emoji: string
  placeholder: string
  competitor: CompetitorMode
  // optional context (segment + product surface) only applies to competitor intel
  optionalContext: boolean
}

export const INTEL_META: Record<IntelType, IntelTypeMeta> = {
  "card-correction": {
    label: "Card correction",
    emoji: "\u270F\uFE0F",
    placeholder: "What's wrong or outdated on the card?",
    competitor: "required",
    optionalContext: true,
  },
  "missing-intel": {
    label: "Missing intel",
    emoji: "\uD83E\uDDE9",
    placeholder: "What's missing that would make this card more useful?",
    competitor: "required",
    optionalContext: true,
  },
  "new-competitor": {
    label: "New competitor",
    emoji: "\uD83C\uDD95",
    placeholder: "What did you see? Where (call, RFP, Twitter)? Who do they threaten?",
    competitor: "freetext",
    optionalContext: true,
  },
  "field-note": {
    label: "Field note",
    emoji: "\uD83D\uDCDD",
    placeholder: "What happened in the deal that's worth capturing? The color Salesforce won't have.",
    competitor: "required",
    optionalContext: true,
  },
  "response-quality": {
    label: "Cipher response quality",
    emoji: "\uD83C\uDFAF",
    placeholder: "What was wrong with this answer? Inaccurate, incomplete, off-topic?",
    competitor: "hidden",
    optionalContext: false,
  },
  "feature-request": {
    label: "Feature request",
    emoji: "\uD83D\uDCA1",
    placeholder: "What should Cipher be able to do?",
    competitor: "hidden",
    optionalContext: false,
  },
  "bug-report": {
    label: "Bug report",
    emoji: "\uD83D\uDC1E",
    placeholder: "What's broken? What did you expect to happen?",
    competitor: "hidden",
    optionalContext: false,
  },
}

// two-group layout for the TYPE selector — makes it obvious whether the rep is
// giving intel about a competitor or feedback about the app itself
export const INTEL_GROUPS: { label: string; hint: string; types: IntelType[] }[] = [
  {
    label: "Competitor intel",
    hint: "improves the cards",
    types: ["card-correction", "missing-intel", "new-competitor", "field-note"],
  },
  {
    label: "Product feedback",
    hint: "improves Cipher itself",
    types: ["response-quality", "feature-request", "bug-report"],
  },
]

export function isIntelType(value: unknown): value is IntelType {
  return typeof value === "string" && value in INTEL_META
}

// the question + answer pair attached when a thumbs-down opens the modal
export interface IntelAttachedContext {
  question?: string
  answer?: string
}

// a full feedback submission posted from the modal
export interface IntelSubmission {
  kind?: "submission"
  type: IntelType
  competitor?: string // existing competitor name, or free-text for new-competitor
  detail: string // the only mandatory free-text
  segment?: Segment | null // optional context
  surface?: string | null // optional product surface
  submitter: string // captured automatically from the logged-in user
  source: string // human-readable origin (e.g. "Competitor deep-dive")
  context?: IntelAttachedContext // attached Q&A for thumbs-down bug reports
}

// a lightweight positive signal from an Ask Cipher thumbs-up (no modal)
export interface IntelSignal {
  kind: "signal"
  submitter: string
  question: string
}

// server-side required-field validation, shared shape with the client's
// submit-enable logic so the two never drift
export function validateSubmission(s: Partial<IntelSubmission>): string | null {
  if (!s.type || !isIntelType(s.type)) return "A feedback type is required."
  if (!s.detail || !s.detail.trim()) return "Please describe what's up."
  const mode = INTEL_META[s.type].competitor
  if (mode !== "hidden" && (!s.competitor || !s.competitor.trim())) {
    return mode === "freetext"
      ? "Please name the competitor."
      : "Please choose a competitor."
  }
  return null
}

// ----------------------------------------------------------------------------
// Current user — captured automatically so the rep never types their name.
// Single source of truth shared by the header avatar and the feedback payload.
// ----------------------------------------------------------------------------

export const CURRENT_USER = {
  name: "De'Anna Green",
  initials: "DG",
}
