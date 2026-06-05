import { validateSubmission, type IntelSignal, type IntelSubmission } from "@/lib/feedback"
import { buildIntelMessage, buildSignalMessage, type SlackMessage } from "@/lib/slack-intel"

export const maxDuration = 15

type Body = (IntelSubmission & { kind?: "submission" }) | IntelSignal

export async function POST(req: Request) {
  let body: Body
  try {
    body = (await req.json()) as Body
  } catch {
    return Response.json({ ok: false, error: "Invalid JSON." }, { status: 400 })
  }

  // ---- build the Slack message + validate, depending on payload kind ----
  let message: SlackMessage
  if (body.kind === "signal") {
    if (!body.submitter || !body.question?.trim()) {
      return Response.json({ ok: false, error: "Malformed signal." }, { status: 400 })
    }
    message = buildSignalMessage(body)
  } else {
    const submission = body as IntelSubmission
    const validationError = validateSubmission(submission)
    if (validationError) {
      return Response.json({ ok: false, error: validationError }, { status: 400 })
    }
    message = buildIntelMessage(submission)
  }

  // ---- forward to Slack ONLY if the webhook secret is configured ----
  // The webhook URL is a server-side secret read exclusively from the env var.
  // It is never hardcoded and never sent to the client. When the env var is
  // absent (current state) we skip the network call entirely, log the formatted
  // payload, and still return success so the UI shows its normal success state.
  const webhookUrl = process.env.SLACK_INTEL_WEBHOOK_URL

  if (!webhookUrl) {
    console.log(
      "[v0] SLACK_INTEL_WEBHOOK_URL not set — intel captured, not yet forwarded:",
      JSON.stringify(message, null, 2),
    )
    return Response.json({ ok: true, delivered: false })
  }

  try {
    const res = await fetch(webhookUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(message),
    })
    if (!res.ok) {
      console.log("[v0] Slack webhook responded with status", res.status)
      return Response.json({ ok: false, error: "Slack rejected the message." }, { status: 502 })
    }
    return Response.json({ ok: true, delivered: true })
  } catch (err) {
    console.log("[v0] Failed to reach Slack webhook:", (err as Error).message)
    return Response.json({ ok: false, error: "Couldn't reach Slack." }, { status: 502 })
  }
}
