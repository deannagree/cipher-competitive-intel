"use client"

import { useCallback, useEffect, useState } from "react"
import useSWR from "swr"
import { AnimatePresence, motion } from "motion/react"
import { CustomCursor } from "@/components/custom-cursor"
import { SplashScreen } from "@/components/splash-screen"
import { AppHeader } from "@/components/app-header"
import { TopNav } from "@/components/top-nav"
import { ThreatBoard } from "@/components/threat-board"
import { TheFloor } from "@/components/the-floor"
import { WarpTransition } from "@/components/warp-transition"
import { BattlecardGrid } from "@/components/battlecard-grid"
import { ProductBattlecard } from "@/components/product-battlecard"
import { CompetitorDetail } from "@/components/competitor-detail"
import { CommandPalette } from "@/components/command-palette"
import { AskCipherPage } from "@/components/ask-cipher"
import { SignalsView } from "@/components/signals-view"
import { FeedbackProvider } from "@/components/feedback/feedback-provider"
import { Sound } from "@/lib/sound"
import { getCategory, resolveSurfaceChild, type BoardCompetitor, type Category, type Competitor, type ProductBattlecard as ProductBattlecardData, type Team, type ProductSurface, type Segment } from "@/lib/data"

type View = "board" | "signals" | "floor" | "launch" | "warp" | "grid" | "product" | "detail" | "ask"

const overridesFetcher = (url: string) =>
  fetch(url).then((r) => (r.ok ? r.json() : Promise.reject(new Error("failed"))))
type DetailReturn = "grid" | "product" | "board"

