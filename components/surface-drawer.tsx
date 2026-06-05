"use client"

import { useEffect } from "react"
import { AnimatePresence, motion } from "motion/react"
import { X, ArrowRight } from "lucide-react"
import { SURFACE_LABEL, type SurfaceMatchup } from "@/lib/data"

// ----------------------------------------------------------------------------
// SurfaceDrawer — the per-surface tactical brief for a multi-surface company.
// One competitor product (e.g. "Cloudflare Workers") vs the Vercel surface it
// contests. Opened from the parent card's Multi-Surface Analysis rows or from a
// command-palette sub-result.
// ----------------------------------------------------------------------------

function Label({ children }: { children: React.ReactNode }) {
  return (
    <div className="font-mono text-[10px] uppercase tracking-[0.2em] text-[#525252]">{children}</div>
  )
}

function SignalDots({ signal }: { signal: number }) {
  return (
    <div className="flex items-center gap-1" aria-hidden>
      {[1, 2, 3, 4, 5].map((n) => (
        <span
          key={n}
          className="h-2 w-2 rounded-full"
          style={{
            backgroundColor: n <= signal ? "#0070f3" : "transparent",
            border: `1px solid ${n <= signal ? "#0070f3" : "#262626"}`,
          }}
        />
      ))}
    </div>
  )
}

export function SurfaceDrawer({
  matchup,
  competitorName,
  open,
  onClose,
}: {
  matchup: SurfaceMatchup | null
  competitorName: string
  open: boolean
  onClose: () => void
}) {
  // escape closes the surface drawer (without bubbling to the parent card)
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation()
        onClose()
      }
    }
    window.addEventListener("keydown", onKey, true)
    return () => window.removeEventListener("keydown", onKey, true)
  }, [open, onClose])

  return (
    <AnimatePresence>
      {open && matchup ? (
        <motion.div
          key="surface-overlay"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.12 }}
          className="fixed inset-0 z-[9500] flex justify-end"
          style={{ backgroundColor: "rgba(0,0,0,0.6)", backdropFilter: "blur(4px)" }}
          onMouseDown={onClose}
          aria-hidden={!open}
        >
          <motion.aside
            initial={{ x: "100%" }}
            animate={{ x: 0 }}
            exit={{ x: "100%" }}
            transition={{ type: "spring", damping: 30, stiffness: 260 }}
            className="flex h-full w-[92vw] max-w-[560px] flex-col border-l border-[#262626] bg-[#0a0a0a]"
            onMouseDown={(e) => e.stopPropagation()}
            role="dialog"
            aria-label={`${matchup.competitorProduct} versus Vercel ${SURFACE_LABEL[matchup.surface]}`}
          >
            {/* HEADER */}
            <div className="shrink-0 border-b border-[#262626] p-6">
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0">
                  <Label>{`${competitorName} · Surface Matchup`}</Label>
                  <h2 className="mt-3 font-sans text-2xl font-bold leading-tight text-[#fafafa] text-balance">
                    {matchup.competitorProduct}
                  </h2>
                  <div className="mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-1">
                    <span className="font-mono text-[10px] uppercase tracking-wide text-[#525252]">
                      vs
                    </span>
                    <span className="font-mono text-[11px] uppercase tracking-wide text-[#0070f3]">
                      {`Vercel ${SURFACE_LABEL[matchup.surface]}`}
                    </span>
                    {matchup.note ? (
                      <span className="border border-[#0070f3] px-1.5 py-0.5 font-mono text-[8px] uppercase leading-none tracking-[0.15em] text-[#0070f3]">
                        {matchup.note}
                      </span>
                    ) : null}
                  </div>
                </div>
                <button
                  data-interactive
                  type="button"
                  onClick={onClose}
                  aria-label="Close surface matchup"
                  className="shrink-0 border border-[#262626] p-2 text-[#a1a1a1] transition-colors hover:border-[#0070f3] hover:text-[#0070f3] focus:outline-none"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="mt-5 flex items-center gap-3">
                <SignalDots signal={matchup.signal} />
                <span className="font-mono text-[10px] uppercase tracking-[0.15em] text-[#525252]">
                  {`Threat signal ${matchup.signal} / 5`}
                </span>
              </div>
            </div>

            {/* BODY */}
            <div className="flex-1 overflow-y-auto p-6">
              {/* the matchup framing */}
              <p className="font-sans text-lg leading-relaxed text-[#fafafa] text-pretty">
                {matchup.matchup}
              </p>

              {/* where they win */}
              <div className="mt-8">
                <Label>Where They Win</Label>
                <ul className="mt-3 flex flex-col gap-2.5">
                  {matchup.theyWin.map((t) => (
                    <li key={t} className="flex gap-3">
                      <span
                        className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[#ff4444]"
                        aria-hidden
                      />
                      <span className="font-sans text-sm leading-relaxed text-[#a1a1a1] text-pretty">
                        {t}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>

              {/* where we win */}
              <div className="mt-8">
                <Label>Where Vercel Wins</Label>
                <ul className="mt-3 flex flex-col gap-2.5">
                  {matchup.weWin.map((t) => (
                    <li key={t} className="flex gap-3">
                      <span
                        className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[#0070f3]"
                        aria-hidden
                      />
                      <span className="font-sans text-sm leading-relaxed text-[#fafafa] text-pretty">
                        {t}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>

              {/* the disarm */}
              <div className="mt-8 border-l-2 border-[#0070f3] bg-[#0f0f0f] p-4">
                <Label>The Disarm</Label>
                <p className="mt-2 font-sans text-base leading-relaxed text-[#fafafa] text-pretty">
                  {matchup.disarm}
                </p>
              </div>

              {/* discovery questions */}
              <div className="mt-8">
                <Label>Discovery Questions</Label>
                <ul className="mt-3 flex flex-col gap-3">
                  {matchup.questions.map((q) => (
                    <li key={q} className="flex gap-3">
                      <ArrowRight className="mt-0.5 h-4 w-4 shrink-0 text-[#0070f3]" aria-hidden />
                      <span className="font-sans text-sm leading-relaxed text-[#fafafa] text-pretty">
                        {q}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            {/* FOOTER */}
            <div className="flex h-10 shrink-0 items-center justify-between border-t border-[#262626] px-4">
              <span className="font-mono text-[10px] uppercase tracking-[0.15em] text-[#525252]">
                {`${SURFACE_LABEL[matchup.surface]} matchup`}
              </span>
              <span className="font-mono text-[10px] uppercase tracking-[0.1em] text-[#525252]">
                ESC CLOSE
              </span>
            </div>
          </motion.aside>
        </motion.div>
      ) : null}
    </AnimatePresence>
  )
}
