export type ProductSurface =
  | "AI Gateway"
  | "Sandbox"
  | "Vercel Agent"
  | "AI SDK"
  | "v0"
  | "CI/CD"
  | "Content Delivery"
  | "Fluid Compute"
  | "Workflow"
  | "Observability"
  | "Bot Management"
  | "BotID"
  | "Web Application Firewall"
  | "Platform Security"

// ----------------------------------------------------------------------------
// THREAT TIER — a queryable classification per competitor. The product page
// hero stats and grids read from this field, so a competitor can be promoted
// (emerging → active) or demoted (active → archived) with a single field edit,
// no code change. "watchlist" and "archived" are reserved (not yet rendered).
// ----------------------------------------------------------------------------
export type ThreatTier = "active" | "emerging" | "watchlist" | "archived"

export interface Competitor {
  slug: string
  name: string
  what: string // single sentence: what they actually are
  frame: string // the prospect's objection
  threatens: ProductSurface[]
  winRate: string
  lastUpdated: string
  completeness: number // 0-100
  // threat classification — defaults to "active" when omitted
  threatTier: ThreatTier
  // emerging-tier signal fields (only meaningful when threatTier === "emerging")
  firstSeen?: string // when the name first surfaced in signal
  signalStrength?: number // 1-5 filled dots
  mentions?: string // e.g. "8 calls, 3 RFPs"
  meta: {
    founded: string
    hq: string
    funding: string
    employees: string
  }
  whereTheyWin: string[]
  theirProof: string
  whereWeWin: string[]
  ourProof: string
  disarm: string
  proofPoints: { label: string; detail: string }[]
  disqualifiers: string[]
  questions: { text: string; personas: Persona[] }[]
  owner: string
  lastReviewed: string
  // optional rich "production" battlecard — when present, the deep-dive page
  // renders the full dossier layout instead of the legacy sections.
  dossier?: CompetitorDossier
  // optional authored "call card" — the live-call quick-reference shown in the
  // Threat Board drawer. When omitted, getCallCard() derives one from the base
  // fields above. Author this only for flagship cards that need exact phrasing.
  callCard?: CallCardAuthored
  // MULTI-SURFACE WEIGHTING — set on competitors that genuinely threaten 2+
  // surfaces at different intensities. buildDossier() threads these into the
  // synthesized dossier so the threaten-grid signal dots and per-surface
  // head-to-head render without authoring a full dossier. Single-surface
  // competitors (v0 challengers, point security players) leave these unset and
  // keep the simple solid-tile / single-comparison layout.
  threatenSignals?: { surface: ProductSurface; signal: number; note?: string }[]
  surfaceBattle?: {
    surface: string
    theyWin: string
    weWin: string
    note?: string
    contested?: boolean
  }[]
  // MULTI-SURFACE ANALYSIS — the consolidated company model. A competitor that
  // ships a product on many Vercel surfaces (Cloudflare, AWS) is ONE company
  // with many matchups, not many cards. Each entry is a self-contained
  // product-vs-product tactical brief that renders as a row in the parent
  // card's "Multi-Surface Analysis" section and opens into a per-surface drawer.
  // When present it REPLACES the flat threaten-grid for that competitor.
  multiSurface?: SurfaceMatchup[]
}

// reverse of SURFACE_LABEL — maps the label string used in surfaceBattle back to
// the canonical ProductSurface. Lazily built on first use.
let _labelToSurface: Record<string, ProductSurface> | null = null
function surfaceFromLabel(label: string): ProductSurface | null {
  if (!_labelToSurface) {
    _labelToSurface = {} as Record<string, ProductSurface>
    for (const [surface, lbl] of Object.entries(SURFACE_LABEL)) {
      _labelToSurface[lbl.toUpperCase()] = surface as ProductSurface
    }
  }
  return _labelToSurface[label.toUpperCase()] ?? null
}

// company-specific product names so a synthesized matchup reads like an authored
// one ("AWS Lambda vs Vercel FLUID COMPUTE" instead of "AWS vs ..."). Keyed by
// board-company slug, then by the contested surface.
const COMPANY_SURFACE_PRODUCT: Record<string, Partial<Record<ProductSurface, string>>> = {
  "aws-amplify": {
    "Fluid Compute": "AWS Lambda",
    "Content Delivery": "AWS CloudFront",
    "CI/CD": "AWS Amplify Hosting",
    Sandbox: "AWS Firecracker",
    "AI Gateway": "AWS Bedrock",
    Observability: "AWS CloudWatch",
    "Web Application Firewall": "AWS WAF",
    "Platform Security": "AWS Shield",
  },
  "azure-swa": {
    "Fluid Compute": "Azure Functions",
    "Content Delivery": "Azure CDN",
    "CI/CD": "Azure Static Web Apps",
    "AI Gateway": "Azure AI Foundry",
    Observability: "Azure Monitor",
  },
  "fly-io": {
    "Fluid Compute": "Fly Machines",
    "Content Delivery": "Fly Anycast",
    Sandbox: "Fly Machines",
  },
}

// build a product display name for a synthesized matchup row
function surfaceProductName(companySlug: string | null, name: string, surface: ProductSurface): string {
  const mapped = companySlug ? COMPANY_SURFACE_PRODUCT[companySlug]?.[surface] : undefined
  if (mapped) return mapped
  return `${name} ${SURFACE_LABEL[surface]}`
}

// Resolve the multi-surface matchup list for a competitor. Authored multiSurface
// wins (Cloudflare). Otherwise, for any PARENT company that ships products across
// 2+ Vercel surfaces (AWS, Azure, Akamai, Fastly, Netlify, Render, Railway, Fly,
// GCP, LangChain, ...), the list is built from that company's per-surface
// sub-products in PRODUCTS — one ANALYZE row per surface. Signal weight +
// qualifier come from the parent's authored threatenSignals; the head-to-head
// copy prefers the parent's surfaceBattle and falls back to the sub-product's own
// win/loss bullets. Conceptual competitors that declare a surfaceBattle but have
// no per-surface products (e.g. DIY / Roll-Your-Own) fall back to surfaceBattle
// synthesis. Returns undefined for true single-surface competitors.
export function resolveMultiSurface(c: Competitor): SurfaceMatchup[] | undefined {
  if (c.multiSurface && c.multiSurface.length) return c.multiSurface
  const co = boardCompanyOf(c)
  if (co) {
    const rows = surfaceMatchupsForParent(co.slug, c)
    if (rows.length >= 2) return rows
  }
  return synthFromSurfaceBattle(c)
}

// Build a parent company's matchup list from its per-surface sub-products in
// PRODUCTS. Dedupes by surface (first sub-product per surface wins) and orders by
// the parent's threat signal so PRIMARY surfaces lead. This is what guarantees
// every parent dossier renders the surfaces-contested section + triage widget,
// using the preserved sub-product content as the drawer source.
function surfaceMatchupsForParent(parentSlug: string, parent: Competitor): SurfaceMatchup[] {
  const bySurface = new Map<ProductSurface, Competitor>()
  for (const p of PRODUCTS) {
    for (const sc of p.competitors) {
      if (sc === parent) continue
      const co = boardCompanyOf(sc)
      if (!co || co.slug !== parentSlug) continue
      const surface = sc.threatens[0]
      if (!surface || bySurface.has(surface)) continue
      bySurface.set(surface, sc)
    }
  }
  const rows: { signal: number; m: SurfaceMatchup }[] = []
  for (const [surface, sc] of bySurface) {
    const sig = parent.threatenSignals?.find((t) => t.surface === surface)
    const signal = sig?.signal ?? 3
    const battle = parent.surfaceBattle?.find((b) => surfaceFromLabel(b.surface) === surface)
    rows.push({
      signal,
      m: {
        competitorProduct: sc.name,
        surface,
        signal,
        note: sig?.note?.toUpperCase() ?? (battle?.note ? battle.note.toUpperCase() : undefined),
        matchup: battle ? `${battle.theyWin} ${battle.weWin}` : sc.what,
        theyWin: battle ? [battle.theyWin] : sc.whereTheyWin.slice(0, 3),
        weWin: battle ? [battle.weWin] : sc.whereWeWin.slice(0, 3),
        disarm: battle?.note ? `${battle.note}. ${sc.disarm}` : sc.disarm,
        questions: [
          `Prospect framing: "${sc.frame}"`,
          `When ${parent.name} shows up for ${SURFACE_LABEL[surface]}, is it tied to the application, or generic infrastructure they'd run anyway?`,
        ],
      },
    })
  }
  rows.sort((a, b) => b.signal - a.signal)
  return rows.map((r) => r.m)
}

// Fallback for conceptual multi-surface competitors (e.g. DIY / Roll-Your-Own)
// that declare a surfaceBattle but ship no per-surface products in PRODUCTS.
function synthFromSurfaceBattle(c: Competitor): SurfaceMatchup[] | undefined {
  const battles = c.surfaceBattle
  if (!battles || battles.length < 2) return undefined

  const companySlug = (() => {
    for (const co of BOARD_COMPANIES) if (c.slug === co.slug || co.match(c.name)) return co.slug
    return null
  })()
  const signalOf = (s: ProductSurface) => c.threatenSignals?.find((t) => t.surface === s)

  const out: SurfaceMatchup[] = []
  for (const b of battles) {
    const surface = surfaceFromLabel(b.surface)
    if (!surface) continue
    const sig = signalOf(surface)
    out.push({
      competitorProduct: surfaceProductName(companySlug, c.name, surface),
      surface,
      signal: sig?.signal ?? (b.contested ? 4 : 3),
      note: b.note ?? sig?.note?.toUpperCase(),
      matchup: `${b.theyWin} ${b.weWin}`,
      theyWin: [b.theyWin],
      weWin: [b.weWin],
      disarm: b.note
        ? `${b.note}. ${c.disarm ?? "Coexist where they're strong; win where the app and the deploy live together."}`
        : (c.disarm ?? "Coexist where they're strong; win where the app and the deploy live together."),
      questions: [
        `When ${c.name} shows up for ${SURFACE_LABEL[surface]}, is it tied to the application, or is it generic infrastructure?`,
      ],
    })
  }
  return out.length >= 2 ? out : undefined
}

// one product-vs-product matchup inside a multi-surface company profile
export interface SurfaceMatchup {
  competitorProduct: string // e.g. "Cloudflare Workers"
  surface: ProductSurface // the Vercel product it contests
  signal: number // 1-5 — how hard they push on this surface
  note?: string // "PRIMARY" | "RISING" | etc. — short qualifier
  matchup: string // one-sentence framing of the head-to-head
  theyWin: string[] // 2-3 bullets — where the competitor's product is strong
  weWin: string[] // 2-3 bullets — where the Vercel product wins
  disarm: string // the one-line reframe an AE says on the call
  questions: string[] // 1-2 discovery questions specific to this surface
}

// proactive-vs-reactive on-ramp threat rating, reused by pricing + drawer
export type ThreatLevel = "HIGH" | "MEDIUM" | "LOW"

// one dimension of the enterprise head-to-head comparison table
export interface EnterpriseRow {
  label: string
  them: string
  us: string
  winner: "them" | "us" | "wash"
}

// Authored overrides for the call-ready drawer. Everything is optional — any
// field left out falls back to a derivation in getCallCard().
export interface CallCardAuthored {
  objections?: { say: string; counter: string }[] // prospect line -> AE counter
  landmine?: string // legacy single discovery probe (seeds discoveryQuestions)
  landmines?: string[] // proactive talking points to lay early (2-3)
  discoveryQuestions?: string[] // reactive trap-setting probes (3)
  companyOverview?: { targetMarket?: string; notableMove?: string }
  productOverview?: { whatItIs?: string; positioning?: string; ourEquivalent?: string }
  pricingPunch?: { free?: string; freeThreat?: ThreatLevel; enterprise?: string }
  killSheet?: { label: string; value: string }[] // weaponizable fast facts (legacy)
}

// ----------------------------------------------------------------------------
// COMPETITOR DOSSIER — the production battlecard schema. Built once, populated
// per card. This is the template for all 7 v0 competitor cards.
// ----------------------------------------------------------------------------

export type LimitationStatus = "CONFIRMED" | "REPORTED" | "DISPUTED"

export interface CompetitorDossier {
  // HERO
  subtitle: string
  heroMeta: { label: string; value: string }[]
  // COMPANY SNAPSHOT — 8 metric cards
  snapshot: { label: string; value: string; sub?: string }[]
  // THE FRAME — the objection pull-quote
  frame: string
  // WHAT THEY THREATEN — intro sentence above the surface grid
  threatenIntro: string
  // MULTI-SURFACE THREATEN — optional per-surface signal strength (1-5). When
  // present, each threatened cell in the grid renders filled/empty signal dots
  // instead of a flat lit/unlit state. Surfaces in `threatens` but absent here
  // default to full strength (5). Reusable for AWS / Akamai / Azure.
  threatenSignals?: { surface: ProductSurface; signal: number; note?: string }[]
  // CAPABILITIES
  capabilities: {
    prose: string
    stats: { label: string; value: string }[]
  }
  // LIMITATIONS
  limitations: { status: LimitationStatus; title: string; body: string }[]
  // FORUM SIGNAL
  forumSignal: {
    sentiment: {
      up: { label: string; points: number[] }
      down: { label: string; points: number[] }
    }
    praise: { quote: string; cite: string }
    complaint: { quote: string; cite: string }
    migration: string
  }
  // PRICING REALITY — `plans` is retained as the derivation source; the deep-dive
  // now renders the focused On-Ramp (free tier) + Enterprise head-to-head instead
  // of all four tiers. Author `onRamp`/`enterprise` for exact intel; otherwise
  // getPricingView() derives them from `plans`.
  pricing: {
    plans: { name: string; price: string; bullets: string[]; hiddenCost: string }[]
    callout: string
    onRamp?: {
      offers: string[] // what the competitor gives away free
      expansionRead: string // how dangerous the free tier is to Vercel
      threat: ThreatLevel
      threatNote: string // one-line justification for the threat tag
    }
    enterprise?: {
      vercelProduct: string // the Vercel equivalent product name
      rows: EnterpriseRow[] // one row per comparison dimension
      netRead: string // who wins the enterprise deal and on what basis
      communityReported?: boolean // true when figures are community-sourced
    }
  }
  // MARKET POSITION
  marketPosition: {
    arr: { date: string; value: string; pct: number }[]
    cards: { title: string; body: string }[]
  }
  // WHERE THEY WIN / WHERE WE WIN — titled cards
  whereTheyWin: { title: string; body: string }[]
  whereWeWin: { title: string; body: string }[]
  // MULTI-SURFACE BATTLE — optional per-surface head-to-head. When present, the
  // deep-dive organizes "Where They Win" / "Where Vercel Wins" PER SURFACE
  // (delivery, compute, security, agentic) instead of against a single Vercel
  // product. Each row carries the competitor's win, Vercel's win, and an
  // optional tactical note. Reusable for AWS / Akamai / Azure.
  surfaceBattle?: {
    surface: string
    theyWin: string
    weWin: string
    note?: string // e.g. "DON'T FIGHT THIS" / "THE SURFACE TO WATCH"
    contested?: boolean
  }[]
  // THE TIES
  ties: string
  // THE DISARM — one-sentence reframe
  disarm: string
  // DISQUALIFIERS
  disqualifiers: string[]
  // DISCOVERY QUESTIONS — tagged by team
  questions: { text: string; teams: Team[] }[]
  // SOURCES
  sources: { group: string; links: string[] }[]
  // CARD METADATA FOOTER
  cardMeta: { label: string; value: string }[]
}

export type Persona =
  // executive
  | "CTO"
  | "CIO"
  | "CISO"
  | "VP ENG"
  | "VP PRODUCT"
  | "HEAD OF AI"
  // technical lead
  | "PLATFORM LEAD"
  | "ENG MANAGER"
  | "STAFF ENGINEER"
  | "AI/ML LEAD"
  | "SECURITY LEAD"
  | "DEVOPS LEAD"
  // individual contributor
  | "IC ENGINEER"
  | "FRONTEND DEV"
  | "AI/ML ENGINEER"
  | "DESIGNER"
  | "DEVELOPER ADVOCATE"

export type PersonaTier = "EXECUTIVE" | "TECHNICAL LEAD" | "INDIVIDUAL CONTRIBUTOR"

export interface PersonaGroup {
  label: PersonaTier
  personas: Persona[]
}

export const PERSONA_GROUPS: PersonaGroup[] = [
  {
    label: "EXECUTIVE",
    personas: ["CTO", "CIO", "CISO", "VP ENG", "VP PRODUCT", "HEAD OF AI"],
  },
  {
    label: "TECHNICAL LEAD",
    personas: ["PLATFORM LEAD", "ENG MANAGER", "STAFF ENGINEER", "AI/ML LEAD", "SECURITY LEAD", "DEVOPS LEAD"],
  },
  {
    label: "INDIVIDUAL CONTRIBUTOR",
    personas: ["IC ENGINEER", "FRONTEND DEV", "AI/ML ENGINEER", "DESIGNER", "DEVELOPER ADVOCATE"],
  },
]

export const ALL_PERSONAS: Persona[] = PERSONA_GROUPS.flatMap((g) => g.personas)

// persona -> tier, used for the verb shift in status copy
export const PERSONA_TIER: Record<Persona, PersonaTier> = (() => {
  const map = {} as Record<Persona, PersonaTier>
  for (const g of PERSONA_GROUPS) for (const p of g.personas) map[p] = g.label
  return map
})()

// status-line verb per tier
export function personaStatus(persona: Persona): string {
  const tier = PERSONA_TIER[persona]
  if (tier === "EXECUTIVE") return `WHAT ${persona} CARES ABOUT`
  if (tier === "TECHNICAL LEAD") return `WHAT ${persona} EVALUATES`
  return `WHAT ${persona} BUILDS WITH`
}

// ----------------------------------------------------------------------------
// TEAMS — a single flat axis that replaces the persona filter on the Floor.
// ----------------------------------------------------------------------------

export type Team =
  | "DESIGN"
  | "FRONTEND"
  | "BACKEND"
  | "FULL-STACK"
  | "AI/ML"
  | "PLATFORM"
  | "SECURITY"
  | "DEVOPS"
  | "DATA"
  | "DEVREL"
  | "LEADERSHIP"

export const TEAMS: Team[] = [
  "DESIGN",
  "FRONTEND",
  "BACKEND",
  "FULL-STACK",
  "AI/ML",
  "PLATFORM",
  "SECURITY",
  "DEVOPS",
  "DATA",
  "DEVREL",
  "LEADERSHIP",
]

// team -> category indexes that light up when the team pill is selected
const TEAM_INDEXES: Record<Team, string[]> = {
  DESIGN: ["02"],
  FRONTEND: ["02", "03", "04"],
  BACKEND: ["01", "04", "05"],
  "FULL-STACK": ["02", "04", "05"],
  "AI/ML": ["01", "02"],
  PLATFORM: ["03", "04", "05"],
  SECURITY: ["03"],
  DEVOPS: ["04", "05"],
  DATA: ["01", "05"],
  DEVREL: ["01", "02", "04"],
  LEADERSHIP: ["01", "02", "03", "04", "05"],
}

export function categoryMatchesTeam(cat: Category, team: Team): boolean {
  return TEAM_INDEXES[team].includes(cat.index)
}

export function categoriesForTeam(team: Team): string[] {
  return CATEGORIES.filter((c) => TEAM_INDEXES[team].includes(c.index)).map((c) => c.slug)
}

export function teamStatus(team: Team): string {
  return `WHAT ${team} TEAMS EVALUATE`
}

export interface Category {
  slug: string
  index: string
  name: string
  subtitle: string
  description: string
  marks: string[] // competitor short marks for the corner
  competitors: Competitor[]
  tags: string[] // product surface labels displayed on the tile (display strings)
  descriptor: string // 7-words-or-less of what the category IS
  competitorList: string // small competitor list line
  surfaces: ProductSurface[] // which product surfaces this tile matches for filtering
  personas: Persona[] // which personas this tile is relevant to
}

// ----------------------------------------------------------------------------
// Product taxonomy — the authoritative Vercel product list, grouped.
// (BYOC is a deployment model, NOT a product — it is intentionally absent.)
// ----------------------------------------------------------------------------

export interface SurfaceGroup {
  label: string
  surfaces: ProductSurface[]
}

export const SURFACE_GROUPS: SurfaceGroup[] = [
  {
    label: "AI CLOUD",
    surfaces: ["AI Gateway", "Sandbox", "Vercel Agent", "AI SDK", "v0"],
  },
  {
    label: "CORE PLATFORM",
    surfaces: ["CI/CD", "Content Delivery", "Fluid Compute", "Workflow", "Observability"],
  },
  {
    label: "SECURITY",
    surfaces: ["Bot Management", "BotID", "Web Application Firewall", "Platform Security"],
  },
]

