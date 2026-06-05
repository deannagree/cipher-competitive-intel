import { COMPETITOR_AGGREGATES } from "@/lib/mock-signals-data"

export const dynamic = "force-dynamic"

export async function GET() {
  // Return static mention counts as overrides for the threat board
  const overrides: Record<string, number> = {}
  for (const c of COMPETITOR_AGGREGATES) {
    overrides[c.competitorSlug] = c.mentions
  }
  return Response.json({ ok: true, overrides })
}
