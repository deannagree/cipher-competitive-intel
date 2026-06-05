"use client"

import { useState } from "react"
import { ArrowLeft } from "lucide-react"
import { motion } from "motion/react"
import {
  activeThreats,
  emergingThreats,
  type Competitor,
  type ProductBattlecard as ProductBattlecardData,
} from "@/lib/data"

const FILTERS = ["TEAM", "DEAL STAGE"]

const ACTIVE_RED = "#ff4444"
const EMERGING_YELLOW = "#ffb020"

// ----------------------------------------------------------------------------
// Tier pill — sharp-cornered status chip used on tiles and section headers
// ----------------------------------------------------------------------------
function TierPill({ tier }: { tier: "active" | "emerging" }) {
  const color = tier === "active" ? ACTIVE_RED : EMERGING_YELLOW
  return (
    <span
      className="inline-flex items-center gap-1.5 border px-2.5 py-1 font-mono text-[10px] uppercase leading-none tracking-[0.15em]"
      style={{ borderColor: color, color }}
    >
      <span aria-hidden>{tier === "active" ? "●" : "◐"}</span>
      {tier === "active" ? "ACTIVE" : "EMERGING"}
    </span>
  )
}

// signal strength: five dots filled left-to-right (1-5)
function SignalDots({ strength }: { strength: number }) {
  return (
    <span className="inline-flex items-center gap-[3px]" aria-label={`Signal strength ${strength} of 5`}>
      {Array.from({ length: 5 }).map((_, i) => (
        <span
          key={i}
          aria-hidden
          style={{ color: i < strength ? EMERGING_YELLOW : "#404040" }}
          className="text-[11px] leading-none"
        >
          ●
        </span>
      ))}
    </span>
  )
}

// ----------------------------------------------------------------------------
// Section header — shared shell for ACTIVE and EMERGING sections
// ----------------------------------------------------------------------------
function SectionHeader({
  tier,
  title,
  description,
  signalSource,
}: {
  tier: "active" | "emerging"
  title: string
  description: string
  signalSource: string
}) {
  return (
    <div className="flex flex-col justify-between gap-6 border-b border-[#262626] px-6 py-7 md:flex-row md:items-end">
      <div className="max-w-2xl">
        <TierPill tier={tier} />
        <h2 className="mt-4 font-sans text-[32px] font-black leading-none tracking-tight text-[#fafafa]">
          {title}
        </h2>
        <p className="mt-3 font-sans text-[14px] leading-relaxed text-[#a1a1a1] text-pretty">
          {description}
        </p>
      </div>
      <div className="shrink-0 font-mono text-[11px] leading-relaxed tracking-wide text-[#525252]">
        <div>
          LAST UPDATED <span className="text-[#a1a1a1]">2026-05-28</span>
        </div>
        <div>
          SIGNAL SOURCE <span className="text-[#a1a1a1]">{signalSource}</span>
        </div>
      </div>
    </div>
  )
}