// short labels for compact pills/tags (WAF instead of full firewall name)
export const SURFACE_LABEL: Record<ProductSurface, string> = {
  "AI Gateway": "AI GATEWAY",
  Sandbox: "SANDBOX",
  "Vercel Agent": "VERCEL AGENT",
  "AI SDK": "AI SDK",
  v0: "v0",
  "CI/CD": "CI/CD",
  "Content Delivery": "CONTENT DELIVERY",
  "Fluid Compute": "FLUID COMPUTE",
  Workflow: "WORKFLOW",
  Observability: "OBSERVABILITY",
  "Bot Management": "BOT MANAGEMENT",
  BotID: "BotID",
  "Web Application Firewall": "WAF",
  "Platform Security": "PLATFORM SECURITY",
}

export const ALL_SURFACES: ProductSurface[] = SURFACE_GROUPS.flatMap((g) => g.surfaces)

export const SURFACES = ALL_SURFACES

// ----------------------------------------------------------------------------
// Sales segments — which deal size a competitor actually shows up in. A
// competitor can span more than one. This drives the FILTER BY SEGMENT row, the
// S·C·M card indicators, and segment rows in the drawer / deep-dive.
// ----------------------------------------------------------------------------

export type Segment = "startups" | "commercial" | "majors"

export const ALL_SEGMENTS: Segment[] = ["startups", "commercial", "majors"]

export const SEGMENT_LABEL: Record<Segment, string> = {
  startups: "STARTUPS",
  commercial: "COMMERCIAL",
  majors: "MAJORS",
}

export const SEGMENT_TITLE: Record<Segment, string> = {
  startups: "Startups",
  commercial: "Commercial",
  majors: "Majors",
}

// single-letter glyphs for the compact card / palette indicators, in order
export const SEGMENT_LETTERS: { key: Segment; letter: string }[] = [
  { key: "startups", letter: "S" },
  { key: "commercial", letter: "C" },
  { key: "majors", letter: "M" },
]

// Authoritative segment tags keyed by competitor slug. Reflects where each
// competitor actually competes in deals — not just where a Fortune 500 employee
// once tried the free tier. Validated against the corrected market analysis.
const SEGMENT_TAGS: Record<string, Segment[]> = {
  langchain: ["startups", "commercial", "majors"],
  openrouter: ["startups", "commercial", "majors"],
  lovable: ["startups", "commercial", "majors"],
  bolt: ["startups"],
  "replit-agent": ["startups", "commercial"],
  cloudflare: ["startups", "commercial", "majors"],
  akamai: ["majors"],
  fastly: ["commercial", "majors"],
  netlify: ["startups", "commercial", "majors"],
  render: ["startups", "commercial"],
  railway: ["startups", "commercial"],
  "fly-io": ["startups", "commercial"],
  "aws-amplify": ["commercial", "majors"],
  "azure-swa": ["commercial", "majors"],
}

// Returns segments for a slug, normalized into canonical order. Anything not in
// the tag map defaults to the safe middle ([commercial]) and is flagged as
// unverified so it can be reviewed against real pipeline data later.
export function segmentsFor(slug: string): { segments: Segment[]; unverified: boolean } {
  const tagged = SEGMENT_TAGS[slug]
  if (!tagged) return { segments: ["commercial"], unverified: true }
  const ordered = ALL_SEGMENTS.filter((s) => tagged.includes(s))
  return { segments: ordered, unverified: false }
}

// true when a competitor appears in all three segments — the stickiest threats
// that follow a customer from startup to enterprise.
export function spansAllSegments(segments: Segment[]): boolean {
  return ALL_SEGMENTS.every((s) => segments.includes(s))
}

export const PERSONAS: Persona[] = ALL_PERSONAS

function comp(partial: Partial<Competitor> & { slug: string; name: string }): Competitor {
  return {
    what: "A platform competing for the same developer workloads.",
    frame: "We're already happy with our current setup.",
    threatens: ["Content Delivery"],
    winRate: "—",
    lastUpdated: "2026-05-12",
    completeness: 60,
    threatTier: "active",
    meta: { founded: "—", hq: "—", funding: "—", employees: "—" },
    whereTheyWin: [
      "Established footprint in the account",
      "Lower headline pricing on paper",
      "Existing contractual commitments",
    ],
    theirProof: "\"It already works, why would we move?\" — common incumbent inertia.",
    whereWeWin: [
      "Integrated AI Cloud + compute + delivery",
      "DX velocity: preview deployments and instant rollbacks",
      "Framework-defined infrastructure with zero config",
    ],
    ourProof: "Teams ship 40% faster after consolidating onto a single platform.",
    disarm: "You don't have to rip anything out. Put your next project on Vercel and let the velocity speak.",
    proofPoints: [
      { label: "MIGRATION", detail: "Avg. cutover in under 2 weeks" },
      { label: "CUSTOMER", detail: "Placeholder enterprise logo" },
      { label: "ARTIFACT", detail: "Reference architecture diagram" },
    ],
    disqualifiers: [
      "Pure static brochureware with no roadmap",
      "Hard multi-year lock-in with no exit clause",
      "No frontend modernization budget this cycle",
    ],
    questions: [
      {
        text: "What does your current deploy-to-production loop look like, end to end?",
        personas: ["PLATFORM LEAD", "DEVOPS LEAD", "IC ENGINEER"],
      },
      {
        text: "How long does a rollback take when something breaks in production?",
        personas: ["STAFF ENGINEER", "DEVOPS LEAD", "ENG MANAGER"],
      },
      {
        text: "Who owns infrastructure configuration today, and how much of their week does it consume?",
        personas: ["PLATFORM LEAD", "ENG MANAGER", "CTO"],
      },
      {
        text: "What would shipping 30% faster unlock for the business this year?",
        personas: ["CTO", "VP ENG", "VP PRODUCT"],
      },
      {
        text: "How are you routing and failing over between AI model providers today?",
        personas: ["AI/ML LEAD", "AI/ML ENGINEER", "HEAD OF AI"],
      },
      {
        text: "Where does the team lose the most time between idea and first working preview?",
        personas: ["FRONTEND DEV", "DESIGNER", "IC ENGINEER"],
      },
      {
        text: "How do you handle bot traffic, WAF rules, and platform security across environments?",
        personas: ["CISO", "SECURITY LEAD", "PLATFORM LEAD"],
      },
      {
        text: "What is your build-versus-buy threshold for internal platform tooling?",
        personas: ["CTO", "CIO", "STAFF ENGINEER"],
      },
    ],
    owner: "Competitive Enablement",
    lastReviewed: "2026-05-12",
    ...partial,
  }
}

