"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import { motion, AnimatePresence } from "motion/react"
import { Search, CornerDownLeft } from "lucide-react"
import {
  CATEGORIES,
  PRODUCTS,
  ALL_SURFACES,
  ALL_SEGMENTS,
  TEAMS,
  SURFACE_LABEL,
  SEGMENT_TITLE,
  SEGMENT_LETTERS,
  resolveMultiSurface,
  segmentsFor,
  spansAllSegments,
  tierOf,
  type Category,
  type Competitor,
  type ProductBattlecard,
  type Team,
  type ProductSurface,
  type Segment,
} from "@/lib/data"

// ----------------------------------------------------------------------------
// Search index
// ----------------------------------------------------------------------------

type CompetitorItem = {
  type: "competitor"
  id: string
  name: string
  aliases?: string[]
  categoryName: string
  surfaces: ProductSurface[]
  segments: Segment[]
  category: Category
  competitor: Competitor
}
type CategoryItem = {
  type: "category"
  id: string
  name: string
  aliases?: string[]
  surfaces: ProductSurface[]
  category: Category
}
type ProductItem = {
  type: "product"
  id: string
  name: string
  aliases?: string[]
  categoryName: string
  surfaces: ProductSurface[]
  product: ProductBattlecard
}
type SurfaceItem = {
  type: "surface"
  id: string
  name: string
  aliases?: string[]
  surface: ProductSurface
}
// a per-surface sub-result nested under a multi-surface company. Selecting it
// opens the parent card and auto-opens that surface's matchup drawer.
type SurfaceChildItem = {
  type: "surfaceChild"
  id: string
  name: string // the competitor product, e.g. "Cloudflare Workers"
  aliases?: string[] // includes the parent company name so a parent query matches
  parentSlug: string
  surfaceLabel: string
  signal: number
  category: Category
  competitor: Competitor // the PARENT competitor
  surface: ProductSurface
}
type TeamItem = {
  type: "team"
  id: string
  name: string
  aliases?: string[]
  team: Team
}
type SegmentItem = {
  type: "segment"
  id: string
  name: string
  aliases?: string[]
  segment: Segment
}
type SearchItem =
  | CompetitorItem
  | SurfaceChildItem
  | CategoryItem
  | ProductItem
  | SurfaceItem
  | TeamItem
  | SegmentItem

const TYPE_WEIGHT: Record<SearchItem["type"], number> = {
  competitor: 4,
  surfaceChild: 4,
  product: 3,
  category: 2,
  surface: 1,
  segment: 1,
  team: 0,
}

// fuzzy aliases so "smb", "enterprise", "mid-market" resolve to segments
const SEGMENT_ALIASES: Record<Segment, string[]> = {
  startups: ["startup", "smb", "small business", "seed", "early stage"],
  commercial: ["commercial", "mid market", "mid-market", "midmarket", "growth"],
  majors: ["major", "enterprise", "ent", "strategic", "fortune 500", "large"],
}

// fuzzy aliases so common shorthands resolve to the right team
const TEAM_ALIASES: Partial<Record<Team, string[]>> = {
  "AI/ML": ["ml", "ai", "ml team", "ai team", "machine learning", "ai engineer"],
  FRONTEND: ["frontend", "fe", "front end", "front-end", "ui"],
  BACKEND: ["backend", "be", "back end", "back-end", "api"],
  "FULL-STACK": ["fullstack", "full stack", "full-stack"],
  PLATFORM: ["platform", "infra", "infrastructure"],
  SECURITY: ["security", "appsec", "infosec"],
  DEVOPS: ["devops", "sre", "ops"],
  DATA: ["data", "data eng", "analytics"],
  DEVREL: ["devrel", "developer relations", "advocate", "advocacy"],
  LEADERSHIP: ["leadership", "exec", "executive", "cto", "vp", "ciso"],
  DESIGN: ["design", "designer", "ux"],
}

// companies that own a consolidated multi-surface profile. Their per-surface
// product entries (e.g. "Cloudflare Workers") are NOT indexed as standalone
// competitors — they collapse into nested sub-results under the parent.
const MULTI_SURFACE_PARENT_NAMES: string[] = CATEGORIES.flatMap((cat) =>
  cat.competitors.filter((c) => (resolveMultiSurface(c)?.length ?? 0) > 0).map((c) => c.name),
)

function isFragmentedChild(name: string): boolean {
  return MULTI_SURFACE_PARENT_NAMES.some(
    (parent) => name !== parent && name.toLowerCase().startsWith(`${parent.toLowerCase()} `),
  )
}

