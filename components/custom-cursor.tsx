"use client"

import { useEffect, useRef, useState } from "react"

export function CustomCursor() {
  const dotRef = useRef<HTMLDivElement>(null)
  const ringRef = useRef<HTMLDivElement>(null)
  const [enabled, setEnabled] = useState(false)
  const [hovering, setHovering] = useState(false)

  useEffect(() => {
    // only enable on fine pointers (desktop)
    if (typeof window === "undefined") return
    const finePointer = window.matchMedia("(pointer: fine)").matches
    if (!finePointer) return

    setEnabled(true)
    document.body.classList.add("custom-cursor")

    const mouse = { x: window.innerWidth / 2, y: window.innerHeight / 2 }
    const ring = { x: mouse.x, y: mouse.y }
    let raf = 0

    const onMove = (e: MouseEvent) => {
      mouse.x = e.clientX
      mouse.y = e.clientY
      if (dotRef.current) {
        dotRef.current.style.transform = `translate3d(${mouse.x - 3}px, ${mouse.y - 3}px, 0)`
      }
      const target = e.target as HTMLElement
      const interactive = target.closest(
        "a, button, [role='button'], input, [data-interactive]",
      )
      setHovering(Boolean(interactive))
    }

    const animate = () => {
      // ring lags behind (~80ms feel)
      ring.x += (mouse.x - ring.x) * 0.18
      ring.y += (mouse.y - ring.y) * 0.18
      if (ringRef.current) {
        ringRef.current.style.transform = `translate3d(${ring.x - 20}px, ${ring.y - 20}px, 0)`
      }
      raf = requestAnimationFrame(animate)
    }

    window.addEventListener("mousemove", onMove)
    raf = requestAnimationFrame(animate)

    return () => {
      window.removeEventListener("mousemove", onMove)
      cancelAnimationFrame(raf)
      document.body.classList.remove("custom-cursor")
    }
  }, [])

  if (!enabled) return null

  return (
    <>
      <div
        ref={dotRef}
        className="pointer-events-none fixed left-0 top-0 z-[9999] h-1.5 w-1.5 rounded-full bg-[#0070f3]"
        style={{ willChange: "transform" }}
        aria-hidden
      />
      <div
        ref={ringRef}
        className="pointer-events-none fixed left-0 top-0 z-[9999] rounded-full border border-[#0070f3] transition-[width,height,opacity] duration-200 ease-out"
        style={{
          willChange: "transform",
          width: hovering ? 40 : 24,
          height: hovering ? 40 : 24,
          marginLeft: hovering ? -8 : 0,
          marginTop: hovering ? -8 : 0,
          opacity: hovering ? 0.9 : 0.5,
        }}
        aria-hidden
      />
    </>
  )
}
