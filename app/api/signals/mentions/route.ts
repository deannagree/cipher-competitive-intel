import { MENTIONS_DATA } from "@/lib/mock-signals-data"

export const dynamic = "force-dynamic"

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url)
  const slug = searchParams.get("slug") ?? undefined
  const limitRaw = searchParams.get("limit")
  const limit = limitRaw ? Number.parseInt(limitRaw, 10) : undefined

  // Filter and limit static data
  let mentions = MENTIONS_DATA
  if (slug) {
    mentions = mentions.filter((m) => m.competitorSlug === slug)
  }
  if (limit && limit > 0) {
    mentions = mentions.slice(0, limit)
  }

  return Response.json({ ok: true, mentions })
}