// parent competitor item by slug — lets grouping re-surface the parent header
// when only a child surface matched the query.
const COMPETITOR_ITEM_BY_SLUG = new Map<string, CompetitorItem>()

const INDEX: SearchItem[] = (() => {
  const items: SearchItem[] = []

  // competitors — one searchable entry per unique competitor name, drawn from
  // both the category lists and the granular product battlecards.
  const seen = new Set<string>()
  for (const cat of CATEGORIES) {
    for (const c of cat.competitors) {
      const key = c.name.toLowerCase()
      if (seen.has(key)) continue
      seen.add(key)
      const item: CompetitorItem = {
        type: "competitor",
        id: `c-${cat.slug}-${c.slug}`,
        name: c.name,
        categoryName: cat.name,
        surfaces: c.threatens,
        segments: segmentsFor(c.slug).segments,
        category: cat,
        competitor: c,
      }
      items.push(item)
      COMPETITOR_ITEM_BY_SLUG.set(c.slug, item)

      // nested per-surface sub-results for multi-surface companies
      const ms = resolveMultiSurface(c)
      if (ms?.length) {
        for (const m of ms) {
          items.push({
            type: "surfaceChild",
            id: `sc-${cat.slug}-${c.slug}-${m.surface}`,
            name: m.competitorProduct,
            aliases: [c.name],
            parentSlug: c.slug,
            surfaceLabel: SURFACE_LABEL[m.surface],
            signal: m.signal,
            category: cat,
            competitor: c,
            surface: m.surface,
          })
        }
      }
    }
  }
  for (const p of PRODUCTS) {
    const cat = CATEGORIES.find((c) => c.slug === p.categorySlug)!
    for (const c of p.competitors) {
      const key = c.name.toLowerCase()
      if (seen.has(key)) continue
      // skip the fragmented per-surface entries of a consolidated company
      if (isFragmentedChild(c.name)) continue
      seen.add(key)
      items.push({
        type: "competitor",
        id: `c-${p.id}-${c.slug}`,
        name: c.name,
        categoryName: p.name,
        surfaces: c.threatens,
        segments: segmentsFor(c.slug).segments,
        category: cat,
        competitor: c,
      })
    }
  }

  for (const cat of CATEGORIES) {
    items.push({
      type: "category",
      id: `cat-${cat.slug}`,
      name: cat.name,
      surfaces: cat.surfaces,
      category: cat,
    })
  }

  // product battlecards — the fast path: "Sandbox" → product battlecard
  for (const p of PRODUCTS) {
    items.push({
      type: "product",
      id: `prod-${p.id}`,
      name: p.name,
      categoryName: p.categoryName,
      surfaces: [p.surface],
      product: p,
    })
  }

  for (const s of ALL_SURFACES) {
    const short = SURFACE_LABEL[s]
    items.push({
      type: "surface",
      id: `s-${s}`,
      name: s,
      aliases: short.toLowerCase() === s.toLowerCase() ? undefined : [short],
      surface: s,
    })
  }
  for (const t of TEAMS) {
    items.push({
      type: "team",
      id: `t-${t}`,
      name: t,
      aliases: TEAM_ALIASES[t],
      team: t,
    })
  }
  for (const s of ALL_SEGMENTS) {
    items.push({
      type: "segment",
      id: `seg-${s}`,
      name: SEGMENT_TITLE[s],
      aliases: SEGMENT_ALIASES[s],
      segment: s,
    })
  }
  return items
})()

// ----------------------------------------------------------------------------
// Fuzzy scoring — returns a tier (higher = better) or null for no match
// ----------------------------------------------------------------------------

function matchTier(query: string, target: string): { tier: number; fine: number } | null {
  const q = query.toLowerCase().trim()
  const t = target.toLowerCase()
  if (!q) return { tier: 0, fine: 0 }
  if (t === q) return { tier: 4, fine: 0 }
  if (t.startsWith(q)) return { tier: 3, fine: -(t.length - q.length) }
  const idx = t.indexOf(q)
  if (idx >= 0) return { tier: 2, fine: -idx - (t.length - q.length) * 0.01 }
  // subsequence fuzzy
  let qi = 0
  let gaps = 0
  let last = -1
  for (let i = 0; i < t.length && qi < q.length; i++) {
    if (t[i] === q[qi]) {
      if (last >= 0) gaps += i - last - 1
      last = i
      qi++
    }
  }
  if (qi === q.length) return { tier: 1, fine: -gaps }
  return null
}

type Ranked = { item: SearchItem; tier: number; fine: number; order: number }

