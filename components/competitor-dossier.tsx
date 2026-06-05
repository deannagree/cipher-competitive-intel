"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import { ArrowLeft, AlertTriangle, Download, Copy, Flag, Check } from "lucide-react"
import { motion } from "motion/react"
import { useFeedback } from "./feedback/feedback-provider"
import {
  SURFACE_GROUPS,
  SURFACE_LABEL,
  TEAMS,
  ALL_SEGMENTS,
  SEGMENT_TITLE,
  segmentsFor,
  buildDossier,
  getPricingView,
  resolveMultiSurface,
  type Competitor,
  type CompetitorDossier,
  type LimitationStatus,
  type PricingView,
  type ProductSurface,
  type SurfaceMatchup,
  type Team,
  type ThreatLevel,
} from "@/lib/data"
import { SurfaceDrawer } from "@/components/surface-drawer"
import { SurfaceRouterWidget } from "@/components/surface-router-widget"

// ----------------------------------------------------------------------------
// shared primitives
// ----------------------------------------------------------------------------

function SectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <div className="mb-8">
      <span className="font-mono text-[11px] uppercase tracking-[0.2em] text-[#525252]">
        {children}
      </span>
      <div className="mt-3 h-px w-full bg-[#262626]" />
    </div>
  )
}

const LIMITATION_ACCENT: Record<LimitationStatus, string> = {
  CONFIRMED: "#ff4444",
  REPORTED: "#ffb020",
  DISPUTED: "#525252",
}

// the 16 canonical sections, in scroll order — drives the left-rail TOC
const SECTIONS: { id: string; label: string }[] = [
  { id: "hero", label: "Hero" },
  { id: "snapshot", label: "Company Snapshot" },
  { id: "frame", label: "The Frame" },
  { id: "threaten", label: "What They Threaten" },
  { id: "capabilities", label: "Capabilities" },
  { id: "limitations", label: "Limitations" },
  { id: "forum", label: "Forum Signal" },
  { id: "pricing", label: "On-Ramp & Head-to-Head" },
  { id: "market", label: "Market Position" },
  { id: "they-win", label: "Where They Win" },
  { id: "we-win", label: "Where We Win" },
  { id: "ties", label: "The Ties" },
  { id: "disarm", label: "The Disarm" },
  { id: "disqualifiers", label: "Disqualifiers" },
  { id: "questions", label: "Discovery Questions" },
  { id: "sources", label: "Sources" },
]

// ----------------------------------------------------------------------------
// sentiment chart — two diverging polylines over 12 months
// ----------------------------------------------------------------------------

function SentimentChart({ sentiment }: { sentiment: CompetitorDossier["forumSignal"]["sentiment"] }) {
  const W = 420
  const H = 200
  const pad = 8

  const toPath = (points: number[]) => {
    const stepX = (W - pad * 2) / (points.length - 1)
    return points
      .map((p, i) => {
        const x = pad + i * stepX
        const y = pad + (1 - p / 100) * (H - pad * 2)
        return `${i === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`
      })
      .join(" ")
  }

  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      className="h-auto w-full"
      role="img"
      aria-label="Sentiment over 12 months: founders trending up, production engineers trending down"
    >
      {[0.25, 0.5, 0.75].map((g) => (
        <line
          key={g}
          x1={pad}
          x2={W - pad}
          y1={pad + g * (H - pad * 2)}
          y2={pad + g * (H - pad * 2)}
          stroke="#1a1a1a"
          strokeWidth={1}
        />
      ))}
      <path d={toPath(sentiment.up.points)} fill="none" stroke="#0070f3" strokeWidth={2.5} />
      <path d={toPath(sentiment.down.points)} fill="none" stroke="#ff4444" strokeWidth={2.5} />
    </svg>
  )
}

// ----------------------------------------------------------------------------
// denser limitation card — horizontal layout, 2-line clamp, click to expand
// ----------------------------------------------------------------------------

function LimitationCard({ l }: { l: CompetitorDossier["limitations"][number] }) {
  const [open, setOpen] = useState(false)
  const accent = LIMITATION_ACCENT[l.status]
  return (
    <button
      data-interactive
      onClick={() => setOpen((o) => !o)}
      className="flex w-full items-start gap-5 bg-[#0a0a0a] p-5 text-left transition-colors hover:bg-[#111]"
      style={{ borderLeft: `4px solid ${accent}` }}
      aria-expanded={open}
    >
      <span
        className="mt-1 shrink-0 border px-2 py-1 font-mono text-[9px] uppercase leading-none tracking-[0.15em]"
        style={{ color: accent, borderColor: accent }}
      >
        {l.status}
      </span>
      <div className="min-w-0">
        <h3 className="font-sans text-lg font-bold leading-tight text-[#fafafa]">{l.title}</h3>
        <p
          className={`mt-1.5 font-sans text-sm leading-relaxed text-[#a1a1a1] text-pretty ${
            open ? "" : "line-clamp-2"
          }`}
        >
          {l.body}
        </p>
      </div>
    </button>
  )
}

// ----------------------------------------------------------------------------
// pricing — focused free-tier on-ramp + enterprise head-to-head
// ----------------------------------------------------------------------------

const THREAT_COLOR: Record<ThreatLevel, string> = {
  HIGH: "#ff4444",
  MEDIUM: "#ffb020",
  LOW: "#525252",
}