export const CATEGORIES: Category[] = [
  {
    slug: "ai-infrastructure",
    index: "01",
    name: "AGENTIC INFRA",
    subtitle: "LangChain, OpenRouter, direct-to-model",
    description:
      "Tooling and routing layers competing with the AI Gateway, AI SDK, and Vercel Agent.",
    marks: ["LC", "OR", "D2M"],
    tags: ["AI GATEWAY", "AI SDK", "WORKFLOW", "SANDBOX", "VERCEL AGENT"],
    descriptor: "The runtime layer for AI applications.",
    competitorList: "LANGCHAIN · OPENROUTER · DIRECT-TO-MODEL",
    surfaces: ["AI Gateway", "Sandbox", "Vercel Agent", "AI SDK", "Workflow"],
    personas: ["CTO", "HEAD OF AI", "STAFF ENGINEER", "AI/ML LEAD", "AI/ML ENGINEER", "DEVELOPER ADVOCATE"],
    competitors: [
      comp({
        slug: "langchain",
        name: "LangChain",
        what: "An orchestration framework and platform (LangSmith) for building LLM applications.",
        frame: "We standardized our AI stack on LangChain already.",
        threatens: ["AI SDK", "Vercel Agent", "Workflow"],
        winRate: "58%",
        completeness: 61,
        meta: { founded: "2022", hq: "San Francisco, CA", funding: "$35M", employees: "60+" },
        whereWeWin: [
          "AI SDK ships less abstraction and more control",
          "AI Gateway: one endpoint, every model, built-in failover",
          "Native to the framework you already deploy on",
        ],
        threatenSignals: [
          { surface: "AI SDK", signal: 5, note: "primary" },
          { surface: "Vercel Agent", signal: 4 },
          { surface: "Workflow", signal: 3 },
        ],
        surfaceBattle: [
          {
            surface: "AI SDK",
            theyWin: "Deepest ecosystem of integrations and the LangSmith tracing story teams already standardized on.",
            weWin: "A leaner, typed SDK with less abstraction and more control, native to the framework you deploy on.",
            note: "DON'T FIGHT THIS",
          },
          {
            surface: "VERCEL AGENT",
            theyWin: "Mature agent abstractions and a large library of prebuilt chains and tools.",
            weWin: "Agents that run on the same platform as the app, with no orchestration server to babysit.",
          },
          {
            surface: "WORKFLOW",
            theyWin: "LangGraph-style stateful graphs for complex multi-step orchestration.",
            weWin: "Durable, resumable workflows wired directly into deploys and observability.",
            contested: true,
          },
        ],
      }),
      comp({
        slug: "openrouter",
        name: "OpenRouter",
        what: "A unified API that routes requests across hundreds of models and providers.",
        frame: "OpenRouter already gives us one API for every model.",
        threatens: ["AI Gateway", "AI SDK"],
        winRate: "55%",
        completeness: 54,
        meta: { founded: "2023", hq: "Remote", funding: "Undisclosed", employees: "10+" },
        threatenSignals: [
          { surface: "AI Gateway", signal: 5, note: "primary" },
          { surface: "AI SDK", signal: 2 },
        ],
        surfaceBattle: [
          {
            surface: "AI GATEWAY",
            theyWin: "Huge model catalog and pay-as-you-go routing teams can adopt in minutes.",
            weWin: "One endpoint with built-in failover, budgets, and observability — and pooled, forecastable billing.",
            note: "DON'T FIGHT THIS",
          },
          {
            surface: "AI SDK",
            theyWin: "A thin client that's easy to drop into an existing app.",
            weWin: "A full typed toolkit for building AI apps, not just a routing call.",
          },
        ],
      }),
      comp({
        slug: "direct-to-model",
        name: "Direct-to-Model",
        what: "Calling OpenAI, Anthropic, and Google APIs directly with no routing or gateway layer.",
        frame: "We just call the model providers directly — why add a layer?",
        threatens: ["AI Gateway", "AI SDK"],
        winRate: "67%",
        completeness: 59,
        meta: { founded: "—", hq: "In-house", funding: "—", employees: "—" },
        disarm: "Direct calls work until a provider has an outage at 2pm on a launch day. AI Gateway gives you failover without a rewrite.",
        threatenSignals: [
          { surface: "AI Gateway", signal: 4, note: "primary" },
          { surface: "AI SDK", signal: 3 },
        ],
        surfaceBattle: [
          {
            surface: "AI GATEWAY",
            theyWin: "Zero added layers, zero new vendor — just the provider SDKs they already call.",
            weWin: "Failover, budgets, and one model-agnostic endpoint without a rewrite when a provider goes down.",
          },
          {
            surface: "AI SDK",
            theyWin: "Full control with no abstraction to learn.",
            weWin: "A typed toolkit that removes the boilerplate of juggling multiple provider SDKs by hand.",
          },
        ],
      }),
    ],
  },
  {
    slug: "ai-native-build",
    index: "02",
    name: "AI-NATIVE BUILD",
    subtitle: "Lovable, Bolt, Replit Agent",
    description:
      "Generative app builders competing with v0 for net-new application creation.",
    marks: ["LV", "BO", "RP"],
    tags: ["v0"],
    descriptor: "Prompt-to-app tools competing with v0.",
    competitorList: "LOVABLE · BOLT · REPLIT AGENT",
    surfaces: ["v0"],
    personas: [
      "CTO",
      "VP ENG",
      "VP PRODUCT",
      "HEAD OF AI",
      "ENG MANAGER",
      "IC ENGINEER",
      "FRONTEND DEV",
      "AI/ML ENGINEER",
      "DESIGNER",
      "DEVELOPER ADVOCATE",
    ],
    competitors: [
      comp({
        slug: "lovable",
        name: "Lovable",
        what: "An AI app builder that generates full-stack apps from prompts, popular with non-engineers.",
        frame: "Lovable lets our PMs ship without engineering.",
        threatens: ["v0"],
        winRate: "64%",
        completeness: 92,
        meta: { founded: "2023", hq: "Stockholm, SE", funding: "$653M", employees: "871" },
        whereWeWin: [
          "Production-grade Next.js, not a Vite SPA",
          "Real platform underneath — Fluid Compute, AI Gateway, BYOC",
          "Transparent pricing, no credit-drain debug loops",
        ],
        whereTheyWin: [
          "Full-stack scaffolding by default — Supabase built in",
          "Better for non-technical solo founders",
          "Fastest path from idea to a clickable prototype",
        ],
        callCard: {
          objections: [
            {
              say: "We already built it in Lovable.",
              counter: "What happens when it needs SEO or has to scale past the prototype?",
            },
            {
              say: "It was so fast to build.",
              counter: "v0 ships just as fast and outputs real Next.js, not a SPA that hits a ceiling.",
            },
            {
              say: "It's cheaper.",
              counter: "Until the credit debug loops and the re-platform cost. Ask them about month 6.",
            },
          ],
          landmine:
            "When you go to production, how are you handling SEO and scaling past the prototype architecture?",
          companyOverview: {
            targetMarket: "Non-technical founders & PMs building MVPs",
            notableMove: "$330M Series B (Dec 2025) funds an enterprise push upmarket into v0's space",
          },
          productOverview: {
            positioning: "Build software products by chatting — no engineers required.",
            ourEquivalent: "v0",
          },
          landmines: [
            "Ask how they'll handle SEO when the SPA can't render server-side.",
            "Bring up the month-6 re-platform cost before they're locked into React + Supabase.",
          ],
          discoveryQuestions: [
            "When you go to production, how will you handle SEO and server-side rendering?",
            "What's your plan when the app outgrows the Supabase-only stack?",
            "How predictable is spend once credit top-ups and separate AI runtime billing kick in?",
          ],
          pricingPunch: {
            free: "30 credits/mo reach a working prototype before sales — HIGH on-ramp threat.",
            freeThreat: "HIGH",
            enterprise:
              "Enterprise tier just shipped and is unproven; we win on transparency, SLA, and BYOC.",
          },
          killSheet: [
            { label: "PRICING MODEL", value: "Credit-based (opaque)" },
            { label: "BIGGEST GAP", value: "No SSR/SSG — SEO broken" },
            { label: "LOCK-IN", value: "React + Supabase only" },
            { label: "BEST FIT FOR THEM", value: "Solo non-tech founders" },
            { label: "WALK AWAY IF", value: "They have zero eng capacity to migrate" },
            { label: "OUR EQUIVALENT", value: "v0" },
          ],
        },
        dossier: {
          subtitle:
            "Swedish AI app builder. Vibe coding for non-technical founders. $400M ARR and the v0 prosumer wedge.",
          heroMeta: [
            { label: "FOUNDED", value: "2023" },
            { label: "HQ", value: "STOCKHOLM" },
            { label: "FUNDING", value: "$653M" },
            { label: "VALUATION", value: "$6.6B" },
          ],
          snapshot: [
            { label: "ARR", value: "$400M", sub: "Feb 2026 (Sacra est.)" },
            { label: "USERS", value: "~8M", sub: "Late 2025" },
            { label: "DAILY PROJECTS", value: "100K", sub: "Created per day" },
            { label: "HEADCOUNT", value: "871", sub: "March 2026" },
            { label: "LAST RAISE", value: "$330M", sub: "Series B, Dec 2025" },
            { label: "VALUATION", value: "$6.6B", sub: "16.5x ARR multiple" },
            { label: "CEO", value: "ANTON OSIKA", sub: "Co-founder" },
            { label: "GROWTH RATE", value: "4x YoY", sub: "$100M → $400M ARR" },
          ],
          frame: "We built our MVP in Lovable. Why would we move to Vercel?",
          threatenIntro:
            "Lovable competes against v0 directly. Single product surface, head-to-head on prompt-to-app code generation. They do not threaten Vercel's broader platform — Frontend Cloud, Fluid Compute, the AI stack, security — but they are eating the prosumer/founder segment of v0's potential market.",
          capabilities: {
            prose:
              "The core primitive is a natural-language prompt that generates a full React + TypeScript application. Default stack is React + Vite + Tailwind + Supabase. The output is a real codebase that syncs to GitHub from day one. Apps run on Lovable's hosting with custom domains on paid plans. Three editing modes: Chat (prompt the agent), Visual Edits (no-credit GUI for text, color, layout), and Manual Edit (direct code editing in-platform). Backend is locked to Supabase: Postgres, auth, real-time, file storage, edge functions. Code generation uses OpenAI and Anthropic models behind the scenes. Apps built on Lovable can embed their own AI features powered by Gemini 3 Flash as the default.",
            stats: [
              { label: "EXECUTION MODEL", value: "Cloud-hosted IDE" },
              { label: "RUNTIME", value: "React + Vite SPA" },
              { label: "BACKEND", value: "Supabase (locked)" },
              { label: "CODE EXPORT", value: "Yes (GitHub sync)" },
              { label: "PRICING MODEL", value: "Credit-based" },
              { label: "FREE TIER", value: "30 credits/month" },
              { label: "PRO TIER", value: "$25/mo, 100 credits" },
              { label: "CREDIT PER EDIT", value: "~0.5" },
              { label: "CREDIT PER FEATURE", value: "~1.0" },
              { label: "DEBUG LOOP COST", value: "10-50 credits" },
              { label: "CUSTOM DOMAINS", value: "Paid plans only" },
              { label: "BYOC", value: "No" },
            ],
          },
          limitations: [
            {
              status: "CONFIRMED",
              title: "SEO IS BROKEN BY DESIGN",
              body: "Lovable apps are React + Vite SPAs with client-side rendering only. Crawlers receive a near-empty HTML shell. Robots.txt and sitemap.xml are inaccessible at the root. No SSR or SSG support. Fine for SaaS dashboards. Deal-breaker for anything marketing-facing.",
            },
            {
              status: "CONFIRMED",
              title: "PRODUCTION RELIABILITY GAPS",
              body: "Field reports of Lovable-generated apps shipping with double-payment bugs, ghost bookings, and seat-count race conditions. The pattern: agent claims production-ready, demo works, production app has edge cases the agent never tested.",
            },
            {
              status: "CONFIRMED",
              title: "CREDIT OPACITY",
              body: "Users consistently complain credits drain unpredictably. Debug loops burn credits without producing fixes. A complex prompt can consume anywhere from 10 to 50 credits with no upfront visibility.",
            },
            {
              status: "CONFIRMED",
              title: "STACK LOCK-IN",
              body: "React + Supabase is the only stack. No Vue, Svelte, Next.js, or non-Supabase backends. Teams that need a different stack have to leave the platform.",
            },
            {
              status: "REPORTED",
              title: "SCALING WALL ABOVE MVP",
              body: "Multiple sources note that as projects pass MVP scale, data structure rigidity and tangled logic make refactoring hard. The agent struggles with established codebases above a certain complexity.",
            },
            {
              status: "CONFIRMED",
              title: "NOT YET PROFITABLE",
              body: "$400M ARR but margin negative per Sacra analysis. LLM inference costs are eating revenue. Vendor risk signal for enterprise prospects who care about long-term viability.",
            },
          ],
          forumSignal: {
            sentiment: {
              up: { label: "FOUNDERS / PROSUMERS", points: [38, 44, 50, 55, 61, 66, 70, 74, 78, 82, 86, 90] },
              down: { label: "PRODUCTION ENGINEERS", points: [70, 67, 63, 60, 55, 50, 46, 41, 37, 33, 29, 24] },
            },
            praise: {
              quote:
                "Working full-stack app with auth and a database in a few hours. Genuinely changes the calculus for founders validating ideas.",
              cite: "MULTIPLE INDEPENDENT REVIEWERS, DEV.TO + REDDIT",
            },
            complaint: {
              quote:
                "Fantastic for prototypes. Not a fit for projects with complex logic, sensitive data, or apps you'll need to maintain long term.",
              cite: "SUPERBLOCKS REVIEW, FEB 2026",
            },
            migration:
              "Users prototype on Lovable, then migrate to Cursor, Claude Code, or a hand-written Next.js + Vercel stack when they hit the scaling wall. This is the wedge.",
          },
          pricing: {
            plans: [
              {
                name: "FREE",
                price: "$0/mo",
                bullets: [
                  "30 credits/month max",
                  "5 daily credits",
                  "Public projects only",
                  "No custom domain",
                  "$25 Cloud + $1 AI bonus (through May 2026)",
                ],
                hiddenCost: "NONE (BUT LIMITED)",
              },
              {
                name: "PRO",
                price: "$25/mo",
                bullets: [
                  "100 credits + 150 max with bonus",
                  "Private projects",
                  "Custom domains",
                  "GitHub two-way sync",
                  "$15 per 50-credit top-up",
                ],
                hiddenCost: "TOP-UPS, RUNTIME",
              },
              {
                name: "BUSINESS",
                price: "$50/mo",
                bullets: [
                  "SSO authentication",
                  "Data opt-out from training",
                  "Priority support",
                  "$30 per 50-credit top-up (2x Pro rate)",
                  "Team collaboration",
                ],
                hiddenCost: "2X TOP-UP COST, CLOUD/AI BILLING",
              },
              {
                name: "ENTERPRISE",
                price: "Custom",
                bullets: [
                  "Group-based access controls",
                  "Custom integrations",
                  "Dedicated support",
                  "SLA contracts",
                  "Just-shipped, immature",
                ],
                hiddenCost: "UNKNOWN, NEW TIER",
              },
            ],
            callout:
              "Cloud and AI runtime costs for apps that use AI features are billed SEPARATELY from the subscription. The temporary $25 Cloud + $1 AI credit through May 2026 partially masks this. Expect cost shock when it ends.",
            onRamp: {
              offers: [
                "30 credits/month (5 per day) at no cost",
                "Full Chat, Visual Edit, and Manual code modes",
                "Real React + Supabase codebase with GitHub sync from day one",
                "Public projects only — no custom domain on free",
                "Temporary $25 Cloud + $1 AI bonus through May 2026",
              ],
              expansionRead:
                "Generous enough to build and demo a real full-stack app — auth, database, the works — before anyone talks to sales. A founder validates an idea, gets hooked on the speed, and arrives at the paid conversation already committed to the platform. This is textbook bottoms-up land-and-expand: they win the user long before we ever see the deal.",
              threat: "HIGH",
              threatNote:
                "Free tier reaches a working prototype with auth + DB before sales ever engages.",
            },
            enterprise: {
              vercelProduct: "Vercel Enterprise + v0",
              rows: [
                {
                  label: "PRICING MODEL",
                  them: "Credit-based, opaque",
                  us: "Seat + usage, published",
                  winner: "us",
                },
                {
                  label: "STARTING ENT PRICE",
                  them: "Custom / not public",
                  us: "Custom, published ranges",
                  winner: "us",
                },
                {
                  label: "PRICING TRANSPARENCY",
                  them: "Opaque — credits drain unpredictably",
                  us: "Public list pricing",
                  winner: "us",
                },
                {
                  label: "SEATS / USAGE",
                  them: "Credits per edit & feature",
                  us: "Seats + metered usage",
                  winner: "us",
                },
                {
                  label: "SUPPORT MODEL",
                  them: "Dedicated support (new, immature)",
                  us: "99.99% SLA, dedicated CSM",
                  winner: "us",
                },
                {
                  label: "DEPLOYMENT",
                  them: "Lovable-hosted only",
                  us: "Managed + BYOC",
                  winner: "us",
                },
                {
                  label: "HIDDEN COSTS",
                  them: "Cloud + AI runtime billed separately; top-ups",
                  us: "Usage overages, visible in dashboard",
                  winner: "us",
                },
                {
                  label: "CONTRACT FLEXIBILITY",
                  them: "Enterprise tier just shipped, terms unproven",
                  us: "Annual with flexible ramp",
                  winner: "us",
                },
              ],
              netRead:
                "Vercel wins the enterprise deal decisively: transparent pricing, a proven SLA, BYOC, and no separate runtime billing. Lovable's enterprise tier shipped recently and is unproven — the credit model that delights solo founders becomes a budgeting liability at company scale.",
              communityReported: true,
            },
          },
          marketPosition: {
            arr: [
              { date: "Jul 2025", value: "$100M", pct: 25 },
              { date: "Nov 2025", value: "$200M", pct: 50 },
              { date: "Jan 2026", value: "$300M", pct: 75 },
              { date: "Feb 2026", value: "$400M", pct: 100 },
            ],
            cards: [
              {
                title: "CATEGORY POSITION",
                body: "Category leader in \"vibe coding\" by ARR and growth rate. Faster ARR ramp than Cursor's 2024 trajectory.",
              },
              {
                title: "CUSTOMER BASE",
                body: "~8M users. 100K daily new projects. 5M daily visits to apps built on Lovable.",
              },
              {
                title: "STRATEGIC SHIFT",
                body: "Series B explicitly funds enterprise features, deeper integrations beyond Supabase, and US expansion. They want to move upmarket into Vercel's territory.",
              },
              {
                title: "VENDOR RISK",
                body: "16.5x ARR multiple at $6.6B valuation. Not yet profitable. Real talking point for enterprise prospects asking about long-term vendor viability.",
              },
            ],
          },
          whereTheyWin: [
            {
              title: "FULL-STACK BY DEFAULT",
              body: "Lovable ships with Supabase auth, database, and storage configured from the first prompt. v0 leans frontend; users have to add the backend layer themselves.",
            },
            {
              title: "NON-TECHNICAL UX",
              body: "Visual Edit mode lets non-devs make changes without consuming credits or touching code. v0's editing model assumes a developer in the loop.",
            },
            {
              title: "BUILT-IN HOSTING AS ONE STEP",
              body: "Lovable apps deploy to Lovable hosting as part of the flow. v0 output deploys to Vercel, which is technically a second step (lower friction for the non-technical user we're competing for).",
            },
            {
              title: "STRONGER BACKEND STORY FOR GREENFIELD",
              body: "For users who don't already have an infrastructure choice, the default Supabase backend is a complete answer. v0 expects the user to bring or pick a backend.",
            },
          ],
          whereWeWin: [
            {
              title: "PRODUCTION-GRADE CODEBASE",
              body: "v0 outputs real Next.js code with SSR, SSG, and ISR available. Lovable's Vite SPA architecture has architectural ceilings on SEO, performance, and scale. This is the load-bearing technical win.",
            },
            {
              title: "PLATFORM DEPTH",
              body: "v0 integrates with the broader Vercel platform: Fluid Compute, AI Gateway, Observability, BYOC. Lovable is a closed ecosystem with Supabase as the only backend choice.",
            },
            {
              title: "HONEST PRICING",
              body: "Vercel charges for hosting and usage transparently. Lovable's credit-based model is opaque, and debug loops compound the problem.",
            },
            {
              title: "ENTERPRISE READINESS",
              body: "Vercel's SOC 2, dedicated support, BYOC, and custom contracts are years ahead of Lovable's just-shipped enterprise tier.",
            },
            {
              title: "PORTABILITY THAT ACTUALLY WORKS",
              body: "Both platforms sync to GitHub, but a v0-generated Next.js project scales without architectural rewrite. A Lovable-generated SPA hits a ceiling that requires re-platforming, not refactoring.",
            },
          ],
          ties: "Both products produce a working first demo in minutes. Both sync code to GitHub with no proprietary lock-in. Both use frontier AI models for code generation (OpenAI + Anthropic on the agent side). Refusing to name the ties is sales theater. Naming them is what makes the rest of the card credible.",
          disarm:
            "Lovable is the right call if you're shipping a weekend prototype that doesn't need to survive the next traffic spike. The moment that app crosses into production, the SPA architecture becomes the ceiling. v0 + Vercel gives you the same speed-to-first-demo and a real Next.js codebase underneath it.",
          disqualifiers: [
            "Solo non-technical founder with no engineering team and no plan to hire one. Lovable's all-in-one experience is the better fit.",
            "Internal tools where SEO is irrelevant, traffic is bounded, and Supabase is the preferred backend.",
            "Primary need is conversational app-building for stakeholder demos, not production deployment.",
            "Prospect already has hundreds of Lovable apps in production and zero engineering capacity to migrate. Switching cost is real even if the technical case is strong.",
          ],
          questions: [
            {
              text: "How is the Lovable app handling SEO and indexing? Are you using it for marketing pages or only internal/dashboard surfaces?",
              teams: ["FRONTEND", "LEADERSHIP"],
            },
            {
              text: "What's your monthly credit spend looking like compared to what you forecast at signup?",
              teams: ["LEADERSHIP", "DEVOPS"],
            },
            {
              text: "How are you handling the Supabase backend constraints? Is it the right choice for your data model long-term?",
              teams: ["BACKEND", "PLATFORM"],
            },
            {
              text: "When you've hit production bugs, how has the agent's debug loop affected your time and credit budget?",
              teams: ["FRONTEND", "BACKEND", "AI/ML"],
            },
            {
              text: "What's your migration plan if you outgrow Lovable's architecture? Have you priced the cost of re-platforming?",
              teams: ["LEADERSHIP", "PLATFORM"],
            },
            {
              text: "Who on your team is responsible for the Lovable apps in production? What happens when that person leaves?",
              teams: ["LEADERSHIP", "DEVOPS"],
            },
          ],
          sources: [
            {
              group: "VENDOR DOCS",
              links: ["docs.lovable.dev/integrations/ai", "lovable.dev/guides/best-ai-app-builders"],
            },
            {
              group: "FUNDING / COMPANY",
              links: [
                "tracxn.com/d/companies/lovable",
                "sacra.com/c/lovable",
                "techcrunch.com (Series B coverage)",
                "vestbee.com (Series B coverage)",
                "aifundingtracker.com",
              ],
            },
            {
              group: "FORUMS / COMMUNITY",
              links: [
                "dev.to \"Production-Ready? Really??\"",
                "dev.to credit-cost analysis",
                "dev.to SEO alternative analysis",
                "Studocu architecture critique",
              ],
            },
            {
              group: "COMPARISON POSTS",
              links: [
                "superblocks.com/blog/lovable-dev-review",
                "weavai.app review",
                "flowith.io pricing breakdown",
                "banani.co hidden-cost analysis",
                "costbench.com pricing",
              ],
            },
            {
              group: "NEWS / ANALYST",
              links: ["techfundingnews.com $6.6B coverage", "getpanto.ai statistics"],
            },
          ],
          cardMeta: [
            { label: "CARD CONFIDENCE", value: "HIGH" },
            {
              label: "CONFIDENCE BASIS",
              value: "14 sources, recent forum signal, funding data within 90 days",
            },
            { label: "LAST UPDATED", value: "2026-05-28" },
            { label: "CARD AUTHOR", value: "Claude + De'Anna Green" },
            { label: "TECHNICAL REVIEWER", value: "Miguel Caballero (flagged sections 5, 9)" },
            { label: "VERCEL PRODUCT", value: "v0" },
          ],
        },
      }),
      comp({
        slug: "bolt",
        name: "Bolt (StackBlitz)",
        what: "An in-browser AI dev environment that builds and runs full-stack apps via WebContainers.",
        frame: "Bolt runs everything in the browser instantly.",
        threatens: ["v0"],
        winRate: "62%",
        completeness: 57,
        meta: { founded: "2017", hq: "San Francisco, CA", funding: "$83M", employees: "40+" },
      }),
      comp({
        slug: "replit-agent",
        name: "Replit Agent",
        what: "An autonomous coding agent inside Replit's cloud IDE that builds and deploys apps.",
        frame: "Replit Agent codes and hosts it all in one place.",
        threatens: ["v0"],
        winRate: "60%",
        completeness: 53,
        meta: { founded: "2016", hq: "San Francisco, CA", funding: "$220M", employees: "100+" },
      }),
    ],
  },
  {
    slug: "cdn-incumbents",
    index: "03",
    name: "CDN INCUMBENTS",
    subtitle: "Cloudflare, Akamai, Fastly",
    description:
      "Edge and delivery giants positioning down-stack into application hosting.",
    marks: ["CF", "AK", "FY"],
    tags: ["CONTENT DELIVERY", "BOT MANAGEMENT", "BotID", "WEB APPLICATION FIREWALL", "PLATFORM SECURITY"],
    descriptor: "Where bytes get delivered today.",
    competitorList: "CLOUDFLARE · AKAMAI · FASTLY",
    surfaces: ["Content Delivery", "Bot Management", "BotID", "Web Application Firewall", "Platform Security"],
    personas: ["CTO", "CIO", "CISO", "PLATFORM LEAD", "SECURITY LEAD", "FRONTEND DEV"],
    competitors: [
      comp({
        slug: "cloudflare",
        name: "Cloudflare",
        what: "An edge network and security company expanding into full-stack app hosting with Workers and Pages.",
        frame: "We already run everything through Cloudflare. Why would we add Vercel on top?",
        threatens: [
          "Content Delivery",
          "Bot Management",
          "Web Application Firewall",
          "Platform Security",
          "Fluid Compute",
          "BotID",
          "AI Gateway",
          "Sandbox",
        ],
        winRate: "68%",
        completeness: 96,
        signalStrength: 5,
        meta: { founded: "2009", hq: "San Francisco, CA", funding: "Public (NET)", employees: "3,700+" },
        whereTheyWin: [
          "Unlimited free bandwidth + larger network (330+ cities)",
          "Deepest security suite in the category",
          "Workers KV and durable objects story",
        ],
        theirProof: "\"Our network sits in front of 20% of the web.\"",
        whereWeWin: [
          "Owns Next.js — ISR, revalidation, framework-defined infra",
          "Runtime flexibility (Node/Python/Go), not JS/Wasm only",
          "Transparent pricing — published rate card, one prepaid pool, no amendment to add products",
        ],
        ourProof: "Enterprises cite 3x faster feature velocity after moving frontend off Workers.",
        disarm: "Keep Cloudflare for what it's great at — DNS and DDoS. Let Vercel own the application layer where DX drives revenue.",
        disqualifiers: [
          "Pure security/DNS use case with no app workloads",
          "Team has deep Workers investment and no Next.js",
        ],
        multiSurface: [
          {
            competitorProduct: "Cloudflare CDN",
            surface: "Content Delivery",
            signal: 5,
            note: "PRIMARY",
            matchup:
              "Cloudflare's anycast edge fronts ~20% of the web on unlimited, cheap bandwidth. Vercel delivers the same content framework-aware, with the build pipeline and previews attached.",
            theyWin: [
              "Unlimited bandwidth across 330+ cities — at very high traffic on simple static delivery the economics are hard to beat.",
              "Raw cache footprint and a network teams already trust for DNS and DDoS.",
            ],
            weWin: [
              "Framework-defined delivery: ISR, on-demand revalidation, and image optimization work out of the box, not hand-built.",
              "The CDN is wired to the same Git-push pipeline, preview URLs, and rollbacks — delivery isn't a separate product to wire up.",
            ],
            disarm:
              "Keep Cloudflare on the zone for DNS and DDoS. Let Vercel own the application layer, where delivery is tied to the framework and the deploy pipeline.",
            questions: [
              "Are you serving framework features like ISR and revalidation, or just static assets through the CDN?",
              "How much of your bandwidth is simple static delivery versus dynamic, personalized responses?",
            ],
          },
          {
            competitorProduct: "Cloudflare Bot Management",
            surface: "Bot Management",
            signal: 5,
            matchup:
              "Bot Management is Cloudflare's home turf — ML-driven scoring across the largest edge network in the category. Vercel counters on transparency and per-request pricing, not depth.",
            theyWin: [
              "The deepest bot-scoring dataset in the category, trained on traffic to a fifth of the web.",
              "Mature managed challenges, ML scoring, and integration with the rest of the security suite.",
            ],
            weWin: [
              "Published, per-request pricing — BotID at $0.001/request on a public rate card, not an opaque bundle.",
              "No amendment to turn it on: it pools into the same prepaid balance as the rest of Vercel.",
            ],
            disarm:
              "Don't fight the ML depth head-on. Win on the contract: Bot Management is 20-35% of their bundle and negotiated; ours is a published line item.",
            questions: [
              "Do you know the itemized cost of Bot Management versus the rest of the Cloudflare bundle?",
              "When bot traffic spikes, does your cost spike predictably or land in a contract amendment?",
            ],
          },
          {
            competitorProduct: "Cloudflare WAF",
            surface: "Web Application Firewall",
            signal: 5,
            matchup:
              "Cloudflare's managed WAF with OWASP and custom rules sits at the edge in front of the app. Vercel's Firewall is framework-aware and priced per inspected request.",
            theyWin: [
              "Mature managed rulesets, custom rules, and a console security teams already operate.",
              "Runs on the same network as DDoS and bot mitigation — one place to reason about edge security.",
            ],
            weWin: [
              "Firewall rules are framework- and deployment-aware — they version with the app, not a separate console.",
              "Published pricing: Firewall OWASP at $0.80/1M inspected requests, no negotiated bundle.",
            ],
            disarm:
              "If the WAF is purely fronting their network, that's their turf. The moment the app lives on Vercel, the firewall should live with the deployment that ships it.",
            questions: [
              "Are your WAF rules tied to application logic, or generic edge rules?",
              "How often do firewall rule changes lag behind app deploys today?",
            ],
          },
          {
            competitorProduct: "Cloudflare DDoS / Magic Transit",
            surface: "Platform Security",
            signal: 5,
            matchup:
              "Network-layer DDoS absorption is Cloudflare at its strongest — capacity no application platform should try to match. Vercel's posture is to coexist here, not compete.",
            theyWin: [
              "Massive network-layer DDoS absorption and Magic Transit — genuinely best-in-class.",
              "Decades of edge security operations and threat intelligence.",
            ],
            weWin: [
              "Vercel's platform security defends the application surface — L7 DDoS, attack challenge, and deployment isolation — without claiming to replace network-layer scrubbing.",
              "Transparent, poolable pricing for the security features that do live with the app.",
            ],
            disarm:
              "Keep Cloudflare in front for network DDoS. That's not the fight. The fight is the application layer behind it.",
            questions: [
              "Is the requirement network-layer scrubbing, or application-layer protection for the app itself?",
              "Would you keep Cloudflare on the zone and run the app on Vercel behind it?",
            ],
          },
          {
            competitorProduct: "Cloudflare Workers",
            surface: "Fluid Compute",
            signal: 4,
            matchup:
              "Workers run JS/Wasm in V8 isolates with near-zero cold starts across 330+ cities. Vercel's Fluid Compute runs Node, Python, and Go natively and owns the Next.js feature set.",
            theyWin: [
              "Near-zero cold starts and a huge edge footprint for latency-sensitive, lightweight compute.",
              "Cloudflare-native primitives — R2 with zero egress, D1, KV, Durable Objects, Queues — that compound once you adopt them.",
            ],
            weWin: [
              "Runtime flexibility: Node, Python, and Go run natively on published rates ($0.128/CPU-hr, $0.60/1M invocations) — not JS/Wasm only.",
              "Owns Next.js — ISR, on-demand revalidation, and framework-defined infrastructure work without rebuilding them by hand on Workers.",
            ],
            disarm:
              "Teams that build their app layer on Workers end up fighting the runtime and rebuilding Next.js features by hand. Run the app where the framework lives.",
            questions: [
              "How's the Next.js experience on Workers — are you rebuilding ISR or revalidation by hand?",
              "Are you locked into D1 and Durable Objects, and how hard would unwinding that be?",
            ],
          },
          {
            competitorProduct: "Cloudflare Turnstile",
            surface: "BotID",
            signal: 4,
            matchup:
              "Turnstile is a free, invisible CAPTCHA alternative bundled with Cloudflare. Vercel's BotID is a priced, deeper signal that ties verification to the deployment.",
            theyWin: [
              "Free and bundled — zero incremental cost if you're already on Cloudflare.",
              "Privacy-first, invisible challenge that's easy to drop in.",
            ],
            weWin: [
              "BotID is a deeper, deployment-aware signal, not just a challenge widget — it feeds the same firewall and bot tooling.",
              "Transparent $0.001/request pricing that pools with the rest of Vercel spend.",
            ],
            disarm:
              "Turnstile is free because it's a funnel into the bundle. BotID is a real signal priced on a public rate card — different tool, different depth.",
            questions: [
              "Is a challenge widget enough, or do you need a verification signal wired into your firewall?",
              "Are you treating bot defense as a checkbox or as a tunable, per-request control?",
            ],
          },
          {
            competitorProduct: "Cloudflare AI Gateway",
            surface: "AI Gateway",
            signal: 3,
            note: "RISING",
            matchup:
              "Cloudflare's AI Gateway proxies, caches, and observes model requests at the edge, bundled with the network. Vercel's AI Gateway is one endpoint with failover, budgets, and observability built for the app.",
            theyWin: [
              "Bundled with Cloudflare — 'it's already there' if you run on their edge.",
              "Edge caching and rate-limiting on the same network as the rest of your traffic.",
            ],
            weWin: [
              "One endpoint for every model with built-in failover, spend budgets, and first-class observability.",
              "Wired into the AI SDK and the app's deploy pipeline, not a standalone edge proxy.",
            ],
            disarm:
              "If the gateway is just caching at the edge, fine. If you're routing across models with budgets and failover, that belongs with the app and the SDK that calls it.",
            questions: [
              "Are you evaluating Cloudflare's agentic stack deliberately, or just using what's bundled?",
              "Do you need cross-model failover and budgets, or only edge caching?",
            ],
          },
          {
            competitorProduct: "Cloudflare Sandboxes",
            surface: "Sandbox",
            signal: 3,
            note: "RISING",
            matchup:
              "Cloudflare's container-based sandboxes run code at the edge, a newer surface for them. Vercel's Sandbox is a managed, per-second-priced isolated runtime built for agentic workloads.",
            theyWin: [
              "Sits on the existing Cloudflare edge — convenient if you're already committed to the network.",
              "Container model familiar to teams already building on Workers primitives.",
            ],
            weWin: [
              "Managed Sandbox with published per-CPU-hour pricing ($0.128/CPU-hr + $0.08/GB-hr storage) — forecastable, no infra to operate.",
              "Built for agentic and ephemeral-execution workloads alongside the rest of the AI Cloud.",
            ],
            disarm:
              "This surface is new for both sides. Win it on transparent pricing and a managed runtime, not on whose edge it runs on.",
            questions: [
              "Is sandboxed execution a roadmap item or in production today?",
              "Do you want to operate the container infra, or consume it on a published rate card?",
            ],
          },
        ],
        callCard: {
          companyOverview: {
            targetMarket: "Enterprises, security teams, high-traffic apps",
            notableMove: "Public (NYSE:NET), ~$90B cap, $640M/qtr, +34% YoY",
          },
          productOverview: {
            whatItIs:
              "One global network that delivers, secures, and now runs your app — CDN, Workers compute, full security suite, and a new agentic stack.",
            positioning: "The connectivity cloud. One network for everything.",
            ourEquivalent: "Content Delivery, Fluid Compute, Security suite, AI Gateway, Sandbox",
          },
          landmines: [
            "Ask what happens to the Next.js feature set on Workers — ISR and revalidation don't come along.",
            "Surface the contract question early: does adding a product mean amending the agreement?",
            "Plant the runtime limit: V8 isolates mean no native Node, no Express, Python/Go must compile to Wasm.",
          ],
          discoveryQuestions: [
            "Which Cloudflare products are you actually on — just CDN and security, or Workers and the primitives too?",
            "How's the Next.js experience? Rebuilding ISR by hand?",
            "Do you know the itemized cost of Bot Management vs the rest of the bundle?",
          ],
          objections: [
            {
              say: "We already run everything through Cloudflare",
              counter:
                "On the network, great — keep it. The question is whether your app layer should fight the Workers runtime or ship on the one that owns Next.js.",
            },
            {
              say: "Cloudflare is cheaper / unlimited bandwidth",
              counter:
                "On raw delivery, true. At the app layer you're rebuilding framework features by hand and locking into D1 and Durable Objects. Different cost, just hidden.",
            },
            {
              say: "Their security suite is deeper",
              counter:
                "It is. But it's an opaque bundle — Bot Management alone is 20-35% of contract value. Vercel publishes the rate card: BotID at $0.001/request.",
            },
          ],
          pricingPunch: {
            free: "Unlimited bandwidth/requests/sites — teams run production free, forever, never talk to sales.",
            freeThreat: "HIGH",
            enterprise:
              "Opaque bundle, ~$3K/mo+, amend to add products. vs Vercel: published per-unit rate card, one prepaid balance. Transparent and poolable beats opaque and locked.",
          },
        },
        dossier: {
          subtitle:
            "The network that wants to run your app too. $640M/qtr, 330+ cities, and the only competitor that hits Vercel on every surface at once.",
          heroMeta: [
            { label: "FOUNDED", value: "2009" },
            { label: "HQ", value: "SAN FRANCISCO" },
            { label: "PUBLIC", value: "NYSE: NET" },
            { label: "MKT CAP", value: "~$90B" },
          ],
          snapshot: [
            { label: "Q1 REVENUE", value: "$640M", sub: "+34% YoY" },
            { label: "MARKET CAP", value: "~$90B", sub: "NYSE: NET" },
            { label: "PAYING CUSTOMERS", value: "332K+", sub: "End 2025" },
            { label: "$100K+ CUSTOMERS", value: "4,416", sub: "+73% in $1M deals" },
            { label: "FY26 GUIDANCE", value: "$2.79B", sub: "28-29% growth" },
            { label: "GROSS MARGIN", value: "72.8%", sub: "Down from 77.1%" },
            { label: "NETWORK", value: "330+ cities", sub: "~50ms from 95% of web" },
            { label: "CEO", value: "MATTHEW PRINCE", sub: "Co-founder" },
          ],
          frame: "We already run everything through Cloudflare. Why would we add Vercel on top?",
          threatenIntro:
            "Cloudflare is the only competitor that threatens Vercel across delivery, compute, security, AND the agentic stack at once. It's not a point product. It's a full-network platform moving up-stack into Vercel's territory. Security is its stronghold; the agentic surfaces are where the fight is just starting.",
          threatenSignals: [
            { surface: "Content Delivery", signal: 5, note: "primary" },
            { surface: "Bot Management", signal: 5 },
            { surface: "Web Application Firewall", signal: 5 },
            { surface: "Platform Security", signal: 5 },
            { surface: "Fluid Compute", signal: 4 },
            { surface: "BotID", signal: 4 },
            { surface: "AI Gateway", signal: 3, note: "rising" },
            { surface: "Sandbox", signal: 3, note: "rising" },
          ],
          capabilities: {
            prose:
              "Cloudflare runs every product on one global Anycast network. Pages handles static and full-stack hosting with Git-push deploys and preview URLs. Workers runs compute inside V8 isolates across 330+ cities with sub-5ms cold starts, backed by Cloudflare-native primitives: R2 object storage with zero egress fees, D1 SQLite at the edge, KV, Durable Objects, and Queues. The security suite (WAF, Bot Management, rate limiting, API Shield, DDoS, Turnstile) is where Cloudflare earns most of its enterprise revenue. The 2026 agentic push added Workers AI for inference, AI Gateway for model routing, and a Sandbox SDK that reached GA in April 2026 offering isolated Linux containers callable from Workers.",
            stats: [
              { label: "NETWORK", value: "330+ cities" },
              { label: "RUNTIME", value: "V8 isolates (JS/Wasm only)" },
              { label: "COLD START", value: "Sub-5ms" },
              { label: "WORKERS PRICE", value: "~$0.30/M requests" },
              { label: "STORAGE", value: "R2 (zero egress), D1, KV" },
              { label: "FREE BANDWIDTH", value: "Unlimited" },
              { label: "PAGES BUILDS", value: "500/mo, 1 concurrent" },
              { label: "NODE.JS", value: "No (Wasm only)" },
              { label: "NEXT.JS DEPTH", value: "Second-class" },
              { label: "ENT PRICING", value: "Opaque bundle" },
            ],
          },
          limitations: [
            {
              status: "CONFIRMED",
              title: "NO NATIVE NODE.JS",
              body: "V8 isolates run JS/TS and Wasm only. Incompatible with Express. Python/Go must compile to Wasm or move to Vercel.",
            },
            {
              status: "CONFIRMED",
              title: "DX LAGS VERCEL",
              body: "Wrangler CLI and Pages dashboard are functional but less polished. Vercel's CI/CD is best-in-class; Cloudflare trails on analytics depth.",
            },
            {
              status: "CONFIRMED",
              title: "NEXT.JS IS SECOND-CLASS",
              body: "ISR and on-demand revalidation rely on Vercel-specific infra. Deploy to Cloudflare and you lose capabilities. They don't own the framework.",
            },
            {
              status: "CONFIRMED",
              title: "VENDOR LOCK-IN TO CF PRIMITIVES",
              body: "Building on D1, KV, R2, and Durable Objects locks you in as hard as ISR locks you to Vercel.",
            },
            {
              status: "CONFIRMED",
              title: "OPAQUE BUNDLE PRICING",
              body: "No public enterprise rate card. Bot Management alone is 20-35% of contract value. Adding products means amending the contract.",
            },
            {
              status: "REPORTED",
              title: "MARGIN COMPRESSION",
              body: "Gross margin fell from 77.1% to 72.8% YoY as AI compute costs rise.",
            },
          ],
          forumSignal: {
            sentiment: {
              up: {
                label: "THE 'CLOUDFLARE GREW UP' NARRATIVE — STEADILY POSITIVE SINCE 2022",
                points: [40, 44, 47, 51, 55, 58, 62, 66, 69, 73, 77, 81],
              },
              down: {
                label: "RUNTIME / NODE FRICTION",
                points: [54, 52, 51, 49, 48, 46, 45, 43, 42, 41, 39, 38],
              },
            },
            praise: {
              quote: "Unlimited bandwidth, no surprise bills. Scales forever.",
              cite: "MULTIPLE 2026 COMPARISON REVIEWS",
            },
            complaint: {
              quote:
                "The V8 runtime blocks Node libraries and forces refactors. Vercel is worth the premium for DX.",
              cite: "DEV COMMUNITY + STACKSHARE",
            },
            migration:
              "Migration runs BOTH ways. Teams leave Vercel for Cloudflare on cost and bandwidth at scale. Teams choose Vercel for Next.js depth and DX at the start. The tension is the 'first 6 months' problem: Vercel is optimized for the start of a project, Cloudflare for the scale that comes after.",
          },
          pricing: {
            plans: [
              {
                name: "FREE",
                price: "$0/mo",
                bullets: [
                  "Unlimited bandwidth",
                  "Unlimited requests",
                  "Unlimited sites & seats",
                  "Commercial use allowed",
                  "100K Workers requests/day, 500 builds/mo",
                ],
                hiddenCost: "NONE (STRUCTURAL LOCK-IN)",
              },
              {
                name: "WORKERS PAID",
                price: "$5/mo",
                bullets: [
                  "10M Workers requests included",
                  "~$0.30/M requests after",
                  "R2 with zero egress fees",
                  "D1, KV, Durable Objects, Queues",
                  "Higher build concurrency",
                ],
                hiddenCost: "CF PRIMITIVE LOCK-IN",
              },
              {
                name: "BUSINESS",
                price: "$200/mo",
                bullets: [
                  "Advanced WAF + rate limiting",
                  "Bot management add-on",
                  "Higher security limits",
                  "Priority support",
                  "Per-product add-on pricing",
                ],
                hiddenCost: "SECURITY ADD-ONS STACK",
              },
              {
                name: "ENTERPRISE",
                price: "Custom",
                bullets: [
                  "Bundled annual commitment",
                  "Bot Management 20-35% of contract",
                  "No public rate card",
                  "330+ city network SLA",
                  "Add products via amendment",
                ],
                hiddenCost: "OPAQUE BUNDLE, AMENDMENTS",
              },
            ],
            callout:
              "Cloudflare's enterprise pricing is an opaque bundle, Bot Management alone running 20-35% of contract value. Vercel publishes a per-unit rate card and pools all spend into one prepaid balance. Transparent and poolable versus opaque and locked.",
            onRamp: {
              offers: [
                "Unlimited bandwidth, requests, and sites at no cost",
                "Unlimited seats with commercial use allowed",
                "100K Workers requests/day on the free plan",
                "500 builds/mo on Pages",
                "Full Workers + Pages + security entry on free",
              ],
              expansionRead:
                "One of the most dangerous free tiers in the entire set. A team can run real production traffic free, forever, without talking to sales, because unlimited bandwidth removes the cost-surprise that pushes teams onto paid plans elsewhere. By the time Vercel enters, they're often already on Cloudflare primitives and the switching cost is structural.",
              threat: "HIGH",
              threatNote:
                "Unlimited free bandwidth lets teams run production traffic forever without ever reaching a sales conversation.",
            },
            enterprise: {
              vercelProduct: "Vercel Enterprise",
              rows: [
                {
                  label: "STARTING ENT PRICE",
                  them: "~$3,000/mo+ custom",
                  us: "Commitment-based, usage drawn",
                  winner: "wash",
                },
                {
                  label: "NETWORK",
                  them: "330+ cities",
                  us: "Smaller edge",
                  winner: "them",
                },
                {
                  label: "FRAMEWORK DEPTH",
                  them: "Next.js 2nd-class",
                  us: "Owns Next.js",
                  winner: "us",
                },
                {
                  label: "DEV EXPERIENCE",
                  them: "Less polished",
                  us: "Best-in-class",
                  winner: "us",
                },
                {
                  label: "SECURITY SUITE",
                  them: "Full WAF / Bot / DDoS",
                  us: "Narrower but published per-unit",
                  winner: "them",
                },
                {
                  label: "RUNTIME",
                  them: "JS / Wasm only",
                  us: "Node / Python / Go",
                  winner: "us",
                },
                {
                  label: "BANDWIDTH AT SCALE",
                  them: "Unlimited / cheap",
                  us: "Metered",
                  winner: "them",
                },
              ],
              netRead:
                "Cloudflare wins cost-driven, security-led, or network-committed buyers. Vercel wins Next.js-centric, DX-driven, runtime-flexible buyers, and anyone who wants forecastable pricing. They often coexist: Cloudflare on the zone for security and DNS, Vercel for the frontend app.",
              communityReported: false,
            },
          },
          marketPosition: {
            arr: [
              { date: "Q1 2025", value: "$479M", pct: 75 },
              { date: "Q4 2025", value: "$614M", pct: 96 },
              { date: "Q1 2026", value: "$640M", pct: 100 },
            ],
            cards: [
              {
                title: "CATEGORY POSITION",
                body: "Dominant incumbent moving up-stack. Owns delivery and security; now pushing into compute and the agentic layer that is Vercel's core pitch.",
              },
              {
                title: "CUSTOMER BASE",
                body: "332K+ paying customers, 4,416 spending over $100K/year. Enterprise expansion is accelerating, with $1M deals up 73%.",
              },
              {
                title: "STRATEGIC INTENT",
                body: "Racing to own build + deploy + run agents on one network — a direct collision with Vercel's platform pitch, not just the CDN layer.",
              },
              {
                title: "FORRESTER",
                body: "Named a Leader in the 2026 Wave for Edge Development Platforms. Analyst validation reinforces the up-stack move.",
              },
            ],
          },
          whereTheyWin: [
            {
              title: "BANDWIDTH & NETWORK SIZE",
              body: "Unlimited, cheap bandwidth across 330+ cities. At very high traffic on simple delivery, Cloudflare's economics are hard to beat.",
            },
            {
              title: "SECURITY SUITE DEPTH",
              body: "The deepest WAF, Bot Management, and DDoS stack in the category. This is Cloudflare's home turf — don't fight it head-on.",
            },
            {
              title: "COLD-START SPEED",
              body: "V8 isolates give sub-5ms cold starts at a low price per request, attractive to latency- and cost-sensitive compute buyers.",
            },
            {
              title: "INTEGRATED NETWORK FOR AGENTS",
              body: "Workers AI, AI Gateway, and the GA Sandbox SDK all run on one network, a real advantage for the integrated agentic story.",
            },
          ],
          whereWeWin: [
            {
              title: "FRAMEWORK DEPTH",
              body: "Vercel owns Next.js. ISR, on-demand revalidation, and framework-defined infrastructure work out of the box. On Cloudflare you rebuild them by hand.",
            },
            {
              title: "RUNTIME FLEXIBILITY",
              body: "Node, Python, and Go run natively on Fluid Compute at published rates ($0.128/CPU-hr, $0.60/1M invocations). Cloudflare is JS/Wasm only.",
            },
            {
              title: "PRICE TRANSPARENCY",
              body: "BotID at $0.001/req and Firewall OWASP at $0.80/1M inspected sit on a public rate card. Cloudflare bundles security into an opaque negotiated contract.",
            },
            {
              title: "DEVELOPER EXPERIENCE",
              body: "Best-in-class CI/CD, preview deployments, and analytics. Cloudflare's Wrangler and Pages dashboard are functional but trail on polish.",
            },
          ],
          surfaceBattle: [
            {
              surface: "CONTENT DELIVERY",
              theyWin: "Bandwidth cost and network size — unlimited bandwidth across 330+ cities.",
              weWin: "Next.js depth, DX, and framework-defined infrastructure that delivery alone can't match.",
            },
            {
              surface: "FLUID COMPUTE",
              theyWin: "Cold-start speed and price per request on V8 isolates.",
              weWin: "Runtime flexibility (Node / Python / Go) plus published rates: $0.128/CPU-hr, $0.60/1M invocations.",
            },
            {
              surface: "SECURITY",
              theyWin: "Suite depth — the deepest WAF, Bot, and DDoS stack in the category.",
              weWin: "Price transparency: BotID $0.001/req, Firewall OWASP $0.80/1M inspected on a public rate card vs Cloudflare's bundle.",
              note: "DON'T FIGHT THIS",
            },
            {
              surface: "AGENTIC STACK",
              theyWin: "An integrated network — Workers AI, AI Gateway, and Sandbox all on one fabric.",
              weWin: "The AI SDK, the app-layer agent story, and published Sandbox pricing ($0.128/CPU-hr, $0.0006/1K creations).",
              note: "THE SURFACE TO WATCH",
              contested: true,
            },
          ],
          ties: "Both run global edge networks with Git-push deploys and preview URLs. Both have real vendor lock-in, just different shapes (CF primitives vs Vercel framework features). Both are betting hard on the agentic stack. Naming the ties is what makes the rest credible.",
          disarm:
            "Cloudflare runs the network. Vercel ships the product. The teams that try to build their application layer on Workers end up fighting the runtime, rebuilding Next.js features by hand, and locking into D1 and Durable Objects just as hard as they'd ever lock into Vercel. And on the contract: Cloudflare makes you negotiate an opaque bundle and amend it every time you add a product. Vercel publishes the rate card and pools everything into one prepaid balance. The question isn't Cloudflare or Vercel on the network. It's whether your engineers should spend the next year rebuilding the framework layer Cloudflare doesn't own, on a bill you can't forecast, or ship on the platform that owns the framework and the rate card.",
          disqualifiers: [
            "Stack already fully Cloudflare-native with no Next.js footprint — switching cost is structural.",
            "Deal is purely CDN / DDoS / bot management with no app layer — Cloudflare's home turf.",
            "Extremely cost-sensitive at very high bandwidth on simple static delivery — Cloudflare's unlimited-bandwidth economics are unbeatable.",
            "Buyer is a security team, not engineering — the conversation is WAF and Bot Management, where Vercel doesn't lead.",
          ],
          questions: [
            {
              text: "Which Cloudflare products are you actually using — just CDN and security, or building on Workers and the primitives too?",
              teams: ["BACKEND", "PLATFORM"],
            },
            {
              text: "How's the Next.js experience on Cloudflare? Rebuilding ISR or revalidation by hand?",
              teams: ["FRONTEND"],
            },
            {
              text: "Has the V8 runtime / Node incompatibility forced any refactors?",
              teams: ["BACKEND", "PLATFORM"],
            },
            {
              text: "How locked in do you feel to D1, KV, and Durable Objects? What would it take to move off?",
              teams: ["PLATFORM", "LEADERSHIP"],
            },
            {
              text: "Do you know the itemized cost of Bot Management vs the rest of the bundle?",
              teams: ["LEADERSHIP", "SECURITY"],
            },
            {
              text: "When you add a product mid-year, does Cloudflare make you amend the contract?",
              teams: ["LEADERSHIP"],
            },
            {
              text: "Are you evaluating Cloudflare's agentic stack (Workers AI, Sandbox, AI Gateway) or assessing that layer separately?",
              teams: ["AI/ML", "PLATFORM"],
            },
          ],
          sources: [
            {
              group: "VENDOR / FINANCIAL",
              links: [
                "SEC 8-K & 10-Q filings",
                "investing.com (NET coverage)",
                "gurufocus.com",
                "tickeron.com",
                "Vercel flex-commit docs",
              ],
            },
            {
              group: "FORUMS",
              links: ["dev.to", "stackshare.io", "GitLab ADR"],
            },
            {
              group: "COMPARISON",
              links: [
                "Morph",
                "Clord",
                "Software Scout",
                "Contra Collective",
                "Puter",
                "BlazingCDN",
                "Northflank",
              ],
            },
            {
              group: "PRICING",
              links: ["BlazingCDN", "Vendr", "UnderDefense", "Cloudways"],
            },
          ],
          cardMeta: [
            { label: "CARD CONFIDENCE", value: "HIGH" },
            {
              label: "CONFIDENCE BASIS",
              value: "29 sources, SEC filings, live pricing doc, data within 90 days",
            },
            { label: "LAST UPDATED", value: "2026-05-30" },
            { label: "CARD AUTHOR", value: "Claude + De'Anna Green" },
            {
              label: "TECHNICAL REVIEWER",
              value: "Brian Standen (sections 4, 9, Sandbox GA)",
            },
            { label: "SURFACES", value: "Content Delivery (primary) + 7 others" },
          ],
        },
      }),
      comp({
        slug: "akamai",
        name: "Akamai",
        what: "The original CDN, now a security and edge compute provider with a massive enterprise footprint.",
        frame: "Akamai has been doing edge longer than anyone.",
        threatens: ["Content Delivery", "Web Application Firewall", "Bot Management", "Platform Security"],
        winRate: "74%",
        completeness: 71,
        meta: { founded: "1998", hq: "Cambridge, MA", funding: "Public (AKAM)", employees: "10,000+" },
        disarm: "Akamai is built for the last era of the web — config tickets and long lead times. Vercel ships at the speed of git push.",
        threatenSignals: [
          { surface: "Content Delivery", signal: 5, note: "primary" },
          { surface: "Web Application Firewall", signal: 4 },
          { surface: "Bot Management", signal: 4 },
          { surface: "Platform Security", signal: 4 },
        ],
        surfaceBattle: [
          {
            surface: "SECURITY",
            theyWin: "Enterprise-grade WAF, bot, and DDoS with decades of threat intel and big-account trust.",
            weWin: "Security wired into the deploy with a published rate card — BotID at $0.001/request, no config tickets.",
            note: "DON'T FIGHT THIS",
          },
          {
            surface: "CONTENT DELIVERY",
            theyWin: "The largest, most-proven delivery network on earth for raw global reach.",
            weWin: "Framework-native delivery that ships at git-push speed, not on a config-ticket lead time.",
          },
        ],
      }),
      comp({
        slug: "fastly",
        name: "Fastly",
        what: "A developer-leaning CDN with Compute@Edge and strong observability.",
        frame: "Fastly's VCL gives us total control at the edge.",
        threatens: ["Content Delivery", "Web Application Firewall", "Platform Security"],
        winRate: "61%",
        completeness: 58,
        meta: { founded: "2011", hq: "San Francisco, CA", funding: "Public (FSLY)", employees: "1,100+" },
        threatenSignals: [
          { surface: "Content Delivery", signal: 5, note: "primary" },
          { surface: "Web Application Firewall", signal: 3 },
          { surface: "Platform Security", signal: 3 },
        ],
        surfaceBattle: [
          {
            surface: "CONTENT DELIVERY",
            theyWin: "Real-time config and VCL control developers love for fine-grained edge logic.",
            weWin: "Framework-defined delivery with zero VCL to maintain — the framework configures the edge for you.",
            note: "DON'T FIGHT THIS",
          },
          {
            surface: "SECURITY",
            theyWin: "Next-gen WAF and edge security bundled with the network.",
            weWin: "Security wired into the deploy on a published rate card — BotID at $0.001/request, no rule-tuning tickets.",
          },
        ],
      }),
    ],
  },
  {
    slug: "paas-challengers",
    index: "04",
    name: "PaaS CHALLENGERS",
    subtitle: "Netlify, Render, Railway, Fly.io",
    description:
      "Developer-platform competitors fighting for the same modern app workloads.",
    marks: ["NF", "RN", "RW", "FL"],
    tags: ["CI/CD", "CONTENT DELIVERY", "FLUID COMPUTE", "OBSERVABILITY"],
    descriptor: "Hosting platforms that look like us.",
    competitorList: "NETLIFY · RENDER · RAILWAY · FLY.IO",
    surfaces: ["CI/CD", "Content Delivery", "Fluid Compute", "Observability"],
    personas: [
      "CTO",
      "VP ENG",
      "VP PRODUCT",
      "PLATFORM LEAD",
      "ENG MANAGER",
      "STAFF ENGINEER",
      "DEVOPS LEAD",
      "IC ENGINEER",
      "FRONTEND DEV",
      "DEVELOPER ADVOCATE",
    ],
    competitors: [
      comp({
        slug: "netlify",
        name: "Netlify",
        what: "The closest direct competitor — a Jamstack-origin frontend platform with serverless functions.",
        frame: "Netlify does basically the same thing as Vercel.",
        threatens: ["CI/CD", "Content Delivery", "Fluid Compute", "Observability"],
        winRate: "77%",
        completeness: 88,
        meta: { founded: "2014", hq: "San Francisco, CA", funding: "$212M", employees: "200+" },
        whereWeWin: [
          "Next.js is built by Vercel — first-class support always",
          "Fluid Compute and AI Gateway as integrated primitives",
          "v0 generative UI accelerates net-new builds",
        ],
        disarm: "If you're standardizing on Next.js, the framework's authors run the best place to deploy it.",
        threatenSignals: [
          { surface: "CI/CD", signal: 4, note: "primary" },
          { surface: "Content Delivery", signal: 4 },
          { surface: "Fluid Compute", signal: 3 },
          { surface: "Observability", signal: 2 },
        ],
        surfaceBattle: [
          {
            surface: "CI/CD",
            theyWin: "A polished, near-identical deploy flow with strong Jamstack roots and a loyal base.",
            weWin: "First-class Next.js CI/CD from the framework's authors, plus v0 to accelerate net-new builds.",
            note: "THE SURFACE TO WATCH",
            contested: true,
          },
          {
            surface: "CONTENT DELIVERY",
            theyWin: "Mature edge network and a familiar, friendly developer experience.",
            weWin: "Framework-defined delivery with ISR and on-demand revalidation that ship first on Vercel.",
          },
          {
            surface: "FLUID COMPUTE",
            theyWin: "Netlify Functions cover the common serverless cases teams already use.",
            weWin: "Fluid Compute plus AI Gateway as integrated primitives, not bolt-on functions.",
          },
        ],
      }),
      comp({
        slug: "render",
        name: "Render",
        what: "A Heroku-style PaaS for full-stack apps, databases, and background workers.",
        frame: "Render hosts our backend and frontend together.",
        threatens: ["CI/CD", "Fluid Compute"],
        winRate: "70%",
        completeness: 64,
        meta: { founded: "2018", hq: "San Francisco, CA", funding: "$157M", employees: "100+" },
        threatenSignals: [
          { surface: "CI/CD", signal: 3, note: "primary" },
          { surface: "Fluid Compute", signal: 3 },
        ],
        surfaceBattle: [
          {
            surface: "CI/CD",
            theyWin: "A Heroku-style git-push deploy for services, workers, and databases in one place.",
            weWin: "Frontend-cloud CI/CD from the framework's authors — previews, instant rollbacks, and v0 for net-new builds.",
            note: "THE SURFACE TO WATCH",
            contested: true,
          },
          {
            surface: "FLUID COMPUTE",
            theyWin: "Long-running services and background workers on always-on instances.",
            weWin: "Fluid Compute scales to zero with framework-native functions — no instance to keep warm.",
          },
        ],
      }),
      comp({
        slug: "railway",
        name: "Railway",
        what: "A developer-favorite infrastructure platform with slick DX for services and databases.",
        frame: "Railway just feels nicer to deploy our containers.",
        threatens: ["CI/CD", "Fluid Compute"],
        winRate: "66%",
        completeness: 52,
        meta: { founded: "2020", hq: "San Francisco, CA", funding: "$20M", employees: "30+" },
        threatenSignals: [
          { surface: "CI/CD", signal: 3, note: "primary" },
          { surface: "Fluid Compute", signal: 3 },
        ],
        surfaceBattle: [
          {
            surface: "CI/CD",
            theyWin: "Best-in-class DX for spinning up services, databases, and containers fast.",
            weWin: "Git-push deploys with previews and rollbacks, tuned for Next.js by the framework's authors.",
            note: "THE SURFACE TO WATCH",
            contested: true,
          },
          {
            surface: "FLUID COMPUTE",
            theyWin: "Container-based compute that's friendly for hobby and small-team backends.",
            weWin: "Fluid Compute scales to zero and pairs with AI Gateway as integrated primitives.",
          },
        ],
      }),
      comp({
        slug: "fly-io",
        name: "Fly.io",
        what: "A platform for running full-stack apps and databases close to users via Firecracker VMs.",
        frame: "Fly lets us run real servers at the edge.",
        threatens: ["Fluid Compute", "Content Delivery", "Sandbox"],
        winRate: "63%",
        completeness: 49,
        meta: { founded: "2017", hq: "Chicago, IL", funding: "$95M", employees: "60+" },
        threatenSignals: [
          { surface: "Fluid Compute", signal: 3, note: "primary" },
          { surface: "Content Delivery", signal: 2 },
          { surface: "Sandbox", signal: 2, note: "rising" },
        ],
        surfaceBattle: [
          {
            surface: "FLUID COMPUTE",
            theyWin: "Firecracker VMs running full apps and databases close to users in many regions.",
            weWin: "Framework-defined Fluid Compute that scales to zero — no VM fleet to size or babysit.",
            note: "THE SURFACE TO WATCH",
            contested: true,
          },
          {
            surface: "CONTENT DELIVERY",
            theyWin: "Multi-region app placement gives low latency without a separate CDN.",
            weWin: "Framework-native delivery with ISR and revalidation built into the deploy.",
          },
          {
            surface: "SANDBOX",
            theyWin: "Fly Machines spin up isolated VMs for ephemeral, on-demand execution.",
            weWin: "Managed Sandbox with published per-second pricing and no VM orchestration to run.",
            note: "RISING",
          },
        ],
      }),
    ],
  },
  {
    slug: "hyperscaler-native",
    index: "05",
    name: "HYPERSCALER-NATIVE",
    subtitle: "AWS Amplify, Azure SWA, DIY builds",
    description:
      "Cloud-native and roll-your-own approaches anchored to an existing hyperscaler.",
    marks: ["AW", "AZ", "DIY"],
    tags: ["CI/CD", "CONTENT DELIVERY", "FLUID COMPUTE", "SANDBOX", "OBSERVABILITY"],
    descriptor: "AWS, Azure, and the DIY platform team.",
    competitorList: "AWS AMPLIFY · AZURE SWA · DIY BUILDS",
    surfaces: ["CI/CD", "Content Delivery", "Fluid Compute", "Sandbox", "Observability"],
    personas: ["CTO", "CIO", "VP ENG", "PLATFORM LEAD", "STAFF ENGINEER", "DEVOPS LEAD"],
    competitors: [
      comp({
        slug: "aws-amplify",
        name: "AWS",
        what: "The full AWS estate — Lambda, Fargate, CloudFront, S3, WAF, Shield, and Amplify — bundled under one account and contract.",
        frame: "We're all-in on AWS — it's already included.",
        threatens: ["CI/CD", "Content Delivery", "Fluid Compute", "Sandbox", "AI Gateway", "Observability"],
        winRate: "72%",
        completeness: 80,
        meta: { founded: "2017", hq: "Seattle, WA", funding: "Part of AWS", employees: "—" },
        disarm: "Stay on AWS for data and compute. Vercel BYOC deploys into your own AWS account — best DX, your infra.",
        threatenSignals: [
          { surface: "Fluid Compute", signal: 5, note: "primary" },
          { surface: "Content Delivery", signal: 4 },
          { surface: "CI/CD", signal: 3 },
          { surface: "Sandbox", signal: 3 },
          { surface: "AI Gateway", signal: 3, note: "rising" },
          { surface: "Observability", signal: 3 },
        ],
        surfaceBattle: [
          {
            surface: "FLUID COMPUTE",
            theyWin: "The deepest compute estate on earth — Lambda, ECS, and every primitive a backend could want.",
            weWin: "Framework-defined compute that scales to zero, with no IAM and CloudFormation tax to ship a feature.",
            note: "DON'T FIGHT THIS",
          },
          {
            surface: "CI/CD",
            theyWin: "Tight integration with the AWS estate teams already pay for and trust.",
            weWin: "Git-push deploys, preview environments, and instant rollbacks out of the box — no pipeline to assemble.",
          },
          {
            surface: "SANDBOX",
            theyWin: "Raw EC2/Firecracker capacity to roll your own isolated execution.",
            weWin: "Managed Sandbox with published per-second pricing and no infra to operate.",
            contested: true,
          },
        ],
      }),
      comp({
        slug: "azure-swa",
        name: "Azure",
        what: "Microsoft's cloud estate — Static Web Apps, Functions, CDN, Monitor, and AI Foundry — bundled under the enterprise agreement.",
        frame: "Our enterprise agreement already covers Azure.",
        threatens: ["CI/CD", "Content Delivery", "Fluid Compute", "AI Gateway", "Observability"],
        winRate: "69%",
        completeness: 55,
        meta: { founded: "2020", hq: "Redmond, WA", funding: "Part of Microsoft", employees: "—" },
        threatenSignals: [
          { surface: "Fluid Compute", signal: 4, note: "primary" },
          { surface: "Content Delivery", signal: 3 },
          { surface: "CI/CD", signal: 3 },
          { surface: "Observability", signal: 3 },
          { surface: "AI Gateway", signal: 2, note: "rising" },
        ],
        surfaceBattle: [
          {
            surface: "FLUID COMPUTE",
            theyWin: "Azure Functions integration for Microsoft-shop backends already on the EA.",
            weWin: "Runtime-flexible Fluid Compute that scales to zero, no Azure portal sprawl to wire it up.",
            note: "DON'T FIGHT THIS",
          },
          {
            surface: "CONTENT DELIVERY",
            theyWin: "Bundled into the Microsoft EA, so it's effectively free on the existing contract.",
            weWin: "Framework-native delivery and DX that an EA line item can't match on velocity.",
          },
          {
            surface: "AI GATEWAY",
            theyWin: "Azure AI Foundry sits inside the tenant teams already trust for governance.",
            weWin: "One AI Gateway endpoint with failover and budgets, wired into the AI SDK and the deploy.",
            note: "RISING",
          },
        ],
      }),
      comp({
        slug: "diy-builds",
        name: "DIY / Roll-Your-Own",
        what: "An internal platform team stitching together S3, CloudFront, Lambda, and CI by hand.",
        frame: "Our platform team can just build this ourselves.",
        threatens: ["CI/CD", "Content Delivery", "Fluid Compute", "Observability", "Sandbox"],
        winRate: "81%",
        completeness: 76,
        meta: { founded: "—", hq: "In-house", funding: "Opportunity cost", employees: "2–8 FTEs" },
        disarm: "Your platform team is too valuable to maintain undifferentiated plumbing. Buy the platform, build the product.",
        threatenSignals: [
          { surface: "Fluid Compute", signal: 4, note: "primary" },
          { surface: "CI/CD", signal: 4 },
          { surface: "Content Delivery", signal: 3 },
          { surface: "Sandbox", signal: 3 },
          { surface: "Observability", signal: 3 },
        ],
        surfaceBattle: [
          {
            surface: "FLUID COMPUTE",
            theyWin: "Total control — Lambda, ECS, and any runtime the team wants to wire up.",
            weWin: "Framework-defined compute out of the box, no glue code or on-call for the plumbing.",
            note: "THE SURFACE TO WATCH",
            contested: true,
          },
          {
            surface: "CI/CD",
            theyWin: "A bespoke pipeline tuned to exactly the team's workflow.",
            weWin: "Git-push deploys, previews, and rollbacks that work on day one — no pipeline to maintain.",
          },
          {
            surface: "CONTENT DELIVERY",
            theyWin: "S3 plus CloudFront gives raw, cheap global delivery the team already knows.",
            weWin: "Framework-native ISR and revalidation without hand-built cache invalidation.",
          },
          {
            surface: "SANDBOX",
            theyWin: "Raw EC2/Firecracker capacity to roll their own isolated execution.",
            weWin: "Managed Sandbox with published per-second pricing and no infra to operate.",
            contested: true,
          },
          {
            surface: "OBSERVABILITY",
            theyWin: "Whatever stack the team already runs — full flexibility.",
            weWin: "Deployment-aware observability wired in, not assembled from agents and dashboards.",
          },
        ],
      }),
    ],
  },
]

