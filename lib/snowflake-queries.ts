import "server-only"
import { querySnowflake } from "@/lib/snowflake"

// ----------------------------------------------------------------------------
// Snowflake-backed competitive intelligence queries.
//
// Data sources (DEMO_WAREHOUSE):
//   - DEMO_SALESFORCE_DATA.*  — real SFDC demo CRM (accounts, opportunities)
//   - DEMO_GONG_DATA.*        — Gong call + transcript mention data, generated
//                               from real SFDC opportunities/accounts.
//
// Every function runs server-side only. The query tool confirmed exact column
// names before these were written.
// ----------------------------------------------------------------------------

const MENTIONS = "DEMO_WAREHOUSE.DEMO_GONG_DATA.DEMO_GONG_MENTIONS"
const SF = "DEMO_WAREHOUSE.DEMO_SALESFORCE_DATA"

function num(v: unknown): number {
  if (v === null || v === undefined) return 0
  const n = typeof v === "number" ? v : Number(v)
  return Number.isFinite(n) ? n : 0
}

function str(v: unknown): string {
  return v === null || v === undefined ? "" : String(v)
}

// ----------------------------------------------------------------------------
// Per-competitor mention aggregates — the live signal feed.
// Keyed by COMPETITOR_SLUG so the client can join against the static board.
// ----------------------------------------------------------------------------

export interface CompetitorSignal {
  slug: string
  name: string
  category: string
  mentions: number
  mentions30d: number
  accounts: number
  openDeals: number
  openPipeline: number
  wonDeals: number
  lostDeals: number
  positive: number
  neutral: number
  negative: number
  winRatePct: number
  lastMention: string | null
}

export async function getCompetitorSignals(): Promise<CompetitorSignal[]> {
  const rows = await querySnowflake<Record<string, unknown>>(`
    SELECT
      COMPETITOR_SLUG,
      ANY_VALUE(COMPETITOR_NAME)     AS COMPETITOR_NAME,
      ANY_VALUE(COMPETITOR_CATEGORY) AS COMPETITOR_CATEGORY,
      COUNT(*)                       AS MENTIONS,
      COUNT(CASE WHEN CALL_TIMESTAMP >= DATEADD('day', -30, CURRENT_TIMESTAMP()) THEN 1 END) AS MENTIONS_30D,
      COUNT(DISTINCT ACCOUNT_ID)     AS ACCOUNTS,
      COUNT(DISTINCT CASE WHEN NOT IS_CLOSED THEN OPPORTUNITY_ID END) AS OPEN_DEALS,
      SUM(CASE WHEN NOT IS_CLOSED THEN OPPORTUNITY_AMOUNT ELSE 0 END) AS OPEN_PIPELINE,
      COUNT(DISTINCT CASE WHEN IS_WON THEN OPPORTUNITY_ID END)        AS WON_DEALS,
      COUNT(DISTINCT CASE WHEN IS_CLOSED AND NOT IS_WON THEN OPPORTUNITY_ID END) AS LOST_DEALS,
      COUNT(CASE WHEN SENTIMENT = 'Positive' THEN 1 END) AS POS,
      COUNT(CASE WHEN SENTIMENT = 'Neutral'  THEN 1 END) AS NEU,
      COUNT(CASE WHEN SENTIMENT = 'Negative' THEN 1 END) AS NEG,
      MAX(CALL_TIMESTAMP)            AS LAST_MENTION
    FROM ${MENTIONS}
    GROUP BY COMPETITOR_SLUG
    ORDER BY MENTIONS DESC
  `)

  return rows.map((r) => {
    const won = num(r.WON_DEALS)
    const lost = num(r.LOST_DEALS)
    const closed = won + lost
    return {
      slug: str(r.COMPETITOR_SLUG),
      name: str(r.COMPETITOR_NAME),
      category: str(r.COMPETITOR_CATEGORY),
      mentions: num(r.MENTIONS),
      mentions30d: num(r.MENTIONS_30D),
      accounts: num(r.ACCOUNTS),
      openDeals: num(r.OPEN_DEALS),
      openPipeline: num(r.OPEN_PIPELINE),
      wonDeals: won,
      lostDeals: lost,
      positive: num(r.POS),
      neutral: num(r.NEU),
      negative: num(r.NEG),
      winRatePct: closed > 0 ? Math.round((won / closed) * 100) : 0,
      lastMention: r.LAST_MENTION ? str(r.LAST_MENTION) : null,
    }
  })
}

// ----------------------------------------------------------------------------
// Recent transcript mentions — the live call feed. Optionally filtered to a
// single competitor slug.
// ----------------------------------------------------------------------------

