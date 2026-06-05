"use client"

type NavPage = "board" | "signals" | "ecosystem" | "ask"

function NavItem({
  active,
  onClick,
  children,
  hint,
}: {
  active: boolean
  onClick: () => void
  children: React.ReactNode
  hint?: string
}) {
  return (
    <button
      data-interactive
      onClick={onClick}
      className="relative flex items-center gap-1.5 py-3 font-mono text-[11px] uppercase tracking-[0.15em] transition-colors duration-200 focus:outline-none"
      style={{ color: active ? "#fafafa" : "#525252" }}
    >
      <span
        className="transition-colors duration-200 hover:text-[#a1a1a1]"
        style={{ color: active ? "#fafafa" : undefined }}
      >
        {children}
      </span>
      {hint && <span className="text-[#525252]">{hint}</span>}
      {active && <span className="absolute inset-x-0 bottom-0 h-0.5 bg-[#0070f3]" />}
    </button>
  )
}

export function TopNav({
  active,
  onBoard,
  onSignals,
  onEcosystem,
  onAsk,
}: {
  active: NavPage
  onBoard: () => void
  onSignals: () => void
  onEcosystem: () => void
  onAsk: () => void
}) {
  return (
    <nav className="flex h-11 shrink-0 items-center justify-center gap-8 border-b border-[#262626] px-6">
      <NavItem active={active === "board"} onClick={onBoard}>
        Threat Board
      </NavItem>
      <NavItem active={active === "signals"} onClick={onSignals}>
        Signals
      </NavItem>
      <NavItem active={active === "ecosystem"} onClick={onEcosystem}>
        Ecosystem Analysis
      </NavItem>
      <NavItem active={active === "ask"} onClick={onAsk} hint="(⌘J)">
        Ask Cipher
      </NavItem>
    </nav>
  )
}
