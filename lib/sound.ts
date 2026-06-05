"use client"

let ctx: AudioContext | null = null

function getCtx(): AudioContext | null {
  if (typeof window === "undefined") return null
  if (!ctx) {
    const AC = window.AudioContext || (window as any).webkitAudioContext
    if (!AC) return null
    ctx = new AC()
  }
  if (ctx.state === "suspended") void ctx.resume()
  return ctx
}

function tone(opts: {
  freq: number
  type: OscillatorType
  duration: number
  gain: number
  sweepTo?: number
}) {
  const ac = getCtx()
  if (!ac) return
  const osc = ac.createOscillator()
  const g = ac.createGain()
  osc.type = opts.type
  osc.frequency.setValueAtTime(opts.freq, ac.currentTime)
  if (opts.sweepTo) {
    osc.frequency.exponentialRampToValueAtTime(
      opts.sweepTo,
      ac.currentTime + opts.duration,
    )
  }
  g.gain.setValueAtTime(0.0001, ac.currentTime)
  g.gain.exponentialRampToValueAtTime(opts.gain, ac.currentTime + 0.02)
  g.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + opts.duration)
  osc.connect(g)
  g.connect(ac.destination)
  osc.start()
  osc.stop(ac.currentTime + opts.duration + 0.05)
}

export const Sound = {
  hover() {
    tone({ freq: 90, type: "sine", duration: 0.18, gain: 0.04 })
  },
  thunk() {
    tone({ freq: 70, type: "sine", duration: 0.35, gain: 0.18, sweepTo: 40 })
  },
  whoosh() {
    tone({ freq: 120, type: "sawtooth", duration: 1.0, gain: 0.08, sweepTo: 1200 })
  },
}
