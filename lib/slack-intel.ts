import { SEGMENT_TITLE } from "@/lib/data"
import { INTEL_META, type IntelSignal, type IntelSubmission } from "@/lib/feedback"

// ----------------------------------------------------------------------------
// Slack Block Kit formatting for intel submissions. Pure functions — they take a
// submission and return a webhook-ready JSON body. They never read, hold, or
// reference the webhook URL; that secret lives only in the route handler.
// ----------------------------------------------------------------------------

function timestamp(): string {
  return new Date().toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short",
  })
}

// render the free-text as a Slack blockquote (every line prefixed with "> ")
function asBlockquote(text: string): string {
  return text
    .trim()
    .split("\n")
    .map((line) => `> ${line}`)
    .join("\n")
}

export interface SlackMessage {
  text: string // fallback / notification text
  blocks: unknown[]
}

// full submission -> a clean, scannable Block Kit message
export function buildIntelMessage(s: IntelSubmission): SlackMessage {
  const meta = INTEL_META[s.type]
  const headerText = `${meta.emoji} ${meta.label.toUpperCase()}`
  const competitor = s.competitor?.trim() || "\u2014"

  const blocks: unknown[] = [
    {
      type: "header",
      text: { type: "plain_text", text: headerText, emoji: true },
    },
    {
      type: "section",
      text: {
        type: "mrkdwn",
        text: [
          `*Competitor:* ${competitor}`,
          `*From:* ${s.submitter}`,
          `*Detail:*`,
          asBlockquote(s.detail),
        ].join("\n"),
      },
    },
  ]

  // optional context line — only when at least one optional field was filled
  const contextBits: string[] = []
  if (s.segment) contextBits.push(`Segment: ${SEGMENT_TITLE[s.segment]}`)
  if (s.surface) contextBits.push(`Product: ${s.surface}`)
  if (contextBits.length > 0) {
    blocks.push({
      type: "context",
      elements: [{ type: "mrkdwn", text: contextBits.join(" \u00B7 ") }],
    })
  }

  // attached Ask Cipher exchange (thumbs-down bug reports)
  if (s.context?.question) {
    const q = s.context.question
    const a = s.context.answer ? `\n*A:* ${truncate(s.context.answer, 280)}` : ""
    blocks.push({
      type: "context",
      elements: [{ type: "mrkdwn", text: `Attached \u2014 *Q:* ${truncate(q, 200)}${a}` }],
    })
  }

  // muted footer
  blocks.push({
    type: "context",
    elements: [
      {
        type: "mrkdwn",
        text: `Submitted from ${s.source} \u00B7 ${timestamp()} \u00B7 via Cipher`,
      },
    ],
  })

  return { text: `${headerText} from ${s.submitter}`, blocks }
}

// lightweight positive signal -> a single-line message, no header/blocks chrome
export function buildSignalMessage(sig: IntelSignal): SlackMessage {
  const q = truncate(sig.question, 60)
  const text = `\uD83D\uDC4D Ask Cipher answer marked useful by ${sig.submitter} \u2014 re: "${q}"`
  return {
    text,
    blocks: [{ type: "context", elements: [{ type: "mrkdwn", text }] }],
  }
}

function truncate(s: string, max: number): string {
  const clean = s.trim().replace(/\s+/g, " ")
  return clean.length > max ? `${clean.slice(0, max)}\u2026` : clean
}