export default function Page() {
  const [view, setView] = useState<View>("board")
  const [category, setCategory] = useState<Category | null>(null)
  const [product, setProduct] = useState<ProductBattlecardData | null>(null)
  const [competitor, setCompetitor] = useState<Competitor | null>(null)
  // when navigating from a search sub-result, auto-open this surface's matchup drawer
  const [detailSurface, setDetailSurface] = useState<ProductSurface | null>(null)
  // which screen the deep-dive should return to
  const [detailReturn, setDetailReturn] = useState<DetailReturn>("grid")
  const [soundOn, setSoundOn] = useState(false)
  // intro splash plays before the board on first load
  const [showSplash, setShowSplash] = useState(true)

  // command palette
  const [searchOpen, setSearchOpen] = useState(false)
  const [seedQuery, setSeedQuery] = useState("")
  // message to auto-send when the Ask Cipher page opens (from the board drawer)
  const [askPrompt, setAskPrompt] = useState<string | null>(null)
  // floor filter applied from the palette (remount key forces a clean reset)
  const [floorSurface, setFloorSurface] = useState<ProductSurface | null>(null)
  const [floorTeam, setFloorTeam] = useState<Team | null>(null)
  const [floorKey, setFloorKey] = useState(0)
  // segment filter applied to the board from the palette (remount key re-seeds it)
  const [boardSegment, setBoardSegment] = useState<Segment | null>(null)
  const [boardKey, setBoardKey] = useState(0)

  // live Gong/SFDC mention counts from Snowflake; powers the board's MENTION
  // FREQUENCY ranking and the Signals surface (shared SWR cache)
  const { data: overridesData } = useSWR<{
    ok: boolean
    overrides: Record<string, { mentions: number; mentions30d: number }>
  }>("/api/signals/overrides", overridesFetcher, { revalidateOnFocus: false })
  const liveMentions = overridesData?.ok ? overridesData.overrides : null

  // which top-level surface the user is in (board · signals · ecosystem · ask)
  const surface: "board" | "signals" | "ecosystem" | "ask" =
    view === "ask"
      ? "ask"
      : view === "signals"
        ? "signals"
        : view === "board" || (view === "detail" && detailReturn === "board")
          ? "board"
          : "ecosystem"

  const goBoard = useCallback(() => {
    setView("board")
    setCompetitor(null)
  }, [])

  const goSignals = useCallback(() => {
    setView("signals")
    setCompetitor(null)
  }, [])

  const goEcosystem = useCallback(() => {
    setView("floor")
    setCompetitor(null)
  }, [])

  const goAsk = useCallback(() => {
    setView("ask")
    setCompetitor(null)
  }, [])

  const openSearch = useCallback((seed = "") => {
    setSeedQuery(seed)
    setSearchOpen(true)
  }, [])

  // Escape navigates back one level (palette + Ask Cipher handle their own ESC)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (searchOpen) return
      if (e.key === "Escape") {
        if (view === "detail") setView(detailReturn)
        else if (view === "product") setView("grid")
        else if (view === "grid" || view === "floor" || view === "ask" || view === "signals") goBoard()
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [view, goBoard, searchOpen, detailReturn])

  // ⌘K palette · ⌘1/⌘2 page jumps · ⌘J Ask Cipher · type-to-open on board/floor
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey
      if (mod && e.key.toLowerCase() === "k") {
        e.preventDefault()
        if (searchOpen) setSearchOpen(false)
        else openSearch("")
        return
      }
      if (mod && e.key === "1") {
        e.preventDefault()
        goBoard()
        return
      }
      if (mod && e.key === "2") {
        e.preventDefault()
        goEcosystem()
        return
      }
      if (mod && e.key.toLowerCase() === "j") {
        e.preventDefault()
        // ⌘J navigates to the Ask Cipher page (toggles back to the board if
        // you're already there)
        setView((v) => (v === "ask" ? "board" : "ask"))
        return
      }
      if (searchOpen) return
      // type-to-open: only on the board or floor, single printable char, no
      // modifiers, and not already typing in a field
      if (view !== "floor" && view !== "board") return
      if (e.metaKey || e.ctrlKey || e.altKey) return
      const el = document.activeElement
      if (el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA")) return
      if (e.key.length === 1 && /[a-zA-Z0-9]/.test(e.key)) {
        openSearch(e.key)
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [view, searchOpen, openSearch, goBoard, goEcosystem])

  const handleSelectCategory = (cat: Category) => {
    setCategory(cat)
    if (soundOn) Sound.thunk()
    setView("launch")
    // tile expands (200ms) + black beat (100ms) -> warp
    window.setTimeout(() => {
      if (soundOn) Sound.whoosh()
      setView("warp")
    }, 320)
  }

  const handleSelectProduct = (p: ProductBattlecardData) => {
    if (soundOn) Sound.thunk()
    setProduct(p)
    setView("product")
  }

  const handleSelectCompetitorFromProduct = (c: Competitor) => {
    if (soundOn) Sound.thunk()
    // A per-surface product tile (e.g. "Cloudflare AI Gateway", "Netlify
    // Functions") is never its own destination — route to the PARENT company
    // dossier and auto-open that surface's matchup drawer. Standalone
    // single-surface competitors (E2B, OpenRouter, ...) open directly.
    const child = resolveSurfaceChild(c)
    if (child) {
      setCompetitor(child.parent)
      setDetailSurface(child.surface)
    } else {
      setCompetitor(c)
      setDetailSurface(null)
    }
    setDetailReturn("product")
    setView("detail")
  }

  // Threat Board → deep-dive (returns to the board)
  const handleSelectFromBoard = (b: BoardCompetitor) => {
    if (soundOn) Sound.thunk()
    setCategory(getCategory(b.categorySlug) ?? null)
    setCompetitor(b.competitor)
    setDetailSurface(null)
    setDetailReturn("board")
    setView("detail")
  }

  // Threat Board drawer → Ask Cipher page, pre-filled with the competitor
  const handleAskFromBoard = (b: BoardCompetitor) => {
    setAskPrompt(`Tell me more about ${b.name}`)
    goAsk()
  }

  // ---- palette navigation (skips the warp, fast crossfade) ----
  const navCompetitor = (cat: Category, c: Competitor) => {
    setSearchOpen(false)
    setCategory(cat)
    // a per-surface product reached from search also routes to its parent dossier
    const child = resolveSurfaceChild(c)
    if (child) {
      setCompetitor(child.parent)
      setDetailSurface(child.surface)
    } else {
      setCompetitor(c)
      setDetailSurface(null)
    }
    setDetailReturn("grid")
    setView("detail")
  }
  // palette sub-result → open the parent card AND auto-open the surface matchup
  const navSurfaceChild = (cat: Category, c: Competitor, surface: ProductSurface) => {
    setSearchOpen(false)
    setCategory(cat)
    setCompetitor(c)
    setDetailSurface(surface)
    setDetailReturn("grid")
    setView("detail")
  }
  const navCategory = (cat: Category) => {
    setSearchOpen(false)
    setCategory(cat)
    setView("grid")
  }
  const navProduct = (p: ProductBattlecardData) => {
    setSearchOpen(false)
    setCategory(getCategory(p.categorySlug) ?? null)
    setProduct(p)
    setView("product")
  }
  const navSurface = (surfaceFilter: ProductSurface) => {
    setSearchOpen(false)
    setCompetitor(null)
    setFloorSurface(surfaceFilter)
    setFloorTeam(null)
    setFloorKey((k) => k + 1)
    setView("floor")
  }
  const navTeam = (team: Team) => {
    setSearchOpen(false)
    setCompetitor(null)
    setFloorSurface(null)
    setFloorTeam(team)
    setFloorKey((k) => k + 1)
    setView("floor")
  }
  const navSegment = (seg: Segment) => {
    setSearchOpen(false)
    setCompetitor(null)
    setBoardSegment(seg)
    setBoardKey((k) => k + 1)
    goBoard()
  }

  const detailBackLabel =
    detailReturn === "board"
      ? "THREAT BOARD"
      : detailReturn === "product" && product
        ? `${product.name}`
        : category
          ? `ALL ${category.name}`
          : "BACK"

  return (
    <FeedbackProvider>
    <main className="flex h-dvh flex-col overflow-hidden bg-black">
      <AnimatePresence>
        {showSplash && (
          <SplashScreen
            key="splash"
            onEnter={() => {
              if (soundOn) Sound.thunk()
              setShowSplash(false)
            }}
          />
        )}
      </AnimatePresence>

      <div className="film-grain" aria-hidden />
      <CustomCursor />

      <AppHeader
        soundOn={soundOn}
        onToggleSound={() => setSoundOn((s) => !s)}
        onOpenSearch={() => openSearch("")}
      />

      <TopNav active={surface} onBoard={goBoard} onSignals={goSignals} onEcosystem={goEcosystem} onAsk={goAsk} />

      <div className="relative flex flex-1 flex-col overflow-hidden">
        {/* TOP-LEVEL SURFACE CROSSFADE (200ms) */}
        <AnimatePresence>
          {surface === "board" && (
            <motion.div
              key="surface-board"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2, ease: "easeOut" }}
              className="absolute inset-0"
            >
              <ThreatBoard
                key={`board-${boardKey}`}
                onSelectCompetitor={handleSelectFromBoard}
                onAskCompetitor={handleAskFromBoard}
                onGoEcosystem={goEcosystem}
                keyboardEnabled={view === "board" && !searchOpen}
                initialSegment={boardSegment}
                liveMentions={liveMentions}
              />
            </motion.div>
          )}

          {surface === "signals" && (
            <motion.div
              key="surface-signals"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2, ease: "easeOut" }}
              className="absolute inset-0"
            >
              <SignalsView />
            </motion.div>
          )}

          {surface === "ask" && (
            <motion.div
              key="surface-ask"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2, ease: "easeOut" }}
              className="absolute inset-0"
            >
              <AskCipherPage prefill={askPrompt} onPrefillConsumed={() => setAskPrompt(null)} />
            </motion.div>
          )}

          {surface === "ecosystem" && (
            <motion.div
              key="surface-ecosystem"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2, ease: "easeOut" }}
              className="absolute inset-0 flex flex-col overflow-hidden"
            >
              {/* FLOOR */}
              {(view === "floor" || view === "launch") && (
                <TheFloor
                  key={floorKey}
                  onSelect={handleSelectCategory}
                  soundOn={soundOn}
                  onHoverSound={Sound.hover}
                  initialSurface={floorSurface}
                  initialTeam={floorTeam}
                  keyboardEnabled={!searchOpen}
                />
              )}

              {/* LAUNCH — expanding panel from center */}
              <AnimatePresence>
                {view === "launch" && (
                  <motion.div
                    initial={{ scale: 0.05, opacity: 0.9 }}
                    animate={{ scale: 1, opacity: 1 }}
                    transition={{ duration: 0.2, ease: "easeIn" }}
                    className="absolute inset-0 z-[8000] flex items-center justify-center bg-black"
                    style={{ boxShadow: "inset 0 0 0 1px #0070f3" }}
                  >
                    <span className="font-sans text-5xl font-black uppercase tracking-tighter text-[#0070f3] lg:text-7xl">
                      {category?.name}
                    </span>
                  </motion.div>
                )}
              </AnimatePresence>

              {/* WARP */}
              {view === "warp" && <WarpTransition onComplete={() => setView("grid")} />}

              {/* GRID — category page (mounted under product/detail when returning to grid) */}
              {category &&
                (view === "grid" || (view === "detail" && detailReturn === "grid")) && (
                  <BattlecardGrid
                    category={category}
                    onBack={goEcosystem}
                    onSelectProduct={handleSelectProduct}
                  />
                )}

              {/* PRODUCT — product battlecard (mounted under detail when returning to product) */}
              {product &&
                (view === "product" || (view === "detail" && detailReturn === "product")) && (
                  <ProductBattlecard
                    product={product}
                    onBack={() => setView("grid")}
                    onSelect={handleSelectCompetitorFromProduct}
                  />
                )}
            </motion.div>
          )}
        </AnimatePresence>

        {/* DETAIL — shared overlay across both surfaces */}
        <AnimatePresence>
          {view === "detail" && competitor && (
            <CompetitorDetail
              competitor={competitor}
              categoryName={detailBackLabel}
              onBack={() => setView(detailReturn)}
              initialSurface={detailSurface}
            />
          )}
        </AnimatePresence>
      </div>

      <CommandPalette
        open={searchOpen}
        initialQuery={seedQuery}
        onClose={() => setSearchOpen(false)}
        onOpenCompetitor={navCompetitor}
        onOpenSurfaceChild={navSurfaceChild}
        onOpenCategory={navCategory}
        onOpenProduct={navProduct}
        onApplySurface={navSurface}
        onApplyTeam={navTeam}
        onApplySegment={navSegment}
      />
    </main>
    </FeedbackProvider>
  )
}