// ----------------------------------------------------------------------------
// Competitor tile — active vs emerging variants
// ----------------------------------------------------------------------------
function CompetitorTile({
  competitor: c,
  productName,
  tier,
  index,
  onSelect,
}: {
  competitor: Competitor
  productName: string
  tier: "active" | "emerging"
  index: number
  onSelect: (c: Competitor) => void
}) {
  const isEmerging = tier === "emerging"
  const accent = isEmerging ? EMERGING_YELLOW : "#0070f3"

  return (
    <motion.button
      data-interactive
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: isEmerging ? 0.9 : 1, y: 0 }}
      transition={{ duration: 0.4, delay: index * 0.06, ease: "easeOut" }}
      onClick={() => onSelect(c)}
      whileHover={{ y: -4, opacity: 1 }}
      className="group relative flex h-[360px] flex-col justify-between bg-[#0a0a0a] p-8 text-left transition-colors duration-300"
      style={{
        border: isEmerging ? "1px dashed #262626" : "1px solid #262626",
      }}
      onMouseEnter={(e) => {
        e.currentTarget.style.borderColor = accent
        e.currentTarget.style.borderStyle = "solid"
        e.currentTarget.style.boxShadow = isEmerging
          ? "0 12px 40px -12px rgba(255,176,32,0.4)"
          : "0 12px 40px -12px rgba(0,112,243,0.5)"
      }}
      onMouseLeave={(e) => {
        e.currentTarget.style.borderColor = "#262626"
        e.currentTarget.style.borderStyle = isEmerging ? "dashed" : "solid"
        e.currentTarget.style.boxShadow = "none"
      }}
    >
      <div className="flex items-start justify-between">
        <span className="font-mono text-2xl font-bold tracking-tight text-[#fafafa]">
          {c.name.split(" ")[0].slice(0, 2).toUpperCase()}
        </span>
        <div className="flex flex-col items-end gap-2">
          <TierPill tier={tier} />
          <span className="font-mono text-[10px] tracking-[0.15em] text-[#525252]">
            {c.slug.toUpperCase()}
          </span>
        </div>
      </div>

      <div>
        <h3 className="font-sans text-[28px] font-bold leading-tight tracking-tight text-[#fafafa]">
          {c.name}
        </h3>
        <p className="mt-3 font-sans text-[15px] italic leading-relaxed text-[#a1a1a1]">
          {'"'}
          {c.frame}
          {'"'}
        </p>
      </div>

      {isEmerging ? (
        <div className="font-mono text-[11px] leading-relaxed tracking-wide text-[#525252]">
          <div>
            FIRST SEEN <span className="text-[#a1a1a1]">{c.firstSeen}</span>
          </div>
          <div className="flex items-center gap-2">
            SIGNAL STRENGTH <SignalDots strength={c.signalStrength ?? 0} />
          </div>
          <div>
            MENTIONS <span className="text-[#a1a1a1]">{c.mentions}</span>
          </div>
        </div>
      ) : (
        <div className="font-mono text-[11px] leading-relaxed tracking-wide text-[#525252]">
          <div>
            THREATENS <span className="text-[#a1a1a1]">{productName}</span>
          </div>
          <div>
            WIN RATE <span className="text-[#0070f3]">{c.winRate}</span>
          </div>
          <div>
            UPDATED <span className="text-[#a1a1a1]">{c.lastUpdated}</span>
          </div>
        </div>
      )}

      <div className="absolute bottom-0 left-0 h-[3px] w-full bg-[#171717]">
        <div
          className="h-full transition-all duration-500"
          style={{ width: `${c.completeness}%`, backgroundColor: accent }}
        />
      </div>
    </motion.button>
  )
}

function TierGrid({
  competitors,
  productName,
  tier,
  onSelect,
}: {
  competitors: Competitor[]
  productName: string
  tier: "active" | "emerging"
  onSelect: (c: Competitor) => void
}) {
  const slots = Math.ceil(competitors.length / 3) * 3
  const empties = slots - competitors.length
  return (
    <div className="grid grid-cols-1 gap-px bg-transparent p-6 md:grid-cols-2 lg:grid-cols-3">
      {competitors.map((c, i) => (
        <CompetitorTile
          key={c.slug}
          competitor={c}
          productName={productName}
          tier={tier}
          index={i}
          onSelect={onSelect}
        />
      ))}
      {Array.from({ length: empties }).map((_, i) => (
        <div
          key={`empty-${i}`}
          className="flex h-[360px] items-center justify-center border border-dashed border-[#262626]"
        >
          <span className="font-mono text-[11px] tracking-[0.2em] text-[#525252]">COMING SOON</span>
        </div>
      ))}
    </div>
  )
}

