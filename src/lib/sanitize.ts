import { emptyPlot, PURPOSES, ZONINGS } from './parse.js'
import type { PlotInput, Purpose, Tri, Zoning } from './types.js'

/**
 * Odpowiedź modelu traktujemy jak dane z zewnątrz: każde pole sprawdzamy i przycinamy do sensownego zakresu.
 * Model nie może przemycić tu niczego poza liczbami, kilkoma enumami i krótkimi tekstami.
 */

function n(v: unknown, min: number, max: number): number | null {
  const x = typeof v === 'string' ? Number(v.replace(',', '.')) : v
  if (typeof x !== 'number' || !Number.isFinite(x)) return null
  if (x < min || x > max) return null
  return Math.round(x * 100) / 100
}

function tri(v: unknown): Tri {
  return typeof v === 'boolean' ? v : null
}

function text(v: unknown, max: number): string {
  if (typeof v !== 'string') return ''
  return v.replace(/[<>`]/g, '').replace(/\s+/g, ' ').trim().slice(0, max)
}

export function sanitizePlot(raw: unknown): PlotInput {
  const p = emptyPlot()
  if (!raw || typeof raw !== 'object') return p
  const r = raw as Record<string, unknown>
  const media = (r.media && typeof r.media === 'object' ? r.media : {}) as Record<string, unknown>

  p.location = text(r.location, 80)
  p.area = n(r.area, 50, 1_000_000)
  p.width = n(r.width, 3, 2000)
  p.depth = n(r.depth, 3, 2000)
  p.price = n(r.price, 1000, 1_000_000_000)
  p.zoning = ZONINGS.includes(r.zoning as Zoning) ? (r.zoning as Zoning) : 'NIEZNANE'
  p.purpose = PURPOSES.includes(r.purpose as Purpose) ? (r.purpose as Purpose) : 'NIEZNANE'
  p.maxCoveragePct = n(r.maxCoveragePct, 1, 100)
  p.minBioPct = n(r.minBioPct, 0, 100)
  p.frontLine = n(r.frontLine, 0, 100)
  p.publicRoad = tri(r.publicRoad)
  p.media = { woda: tri(media.woda), prad: tri(media.prad), gaz: tri(media.gaz), kanalizacja: tri(media.kanalizacja) }
  p.risks = Array.isArray(r.risks) ? r.risks.map((x) => text(x, 160)).filter(Boolean).slice(0, 6) : []
  return p
}
