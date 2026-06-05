"use client"

import { useMemo, useState } from "react"
import { AnimatePresence, motion } from "motion/react"
import { SURFACE_LABEL, type ProductSurface, type SurfaceMatchup } from "@/lib/data"

// ----------------------------------------------------------------------------
// Surface Router — the "for what?" triage tool. When a prospect says "we're
// using Cloudflare," the rep's next question is always "for what?". This little
// blue "C" (Cipher) launcher answers that in one tap: pick how the competitor
// shows up in the deal — AI, Hosting, Delivery, or Security — and the agent
// drops the rep straight onto the exact product-vs-product matchup they need.
// Turns the parent dossier from a directory into a triage tool.
// ----------------------------------------------------------------------------

type RouterCategory = "AI" | "Hosting" | "Delivery" | "Security"

const CATEGORY_ORDER: RouterCategory[] = ["AI", "Hosting", "Delivery", "Security"]

const CATEGORY_COPY: Record<RouterCategory, { label: string; blurb: string }> = {
  AI: { label: "AI", blurb: "agents, gateways, inference" },
  Hosting: { label: "Hosting", blurb: "compute, functions, CI/CD" },
  Delivery: { label: "Delivery", blurb: "CDN, caching, observability" },
  Security: { label: "Security", blurb: "WAF, bots, DDoS" },
}

// which router category a given Vercel surface belongs to
const SURFACE_CATEGORY: Record<ProductSurface, RouterCategory> = {
  "AI Gateway": "AI",
  "AI SDK": "AI",
  "Vercel Agent": "AI",
  v0: "AI",
  Workflow: "AI",
  Sandbox: "AI",
  "Fluid Compute": "Hosting",
  "CI/CD": "Hosting",
  "Content Delivery": "Delivery",
  Observability: "Delivery",
  "Bot Management": "Security",
  BotID: "Security",
  "Web Application Firewall": "Security",
  "Platform Security": "Security",
}

export function SurfaceRouterWidget({
  competitorName,
  matchups,
  onPick,
}: {
  competitorName: string
  matchups: SurfaceMatchup[]
  onPick: (surface: ProductSurface) => void
}) {
  const [open, setOpen] = useState(false)

  // group the company's contested surfaces by router category, strongest first
  const categories = useMemo(() => {
    const buckets = new Map<RouterCategory, SurfaceMatchup[]>()
    for (const m of matchups) {
      const cat = SURFACE_CATEGORY[m.surface]
      if (!cat) continue
      const arr = buckets.get(cat) ?? []
      arr.push(m)
      buckets.set(cat, arr)
    }
    return CATEGORY_ORDER.filter((c) => buckets.has(c)).map((cat) => {
      const sorted = [...(buckets.get(cat) ?? [])].sort((a, b) => b.signal - a.signal)
      return { cat, best: sorted[0], all: sorted }
    })
  }, [matchups])

  if (categories.length === 0) return null

  const handlePick = (surface: ProductSurface) => {
    onPick(surface)
    setOpen(false)
  }

  return (
    <div className="fixed bottom-5 left-5 z-[60] flex flex-col items-start gap-3">
      <AnimatePresence>
        {open ? (
          <motion.div
            key="panel"
            initial={{ opacity: 0, y: 12, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.97 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            className="w-[320px] overflow-hidden rounded-lg border border-[#262626] bg-[#0a0a0a] shadow-2xl"
            role="dialog"
            aria-label="Surface router"
          >
            {/* header */}
            <div className="flex items-center gap-2.5 border-b border-[#262626] px-4 py-3">
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#0070f3] font-mono text-[11px] font-bold text-[#fafafa]">
                C
              </span>
              <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-[#525252]">
                Cipher · Triage
              </span>
            </div>

            {/* assistant prompt */}
            <div className="px-4 pb-2 pt-4">
              <p className="font-sans text-sm leading-relaxed text-[#fafafa] text-pretty">
                {`How is ${competitorName} showing up in this deal?`}
              </p>
              <p className="mt-1 font-mono text-[10px] uppercase tracking-[0.12em] text-[#525252]">
                Pick a surface — I&apos;ll open the matchup
              </p>
            </div>

            {/* router options */}
            <div className="flex flex-col p-2">
              {categories.map(({ cat, best, all }) => (
                <button
                  key={cat}
                  type="button"
                  data-interactive
                  onClick={() => handlePick(best.surface)}
                  className="group flex items-center justify-between gap-3 rounded-md px-2.5 py-2.5 text-left transition-colors hover:bg-[#111111]"
                >
                  <span className="min-w-0">
                    <span className="block font-sans text-sm font-semibold text-[#fafafa]">
                      {CATEGORY_COPY[cat].label}
                    </span>
                    <span className="block truncate font-mono text-[10px] uppercase tracking-[0.1em] text-[#525252]">
                      {all.length > 1
                        ? `${all.length} surfaces · ${CATEGORY_COPY[cat].blurb}`
                        : CATEGORY_COPY[cat].blurb}
                    </span>
                  </span>
                  <span className="shrink-0 font-mono text-[10px] uppercase tracking-wide text-[#0070f3] opacity-70 transition-opacity group-hover:opacity-100">
                    {`→ vs ${SURFACE_LABEL[best.surface]}`}
                  </span>
                </button>
              ))}
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>

      {/* launcher */}
      <button
        type="button"
        data-interactive
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-label={open ? "Close surface router" : `Ask how ${competitorName} shows up in the deal`}
        className="flex h-12 w-12 items-center justify-center rounded-full bg-[#0070f3] font-mono text-lg font-bold text-[#fafafa] shadow-lg transition-transform hover:scale-105 active:scale-95"
      >
        {open ? "×" : "C"}
      </button>
    </div>
  )
}