// product-surface → which category slugs light up when that pill is selected
export function categoriesForSurface(surface: ProductSurface): string[] {
  return CATEGORIES.filter((c) => c.surfaces.includes(surface)).map((c) => c.slug)
}

export function getCategory(slug: string) {
  return CATEGORIES.find((c) => c.slug === slug)
}

export function getCompetitor(categorySlug: string, competitorSlug: string) {
  const category = getCategory(categorySlug)
  return category?.competitors.find((c) => c.slug === competitorSlug)
}

// ----------------------------------------------------------------------------
// PRODUCT BATTLECARDS — the intermediate layer between a category and a
// competitor deep-dive. Competitive selling happens at the PRODUCT level, so
// each Vercel product owns its own authoritative competitor list.
// ----------------------------------------------------------------------------

export type ProductGroup = "AI CLOUD" | "CORE PLATFORM" | "SECURITY"

export interface ProductBattlecard {
  id: string // unique — a surface can appear under two categories
  surface: ProductSurface
  name: string // display name, e.g. "SANDBOX"
  group: ProductGroup
  categorySlug: string
  categoryName: string
  description: string // one-line italic descriptor
  activeDeals: number
  winRate: string
  competitors: Competitor[]
}

function slugify(s: string): string {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
}

// lightweight competitor builder for product battlecards
function pc(
  name: string,
  surface: ProductSurface,
  what: string,
  frame: string,
  extra?: Partial<Competitor>,
): Competitor {
  return comp({
    slug: slugify(name),
    name,
    what,
    frame,
    threatens: [surface],
    ...extra,
  })
}

