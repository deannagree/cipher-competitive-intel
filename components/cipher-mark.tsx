export function CipherMark({ className }: { className?: string }) {
  // Cipher brand mark — a blocky square "C" (bracket open to the right).
  // Uses currentColor so it can render white on dark surfaces or inside the
  // accent button. Composed of a left bar, top bar, and bottom bar.
  return (
    <svg
      viewBox="0 0 24 24"
      className={className}
      fill="currentColor"
      aria-hidden="true"
      focusable="false"
    >
      {/* left bar (full height) */}
      <rect x="2" y="2" width="7" height="20" />
      {/* top bar */}
      <rect x="2" y="2" width="20" height="7" />
      {/* bottom bar */}
      <rect x="2" y="15" width="20" height="7" />
    </svg>
  )
}
