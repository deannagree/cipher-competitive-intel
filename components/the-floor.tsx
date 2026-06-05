"use client"

import { useEffect, useMemo, useState } from "react"
import {
  CATEGORIES,
  SURFACE_LABEL,
  categoryMatchesTeam,
  categoryActiveCount,
  categoryEmergingCount,
  teamStatus,
  type Category,
  type Team,
  type ProductSurface,
} from "@/lib/data"
import { FilterBar } from "@/components/filter-bar"

const HERO_SLUG = "ai-infrastructure"

const GRID_AREAS: Record<string, string> = {
  "ai-infrastructure": "hero",
  "ai-native-build": "m1",
  "cdn-incumbents": "r1",
  "paas-challengers": "m2",
  "hyperscaler-native": "r2",
}

// visual order top-left -> bottom-right for the power-on stagger
const VISUAL_ORDER: Record<string, number> = {
  "ai-infrastructure": 0,
  "ai-native-build": 1,
  "cdn-incumbents": 2,
  "paas-challengers": 3,
  "hyperscaler-native": 4,
}

// title size adapts to name length so long/hyphenated names (e.g. HYPERSCALER-NATIVE)
// don't wrap into multiple lines and push the descriptor + competitor list off the tile
function categoryTitleSize(cat: Category) {
  const len = cat.name.length
  if (cat.slug === HERO_SLUG) return len > 16 ? "40px" : "52px"
  if (len > 16) return "26px"
  if (len > 12) return "30px"
  return "34px"
}

function matchesFilter(
  cat: Category,
  surface: ProductSurface | null,
  team: Team | null,
) {
  const surfaceOk = surface === null || cat.surfaces.includes(surface)
  const teamOk = team === null || categoryMatchesTeam(cat, team)
  return surfaceOk && teamOk
}