function runSearch(query: string): SearchItem[] {
  if (!query.trim()) return INDEX // already in category order, competitors first
  const ranked: Ranked[] = []
  INDEX.forEach((item, order) => {
    const targets = [item.name, ...(item.aliases ?? [])]
    let best: { tier: number; fine: number } | null = null
    for (const t of targets) {
      const m = matchTier(query, t)
      if (m && (!best || m.tier > best.tier || (m.tier === best.tier && m.fine > best.fine))) {
        best = m
      }
    }
    if (best) ranked.push({ item, tier: best.tier, fine: best.fine, order })
  })
  ranked.sort((a, b) => {
    if (a.tier !== b.tier) return b.tier - a.tier
    const wa = TYPE_WEIGHT[a.item.type]
    const wb = TYPE_WEIGHT[b.item.type]
    if (wa !== wb) return wb - wa
    if (a.fine !== b.fine) return b.fine - a.fine
    return a.order - b.order
  })
  return ranked.map((r) => r.item)
}

// highlight matched substring (#0070F3 bold)
function Highlight({ text, query }: { text: string; query: string }) {
  const q = query.toLowerCase().trim()
  if (!q) return <>{text}</>
  const lower = text.toLowerCase()
  const idx = lower.indexOf(q)
  if (idx >= 0) {
    return (
      <>
        {text.slice(0, idx)}
        <span className="font-bold text-[#0070f3]">{text.slice(idx, idx + q.length)}</span>
        {text.slice(idx + q.length)}
      </>
    )
  }
  // subsequence highlight per-char
  const out: React.ReactNode[] = []
  let qi = 0
  for (let i = 0; i < text.length; i++) {
    const isMatch = qi < q.length && text[i].toLowerCase() === q[qi]
    if (isMatch) {
      out.push(
        <span key={i} className="font-bold text-[#0070f3]">
          {text[i]}
        </span>,
      )
      qi++
    } else {
      out.push(<span key={i}>{text[i]}</span>)
    }
  }
  return <>{out}</>
}

// tier pill shown to the left of a competitor name in the results list
function TierBadge({ tier }: { tier: "active" | "emerging" }) {
  const color = tier === "active" ? "#ff4444" : "#ffb020"
  return (
    <span
      className="border px-1.5 py-0.5 font-mono text-[10px] uppercase leading-none tracking-[0.1em]"
      style={{ borderColor: color, color }}
    >
      {tier === "active" ? "ACTIVE" : "EMERGING"}
    </span>
  )
}

function Tags({ surfaces }: { surfaces: ProductSurface[] }) {
  const shown = surfaces.slice(0, 2)
  const extra = surfaces.length - shown.length
  return (
    <div className="flex items-center justify-end gap-1">
      {shown.map((s) => (
        <span
          key={s}
          className="border border-[#262626] px-1.5 py-0.5 font-mono text-[10px] leading-none tracking-wide text-[#a1a1a1]"
        >
          {SURFACE_LABEL[s]}
        </span>
      ))}
      {extra > 0 && (
        <span className="font-mono text-[10px] uppercase leading-none tracking-wide text-[#525252]">
          +{extra}
        </span>
      )}
    </div>
  )
}

// S · C · M segment indicator — lit letters = segments the competitor plays in
function SegmentLetters({ segments }: { segments: Segment[] }) {
  const all = spansAllSegments(segments)
  return (
    <div className="flex items-center gap-1" aria-hidden>
      {SEGMENT_LETTERS.map(({ key, letter }) => {
        const on = segments.includes(key)
        return (
          <span
            key={key}
            className="font-mono text-[10px] font-bold leading-none tracking-[0.1em]"
            style={{ color: on ? (all ? "#0070f3" : "#a1a1a1") : "#333" }}
          >
            {letter}
          </span>
        )
      })}
    </div>
  )
}

// ----------------------------------------------------------------------------
// Palette
// ----------------------------------------------------------------------------

