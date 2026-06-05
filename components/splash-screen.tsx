"use client"

import { useEffect } from "react"
import { motion } from "motion/react"

/**
 * Intro splash: pure black → the blue "C" powers on, centered → it slides left,
 * dragging "IPHER" into existence behind it (a continuous width-reveal, not
 * per-letter fades) → tagline → ENTER affordance. Click ENTER or press Enter to
 * drop into the Threat Board.
 *
 * The slide mechanic: the wordmark is a single centered flex row. The "IPHER"
 * wrapper animates its width from 0 → its measured natural width with overflow
 * hidden, so the flex centering pushes the C leftward and uncovers the letters
 * left-to-right as one continuous motion.
 */
export function SplashScreen({ onEnter }: { onEnter: () => void }) {
  // Enter / Return key drops into the app
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Enter") {
        e.preventDefault()
        onEnter()
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [onEnter])

  return (
    <motion.div
      className="fixed inset-0 z-[100] flex flex-col items-center justify-center bg-black"
      initial={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.45, ease: "easeInOut" }}
    >
      {/* hero lockup */}
      <div className="flex select-none items-center font-[family-name:var(--font-display)] font-bold leading-none tracking-[-0.02em] text-[88px] sm:text-[140px] md:text-[180px]">
        {/* Cipher logo mark — squared bracket-cut C, scaled so its bars match the cap height of "IPHER" */}
        <motion.svg
          viewBox="96 96 320 320"
          xmlns="http://www.w3.org/2000/svg"
          aria-hidden
          className="block"
          style={{ height: "0.7em", width: "0.7em", marginRight: "0.06em" }}
          initial={{ opacity: 0, scale: 0.92 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ delay: 0.2, duration: 0.6, ease: "easeOut" }}
        >
          <path
            d="M 96 96 L 416 96 L 416 192 L 192 192 L 192 320 L 416 320 L 416 416 L 96 416 Z"
            fill="#0070F3"
          />
        </motion.svg>
        <motion.span
          className="overflow-hidden whitespace-nowrap text-[#fafafa]"
          initial={{ width: 0 }}
          animate={{ width: "auto" }}
          transition={{ delay: 1.3, duration: 1.6, ease: [0.16, 1, 0.3, 1] }}
        >
          IPHER
        </motion.span>
      </div>

      {/* tagline */}
      <motion.p
        className="mt-6 font-mono text-[12px] uppercase tracking-[0.3em] text-[#525252] sm:text-[13px]"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 3.1, duration: 0.7, ease: "easeOut" }}
      >
        Competitive Intel
      </motion.p>

      {/* ENTER */}
      <motion.div
        className="mt-12 flex flex-col items-center gap-4"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 3.8, duration: 0.6, ease: "easeOut" }}
      >
        <button
          type="button"
          onClick={onEnter}
          data-interactive
          className="enter-cta border border-[#262626] bg-transparent px-8 py-3 font-mono text-[12px] uppercase tracking-[0.2em] text-[#fafafa] transition-all duration-300 hover:scale-[1.02] hover:border-[#0070f3] focus:outline-none focus-visible:border-[#0070f3]"
        >
          Enter
        </button>
        <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-[#525252]">
          [ Press Enter ]
        </span>
      </motion.div>

      {/* SKIP — visible immediately, bottom-right */}
      <button
        type="button"
        onClick={onEnter}
        data-interactive
        className="fixed bottom-6 right-6 font-mono text-[10px] uppercase tracking-[0.2em] text-[#525252] transition-colors duration-200 hover:text-[#fafafa] focus:outline-none focus-visible:text-[#fafafa]"
      >
        Skip
      </button>
    </motion.div>
  )
}
