"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import { AnimatePresence, motion } from "motion/react"
import { Check, ChevronDown, Search, X } from "lucide-react"
import { CipherMark } from "@/components/cipher-mark"
import {
  ALL_SEGMENTS,
  SEGMENT_TITLE,
  SURFACE_GROUPS,
  allCompetitors,
  type Segment,
} from "@/lib/data"
import {
  CURRENT_USER,
  INTEL_GROUPS,
  INTEL_META,
  validateSubmission,
  type IntelSubmission,
  type IntelType,
} from "@/lib/feedback"

export interface OpenFeedbackOptions {
  type?: IntelType
  competitorName?: string
  source?: string
  context?: { question?: string; answer?: string }
}

// unique, sorted competitor names for the searchable dropdown (same source data
// as the command palette)
function useCompetitorNames() {
  return useMemo(() => {
    const names = new Set<string>()
    for (const c of allCompetitors()) names.add(c.name)
    return [...names].sort((a, b) => a.localeCompare(b))
  }, [])
}

type Status = "idle" | "submitting" | "success" | "error"

export function FeedbackModal({
  open,
  options,
  onClose,
}: {
  open: boolean
  options: OpenFeedbackOptions
  onClose: () => void
}) {
  const competitorNames = useCompetitorNames()

  const [type, setType] = useState<IntelType>("new-competitor")
  const [competitor, setCompetitor] = useState("")
  const [detail, setDetail] = useState("")
  const [segment, setSegment] = useState<Segment | null>(null)
  const [surface, setSurface] = useState<string | null>(null)
  const [showOptional, setShowOptional] = useState(false)
  const [status, setStatus] = useState<Status>("idle")
  const [errorMsg, setErrorMsg] = useState("")

  const detailRef = useRef<HTMLTextAreaElement>(null)

  // seed the form from the entry-point options each time the modal opens
  useEffect(() => {
    if (!open) return
    setType(options.type ?? "new-competitor")
    setCompetitor(options.competitorName ?? "")
    setDetail("")
    setSegment(null)
    setSurface(null)
    setShowOptional(false)
    setStatus("idle")
    setErrorMsg("")
    const t = window.setTimeout(() => detailRef.current?.focus(), 120)
    return () => window.clearTimeout(t)
  }, [open, options])

  // ESC closes (unless mid-submit)
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && status !== "submitting") onClose()
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [open, onClose, status])

  // auto-dismiss on success
  useEffect(() => {
    if (status !== "success") return
    const t = window.setTimeout(onClose, 2000)
    return () => window.clearTimeout(t)
  }, [status, onClose])

  const meta = INTEL_META[type]
  const competitorMode = meta.competitor

  const submission: IntelSubmission = {
    kind: "submission",
    type,
    competitor: competitorMode === "hidden" ? undefined : competitor,
    detail,
    segment: meta.optionalContext ? segment : null,
    surface: meta.optionalContext ? surface : null,
    submitter: CURRENT_USER.name,
    source: options.source ?? "Cipher",
    context: options.context,
  }

  const canSubmit = validateSubmission(submission) === null && status !== "submitting"

  const handleSubmit = async () => {
    if (!canSubmit) return
    setStatus("submitting")
    setErrorMsg("")
    try {
      const res = await fetch("/api/submit-intel", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(submission),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok || !data?.ok) {
        setStatus("error")
        setErrorMsg(data?.error || "Couldn't send. Try again.")
        return
      }
      setStatus("success")
    } catch {
      setStatus("error")
      setErrorMsg("Couldn't send. Try again.")
    }
  }

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="fixed inset-0 z-[9000] flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.15 }}
          onMouseDown={() => status !== "submitting" && onClose()}
          role="dialog"
          aria-modal="true"
          aria-label="Submit intel"
        >
          <motion.div
            className="flex max-h-[90vh] w-full max-w-[520px] flex-col overflow-hidden border border-[#262626] bg-[#0a0a0a]"
            initial={{ opacity: 0, y: 12, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.98 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            onMouseDown={(e) => e.stopPropagation()}
          >
            {status === "success" ? (
              <SuccessState />
            ) : (
              <>
                {/* header */}
                <div className="flex shrink-0 items-center justify-between border-b border-[#262626] px-5 py-4">
                  <h2 className="font-sans text-[18px] font-medium leading-none text-[#fafafa]">
                    Submit Intel
                  </h2>
                  <button
                    data-interactive
                    onClick={onClose}
                    aria-label="Close"
                    className="text-[#525252] transition-colors hover:text-[#fafafa] focus:outline-none"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                {/* scrollable body */}
                <div className="flex-1 overflow-y-auto px-5 py-5 [scrollbar-width:thin] [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-thumb]:bg-[#262626]">
                  {/* TYPE */}
                  <FieldLabel>Type</FieldLabel>
                  <div className="flex flex-col gap-4">
                    {INTEL_GROUPS.map((group) => (
                      <div key={group.label}>
                        <div className="mb-2 font-mono text-[10px] uppercase tracking-[0.15em] text-[#525252]">
                          {group.label}
                          <span className="ml-1.5 normal-case tracking-normal text-[#404040]">
                            ({group.hint})
                          </span>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          {group.types.map((t) => {
                            const active = type === t
                            return (
                              <button
                                key={t}
                                data-interactive
                                onClick={() => setType(t)}
                                className="border px-3 py-1.5 font-mono text-[10px] uppercase tracking-wide transition-colors duration-150 focus:outline-none"
                                style={{
                                  borderColor: active ? "#0070f3" : "#262626",
                                  backgroundColor: active ? "#0070f3" : "transparent",
                                  color: active ? "#ffffff" : "#a1a1a1",
                                }}
                              >
                                {INTEL_META[t].label}
                              </button>
                            )
                          })}
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* COMPETITOR — varies by type */}
                  {competitorMode !== "hidden" && (
                    <div className="mt-6">
                      <FieldLabel>Competitor</FieldLabel>
                      {competitorMode === "freetext" ? (
                        <input
                          value={competitor}
                          onChange={(e) => setCompetitor(e.target.value)}
                          placeholder="Competitor name"
                          className="w-full border border-[#262626] bg-[#0f0f0f] px-3 py-2.5 font-sans text-[14px] text-[#fafafa] placeholder:text-[#525252] focus:border-[#404040] focus:outline-none"
                        />
                      ) : (
                        <SearchableDropdown
                          value={competitor}
                          placeholder="Search competitors..."
                          options={competitorNames}
                          onChange={setCompetitor}
                        />
                      )}
                    </div>
                  )}

                  {/* WHAT'S UP */}
                  <div className="mt-6">
                    <FieldLabel>What&apos;s up</FieldLabel>
                    <textarea
                      ref={detailRef}
                      value={detail}
                      onChange={(e) => setDetail(e.target.value)}
                      rows={4}
                      placeholder={meta.placeholder}
                      className="w-full resize-none border border-[#262626] bg-[#0f0f0f] px-3 py-2.5 font-sans text-[14px] leading-relaxed text-[#fafafa] placeholder:text-[#525252] focus:border-[#404040] focus:outline-none"
                    />
                  </div>

                  {/* OPTIONAL CONTEXT — collapsed, competitor-intel types only */}
                  {meta.optionalContext && (
                    <div className="mt-4">
                      {!showOptional ? (
                        <button
                          data-interactive
                          onClick={() => setShowOptional(true)}
                          className="font-mono text-[10px] uppercase tracking-wide text-[#0070f3] transition-opacity hover:opacity-70 focus:outline-none"
                        >
                          + Add detail
                        </button>
                      ) : (
                        <div className="border border-[#1f1f1f] bg-[#0d0d0d] p-4">
                          <div className="mb-3">
                            <FieldLabel>Deal segment</FieldLabel>
                            <div className="flex flex-wrap gap-2">
                              {ALL_SEGMENTS.map((s) => {
                                const active = segment === s
                                return (
                                  <button
                                    key={s}
                                    data-interactive
                                    onClick={() => setSegment(active ? null : s)}
                                    className="border px-3 py-1.5 font-mono text-[10px] uppercase tracking-wide transition-colors duration-150 focus:outline-none"
                                    style={{
                                      borderColor: active ? "#0070f3" : "#262626",
                                      backgroundColor: active ? "#0070f3" : "transparent",
                                      color: active ? "#ffffff" : "#a1a1a1",
                                    }}
                                  >
                                    {SEGMENT_TITLE[s]}
                                  </button>
                                )
                              })}
                            </div>
                          </div>
                          <div>
                            <FieldLabel>Product surface</FieldLabel>
                            <SurfaceDropdown value={surface} onChange={setSurface} />
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {/* attached Ask Cipher context note */}
                  {options.context?.question && (
                    <div className="mt-4 border border-[#1f1f1f] bg-[#0d0d0d] px-3 py-2.5">
                      <div className="font-mono text-[10px] uppercase tracking-[0.15em] text-[#525252]">
                        Attached context
                      </div>
                      <p className="mt-1.5 line-clamp-2 font-sans text-[12px] leading-relaxed text-[#a1a1a1]">
                        Re: &ldquo;{options.context.question}&rdquo;
                      </p>
                    </div>
                  )}

                  {/* error */}
                  {status === "error" && (
                    <div className="mt-4 border border-[#3a1f1f] bg-[#1a0f0f] px-3 py-2.5 font-mono text-[12px] leading-relaxed text-[#f87171]">
                      {errorMsg}
                    </div>
                  )}
                </div>

                {/* footer */}
                <div className="flex shrink-0 items-center justify-between gap-4 border-t border-[#262626] px-5 py-4">
                  <span className="font-mono text-[10px] uppercase tracking-[0.15em] text-[#525252]">
                    From {CURRENT_USER.name}
                  </span>
                  <button
                    data-interactive
                    onClick={handleSubmit}
                    disabled={!canSubmit}
                    className="bg-[#0070f3] px-4 py-2.5 font-mono text-[11px] uppercase tracking-wide text-white transition-opacity hover:opacity-90 focus:outline-none disabled:cursor-not-allowed disabled:opacity-30"
                  >
                    {status === "submitting"
                      ? "Sending..."
                      : status === "error"
                        ? "Retry"
                        : "Send to #project-cipher"}
                  </button>
                </div>
              </>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}

function FieldLabel({ children }: { children: React.ReactNode }) {
  return (
    <div className="mb-2 font-mono text-[10px] uppercase tracking-[0.2em] text-[#525252]">
      {children}
    </div>
  )
}

function SuccessState() {
  return (
    <div className="flex flex-col items-center justify-center gap-4 px-6 py-16 text-center">
      <CipherMark className="h-12 w-12 text-[#0070f3]" />
      <p className="font-sans text-[16px] font-medium text-[#fafafa]">Sent. Thanks for sharing.</p>
      <p className="font-mono text-[10px] uppercase tracking-[0.15em] text-[#525252]">
        Routed to #project-cipher
      </p>
    </div>
  )
}

// ----------------------------------------------------------------------------
// searchable single-select dropdown (competitor picker)
// ----------------------------------------------------------------------------

function SearchableDropdown({
  value,
  placeholder,
  options,
  onChange,
}: {
  value: string
  placeholder: string
  options: string[]
  onChange: (v: string) => void
}) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState("")
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener("mousedown", onDown)
    return () => document.removeEventListener("mousedown", onDown)
  }, [open])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return options
    return options.filter((o) => o.toLowerCase().includes(q))
  }, [query, options])

  return (
    <div ref={ref} className="relative">
      <button
        data-interactive
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center justify-between border bg-[#0f0f0f] px-3 py-2.5 text-left font-sans text-[14px] transition-colors focus:outline-none"
        style={{ borderColor: open ? "#404040" : "#262626", color: value ? "#fafafa" : "#525252" }}
      >
        <span className="truncate">{value || placeholder}</span>
        <ChevronDown className="h-4 w-4 shrink-0 text-[#525252]" />
      </button>

      {open && (
        <div className="absolute left-0 right-0 top-[calc(100%+4px)] z-10 border border-[#262626] bg-[#0a0a0a]">
          <div className="flex items-center gap-2 border-b border-[#262626] px-3 py-2">
            <Search className="h-3.5 w-3.5 text-[#525252]" />
            <input
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Type to filter..."
              className="w-full bg-transparent font-sans text-[13px] text-[#fafafa] placeholder:text-[#525252] focus:outline-none"
            />
          </div>
          <div className="max-h-52 overflow-y-auto [scrollbar-width:thin] [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-thumb]:bg-[#262626]">
            {filtered.length === 0 ? (
              <div className="px-3 py-3 font-sans text-[13px] text-[#525252]">No matches.</div>
            ) : (
              filtered.map((o) => (
                <button
                  key={o}
                  data-interactive
                  onClick={() => {
                    onChange(o)
                    setOpen(false)
                    setQuery("")
                  }}
                  className="flex w-full items-center justify-between px-3 py-2 text-left font-sans text-[13px] text-[#d4d4d4] transition-colors hover:bg-[#171717] hover:text-[#fafafa] focus:outline-none"
                >
                  <span className="truncate">{o}</span>
                  {value === o && <Check className="h-3.5 w-3.5 shrink-0 text-[#0070f3]" />}
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  )
}

// ----------------------------------------------------------------------------
// grouped product-surface dropdown (optional context)
// ----------------------------------------------------------------------------

function SurfaceDropdown({
  value,
  onChange,
}: {
  value: string | null
  onChange: (v: string | null) => void
}) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener("mousedown", onDown)
    return () => document.removeEventListener("mousedown", onDown)
  }, [open])

  return (
    <div ref={ref} className="relative">
      <button
        data-interactive
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center justify-between border bg-[#0f0f0f] px-3 py-2.5 text-left font-sans text-[14px] transition-colors focus:outline-none"
        style={{ borderColor: open ? "#404040" : "#262626", color: value ? "#fafafa" : "#525252" }}
      >
        <span className="truncate">{value || "Select a product..."}</span>
        <ChevronDown className="h-4 w-4 shrink-0 text-[#525252]" />
      </button>

      {open && (
        <div className="absolute left-0 right-0 top-[calc(100%+4px)] z-10 max-h-56 overflow-y-auto border border-[#262626] bg-[#0a0a0a] [scrollbar-width:thin] [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-thumb]:bg-[#262626]">
          {value && (
            <button
              data-interactive
              onClick={() => {
                onChange(null)
                setOpen(false)
              }}
              className="w-full px-3 py-2 text-left font-mono text-[10px] uppercase tracking-wide text-[#525252] transition-colors hover:bg-[#171717] hover:text-[#a1a1a1] focus:outline-none"
            >
              Clear selection
            </button>
          )}
          {SURFACE_GROUPS.map((group) => (
            <div key={group.label}>
              <div className="border-b border-[#1f1f1f] bg-[#0d0d0d] px-3 py-1.5 font-mono text-[9px] uppercase tracking-[0.2em] text-[#525252]">
                {group.label}
              </div>
              {group.surfaces.map((s) => (
                <button
                  key={s}
                  data-interactive
                  onClick={() => {
                    onChange(s)
                    setOpen(false)
                  }}
                  className="flex w-full items-center justify-between px-3 py-2 text-left font-sans text-[13px] text-[#d4d4d4] transition-colors hover:bg-[#171717] hover:text-[#fafafa] focus:outline-none"
                >
                  <span className="truncate">{s}</span>
                  {value === s && <Check className="h-3.5 w-3.5 shrink-0 text-[#0070f3]" />}
                </button>
              ))}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