function PricingSection({
  pricing,
  competitorName,
}: {
  pricing: PricingView
  competitorName: string
}) {
  const { onRamp, enterprise } = pricing
  const threatColor = THREAT_COLOR[onRamp.threat]

  return (
    <>
      <SectionLabel>08 — The On-Ramp &amp; The Head-to-Head</SectionLabel>
      <p className="mb-10 max-w-[760px] font-sans text-sm leading-relaxed text-[#a1a1a1] text-pretty">
        {pricing.framing}
      </p>

      {/* BLOCK A — THE FREE TIER */}
      <div className="mb-5 font-mono text-[10px] uppercase tracking-[0.2em] text-[#525252]">
        Their free tier — the land-and-expand window
      </div>
      <div className="border border-[#262626] bg-[#0a0a0a] p-6">
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-2">
          {/* what they give away */}
          <div>
            <h3 className="font-sans text-xl font-bold leading-tight text-[#fafafa]">
              What they offer free
            </h3>
            <ul className="mt-5 flex flex-col gap-3">
              {onRamp.offers.map((o) => (
                <li key={o} className="flex items-start gap-3">
                  <span className="mt-[9px] h-px w-3 shrink-0 bg-[#525252]" aria-hidden />
                  <span className="font-sans text-sm leading-relaxed text-[#fafafa] text-pretty">
                    {o}
                  </span>
                </li>
              ))}
            </ul>
          </div>

          {/* expansion read */}
          <div>
            <h3 className="font-sans text-xl font-bold leading-tight text-[#fafafa]">
              The expansion risk
            </h3>
            <p className="mt-5 font-sans text-sm leading-relaxed text-[#a1a1a1] text-pretty">
              {onRamp.expansionRead}
            </p>
          </div>
        </div>

        {/* verdict */}
        <div className="mt-8 border-t border-[#262626] pt-5">
          <span
            className="font-mono text-[11px] uppercase tracking-[0.15em]"
            style={{ color: threatColor }}
          >
            On-ramp threat: {onRamp.threat}
          </span>
          <span className="ml-3 font-sans text-sm leading-relaxed text-[#a1a1a1]">
            {onRamp.threatNote}
          </span>
        </div>
      </div>

      {/* BLOCK B — ENTERPRISE HEAD-TO-HEAD */}
      <div className="mb-5 mt-12 font-mono text-[10px] uppercase tracking-[0.2em] text-[#525252]">
        Enterprise tier — them vs Vercel
      </div>
      <div className="border border-[#262626]">
        {/* column headers */}
        <div className="grid grid-cols-[120px_1fr_1fr] border-b border-[#262626] bg-[#0a0a0a] sm:grid-cols-[160px_1fr_1fr]">
          <div className="px-4 py-4" aria-hidden />
          <div className="border-l border-[#262626] px-4 py-4 font-sans text-lg font-bold text-[#fafafa]">
            {competitorName}
          </div>
          <div className="border-l border-[#262626] px-4 py-4 font-sans text-lg font-bold text-[#fafafa]">
            <span className="text-[#0070f3]">Vercel</span>{" "}
            {enterprise.vercelProduct.replace(/^Vercel\s*/i, "")}
          </div>
        </div>

        {/* rows */}
        {enterprise.rows.map((row) => {
          const themColor = row.winner === "them" ? "#ffb020" : "#fafafa"
          const usColor = row.winner === "us" ? "#0070f3" : "#fafafa"
          return (
            <div
              key={row.label}
              className="grid grid-cols-[120px_1fr_1fr] border-b border-[#1f1f1f] last:border-b-0 sm:grid-cols-[160px_1fr_1fr]"
            >
              <div className="px-4 py-3.5 font-mono text-[10px] uppercase leading-tight tracking-wide text-[#525252]">
                {row.label}
              </div>
              <div
                className="border-l border-[#262626] px-4 py-3.5 font-sans text-[13px] leading-snug text-pretty"
                style={{ color: themColor }}
              >
                {row.them}
              </div>
              <div
                className="border-l border-[#262626] px-4 py-3.5 font-sans text-[13px] leading-snug text-pretty"
                style={{ color: usColor }}
              >
                {row.us}
              </div>
            </div>
          )
        })}
      </div>

      {/* net read */}
      <div className="mt-6 bg-[#0a0a0a] p-6" style={{ borderLeft: "4px solid #0070f3" }}>
        <div className="mb-3 font-mono text-[10px] uppercase tracking-[0.2em] text-[#525252]">
          Net enterprise read
        </div>
        <p className="font-sans text-sm leading-relaxed text-[#fafafa] text-pretty">
          {enterprise.netRead}
        </p>
      </div>

      {enterprise.communityReported ? (
        <p className="mt-4 font-mono text-[10px] uppercase tracking-wide text-[#525252]">
          Enterprise pricing is opaque — comparison based on community-reported figures.
        </p>
      ) : null}

      {pricing.structuralCallout ? (
        <div className="mt-6 bg-[#0a0a0a] p-6" style={{ borderLeft: "4px solid #0070f3" }}>
          <div className="mb-3 font-mono text-[10px] uppercase tracking-[0.2em] text-[#525252]">
            Transparent &amp; poolable vs opaque &amp; locked
          </div>
          <p className="font-sans text-sm leading-relaxed text-[#fafafa] text-pretty">
            {pricing.structuralCallout}
          </p>
        </div>
      ) : null}
    </>
  )
}

// ----------------------------------------------------------------------------
// discovery questions — team-filterable
// ----------------------------------------------------------------------------

function TeamChip({
  label,
  selected,
  onClick,
}: {
  label: string
  selected: boolean
  onClick: () => void
}) {
  return (
    <button
      data-interactive
      onClick={onClick}
      className="shrink-0 whitespace-nowrap border px-3 py-1.5 font-mono text-[10px] uppercase leading-none tracking-wide transition-colors duration-200 focus:outline-none"
      style={{
        color: selected ? "#0070f3" : "#a1a1a1",
        borderColor: selected ? "#0070f3" : "#262626",
        boxShadow: selected ? "0 6px 18px -8px rgba(0,112,243,0.6)" : "none",
      }}
      aria-pressed={selected}
    >
      {label}
    </button>
  )
}

