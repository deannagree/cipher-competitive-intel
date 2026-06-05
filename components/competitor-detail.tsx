"use client"

import { type Competitor, type ProductSurface } from "@/lib/data"
import { CompetitorDossierView } from "@/components/competitor-dossier"

export function CompetitorDetail({
  competitor,
  categoryName,
  onBack,
  initialSurface = null,
}: {
  competitor: Competitor
  categoryName: string
  onBack: () => void
  initialSurface?: ProductSurface | null
}) {
  // Every card renders in the production dossier format. The dossier view uses
  // the authored `dossier` when present, otherwise generates the full 16-section
  // layout from the competitor's base fields via buildDossier().
  return (
    <CompetitorDossierView
      competitor={competitor}
      categoryName={categoryName}
      onBack={onBack}
      initialSurface={initialSurface}
    />
  )
}