export function CommandPalette({
  open,
  initialQuery,
  onClose,
  onOpenCompetitor,
  onOpenSurfaceChild,
  onOpenCategory,
  onOpenProduct,
  onApplySurface,
  onApplyTeam,
  onApplySegment,
}: {
  open: boolean
  initialQuery: string
  onClose: () => void
  onOpenCompetitor: (category: Category, competitor: Competitor) => void
  onOpenSurfaceChild: (category: Category, competitor: Competitor, surface: ProductSurface) => void
  onOpenCategory: (category: Category) => void
  onOpenProduct: (product: ProductBattlecard) => void
  onApplySurface: (surface: ProductSurface) => void
  onApplyTeam: (team: Team) => void
  onApplySegment: (segment: Segment) => void
}) {
  const [query, setQuery] = useState("")
  const [selected, setSelected] = useState(0)
  const [pressedId, setPressedId] = useState<string | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLDivElement>(null)

  const results = useMemo(() => runSearch(query), [query])

  // seed query + focus on open
  useEffect(() => {
    if (open) {
      setQuery(initialQuery)
      setSelected(0)
      // focus on next frame so the overlay is mounted
      requestAnimationFrame(() => {
        inputRef.current?.focus()
        // place caret at end
        const len = inputRef.current?.value.length ?? 0
        inputRef.current?.setSelectionRange(len, len)
      })
    }
  }, [open, initialQuery])

  // clamp selection when results change
  useEffect(() => {
    setSelected((s) => Math.min(s, Math.max(0, results.length - 1)))
  }, [results.length])

  // keep selected row in view
  useEffect(() => {
    const el = listRef.current?.querySelector<HTMLElement>(`[data-row="${selected}"]`)
    el?.scrollIntoView({ block: "nearest" })
  }, [selected])

  const commit = (item: SearchItem) => {
    setPressedId(item.id)
    window.setTimeout(() => {
      setPressedId(null)
      if (item.type === "competitor") onOpenCompetitor(item.category, item.competitor)
      else if (item.type === "surfaceChild")
        onOpenSurfaceChild(item.category, item.competitor, item.surface)
      else if (item.type === "category") onOpenCategory(item.category)
      else if (item.type === "product") onOpenProduct(item.product)
      else if (item.type === "surface") onApplySurface(item.surface)
      else if (item.type === "segment") onApplySegment(item.segment)
      else onApplyTeam(item.team)
    }, 120)
  }

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault()
      setSelected((s) => (results.length ? (s + 1) % results.length : 0))
    } else if (e.key === "ArrowUp") {
      e.preventDefault()
      setSelected((s) => (results.length ? (s - 1 + results.length) % results.length : 0))
    } else if (e.key === "Enter") {
      e.preventDefault()
      const item = results[selected]
      if (item) commit(item)
    } else if (e.key === "Escape") {
      e.preventDefault()
      e.stopPropagation()
      onClose()
    }
  }

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="palette"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.12 }}
          className="fixed inset-0 z-[9000] flex justify-center"
          style={{ backdropFilter: "blur(12px)", backgroundColor: "rgba(0,0,0,0.7)" }}
          onMouseDown={onClose}
          aria-hidden={!open}
        >
          <motion.div
            initial={{ opacity: 0, y: -8, scale: 0.99 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8, scale: 0.99 }}
            transition={{ duration: 0.14, ease: "easeOut" }}
            className="absolute flex w-[90vw] max-w-[640px] flex-col border border-[#262626] bg-[#0a0a0a]"
            style={{ top: "25%", boxShadow: "0 24px 64px rgba(0,112,243,0.08)" }}
            onMouseDown={(e) => e.stopPropagation()}
            role="dialog"
            aria-label="Command palette"
            onKeyDown={onKeyDown}
          >
            {/* INPUT */}
            <div className="flex h-16 items-center gap-3 border-b border-[#262626] pl-4 pr-4">
              <Search className="h-4 w-4 shrink-0 text-[#525252]" aria-hidden />
              <input
                ref={inputRef}
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value)
                  setSelected(0)
                }}
                placeholder="Search competitors, products, categories, or teams..."
                className="h-full flex-1 bg-transparent font-sans text-[20px] text-[#fafafa] outline-none placeholder:text-[#525252]"
                style={{ caretColor: "#0070f3" }}
                aria-label="Search"
                autoComplete="off"
                spellCheck={false}
              />
              <span className="shrink-0 border border-[#262626] px-1.5 py-0.5 font-mono text-[10px] uppercase leading-none text-[#525252]">
                ESC
              </span>
            </div>

            {/* RESULTS */}
            <div ref={listRef} className="max-h-[480px] overflow-y-auto">
              {results.length === 0 ? (
                <div className="flex h-20 items-center justify-center">
                  <span className="font-mono text-[11px] uppercase tracking-[0.2em] text-[#525252]">
                    {`NO MATCHES FOR '${query}'`}
                  </span>
                </div>
              ) : (
                results.map((item, i) => {
                  const isSel = i === selected
                  const pressed = pressedId === item.id
                  const compTier = item.type === "competitor" ? tierOf(item.competitor) : null
                  const pillTier =
                    compTier === "active" || compTier === "emerging" ? compTier : null
                  const leftLabel =
                    item.type === "competitor"
                      ? "" // competitors show a tier pill instead of a text label
                      : item.type === "surfaceChild"
                        ? "↳ SURFACE"
                        : item.type === "category"
                          ? "CATEGORY"
                          : item.type === "product"
                            ? `PRODUCT · ${item.categoryName}`
                            : item.type === "surface"
                              ? "PRODUCT SURFACE"
                              : item.type === "segment"
                                ? "MARKET SEGMENT"
                                : "TEAM"
                  return (
                    <button
                      key={item.id}
                      data-row={i}
                      data-interactive
                      onMouseEnter={() => setSelected(i)}
                      onMouseDown={(e) => {
                        e.preventDefault()
                        commit(item)
                      }}
                      className="group relative flex h-14 w-full items-center text-left focus:outline-none"
                      style={{
                        backgroundColor: pressed
                          ? "rgba(0,112,243,0.08)"
                          : isSel
                            ? "#171717"
                            : "transparent",
                      }}
                    >
                      {/* selected left border */}
                      <span
                        className="absolute left-0 top-0 h-full w-[2px] bg-[#0070f3] transition-opacity"
                        style={{ opacity: isSel ? 1 : 0 }}
                        aria-hidden
                      />
                      {/* left column: tier pill (competitors) or type label */}
                      <span
                        className="flex w-[140px] shrink-0 items-center justify-end pr-3 text-right font-mono text-[10px] uppercase leading-tight tracking-[0.15em] transition-colors"
                        style={{ color: isSel ? "#a1a1a1" : "#525252" }}
                      >
                        {pillTier ? <TierBadge tier={pillTier} /> : leftLabel}
                      </span>
                      {/* name + inline category label for competitors */}
                      <span className="flex min-w-0 flex-1 items-baseline gap-3 truncate pl-6">
                        <span className="truncate font-sans text-[16px] font-medium text-[#fafafa]">
                          <Highlight text={item.name} query={query} />
                        </span>
                        {item.type === "competitor" && (
                          <span className="shrink-0 font-mono text-[10px] uppercase tracking-[0.15em] text-[#525252]">
                            {item.categoryName}
                          </span>
                        )}
                        {item.type === "surfaceChild" && (
                          <span className="shrink-0 font-mono text-[10px] uppercase tracking-[0.15em] text-[#0070f3]">
                            {`vs ${item.surfaceLabel}`}
                          </span>
                        )}
                      </span>
                      {/* right column: surfaces / segment dots / filter action */}
                      <div className="flex shrink-0 items-center gap-3 pr-2">
                        {item.type === "competitor" && (
                          <SegmentLetters segments={item.segments} />
                        )}
                        {item.type === "surfaceChild" ? (
                          <span className="border border-[#0070f3] px-1.5 py-0.5 font-mono text-[10px] uppercase leading-none tracking-wide text-[#0070f3]">
                            → MATCHUP
                          </span>
                        ) : item.type === "surface" || item.type === "team" ? (
                          <span className="border border-[#0070f3] px-1.5 py-0.5 font-mono text-[10px] uppercase leading-none tracking-wide text-[#0070f3]">
                            → FILTER FLOOR
                          </span>
                        ) : item.type === "segment" ? (
                          <span className="border border-[#0070f3] px-1.5 py-0.5 font-mono text-[10px] uppercase leading-none tracking-wide text-[#0070f3]">
                            → FILTER BOARD
                          </span>
                        ) : item.type === "product" ? (
                          <span className="border border-[#0070f3] px-1.5 py-0.5 font-mono text-[10px] uppercase leading-none tracking-wide text-[#0070f3]">
                            → BATTLECARD
                          </span>
                        ) : (
                          <Tags surfaces={item.surfaces} />
                        )}
                      </div>
                      {/* enter hint */}
                      <span
                        className="flex w-10 shrink-0 items-center justify-center text-[#0070f3] transition-opacity"
                        style={{ opacity: isSel ? 1 : 0 }}
                        aria-hidden
                      >
                        <CornerDownLeft className="h-3.5 w-3.5" />
                      </span>
                    </button>
                  )
                })
              )}
            </div>

            {/* FOOTER */}
            <div className="flex h-10 shrink-0 items-center justify-between border-t border-[#262626] px-4">
              <div className="flex items-center gap-4 font-mono text-[10px] uppercase tracking-[0.1em] text-[#525252]">
                <span>↑↓ NAVIGATE</span>
                <span>⏎ OPEN</span>
                <span>ESC CLOSE</span>
              </div>
              <span className="font-mono text-[10px] uppercase tracking-[0.1em] text-[#525252]">
                {results.length} {results.length === 1 ? "RESULT" : "RESULTS"}
              </span>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