export const PRODUCTS: ProductBattlecard[] = [
  // ---- CATEGORY 01 — AGENTIC INFRA -----------------------------------------
  {
    id: "agentic-infra__ai-gateway",
    surface: "AI Gateway",
    name: "AI GATEWAY",
    group: "AI CLOUD",
    categorySlug: "ai-infrastructure",
    categoryName: "AGENTIC INFRA",
    description: "One endpoint for every model, with built-in failover, budgets, and observability.",
    activeDeals: 14,
    winRate: "61%",
    competitors: [
      pc("OpenRouter", "AI Gateway", "A unified API that routes requests across hundreds of models and providers.", "OpenRouter already gives us one API for every model.", { winRate: "55%" }),
      pc("Portkey", "AI Gateway", "An AI gateway and observability layer for routing, caching, and governing LLM calls.", "Portkey already handles our routing and guardrails.", { winRate: "57%" }),
      pc("Helicone", "AI Gateway", "An observability and gateway proxy for logging, caching, and monitoring LLM usage.", "Helicone gives us all the LLM logging we need.", { winRate: "60%" }),
      pc("LiteLLM", "AI Gateway", "An open-source proxy that exposes 100+ LLMs behind a single OpenAI-compatible API.", "LiteLLM is open source and we self-host it for free.", { winRate: "58%" }),
      pc("Cloudflare AI Gateway", "AI Gateway", "Cloudflare's edge proxy for caching, rate-limiting, and observing AI requests.", "We already run on Cloudflare — their AI Gateway is bundled.", { winRate: "59%" }),
      pc("Kong AI Gateway", "AI Gateway", "Kong's API gateway extended with AI routing, governance, and semantic caching.", "Kong already fronts every API we have, including the AI ones.", {
        winRate: "62%",
        threatTier: "emerging",
        firstSeen: "2026-04-12",
        signalStrength: 3,
        mentions: "8 calls, 3 RFPs",
      }),
      pc("AWS Bedrock", "AI Gateway", "AWS's managed service for foundation models with built-in model routing.", "Bedrock routes models for us inside our AWS account.", {
        winRate: "64%",
        threatTier: "emerging",
        firstSeen: "2026-03-28",
        signalStrength: 4,
        mentions: "14 calls, 6 RFPs",
      }),
      pc("Azure AI Foundry", "AI Gateway", "Microsoft's platform for building and routing across hosted and partner models.", "Azure AI Foundry's model router is covered by our EA.", {
        winRate: "65%",
        threatTier: "emerging",
        firstSeen: "2026-04-20",
        signalStrength: 3,
        mentions: "6 calls, 2 RFPs",
      }),
    ],
  },
  {
    id: "agentic-infra__ai-sdk",
    surface: "AI SDK",
    name: "AI SDK",
    group: "AI CLOUD",
    categorySlug: "ai-infrastructure",
    categoryName: "AGENTIC INFRA",
    description: "The open TypeScript toolkit for building AI apps with any model or provider.",
    activeDeals: 9,
    winRate: "63%",
    competitors: [
      pc("LangChain", "AI SDK", "An orchestration framework and platform (LangSmith) for building LLM applications.", "We standardized our AI stack on LangChain already.", { winRate: "58%" }),
      pc("LlamaIndex", "AI SDK", "A data framework for connecting LLMs to private data and building RAG pipelines.", "LlamaIndex owns our retrieval and indexing layer.", { winRate: "60%" }),
      pc("Pydantic AI", "AI SDK", "A Python agent framework built on Pydantic for typed, structured LLM outputs.", "Our backend is Python — Pydantic AI fits naturally.", { winRate: "62%" }),
      pc("OpenAI Agents SDK", "AI SDK", "OpenAI's official SDK for building agents and tool-calling workflows.", "We just use OpenAI's own SDK — why add another layer?", { winRate: "61%" }),
      pc("Direct Provider SDKs", "AI SDK", "Calling OpenAI, Anthropic, and Google SDKs directly with no abstraction layer.", "We just call the provider SDKs directly.", { winRate: "67%" }),
    ],
  },
  {
    id: "agentic-infra__workflow",
    surface: "Workflow",
    name: "WORKFLOW",
    group: "AI CLOUD",
    categorySlug: "ai-infrastructure",
    categoryName: "AGENTIC INFRA",
    description: "Durable, long-running workflows that survive failures, deploys, and retries.",
    activeDeals: 7,
    winRate: "59%",
    competitors: [
      pc("LangGraph", "Workflow", "A stateful orchestration library for building durable, multi-step agent graphs.", "LangGraph already models our long-running agent flows.", { winRate: "56%" }),
      pc("Inngest", "Workflow", "An event-driven durable execution platform for background jobs and workflows.", "Inngest runs all our durable background jobs today.", { winRate: "58%" }),
      pc("Temporal", "Workflow", "A durable execution engine for orchestrating long-running, fault-tolerant workflows.", "Temporal is our system of record for workflows.", { winRate: "54%" }),
      pc("AWS Step Functions", "Workflow", "AWS's managed state-machine service for orchestrating distributed workflows.", "Step Functions is already wired into our AWS estate.", { winRate: "63%" }),
      pc("Trigger.dev", "Workflow", "An open-source platform for long-running background jobs with no timeouts.", "Trigger.dev handles our background jobs and we self-host it.", { winRate: "60%" }),
    ],
  },
  {
    id: "agentic-infra__sandbox",
    surface: "Sandbox",
    name: "SANDBOX",
    group: "AI CLOUD",
    categorySlug: "ai-infrastructure",
    categoryName: "AGENTIC INFRA",
    description: "Secure, ephemeral compute for running untrusted, agent-generated code.",
    activeDeals: 12,
    winRate: "57%",
    competitors: [
      pc("E2B", "Sandbox", "An open-source runtime providing secure cloud sandboxes for AI-generated code.", "E2B is purpose-built for AI sandboxes — why use anything else?", { winRate: "54%" }),
      pc("Daytona", "Sandbox", "A platform for spinning up secure, elastic development environments for agents.", "The prospect is already running agents on Daytona.", { winRate: "52%" }),
      pc("Modal", "Sandbox", "A serverless platform for running Python, GPUs, and sandboxed code at scale.", "Modal already runs our compute-heavy and sandboxed workloads.", { winRate: "55%" }),
      pc("Cloudflare Sandboxes", "Sandbox", "Cloudflare's container-based sandboxes for running code at the edge.", "We're on Cloudflare, their sandboxes are right there.", { winRate: "58%" }),
      pc("Blaxel", "Sandbox", "An infrastructure platform offering fast, isolated sandboxes for AI agents.", "Blaxel spins up agent sandboxes in milliseconds.", { winRate: "56%" }),
      pc("Beam Cloud", "Sandbox", "A serverless platform for running containers, functions, and sandboxes on GPUs.", "Beam already runs our serverless GPU and sandbox jobs.", { winRate: "57%" }),
      pc("Northflank Sandboxes", "Sandbox", "Northflank's secure, ephemeral sandbox environments for untrusted workloads.", "Northflank handles our ephemeral sandbox environments.", { winRate: "59%" }),
    ],
  },
  {
    id: "agentic-infra__vercel-agent",
    surface: "Vercel Agent",
    name: "VERCEL AGENT",
    group: "AI CLOUD",
    categorySlug: "ai-infrastructure",
    categoryName: "AGENTIC INFRA",
    description: "Vercel's autonomous agent for building, reviewing, and operating applications.",
    activeDeals: 8,
    winRate: "58%",
    competitors: [
      pc("LangGraph", "Vercel Agent", "A stateful orchestration library for building durable, multi-step agent graphs.", "LangGraph already orchestrates our agents.", { winRate: "56%" }),
      pc("Mastra", "Vercel Agent", "An open-source TypeScript framework for building agents, workflows, and RAG.", "Mastra is our TypeScript-native agent framework.", { winRate: "59%" }),
      pc("CrewAI", "Vercel Agent", "A framework for orchestrating role-playing, collaborative multi-agent crews.", "CrewAI runs our multi-agent crews already.", { winRate: "57%" }),
      pc("OpenAI Agents SDK", "Vercel Agent", "OpenAI's official SDK for building agents and tool-calling workflows.", "We just use OpenAI's own agents SDK.", { winRate: "61%" }),
      pc("Microsoft Agent Framework", "Vercel Agent", "Microsoft's framework (Semantic Kernel + AutoGen) for building enterprise agents.", "Microsoft's agent framework is part of our stack.", { winRate: "62%" }),
      pc("Claude Agent SDK", "Vercel Agent", "Anthropic's SDK for building agents and tool use on top of Claude.", "We build agents directly on Anthropic's Claude SDK.", { winRate: "60%" }),
    ],
  },

  // ---- CATEGORY 02 — AI-NATIVE BUILD ---------------------------------------
  {
    id: "ai-native-build__v0",
    surface: "v0",
    name: "v0",
    group: "AI CLOUD",
    categorySlug: "ai-native-build",
    categoryName: "AI-NATIVE BUILD",
    description: "Generative UI that turns prompts into production-grade applications you own.",
    activeDeals: 16,
    winRate: "64%",
    competitors: [
      // canonical dossier-bearing Lovable — single source of truth, shared with
      // the AI-NATIVE BUILD category so the deep-dive renders the full dossier.
      getCompetitor("ai-native-build", "lovable")!,
      pc("Bolt.new", "v0", "An in-browser AI dev environment that builds and runs full-stack apps via WebContainers.", "Bolt runs everything in the browser instantly.", { winRate: "62%" }),
      pc("Replit Agent", "v0", "An autonomous coding agent inside Replit's cloud IDE that builds and deploys apps.", "Replit Agent codes and hosts it all in one place.", { winRate: "60%" }),
      pc("Cursor", "v0", "An AI-native code editor focused on in-IDE pair programming (adjacent to v0).", "Our engineers already live in Cursor all day.", { winRate: "63%" }),
      pc("Windsurf", "v0", "An agentic AI IDE with autonomous coding flows (adjacent to v0).", "Windsurf's agent edits our codebase for us already.", { winRate: "63%" }),
      pc("Magic Patterns", "v0", "An AI tool for generating and iterating on UI components and design systems.", "Magic Patterns covers our UI prototyping needs.", { winRate: "66%" }),
      pc("Mocha", "v0", "An AI app builder for quickly generating and shipping web apps from prompts.", "Mocha lets the team spin up apps from a prompt.", { winRate: "66%" }),
    ],
  },

  // ---- CATEGORY 03 — CDN INCUMBENTS ----------------------------------------
  {
    id: "cdn-incumbents__content-delivery",
    surface: "Content Delivery",
    name: "CONTENT DELIVERY",
    group: "CORE PLATFORM",
    categorySlug: "cdn-incumbents",
    categoryName: "CDN INCUMBENTS",
    description: "The global edge network that serves your app fast, everywhere, by default.",
    activeDeals: 18,
    winRate: "66%",
    competitors: [
      pc("Cloudflare CDN", "Content Delivery", "An edge network fronting ~20% of the web, expanding into app hosting.", "We already have a CDN — and it's cheaper.", { winRate: "68%" }),
      pc("Akamai", "Content Delivery", "The original enterprise CDN, now repositioning around edge compute and Ion.", "Akamai has served our traffic for a decade.", { winRate: "74%" }),
      pc("Fastly", "Content Delivery", "A developer-leaning CDN with Compute@Edge and strong observability.", "Fastly's VCL gives us total control at the edge.", { winRate: "61%" }),
      pc("AWS CloudFront", "Content Delivery", "AWS's CDN, tightly integrated with S3 and the rest of the AWS estate.", "CloudFront is already in our AWS bill.", { winRate: "70%" }),
      pc("Bunny.net", "Content Delivery", "A cost-focused CDN and edge platform popular with price-sensitive teams.", "Bunny.net is a fraction of the cost per GB.", { winRate: "63%" }),
    ],
  },
  {
    id: "cdn-incumbents__bot-management",
    surface: "Bot Management",
    name: "BOT MANAGEMENT",
    group: "SECURITY",
    categorySlug: "cdn-incumbents",
    categoryName: "CDN INCUMBENTS",
    description: "Detects and mitigates malicious automated traffic at the edge, before it lands.",
    activeDeals: 11,
    winRate: "60%",
    competitors: [
      pc("Cloudflare Bot Management", "Bot Management", "Cloudflare's ML-driven bot scoring and mitigation across its edge network.", "Cloudflare already scores our bot traffic.", { winRate: "62%" }),
      pc("Akamai Bot Manager", "Bot Management", "Akamai's enterprise bot detection and management suite.", "Akamai Bot Manager protects our enterprise apps.", { winRate: "65%" }),
      pc("DataDome", "Bot Management", "A real-time bot and online fraud protection platform.", "DataDome blocks our bots in real time today.", { winRate: "58%" }),
      pc("HUMAN Security", "Bot Management", "A bot mitigation and fraud platform (formerly White Ops).", "HUMAN handles our bot and ad-fraud defense.", { winRate: "59%" }),
      pc("Kasada", "Bot Management", "A bot defense platform using client-side fingerprinting and obfuscation.", "Kasada's invisible challenges stop our bots.", { winRate: "60%" }),
      pc("Imperva Advanced Bot Protection", "Bot Management", "Imperva's enterprise bot mitigation built on Distil Networks tech.", "Imperva covers our advanced bot protection.", { winRate: "61%" }),
      pc("F5 Distributed Cloud Bot Defense", "Bot Management", "F5's bot defense leveraging Shape Security's anti-automation models.", "F5 Shape defends our login and checkout flows.", { winRate: "63%" }),
      pc("AWS WAF Bot Control", "Bot Management", "AWS's managed rule group for detecting and controlling common bots.", "AWS WAF Bot Control ships with our AWS WAF.", { winRate: "64%" }),
    ],
  },
  {
    id: "cdn-incumbents__botid",
    surface: "BotID",
    name: "BotID",
    group: "SECURITY",
    categorySlug: "cdn-incumbents",
    categoryName: "CDN INCUMBENTS",
    description: "Invisible bot detection that protects critical actions without CAPTCHAs.",
    activeDeals: 9,
    winRate: "62%",
    competitors: [
      pc("hCaptcha", "BotID", "A privacy-focused CAPTCHA and bot-detection service.", "hCaptcha already gates our sign-up flow.", { winRate: "61%" }),
      pc("Cloudflare Turnstile", "BotID", "Cloudflare's invisible, privacy-first CAPTCHA alternative.", "Turnstile is free and bundled with Cloudflare.", { winRate: "60%" }),
      pc("reCAPTCHA Enterprise", "BotID", "Google's enterprise bot-detection and risk-scoring service.", "reCAPTCHA Enterprise scores risk on every action.", { winRate: "63%" }),
      pc("Arkose Labs", "BotID", "A bot and fraud platform using adaptive challenges and risk scoring.", "Arkose's challenges protect our high-risk flows.", { winRate: "64%" }),
      pc("Friendly Captcha", "BotID", "A GDPR-friendly, proof-of-work CAPTCHA alternative.", "Friendly Captcha keeps us GDPR-compliant.", { winRate: "62%" }),
    ],
  },
  {
    id: "cdn-incumbents__waf",
    surface: "Web Application Firewall",
    name: "WAF",
    group: "SECURITY",
    categorySlug: "cdn-incumbents",
    categoryName: "CDN INCUMBENTS",
    description: "A managed web application firewall with framework-aware, edge-enforced rules.",
    activeDeals: 10,
    winRate: "61%",
    competitors: [
      pc("Cloudflare WAF", "Web Application Firewall", "Cloudflare's managed WAF with OWASP and custom rule sets at the edge.", "Cloudflare WAF already fronts our apps.", { winRate: "63%" }),
      pc("Akamai App & API Protector", "Web Application Firewall", "Akamai's WAF and API security suite (formerly Kona Site Defender).", "Akamai Kona has guarded us for years.", { winRate: "66%" }),
      pc("Fastly Next-Gen WAF", "Web Application Firewall", "Fastly's WAF powered by Signal Sciences with hybrid deployment.", "Fastly Signal Sciences is our WAF of record.", { winRate: "60%" }),
      pc("AWS WAF", "Web Application Firewall", "AWS's managed web application firewall integrated with CloudFront and ALB.", "AWS WAF is already wired into CloudFront.", { winRate: "65%" }),
      pc("Imperva WAF", "Web Application Firewall", "Imperva's enterprise WAF with strong on-prem and cloud coverage.", "Imperva WAF covers our regulated workloads.", { winRate: "62%" }),
      pc("F5 Advanced WAF", "Web Application Firewall", "F5's advanced WAF with L7 DoS and bot defenses.", "F5 Advanced WAF protects our data center apps.", { winRate: "64%" }),
    ],
  },
  {
    id: "cdn-incumbents__platform-security",
    surface: "Platform Security",
    name: "PLATFORM SECURITY",
    group: "SECURITY",
    categorySlug: "cdn-incumbents",
    categoryName: "CDN INCUMBENTS",
    description: "DDoS mitigation and platform-level protection built into the edge by default.",
    activeDeals: 7,
    winRate: "63%",
    competitors: [
      pc("Cloudflare Magic Transit", "Platform Security", "Cloudflare's network-layer DDoS protection and edge security suite.", "Cloudflare absorbs our DDoS at the network layer.", { winRate: "65%" }),
      pc("Akamai Prolexic", "Platform Security", "Akamai's enterprise DDoS scrubbing and network protection service.", "Prolexic is our DDoS scrubbing center.", { winRate: "67%" }),
      pc("AWS Shield Advanced", "Platform Security", "AWS's managed DDoS protection with cost-protection guarantees.", "Shield Advanced is bundled with our AWS edge.", { winRate: "66%" }),
      pc("Imperva DDoS", "Platform Security", "Imperva's always-on DDoS protection for networks and applications.", "Imperva handles our always-on DDoS defense.", { winRate: "62%" }),
    ],
  },

  // ---- CATEGORY 04 — PaaS CHALLENGERS --------------------------------------
  {
    id: "paas-challengers__ci-cd",
    surface: "CI/CD",
    name: "CI/CD",
    group: "CORE PLATFORM",
    categorySlug: "paas-challengers",
    categoryName: "PaaS CHALLENGERS",
    description: "Git-connected builds, preview deployments, and instant rollbacks out of the box.",
    activeDeals: 13,
    winRate: "70%",
    competitors: [
      pc("Netlify Build", "CI/CD", "Netlify's Git-connected build and deploy pipeline for frontend apps.", "Netlify Build does the same Git-to-deploy flow.", { winRate: "72%" }),
      pc("Render Build Pipeline", "CI/CD", "Render's auto-deploy pipeline for services, sites, and workers.", "Render auto-deploys on every push already.", { winRate: "70%" }),
      pc("Railway deploys", "CI/CD", "Railway's push-to-deploy pipeline for services and databases.", "Railway just feels nicer to deploy our containers.", { winRate: "66%" }),
      pc("Fly.io deploys", "CI/CD", "Fly's CLI-driven deploy pipeline for apps running on Firecracker VMs.", "Fly lets us run real servers at the edge.", { winRate: "63%" }),
    ],
  },
  {
    id: "paas-challengers__content-delivery",
    surface: "Content Delivery",
    name: "CONTENT DELIVERY",
    group: "CORE PLATFORM",
    categorySlug: "paas-challengers",
    categoryName: "PaaS CHALLENGERS",
    description: "The global edge network that serves your app fast, everywhere, by default.",
    activeDeals: 8,
    winRate: "68%",
    competitors: [
      pc("Netlify Edge", "Content Delivery", "Netlify's edge network and Deno-based edge functions.", "Netlify's edge already serves our sites.", { winRate: "72%" }),
      pc("Render Edge", "Content Delivery", "Render's global CDN fronting its hosted services and sites.", "Render's CDN is bundled with our hosting.", { winRate: "69%" }),
      pc("Cloudflare Pages", "Content Delivery", "Cloudflare's edge-hosted static and full-stack site platform.", "Cloudflare Pages is free and on their edge.", { winRate: "67%" }),
    ],
  },
  {
    id: "paas-challengers__fluid-compute",
    surface: "Fluid Compute",
    name: "FLUID COMPUTE",
    group: "CORE PLATFORM",
    categorySlug: "paas-challengers",
    categoryName: "PaaS CHALLENGERS",
    description: "Server functions that scale to zero with no cold-start tax and no idle bill.",
    activeDeals: 10,
    winRate: "67%",
    competitors: [
      pc("Netlify Functions", "Fluid Compute", "Netlify's serverless functions running on AWS Lambda under the hood.", "Netlify Functions cover our serverless needs.", { winRate: "71%" }),
      pc("Render Background Workers", "Fluid Compute", "Render's always-on background workers and cron jobs.", "Render workers run our background jobs already.", { winRate: "68%" }),
      pc("Railway services", "Fluid Compute", "Railway's long-running container services with usage-based pricing.", "Railway services host our backend processes.", { winRate: "65%" }),
      pc("Fly Machines", "Fluid Compute", "Fly's fast-booting Firecracker micro-VMs for on-demand compute.", "Fly Machines spin up close to our users.", { winRate: "63%" }),
    ],
  },
  {
    id: "paas-challengers__observability",
    surface: "Observability",
    name: "OBSERVABILITY",
    group: "CORE PLATFORM",
    categorySlug: "paas-challengers",
    categoryName: "PaaS CHALLENGERS",
    description: "Logs, metrics, and traces for every deployment, built into the platform.",
    activeDeals: 6,
    winRate: "64%",
    competitors: [
      pc("Netlify Analytics", "Observability", "Netlify's server-side analytics for traffic and usage.", "Netlify Analytics already shows our traffic.", { winRate: "70%" }),
      pc("Render Metrics", "Observability", "Render's built-in metrics dashboards for services and resources.", "Render's metrics tab covers our monitoring.", { winRate: "68%" }),
      pc("Sentry", "Observability", "An application error-tracking and performance-monitoring platform (adjacent).", "Sentry already captures our errors and traces.", { winRate: "62%" }),
      pc("Datadog", "Observability", "A full-stack monitoring and observability platform (adjacent).", "Datadog is our single pane of glass for everything.", { winRate: "60%" }),
    ],
  },

  // ---- CATEGORY 05 — HYPERSCALER-NATIVE ------------------------------------
  {
    id: "hyperscaler-native__ci-cd",
    surface: "CI/CD",
    name: "CI/CD",
    group: "CORE PLATFORM",
    categorySlug: "hyperscaler-native",
    categoryName: "HYPERSCALER-NATIVE",
    description: "Git-connected builds, preview deployments, and instant rollbacks out of the box.",
    activeDeals: 11,
    winRate: "72%",
    competitors: [
      pc("AWS Amplify Build", "CI/CD", "AWS's managed build and hosting pipeline for frontend apps.", "We're all-in on AWS — Amplify is already included.", { winRate: "72%" }),
      pc("Azure SWA Build", "CI/CD", "Azure Static Web Apps' GitHub-integrated build pipeline.", "Our enterprise agreement already covers Azure.", { winRate: "69%" }),
      pc("GitHub Actions + DIY", "CI/CD", "Hand-rolled deploy pipelines built on GitHub Actions workflows.", "We just wire up GitHub Actions ourselves.", { winRate: "78%" }),
      pc("GitLab CI", "CI/CD", "GitLab's integrated CI/CD pipelines and runners.", "GitLab CI already builds and ships everything.", { winRate: "74%" }),
    ],
  },
  {
    id: "hyperscaler-native__content-delivery",
    surface: "Content Delivery",
    name: "CONTENT DELIVERY",
    group: "CORE PLATFORM",
    categorySlug: "hyperscaler-native",
    categoryName: "HYPERSCALER-NATIVE",
    description: "The global edge network that serves your app fast, everywhere, by default.",
    activeDeals: 9,
    winRate: "71%",
    competitors: [
      pc("AWS CloudFront + S3", "Content Delivery", "Hand-assembled static hosting on CloudFront fronting an S3 bucket.", "We just point CloudFront at an S3 bucket ourselves.", { winRate: "73%" }),
      pc("Azure CDN", "Content Delivery", "Microsoft's CDN integrated with Azure storage and Front Door.", "Azure CDN is part of our Microsoft estate.", { winRate: "70%" }),
      pc("GCP Cloud CDN", "Content Delivery", "Google Cloud's CDN integrated with its load balancers and storage.", "Cloud CDN ships with our GCP load balancer.", { winRate: "69%" }),
    ],
  },
  {
    id: "hyperscaler-native__fluid-compute",
    surface: "Fluid Compute",
    name: "FLUID COMPUTE",
    group: "CORE PLATFORM",
    categorySlug: "hyperscaler-native",
    categoryName: "HYPERSCALER-NATIVE",
    description: "Server functions that scale to zero with no cold-start tax and no idle bill.",
    activeDeals: 12,
    winRate: "68%",
    competitors: [
      pc("AWS Lambda", "Fluid Compute", "AWS's flagship serverless functions service, billed per invocation.", "Lambda already runs our serverless backend.", { winRate: "70%" }),
      pc("Azure Functions", "Fluid Compute", "Microsoft's serverless compute integrated with the Azure ecosystem.", "Azure Functions are covered by our EA.", { winRate: "69%" }),
      pc("GCP Cloud Run", "Fluid Compute", "Google Cloud's serverless container platform with scale-to-zero.", "Cloud Run runs our containers serverlessly.", { winRate: "67%" }),
      pc("Cloudflare Workers", "Fluid Compute", "Cloudflare's V8-isolate edge functions with near-zero cold starts.", "Workers run at the edge with no cold starts.", { winRate: "66%" }),
    ],
  },
  {
    id: "hyperscaler-native__sandbox",
    surface: "Sandbox",
    name: "SANDBOX",
    group: "AI CLOUD",
    categorySlug: "hyperscaler-native",
    categoryName: "HYPERSCALER-NATIVE",
    description: "Secure, ephemeral compute for running untrusted, agent-generated code.",
    activeDeals: 6,
    winRate: "61%",
    competitors: [
      pc("AWS Lambda + Fargate", "Sandbox", "A DIY pattern stitching Lambda and Fargate for isolated code execution.", "Our platform team can wire up Lambda and Fargate ourselves.", { winRate: "64%" }),
      pc("Azure Container Instances", "Sandbox", "Azure's serverless containers for running isolated workloads on demand.", "ACI gives us isolated containers inside Azure.", { winRate: "63%" }),
      pc("GCP Cloud Run", "Sandbox", "Google Cloud's serverless containers used as an ad-hoc execution sandbox.", "We just run untrusted code in Cloud Run.", { winRate: "62%" }),
    ],
  },
  {
    id: "hyperscaler-native__observability",
    surface: "Observability",
    name: "OBSERVABILITY",
    group: "CORE PLATFORM",
    categorySlug: "hyperscaler-native",
    categoryName: "HYPERSCALER-NATIVE",
    description: "Logs, metrics, and traces for every deployment, built into the platform.",
    activeDeals: 8,
    winRate: "62%",
    competitors: [
      pc("AWS CloudWatch", "Observability", "AWS's native monitoring service for logs, metrics, and alarms.", "CloudWatch already collects all our AWS telemetry.", { winRate: "65%" }),
      pc("Azure Monitor", "Observability", "Microsoft's full-stack monitoring suite for Azure workloads.", "Azure Monitor covers our Microsoft estate.", { winRate: "64%" }),
      pc("GCP Cloud Operations", "Observability", "Google Cloud's observability suite (formerly Stackdriver).", "Cloud Operations monitors our GCP services.", { winRate: "63%" }),
      pc("Datadog", "Observability", "A full-stack monitoring and observability platform (adjacent).", "Datadog is our single pane of glass for everything.", { winRate: "60%" }),
      pc("New Relic", "Observability", "A full-stack observability and APM platform (adjacent).", "New Relic is our APM standard already.", { winRate: "61%" }),
    ],
  },
]