export function TheFloor({
  onSelect,
  soundOn,
  onHoverSound,
  initialSurface = null,
  initialTeam = null,
  keyboardEnabled = true,
}: {
  onSelect: (category: Category) => void
  soundOn: boolean
  onHoverSound: () => void
  initialSurface?: ProductSurface | null
  initialTeam?: Team | null
  keyboardEnabled?: boolean
}) {
  const [active, setActive] = useState<string | null>(null)
  const [focusIndex, setFocusIndex] = useState<number | null>(null)
  const [surface, setSurface] = useState<ProductSurface | null>(initialSurface)
  const [team, setTeam] = useState<Team | null>(initialTeam)

  // power-on entrance
  const [powered, setPowered] = useState(false)
  const [staggerDone, setStaggerDone] = useState(false)
  useEffect(() => {
    const t1 = window.setTimeout(() => setPowered(true), 60)
    const t2 = window.setTimeout(() => setStaggerDone(true), 60 + CATEGORIES.length * 80 + 500)
    return () => {
      window.clearTimeout(t1)
      window.clearTimeout(t2)
    }
  }, [])

  const matchMap = useMemo(() => {
    const m: Record<string, boolean> = {}
    for (const c of CATEGORIES) m[c.slug] = matchesFilter(c, surface, team)
    return m
  }, [surface, team])

  const anyMatch = CATEGORIES.some((c) => matchMap[c.slug])
  const filterActive = surface !== null || team !== null

  useEffect(() => {
    if (!keyboardEnabled) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight" || e.key === "ArrowDown") {
        e.preventDefault()
        setFocusIndex((i) => {
          const next = i === null ? 0 : (i + 1) % CATEGORIES.length
          setActive(CATEGORIES[next].slug)
          return next
        })
      } else if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
        e.preventDefault()
        setFocusIndex((i) => {
          const next =
            i === null ? CATEGORIES.length - 1 : (i - 1 + CATEGORIES.length) % CATEGORIES.length
          setActive(CATEGORIES[next].slug)
          return next
        })
      } else if (e.key === "Enter" && focusIndex !== null) {
        onSelect(CATEGORIES[focusIndex])
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [focusIndex, onSelect, keyboardEnabled])

  const activeCategory = CATEGORIES.find((c) => c.slug === active)

  const setHover = (slug: string | null) => {
    setActive(slug)
    if (slug && soundOn) onHoverSound()
  }

  // dynamic bottom status text
  const statusText = (() => {
    if (activeCategory && matchMap[activeCategory.slug]) return activeCategory.description
    if (surface && team) return `${SURFACE_LABEL[surface]} · ${team}`
    if (surface) return `COMPETITORS THAT THREATEN ${SURFACE_LABEL[surface]}`
    if (team) return teamStatus(team)
    return "SELECT A CATEGORY"
  })()
  const statusEmphasis = activeCategory && matchMap[activeCategory.slug]

  return (
    <div className="flex flex-1 flex-col overflow-hidden">
      <FilterBar
        surface={surface}
        team={team}
        onSurface={(s) => {
          setSurface(s)
          setActive(null)
        }}
        onTeam={(t) => {
          setTeam(t)
          setActive(null)
        }}
        onReset={() => {
          setSurface(null)
          setTeam(null)
          setActive(null)
        }}
      />

      <div className="relative flex-1 overflow-hidden">
        <div
          className="grid h-full gap-px bg-[#262626] p-px"
          style={{
            gridTemplateColumns: "1.5fr 1fr 1fr",
            gridTemplateRows: "1fr 1fr",
            gridTemplateAreas: `"hero m1 r1" "hero m2 r2"`,
          }}
        >
          {CATEGORIES.map((cat) => {
            const matched = matchMap[cat.slug]
            const filteredOut = filterActive && !matched
            const isActive = active === cat.slug && !filteredOut
            const dimmedByHover = !filteredOut && active !== null && !isActive

            // base opacity before power-on
            let opacity: number
            if (!powered) opacity = 0
            else if (filteredOut) opacity = 0.1
            else if (isActive) opacity = 1
            else if (dimmedByHover) opacity = 0.15
            else opacity = 0.35

            const scale = isActive ? 1.02 : filteredOut ? 0.96 : 1
            const delay = !staggerDone ? VISUAL_ORDER[cat.slug] * 80 : 0

            return (
              <button
                key={cat.slug}
                data-interactive={filteredOut ? undefined : true}
                onMouseEnter={() => !filteredOut && setHover(cat.slug)}
                onMouseLeave={() => !filteredOut && setHover(null)}
                onClick={() => !filteredOut && onSelect(cat)}
                disabled={filteredOut}
                className="group relative flex flex-col overflow-hidden bg-black p-6 text-left ease-out focus:outline-none"
                style={{
                  gridArea: GRID_AREAS[cat.slug],
                  opacity,
                  transform: `scale(${scale})`,
                  transition: "opacity 400ms ease-out, transform 400ms ease-out, box-shadow 400ms ease-out",
                  transitionDelay: `${delay}ms`,
                  pointerEvents: filteredOut ? "none" : "auto",
                  boxShadow: isActive ? "inset 0 0 0 1px #0070f3, 0 0 40px rgba(0,112,243,0.18)" : "none",
                  zIndex: isActive ? 10 : 1,
                }}
                aria-label={`${cat.name} — ${cat.descriptor}`}
              >
                {/* faded giant number — decorative watermark, out of flow so it never
                    crowds the text content on short tiles */}
                <span
                  aria-hidden
                  className="pointer-events-none absolute left-6 top-4 font-mono leading-none transition-colors duration-[600ms]"
                  style={{
                    fontSize: cat.slug === HERO_SLUG ? "120px" : "84px",
                    color: isActive ? "#0070f3" : "#262626",
                  }}
                >
                  {cat.index}
                </span>

                {/* competitor counts top-right */}
                <div className="flex justify-end">
                  <div className="flex flex-col items-end gap-0.5 pt-1 text-right font-mono text-[10px] uppercase leading-tight tracking-[0.15em]">
                    <span>
                      <span className="text-[#fafafa]">{categoryActiveCount(cat.slug)}</span>{" "}
                      <span style={{ color: "#ff4444" }}>ACTIVE</span>
                    </span>
                    <span>
                      <span className="text-[#fafafa]">{categoryEmergingCount(cat.slug)}</span>{" "}
                      <span style={{ color: "#ffb020" }}>EMERGING</span>
                    </span>
                  </div>
                </div>

                {/* bottom-left stack: tags / name / descriptor / competitor list */}
                <div className="mt-auto">
                  {/* product surface tags */}
                  <div className="mb-3 flex flex-wrap gap-[6px]">
                    {cat.tags.map((tag) => {
                      const tagMatchesSurface =
                        surface !== null && tag.toLowerCase() === surface.toLowerCase() && matched
                      const lit = isActive || tagMatchesSurface
                      return (
                        <span
                          key={tag}
                          className="border px-2 py-1 font-mono text-[10px] uppercase leading-none tracking-wide transition-all duration-300"
                          style={{
                            color: tagMatchesSurface ? "#0070f3" : "#fafafa",
                            borderColor: lit ? "#0070f3" : "#262626",
                            boxShadow: lit ? "0 0 14px -2px rgba(0,112,243,0.5)" : "none",
                          }}
                        >
                          {tag}
                        </span>
                      )
                    })}
                  </div>

                  <h2
                    className="font-sans font-black uppercase leading-[0.95] tracking-tight text-[#fafafa] text-balance"
                    style={{ fontSize: categoryTitleSize(cat) }}
                  >
                    {cat.name}
                  </h2>
                  <p className="mt-2 font-sans text-[14px] leading-snug text-[#a1a1a1]">
                    {cat.descriptor}
                  </p>
                  <p className="mt-2 font-mono text-[10px] uppercase tracking-[0.1em] text-[#525252]">
                    {cat.competitorList}
                  </p>
                </div>
              </button>
            )
          })}
        </div>

        {/* EMPTY STATE OVERLAY */}
        {filterActive && !anyMatch && (
          <div className="pointer-events-none absolute inset-0 z-20 flex flex-col items-center justify-center gap-4">
            <span className="font-mono text-[11px] uppercase tracking-[0.3em] text-[#525252] text-center text-balance">
              NO COMPETITIVE CARDS FOR THIS SURFACE YET
            </span>
            <button
              data-interactive
              className="pointer-events-auto font-mono text-[11px] uppercase tracking-[0.3em] text-[#0070f3] focus:outline-none"
            >
              [REQUEST A CARD →]
            </button>
          </div>
        )}
      </div>

      {/* bottom status line */}
      <div className="flex h-12 shrink-0 items-center justify-center border-t border-[#262626] px-6">
        <span
          className="font-mono text-[11px] text-center text-pretty"
          style={{
            color: statusEmphasis ? "#fafafa" : "#525252",
            letterSpacing: statusEmphasis ? "0.15em" : "0.3em",
          }}
        >
          {statusText}
        </span>
      </div>
    </div>
  )
}