function QuestionsSection({ questions }: { questions: CompetitorDossier["questions"] }) {
  const [team, setTeam] = useState<Team | null>(null)

  const present = useMemo(() => {
    const set = new Set<Team>()
    for (const q of questions) for (const t of q.teams) set.add(t)
    return TEAMS.filter((t) => set.has(t))
  }, [questions])

  const filtered = useMemo(
    () => (team === null ? questions : questions.filter((q) => q.teams.includes(team))),
    [questions, team],
  )

  return (
    <>
      <SectionLabel>15 — Discovery Questions</SectionLabel>
      <div className="mb-10 flex flex-wrap items-center gap-2">
        <TeamChip label="ALL" selected={team === null} onClick={() => setTeam(null)} />
        {present.map((t) => (
          <TeamChip
            key={t}
            label={t}
            selected={team === t}
            onClick={() => setTeam((cur) => (cur === t ? null : t))}
          />
        ))}
      </div>

      <ol className="space-y-8">
        {filtered.map((q, i) => (
          <li key={q.text} className="flex items-start gap-6">
            <span className="font-mono text-4xl leading-none text-[#262626] lg:text-5xl">
              {String(i + 1).padStart(2, "0")}
            </span>
            <div className="min-w-0 pt-1">
              <span className="block font-sans text-lg leading-relaxed text-[#fafafa] lg:text-xl text-pretty">
                {q.text}
              </span>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {q.teams.map((t) => {
                  const lit = team === t
                  return (
                    <span
                      key={t}
                      className="border px-1.5 py-0.5 font-mono text-[9px] uppercase leading-none tracking-wide transition-colors"
                      style={{
                        color: lit ? "#0070f3" : "#525252",
                        borderColor: lit ? "#0070f3" : "#262626",
                      }}
                    >
                      {t}
                    </span>
                  )
                })}
              </div>
            </div>
          </li>
        ))}
      </ol>
    </>
  )
}

// ----------------------------------------------------------------------------
// multi-surface analysis — interactive matchup rows for companies that ship a
// product on many Vercel surfaces. Replaces the flat threaten-grid. Each row
// opens a per-surface drawer with the tactical product-vs-product brief.
// ----------------------------------------------------------------------------

function MultiSurfaceAnalysis({
  matchups,
  intro,
  onOpen,
}: {
  matchups: SurfaceMatchup[]
  intro: string
  onOpen: (surface: ProductSurface) => void
}) {
  // strongest threats first
  const sorted = useMemo(() => [...matchups].sort((a, b) => b.signal - a.signal), [matchups])

  return (
    <>
      <SectionLabel>04 — Multi-Surface Analysis</SectionLabel>
      <p className="mb-6 max-w-[760px] font-sans text-xl leading-relaxed text-[#fafafa] text-pretty">
        {intro}
      </p>
      <p className="mb-8 font-mono text-[11px] uppercase tracking-[0.15em] text-[#525252]">
        {`${matchups.length} surfaces contested — select a matchup for the product-vs-product brief`}
      </p>

      <div className="flex flex-col border-t border-[#262626]">
        {sorted.map((m) => (
          <button
            key={m.surface}
            data-interactive
            onClick={() => onOpen(m.surface)}
            className="group grid grid-cols-[1fr_auto] items-center gap-4 border-b border-[#262626] py-5 text-left transition-colors hover:bg-[#0f0f0f]"
            aria-label={`${m.competitorProduct} versus Vercel ${SURFACE_LABEL[m.surface]}`}
          >
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                <span className="font-sans text-lg font-bold leading-tight text-[#fafafa]">
                  {m.competitorProduct}
                </span>
                <span className="font-mono text-[10px] uppercase tracking-wide text-[#525252]">
                  vs
                </span>
                <span className="font-mono text-[11px] uppercase tracking-wide text-[#0070f3]">
                  {`Vercel ${SURFACE_LABEL[m.surface]}`}
                </span>
                {m.note ? (
                  <span className="border border-[#0070f3] px-1.5 py-0.5 font-mono text-[8px] uppercase leading-none tracking-[0.15em] text-[#0070f3]">
                    {m.note}
                  </span>
                ) : null}
              </div>
              <p className="mt-2 max-w-[640px] font-sans text-sm leading-relaxed text-[#a1a1a1] text-pretty line-clamp-1 group-hover:line-clamp-none">
                {m.matchup}
              </p>
            </div>

            <div className="flex shrink-0 items-center gap-4">
              <div className="flex items-center gap-1" aria-hidden>
                {[1, 2, 3, 4, 5].map((n) => (
                  <span
                    key={n}
                    className="h-2 w-2 rounded-full"
                    style={{
                      backgroundColor: n <= m.signal ? "#0070f3" : "transparent",
                      border: `1px solid ${n <= m.signal ? "#0070f3" : "#262626"}`,
                    }}
                  />
                ))}
                <span className="sr-only">{`threat signal ${m.signal} out of 5`}</span>
              </div>
              <span className="font-mono text-[10px] uppercase tracking-[0.15em] text-[#525252] transition-colors group-hover:text-[#0070f3]">
                Open →
              </span>
            </div>
          </button>
        ))}
      </div>
    </>
  )
}

// ----------------------------------------------------------------------------
// left-rail table of contents with scroll-spy
// ----------------------------------------------------------------------------

