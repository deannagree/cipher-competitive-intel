"use client"

import { useState } from "react"
import { ArrowLeft } from "lucide-react"
import { motion } from "motion/react"
import { productsForCategory, type Category, type ProductBattlecard } from "@/lib/data"

const FILTERS = ["TEAM", "DEAL STAGE", "PRODUCT SURFACE"]

export function BattlecardGrid({
  category,
  onBack,
  onSelectProduct,
}: {
  category: Category
  onBack: () => void
  onSelectProduct: (product: ProductBattlecard) => void
}) {
  const [activeFilter, setActiveFilter] = useState<string | null>(null)

  const products = productsForCategory(category.slug)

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
          ALL CATEGORIES
        </button>

        <h1 className="hidden font-sans text-3xl font-black uppercase tracking-tight text-[#fafafa] md:block lg:text-[44px]">
          {category.name}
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

      <h1 className="px-6 pt-8 font-sans text-4xl font-black uppercase tracking-tight text-[#fafafa] md:hidden">
        {category.name}
      </h1>

      {/* product grid — the single, focused category surface */}
      <div className="grid grid-cols-1 gap-px bg-transparent px-6 pb-6 pt-20 md:grid-cols-2 lg:grid-cols-3">
        {products.map((p, i) => (
          <motion.button
            key={p.id}
            data-interactive
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4, delay: i * 0.06, ease: "easeOut" }}
            onClick={() => onSelectProduct(p)}
            whileHover={{ y: -4 }}
            className="group relative flex h-[360px] flex-col justify-between border border-[#262626] bg-[#0a0a0a] p-8 text-left transition-colors duration-300 hover:border-[#0070f3] hover:shadow-[0_12px_40px_-12px_rgba(0,112,243,0.5)]"
          >
            <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-[#525252]">{p.group}</span>

            <div>
              <h2 className="font-sans text-[28px] font-bold leading-tight tracking-tight text-[#fafafa]">
                {p.name}
              </h2>
              <p className="mt-3 font-sans text-[15px] italic leading-relaxed text-[#a1a1a1] text-pretty">
                {p.description}
              </p>
            </div>

            <div className="font-mono text-[11px] uppercase tracking-[0.1em] text-[#525252]">
              {p.competitors.length} {p.competitors.length === 1 ? "COMPETITOR" : "COMPETITORS"}
            </div>

            <div className="absolute bottom-0 left-0 h-[3px] w-0 bg-[#0070f3] transition-all duration-500 group-hover:w-full group-hover:shadow-[0_0_12px_rgba(0,112,243,0.8)]" />
          </motion.button>
        ))}
      </div>

      {/* power-user hint — search bypasses the chain straight to a deep-dive */}
      <p className="px-6 pb-16 pt-8 text-center font-mono text-[11px] uppercase tracking-[0.2em] text-[#525252]">
        LOOKING FOR A SPECIFIC COMPETITOR? PRESS <span className="text-[#fafafa]">{"\u2318K"}</span>
      </p>
    </div>
  )
}