// products that belong to a category, in display order
export function productsForCategory(categorySlug: string): ProductBattlecard[] {
  return PRODUCTS.filter((p) => p.categorySlug === categorySlug)
}

export function getProduct(id: string): ProductBattlecard | undefined {
  return PRODUCTS.find((p) => p.id === id)
}

// total competitors across all products in a category (Floor tile indicator)
export function categoryCompetitorCount(categorySlug: string): number {
  return productsForCategory(categorySlug).reduce((sum, p) => sum + p.competitors.length, 0)
}

// ----------------------------------------------------------------------------
// THREAT-TIER selectors — the single source of truth for the two-tier split.
// watchlist + archived are intentionally excluded from both grids and counts.
// ----------------------------------------------------------------------------
export function tierOf(c: Competitor): ThreatTier {
  return c.threatTier ?? "active"
}

export function activeThreats(p: ProductBattlecard): Competitor[] {
  return p.competitors.filter((c) => tierOf(c) === "active")
}

export function emergingThreats(p: ProductBattlecard): Competitor[] {
  return p.competitors.filter((c) => tierOf(c) === "emerging")
}

export function categoryActiveCount(categorySlug: string): number {
  return productsForCategory(categorySlug).reduce((s, p) => s + activeThreats(p).length, 0)
}