export interface TranscriptMention {
  mentionId: string
  callId: string
  competitorSlug: string
  competitorName: string
  competitorCategory: string
  account: string
  industry: string
  segment: string
  opportunity: string
  opportunityAmount: number
  stage: string
  isClosed: boolean
  isWon: boolean
  rep: string
  callType: string
  callTimestamp: string
  durationMinutes: number
  sentiment: string
  snippet: string
}

export async function getRecentMentions(opts?: {
  slug?: string
  limit?: number
}): Promise<TranscriptMention[]> {
  const limit = Math.min(Math.max(opts?.limit ?? 60, 1), 300)
  const slug = opts?.slug?.replace(/[^a-z0-9-]/gi, "")
  const where = slug ? `WHERE COMPETITOR_SLUG = '${slug}'` : ""

  const rows = await querySnowflake<Record<string, unknown>>(`
    SELECT
      MENTION_ID, CALL_ID, COMPETITOR_SLUG, COMPETITOR_NAME, COMPETITOR_CATEGORY,
      ACCOUNT_NAME, INDUSTRY, SEGMENT, OPPORTUNITY_NAME, OPPORTUNITY_AMOUNT,
      OPPORTUNITY_STAGE, IS_CLOSED, IS_WON, REP_NAME, CALL_TYPE,
      CALL_TIMESTAMP, DURATION_MINUTES, SENTIMENT, TRANSCRIPT_SNIPPET
    FROM ${MENTIONS}
    ${where}
    ORDER BY CALL_TIMESTAMP DESC
    LIMIT ${limit}
  `)

  return rows.map((r) => ({
    mentionId: str(r.MENTION_ID),
    callId: str(r.CALL_ID),
    competitorSlug: str(r.COMPETITOR_SLUG),
    competitorName: str(r.COMPETITOR_NAME),
    competitorCategory: str(r.COMPETITOR_CATEGORY),
    account: str(r.ACCOUNT_NAME),
    industry: str(r.INDUSTRY),
    segment: str(r.SEGMENT),
    opportunity: str(r.OPPORTUNITY_NAME),
    opportunityAmount: num(r.OPPORTUNITY_AMOUNT),
    stage: str(r.OPPORTUNITY_STAGE),
    isClosed: Boolean(r.IS_CLOSED),
    isWon: Boolean(r.IS_WON),
    rep: str(r.REP_NAME),
    callType: str(r.CALL_TYPE),
    callTimestamp: str(r.CALL_TIMESTAMP),
    durationMinutes: num(r.DURATION_MINUTES),
    sentiment: str(r.SENTIMENT),
    snippet: str(r.TRANSCRIPT_SNIPPET),
  }))
}

// ----------------------------------------------------------------------------
// Top-line intelligence summary for the Signals header.
// ----------------------------------------------------------------------------

export interface SignalsSummary {
  totalMentions: number
  mentions30d: number
  competitorsTracked: number
  accountsAtRisk: number
  contestedPipeline: number
  callsAnalyzed: number
}

export async function getSignalsSummary(): Promise<SignalsSummary> {
  const [row] = await querySnowflake<Record<string, unknown>>(`
    SELECT
      COUNT(*)                       AS TOTAL_MENTIONS,
      COUNT(CASE WHEN CALL_TIMESTAMP >= DATEADD('day', -30, CURRENT_TIMESTAMP()) THEN 1 END) AS MENTIONS_30D,
      COUNT(DISTINCT COMPETITOR_SLUG) AS COMPETITORS,
      COUNT(DISTINCT ACCOUNT_ID)     AS ACCOUNTS,
      SUM(CASE WHEN NOT IS_CLOSED THEN OPPORTUNITY_AMOUNT ELSE 0 END) AS CONTESTED_PIPELINE,
      COUNT(DISTINCT CALL_ID)        AS CALLS
    FROM ${MENTIONS}
  `)

  return {
    totalMentions: num(row?.TOTAL_MENTIONS),
    mentions30d: num(row?.MENTIONS_30D),
    competitorsTracked: num(row?.COMPETITORS),
    accountsAtRisk: num(row?.ACCOUNTS),
    contestedPipeline: num(row?.CONTESTED_PIPELINE),
    callsAnalyzed: num(row?.CALLS),
  }
}

// ----------------------------------------------------------------------------
// Live mention overrides keyed by slug — consumed by the Threat Board so its
// "MENTION FREQUENCY" reflects real Gong call data instead of hashed mocks.
// ----------------------------------------------------------------------------

export interface MentionOverride {
  mentions: number
  mentions30d: number
}

export async function getMentionOverrides(): Promise<Record<string, MentionOverride>> {
  const signals = await getCompetitorSignals()
  const out: Record<string, MentionOverride> = {}
  for (const s of signals) {
    out[s.slug] = { mentions: s.mentions, mentions30d: s.mentions30d }
  }
  return out
}
