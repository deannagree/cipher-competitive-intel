"use client"

import { useEffect, useRef, useState } from "react"
import { motion } from "motion/react"
import { useChat } from "@ai-sdk/react"
import { DefaultChatTransport, type UIMessage } from "ai"
import { ArrowUp, ThumbsDown, ThumbsUp } from "lucide-react"
import { CipherMark } from "./cipher-mark"
import { useFeedback } from "./feedback/feedback-provider"

const SUGGESTIONS = [
  "Compare free tiers across our competitors",
  "Compare enterprise tiers and hidden costs",
  "Which teams need enterprise, and what are the value drivers?",
  "How do we beat Lovable in a v0 deal?",
]

const STORAGE_KEY = "cipher.ask.conversation"

function messageText(m: UIMessage): string {
  if (!m.parts) return ""
  return m.parts
    .filter((p): p is { type: "text"; text: string } => p.type === "text")
    .map((p) => p.text)
    .join("")
}

export function AskCipherPage({
  prefill,
  onPrefillConsumed,
}: {
  prefill?: string | null
  onPrefillConsumed?: () => void
}) {
  const [input, setInput] = useState("")
  const scrollRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const hydrated = useRef(false)

  const { messages, sendMessage, status, error, setMessages } = useChat({
    transport: new DefaultChatTransport({ api: "/api/chat" }),
  })

  const busy = status === "submitted" || status === "streaming"
  const lastMessage = messages[messages.length - 1]
  const assistantIsStreamingText =
    !!lastMessage && lastMessage.role !== "user" && messageText(lastMessage).length > 0
  const isEmpty = messages.length === 0

  // restore the session conversation once on mount
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY)
      if (saved) {
        const parsed = JSON.parse(saved) as UIMessage[]
        if (Array.isArray(parsed) && parsed.length) setMessages(parsed)
      }
    } catch {
      /* ignore */
    }
    hydrated.current = true
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // persist the conversation within the session
  useEffect(() => {
    if (!hydrated.current) return
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(messages))
    } catch {
      /* ignore */
    }
  }, [messages])

  // autoscroll to the newest message
  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" })
  }, [messages])

  // focus the composer when the page mounts
  useEffect(() => {
    setTimeout(() => inputRef.current?.focus(), 250)
  }, [])

  const submit = (text: string) => {
    const value = text.trim()
    if (!value || busy) return
    sendMessage({ text: value })
    setInput("")
  }

  // auto-send a pre-filled prompt (from the Threat Board drawer), once
  useEffect(() => {
    if (!prefill) return
    const t = window.setTimeout(() => {
      sendMessage({ text: prefill })
      onPrefillConsumed?.()
    }, 250)
    return () => window.clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prefill])

  const clearConversation = () => {
    setMessages([])
    try {
      window.localStorage.removeItem(STORAGE_KEY)
    } catch {
      /* ignore */
    }
    setTimeout(() => inputRef.current?.focus(), 50)
  }

  return (
    <div className="absolute inset-0 z-10 flex flex-col bg-black">
      {/* CONVERSATION COLUMN */}
      <div
        ref={scrollRef}
        className="flex-1 overflow-y-auto [scrollbar-width:thin] [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-thumb]:bg-[#262626]"
      >
        <div className="relative mx-auto w-full max-w-[760px] px-6 pb-16 pt-12">
          {/* clear link */}
          {!isEmpty && (
            <button
              data-interactive
              onClick={clearConversation}
              className="absolute right-6 top-12 font-mono text-[10px] uppercase tracking-[0.15em] text-[#525252] transition-colors hover:text-[#a1a1a1] focus:outline-none"
            >
              Clear conversation
            </button>
          )}

          {/* title block */}
          <div className="flex flex-col items-center text-center">
            <CipherMark className="h-14 w-14 text-[#fafafa]" />
            <h1 className="mt-5 font-sans text-[40px] font-black leading-none tracking-tight text-[#fafafa]">
              Ask Cipher
            </h1>
            <p className="mt-3 max-w-[480px] text-pretty font-sans text-[15px] leading-relaxed text-[#a1a1a1]">
              Grounded in every competitor card in Cipher. Ask about positioning, pricing, disarms, or
              head-to-heads.
            </p>
          </div>

          {/* empty-state suggestions */}
          {isEmpty && (
            <div className="mx-auto mt-10 grid w-full max-w-[560px] grid-cols-1 gap-2 sm:grid-cols-2">
              {SUGGESTIONS.map((s) => (
                <button
                  key={s}
                  onClick={() => submit(s)}
                  data-interactive
                  className="border border-[#262626] bg-[#0f0f0f] px-4 py-3 text-left font-sans text-[13px] text-[#d4d4d4] transition-colors hover:border-[#404040] hover:bg-[#171717] hover:text-[#fafafa] focus:outline-none"
                >
                  {s}
                </button>
              ))}
            </div>
          )}

          {/* messages */}
          {!isEmpty && (
            <div className="mt-10 flex flex-col gap-6">
              {messages.map((m, i) => {
                const text = messageText(m)
                if (m.role !== "user" && !text) return null
                const isAssistant = m.role !== "user"
                const streaming = busy && m.id === lastMessage?.id
                const question = isAssistant && i > 0 ? messageText(messages[i - 1]) : ""
                return (
                  <div key={m.id} className="flex flex-col gap-3">
                    <Message role={m.role} text={text} />
                    {isAssistant && !streaming && (
                      <ResponseFeedback question={question} answer={text} />
                    )}
                  </div>
                )
              })}
              {busy && !assistantIsStreamingText && (
                <div className="flex items-center gap-3">
                  <CipherMark className="h-5 w-5 shrink-0 text-[#0070f3]" />
                  <div className="flex items-center gap-1.5">
                    <Dot delay={0} />
                    <Dot delay={0.15} />
                    <Dot delay={0.3} />
                  </div>
                </div>
              )}
              {error && (
                <div className="border border-[#3a1f1f] bg-[#1a0f0f] px-4 py-3 font-mono text-[12px] leading-relaxed text-[#f87171]">
                  Cipher couldn&apos;t reach the model. Make sure the AI_GATEWAY_API_KEY environment variable
                  is set, then try again.
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* COMPOSER — fixed to bottom, centered to match the column */}
      <div className="shrink-0 border-t border-[#262626] bg-black">
        <div className="mx-auto w-full max-w-[760px] px-6 py-4">
          <form
            onSubmit={(e) => {
              e.preventDefault()
              submit(input)
            }}
            className="flex items-end gap-2 border border-[#262626] bg-[#0f0f0f] p-2 transition-colors focus-within:border-[#404040]"
          >
            <textarea
              ref={inputRef}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault()
                  submit(input)
                }
              }}
              rows={1}
              placeholder="Ask about a competitor..."
              className="max-h-32 min-h-[28px] flex-1 resize-none bg-transparent px-2 py-1.5 font-sans text-[14px] text-[#fafafa] placeholder:text-[#525252] focus:outline-none"
            />
            <button
              type="submit"
              disabled={!input.trim() || busy}
              data-interactive
              aria-label="Send message"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-sm bg-[#0070f3] text-white transition-opacity disabled:cursor-not-allowed disabled:opacity-30"
            >
              <ArrowUp className="h-4 w-4" />
            </button>
          </form>
          <div className="mt-2 text-center font-mono text-[10px] uppercase tracking-[0.15em] text-[#525252]">
            Enter to send · Shift+Enter for newline · Grounded in Cipher battlecards
          </div>
        </div>
      </div>
    </div>
  )
}

