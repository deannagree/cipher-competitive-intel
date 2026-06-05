"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { motion } from "motion/react"
import { LayoutGrid, List, X, ArrowRight, ChevronDown, Check } from "lucide-react"
import {
  allCompetitors,
  boardCounts,
  SURFACE_GROUPS,
  SURFACE_LABEL,
  SEGMENT_LABEL,
  SEGMENT_TITLE,
  SEGMENT_LETTERS,
  ALL_SEGMENTS,
  spansAllSegments,
  LAST_INDEXED,
  type BoardCompetitor,
  type ProductSurface,
  type Segment,
} from "@/lib/data"
import { CompetitorDrawer } from "./competitor-drawer"

type SortKey = "mentions" | "velocity" | "winrate" | "updated"
type Density = "grid" | "list"

const SORT_OPTIONS: { key: SortKey; label: string; hint: string }[] = [
  { key: "mentions", label: "MENTION FREQUENCY", hint: "Total times this competitor appeared in deals, all-time." },
  { key: "velocity", label: "SIGNAL VELOCITY", hint: "How fast mentions are rising over the last 30 days." },
  { key: "winrate", label: "WIN RATE (LOW TO HIGH)", hint: "Where we lose most. Surfaces our weak spots first." },
  { key: "updated", label: "LAST UPDATED", hint: "Most recently refreshed cards first." },
]

type Tier = BoardCompetitor["tier"]

function tierColor(tier: Tier): string {
  return tier === "emerging" ? "#ffb020" : "#ff4444"
}

// flat option lists for the segment + tier multi-selects
const SEGMENT_OPTIONS: { key: Segment; label: string }[] = ALL_SEGMENTS.map((s) => ({
  key: s,
  label: SEGMENT_TITLE[s],
}))

const TIER_OPTIONS: { key: Tier; label: string; dot: string }[] = [
  { key: "active", label: "Active", dot: "#ff4444" },
  { key: "emerging", label: "Emerging", dot: "#ffb020" },
]

function winRateColor(pct: number): string {
  if (pct > 60) return "#0070f3"
  if (pct >= 40) return "#ffb020"
  return "#ff4444"
}

// ----------------------------------------------------------------------------
// dropdown shell — closes on outside click / escape
// ----------------------------------------------------------------------------

function useDismiss(open: boolean, close: () => void) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) close()
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopImmediatePropagation()
        close()
      }
    }
    window.addEventListener("mousedown", onDown)
    window.addEventListener("keydown", onKey, true)
    return () => {
      window.removeEventListener("mousedown", onDown)
      window.removeEventListener("keydown", onKey, true)
    }
  }, [open, close])
  return ref
}

// ----------------------------------------------------------------------------
// product multi-select
// ----------------------------------------------------------------------------