export function categoryEmergingCount(categorySlug: string): number {
  return productsForCategory(categorySlug).reduce((s, p) => s + emergingThreats(p).length, 0)
}

// ----------------------------------------------------------------------------
// THREAT BOARD — a flat, deduplicated competitor index ranked by mention
// frequency. Aggregates every competitor across CATEGORIES + PRODUCTS into one
// row each, merging the product surfaces each one threatens. Mention counts are
// MOCKED until the Gong call-analysis + Salesforce pipeline lands (the UI shows
// a data-source disclosure). Numbers are deterministic on slug so the ranking
// is stable across renders/sessions (preserving spatial memory of the grid).
// ----------------------------------------------------------------------------

export const LAST_INDEXED = "2026-05-28"

export interface BoardCompetitor {
  slug: string
  name: string
  abbr: string
  tier: ThreatTier
  categoryName: string
  categorySlug: string
  surfaces: ProductSurface[]
  winRate: string
  winRatePct: number
  lastUpdated: string
  mentions: number
  mentions30d: number // velocity — new mentions in the trailing 30 days
  segments: Segment[] // sales segments this competitor competes in
  segmentUnverified: boolean // true when segments are a default, not authored
  competitor: Competitor // canonical object for the deep-dive
  }

// real-world-ish anchors so the top of the board feels credible
const MENTION_OVERRIDES: Record<string, number> = {
  cloudflare: 384,
  lovable: 271,
  openrouter: 218,
  langchain: 186,
  akamai: 142,
  bolt: 127,
}

// abbreviations that don't fall out of the generic algorithm cleanly
const ABBR_OVERRIDES: Record<string, string> = {
  lovable: "LV",
  cloudflare: "CF",
  openrouter: "OR",
  langchain: "LC",
  bolt: "BLT",
  akamai: "AK",
  "google-cloud": "GCP",
}

