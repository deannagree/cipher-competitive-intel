"use client"

import { Flag, Search, Volume2, VolumeX } from "lucide-react"
import { CipherMark } from "./cipher-mark"
import { useFeedback } from "./feedback/feedback-provider"
import { CURRENT_USER } from "@/lib/feedback"

export function AppHeader({
  soundOn,
  onToggleSound,
  onOpenSearch,
}: {
  soundOn: boolean
  onToggleSound: () => void
  onOpenSearch: () => void
}) {
  const { openFeedback } = useFeedback()
  return (
    <header className="flex h-[60px] shrink-0 items-center justify-between border-b border-[#262626] px-6">
      <div className="flex items-center gap-3">
        <CipherMark className="h-7 w-7 text-[#fafafa]" />
        <span className="font-sans text-[16px] font-medium leading-none text-[#fafafa]">
          Cipher
        </span>
        <span className="font-mono text-[10px] uppercase leading-none tracking-[0.2em] text-[#525252]">
          Competitive Intel
        </span>
      </div>

      <div className="flex items-center gap-4">
        <button
          onClick={() => openFeedback({ type: "new-competitor", source: "Global header" })}
          data-interactive
          className="flex items-center gap-1.5 border border-[#262626] px-2 py-1.5 transition-all duration-300 hover:border-[#0070f3] hover:bg-[#0a0a0a] focus:outline-none"
          aria-label="Submit intel"
        >
          <Flag className="h-3.5 w-3.5 text-[#0070f3]" aria-hidden />
          <span className="font-mono text-[10px] uppercase tracking-[0.15em] text-[#a1a1a1]">
            Intel
          </span>
        </button>

        <button
          onClick={onOpenSearch}
          data-interactive
          className="flex items-center gap-2 border border-transparent px-2 py-1.5 transition-all duration-300 hover:border-[#262626] hover:bg-[#0a0a0a] focus:outline-none"
          aria-label="Open search palette"
        >
          <Search className="h-4 w-4 text-[#525252]" aria-hidden />
          <span className="hidden font-mono text-[11px] uppercase tracking-[0.15em] text-[#525252] sm:inline">
            Search
          </span>
          <span className="hidden border border-[#262626] px-1.5 py-0.5 font-mono text-[10px] uppercase leading-none text-[#525252] sm:inline">
            ⌘K
          </span>
        </button>

        <button
          onClick={onToggleSound}
          className="text-[#525252] transition-colors hover:text-[#fafafa]"
          aria-label={soundOn ? "Mute sound" : "Enable sound"}
          data-interactive
        >
          {soundOn ? (
            <Volume2 className="h-4 w-4" />
          ) : (
            <VolumeX className="h-4 w-4" />
          )}
        </button>

        <div
          className="flex h-7 w-7 items-center justify-center border border-[#262626] bg-[#171717] font-mono text-[10px] text-[#a1a1a1]"
          aria-label={`Signed in as ${CURRENT_USER.name}`}
        >
          {CURRENT_USER.initials}
        </div>
      </div>
    </header>
  )
}
