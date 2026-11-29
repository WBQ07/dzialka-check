import { describe, expect, it } from 'vitest'
import { analyze, PRESETS } from '../src/lib/engine'
import { parseListing } from '../src/lib/parse'
import { sanitizePlot } from '../src/lib/sanitize'
import { SAMPLES } from '../src/lib/samples'

describe('parser ogłoszeń', () => {
  it('wyciąga kluczowe parametry z dobrego ogłoszenia', () => {
    const p = parseListing(SAMPLES[0].text)
    expect(p.area).toBe(2400)
    expect(p.width).toBe(48)
    expect(p.depth).toBe(50)
    expect(p.purpose).toBe('MW')
    expect(p.zoning).toBe('MPZP')
    expect(p.maxCoveragePct).toBe(35)
    expect(p.minBioPct).toBe(35)
    expect(p.frontLine).toBe(6)
    expect(p.price).toBe(1_150_000)
    expect(p.media).toEqual({ woda: true, prad: true, gaz: true, kanalizacja: true })
    expect(p.publicRoad).toBe(true)
  })

  it('rozpoznaje brak kanalizacji i drogę gruntową', () => {
    const p = parseListing(SAMPLES[1].text)
    expect(p.media.kanalizacja).toBe(false)
    expect(p.publicRoad).toBe(false)
    expect(p.purpose).toBe('MN')
    expect(p.width).toBe(30)
  })

  it('wyłapuje brak planu z WZ i linię energetyczną', () => {
    const p = parseListing(SAMPLES[2].text)
    expect(p.zoning).toBe('WZ')
    expect(p.risks.some((r) => r.includes('energetyczn'))).toBe(true)
  })

  it('przelicza ary i hektary', () => {
    expect(parseListing('działka 12 arów pod Poznaniem').area).toBe(1200)
    expect(parseListing('grunt 0,5 ha, Wielkopolska').area).toBe(5000)
  })
})

describe('silnik analizy', () => {
  it('na dużej działce MW mieści 3 budynki 4-lokalowe', () => {
    const r = analyze(parseListing(SAMPLES[0].text), PRESETS.czterolokal)
    expect(r.count).toBeGreaterThanOrEqual(1)
    expect(r.units).toBe(r.count * 4)
  })

  it('odrzuca 4-lokal na terenie MN (maks. 2 lokale w budynku jednorodzinnym)', () => {
    const r = analyze(parseListing(SAMPLES[1].text), PRESETS.czterolokal)
    expect(r.count).toBe(0)
    expect(r.limiter).toBe('przeznaczenie')
    expect(r.verdict).toBe('odrzuć')
  })

  it('dopuszcza dwulokal na MN', () => {
    const r = analyze(parseListing(SAMPLES[1].text), PRESETS.dwulokal)
    expect(r.count).toBeGreaterThanOrEqual(1)
  })

  it('wąska działka 18 m nie mieści budynku 20 m z odległościami', () => {
    const r = analyze(parseListing(SAMPLES[2].text), PRESETS.dwulokal)
    expect(r.count).toBe(0)
    expect(r.checks.find((c) => c.id === 'front')?.status).toBe('fail')
  })

  it('nie przekracza limitu powierzchni zabudowy ani celu klienta', () => {
    const p = { ...parseListing(SAMPLES[0].text), maxCoveragePct: 10 }
    const r = analyze(p, PRESETS.dwulokal)
    expect(r.count * 220).toBeLessThanOrEqual(2400 * 0.1)
    const big = analyze({ ...parseListing(SAMPLES[0].text), area: 20000, width: 150, depth: 133 }, PRESETS.dwulokal)
    expect(big.count).toBeLessThanOrEqual(3)
  })

  it('budynki mieszczą się w obszarze zabudowy', () => {
    const r = analyze(parseListing(SAMPLES[0].text), PRESETS.dwulokal)
    for (const b of r.buildings) {
      expect(b.x).toBeGreaterThanOrEqual(r.envelope!.x)
      expect(b.x + b.w).toBeLessThanOrEqual(r.envelope!.x + r.envelope!.w + 1e-9)
      expect(b.y + b.d).toBeLessThanOrEqual(r.envelope!.y + r.envelope!.d + 1e-9)
    }
  })
})

describe('sanityzacja odpowiedzi AI', () => {
  it('odrzuca śmieci i wartości spoza zakresu', () => {
    const p = sanitizePlot({ area: -5, width: 'abc', purpose: 'HACK', zoning: 'MPZP', media: { woda: 'tak' }, risks: ['<script>x</script>', 5] })
    expect(p.area).toBeNull()
    expect(p.width).toBeNull()
    expect(p.purpose).toBe('NIEZNANE')
    expect(p.zoning).toBe('MPZP')
    expect(p.media.woda).toBeNull()
    expect(p.risks).toEqual(['scriptx/script'])
  })
})