function hashStr(s: string): number {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

function abbrFor(name: string): string {
  const slug = slugify(name)
  if (ABBR_OVERRIDES[slug]) return ABBR_OVERRIDES[slug]
  const words = name
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .split(/[\s+/.-]+/)
    .filter(Boolean)
  if (words.length >= 2) return (words[0][0] + words[1][0]).toUpperCase()
  return name.slice(0, 2).toUpperCase()
}

function parsePct(s: string): number {
  const m = s.match(/(\d+)/)
  return m ? Number(m[1]) : 0
}

function mentionsFor(slug: string, winRatePct: number): number {
  if (MENTION_OVERRIDES[slug] != null) return MENTION_OVERRIDES[slug]
  const h = hashStr(slug)
  // weaker win rate ⇒ slightly more chatter; range ~30–250
  return 30 + (h % 170) + Math.round((100 - winRatePct) * 0.4)
}

function velocityFor(slug: string, mentions: number, tier: ThreatTier): number {
  const h = hashStr(slug + "::velocity")
  const base = tier === "emerging" ? 0.18 : 0.07
  const jitter = (h % 13) / 100
  return Math.max(1, Math.round(mentions * (base + jitter)))
}

// ----------------------------------------------------------------------------
// MULTI-SURFACE COMPANY ROLL-UP — a competitor that ships products on many
// Vercel surfaces (Cloudflare Workers, AWS Lambda, Azure Functions, ...) is ONE
// company on the Threat Board, not one card per surface. The per-surface entries
// still live in PRODUCTS so the ecosystem/product views keep them; the board
// merges them into a single company card whose deep-dive is the consolidated
// parent dossier. Companies with a dossier-bearing entry in CATEGORIES reuse
// that slug so the rich object stays canonical; the rest (GCP, Imperva, F5)
// collapse into a single representative card.
// ----------------------------------------------------------------------------
const BOARD_COMPANIES: { slug: string; name: string; abbr: string; match: (name: string) => boolean }[] = [
  { slug: "cloudflare", name: "Cloudflare", abbr: "CF", match: (n) => n.startsWith("Cloudflare") },
  { slug: "aws-amplify", name: "AWS", abbr: "AWS", match: (n) => n.startsWith("AWS") },
  { slug: "azure-swa", name: "Azure", abbr: "AZ", match: (n) => n.startsWith("Azure") },
  { slug: "akamai", name: "Akamai", abbr: "AK", match: (n) => n.startsWith("Akamai") },
  { slug: "fastly", name: "Fastly", abbr: "FY", match: (n) => n.startsWith("Fastly") },
  { slug: "netlify", name: "Netlify", abbr: "NF", match: (n) => n.startsWith("Netlify") },
  { slug: "render", name: "Render", abbr: "RN", match: (n) => n.startsWith("Render") },
  { slug: "railway", name: "Railway", abbr: "RW", match: (n) => n.startsWith("Railway") },
  { slug: "fly-io", name: "Fly.io", abbr: "FL", match: (n) => n.startsWith("Fly.io") || n.startsWith("Fly ") },
  { slug: "gcp", name: "Google Cloud", abbr: "GCP", match: (n) => n.startsWith("GCP") || n.startsWith("Google Cloud") },
  { slug: "langchain", name: "LangChain", abbr: "LC", match: (n) => n.startsWith("LangChain") || n.startsWith("LangGraph") },
  { slug: "imperva", name: "Imperva", abbr: "IM", match: (n) => n.startsWith("Imperva") },
  { slug: "f5", name: "F5", abbr: "F5", match: (n) => n.startsWith("F5") },
]

// Companies that appear ONLY as per-surface products in PRODUCTS (no authored
// CATEGORIES entry) still need a real parent object for the board roll-up and the
// consolidated deep-dive. Synthesize one here so a click on any of their tiles
// lands on a proper parent dossier (with the contested-surface drawers) instead
// of a thin per-surface page.
const SYNTHETIC_PARENTS: Record<string, Competitor> = {
  gcp: comp({
    slug: "gcp",
    name: "Google Cloud",
    what: "Google Cloud's app-platform surfaces — Cloud Run, Cloud CDN, and Cloud Operations — bundled under the GCP account.",
    frame: "We're already on Google Cloud — Cloud Run covers this.",
    threatens: ["Fluid Compute", "Content Delivery", "Observability", "Sandbox"],
    winRate: "70%",
    completeness: 48,
    meta: { founded: "2008", hq: "Mountain View, CA", funding: "Part of Google", employees: "—" },
    disarm:
      "Keep your data and ML on GCP. Vercel BYOC deploys into your own Google Cloud project — best DX, your infra.",
    threatenSignals: [
      { surface: "Fluid Compute", signal: 4, note: "primary" },
      { surface: "Content Delivery", signal: 3 },
      { surface: "Observability", signal: 3 },
      { surface: "Sandbox", signal: 3 },
    ],
    surfaceBattle: [
      {
        surface: "FLUID COMPUTE",
        theyWin: "Cloud Run gives container-native, scale-to-zero compute inside the GCP estate teams already run.",
        weWin: "Framework-defined compute with no Cloud Build / IAM tax to ship a feature — the app configures the infra.",
        note: "DON'T FIGHT THIS",
      },
      {
        surface: "CONTENT DELIVERY",
        theyWin: "Cloud CDN rides Google's global backbone and is bundled into the existing GCP bill.",
        weWin: "Framework-native ISR and on-demand revalidation that ship first on Vercel, no cache rules to hand-wire.",
      },
    ],
  }),
}

// The canonical parent Competitor for a board-company slug: the authored
// CATEGORIES entry when one exists, otherwise a synthetic parent. Returns null
// for slugs that have neither (should not happen for real board companies).
export function getParentCompetitor(slug: string): Competitor | null {
  for (const cat of CATEGORIES) for (const c of cat.competitors) if (c.slug === slug) return c
  return SYNTHETIC_PARENTS[slug] ?? null
}

// Map a (possibly sub-product) competitor to its PARENT company + the surface it
// contests, so a click on a per-surface product tile routes to the parent dossier
// with that surface's matchup drawer open. Returns null for a true standalone
// single-surface competitor, or when the clicked object IS already the canonical
// parent (no reroute needed).
export function resolveSurfaceChild(
  c: Competitor,
): { parent: Competitor; surface: ProductSurface } | null {
  const co = boardCompanyOf(c)
  if (!co) return null
  const parent = getParentCompetitor(co.slug)
  if (!parent || parent === c) return null
  const surface = c.threatens[0]
  if (!surface) return null
  // only reroute when the parent actually exposes this surface as a matchup row
  const ms = resolveMultiSurface(parent)
  if (!ms?.some((m) => m.surface === surface)) return null
  return { parent, surface }
}

// resolve a competitor to its parent board company (canonical slug + display),
// or null when it's a standalone single-surface competitor
function boardCompanyOf(c: Competitor): { slug: string; name: string; abbr: string } | null {
  for (const co of BOARD_COMPANIES) {
    if (c.slug === co.slug || co.match(c.name)) return co
  }
  return null
}

let _boardCache: BoardCompetitor[] | null = null

export function allCompetitors(): BoardCompetitor[] {
  if (_boardCache) return _boardCache
  const map = new Map<string, BoardCompetitor>()
  // company keys whose canonical object came from CATEGORIES — these must not be
  // downgraded or replaced by the thinner per-surface PRODUCTS entries
  const canonical = new Set<string>()

  const ingest = (c: Competitor, categoryName: string, categorySlug: string, isCanonical: boolean) => {
    const co = boardCompanyOf(c)
    const key = co ? co.slug : c.slug
    const statKey = key // mentions/segments/velocity keyed by the company, not the surface
    const existing = map.get(key)
    if (existing) {
      for (const s of c.threatens) {
        if (!existing.surfaces.includes(s)) existing.surfaces.push(s)
      }
      // a per-surface entry may raise tier to emerging, but never downgrade a
      // canonical company's authored tier
      if (tierOf(c) === "emerging" && existing.tier !== "emerging" && !canonical.has(key)) {
        existing.tier = "emerging"
      }
      // prefer the canonical object that carries a full dossier / richer data,
      // but never overwrite an entry that already came from CATEGORIES
      const shouldSwap =
        !canonical.has(key) &&
        ((c.dossier && !existing.competitor.dossier) ||
          (!existing.competitor.dossier && c.completeness > existing.competitor.completeness))
      if (shouldSwap) {
        existing.competitor = c
        existing.categoryName = categoryName
        existing.categorySlug = categorySlug
        existing.winRate = c.winRate
        existing.winRatePct = parsePct(c.winRate)
        existing.lastUpdated = c.lastUpdated
      }
      if (isCanonical) canonical.add(key)
      return
    }
    const winRatePct = parsePct(c.winRate)
    const mentions = mentionsFor(statKey, winRatePct)
    const { segments, unverified } = segmentsFor(statKey)
    map.set(key, {
      slug: key,
      // canonical companies keep their authored name; rolled-up companies with
      // no canonical entry (GCP, Imperva, F5) take the company display name
      name: co ? (isCanonical ? c.name : co.name) : c.name,
      abbr: co ? (isCanonical ? abbrFor(c.name) : co.abbr) : abbrFor(c.name),
      tier: tierOf(c),
      categoryName,
      categorySlug,
      surfaces: [...c.threatens],
      winRate: c.winRate,
      winRatePct,
      lastUpdated: c.lastUpdated,
      mentions,
      mentions30d: velocityFor(statKey, mentions, tierOf(c)),
      segments,
      segmentUnverified: unverified,
      competitor: c,
    })
    if (isCanonical) canonical.add(key)
  }

  // CATEGORIES first so the rich (dossier-bearing) objects become canonical
  for (const cat of CATEGORIES) for (const c of cat.competitors) ingest(c, cat.name, cat.slug, true)
  // synthetic parents (companies with no CATEGORIES entry, e.g. GCP) next, so the
  // board card + deep-dive resolve to a real parent object rather than the first
  // thin per-surface product that happens to roll up under the same slug
  ingest(SYNTHETIC_PARENTS.gcp, "HYPERSCALER-NATIVE", "hyperscaler-native", true)
  for (const p of PRODUCTS) for (const c of p.competitors) ingest(c, p.categoryName, p.categorySlug, false)

  // recompute velocity once tiers are finalized after merging
  _boardCache = Array.from(map.values()).map((b) => ({
    ...b,
    mentions30d: velocityFor(b.slug, b.mentions, b.tier),
  }))
  return _boardCache
}

export function boardCounts(): { total: number; active: number; emerging: number } {
  const all = allCompetitors()
  return {
    total: all.length,
    active: all.filter((b) => b.tier === "active").length,
    emerging: all.filter((b) => b.tier === "emerging").length,
  }
}

// ----------------------------------------------------------------------------
// CALL CARD — the resolved content for the Threat Board quick-reference drawer.
// Assembled from a competitor's authored `callCard` overrides where present,
// otherwise derived from the base battlecard fields. Missing values become "—"
// so an AE can see the gap rather than a hidden row. This is a pure transform
// of already-client-side data — no fetch, renders instantly.
// ----------------------------------------------------------------------------

export interface ResolvedCallCard {
  slug: string
  name: string
  abbr: string
  tier: ThreatTier
  categoryName: string
  threatensLabel: string // e.g. "THREATENS AI GATEWAY"
  threatensSurfaces: string[] // every threatened surface label (for multi-surface tooltip)
  threatensCount: number // how many surfaces this competitor threatens
  // 1 — COMPANY OVERVIEW (4 grounding rows, "—" when unknown)
  companyOverview: { founded: string; hq: string; targetMarket: string; notableMove: string }
  // 2 — PRODUCT OVERVIEW
  productOverview: { whatItIs: string; positioning: string; ourEquivalent: string }
  // 3 — LANDMINES TO LAY (proactive, 2-3)
  landmines: string[]
  // 4 — DISCOVERY QUESTIONS (reactive, up to 3)
  discoveryQuestions: string[]
  // 5 — OBJECTION HANDLING
  objections: { say: string; counter: string }[] // up to 3
  // 6 — WHY WE WIN / WHY WE LOSE
  weWin: string[] // up to 3
  theyWin: string[] // up to 2
  // 7 — PRICING & PACKAGING (drawer punchline)
  pricing: { free: string; freeThreat: ThreatLevel; enterprise: string }
  // 8 — WIN/LOSS SNAPSHOT
  winRate: string
  winRatePct: number
  mentions: number
  trend: "up" | "down" | "flat"
  // legacy fields retained for the copy action + back-compat
  disarm: string | null
  landmine: string | null
  killSheet: { label: string; value: string }[]
}

const DASH = "—"

function dossierStat(c: Competitor, match: RegExp): string | null {
  const s = c.dossier?.capabilities?.stats?.find((st) => match.test(st.label))
  return s?.value ?? null
}

// ----------------------------------------------------------------------------
// PRICING VIEW — the resolved On-Ramp (free tier) + Enterprise head-to-head for
// the deep-dive. Authored `pricing.onRamp` / `pricing.enterprise` win; otherwise
// we derive a sensible, honest version from `plans`. Opaque enterprise pricing
// (the common case) renders "Custom / not public" and is flagged as community-
// reported. This is the single source of truth shared with the call-card drawer.
// ----------------------------------------------------------------------------

export const PRICING_FRAMING =
  "Two tiers matter for positioning: what they give away free (how teams get in and hooked) and what they sell at enterprise (what we actually compete against). The middle is noise."

// ----------------------------------------------------------------------------
// VERCEL ENTERPRISE PRICING — the single source of truth for the Flexible
// Commitment model (published Feb 2026). Every head-to-head's Vercel column and
// Ask Cipher's grounding read from this object, so editing it once updates all
// cards. The thesis: transparent + poolable beats opaque + locked.
// ----------------------------------------------------------------------------

export interface VercelRateGroup {
  group: string
  items: { label: string; rate: string }[]
}

export const VERCEL_ENTERPRISE_PRICING = {
  model: "Enterprise Flexible Commitment",
  structure: "Prepaid balance — $1.00 = 1 unit, drawn down by usage across all products",
  keyProperty:
    "Add products and seats mid-year with no contract amendments; usage draws from one pooled balance",
  transparency: "Published per-unit rate card (public)",
  rateCard: [
    {
      group: "COMPUTE",
      items: [
        { label: "Fluid Active CPU", rate: "$0.128/hr" },
        { label: "Fluid Provisioned Memory", rate: "$0.0106/GB-hr" },
        { label: "Function Invocations", rate: "$0.60 / 1M" },
        { label: "Edge Requests", rate: "$2.00 / 1M" },
      ],
    },
    {
      group: "SANDBOX",
      items: [
        { label: "Sandbox Active CPU", rate: "$0.128/hr" },
        { label: "Sandbox Creations", rate: "$0.0006 / 1K" },
        { label: "Sandbox Storage", rate: "$0.08/GB-hr" },
      ],
    },
    {
      group: "AI GATEWAY",
      items: [{ label: "AI Gateway", rate: "$1.00 / credit (usage-based, BYOK)" }],
    },
    {
      group: "SECURITY",
      items: [
        { label: "BotID Deep Analysis", rate: "$0.001 / request" },
        { label: "Firewall OWASP Requests", rate: "$0.80 / 1M inspected" },
        { label: "Firewall Rate Limit", rate: "$0.50 / 1M allowed" },
      ],
    },
    {
      group: "AGENT / V0 / WORKFLOW",
      items: [
        { label: "Vercel Agent", rate: "$1.00 / credit (usage-based)" },
        { label: "v0", rate: "$1.00 / credit + $100/seat" },
        { label: "Workflow Steps", rate: "$2.50 / 100K steps" },
      ],
    },
    {
      group: "SEATS",
      items: [{ label: "Additional Team Seat", rate: "$100 / seat" }],
    },
  ] as VercelRateGroup[],
} as const

// serialize the pricing reference into grounded text for the Ask Cipher KB
export function vercelPricingText(): string {
  const v = VERCEL_ENTERPRISE_PRICING
  const rate = v.rateCard
    .map((g) => `  ${g.group}: ${g.items.map((i) => `${i.label} ${i.rate}`).join(", ")}`)
    .join("\n")
  return [
    `## VERCEL ENTERPRISE PRICING — ${v.model}`,
    `- Structure: ${v.structure}`,
    `- Key property: ${v.keyProperty}`,
    `- Transparency: ${v.transparency}`,
    `- Published per-unit rate card:`,
    rate,
    `Positioning: This reframes Vercel enterprise pricing from a weakness ("the expensive one") into a structural advantage ("the forecastable one"). One prepaid balance, published rates, and no amendments to add products are the direct answer to opaque, bundled, amendment-heavy enterprise contracts (Cloudflare, AWS). When comparing enterprise pricing, explain the prepaid-balance model, the published rate card, and the no-amendment-to-add-products advantage, then contrast with the competitor's model. The frame: transparent and poolable versus opaque and locked.`,
  ].join("\n")
}

export interface PricingView {
  competitorName: string
  framing: string
  onRamp: {
    offers: string[]
    expansionRead: string
    threat: ThreatLevel
    threatNote: string
  }
  enterprise: {
    vercelProduct: string
    rows: EnterpriseRow[]
    netRead: string
    communityReported: boolean
  }
  // optional structural-pricing callout rendered below the head-to-head table
  // (used for the Cloudflare transparency contrast)
  structuralCallout?: string
}

export function getPricingView(c: Competitor): PricingView {
  const d = c.dossier ?? buildDossier(c)
  const p = d.pricing

  // ON-RAMP — authored wins; else derive from the free plan
  let onRamp = p.onRamp
  if (!onRamp) {
    const freePlan = p.plans.find((pl) => /free|hobby/i.test(pl.name) || /\$0/.test(pl.price))
    const offers = freePlan?.bullets?.length ? freePlan.bullets : [DASH]
    const generous = offers.length >= 4 && offers[0] !== DASH
    onRamp = {
      offers,
      expansionRead: generous
        ? `${c.name}'s free tier lets a team get deep — building real product before they ever talk to sales. That is a bottoms-up land-and-expand motion: they win the user before the deal reaches us.`
        : `${c.name}'s free tier is thin enough that teams hit an upgrade conversation early. That points to an enterprise-sales-led motion closer to ours than a viral bottoms-up threat.`,
      threat: generous ? "MEDIUM" : "LOW",
      threatNote: generous
        ? "Free tier is broad enough to build real product before sales engages."
        : "Free tier forces an upgrade conversation early — limited expansion runway.",
    }
  }

  // ENTERPRISE — authored wins; else derive the standard 8-dimension comparison
  let enterprise = p.enterprise
  if (!enterprise) {
    const entPlan = p.plans.find((pl) => /enterprise/i.test(pl.name))
    const pricingModel = dossierStat(c, /PRICING/i)
    const lockIn = dossierStat(c, /BACKEND|RUNTIME|STACK/i)
    const opaque = !entPlan?.price || /custom|—|contact|unknown|pending/i.test(entPlan?.price ?? "")
    enterprise = {
      vercelProduct: "Vercel Enterprise",
      rows: [
        {
          label: "PRICING MODEL",
          them: pricingModel ?? "Custom / not public",
          us: "Seat + usage, published",
          winner: "wash",
        },
        {
          label: "STARTING ENT PRICE",
          them: opaque ? "Custom / not public" : (entPlan?.price ?? "Custom / not public"),
          us: "Custom, published ranges",
          winner: "us",
        },
        {
          label: "PRICING TRANSPARENCY",
          them: opaque ? "Opaque" : "Published",
          us: "Public list pricing",
          winner: opaque ? "us" : "wash",
        },
        {
          label: "SEATS / USAGE",
          them: pricingModel ?? "Custom / not public",
          us: "Seats + metered usage",
          winner: "wash",
        },
        {
          label: "SUPPORT MODEL",
          them: "Custom SLA",
          us: "99.99% SLA, dedicated CSM",
          winner: "us",
        },
        {
          label: "DEPLOYMENT",
          them: lockIn ?? "Managed only",
          us: "Managed + BYOC",
          winner: "us",
        },
        {
          label: "HIDDEN COSTS",
          them: entPlan?.hiddenCost && !/pending|unknown/i.test(entPlan.hiddenCost)
            ? entPlan.hiddenCost
            : "Not disclosed",
          us: "Usage overages, visible",
          winner: "wash",
        },
        {
          label: "CONTRACT FLEXIBILITY",
          them: "Annual lock (typical)",
          us: "Annual with flexible ramp",
          winner: "us",
        },
      ],
      netRead: `Enterprise pricing for ${c.name} is ${opaque ? "not public" : "published"}. We compete on transparency, a published SLA, and BYOC. Comparison uses community-reported figures and should be verified in the data-accuracy pass.`,
      communityReported: true,
    }
  }

  // STRUCTURAL FRAMING — lead every head-to-head with the Flexible Commitment
  // advantages, not just per-unit prices. Detect whether the competitor runs an
  // opaque / bundled enterprise model so the three structural rows light up blue.
  const entPlanTop = p.plans.find((pl) => /enterprise/i.test(pl.name))
  const pricingModelTop = dossierStat(c, /PRICING/i)
  const opaqueTop =
    !entPlanTop?.price ||
    /custom|—|contact|unknown|pending|opaque|bundle|quote/i.test(
      `${entPlanTop?.price ?? ""} ${pricingModelTop ?? ""}`,
    )

  const structuralRows: EnterpriseRow[] = [
    {
      label: "PRICING STRUCTURE",
      them: opaqueTop ? "Bundled, negotiated per deal" : (pricingModelTop ?? "Custom annual contract"),
      us: "Prepaid balance, one pool across all products",
      winner: opaqueTop ? "us" : "wash",
    },
    {
      label: "TRANSPARENCY",
      them: opaqueTop ? "Custom / opaque" : "Published",
      us: "Published per-unit rate card",
      winner: opaqueTop ? "us" : "wash",
    },
    {
      label: "ADDING PRODUCTS MID-CONTRACT",
      them: "Contract amendment required",
      us: "No amendment needed, draws from balance",
      winner: "us",
    },
  ]
  // dedupe: drop any existing row whose label collides with a structural one
  const structuralLabels = new Set(structuralRows.map((r) => r.label))
  const existingRows = enterprise.rows.filter((r) => !structuralLabels.has(r.label))

  // Cloudflare gets the sharpest transparency-contrast callout below the table
  const structuralCallout = /cloudflare/i.test(c.name)
    ? "Cloudflare's enterprise pricing is an opaque bundle, with Bot Management alone running 20-35% of contract value. Vercel publishes a per-unit rate card and pools all spend into one prepaid balance. The contrast: Cloudflare makes you negotiate a bundle and amend the contract to add products. Vercel makes you commit once and draw down across everything. Transparent and poolable versus opaque and locked."
    : undefined

  return {
    competitorName: c.name,
    framing: PRICING_FRAMING,
    onRamp,
    enterprise: {
      vercelProduct: enterprise.vercelProduct,
      rows: [...structuralRows, ...existingRows],
      netRead: enterprise.netRead,
      communityReported: enterprise.communityReported ?? false,
    },
    structuralCallout,
  }
}

export function getCallCard(b: BoardCompetitor): ResolvedCallCard {
  const c = b.competitor

  // THREATENS label — primary surface(s), capped at two for the header line.
  // The full list + count drive the multi-surface "THREATENS N SURFACES" tooltip.
  const threatensSurfaces = b.surfaces.map((s) => SURFACE_LABEL[s] ?? s)
  const threatensCount = threatensSurfaces.length
  const surfaceNames = threatensSurfaces.slice(0, 2)
  const threatensLabel = surfaceNames.length
    ? `THREATENS ${surfaceNames.join(" + ").toUpperCase()}`
    : "THREAT"

  // OBJECTIONS — authored pairs win; otherwise derive up to three speakable rows
  let objections = c.callCard?.objections?.slice(0, 3) ?? []
  if (objections.length === 0) {
    const derived: { say: string; counter: string }[] = []
    if (c.frame && c.disarm) derived.push({ say: c.frame, counter: c.disarm })
    if (c.whereWeWin[0]) derived.push({ say: `We're already invested in ${c.name}.`, counter: c.whereWeWin[0] })
    if (c.whereTheyWin[0] && c.whereWeWin[1])
      derived.push({ say: `${c.whereTheyWin[0]}.`.replace(/\.\.$/, "."), counter: c.whereWeWin[1] })
    objections = derived.slice(0, 3)
  }

  // KILL SHEET — authored rows win; otherwise derive the six weaponizable facts
  let killSheet = c.callCard?.killSheet?.slice(0, 6) ?? []
  if (killSheet.length === 0) {
    killSheet = [
      { label: "PRICING MODEL", value: dossierStat(c, /PRICING/i) ?? DASH },
      { label: "BIGGEST GAP", value: c.dossier?.limitations?.[0]?.title ?? DASH },
      { label: "LOCK-IN", value: dossierStat(c, /BACKEND|RUNTIME|STACK/i) ?? DASH },
      { label: "BEST FIT FOR THEM", value: c.whereTheyWin[0] ?? DASH },
      { label: "WALK AWAY IF", value: c.disqualifiers[0] ?? DASH },
      {
        label: "OUR EQUIVALENT",
        value: b.surfaces.length ? b.surfaces.map((s) => SURFACE_LABEL[s] ?? s).slice(0, 2).join(", ") : DASH,
      },
    ]
  }

  // TREND — emerging cards are rising by definition; otherwise use 30d velocity
  const ratio = b.mentions > 0 ? b.mentions30d / b.mentions : 0
  const trend: ResolvedCallCard["trend"] =
    b.tier === "emerging" || ratio >= 0.1 ? "up" : ratio < 0.04 ? "down" : "flat"

  // COMPANY OVERVIEW — grounding facts; target market / notable move are authored
  const companyOverview = {
    founded: c.meta.founded || DASH,
    hq: c.meta.hq || DASH,
    targetMarket: c.callCard?.companyOverview?.targetMarket ?? DASH,
    notableMove: c.callCard?.companyOverview?.notableMove ?? DASH,
  }

  // PRODUCT OVERVIEW — what it is, how they pitch it, our equivalent
  const ourEquivalent =
    c.callCard?.productOverview?.ourEquivalent ??
    (b.surfaces.length ? b.surfaces.map((s) => SURFACE_LABEL[s] ?? s).slice(0, 2).join(", ") : DASH)
  const productOverview = {
    whatItIs: c.callCard?.productOverview?.whatItIs ?? c.what ?? DASH,
    positioning: c.callCard?.productOverview?.positioning ?? DASH,
    ourEquivalent,
  }

  // LANDMINES — proactive frames to lay early. Authored only; "—" when absent so
  // the gap is visible rather than faked from defensive material.
  const landmines = c.callCard?.landmines?.slice(0, 3) ?? []

  // DISCOVERY QUESTIONS — reactive probes. Authored win; else real base questions;
  // else the legacy single landmine seeds one row.
  let discoveryQuestions = c.callCard?.discoveryQuestions?.slice(0, 3) ?? []
  if (discoveryQuestions.length === 0) {
    const fromBase = c.questions.slice(0, 3).map((q) => q.text)
    discoveryQuestions = fromBase.length ? fromBase : c.callCard?.landmine ? [c.callCard.landmine] : []
  }

  // PRICING PUNCHLINE — authored wins; else condense the shared PricingView
  const pricingPunch = c.callCard?.pricingPunch
  const pv = pricingPunch?.free && pricingPunch?.enterprise ? null : getPricingView(c)
  const usWins = pv ? pv.enterprise.rows.filter((r) => r.winner === "us").length : 0
  const pricing = {
    free:
      pricingPunch?.free ??
      (pv && pv.onRamp.offers[0] !== DASH
        ? `${pv.onRamp.offers.length} free inclusions — ${pv.onRamp.threat} on-ramp threat.`
        : DASH),
    freeThreat: (pricingPunch?.freeThreat ?? pv?.onRamp.threat ?? "LOW") as ThreatLevel,
    enterprise:
      pricingPunch?.enterprise ??
      (pv
        ? `Enterprise ${pv.enterprise.communityReported ? "pricing opaque" : "pricing published"}; ${usWins} of ${pv.enterprise.rows.length} dimensions favor Vercel.`
        : DASH),
  }

  return {
    slug: b.slug,
    name: b.name,
    abbr: b.abbr,
    tier: b.tier,
    categoryName: b.categoryName,
    threatensLabel,
    threatensSurfaces,
    threatensCount,
    companyOverview,
    productOverview,
    landmines,
    discoveryQuestions,
    objections,
    weWin: c.whereWeWin.slice(0, 3),
    theyWin: c.whereTheyWin.slice(0, 2),
    pricing,
    winRate: b.winRate,
    winRatePct: b.winRatePct,
    mentions: b.mentions,
    trend,
    // legacy
    disarm: c.disarm?.trim() || null,
    landmine: c.callCard?.landmine ?? c.questions[0]?.text ?? null,
    killSheet,
  }
}

// ----------------------------------------------------------------------------
// DOSSIER GENERATOR — synthesizes a full CompetitorDossier from a competitor's
// base fields so EVERY card renders in the production (Lovable) format. A card
// that authors its own `dossier` overrides this entirely. This guarantees a
// consistent 16-section layout while real data is filled in over time.
// ----------------------------------------------------------------------------

// persona -> team, so generated discovery questions carry team tags
const PERSONA_TEAM: Record<Persona, Team> = {
  CTO: "LEADERSHIP",
  CIO: "LEADERSHIP",
  CISO: "SECURITY",
  "VP ENG": "LEADERSHIP",
  "VP PRODUCT": "LEADERSHIP",
  "HEAD OF AI": "AI/ML",
  "PLATFORM LEAD": "PLATFORM",
  "ENG MANAGER": "LEADERSHIP",
  "STAFF ENGINEER": "BACKEND",
  "AI/ML LEAD": "AI/ML",
  "SECURITY LEAD": "SECURITY",
  "DEVOPS LEAD": "DEVOPS",
  "IC ENGINEER": "BACKEND",
  "FRONTEND DEV": "FRONTEND",
  "AI/ML ENGINEER": "AI/ML",
  DESIGNER: "DESIGN",
  "DEVELOPER ADVOCATE": "DEVREL",
}

// derive a short uppercase headline from a sentence-length phrase
function toCardTitle(phrase: string): string {
  const clause = phrase.split(/[,:—–-]/)[0].trim()
  const words = clause.split(/\s+/).slice(0, 6).join(" ")
  return words.toUpperCase()
}

function confidenceLabel(completeness: number): string {
  if (completeness >= 80) return "HIGH"
  if (completeness >= 60) return "MEDIUM"
  return "LOW"
}

export function buildDossier(c: Competitor): CompetitorDossier {
  const tier = tierOf(c)
  const surfaceCount = c.threatens.length
  const surfaceWord = surfaceCount === 1 ? "surface" : "surfaces"

  return {
    subtitle: c.what,
    heroMeta: [
      { label: "FOUNDED", value: c.meta.founded },
      { label: "HQ", value: c.meta.hq },
      { label: "FUNDING", value: c.meta.funding },
      { label: "EMPLOYEES", value: c.meta.employees },
    ],
    snapshot: [
      { label: "WIN RATE", value: c.winRate, sub: "vs Vercel" },
      { label: "THREAT TIER", value: tier.toUpperCase() },
      { label: "FOUNDED", value: c.meta.founded },
      { label: "HQ", value: c.meta.hq },
      { label: "FUNDING", value: c.meta.funding },
      { label: "HEADCOUNT", value: c.meta.employees },
      { label: "SURFACES HIT", value: String(surfaceCount), sub: `${surfaceWord} threatened` },
      { label: "CARD COMPLETE", value: `${c.completeness}%` },
    ],
    frame: c.frame,
    threatenIntro: `${c.name} competes with Vercel across ${surfaceCount} product ${surfaceWord}: ${c.threatens.join(", ")}.`,
    // multi-surface weighting (undefined for single-surface competitors)
    threatenSignals: c.threatenSignals,
    surfaceBattle: c.surfaceBattle,
    capabilities: {
      prose: `${c.what} ${c.theirProof}`,
      stats: [
        { label: "HEADQUARTERS", value: c.meta.hq },
        { label: "FOUNDED", value: c.meta.founded },
        { label: "FUNDING", value: c.meta.funding },
        { label: "HEADCOUNT", value: c.meta.employees },
        { label: "WIN RATE VS VERCEL", value: c.winRate },
        { label: "THREAT TIER", value: tier.toUpperCase() },
        { label: "SURFACES THREATENED", value: String(surfaceCount) },
        { label: "FIELD SIGNAL", value: c.mentions ?? "—" },
      ],
    },
    // Vercel's advantages are the competitor's gaps — surface them as limitations
    limitations: c.whereWeWin.map((w) => ({
      status: "REPORTED" as LimitationStatus,
      title: toCardTitle(w),
      body: w,
    })),
    forumSignal: {
      sentiment: {
        up: { label: "ADVOCATES", points: [40, 44, 48, 52, 57, 61, 65, 69, 73, 77, 81, 85] },
        down: { label: "SKEPTICS", points: [64, 60, 57, 53, 49, 46, 42, 39, 35, 32, 29, 26] },
      },
      praise: { quote: c.theirProof, cite: "FIELD SIGNAL" },
      complaint: { quote: c.ourProof, cite: "VERCEL FIELD NOTES" },
      migration: c.disarm,
    },
    pricing: {
      plans: [
        {
          name: "ENTRY",
          price: "—",
          bullets: ["Pricing detail pending research", "Scaffolded in standard format"],
          hiddenCost: "PENDING",
        },
        {
          name: "TEAM",
          price: "—",
          bullets: ["Pricing detail pending research", "To be captured in accuracy pass"],
          hiddenCost: "PENDING",
        },
        {
          name: "ENTERPRISE",
          price: "Custom",
          bullets: ["Contract-based", "Detail pending research"],
          hiddenCost: "PENDING",
        },
      ],
      callout: `Pricing for ${c.name} has not been captured in detail yet. This section is scaffolded in the standard battlecard format and will be filled during the data-accuracy pass.`,
    },
    marketPosition: {
      arr: [
        { date: "FY23", value: "—", pct: 25 },
        { date: "FY24", value: "—", pct: 50 },
        { date: "FY25", value: "—", pct: 75 },
        { date: "FY26", value: "—", pct: 100 },
      ],
      cards: [
        { title: "HEADQUARTERS", body: c.meta.hq },
        { title: "FOUNDED", body: c.meta.founded },
        { title: "FUNDING RAISED", body: c.meta.funding },
        { title: "HEADCOUNT", body: c.meta.employees },
      ],
    },
    whereTheyWin: c.whereTheyWin.map((w) => ({ title: toCardTitle(w), body: w })),
    whereWeWin: c.whereWeWin.map((w) => ({ title: toCardTitle(w), body: w })),
    ties: `Both ${c.name} and Vercel are competing for the same workloads, and both can produce a credible result for a prospect. Naming exactly where the two genuinely overlap is what makes the rest of this card believable — that detail is being finalized in the data-accuracy pass.`,
    disarm: c.disarm,
    disqualifiers: c.disqualifiers,
    questions: c.questions.map((q) => {
      const teams = Array.from(new Set(q.personas.map((p) => PERSONA_TEAM[p]))) as Team[]
      return { text: q.text, teams }
    }),
    sources: [
      {
        group: "STATUS",
        links: [
          "Scaffolded in standard battlecard format",
          "Sources pending data-accuracy pass",
        ],
      },
    ],
    cardMeta: [
      { label: "CARD CONFIDENCE", value: confidenceLabel(c.completeness) },
      { label: "COMPLETENESS", value: `${c.completeness}%` },
      { label: "LAST UPDATED", value: c.lastUpdated },
      { label: "CARD OWNER", value: c.owner },
      { label: "THREAT TIER", value: tier.toUpperCase() },
      { label: "TECHNICAL REVIEWER", value: "Miguel Caballero" },
    ],
  }
}