function Message({ role, text }: { role: string; text: string }) {
  const isUser = role === "user"
  if (isUser) {
    return (
      <div className="flex justify-end">
        <div className="max-w-[80%] border border-[#1d3a5f] bg-[#0d2645] px-4 py-2.5 font-sans text-[14px] leading-relaxed text-[#fafafa]">
          {text}
        </div>
      </div>
    )
  }
  return (
    <div className="flex gap-3">
      <CipherMark className="mt-0.5 h-5 w-5 shrink-0 text-[#0070f3]" />
      <div className="min-w-0 whitespace-pre-wrap font-sans text-[14px] leading-relaxed text-[#d4d4d4]">
        {text}
      </div>
    </div>
  )
}

// inline "Was this useful?" row under each Cipher response. Thumbs-up fires a
// lightweight positive signal (no modal); thumbs-down opens the intel modal
// pre-filled as a Cipher response-quality report with the question + answer attached.
function ResponseFeedback({ question, answer }: { question: string; answer: string }) {
  const { openFeedback, postSignal } = useFeedback()
  const [state, setState] = useState<"idle" | "thanks">("idle")

  if (state === "thanks") {
    return (
      <div className="ml-8 font-mono text-[10px] uppercase tracking-[0.15em] text-[#525252]">
        Thanks for the signal
      </div>
    )
  }

  return (
    <div className="ml-8 flex items-center gap-3">
      <span className="font-mono text-[10px] uppercase tracking-[0.15em] text-[#525252]">
        Was this useful?
      </span>
      <button
        data-interactive
        aria-label="Mark answer as useful"
        onClick={() => {
          setState("thanks")
          void postSignal(question)
        }}
        className="text-[#525252] transition-colors hover:text-[#fafafa] focus:outline-none"
      >
        <ThumbsUp className="h-3.5 w-3.5" />
      </button>
      <button
        data-interactive
        aria-label="Report a problem with this answer"
        onClick={() =>
          openFeedback({
            type: "response-quality",
            source: "Ask Cipher",
            context: { question, answer },
          })
        }
        className="text-[#525252] transition-colors hover:text-[#fafafa] focus:outline-none"
      >
        <ThumbsDown className="h-3.5 w-3.5" />
      </button>
    </div>
  )
}

function Dot({ delay }: { delay: number }) {
  return (
    <motion.span
      className="h-1.5 w-1.5 rounded-full bg-[#525252]"
      animate={{ opacity: [0.3, 1, 0.3] }}
      transition={{ duration: 1, repeat: Number.POSITIVE_INFINITY, delay }}
    />
  )
}