export function ProductBattlecard({
  product,
  onBack,
  onSelect,
}: {
  product: ProductBattlecardData
  onBack: () => void
  onSelect: (competitor: Competitor) => void
}) {
  const [activeFilter, setActiveFilter] = useState<string | null>(null)

  const active = activeThreats(product)
  const emerging = emergingThreats(product)

  return (
    <div className="flex flex-1 flex-col overflow-y-auto">
      {/* sticky header */}
      <header className="sticky top-0 z-20 flex h-20 items-center justify-between border-b border-[#262626] bg-black/90 px-6 backdrop-blur-sm">
        <button
          onClick={onBack}
          data-interactive
          className="flex items-center gap-2 font-mono text-[11px] tracking-[0.15em] text-[#a1a1a1] transition-colors hover:text-[#fafafa]"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          {product.categoryName} / {product.name}
        </button>

        <h1 className="hidden font-sans text-3xl font-black uppercase tracking-tight text-[#fafafa] md:block lg:text-[44px]">
          {product.name}
        </h1>

        <div className="flex items-center gap-2">
          {FILTERS.map((f) => (
            <button
              key={f}
              data-interactive
              onClick={() => setActiveFilter(activeFilter === f ? null : f)}
              className="border px-3 py-1.5 font-mono text-[10px] tracking-[0.1em] transition-colors"
              style={{
                borderColor: activeFilter === f ? "#0070f3" : "#262626",
                color: activeFilter === f ? "#0070f3" : "#525252",
              }}
            >
              {f}
            </button>
          ))}
        </div>
      </header>

      {/* mobile title */}
      <h1 className="px-6 pt-8 font-sans text-4xl font-black uppercase tracking-tight text-[#fafafa] md:hidden">
        {product.name}
      </h1>

      {/* HERO strip */}
      <section className="flex flex-col items-center gap-6 border-b border-[#262626] px-6 py-12 text-center">
        <p className="max-w-3xl font-sans text-2xl font-light italic leading-snug text-[#a1a1a1] text-pretty">
          {product.description}
        </p>
        <div className="font-mono text-[14px] uppercase tracking-[0.2em] text-[#525252]">
          <span style={{ color: ACTIVE_RED }}>{active.length}</span> ACTIVE THREATS
          <span className="px-2 text-[#262626]">·</span>
          <span style={{ color: EMERGING_YELLOW }}>{emerging.length}</span> EMERGING
          <span className="px-2 text-[#262626]">·</span>
          <span className="text-[#fafafa]">{product.activeDeals}</span> ACTIVE DEALS
          <span className="px-2 text-[#262626]">·</span>
          <span className="text-[#0070f3]">{product.winRate}</span> WIN RATE
        </div>
      </section>

      {/* ACTIVE THREATS */}
      {active.length > 0 && (
        <section>
          <SectionHeader
            tier="active"
            title="Active Threats"
            description="Competitors currently appearing in deals. Confirmed head-to-heads or stated alternatives in active opportunities."
            signalSource="Salesforce + call data"
          />
          <TierGrid competitors={active} productName={product.name} tier="active" onSelect={onSelect} />
        </section>
      )}

      {/* EMERGING THREATS */}
      {emerging.length > 0 && (
        <section className="pt-12">
          <SectionHeader
            tier="emerging"
            title="Emerging Threats"
            description="Competitors gaining mindshare in call signal, funding news, and community chatter. Not yet appearing in deals as direct head-to-heads."
            signalSource="Gong call mentions + community"
          />
          <TierGrid competitors={emerging} productName={product.name} tier="emerging" onSelect={onSelect} />
        </section>
      )}

      {/* helper line */}
      <div className="flex h-16 shrink-0 items-center justify-center border-t border-[#262626] px-6">
        <span className="font-mono text-[11px] uppercase tracking-[0.3em] text-[#525252] text-center text-balance">
          {"LOOKING FOR A SPECIFIC COMPETITOR? PRESS "}
          <span className="text-[#a1a1a1]">⌘K</span>
          {" TO SEARCH EVERY TIER."}
        </span>
      </div>
    </div>
  )
}
