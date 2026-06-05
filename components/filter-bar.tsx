"use client"

import { Fragment, useCallback, useEffect, useRef, useState } from "react"
import {
  SURFACE_GROUPS,
  SURFACE_LABEL,
  TEAMS,
  type Team,
  type ProductSurface,
} from "@/lib/data"

function Pill({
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
      className="shrink-0 whitespace-nowrap border px-[14px] py-[6px] font-mono text-[11px] uppercase leading-none tracking-wide transition-colors duration-200 focus:outline-none"
      style={{
        color: selected ? "#0070f3" : "#a1a1a1",
        borderColor: selected ? "#0070f3" : "#262626",
        boxShadow: selected ? "0 6px 18px -8px rgba(0,112,243,0.6)" : "none",
      }}
      onMouseEnter={(e) => {
        if (!selected) {
          e.currentTarget.style.color = "#fafafa"
          e.currentTarget.style.borderColor = "#525252"
        }
      }}
      onMouseLeave={(e) => {
        if (!selected) {
          e.currentTarget.style.color = "#a1a1a1"
          e.currentTarget.style.borderColor = "#262626"
        }
      }}
      aria-pressed={selected}
    >
      {label}
    </button>
  )
}

function GroupLabel({ children }: { children: React.ReactNode }) {
  return (
    <span className="pl-0.5 font-mono text-[9px] uppercase leading-none tracking-[0.25em] text-[#525252]">
      {children}
    </span>
  )
}

function Divider() {
  return <div className="w-px shrink-0 self-stretch bg-[#262626]" aria-hidden />
}

// horizontal row that shows fade gradients on the edges only when its
// content overflows (i.e. on wide desktop where the persona row does not wrap)
function ScrollRow({ children, className }: { children: React.ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null)
  const [fadeL, setFadeL] = useState(false)
  const [fadeR, setFadeR] = useState(false)

  const update = useCallback(() => {
    const el = ref.current
    if (!el) return
    const overflow = el.scrollWidth - el.clientWidth
    setFadeL(el.scrollLeft > 2)
    setFadeR(overflow > 2 && el.scrollLeft < overflow - 2)
  }, [])

  useEffect(() => {
    update()
    const el = ref.current
    if (!el) return
    el.addEventListener("scroll", update, { passive: true })
    window.addEventListener("resize", update)
    return () => {
      el.removeEventListener("scroll", update)
      window.removeEventListener("resize", update)
    }
  }, [update])

  return (
    <div className="relative min-w-0 flex-1">
      <div
        ref={ref}
        className={`flex items-end gap-3 overflow-x-auto [scrollbar-width:none] 2xl:flex-nowrap [&::-webkit-scrollbar]:hidden ${className ?? ""}`}
      >
        {children}
      </div>
      {/* left fade */}
      <div
        className="pointer-events-none absolute inset-y-0 left-0 w-2 transition-opacity duration-200"
        style={{
          opacity: fadeL ? 1 : 0,
          background: "linear-gradient(to right, #0a0a0a, transparent)",
        }}
        aria-hidden
      />
      {/* right fade */}
      <div
        className="pointer-events-none absolute inset-y-0 right-0 w-2 transition-opacity duration-200"
        style={{
          opacity: fadeR ? 1 : 0,
          background: "linear-gradient(to left, #0a0a0a, transparent)",
        }}
        aria-hidden
      />
    </div>
  )
}

export function FilterBar({
  surface,
  team,
  onSurface,
  onTeam,
  onReset,
}: {
  surface: ProductSurface | null
  team: Team | null
  onSurface: (s: ProductSurface | null) => void
  onTeam: (t: Team | null) => void
  onReset: () => void
}) {
  const hasActive = surface !== null || team !== null

  return (
    <div className="flex min-h-[140px] shrink-0 flex-col gap-4 border-b border-[#262626] bg-[#0a0a0a] px-6 py-4">
      {/* ROW 1 — PRODUCT SURFACE */}
      <div className="flex items-end gap-4">
        <ScrollRow>
          {/* ALL — clears product surface */}
          <div className="flex shrink-0 flex-col gap-1.5">
            <GroupLabel>SURFACE</GroupLabel>
            <Pill label="ALL" selected={surface === null} onClick={() => onSurface(null)} />
          </div>

          {SURFACE_GROUPS.map((group) => (
            <Fragment key={group.label}>
              <Divider />
              <div className="flex shrink-0 flex-col gap-1.5">
                <GroupLabel>{group.label}</GroupLabel>
                <div className="flex shrink-0 items-center gap-2">
                  {group.surfaces.map((s) => (
                    <Pill
                      key={s}
                      label={SURFACE_LABEL[s]}
                      selected={surface === s}
                      onClick={() => onSurface(s)}
                    />
                  ))}
                </div>
              </div>
            </Fragment>
          ))}
        </ScrollRow>

        {/* RESET — clears both rows */}
        <div className="shrink-0 self-end pb-1.5">
          {hasActive && (
            <button
              data-interactive
              onClick={onReset}
              className="font-mono text-[10px] uppercase tracking-[0.2em] text-[#525252] transition-colors duration-200 hover:text-[#fafafa] focus:outline-none"
            >
              RESET
            </button>
          )}
        </div>
      </div>

      {/* ROW 2 — TEAM (flat, single line; wraps on narrow viewports) */}
      <ScrollRow className="flex-wrap 2xl:flex-nowrap">
        {/* ALL — clears team */}
        <div className="flex shrink-0 flex-col gap-1.5">
          <GroupLabel>TEAM</GroupLabel>
          <div className="flex shrink-0 flex-wrap items-center gap-2 2xl:flex-nowrap">
            <Pill label="ALL" selected={team === null} onClick={() => onTeam(null)} />
            {TEAMS.map((t) => (
              <Pill key={t} label={t} selected={team === t} onClick={() => onTeam(t)} />
            ))}
          </div>
        </div>
      </ScrollRow>
    </div>
  )
}