function ProductFilter({
  selected,
  onToggle,
  onClear,
}: {
  selected: Set<ProductSurface>
  onToggle: (s: ProductSurface) => void
  onClear: () => void
}) {
  const [open, setOpen] = useState(false)
  const ref = useDismiss(open, () => setOpen(false))
  const count = selected.size

  return (
    <div ref={ref} className="relative">
      <button
        data-interactive
        onClick={() => setOpen((o) => !o)}
        className="flex items-center gap-2 border px-3 py-2 font-mono text-[11px] uppercase tracking-wide transition-colors duration-200 focus:outline-none"
        style={{ borderColor: open || count > 0 ? "#0070f3" : "#262626", color: count > 0 ? "#fafafa" : "#a1a1a1" }}
      >
        <span>{count === 0 ? "ALL PRODUCTS" : `${count} PRODUCT${count > 1 ? "S" : ""} SELECTED`}</span>
        {count > 0 ? (
          <span
            data-interactive
            role="button"
            tabIndex={0}
            aria-label="Clear product filter"
            onClick={(e) => {
              e.stopPropagation()
              onClear()
            }}
            className="grid h-4 w-4 place-items-center text-[#525252] transition-colors hover:text-[#fafafa]"
          >
            <X className="h-3 w-3" />
          </span>
        ) : (
          <ChevronDown className="h-3.5 w-3.5 text-[#525252]" />
        )}
      </button>

      {open && (
        <div className="absolute left-0 top-[calc(100%+6px)] z-50 w-80 border border-[#262626] bg-[#0a0a0a] p-2">
          {SURFACE_GROUPS.map((group) => (
            <div key={group.label} className="mb-2 last:mb-0">
              <div className="px-2 py-1.5 font-mono text-[9px] uppercase tracking-[0.25em] text-[#525252]">
                {group.label}
              </div>
              {group.surfaces.map((s) => {
                const checked = selected.has(s)
                return (
                  <button
                    key={s}
                    data-interactive
                    onClick={() => onToggle(s)}
                    className="flex w-full items-center gap-3 px-2 py-2 text-left transition-colors hover:bg-[#171717] focus:outline-none"
                  >
                    <span
                      className="grid h-3.5 w-3.5 shrink-0 place-items-center border"
                      style={{
                        borderColor: checked ? "#0070f3" : "#525252",
                        backgroundColor: checked ? "#0070f3" : "transparent",
                      }}
                    >
                      {checked && <Check className="h-2.5 w-2.5 text-white" strokeWidth={3} />}
                    </span>
                    <span className="font-sans text-[13px] text-[#fafafa]">{s}</span>
                  </button>
                )
              })}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

// ----------------------------------------------------------------------------
// generic flat multi-select dropdown — mirrors the product filter styling and
// behavior. Used for the segment and tier filters. Options may carry a colored
// dot (tier) shown before the label.
// ----------------------------------------------------------------------------

function MultiSelect<T extends string>({
  allLabel,
  noun,
  options,
  selected,
  onToggle,
  onClear,
  width = "w-56",
}: {
  allLabel: string
  noun: string
  options: { key: T; label: string; dot?: string }[]
  selected: Set<T>
  onToggle: (k: T) => void
  onClear: () => void
  width?: string
}) {
  const [open, setOpen] = useState(false)
  const ref = useDismiss(open, () => setOpen(false))
  const count = selected.size

  return (
    <div ref={ref} className="relative">
      <button
        data-interactive
        onClick={() => setOpen((o) => !o)}
        className="flex items-center gap-2 border px-3 py-2 font-mono text-[11px] uppercase tracking-wide transition-colors duration-200 focus:outline-none"
        style={{ borderColor: open || count > 0 ? "#0070f3" : "#262626", color: count > 0 ? "#fafafa" : "#a1a1a1" }}
      >
        <span>{count === 0 ? allLabel : `${count} ${noun}${count > 1 ? "S" : ""} SELECTED`}</span>
        {count > 0 ? (
          <span
            data-interactive
            role="button"
            tabIndex={0}
            aria-label={`Clear ${noun.toLowerCase()} filter`}
            onClick={(e) => {
              e.stopPropagation()
              onClear()
            }}
            className="grid h-4 w-4 place-items-center text-[#525252] transition-colors hover:text-[#fafafa]"
          >
            <X className="h-3 w-3" />
          </span>
        ) : (
          <ChevronDown className="h-3.5 w-3.5 text-[#525252]" />
        )}
      </button>

      {open && (
        <div className={`absolute left-0 top-[calc(100%+6px)] z-50 ${width} border border-[#262626] bg-[#0a0a0a] p-2`}>
          {options.map((o) => {
            const checked = selected.has(o.key)
            return (
              <button
                key={o.key}
                data-interactive
                onClick={() => onToggle(o.key)}
                className="flex w-full items-center gap-3 px-2 py-2 text-left transition-colors hover:bg-[#171717] focus:outline-none"
              >
                <span
                  className="grid h-3.5 w-3.5 shrink-0 place-items-center border"
                  style={{
                    borderColor: checked ? "#0070f3" : "#525252",
                    backgroundColor: checked ? "#0070f3" : "transparent",
                  }}
                >
                  {checked && <Check className="h-2.5 w-2.5 text-white" strokeWidth={3} />}
                </span>
                {o.dot && (
                  <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: o.dot }} />
                )}
                <span className="font-sans text-[13px] text-[#fafafa]">{o.label}</span>
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}

// ----------------------------------------------------------------------------
// S·C·M segment coverage indicator. All-three spanners render blue with a
// hover tooltip flagging them as the stickiest threat profile.
// ----------------------------------------------------------------------------

function SegmentIndicator({ segments, className }: { segments: Segment[]; className?: string }) {
  const all = spansAllSegments(segments)
  return (
    <span className={`group/seg relative inline-flex items-center gap-1.5 ${className ?? ""}`}>
      <span className="flex items-center gap-1.5 font-mono text-[9px] uppercase tracking-[0.2em]">
        {SEGMENT_LETTERS.map(({ key, letter }) => {
          const on = segments.includes(key)
          return (
            <span key={key} style={{ color: all ? "#0070f3" : on ? "#a1a1a1" : "#262626" }}>
              {letter}
            </span>
          )
        })}
      </span>
      {all && (
        <span className="pointer-events-none absolute bottom-[calc(100%+8px)] left-0 z-50 hidden w-52 border border-[#0070f3] bg-[#0a0a0a] px-3 py-2 font-mono text-[9px] uppercase leading-relaxed tracking-wide text-[#a1a1a1] shadow-lg group-hover/seg:block">
          <span className="text-[#0070f3]">Spans all segments</span> — follows customers from startup
          to enterprise. Stickiest threat profile.
        </span>
      )}
    </span>
  )
}

// ----------------------------------------------------------------------------
// sort single-select
// ----------------------------------------------------------------------------

function SortDropdown({ value, onChange }: { value: SortKey; onChange: (k: SortKey) => void }) {
  const [open, setOpen] = useState(false)
  const ref = useDismiss(open, () => setOpen(false))
  const current = SORT_OPTIONS.find((o) => o.key === value)!

  return (
    <div ref={ref} className="relative">
      <button
        data-interactive
        onClick={() => setOpen((o) => !o)}
        className="flex items-center gap-2 border px-3 py-2 font-mono text-[11px] uppercase tracking-wide text-[#fafafa] transition-colors duration-200 focus:outline-none"
        style={{ borderColor: open ? "#0070f3" : "#262626" }}
      >
        <span>{current.label}</span>
        <ChevronDown className="h-3.5 w-3.5 text-[#525252]" />
      </button>
      {open && (
        <div className="absolute left-0 top-[calc(100%+6px)] z-50 w-64 border border-[#262626] bg-[#0a0a0a] p-2">
          {SORT_OPTIONS.map((o) => (
            <button
              key={o.key}
              data-interactive
              onClick={() => {
                onChange(o.key)
                setOpen(false)
              }}
              className="flex w-full flex-col gap-1.5 px-2 py-2.5 text-left transition-colors hover:bg-[#171717] focus:outline-none"
            >
              <span
                className="flex items-center justify-between font-mono text-[11px] uppercase tracking-wide"
                style={{ color: o.key === value ? "#0070f3" : "#a1a1a1" }}
              >
                {o.label}
                {o.key === value && <Check className="h-3 w-3" />}
              </span>
              <span className="font-sans text-[11px] leading-snug text-[#525252]">{o.hint}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

// ----------------------------------------------------------------------------
// grid card
// ----------------------------------------------------------------------------

function BoardCard({
  c,
  dimmed,
  selected,
  innerRef,
  onClick,
}: {
  c: BoardCompetitor
  dimmed: boolean
  selected: boolean
  innerRef: (el: HTMLButtonElement | null) => void
  onClick: () => void
}) {
  const accent = tierColor(c.tier)
  const [hover, setHover] = useState(false)
  const active = hover || selected
  return (
    <motion.button
      layout
      ref={innerRef}
      data-interactive
      onClick={onClick}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      whileHover={{ y: -2 }}
      transition={{
        layout: { duration: 0.4, ease: [0.22, 1, 0.36, 1] },
        default: { duration: 0.2 },
      }}
      className="group flex aspect-square flex-col justify-between border p-4 text-left focus:outline-none"
      style={{
        backgroundColor: "#0a0a0a",
        // dimmed (non-matching) cards stay clickable — they just sit at ~25%
        // until hovered, so the board below the divider remains accessible
        opacity: dimmed && !hover ? 0.25 : 1,
        borderColor: selected ? "#0070f3" : active ? accent : "#262626",
        boxShadow: selected ? "inset 0 0 0 1px #0070f3" : "none",
      }}
    >
      {/* top row */}
      <div className="flex items-start justify-between gap-1">
        <span className="truncate font-mono text-[10px] uppercase tracking-wide text-[#525252]">{c.abbr}</span>
        <span
          className="shrink-0 border px-1 py-0.5 font-mono text-[9px] uppercase leading-none tracking-wide"
          style={{ color: accent, borderColor: accent }}
        >
          {c.tier}
        </span>
      </div>

      {/* name + category + segment coverage, anchored to the bottom of the tile */}
      <div className="min-w-0">
        <h3 className="truncate font-sans text-[18px] font-bold leading-tight tracking-tight text-[#fafafa]">
          {c.name}
        </h3>
        <div className="mt-1 truncate font-mono text-[9px] uppercase tracking-wide text-[#525252]">
          {c.categoryName}
        </div>
        <div className="mt-2.5 border-t border-[#171717] pt-2">
          <SegmentIndicator segments={c.segments} />
        </div>
      </div>
    </motion.button>
  )
}

// divider that separates matching from non-matching tiles after a filter
function NotMatchingDivider({ text }: { text: string }) {
  return (
    <motion.div layout className="col-span-full flex items-center gap-3 py-2">
      <div className="h-px flex-1 bg-[#262626]" />
      <span className="whitespace-nowrap font-mono text-[10px] uppercase tracking-[0.15em] text-[#525252]">
        — {text || "Not matching"} —
      </span>
      <div className="h-px flex-1 bg-[#262626]" />
    </motion.div>
  )
}

// ----------------------------------------------------------------------------
// list row
// ----------------------------------------------------------------------------

function ListRow({
  c,
  dimmed,
  selected,
  registerRef,
  onSelect,
}: {
  c: BoardCompetitor
  dimmed: boolean
  selected: boolean
  registerRef: (slug: string, el: HTMLButtonElement | null) => void
  onSelect: (c: BoardCompetitor) => void
}) {
  const [hover, setHover] = useState(false)
  const accent = tierColor(c.tier)
  const shown = c.surfaces.slice(0, 3)
  const extra = c.surfaces.length - shown.length
  return (
    <motion.button
      layout
      ref={(el) => registerRef(c.slug, el)}
      data-interactive
      onClick={() => onSelect(c)}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      transition={{ layout: { duration: 0.4, ease: [0.22, 1, 0.36, 1] } }}
      className="group grid w-full grid-cols-[2fr_1.4fr_0.9fr_2fr_0.8fr_0.8fr_1fr_0.7fr_auto] items-center gap-4 border-b border-[#171717] border-l-2 px-4 text-left transition-colors last:border-b-0 hover:bg-[#171717] focus:outline-none"
      style={{
        height: 56,
        opacity: dimmed && !hover ? 0.25 : 1,
        borderLeftColor: selected ? "#0070f3" : hover ? "#0070f3" : "transparent",
        backgroundColor: selected ? "#171717" : "transparent",
      }}
    >
      <span className="truncate font-sans text-[14px] font-medium text-[#fafafa]">{c.name}</span>
      <span className="truncate font-mono text-[10px] uppercase tracking-wide text-[#525252]">
        {c.categoryName}
      </span>
      <span
        className="w-fit border px-1.5 py-0.5 font-mono text-[9px] uppercase leading-none tracking-wide"
        style={{ color: accent, borderColor: accent }}
      >
        {c.tier}
      </span>
      <span className="flex min-w-0 flex-wrap gap-1">
        {shown.map((s) => (
          <span
            key={s}
            className="whitespace-nowrap border border-[#262626] px-1.5 py-0.5 font-mono text-[9px] uppercase leading-none tracking-wide text-[#a1a1a1]"
          >
            {SURFACE_LABEL[s]}
          </span>
        ))}
        {extra > 0 && (
          <span className="font-mono text-[9px] uppercase leading-none tracking-wide text-[#525252]">
            +{extra}
          </span>
        )}
      </span>
      <span className="text-right font-mono text-[12px] text-[#fafafa]">{c.mentions}</span>
      <span className="text-right font-mono text-[12px]" style={{ color: winRateColor(c.winRatePct) }}>
        {c.winRate}
      </span>
      <span className="font-mono text-[11px] text-[#525252]">{c.lastUpdated}</span>
      <SegmentIndicator segments={c.segments} />
      <ArrowRight className="h-4 w-4 text-[#525252] transition-colors group-hover:text-[#0070f3]" />
    </motion.button>
  )
}

function ListView({
  matching,
  nonMatching,
  dividerText,
  selectedSlug,
  registerRef,
  onSelect,
}: {
  matching: BoardCompetitor[]
  nonMatching: BoardCompetitor[]
  dividerText: string
  selectedSlug: string | null
  registerRef: (slug: string, el: HTMLButtonElement | null) => void
  onSelect: (c: BoardCompetitor) => void
}) {
  return (
    <motion.div layout className="border border-[#262626]">
      {/* header */}
      <div className="grid grid-cols-[2fr_1.4fr_0.9fr_2fr_0.8fr_0.8fr_1fr_0.7fr_auto] items-center gap-4 border-b border-[#262626] bg-[#0a0a0a] px-4 py-3 font-mono text-[9px] uppercase tracking-[0.2em] text-[#525252]">
        <span>Competitor</span>
        <span>Category</span>
        <span>Tier</span>
        <span>Threatens</span>
        <span className="text-right">Mentions</span>
        <span className="text-right">Win</span>
        <span>Updated</span>
        <span>Segments</span>
        <span />
      </div>
      {matching.map((c) => (
        <ListRow
          key={c.slug}
          c={c}
          dimmed={false}
          selected={selectedSlug === c.slug}
          registerRef={registerRef}
          onSelect={onSelect}
        />
      ))}
      {nonMatching.length > 0 && (
        <motion.div
          layout
          className="flex items-center gap-3 border-b border-[#171717] bg-[#080808] px-4 py-2"
        >
          <div className="h-px flex-1 bg-[#262626]" />
          <span className="whitespace-nowrap font-mono text-[10px] uppercase tracking-[0.15em] text-[#525252]">
            — {dividerText || "Not matching"} —
          </span>
          <div className="h-px flex-1 bg-[#262626]" />
        </motion.div>
      )}
      {nonMatching.map((c) => (
        <ListRow
          key={c.slug}
          c={c}
          dimmed
          selected={selectedSlug === c.slug}
          registerRef={registerRef}
          onSelect={onSelect}
        />
      ))}
    </motion.div>
  )
}

// ----------------------------------------------------------------------------
// main
// ----------------------------------------------------------------------------

const BANNER_KEY = "cipher.threatboard.banner.dismissed"

export function ThreatBoard({
  onSelectCompetitor,
  onAskCompetitor,
  onGoEcosystem,
  keyboardEnabled = true,
  initialSegment = null,
  liveMentions = null,
}: {
  onSelectCompetitor: (c: BoardCompetitor) => void
  onAskCompetitor: (c: BoardCompetitor) => void
  onGoEcosystem: () => void
  keyboardEnabled?: boolean
  initialSegment?: Segment | null
  // live Gong/SFDC mention counts keyed by competitor slug; when present they
  // replace the deterministic mock counts so the board reflects real call data
  liveMentions?: Record<string, { mentions: number; mentions30d: number }> | null
}) {
  const competitors = useMemo(() => {
    const base = allCompetitors()
    if (!liveMentions) return base
    return base.map((c) =>
      liveMentions[c.slug]
        ? { ...c, mentions: liveMentions[c.slug].mentions, mentions30d: liveMentions[c.slug].mentions30d }
        : c,
    )
  }, [liveMentions])
  const counts = useMemo(() => boardCounts(), [])
  const liveActive = !!liveMentions

  const [selected, setSelected] = useState<Set<ProductSurface>>(new Set())
  const [segmentSel, setSegmentSel] = useState<Set<Segment>>(() =>
    initialSegment ? new Set([initialSegment]) : new Set(),
  )
  const [tierSel, setTierSel] = useState<Set<Tier>>(new Set())
  const [sort, setSort] = useState<SortKey>("mentions")
  const [density, setDensity] = useState<Density>("grid")
  const [bannerOpen, setBannerOpen] = useState(false)

  // ---- drawer + keyboard selection ----
  const [selectedSlug, setSelectedSlug] = useState<string | null>(null)
  const [drawerOpen, setDrawerOpen] = useState(false)
  const rowRefs = useRef<Map<string, HTMLButtonElement | null>>(new Map())
  const registerRef = useCallback((slug: string, el: HTMLButtonElement | null) => {
    rowRefs.current.set(slug, el)
  }, [])

  useEffect(() => {
    if (typeof window === "undefined") return
    setBannerOpen(window.localStorage.getItem(BANNER_KEY) !== "1")
  }, [])

  const dismissBanner = () => {
    setBannerOpen(false)
    try {
      window.localStorage.setItem(BANNER_KEY, "1")
    } catch {
      /* ignore */
    }
  }

  const sorted = useMemo(() => {
    const arr = [...competitors]
    switch (sort) {
      case "mentions":
        arr.sort((a, b) => b.mentions - a.mentions)
        break
      case "velocity":
        arr.sort((a, b) => b.mentions30d - a.mentions30d)
        break
      case "winrate":
        arr.sort((a, b) => a.winRatePct - b.winRatePct)
        break
      case "updated":
        arr.sort((a, b) => (a.lastUpdated < b.lastUpdated ? 1 : -1))
        break
    }
    return arr
  }, [competitors, sort])

  const productActive = selected.size > 0
  const segmentActive = segmentSel.size > 0
  const tierActive = tierSel.size > 0
  const filterActive = productActive || segmentActive || tierActive
  // each filter type is OR within itself; the three types compose with AND
  const matches = (c: BoardCompetitor) =>
    (!productActive || c.surfaces.some((s) => selected.has(s))) &&
    (!segmentActive || c.segments.some((s) => segmentSel.has(s))) &&
    (!tierActive || tierSel.has(c.tier))

  const dimmedSlugs = useMemo(() => {
    const set = new Set<string>()
    if (filterActive) for (const c of competitors) if (!matches(c)) set.add(c.slug)
    return set
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [competitors, selected, segmentSel, tierSel, filterActive])

  const matchCount = competitors.length - dimmedSlugs.size
  const matchingActive = competitors.filter((c) => matches(c) && c.tier === "active").length
  const matchingEmerging = competitors.filter((c) => matches(c) && c.tier === "emerging").length

  const toggleProduct = (s: ProductSurface) =>
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(s)) next.delete(s)
      else next.add(s)
      return next
    })
  const toggleSegment = (s: Segment) =>
    setSegmentSel((prev) => {
      const next = new Set(prev)
      if (next.has(s)) next.delete(s)
      else next.add(s)
      return next
    })
  const toggleTier = (t: Tier) =>
    setTierSel((prev) => {
      const next = new Set(prev)
      if (next.has(t)) next.delete(t)
      else next.add(t)
      return next
    })
  // clears every active filter at once
  const resetFilters = () => {
    setSelected(new Set())
    setSegmentSel(new Set())
    setTierSel(new Set())
  }

  // when a filter is active, matching tiles reflow to the top (in sort order)
  // and non-matching tiles drop below a divider, dimmed but still accessible
  const matching = useMemo(
    () => (filterActive ? sorted.filter((c) => !dimmedSlugs.has(c.slug)) : sorted),
    [filterActive, sorted, dimmedSlugs],
  )
  const nonMatching = useMemo(
    () => (filterActive ? sorted.filter((c) => dimmedSlugs.has(c.slug)) : []),
    [filterActive, sorted, dimmedSlugs],
  )
  // divider label reflects every active filter type, OR-joined within a type
  // ("MAJORS/COMMERCIAL") and " · "-joined across types
  const dividerText = useMemo(() => {
    const parts: string[] = []
    if (productActive)
      parts.push(
        SURFACE_GROUPS.flatMap((g) => g.surfaces)
          .filter((s) => selected.has(s))
          .map((s) => SURFACE_LABEL[s])
          .join("/"),
      )
    if (segmentActive)
      parts.push(ALL_SEGMENTS.filter((s) => segmentSel.has(s)).map((s) => SEGMENT_LABEL[s]).join("/"))
    if (tierActive)
      parts.push(TIER_OPTIONS.filter((t) => tierSel.has(t.key)).map((t) => t.label).join("/"))
    if (parts.length === 0) return ""
    return `Not matching: ${parts.join(" · ")}`
  }, [selected, segmentSel, tierSel, productActive, segmentActive, tierActive])

  // keyboard order follows the visual order: matching first, then non-matching
  const navList = useMemo(() => [...matching, ...nonMatching], [matching, nonMatching])

  const selectedBoard = useMemo(
    () => competitors.find((c) => c.slug === selectedSlug) ?? null,
    [competitors, selectedSlug],
  )

  const openDrawer = useCallback((c: BoardCompetitor) => {
    setSelectedSlug(c.slug)
    setDrawerOpen(true)
  }, [])

  // arrow keys move the selection (and live-update an open drawer); Enter opens
  useEffect(() => {
    if (!keyboardEnabled) return
    const onKey = (e: KeyboardEvent) => {
      const el = document.activeElement
      if (el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA")) return
      if (e.metaKey || e.ctrlKey || e.altKey || navList.length === 0) return

      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault()
        const dir = e.key === "ArrowDown" ? 1 : -1
        setSelectedSlug((cur) => {
          const idx = cur ? navList.findIndex((c) => c.slug === cur) : -1
          const next = idx === -1 ? (dir === 1 ? 0 : navList.length - 1) : idx + dir
          return navList[Math.max(0, Math.min(navList.length - 1, next))].slug
        })
        return
      }
      if (e.key === "Enter") {
        e.preventDefault()
        setSelectedSlug((cur) => cur ?? navList[0].slug)
        setDrawerOpen(true)
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [keyboardEnabled, navList])

  // keep the selected row/card in view as the user arrows through
  useEffect(() => {
    if (!selectedSlug) return
    rowRefs.current.get(selectedSlug)?.scrollIntoView({ block: "nearest" })
  }, [selectedSlug])

  return (
    <div className="absolute inset-0 z-10 overflow-y-auto bg-black">
      {/* first-run banner */}
      {bannerOpen && (
        <div className="flex h-12 items-center justify-between border-y border-[#0070f3] bg-[#0a0a0a] px-8">
          <p className="font-sans text-[14px] text-[#fafafa]">
            New: Cipher&apos;s homepage is now Threat Board — ranked by what&apos;s actually showing up in
            deals. Browsing by category? Try{" "}
            <button
              data-interactive
              onClick={onGoEcosystem}
              className="font-medium text-[#0070f3] underline-offset-2 hover:underline focus:outline-none"
            >
              Ecosystem Analysis
            </button>
          </p>
          <button
            data-interactive
            onClick={dismissBanner}
            aria-label="Dismiss"
            className="text-[#525252] transition-colors hover:text-[#fafafa] focus:outline-none"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      <div className="px-8 py-8">
        {/* title strip */}
        <div className="flex flex-col gap-6 lg:flex-row lg:items-start lg:justify-between">
          <div className="max-w-2xl">
            <h1 className="font-sans text-[44px] font-black leading-none tracking-tight text-[#fafafa] lg:text-[48px]">
              Threat Board
            </h1>
            <p className="mt-3 font-sans text-[16px] leading-relaxed text-[#a1a1a1] text-pretty">
              Every competitor in Cipher, ranked by mention frequency across calls, RFPs, and pipeline
              data.
            </p>
          </div>

          {/* stat block */}
          <div className="grid shrink-0 grid-cols-2 gap-x-10 gap-y-2 font-mono text-[11px] sm:grid-cols-4 lg:grid-cols-1 lg:gap-y-1.5">
            {filterActive ? (
              <>
                <Stat label="MATCHING" value={`${matchCount} of ${counts.total}`} accent />
                <Stat label="ACTIVE" value={String(matchingActive)} />
                <Stat label="EMERGING" value={String(matchingEmerging)} />
                <Stat label="LAST INDEXED" value={LAST_INDEXED} />
              </>
            ) : (
              <>
                <Stat label="TOTAL COMPETITORS" value={String(counts.total)} />
                <Stat label="ACTIVE" value={String(counts.active)} />
                <Stat label="EMERGING" value={String(counts.emerging)} />
                <Stat label="LAST INDEXED" value={LAST_INDEXED} />
              </>
            )}
          </div>
        </div>

        {/* filter row — one horizontal command bar: filters left, sort + view right */}
        <div className="mt-8 flex flex-col gap-5 border-t border-[#262626] pt-5 min-[900px]:flex-row min-[900px]:flex-wrap min-[900px]:items-center min-[900px]:justify-between">
          {/* LEFT — single "Filter by" label + the three inline dropdowns */}
          <div className="flex flex-col gap-3 min-[900px]:flex-row min-[900px]:items-center min-[900px]:gap-3">
            <span className="shrink-0 font-mono text-[10px] uppercase tracking-[0.2em] text-[#525252] min-[900px]:mr-1">
              Filter by
            </span>
            <div className="flex flex-col gap-3 min-[900px]:flex-row min-[900px]:items-center min-[900px]:gap-3">
              <ProductFilter selected={selected} onToggle={toggleProduct} onClear={() => setSelected(new Set())} />
              <MultiSelect
                allLabel="ALL SEGMENTS"
                noun="SEGMENT"
                options={SEGMENT_OPTIONS}
                selected={segmentSel}
                onToggle={toggleSegment}
                onClear={() => setSegmentSel(new Set())}
              />
              <MultiSelect
                allLabel="ALL TIERS"
                noun="TIER"
                options={TIER_OPTIONS}
                selected={tierSel}
                onToggle={toggleTier}
                onClear={() => setTierSel(new Set())}
                width="w-48"
              />
            </div>
            {filterActive && (
              <button
                data-interactive
                onClick={resetFilters}
                className="self-start font-mono text-[10px] uppercase tracking-wide text-[#0070f3] hover:underline focus:outline-none min-[900px]:self-auto"
              >
                Reset
              </button>
            )}
          </div>

          {/* RIGHT — sort + view toggle, pinned right, wraps as a group when tight */}
          <div className="flex flex-wrap items-center gap-3">
            <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-[#525252]">Sort by</span>
            <SortDropdown value={sort} onChange={setSort} />

            <div className="ml-1 flex border border-[#262626]">
              <DensityButton active={density === "grid"} onClick={() => setDensity("grid")} label="Grid view">
                <LayoutGrid className="h-4 w-4" />
              </DensityButton>
              <DensityButton active={density === "list"} onClick={() => setDensity("list")} label="List view">
                <List className="h-4 w-4" />
              </DensityButton>
            </div>
          </div>
        </div>

        {/* grid / list */}
        <div className="mt-10">
          {density === "grid" ? (
            <motion.div
              layout
              className="grid grid-cols-1 gap-2 min-[480px]:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 min-[1600px]:grid-cols-8"
            >
              {matching.map((c) => (
                <BoardCard
                  key={c.slug}
                  c={c}
                  dimmed={false}
                  selected={selectedSlug === c.slug}
                  innerRef={(el) => registerRef(c.slug, el)}
                  onClick={() => openDrawer(c)}
                />
              ))}
              {nonMatching.length > 0 && <NotMatchingDivider key="not-matching-divider" text={dividerText} />}
              {nonMatching.map((c) => (
                <BoardCard
                  key={c.slug}
                  c={c}
                  dimmed
                  selected={selectedSlug === c.slug}
                  innerRef={(el) => registerRef(c.slug, el)}
                  onClick={() => openDrawer(c)}
                />
              ))}
            </motion.div>
          ) : (
            <ListView
              matching={matching}
              nonMatching={nonMatching}
              dividerText={dividerText}
              selectedSlug={selectedSlug}
              registerRef={registerRef}
              onSelect={openDrawer}
            />
          )}
        </div>

        {/* helper + disclosure */}
        <div className="mt-8 flex flex-col gap-2 border-t border-[#262626] pt-5">
          <span className="font-mono text-[11px] uppercase tracking-[0.15em] text-[#525252]">
            Showing {filterActive ? matchCount : competitors.length} of {counts.total} · ↑↓ to move · Enter for
            call card · ⌘K to search
          </span>
          <span className="font-mono text-[10px] uppercase tracking-[0.15em]" style={{ color: liveActive ? "#0070f3" : "#525252" }}>
            {liveActive
              ? "● Live · Mention frequency synced from Snowflake (Salesforce + Gong call analysis)"
              : "Data source: Salesforce + Gong call analysis · Updated daily"}
          </span>
        </div>
      </div>

      {/* call-ready quick-reference drawer */}
      <CompetitorDrawer
        board={selectedBoard}
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        onViewFull={(b) => {
          setDrawerOpen(false)
          onSelectCompetitor(b)
        }}
        onAsk={(b) => {
          setDrawerOpen(false)
          onAskCompetitor(b)
        }}
      />
    </div>
  )
}

function Stat({ label, value, accent }: { label: string; value: string; accent?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-4 lg:justify-start lg:gap-3">
      <span className="text-[#525252]">{label}</span>
      <span style={{ color: accent ? "#0070f3" : "#fafafa" }}>{value}</span>
    </div>
  )
}

function DensityButton({
  active,
  onClick,
  label,
  children,
}: {
  active: boolean
  onClick: () => void
  label: string
  children: React.ReactNode
}) {
  return (
    <button
      data-interactive
      onClick={onClick}
      aria-label={label}
      aria-pressed={active}
      className="grid h-9 w-9 place-items-center transition-colors focus:outline-none"
      style={{ backgroundColor: active ? "#0070f3" : "transparent", color: active ? "#fafafa" : "#525252" }}
    >
      {children}
    </button>
  )
}
