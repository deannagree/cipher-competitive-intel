"use client"

import type React from "react"
import { useEffect, useMemo, useState } from "react"
import useSWR from "swr"
import { AnimatePresence, motion } from "motion/react"

// ----------------------------------------------------------------------------
// SIGNALS — live competitive intelligence surface backed by Snowflake.
// Pulls Gong call transcripts + Salesforce pipeline (DEMO_WAREHOUSE) and shows
// which competitors are showing up in real deals, with sentiment and verbatim
// transcript snippets. All filtering/sorting/search runs client-side over a
// fetched pool for instant interactivity.
// ----------------------------------------------------------------------------

interface CompetitorSignal {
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

interface SignalsSummary {
  totalMentions: number
  mentions30d: number
  competitorsTracked: number
  accountsAtRisk: number
  contestedPipeline: number
  callsAnalyzed: number
}

interface TranscriptMention {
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

const fetcher = (url: string) =>
  fetch(url).then((r) => {
    if (!r.ok) throw new Error("request failed")
    return r.json()
  })

function money(n: number): string {
  if (n >= 1_000_000) return `$${(n / 1_000_000).toFixed(1)}M`
  if (n >= 1_000) return `$${Math.round(n / 1_000)}K`
  return `$${n}`
}

function num(n: number): string {
  return n.toLocaleString("en-US")
}

function relTime(iso: string): string {
  const t = new Date(iso).getTime()
  if (Number.isNaN(t)) return ""
  const diff = Date.now() - t
  const day = 86_400_000
  const d = Math.floor(diff / day)
  if (d <= 0) return "today"
  if (d === 1) return "yesterday"
  if (d < 30) return `${d}d ago`
  return `${Math.floor(d / 30)}mo ago`
}

function fullDate(iso: string): string {
  const t = new Date(iso)
  if (Number.isNaN(t.getTime())) return ""
  return t.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })
}

const SENTIMENT_COLOR: Record<string, string> = {
  Positive: "#0070f3",
  Neutral: "#a1a1a1",
  Negative: "#f5a623",
}

function sentimentColor(s: string): string {
  return SENTIMENT_COLOR[s] ?? "#a1a1a1"
}

type LeaderSort = "mentions" | "momentum" | "pipeline" | "winrate" | "threat"
type DealFilter = "all" | "open" | "won" | "lost"
type SentimentFilter = "All" | "Positive" | "Neutral" | "Negative"
type TranscriptSort = "recent" | "amount"

const LEADER_SORTS: { key: LeaderSort; label: string }[] = [
  { key: "mentions", label: "Mentions" },
  { key: "momentum", label: "30d" },
  { key: "pipeline", label: "Pipeline" },
  { key: "winrate", label: "Win %" },
  { key: "threat", label: "Threat" },
]

