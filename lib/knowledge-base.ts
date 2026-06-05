import {
  CATEGORIES,
  PRODUCTS,
  tierOf,
  vercelPricingText,
  type Competitor,
  type Category,
} from "@/lib/data"

// ----------------------------------------------------------------------------
// KNOWLEDGE BASE — serializes the competitor card data into compact grounded
// text for the Ask Cipher assistant. This is the ONLY source the model may
// answer from, so it must faithfully reflect the cards.
// ----------------------------------------------------------------------------

function competitorBlock(c: Competitor): string {
  const lines: string[] = []
  lines.push(`### ${c.name} [${tierOf(c).toUpperCase()} THREAT]`)
  lines.push(`- What they are: ${c.what}`)
  lines.push(`- Prospect objection ("the frame"): "${c.frame}"`)
  lines.push(`- Threatens Vercel surfaces: ${c.threatens.join(", ")}`)
  lines.push(`- Win rate vs Vercel: ${c.winRate}`)
  lines.push(
    `- Company: founded ${c.meta.founded}, HQ ${c.meta.hq}, funding ${c.meta.funding}, headcount ${c.meta.employees}`,
  )
  if (tierOf(c) === "emerging") {
    lines.push(
      `- Emerging signal: first seen ${c.firstSeen ?? "—"}, strength ${c.signalStrength ?? "—"}/5, mentions ${c.mentions ?? "—"}`,
    )
  }
  if (c.whereTheyWin.length) {
    lines.push(`- Where THEY win: ${c.whereTheyWin.map((w) => w).join("; ")}`)
  }
  if (c.theirProof) lines.push(`- Their proof point: ${c.theirProof}`)
  if (c.whereWeWin.length) {
    lines.push(`- Where VERCEL wins: ${c.whereWeWin.map((w) => w).join("; ")}`)
  }
  if (c.ourProof) lines.push(`- Our proof point: ${c.ourProof}`)
  // PRICING + ENTERPRISE READINESS — only authored dossiers carry real pricing;
  // surface it so Cipher can do free-tier / enterprise / value-driver comparisons.
  const d = c.dossier
  if (d?.pricing) {
    const plans = d.pricing.plans
      .map(
        (p) =>
          `${p.name} — ${p.price} (hidden cost: ${p.hiddenCost}): ${p.bullets.join("; ")}`,
      )
      .join(" | ")
    lines.push(`- Pricing tiers: ${plans}`)
    if (d.pricing.callout) lines.push(`- Pricing reality / hidden-cost note: ${d.pricing.callout}`)
    // flag the free + enterprise tiers explicitly for comparison queries
    const free = d.pricing.plans.find((p) => /free|hobby|starter|entry/i.test(p.name))
    const ent = d.pricing.plans.find((p) => /enterprise|business|custom/i.test(p.name))
    if (free) lines.push(`- Free/entry tier: ${free.name} at ${free.price}`)
    if (ent) lines.push(`- Enterprise tier: ${ent.name} at ${ent.price}`)
  }
  if (d?.marketPosition?.cards?.length) {
    lines.push(
      `- Market position / value drivers: ${d.marketPosition.cards.map((m) => `${m.title}: ${m.body}`).join("; ")}`,
    )
  }
  if (c.disarm) lines.push(`- The disarm (reframe): ${c.disarm}`)
  if (c.disqualifiers.length) {
    lines.push(`- When NOT to fight (disqualifiers): ${c.disqualifiers.join("; ")}`)
  }
  if (c.questions.length) {
    lines.push(
      `- Discovery questions: ${c.questions.map((q) => `"${q.text}"`).join(" ")}`,
    )
  }
  if (c.proofPoints.length) {
    lines.push(
      `- Proof points: ${c.proofPoints.map((p) => `${p.label}: ${p.detail}`).join("; ")}`,
    )
  }
  lines.push(`- Card owner: ${c.owner}; last reviewed ${c.lastReviewed}`)
  return lines.join("\n")
}

function categoryBlock(cat: Category): string {
  // dedupe competitors by slug within the category
  const seen = new Set<string>()
  const comps = cat.competitors.filter((c) => {
    if (seen.has(c.slug)) return false
    seen.add(c.slug)
    return true
  })
  const header = `## CATEGORY: ${cat.name} (${cat.descriptor})\n${cat.description}\nCompetitors tracked: ${comps.length}`
  return `${header}\n\n${comps.map(competitorBlock).join("\n\n")}`
}

function productStatsBlock(): string {
  const rows = PRODUCTS.map((p) => {
    const active = p.competitors.filter((c) => tierOf(c) === "active").length
    const emerging = p.competitors.filter((c) => tierOf(c) === "emerging").length
    const activeNames = p.competitors.filter((c) => tierOf(c) === "active").map((c) => c.name)
    const emergingNames = p.competitors.filter((c) => tierOf(c) === "emerging").map((c) => c.name)
    let row = `- ${p.name} (${p.categoryName}): ${active} active + ${emerging} emerging threats, ${p.activeDeals} active deals, ${p.winRate} win rate`
    if (activeNames.length) row += `\n    Active threats: ${activeNames.join(", ")}`
    if (emergingNames.length) row += `\n    Emerging threats: ${emergingNames.join(", ")}`
    return row
  })
  return `## VERCEL PRODUCT SURFACES — deal stats and per-surface threat names\n${rows.join("\n")}`
}

// product-level competitors carry the active/emerging tier classification, so
// emerging threats (e.g. Kong, AWS Bedrock) only appear here. Surface every
// emerging threat by name with its signal so Cipher can answer "who is emerging".
function emergingThreatsBlock(): string {
  const seen = new Set<string>()
  const blocks: string[] = []
  for (const p of PRODUCTS) {
    for (const c of p.competitors) {
      if (tierOf(c) !== "emerging" || seen.has(c.slug)) continue
      seen.add(c.slug)
      blocks.push(
        `### ${c.name} [EMERGING THREAT — ${p.name} / ${p.categoryName}]\n` +
          `- What they are: ${c.what}\n` +
          `- Prospect objection ("the frame"): "${c.frame}"\n` +
          `- Win rate vs Vercel: ${c.winRate}\n` +
          `- Emerging signal: first seen ${c.firstSeen ?? "—"}, strength ${c.signalStrength ?? "—"}/5, mentions ${c.mentions ?? "—"}`,
      )
    }
  }
  if (!blocks.length) return ""
  return `## EMERGING THREATS (rising signal, not yet established)\n\n${blocks.join("\n\n")}`
}

let cached: string | null = null

export function buildKnowledgeBase(): string {
  if (cached) return cached
  const parts = [
    "# CIPHER COMPETITIVE INTELLIGENCE KNOWLEDGE BASE",
    "This is the complete set of competitor battlecards tracked by the Vercel competitive intelligence team.",
    vercelPricingText(),
    productStatsBlock(),
    emergingThreatsBlock(),
    ...CATEGORIES.map(categoryBlock),
  ].filter(Boolean)
  cached = parts.join("\n\n")
  return cached
}
