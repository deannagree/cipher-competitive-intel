import { COMPETITOR_AGGREGATES, SIGNALS_TOTALS } from "@/lib/mock-signals-data"

export const dynamic = "force-dynamic"

export async function GET() {
  // Return static data - no database required
  const summary = {
    totalMentions: SIGNALS_TOTALS.totalMentions,
    mentions30d: SIGNALS_TOTALS.mentions30d,
    competitors: SIGNALS_TOTALS.competitors,
    accounts: SIGNALS_TOTALS.accounts,
    contestedPipeline: SIGNALS_TOTALS.contestedPipeline,
  }

  const competitors = COMPETITOR_AGGREGATES.map((c) => ({
    competitorSlug: c.competitorSlug,
    competitorName: c.competitorName,
    competitorCategory: c.competitorCategory,
    mentions: c.mentions,
    mentions30d: c.mentions30d,
    accounts: c.accounts,
    openPipeline: c.openPipeline,
    wins: c.wins,
    closed: c.closed,
    positive: c.positive,
    neutral: c.neutral,
    negative: c.negative,
  }))

  return Response.json({ ok: true, summary, competitors })
}
