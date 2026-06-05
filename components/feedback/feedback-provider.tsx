"use client"

import { createContext, useCallback, useContext, useMemo, useState } from "react"
import { CURRENT_USER } from "@/lib/feedback"
import { FeedbackModal, type OpenFeedbackOptions } from "./feedback-modal"

interface FeedbackContextValue {
  // open the intel modal, optionally pre-filling type / competitor / context
  openFeedback: (options?: OpenFeedbackOptions) => void
  // fire a lightweight positive signal (Ask Cipher thumbs-up) — no modal.
  // resolves true when the signal was accepted by the server.
  postSignal: (question: string) => Promise<boolean>
}

const FeedbackContext = createContext<FeedbackContextValue | null>(null)

export function useFeedback() {
  const ctx = useContext(FeedbackContext)
  if (!ctx) throw new Error("useFeedback must be used within a FeedbackProvider")
  return ctx
}

export function FeedbackProvider({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false)
  const [options, setOptions] = useState<OpenFeedbackOptions>({})

  const openFeedback = useCallback((opts: OpenFeedbackOptions = {}) => {
    setOptions(opts)
    setOpen(true)
  }, [])

  const postSignal = useCallback(async (question: string) => {
    try {
      const res = await fetch("/api/submit-intel", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind: "signal", submitter: CURRENT_USER.name, question }),
      })
      const data = await res.json().catch(() => ({}))
      return res.ok && data?.ok === true
    } catch {
      return false
    }
  }, [])

  const value = useMemo(() => ({ openFeedback, postSignal }), [openFeedback, postSignal])

  return (
    <FeedbackContext.Provider value={value}>
      {children}
      <FeedbackModal open={open} options={options} onClose={() => setOpen(false)} />
    </FeedbackContext.Provider>
  )
}