export function SignalsView() {
  const { data: sig, error: sigErr, isLoading: sigLoading } = useSWR<{
    ok: boolean
    summary: SignalsSummary
    competitors: CompetitorSignal[]
  }>("/api/signals", fetcher, { revalidateOnFocus: false })

  // Fetch a large pool of mentions once; filter/sort/search all happen client-side.
  const { data: men, isLoading: menLoading } = useSWR<{ ok: boolean; mentions: TranscriptMention[] }>(
    "/api/signals/mentions?limit=300",
    fetcher,
    { revalidateOnFocus: false },
  )

  // interactive state
  const [activeSlug, setActiveSlug] = useState<string | null>(null)
  const [activeCategory, setActiveCategory] = useState<string | null>(null)
  const [leaderSort, setLeaderSort] = useState<LeaderSort>("mentions")
  const [search, setSearch] = useState("")
  const [sentiment, setSentiment] = useState<SentimentFilter>("All")
  const [deal, setDeal] = useState<DealFilter>("all")
  const [transcriptSort, setTranscriptSort] = useState<TranscriptSort>("recent")
  const [expanded, setExpanded] = useState<string | null>(null)
  const [visible, setVisible] = useState(20)

  const competitors = sig?.competitors ?? []
  const summary = sig?.summary
  const allMentions = useMemo(() => men?.mentions ?? [], [men])

  const categories = useMemo(
    () => Array.from(new Set(competitors.map((c) => c.category))).sort(),
    [competitors],
  )

  // leaderboard: filter by category, then sort by chosen metric
  const rankedCompetitors = useMemo(() => {
    const list = activeCategory ? competitors.filter((c) => c.category === activeCategory) : [...competitors]
    const score = (c: CompetitorSignal) => {
      switch (leaderSort) {
        case "momentum":
          return c.mentions30d
        case "pipeline":
          return c.openPipeline
        case "winrate":
          return c.winRatePct
        case "threat":
          // threat = volume weighted by how often it's losing us deals (negative sentiment + open pipeline)
          return c.negative * 2 + c.openPipeline / 1_000_000 + c.mentions30d
        default:
          return c.mentions
      }
    }
    return list.sort((a, b) => score(b) - score(a))
  }, [competitors, activeCategory, leaderSort])

  const maxScore = useMemo(() => {
    const score = (c: CompetitorSignal) => {
      switch (leaderSort) {
        case "momentum":
          return c.mentions30d
        case "pipeline":
          return c.openPipeline
        case "winrate":
          return c.winRatePct
        case "threat":
          return c.negative * 2 + c.openPipeline / 1_000_000 + c.mentions30d
        default:
          return c.mentions
      }
    }
    return rankedCompetitors.reduce((m, c) => Math.max(m, score(c)), 0) || 1
  }, [rankedCompetitors, leaderSort])

  const scoreOf = (c: CompetitorSignal) => {
    switch (leaderSort) {
      case "momentum":
        return c.mentions30d
      case "pipeline":
        return c.openPipeline
      case "winrate":
        return c.winRatePct
      case "threat":
        return Math.round(c.negative * 2 + c.openPipeline / 1_000_000 + c.mentions30d)
      default:
        return c.mentions
    }
  }
  const scoreLabel = (c: CompetitorSignal) => {
    switch (leaderSort) {
      case "pipeline":
        return money(c.openPipeline)
      case "winrate":
        return `${c.winRatePct}%`
      case "momentum":
        return `+${num(c.mentions30d)}`
      default:
        return num(scoreOf(c))
    }
  }

  // transcripts: filter by competitor + sentiment + deal status + search, then sort
  const filteredMentions = useMemo(() => {
    const q = search.trim().toLowerCase()
    let list = allMentions.filter((m) => {
      if (activeSlug && m.competitorSlug !== activeSlug) return false
      if (activeCategory && m.competitorCategory !== activeCategory) return false
      if (sentiment !== "All" && m.sentiment !== sentiment) return false
      if (deal === "open" && m.isClosed) return false
      if (deal === "won" && !m.isWon) return false
      if (deal === "lost" && !(m.isClosed && !m.isWon)) return false
      if (q) {
        const hay = `${m.account} ${m.rep} ${m.opportunity} ${m.competitorName} ${m.snippet} ${m.industry} ${m.segment}`.toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
    })
    list = list.sort((a, b) =>
      transcriptSort === "amount"
        ? b.opportunityAmount - a.opportunityAmount
        : new Date(b.callTimestamp).getTime() - new Date(a.callTimestamp).getTime(),
    )
    return list
  }, [allMentions, activeSlug, activeCategory, sentiment, deal, search, transcriptSort])

  // reset pagination whenever the filter set changes
  useEffect(() => {
    setVisible(20)
  }, [activeSlug, activeCategory, sentiment, deal, search, transcriptSort])

  // sentiment counts within current competitor/category/deal/search context (ignoring sentiment itself)
  const sentimentCounts = useMemo(() => {
    const q = search.trim().toLowerCase()
    const base = allMentions.filter((m) => {
      if (activeSlug && m.competitorSlug !== activeSlug) return false
      if (activeCategory && m.competitorCategory !== activeCategory) return false
      if (deal === "open" && m.isClosed) return false
      if (deal === "won" && !m.isWon) return false
      if (deal === "lost" && !(m.isClosed && !m.isWon)) return false
      if (q) {
        const hay = `${m.account} ${m.rep} ${m.opportunity} ${m.competitorName} ${m.snippet}`.toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
    })
    return {
      All: base.length,
      Positive: base.filter((m) => m.sentiment === "Positive").length,
      Neutral: base.filter((m) => m.sentiment === "Neutral").length,
      Negative: base.filter((m) => m.sentiment === "Negative").length,
    }
  }, [allMentions, activeSlug, activeCategory, deal, search])

  const activeName = activeSlug ? competitors.find((c) => c.slug === activeSlug)?.name : null
  const hasFilters = !!activeSlug || !!activeCategory || sentiment !== "All" || deal !== "all" || search.trim() !== ""

  const clearAll = () => {
    setActiveSlug(null)
    setActiveCategory(null)
    setSentiment("All")
    setDeal("all")
    setSearch("")
    setTranscriptSort("recent")
  }

  return (
    <div className="absolute inset-0 z-10 overflow-y-auto bg-black">
      <div className="mx-auto max-w-[1400px] px-6 py-8 lg:px-10">
        {/* header */}
        <header className="flex flex-col gap-1 border-b border-[#262626] pb-6">
          <div className="flex items-center gap-2.5">
            <span className="relative flex h-2 w-2">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#0070f3] opacity-75" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-[#0070f3]" />
            </span>
            <h1 className="font-sans text-2xl font-black uppercase tracking-tighter text-[#fafafa] lg:text-3xl">
              Signals
            </h1>
          </div>
          <p className="font-mono text-[11px] uppercase tracking-[0.15em] text-[#525252]">
            Live competitor mentions from Gong call analysis × Salesforce pipeline · Snowflake
          </p>
        </header>

        {/* summary stats */}
        <section className="grid grid-cols-2 gap-px border-b border-[#262626] bg-[#262626] md:grid-cols-3 lg:grid-cols-6">
          <SummaryStat label="Total Mentions" value={summary ? num(summary.totalMentions) : "—"} loading={sigLoading} />
          <SummaryStat label="Last 30 Days" value={summary ? num(summary.mentions30d) : "—"} loading={sigLoading} accent />
          <SummaryStat label="Competitors" value={summary ? num(summary.competitorsTracked) : "—"} loading={sigLoading} />
          <SummaryStat label="Accounts" value={summary ? num(summary.accountsAtRisk) : "—"} loading={sigLoading} />
          <SummaryStat
            label="Contested Pipeline"
            value={summary ? money(summary.contestedPipeline) : "—"}
            loading={sigLoading}
            accent
          />
          <SummaryStat label="Calls Analyzed" value={summary ? num(summary.callsAnalyzed) : "—"} loading={sigLoading} />
        </section>

        {sigErr && (
          <div className="mt-8 border border-[#f5a623]/40 bg-[#f5a623]/5 px-5 py-4">
            <p className="font-mono text-[12px] text-[#f5a623]">
              Could not reach Snowflake. Verify the integration is connected and try again.
            </p>
          </div>
        )}

        {/* category filter row */}
        {categories.length > 0 && (
          <div className="mt-6 flex flex-wrap items-center gap-1.5">
            <span className="mr-1 font-mono text-[10px] uppercase tracking-[0.15em] text-[#525252]">Segment</span>
            <Chip active={!activeCategory} onClick={() => setActiveCategory(null)}>
              All
            </Chip>
            {categories.map((cat) => (
              <Chip key={cat} active={activeCategory === cat} onClick={() => setActiveCategory(activeCategory === cat ? null : cat)}>
                {cat}
              </Chip>
            ))}
            {hasFilters && (
              <button
                data-interactive
                onClick={clearAll}
                className="ml-auto font-mono text-[10px] uppercase tracking-[0.15em] text-[#0070f3] transition-colors hover:text-[#fafafa]"
              >
                Reset all ✕
              </button>
            )}
          </div>
        )}

        <div className="mt-6 grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,440px)_1fr]">
          {/* LEFT — competitor leaderboard */}
          <section className="flex flex-col">
            <div className="mb-3 flex items-center justify-between gap-2">
              <h2 className="font-mono text-[11px] uppercase tracking-[0.15em] text-[#a1a1a1]">Mention Leaderboard</h2>
            </div>

            {/* sort toggle */}
            <div className="mb-3 flex flex-wrap gap-px overflow-hidden rounded-sm bg-[#1f1f1f]">
              {LEADER_SORTS.map((s) => (
                <button
                  key={s.key}
                  data-interactive
                  onClick={() => setLeaderSort(s.key)}
                  className="flex-1 px-2 py-1.5 font-mono text-[10px] uppercase tracking-[0.1em] transition-colors"
                  style={{
                    backgroundColor: leaderSort === s.key ? "#0070f3" : "#0a0a0a",
                    color: leaderSort === s.key ? "#fff" : "#a1a1a1",
                  }}
                >
                  {s.label}
                </button>
              ))}
            </div>

            <div className="flex flex-col gap-px bg-[#1a1a1a]">
              {sigLoading &&
                Array.from({ length: 8 }).map((_, i) => <div key={i} className="h-[72px] animate-pulse bg-[#0a0a0a]" />)}

              {!sigLoading && rankedCompetitors.length === 0 && (
                <p className="bg-[#0a0a0a] px-4 py-6 font-mono text-[12px] text-[#525252]">No competitors in this segment.</p>
              )}

              <AnimatePresence initial={false}>
                {rankedCompetitors.map((c, i) => {
                  const isActive = c.slug === activeSlug
                  return (
                    <motion.button
                      key={c.slug}
                      layout
                      transition={{ duration: 0.25, ease: "easeOut" }}
                      data-interactive
                      onClick={() => setActiveSlug(isActive ? null : c.slug)}
                      className="group relative flex flex-col gap-1.5 px-4 py-3 text-left"
                      style={{ backgroundColor: isActive ? "#0d1f3d" : "#0a0a0a" }}
                    >
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-2.5">
                          <span className="font-mono text-[10px] tabular-nums text-[#525252]">
                            {String(i + 1).padStart(2, "0")}
                          </span>
                          <span className="font-sans text-[14px] font-semibold text-[#fafafa]">{c.name}</span>
                          <span className="font-mono text-[9px] uppercase tracking-[0.1em] text-[#525252]">{c.category}</span>
                        </div>
                        <span
                          className="font-mono text-[13px] tabular-nums"
                          style={{ color: leaderSort === "mentions" ? "#fafafa" : "#0070f3" }}
                        >
                          {scoreLabel(c)}
                        </span>
                      </div>

                      {/* metric bar */}
                      <div className="h-1 w-full overflow-hidden bg-[#1f1f1f]">
                        <motion.div
                          layout
                          className="h-full bg-[#0070f3]"
                          animate={{ width: `${(scoreOf(c) / maxScore) * 100}%` }}
                          transition={{ duration: 0.4, ease: "easeOut" }}
                        />
                      </div>

                      <div className="flex items-center gap-3 font-mono text-[10px] text-[#525252]">
                        <span>{num(c.accounts)} accts</span>
                        <span>·</span>
                        <span>{money(c.openPipeline)} open</span>
                        <span>·</span>
                        <span style={{ color: c.winRatePct >= 50 ? "#0070f3" : "#f5a623" }}>{c.winRatePct}% win</span>
                        <span className="ml-auto text-[#0070f3]">+{num(c.mentions30d)}/30d</span>
                      </div>

                      {/* sentiment split */}
                      <div className="flex h-1 w-full overflow-hidden" title={`${c.positive} pos · ${c.neutral} neu · ${c.negative} neg`}>
                        <div style={{ width: `${pct(c.positive, c)}%`, backgroundColor: "#0070f3" }} />
                        <div style={{ width: `${pct(c.neutral, c)}%`, backgroundColor: "#3a3a3a" }} />
                        <div style={{ width: `${pct(c.negative, c)}%`, backgroundColor: "#f5a623" }} />
                      </div>
                    </motion.button>
                  )
                })}
              </AnimatePresence>
            </div>
          </section>

          {/* RIGHT — transcript feed */}
          <section className="flex flex-col">
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <h2 className="font-mono text-[11px] uppercase tracking-[0.15em] text-[#a1a1a1]">Call Transcripts</h2>
              {activeName && (
                <button
                  data-interactive
                  onClick={() => setActiveSlug(null)}
                  className="font-mono text-[11px] uppercase tracking-[0.15em] text-[#0070f3] transition-colors hover:text-[#fafafa]"
                >
                  / {activeName} ✕
                </button>
              )}
              <span className="ml-auto font-mono text-[10px] uppercase tracking-[0.15em] text-[#525252]">
                {num(filteredMentions.length)} results
              </span>
            </div>

            {/* search + controls */}
            <div className="mb-3 flex flex-col gap-2.5">
              <div className="relative">
                <input
                  data-interactive
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search accounts, reps, deals, transcript text…"
                  className="w-full border border-[#262626] bg-[#0a0a0a] px-3 py-2 pr-8 font-mono text-[12px] text-[#fafafa] outline-none transition-colors placeholder:text-[#525252] focus:border-[#0070f3]"
                />
                {search && (
                  <button
                    data-interactive
                    onClick={() => setSearch("")}
                    className="absolute right-2 top-1/2 -translate-y-1/2 font-mono text-[12px] text-[#525252] hover:text-[#fafafa]"
                    aria-label="Clear search"
                  >
                    ✕
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                {/* sentiment filter */}
                <div className="flex items-center gap-1.5">
                  {(["All", "Positive", "Neutral", "Negative"] as SentimentFilter[]).map((s) => {
                    const active = sentiment === s
                    const color = s === "All" ? "#0070f3" : sentimentColor(s)
                    return (
                      <button
                        key={s}
                        data-interactive
                        onClick={() => setSentiment(s)}
                        className="flex items-center gap-1.5 border px-2 py-1 font-mono text-[10px] uppercase tracking-[0.1em] transition-colors"
                        style={{
                          borderColor: active ? color : "#262626",
                          color: active ? "#fafafa" : "#a1a1a1",
                          backgroundColor: active ? `${color}1a` : "transparent",
                        }}
                      >
                        {s !== "All" && <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: color }} />}
                        {s}
                        <span className="tabular-nums text-[#525252]">{sentimentCounts[s]}</span>
                      </button>
                    )
                  })}
                </div>

                {/* deal status */}
                <div className="flex gap-px overflow-hidden rounded-sm bg-[#1f1f1f]">
                  {(["all", "open", "won", "lost"] as DealFilter[]).map((d) => (
                    <button
                      key={d}
                      data-interactive
                      onClick={() => setDeal(d)}
                      className="px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.1em] transition-colors"
                      style={{
                        backgroundColor: deal === d ? "#0070f3" : "#0a0a0a",
                        color: deal === d ? "#fff" : "#a1a1a1",
                      }}
                    >
                      {d}
                    </button>
                  ))}
                </div>

                {/* transcript sort */}
                <button
                  data-interactive
                  onClick={() => setTranscriptSort(transcriptSort === "recent" ? "amount" : "recent")}
                  className="ml-auto flex items-center gap-1.5 border border-[#262626] px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.1em] text-[#a1a1a1] transition-colors hover:border-[#0070f3] hover:text-[#fafafa]"
                >
                  Sort: {transcriptSort === "recent" ? "Most recent" : "Deal size"}
                  <span className="text-[#0070f3]">⇅</span>
                </button>
              </div>
            </div>

            <div className="flex flex-col gap-2.5">
              {menLoading &&
                Array.from({ length: 5 }).map((_, i) => (
                  <div key={i} className="h-[120px] animate-pulse border border-[#1a1a1a] bg-[#0a0a0a]" />
                ))}

              {!menLoading && filteredMentions.length === 0 && (
                <div className="border border-[#1a1a1a] bg-[#0a0a0a] px-5 py-8 text-center">
                  <p className="font-mono text-[12px] text-[#525252]">No transcripts match these filters.</p>
                  {hasFilters && (
                    <button
                      data-interactive
                      onClick={clearAll}
                      className="mt-2 font-mono text-[10px] uppercase tracking-[0.15em] text-[#0070f3] hover:text-[#fafafa]"
                    >
                      Reset filters
                    </button>
                  )}
                </div>
              )}

              {filteredMentions.slice(0, visible).map((m, i) => {
                const isOpen = expanded === m.mentionId
                return (
                  <motion.article
                    key={m.mentionId}
                    layout
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.2, delay: Math.min(i * 0.015, 0.15) }}
                    onClick={() => setExpanded(isOpen ? null : m.mentionId)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault()
                        setExpanded(isOpen ? null : m.mentionId)
                      }
                    }}
                    role="button"
                    tabIndex={0}
                    aria-expanded={isOpen}
                    aria-label={`Call with ${m.account} mentioning ${m.competitorName}, ${m.sentiment} sentiment. Toggle details.`}
                    data-interactive
                    className="cursor-pointer border bg-[#0a0a0a] p-4 outline-none transition-colors focus-visible:border-[#0070f3] focus-visible:ring-1 focus-visible:ring-[#0070f3]"
                    style={{ borderColor: isOpen ? "#0070f3" : "#1f1f1f" }}
                  >
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                      <span className="font-sans text-[14px] font-semibold text-[#fafafa]">{m.account}</span>
                      <span className="font-mono text-[10px] uppercase tracking-[0.1em] text-[#525252]">
                        {m.industry} · {m.segment}
                      </span>
                      <span
                        className="ml-auto rounded-sm px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-[0.1em]"
                        style={{ color: sentimentColor(m.sentiment), backgroundColor: `${sentimentColor(m.sentiment)}1a` }}
                      >
                        {m.sentiment}
                      </span>
                    </div>

                    <p className="mt-2.5 font-sans text-[14px] leading-relaxed text-[#d4d4d4]">
                      <span className="text-[#525252]">&ldquo;</span>
                      {highlight(m.snippet, m.competitorName, search)}
                      <span className="text-[#525252]">&rdquo;</span>
                    </p>

                    <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-[#1a1a1a] pt-2.5 font-mono text-[10px] uppercase tracking-[0.1em] text-[#525252]">
                      <button
                        data-interactive
                        onClick={(e) => {
                          e.stopPropagation()
                          setActiveSlug(m.competitorSlug)
                        }}
                        className="text-[#0070f3] transition-colors hover:text-[#fafafa]"
                      >
                        {m.competitorName}
                      </button>
                      <span>·</span>
                      <span>{m.callType}</span>
                      <span>·</span>
                      <span>{m.rep}</span>
                      <span>·</span>
                      <span>{m.durationMinutes}min</span>
                      <span>·</span>
                      <span style={{ color: m.isWon ? "#0070f3" : m.isClosed ? "#f5a623" : "#a1a1a1" }}>{m.stage}</span>
                      <span>·</span>
                      <span>{money(m.opportunityAmount)}</span>
                      <span className="ml-auto flex items-center gap-1.5">
                        {relTime(m.callTimestamp)}
                        <span className="text-[#0070f3]">{isOpen ? "▲" : "▼"}</span>
                      </span>
                    </div>

                    {/* expandable detail */}
                    <AnimatePresence initial={false}>
                      {isOpen && (
                        <motion.div
                          initial={{ height: 0, opacity: 0 }}
                          animate={{ height: "auto", opacity: 1 }}
                          exit={{ height: 0, opacity: 0 }}
                          transition={{ duration: 0.2 }}
                          className="overflow-hidden"
                        >
                          <div className="mt-3 grid grid-cols-2 gap-x-6 gap-y-2 border-t border-[#1a1a1a] pt-3 sm:grid-cols-3">
                            <Detail label="Opportunity" value={m.opportunity} />
                            <Detail label="Deal Amount" value={money(m.opportunityAmount)} />
                            <Detail label="Stage" value={m.stage} />
                            <Detail label="Account Rep" value={m.rep} />
                            <Detail label="Call Type" value={m.callType} />
                            <Detail label="Call Date" value={fullDate(m.callTimestamp)} />
                            <Detail label="Duration" value={`${m.durationMinutes} min`} />
                            <Detail label="Competitor" value={`${m.competitorName} · ${m.competitorCategory}`} />
                            <Detail label="Call ID" value={m.callId} mono />
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </motion.article>
                )
              })}

              {!menLoading && filteredMentions.length > visible && (
                <button
                  data-interactive
                  onClick={() => setVisible((v) => v + 20)}
                  className="border border-[#262626] bg-[#0a0a0a] py-3 font-mono text-[11px] uppercase tracking-[0.15em] text-[#a1a1a1] transition-colors hover:border-[#0070f3] hover:text-[#fafafa]"
                >
                  Load more · {num(filteredMentions.length - visible)} remaining
                </button>
              )}
            </div>
          </section>
        </div>
      </div>
    </div>
  )
}

function pct(part: number, c: CompetitorSignal): number {
  const total = c.positive + c.neutral + c.negative || 1
  return (part / total) * 100
}

function highlight(text: string, term: string, query: string) {
  // build a list of terms to highlight: competitor name (blue) + search query (amber bg)
  let nodes: React.ReactNode[] = [text]

  const apply = (segments: React.ReactNode[], needle: string, render: (s: string, k: string) => React.ReactNode) => {
    if (!needle) return segments
    const out: React.ReactNode[] = []
    segments.forEach((seg, si) => {
      if (typeof seg !== "string") {
        out.push(seg)
        return
      }
      let rest = seg
      let guard = 0
      while (guard < 50) {
        const idx = rest.toLowerCase().indexOf(needle.toLowerCase())
        if (idx === -1) {
          out.push(rest)
          break
        }
        if (idx > 0) out.push(rest.slice(0, idx))
        out.push(render(rest.slice(idx, idx + needle.length), `${si}-${guard}`))
        rest = rest.slice(idx + needle.length)
        guard++
      }
    })
    return out
  }

  nodes = apply(nodes, term, (s, k) => (
    <span key={`c${k}`} className="font-semibold text-[#0070f3]">
      {s}
    </span>
  ))
  const q = query.trim()
  if (q && q.toLowerCase() !== term.toLowerCase()) {
    nodes = apply(nodes, q, (s, k) => (
      <span key={`q${k}`} className="rounded-sm bg-[#f5a623]/25 text-[#fafafa]">
        {s}
      </span>
    ))
  }
  return <>{nodes}</>
}

function Detail({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="flex flex-col gap-0.5">
      <span className="font-mono text-[9px] uppercase tracking-[0.15em] text-[#525252]">{label}</span>
      <span className={`text-[12px] text-[#d4d4d4] ${mono ? "font-mono" : "font-sans"}`}>{value || "—"}</span>
    </div>
  )
}

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      data-interactive
      onClick={onClick}
      className="border px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.1em] transition-colors"
      style={{
        borderColor: active ? "#0070f3" : "#262626",
        color: active ? "#fafafa" : "#a1a1a1",
        backgroundColor: active ? "#0070f31a" : "transparent",
      }}
    >
      {children}
    </button>
  )
}

function SummaryStat({
  label,
  value,
  loading,
  accent,
}: {
  label: string
  value: string
  loading?: boolean
  accent?: boolean
}) {
  return (
    <div className="flex flex-col gap-1 bg-black px-4 py-4">
      <span className="font-mono text-[10px] uppercase tracking-[0.15em] text-[#525252]">{label}</span>
      {loading ? (
        <span className="h-6 w-16 animate-pulse bg-[#1a1a1a]" />
      ) : (
        <span
          className="font-sans text-2xl font-black tabular-nums tracking-tight"
          style={{ color: accent ? "#0070f3" : "#fafafa" }}
        >
          {value}
        </span>
      )}
    </div>
  )
}
