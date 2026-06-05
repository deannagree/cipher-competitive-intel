"use client"

import { useEffect, useState } from "react"
import { AnimatePresence, motion } from "motion/react"
import { X, Check, Copy, ArrowRight, ArrowUpRight } from "lucide-react"
import { getCallCard, SEGMENT_TITLE, type BoardCompetitor, type ThreatLevel } from "@/lib/data"
import { useFeedback } from "./feedback/feedback-provider"

const DASH = "—"

function tierColor(tier: string): string {
  return tier === "emerging" ? "#ffb020" : "#ff4444"
}

const THREAT_COLOR: Record<ThreatLevel, string> = {
  HIGH: "#ff4444",
  MEDIUM: "#ffb020",
  LOW: "#525252",
}

// ----------------------------------------------------------------------------
// section label — the small mono kicker above every block
// ----------------------------------------------------------------------------
function Label({ children }: { children: React.ReactNode }) {
  return (
    <div className="font-mono text-[10px] uppercase tracking-[0.2em] text-[#525252]">{children}</div>
  )
}

// ----------------------------------------------------------------------------
// header sub-row — single/dual surfaces show the flat label; multi-surface cards
// (3+) compact to "THREATENS N SURFACES" with a hover/tap tooltip listing them.
// ----------------------------------------------------------------------------
function ThreatensRow({
  categoryName,
  threatensLabel,
  threatensCount,
  threatensSurfaces,
}: {
  categoryName: string
  threatensLabel: string
  threatensCount: number
  threatensSurfaces: string[]
}) {
  const [show, setShow] = useState(false)

  if (threatensCount <= 2) {
    return (
      <div className="mt-2 font-mono text-[10px] uppercase tracking-[0.12em] text-[#525252]">
        {categoryName} · {threatensLabel}
      </div>
    )
  }

  return (
    <div className="relative mt-2 font-mono text-[10px] uppercase tracking-[0.12em] text-[#525252]">
      {categoryName} ·{" "}
      <button
        data-interactive
        type="button"
        onMouseEnter={() => setShow(true)}
        onMouseLeave={() => setShow(false)}
        onFocus={() => setShow(true)}
        onBlur={() => setShow(false)}
        onClick={() => setShow((v) => !v)}
        aria-label={`Threatens ${threatensCount} surfaces: ${threatensSurfaces.join(", ")}`}
        className="border-b border-dashed border-[#525252] uppercase tracking-[0.12em] text-[#fafafa] transition-colors hover:border-[#0070f3] hover:text-[#0070f3] focus:outline-none"
      >
        Threatens {threatensCount} Surfaces
      </button>
      {show ? (
        <div
          role="tooltip"
          className="absolute left-0 top-full z-10 mt-2 w-[260px] border border-[#262626] bg-black p-3 shadow-xl"
        >
          <div className="mb-2 font-mono text-[9px] uppercase tracking-[0.2em] text-[#525252]">
            Threatened surfaces
          </div>
          <ul className="flex flex-wrap gap-1.5">
            {threatensSurfaces.map((s) => (
              <li
                key={s}
                className="border border-[#262626] px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-wide text-[#a1a1a1]"
              >
                {s}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  )
}

// ----------------------------------------------------------------------------
// drawer
// ----------------------------------------------------------------------------
export function CompetitorDrawer({
  board,
  open,
  onClose,
  onViewFull,
  onAsk,
}: {
  board: BoardCompetitor | null
  open: boolean
  onClose: () => void
  onViewFull: (b: BoardCompetitor) => void
  onAsk: (b: BoardCompetitor) => void
}) {
  const [copied, setCopied] = useState(false)
  const { openFeedback } = useFeedback()

  // resolve call-card content (pure, instant) — null until a competitor is set
  const card = board ? getCallCard(board) : null

  // reset the copied affordance whenever the competitor changes
  useEffect(() => {
    setCopied(false)
  }, [board?.slug])

  // keyboard: C copies disarm, F opens full card. ESC + arrows are owned by the
  // board so selection keeps moving while the drawer stays open.
  useEffect(() => {
    if (!open || !board || !card) return
    const onKey = (e: KeyboardEvent) => {
      const el = document.activeElement
      if (el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA")) return
      if (e.key === "Escape") {
        e.stopImmediatePropagation()
        e.preventDefault()
        onClose()
        return
      }
      if (e.key.toLowerCase() === "c" && !e.metaKey && !e.ctrlKey && copyText) {
        e.stopImmediatePropagation()
        e.preventDefault()
        copyCallLines()
        return
      }
      if (e.key.toLowerCase() === "f" && !e.metaKey && !e.ctrlKey) {
        e.stopImmediatePropagation()
        e.preventDefault()
        onViewFull(board)
      }
    }
    window.addEventListener("keydown", onKey, true)
    return () => window.removeEventListener("keydown", onKey, true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, board?.slug])

  // COPY (C) — the two most-spoken lines: top landmine + first objection counter
  const copyText = card
    ? [card.landmines[0], card.objections[0]?.counter].filter(Boolean).join("\n\n")
    : ""

  const copyCallLines = () => {
    if (!copyText) return
    // clipboard write can reject asynchronously (e.g. permissions policy in the
    // sandboxed preview iframe), so handle the promise and fall back to execCommand
    const fallback = () => {
      try {
        const ta = document.createElement("textarea")
        ta.value = copyText
        ta.style.position = "fixed"
        ta.style.opacity = "0"
        document.body.appendChild(ta)
        ta.select()
        document.execCommand("copy")
        document.body.removeChild(ta)
      } catch {
        /* clipboard unavailable — no-op */
      }
    }
    try {
      const result = navigator.clipboard?.writeText(copyText)
      if (result && typeof result.catch === "function") result.catch(fallback)
      else if (!result) fallback()
    } catch {
      fallback()
    }
    setCopied(true)
    window.setTimeout(() => setCopied(false), 1600)
  }

  const accent = card ? tierColor(card.tier) : "#ff4444"
  const winLow = card ? card.winRatePct < 50 : false

  return (
    <AnimatePresence>
      {open && board && card && (
        <>
          {/* backdrop — board stays visible + dimmed behind */}
          <motion.div
            key="drawer-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.24, ease: "easeOut" }}
            className="fixed inset-0 z-[9300] bg-black/40"
            onClick={onClose}
            aria-hidden
          />

          <motion.aside
            key="drawer-panel"
            initial={{ x: "100%" }}
            animate={{ x: 0 }}
            exit={{ x: "100%" }}
            transition={{ duration: 0.24, ease: "easeOut" }}
            className="fixed right-0 top-0 z-[9350] flex h-dvh w-full flex-col border-l border-[#262626] bg-[#0a0a0a] sm:w-[440px]"
            role="dialog"
            aria-label={`${card.name} call card`}
          >
            {/* ---- HEADER (sticky) ---- */}
            <header className="shrink-0 border-b border-[#262626] px-6 py-5">
              <div className="flex items-center justify-between">
                <span className="font-mono text-[11px] uppercase tracking-[0.15em] text-[#525252]">
                  {card.abbr}
                </span>
                <div className="flex items-center gap-3">
                  <span
                    className="border px-1.5 py-0.5 font-mono text-[10px] uppercase leading-none tracking-wide"
                    style={{ color: accent, borderColor: accent }}
                  >
                    {card.tier}
                  </span>
                  <button
                    data-interactive
                    onClick={onClose}
                    aria-label="Close"
                    className="grid h-6 w-6 place-items-center text-[#525252] transition-colors hover:text-[#fafafa] focus:outline-none"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>
              <h2 className="mt-3 font-sans text-[32px] font-black leading-none tracking-tight text-[#fafafa]">
                {card.name}
              </h2>
              <ThreatensRow
                categoryName={card.categoryName}
                threatensLabel={card.threatensLabel}
                threatensCount={card.threatensCount}
                threatensSurfaces={card.threatensSurfaces}
              />
            </header>

            {/* ---- BODY (scroll) ---- */}
            <div className="flex-1 overflow-y-auto px-6 py-6">
              {/* copy the two most-spoken lines — top landmine + first objection counter */}
              {copyText ? (
                <button
                  data-interactive
                  onClick={copyCallLines}
                  aria-label="Copy the top landmine and first objection counter"
                  className="mb-6 flex w-full items-center justify-between border border-[#262626] bg-black px-3 py-2.5 font-mono text-[10px] uppercase tracking-wide text-[#0070f3] transition-colors hover:border-[#0070f3] focus:outline-none"
                >
                  <span>{copied ? "Copied — landmine + counter" : "Copy top lines"}</span>
                  {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                </button>
              ) : null}

              {/* 1 — COMPANY OVERVIEW */}
              <section>
                <Label>Company overview</Label>
                <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-6 gap-y-2.5">
                  {[
                    { label: "FOUNDED", value: card.companyOverview.founded },
                    { label: "HQ", value: card.companyOverview.hq },
                    { label: "TARGET MARKET", value: card.companyOverview.targetMarket },
                    {
                      label: "SEGMENTS",
                      value:
                        board.segments.length > 0
                          ? board.segments.map((s) => SEGMENT_TITLE[s]).join(" · ")
                          : DASH,
                    },
                    { label: "NOTABLE MOVE", value: card.companyOverview.notableMove },
                  ].map((row) => (
                    <div key={row.label} className="contents">
                      <dt className="font-mono text-[11px] uppercase tracking-wide text-[#525252]">
                        {row.label}
                      </dt>
                      <dd
                        className="text-right font-mono text-[11px] uppercase leading-snug tracking-wide"
                        style={{ color: row.value === DASH ? "#525252" : "#fafafa" }}
                      >
                        {row.value}
                      </dd>
                    </div>
                  ))}
                </dl>
              </section>

              {/* 2 — PRODUCT OVERVIEW */}
              <section className="mt-7">
                <Label>Product overview</Label>
                <p className="mt-3 font-sans text-[14px] leading-snug text-[#fafafa] text-pretty">
                  {card.productOverview.whatItIs}
                </p>
                <p className="mt-2 font-sans text-[14px] italic leading-snug text-[#a1a1a1] text-pretty">
                  {card.productOverview.positioning === DASH
                    ? DASH
                    : `“${card.productOverview.positioning}”`}
                </p>
                <div className="mt-3 font-mono text-[11px] uppercase tracking-wide text-[#525252]">
                  Our equivalent:{" "}
                  <span className="text-[#0070f3]">{card.productOverview.ourEquivalent}</span>
                </div>
              </section>

              {/* 3 — LANDMINES TO LAY */}
              <section className="mt-7">
                <Label>Landmines to lay</Label>
                <p className="mt-1 font-sans text-[11px] leading-snug text-[#525252]">
                  Plant these early to shape how they evaluate.
                </p>
                {card.landmines.length > 0 ? (
                  <ul className="mt-3 flex flex-col gap-2.5">
                    {card.landmines.map((m, i) => (
                      <li key={i} className="flex gap-3">
                        <span className="mt-[8px] h-[2px] w-3 shrink-0 bg-[#ffb020]" aria-hidden />
                        <span className="font-sans text-[15px] font-medium leading-snug text-[#fafafa] text-pretty">
                          {m}
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-3 font-mono text-[12px] text-[#525252]">{DASH}</p>
                )}
              </section>

              {/* 4 — DISCOVERY QUESTIONS */}
              <section className="mt-7">
                <Label>Discovery questions</Label>
                <p className="mt-1 font-sans text-[11px] leading-snug text-[#525252]">
                  Trap-setting questions that expose their gaps.
                </p>
                {card.discoveryQuestions.length > 0 ? (
                  <ol className="mt-3 flex flex-col gap-3">
                    {card.discoveryQuestions.map((q, i) => (
                      <li key={i} className="flex gap-3">
                        <span className="font-mono text-[12px] leading-snug text-[#525252]">
                          {String(i + 1).padStart(2, "0")}
                        </span>
                        <span className="font-sans text-[14px] leading-snug text-[#fafafa] text-pretty">
                          {q}
                        </span>
                      </li>
                    ))}
                  </ol>
                ) : (
                  <p className="mt-3 font-mono text-[12px] text-[#525252]">{DASH}</p>
                )}
              </section>

              {/* 5 — OBJECTION HANDLING */}
              <section className="mt-7">
                <Label>Objection handling</Label>
                <p className="mt-1 font-sans text-[11px] leading-snug text-[#525252]">
                  When they push back.
                </p>
                {card.objections.length > 0 ? (
                  <div className="mt-3 flex flex-col">
                    {card.objections.map((o, i) => (
                      <div
                        key={i}
                        className="grid grid-cols-[1fr_1fr] gap-3 border-t border-[#1f1f1f] py-3 first:border-t-0 first:pt-0"
                      >
                        <p className="font-sans text-[14px] italic leading-snug text-[#a1a1a1] text-pretty">
                          “{o.say}”
                        </p>
                        <p className="font-sans text-[14px] leading-snug text-[#fafafa] text-pretty">
                          {o.counter}
                        </p>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="mt-3 font-mono text-[12px] text-[#525252]">{DASH}</p>
                )}
              </section>

              {/* 6 — WHY WE WIN / WHY WE LOSE */}
              <section className="mt-7">
                <Label>Why we win / why we lose</Label>
                <div className="mt-3 flex flex-col gap-5">
                  <div>
                    <div className="mb-2 font-mono text-[10px] uppercase tracking-wide text-[#0070f3]">
                      Why we win
                    </div>
                    {card.weWin.length > 0 ? (
                      <ul className="flex flex-col gap-2.5">
                        {card.weWin.map((w, i) => (
                          <li key={i} className="flex gap-3">
                            <span className="mt-[7px] h-[2px] w-3 shrink-0 bg-[#0070f3]" aria-hidden />
                            <span className="font-sans text-[15px] leading-snug text-[#fafafa] text-pretty">
                              {w}
                            </span>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="font-mono text-[12px] text-[#525252]">{DASH}</p>
                    )}
                  </div>
                  <div>
                    <div className="mb-2 font-mono text-[10px] uppercase tracking-wide text-[#ffb020]">
                      Why we lose — don&apos;t fight these
                    </div>
                    {card.theyWin.length > 0 ? (
                      <ul className="flex flex-col gap-2.5">
                        {card.theyWin.map((w, i) => (
                          <li key={i} className="flex gap-3">
                            <span className="mt-[7px] h-[2px] w-3 shrink-0 bg-[#ffb020]" aria-hidden />
                            <span className="font-sans text-[15px] leading-snug text-[#a1a1a1] text-pretty">
                              {w}
                            </span>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="font-mono text-[12px] text-[#525252]">{DASH}</p>
                    )}
                  </div>
                </div>
              </section>

              {/* 7 — PRICING & PACKAGING */}
              <section className="mt-7">
                <Label>Pricing &amp; packaging</Label>
                <div className="mt-3 flex flex-col gap-3">
                  <div>
                    <div className="mb-1 flex items-center gap-2">
                      <span className="font-mono text-[10px] uppercase tracking-wide text-[#525252]">
                        Free tier
                      </span>
                      <span
                        className="font-mono text-[10px] uppercase tracking-wide"
                        style={{ color: THREAT_COLOR[card.pricing.freeThreat] }}
                      >
                        {card.pricing.freeThreat}
                      </span>
                    </div>
                    <p className="font-sans text-[14px] leading-snug text-[#fafafa] text-pretty">
                      {card.pricing.free}
                    </p>
                  </div>
                  <div>
                    <div className="mb-1 font-mono text-[10px] uppercase tracking-wide text-[#525252]">
                      Enterprise
                    </div>
                    <p className="font-sans text-[14px] leading-snug text-[#fafafa] text-pretty">
                      {card.pricing.enterprise}
                    </p>
                  </div>
                </div>
              </section>

              {/* 8 — WIN/LOSS SNAPSHOT */}
              <section className="mt-7 border-t border-[#1f1f1f] pt-5">
                <Label>Win/loss snapshot</Label>
                <div className="mt-3 flex items-center gap-5 font-mono text-[12px] uppercase tracking-wide">
                  <span style={{ color: winLow ? "#ff4444" : "#fafafa" }}>
                    <span className="text-[#525252]">Win rate </span>
                    {card.winRate}
                  </span>
                  <span className="text-[#262626]">·</span>
                  <span className="text-[#fafafa]">
                    <span className="text-[#525252]">Mentions </span>
                    {card.mentions}
                  </span>
                  <span className="text-[#262626]">·</span>
                  <span
                    style={{
                      color: card.trend === "up" ? "#0070f3" : card.trend === "down" ? "#525252" : "#a1a1a1",
                    }}
                  >
                    <span className="text-[#525252]">Trend </span>
                    {card.trend === "up" ? "↑" : card.trend === "down" ? "↓" : "→"}
                  </span>
                </div>
              </section>
            </div>

            {/* ---- FOOTER (sticky) ---- */}
            <footer className="flex shrink-0 items-center justify-between gap-4 border-t border-[#262626] px-5 py-4">
              <div className="flex items-center gap-4">
                <button
                  data-interactive
                  onClick={() => onViewFull(board)}
                  className="flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-wide text-[#0070f3] transition-opacity hover:opacity-70 focus:outline-none"
                >
                  View full card
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
                <button
                  data-interactive
                  onClick={() =>
                    openFeedback({
                      type: "card-correction",
                      competitorName: board.name,
                      source: "Live-call drawer",
                    })
                  }
                  className="font-mono text-[10px] uppercase tracking-wide text-[#0070f3] transition-opacity hover:opacity-70 focus:outline-none"
                >
                  Submit intel
                </button>
              </div>
              <button
                data-interactive
                onClick={() => onAsk(board)}
                className="flex items-center gap-1.5 bg-[#0070f3] px-3 py-2 font-mono text-[11px] uppercase tracking-wide text-white transition-opacity hover:opacity-90 focus:outline-none"
              >
                Ask Cipher about this
                <ArrowUpRight className="h-3.5 w-3.5" />
              </button>
            </footer>
          </motion.aside>
        </>
      )}
    </AnimatePresence>
  )
}
