"use client"

import { useEffect, useRef, useState } from "react"

interface Star {
  x: number
  y: number
  z: number
  px: number
  py: number
  tint: number
}

export function WarpTransition({ onComplete }: { onComplete: () => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [splitOpen, setSplitOpen] = useState(false)
  const completedRef = useRef(false)

  const finish = () => {
    if (completedRef.current) return
    completedRef.current = true
    onComplete()
  }

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext("2d")
    if (!ctx) return

    let w = (canvas.width = window.innerWidth)
    let h = (canvas.height = window.innerHeight)
    let cx = w / 2
    let cy = h / 2

    const COUNT = 420
    const stars: Star[] = []
    for (let i = 0; i < COUNT; i++) {
      stars.push({
        x: (Math.random() - 0.5) * w,
        y: (Math.random() - 0.5) * h,
        z: Math.random() * w,
        px: 0,
        py: 0,
        tint: Math.random(),
      })
    }

    const onResize = () => {
      w = canvas.width = window.innerWidth
      h = canvas.height = window.innerHeight
      cx = w / 2
      cy = h / 2
    }
    window.addEventListener("resize", onResize)

    const start = performance.now()
    let speed = 6
    let raf = 0

    const render = (now: number) => {
      const elapsed = now - start
      // accelerate over time
      speed = 6 + Math.min(elapsed / 1000, 1) * 60

      ctx.fillStyle = "rgba(0,0,0,0.35)"
      ctx.fillRect(0, 0, w, h)

      for (const s of stars) {
        s.px = (s.x / s.z) * w + cx
        s.py = (s.y / s.z) * h + cy
        s.z -= speed
        if (s.z < 1) {
          s.x = (Math.random() - 0.5) * w
          s.y = (Math.random() - 0.5) * h
          s.z = w
          s.px = (s.x / s.z) * w + cx
          s.py = (s.y / s.z) * h + cy
        }
        const nx = (s.x / s.z) * w + cx
        const ny = (s.y / s.z) * h + cy
        const size = (1 - s.z / w) * 2.4
        const blue = s.tint > 0.6
        ctx.beginPath()
        ctx.strokeStyle = blue ? "rgba(120,180,255,0.9)" : "rgba(255,255,255,0.9)"
        ctx.lineWidth = size
        ctx.moveTo(s.px, s.py)
        ctx.lineTo(nx, ny)
        ctx.stroke()
      }

      if (elapsed < 1100) {
        raf = requestAnimationFrame(render)
      }
    }
    raf = requestAnimationFrame(render)

    // trigger the line-split reveal near the end
    const splitTimer = window.setTimeout(() => setSplitOpen(true), 850)
    const doneTimer = window.setTimeout(finish, 1250)

    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener("resize", onResize)
      window.clearTimeout(splitTimer)
      window.clearTimeout(doneTimer)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <div
      className="fixed inset-0 z-[9000] bg-black"
      onClick={finish}
      role="presentation"
    >
      <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" />

      {/* The thin blue line that draws then splits open */}
      <div className="absolute inset-0 flex items-center justify-center">
        <div
          className="h-px bg-[#0070f3] transition-all ease-out"
          style={{
            width: splitOpen ? "100%" : "0%",
            opacity: splitOpen ? 0 : 1,
            boxShadow: "0 0 24px 2px rgba(0,112,243,0.8)",
            transitionDuration: "350ms",
          }}
        />
      </div>

      {/* Vertical split panels that open to reveal next screen */}
      <div
        className="absolute inset-x-0 top-0 bg-black transition-transform duration-300 ease-in"
        style={{
          height: "50%",
          transform: splitOpen ? "translateY(-100%)" : "translateY(0)",
        }}
      />
      <div
        className="absolute inset-x-0 bottom-0 bg-black transition-transform duration-300 ease-in"
        style={{
          height: "50%",
          transform: splitOpen ? "translateY(100%)" : "translateY(0)",
        }}
      />

      <div className="absolute bottom-8 left-1/2 -translate-x-1/2 font-mono text-[11px] tracking-[0.3em] text-[#525252]">
        CLICK TO SKIP
      </div>
    </div>
  )
}