function TableOfContents({
  active,
  onJump,
  onCopyDisarm,
  sections,
}: {
  active: string
  onJump: (id: string) => void
  onCopyDisarm: () => void
  sections: { id: string; label: string }[]
}) {
  const [copied, setCopied] = useState(false)
  const handleCopy = () => {
    onCopyDisarm()
    setCopied(true)
    setTimeout(() => setCopied(false), 1800)
  }
  return (
    <nav className="sticky top-24 hidden h-[calc(100vh-8rem)] w-52 shrink-0 flex-col lg:flex">
      <div className="min-h-0 flex-1 overflow-y-auto pr-2">
        <div className="mb-4 font-mono text-[10px] uppercase tracking-[0.2em] text-[#525252]">
          Contents
        </div>
        <ul className="flex flex-col">
          {sections.map((s) => {
            const on = active === s.id
            return (
              <li key={s.id}>
                <button
                  data-interactive
                  onClick={() => onJump(s.id)}
                  className="w-full border-l-2 py-2 pl-3 text-left font-sans text-[13px] leading-tight transition-colors"
                  style={{
                    color: on ? "#fafafa" : "#a1a1a1",
                    borderColor: on ? "#0070f3" : "transparent",
                  }}
                >
                  {s.label}
                </button>
              </li>
            )
          })}
        </ul>
      </div>

      <div className="mt-4 flex flex-col gap-3 border-t border-[#262626] pt-4">
        <button
          data-interactive
          onClick={handleCopy}
          className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-wide text-[#a1a1a1] transition-colors hover:text-[#fafafa]"
        >
          {copied ? (
            <Check className="h-3.5 w-3.5 text-[#0070f3]" />
          ) : (
            <Copy className="h-3.5 w-3.5" />
          )}
          {copied ? "Copied" : "Copy Disarm"}
        </button>
        <button
          data-interactive
          className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-wide text-[#a1a1a1] transition-colors hover:text-[#fafafa]"
        >
          <Download className="h-3.5 w-3.5" />
          Download Card
        </button>
        <button
          data-interactive
          className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-wide text-[#a1a1a1] transition-colors hover:text-[#fafafa]"
        >
          <Flag className="h-3.5 w-3.5" />
          Flag Outdated
        </button>
      </div>
    </nav>
  )
}

// ----------------------------------------------------------------------------
// main
// ----------------------------------------------------------------------------

export function CompetitorDossierView({
  competitor,
  categoryName,
  onBack,
  initialSurface = null,
}: {
  competitor: Competitor
  categoryName: string
  onBack: () => void
  // when set (from the command palette sub-results), auto-open this surface drawer
  initialSurface?: ProductSurface | null
}) {
  // authored dossier wins; otherwise synthesize the full format from base fields
  const d = useMemo(() => competitor.dossier ?? buildDossier(competitor), [competitor])

  // MULTI-SURFACE — the consolidated company model. When present, section 4
  // renders the interactive matchup list + per-surface drawer instead of the
  // flat threaten-grid.
  const multiSurface = useMemo(() => resolveMultiSurface(competitor), [competitor])
  const [openSurface, setOpenSurface] = useState<ProductSurface | null>(null)
  const openMatchup = useMemo(
    () => multiSurface?.find((m) => m.surface === openSurface) ?? null,
    [multiSurface, openSurface],
  )
  // auto-open a surface drawer when navigated from a search sub-result
  useEffect(() => {
    if (initialSurface && multiSurface?.some((m) => m.surface === initialSurface)) {
      setOpenSurface(initialSurface)
    }
  }, [initialSurface, multiSurface, competitor])

  // dynamic TOC label — the threaten section is renamed for multi-surface cards
  const sections = useMemo(
    () =>
      SECTIONS.map((s) =>
        s.id === "threaten" && multiSurface ? { ...s, label: "Multi-Surface Analysis" } : s,
      ),
    [multiSurface],
  )
  // resolved free-tier on-ramp + enterprise head-to-head for the pricing section
  const pricing = useMemo(() => getPricingView(competitor), [competitor])
  // sales segments this competitor competes in (for the snapshot card)
  const segments = useMemo(() => segmentsFor(competitor.slug).segments, [competitor])

  // WHERE VERCEL WINS — security and sandbox cards get the transparency wedge:
  // published, per-unit pricing vs a competitor's sales-led enterprise quote.
  const weWin = useMemo(() => {
    const base = d.whereWeWin
    const securitySurfaces = ["Bot Management", "BotID", "Web Application Firewall", "Platform Security"]
    const isSecurity = competitor.threatens.some((s) => securitySurfaces.includes(s))
    const isSandbox = competitor.threatens.includes("Sandbox")
    if (!isSecurity && !isSandbox) return base
    // avoid double-adding if an authored card already states it
    if (base.some((w) => /per-request pricing|per-CPU-hour pricing/i.test(w.body))) return base
    const body =
      isSandbox && !isSecurity
        ? `Published, per-CPU-hour pricing. ${competitor.name}'s enterprise pricing requires a sales conversation; Vercel's Sandbox is $0.128/CPU-hour plus $0.08/GB-hr storage on a public rate card. Forecastable, poolable, no amendment to scale.`
        : `Published, per-request pricing. ${competitor.name}'s enterprise pricing requires a sales conversation; Vercel's BotID is $0.001/request${
            isSandbox ? " and Sandbox is $0.128/CPU-hour" : ""
          } on a public rate card. Forecastable, poolable, no amendment to scale.`
    return [...base, { title: "Transparent, Forecastable Pricing", body }]
  }, [d.whereWeWin, competitor])

  // MULTI-SURFACE THREATEN — per-surface signal strengths drive the dot grid.
  const signalMap = useMemo(() => {
    const m = new Map<string, { signal: number; note?: string }>()
    for (const s of d.threatenSignals ?? []) m.set(s.surface, { signal: s.signal, note: s.note })
    return m
  }, [d.threatenSignals])
  const hasSignals = signalMap.size > 0

  const scrollRef = useRef<HTMLDivElement>(null)
  const [active, setActive] = useState<string>("hero")
  const { openFeedback } = useFeedback()

  // scroll-spy: track which section is currently in view
  useEffect(() => {
    const root = scrollRef.current
    if (!root) return
    const els = SECTIONS.map((s) => root.querySelector<HTMLElement>(`#${s.id}`)).filter(
      Boolean,
    ) as HTMLElement[]
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => b.intersectionRatio - a.intersectionRatio)
        if (visible[0]) setActive(visible[0].target.id)
      },
      { root, rootMargin: "-30% 0px -55% 0px", threshold: [0, 0.25, 0.5, 1] },
    )
    els.forEach((el) => observer.observe(el))
    return () => observer.disconnect()
  }, [competitor])

  const jump = (id: string) => {
    const root = scrollRef.current
    const el = root?.querySelector<HTMLElement>(`#${id}`)
    if (!root || !el) return
    const top = el.getBoundingClientRect().top - root.getBoundingClientRect().top + root.scrollTop - 96
    root.scrollTo({ top, behavior: "smooth" })
  }

  const copyDisarm = () => {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      navigator.clipboard.writeText(d.disarm).catch(() => {})
    }
  }

  return (
    <>
    <motion.div
      ref={scrollRef}
      initial={{ x: "100%" }}
      animate={{ x: 0 }}
      exit={{ x: "100%" }}
      transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }}
      className="absolute inset-0 z-30 flex flex-col overflow-y-auto bg-black"
    >
      {/* top bar */}
      <header className="sticky top-0 z-20 flex h-20 shrink-0 items-center justify-between border-b border-[#262626] bg-black/90 px-6 backdrop-blur-sm">
        <button
          onClick={onBack}
          data-interactive
          className="flex items-center gap-2 font-mono text-[11px] tracking-[0.15em] text-[#a1a1a1] transition-colors hover:text-[#fafafa]"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          {categoryName}
        </button>
        <span className="font-mono text-[11px] tracking-[0.15em] text-[#525252]">
          BATTLECARD / {competitor.slug.toUpperCase()}
        </span>
      </header>

      <div className="mx-auto flex w-full max-w-[1400px] gap-10 px-6 md:px-12">
          <TableOfContents active={active} onJump={jump} onCopyDisarm={copyDisarm} sections={sections} />

        {/* main content column */}
        <div className="min-w-0 flex-1">
          {/* SECTION 1 — HERO */}
          <section id="hero" className="relative flex min-h-[78vh] flex-col justify-center py-16">
            {(competitor.threatTier ?? "active") === "active" ? (
              <div className="mb-6 flex items-center gap-3">
                <span className="inline-flex items-center gap-2 border border-[#ff4444] px-3 py-1.5 font-mono text-[11px] uppercase tracking-[0.2em] text-[#ff4444]">
                  <span className="h-2 w-2 rounded-full bg-[#ff4444]" aria-hidden />
                  Active Threat
                </span>
                {competitor.signalStrength ? (
                  <span className="flex items-center gap-1.5">
                    {[1, 2, 3, 4, 5].map((n) => (
                      <span
                        key={n}
                        className="h-2 w-2 rounded-full"
                        style={{
                          backgroundColor: n <= competitor.signalStrength! ? "#ff4444" : "transparent",
                          border: `1px solid ${n <= competitor.signalStrength! ? "#ff4444" : "#262626"}`,
                        }}
                        aria-hidden
                      />
                    ))}
                    <span className="sr-only">{`Signal ${competitor.signalStrength} out of 5`}</span>
                  </span>
                ) : null}
              </div>
            ) : null}
            <h1 className="font-sans font-black uppercase leading-[0.85] tracking-tighter text-[#fafafa] text-[56px] sm:text-[88px] lg:text-[108px] xl:text-[124px]">
              {competitor.name}
            </h1>
            <p className="mt-8 max-w-3xl font-sans text-xl font-light leading-relaxed text-[#a1a1a1] lg:text-2xl text-pretty">
              {d.subtitle}
            </p>

            <div className="mt-14 grid grid-cols-2 gap-x-12 gap-y-6 sm:max-w-2xl sm:grid-cols-4">
              {d.heroMeta.map((m) => (
                <div key={m.label}>
                  <div className="font-mono text-[11px] tracking-[0.2em] text-[#525252]">
                    {m.label}
                  </div>
                  <div className="mt-1.5 font-mono text-sm text-[#fafafa]">{m.value}</div>
                </div>
              ))}
            </div>
          </section>

          {/* SECTION 2 — COMPANY SNAPSHOT (2 columns) */}
          <section id="snapshot" className="py-12">
            <SectionLabel>02 — Company Snapshot</SectionLabel>
            <div className="grid grid-cols-1 gap-px bg-[#262626] sm:grid-cols-2">
              {d.snapshot.map((s) => (
                <div key={s.label} className="bg-[#0a0a0a] p-6">
                  <div className="font-mono text-[10px] uppercase tracking-[0.2em] text-[#525252]">
                    {s.label}
                  </div>
                  <div className="mt-3 font-sans text-[32px] font-black leading-none tracking-tight text-[#fafafa]">
                    {s.value}
                  </div>
                  {s.sub ? (
                    <div className="mt-2 font-mono text-[11px] text-[#a1a1a1]">{s.sub}</div>
                  ) : null}
                </div>
              ))}
            </div>

            {/* segment coverage — which deal sizes this competitor shows up in */}
            <div className="mt-px bg-[#0a0a0a] p-6">
              <div className="font-mono text-[10px] uppercase tracking-[0.2em] text-[#525252]">
                Segments
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-2.5">
                {ALL_SEGMENTS.map((seg) => {
                  const on = segments.includes(seg)
                  return (
                    <span
                      key={seg}
                      className="border px-3 py-1.5 font-mono text-[12px] uppercase tracking-wide"
                      style={{
                        color: on ? "#0070f3" : "#525252",
                        borderColor: on ? "#0070f3" : "#262626",
                      }}
                    >
                      {SEGMENT_TITLE[seg]}
                    </span>
                  )
                })}
              </div>
              <div className="mt-3 font-mono text-[11px] text-[#a1a1a1]">
                Where {competitor.name} actually competes in deals.
              </div>
            </div>
          </section>

          {/* SECTION 3 — THE FRAME (full-width pull-quote) */}
          <section id="frame" className="py-12">
            <SectionLabel>03 — The Frame</SectionLabel>
            <blockquote className="mx-auto max-w-[720px] text-center font-sans text-3xl font-light italic leading-tight text-[#fafafa] text-balance sm:text-4xl lg:text-5xl">
              <span className="text-[#0070f3]">{'"'}</span>
              {d.frame}
              <span className="text-[#0070f3]">{'"'}</span>
            </blockquote>
            <p className="mt-8 text-center font-mono text-[11px] uppercase tracking-[0.2em] text-[#525252]">
              The objection you will hear on discovery calls
            </p>
          </section>

          {/* SECTION 4 — WHAT THEY THREATEN / MULTI-SURFACE ANALYSIS */}
          <section id="threaten" className="py-12">
            {multiSurface ? (
              <MultiSurfaceAnalysis
                matchups={multiSurface}
                intro={d.threatenIntro}
                onOpen={setOpenSurface}
              />
            ) : (
            <>
            <SectionLabel>04 — What They Threaten</SectionLabel>
            <p className="mb-10 max-w-[720px] font-sans text-xl leading-relaxed text-[#fafafa] text-pretty">
              {d.threatenIntro}
            </p>
            <div className="flex flex-col gap-10">
              {SURFACE_GROUPS.map((group) => (
                <div key={group.label}>
                  <div className="mb-4 font-mono text-[9px] uppercase tracking-[0.25em] text-[#525252]">
                    {group.label}
                  </div>
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                    {group.surfaces.map((surface) => {
                      const threatened = competitor.threatens.includes(surface)
                      const sig = signalMap.get(surface)
                      // multi-surface cards (with per-surface signals) keep the
                      // outline style and use dots; single-surface cards keep the
                      // original solid-fill lit state.
                      const useSignals = hasSignals && threatened
                      return (
                        <div
                          key={surface}
                          className="flex h-24 flex-col justify-between border p-4 transition-colors"
                          style={{
                            backgroundColor: threatened && !hasSignals ? "#0070f3" : "transparent",
                            borderColor: threatened ? "#0070f3" : "#262626",
                          }}
                        >
                          {useSignals ? (
                            <div className="flex items-center gap-1.5">
                              {[1, 2, 3, 4, 5].map((n) => (
                                <span
                                  key={n}
                                  className="h-2 w-2 rounded-full"
                                  style={{
                                    backgroundColor: n <= (sig?.signal ?? 0) ? "#0070f3" : "transparent",
                                    border: `1px solid ${n <= (sig?.signal ?? 0) ? "#0070f3" : "#262626"}`,
                                  }}
                                  aria-hidden
                                />
                              ))}
                              {sig?.note ? (
                                <span className="ml-1 font-mono text-[8px] uppercase tracking-[0.15em] text-[#525252]">
                                  {sig.note}
                                </span>
                              ) : null}
                            </div>
                          ) : threatened ? (
                            // single-surface threat: no dot row, just label the lit tile PRIMARY
                            <span className="font-mono text-[8px] uppercase tracking-[0.15em] text-[#cfe3ff]">
                              Primary
                            </span>
                          ) : (
                            <span aria-hidden />
                          )}
                          <span
                            className="font-sans text-sm font-medium leading-tight"
                            style={{
                              color: threatened
                                ? hasSignals
                                  ? "#0070f3"
                                  : "#fafafa"
                                : "#525252",
                            }}
                          >
                            {surface}
                            {useSignals ? (
                              <span className="sr-only">
                                {` — threat signal ${sig?.signal ?? 0} out of 5`}
                              </span>
                            ) : null}
                          </span>
                        </div>
                      )
                    })}
                  </div>
                </div>
              ))}
            </div>
            </>
            )}
          </section>

          {/* SECTION 5 — CAPABILITIES (2 columns) */}
          <section id="capabilities" className="py-12">
            <SectionLabel>05 — What They Actually Do</SectionLabel>
            <div className="grid grid-cols-1 gap-8 lg:grid-cols-2">
              <p className="font-sans text-lg leading-relaxed text-[#fafafa] text-pretty">
                {d.capabilities.prose}
              </p>
              <div className="flex flex-col">
                {d.capabilities.stats.map((s) => (
                  <div
                    key={s.label}
                    className="flex items-baseline justify-between gap-6 border-b border-[#262626] py-3"
                  >
                    <span className="font-mono text-[11px] uppercase tracking-wide text-[#525252]">
                      {s.label}
                    </span>
                    <span className="text-right font-sans text-base font-medium text-[#fafafa]">
                      {s.value}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </section>

          {/* SECTION 6 — LIMITATIONS (denser horizontal cards) */}
          <section id="limitations" className="py-12">
            <SectionLabel>06 — What They Cannot Do</SectionLabel>
            <div className="flex flex-col gap-3">
              {d.limitations.map((l) => (
                <LimitationCard key={l.title} l={l} />
              ))}
            </div>
          </section>

          {/* SECTION 7 — FORUM SIGNAL (3 columns, kept) */}
          <section id="forum" className="py-12">
            <SectionLabel>07 — What Developers Actually Say</SectionLabel>
            <div className="grid grid-cols-1 gap-10 lg:grid-cols-3">
              <div>
                <div className="mb-4 font-mono text-[10px] uppercase tracking-[0.2em] text-[#525252]">
                  Sentiment Direction
                </div>
                <SentimentChart sentiment={d.forumSignal.sentiment} />
                <div className="mt-4 flex flex-col gap-2">
                  <span className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-wide text-[#0070f3]">
                    <span className="h-px w-4 bg-[#0070f3]" />
                    {d.forumSignal.sentiment.up.label}
                  </span>
                  <span className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-wide text-[#ff4444]">
                    <span className="h-px w-4 bg-[#ff4444]" />
                    {d.forumSignal.sentiment.down.label}
                  </span>
                </div>
              </div>

              <div>
                <div className="mb-4 font-mono text-[10px] uppercase tracking-[0.2em] text-[#525252]">
                  Most Common Praise
                </div>
                <blockquote className="font-sans text-2xl font-light italic leading-snug text-[#fafafa] text-pretty">
                  {d.forumSignal.praise.quote}
                </blockquote>
                <div className="mt-4 font-mono text-[10px] uppercase tracking-wide text-[#525252]">
                  {d.forumSignal.praise.cite}
                </div>
              </div>

              <div>
                <div className="mb-4 font-mono text-[10px] uppercase tracking-[0.2em] text-[#525252]">
                  Most Common Complaint
                </div>
                <blockquote className="font-sans text-2xl font-light italic leading-snug text-[#fafafa] text-pretty">
                  {d.forumSignal.complaint.quote}
                </blockquote>
                <div className="mt-4 font-mono text-[10px] uppercase tracking-wide text-[#525252]">
                  {d.forumSignal.complaint.cite}
                </div>
              </div>
            </div>

            <div className="mt-10 border border-[#262626] bg-[#0a0a0a] p-8">
              <div className="mb-3 font-mono text-[10px] uppercase tracking-[0.2em] text-[#525252]">
                The Migration Pattern
              </div>
              <p className="font-sans text-lg leading-relaxed text-[#fafafa] text-pretty">
                {d.forumSignal.migration}
              </p>
            </div>
          </section>

          {/* SECTION 8 — THE ON-RAMP & THE HEAD-TO-HEAD */}
          <section id="pricing" className="py-12">
            <PricingSection pricing={pricing} competitorName={competitor.name} />
          </section>

          {/* SECTION 9 — MARKET POSITION (2 columns: trajectory + mini-cards) */}
          <section id="market" className="py-12">
            <SectionLabel>09 — Market Position</SectionLabel>
            <div className="grid grid-cols-1 gap-10 lg:grid-cols-2">
              <div className="flex flex-col gap-3">
                {d.marketPosition.arr.map((row) => (
                  <div key={row.date} className="flex items-center gap-4">
                    <span className="w-24 shrink-0 font-mono text-[10px] uppercase tracking-wide text-[#525252]">
                      {row.date}
                    </span>
                    <span className="w-14 shrink-0 font-mono text-sm text-[#fafafa]">
                      {row.value}
                    </span>
                    <div className="h-6 flex-1 bg-[#111]">
                      <div className="h-full bg-[#0070f3]" style={{ width: `${row.pct}%` }} />
                    </div>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-1 gap-px bg-[#262626] sm:grid-cols-2">
                {d.marketPosition.cards.map((c) => (
                  <div key={c.title} className="bg-[#0a0a0a] p-6">
                    <div className="font-mono text-[10px] uppercase tracking-[0.15em] text-[#525252]">
                      {c.title}
                    </div>
                    <p className="mt-3 font-sans text-sm leading-relaxed text-[#a1a1a1] text-pretty">
                      {c.body}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </section>

          {/* SECTION 10 — WHERE THEY WIN — per-surface for multi-surface cards */}
          <section id="they-win" className="py-12">
            <SectionLabel>{`10 — Where ${competitor.name} Wins`}</SectionLabel>
            {d.surfaceBattle ? (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                {d.surfaceBattle.map((s) => (
                  <div
                    key={s.surface}
                    className="border border-[#262626] bg-[#0a0a0a] p-6"
                    style={{ borderLeft: `4px solid ${s.contested ? "#525252" : "#ffb020"}` }}
                  >
                    <div className="flex items-center justify-between gap-3">
                      <h3 className="font-mono text-xs uppercase tracking-[0.15em] text-[#fafafa]">
                        {s.surface}
                      </h3>
                      {s.contested ? (
                        <span className="shrink-0 border border-[#525252] px-1.5 py-0.5 font-mono text-[8px] uppercase tracking-[0.15em] text-[#a1a1a1]">
                          Contested
                        </span>
                      ) : null}
                    </div>
                    <p className="mt-3 font-sans text-base leading-relaxed text-[#a1a1a1] text-pretty">
                      {s.theyWin}
                    </p>
                  </div>
                ))}
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                {d.whereTheyWin.map((w) => (
                  <div
                    key={w.title}
                    className="border border-[#262626] bg-[#0a0a0a] p-6"
                    style={{ borderLeft: "4px solid #ffb020" }}
                  >
                    <h3 className="font-sans text-[22px] font-bold text-[#fafafa]">{w.title}</h3>
                    <p className="mt-2 font-sans text-base leading-relaxed text-[#a1a1a1] text-pretty">
                      {w.body}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* SECTION 11 — WHERE VERCEL WINS — per-surface for multi-surface cards */}
          <section id="we-win" className="py-12">
            <SectionLabel>11 — Where Vercel Wins</SectionLabel>
            {d.surfaceBattle ? (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                {d.surfaceBattle.map((s) => (
                  <div
                    key={s.surface}
                    className="border border-[#262626] bg-[#0a0a0a] p-6"
                    style={{ borderLeft: "4px solid #0070f3" }}
                  >
                    <div className="flex items-center justify-between gap-3">
                      <h3 className="font-mono text-xs uppercase tracking-[0.15em] text-[#fafafa]">
                        {s.surface}
                      </h3>
                      {s.note ? (
                        <span className="shrink-0 border border-[#0070f3] px-1.5 py-0.5 font-mono text-[8px] uppercase tracking-[0.15em] text-[#0070f3]">
                          {s.note}
                        </span>
                      ) : null}
                    </div>
                    <p className="mt-3 font-sans text-base leading-relaxed text-[#a1a1a1] text-pretty">
                      {s.weWin}
                    </p>
                  </div>
                ))}
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                {weWin.map((w) => (
                  <div
                    key={w.title}
                    className="border border-[#262626] bg-[#0a0a0a] p-6"
                    style={{ borderLeft: "4px solid #0070f3" }}
                  >
                    <h3 className="font-sans text-[22px] font-bold text-[#fafafa]">{w.title}</h3>
                    <p className="mt-2 font-sans text-base leading-relaxed text-[#a1a1a1] text-pretty">
                      {w.body}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* SECTION 12 — THE TIES */}
          <section id="ties" className="py-12">
            <SectionLabel>12 — Where It&apos;s A Tie</SectionLabel>
            <p className="max-w-[720px] font-sans text-lg leading-relaxed text-[#fafafa] text-pretty">
              {d.ties}
            </p>
          </section>

          {/* SECTION 13 — THE DISARM (full-width pull-quote) */}
          <section id="disarm" className="py-12">
            <SectionLabel>13 — The Disarm</SectionLabel>
            <div className="bg-[#0a0a0a] p-8 md:p-12">
              <p className="font-sans font-black leading-[1.04] tracking-tight text-[#fafafa] text-balance text-3xl sm:text-4xl lg:text-[56px]">
                {d.disarm}
              </p>
              <p className="mt-8 font-mono text-[10px] uppercase tracking-[0.2em] text-[#525252]">
                The one-sentence reframe
              </p>
            </div>
          </section>

          {/* SECTION 14 — DISQUALIFIERS (2 columns) */}
          <section id="disqualifiers" className="py-12">
            <SectionLabel>14 — When To Walk Away</SectionLabel>
            <ul className="grid grid-cols-1 gap-x-10 gap-y-5 sm:grid-cols-2">
              {d.disqualifiers.map((item, i) => (
                <li key={i} className="flex items-start gap-4">
                  <AlertTriangle className="mt-1 h-5 w-5 shrink-0 text-[#ffb020]" />
                  <span className="font-sans text-base leading-relaxed text-[#fafafa] text-pretty">
                    {item}
                  </span>
                </li>
              ))}
            </ul>
          </section>

          {/* SECTION 15 — DISCOVERY QUESTIONS */}
          <section id="questions" className="py-12">
            <QuestionsSection questions={d.questions} />
          </section>

          {/* SECTION 16 — SOURCES + METADATA */}
          <section id="sources" className="py-12 pb-32">
            <SectionLabel>16 — Sources</SectionLabel>
            <div className="grid grid-cols-1 gap-12 lg:grid-cols-2">
              <div className="flex flex-col gap-8">
                {d.sources.map((group) => (
                  <div key={group.group}>
                    <div className="mb-3 font-mono text-[10px] uppercase tracking-[0.2em] text-[#525252]">
                      {group.group}
                    </div>
                    <ul className="space-y-1.5">
                      {group.links.map((link) => (
                        <li
                          key={link}
                          className="font-mono text-[11px] leading-relaxed text-[#a1a1a1]"
                        >
                          {link}
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>

              <div className="h-fit border border-[#262626] bg-[#0a0a0a] p-8">
                <div className="mb-6 font-mono text-[10px] uppercase tracking-[0.2em] text-[#525252]">
                  Card Metadata
                </div>
                <div className="flex flex-col gap-5">
                  {d.cardMeta.map((m) => (
                    <div key={m.label}>
                      <div className="font-mono text-[10px] uppercase tracking-[0.15em] text-[#525252]">
                        {m.label}
                      </div>
                      <div className="mt-1 font-sans text-sm font-medium text-[#fafafa] text-pretty">
                        {m.value}
                      </div>
                    </div>
                  ))}
                </div>
                <div className="mt-8 border-t border-[#262626] pt-5">
                  <button
                    data-interactive
                    onClick={() =>
                      openFeedback({
                        type: "card-correction",
                        competitorName: competitor.name,
                        source: "Competitor deep-dive",
                      })
                    }
                    className="font-mono text-[10px] uppercase tracking-[0.15em] text-[#0070f3] transition-opacity hover:opacity-70 focus:outline-none"
                  >
                    Submit intel
                  </button>
                  <p className="mt-2 font-mono text-[10px] leading-relaxed text-[#525252]">
                    Spot something wrong, missing, or worth adding? Send it to #project-cipher.
                  </p>
                </div>
              </div>
            </div>
          </section>
        </div>
      </div>
    </motion.div>

      {multiSurface ? (
        <>
          <SurfaceDrawer
            matchup={openMatchup}
            competitorName={competitor.name}
            open={openMatchup !== null}
            onClose={() => setOpenSurface(null)}
          />
          <SurfaceRouterWidget
            competitorName={competitor.name}
            matchups={multiSurface}
            onPick={setOpenSurface}
          />
        </>
      ) : null}
    </>
  )
}
