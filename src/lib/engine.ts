import type { Assumptions, BuildingType, Check, Limiter, PlotInput, Rect, Result } from './types'

/** Domyślne parametry przyjętych typów budynków. To założenia, nie przepisy: użytkownik je zmienia. */
export const PRESETS: Record<BuildingType, Assumptions> = {
  dwulokal: {
    type: 'dwulokal',
    footprintW: 20,
    footprintD: 11,
    sideSetback: 4,
    rearSetback: 4,
    gapBetween: 8,
    pavedPerBuilding: 70,
    internalRoadWidth: 5,
    parkingPerUnit: 2,
    garagesPerBuilding: 2,
    usablePerBuilding: 240,
    targetMax: 3,
  },
  czterolokal: {
    type: 'czterolokal',
    footprintW: 24,
    footprintD: 13,
    sideSetback: 4,
    rearSetback: 4,
    gapBetween: 8,
    pavedPerBuilding: 130,
    internalRoadWidth: 5,
    parkingPerUnit: 1.5,
    garagesPerBuilding: 0,
    usablePerBuilding: 420,
    targetMax: 3,
  },
}

export const UNITS_PER_BUILDING: Record<BuildingType, number> = { dwulokal: 2, czterolokal: 4 }

const PARKING_SPOT_M2 = 12.5 // miejsce 2,5 × 5 m
const DEFAULT_COVERAGE = 30
const DEFAULT_BIO = 40
const DEFAULT_FRONT_LINE = 6

function fitAlong(length: number, item: number, gap: number): number {
  if (length < item || item <= 0) return 0
  return Math.floor((length + gap) / (item + gap))
}

/** Uzupełnia brakujące wymiary. Jeśli znamy tylko powierzchnię, przyjmujemy prostokąt 1 : 1,6. */
export function resolveDims(p: PlotInput): Result['dims'] | null {
  const { area, width, depth } = p
  if (width && depth) return { width, depth, area: area ?? width * depth, estimated: false }
  if (area && width) return { width, depth: area / width, area, estimated: true }
  if (area && depth) return { width: area / depth, depth, area, estimated: true }
  if (area) {
    const w = Math.sqrt(area / 1.6)
    return { width: w, depth: area / w, area, estimated: true }
  }
  return null
}

function legalCap(p: PlotInput, a: Assumptions): { cap: number; check: Check } {
  const id = 'przeznaczenie'
  const label = 'Przeznaczenie terenu'
  switch (p.purpose) {
    case 'MW':
      return { cap: Infinity, check: { id, label, status: 'ok', note: 'MW: zabudowa wielorodzinna dopuszcza budynki 2- i 4-lokalowe.' } }
    case 'MN':
    case 'MN/U':
      if (a.type === 'czterolokal')
        return {
          cap: 0,
          check: {
            id,
            label,
            status: 'fail',
            note: 'MN to zabudowa jednorodzinna: budynek jednorodzinny może mieć najwyżej 2 lokale mieszkalne (art. 3 pkt 2a Prawa budowlanego). 4-lokalowy wymaga MW.',
          },
        }
      return { cap: Infinity, check: { id, label, status: 'ok', note: 'MN dopuszcza budynek z 2 lokalami. Sprawdź w MPZP, czy plan nie ogranicza liczby budynków na działce.' } }
    case 'U':
      return { cap: 0, check: { id, label, status: 'fail', note: 'Teren usługowy (U): bez zmiany planu nie postawisz tu budynków mieszkalnych.' } }
    case 'R':
      return { cap: 0, check: { id, label, status: 'fail', note: 'Grunt rolny (R): potrzebna zmiana przeznaczenia, a przy klasach I–III także wyłączenie z produkcji rolnej. Długa droga.' } }
    default:
      return { cap: Infinity, check: { id, label, status: 'unknown', note: 'Nie wiadomo, co mówi MPZP lub WZ. Bez tego wynik to tylko geometria.' } }
  }
}

export function analyze(p: PlotInput, a: Assumptions): Result {
  const checks: Check[] = []
  const dims = resolveDims(p)
  const unitsPer = UNITS_PER_BUILDING[a.type]
  const coveragePct = p.maxCoveragePct ?? DEFAULT_COVERAGE
  const bioPct = p.minBioPct ?? DEFAULT_BIO
  const frontLine = p.frontLine ?? DEFAULT_FRONT_LINE
  const footprint = a.footprintW * a.footprintD

  const legal = legalCap(p, a)

  if (!dims) {
    checks.push({ id: 'wymiary', label: 'Wymiary działki', status: 'unknown', note: 'Brak powierzchni i wymiarów. Uzupełnij je, żeby policzyć zabudowę.' })
    checks.push(legal.check)
    return emptyResult(checks)
  }

  // Obszar, na którym wolno stawiać budynki (po odsunięciu od granic i linii zabudowy).
  const envW = dims.width - 2 * a.sideSetback
  const envD = dims.depth - frontLine - a.rearSetback
  const envelope: Rect | null = envW > 0 && envD > 0 ? { x: a.sideSetback, y: frontLine, w: envW, d: envD } : null

  // Wariant A: jeden rząd wzdłuż frontu, bez dojazdu wewnętrznego.
  const colsA = envelope ? fitAlong(envW, a.footprintW, a.gapBetween) : 0
  // Wariant B: kilka rzędów w głąb, z dojazdem wewnętrznym wzdłuż jednej granicy.
  const colsB = envelope ? fitAlong(envW - a.internalRoadWidth, a.footprintW, a.gapBetween) : 0
  const rowsB = envelope ? fitAlong(envD, a.footprintD, a.gapBetween) : 0
  const geometry = Math.max(colsA, rowsB > 1 ? colsB * rowsB : 0)

  const coverage = Math.floor((dims.area * coveragePct) / 100 / footprint)
  const bioFor = (n: number, withRoad: boolean) =>
    dims.area - n * (footprint + a.pavedPerBuilding) - (withRoad ? a.internalRoadWidth * dims.depth : 0)
  const bioMin = (dims.area * bioPct) / 100
  let bio = 0
  for (let n = 1; n <= Math.max(geometry, 1) + 5; n++) {
    if (bioFor(n, n > colsA) >= bioMin) bio = n
    else break
  }

  const caps = { geometry, coverage, bio, legal: legal.cap }
  const physical = Math.min(geometry, coverage, bio, legal.cap)
  const count = Math.max(0, Math.min(physical, a.targetMax))
  const useRoad = count > colsA

  let limiter: Limiter = 'geometria'
  if (legal.cap === 0) limiter = 'przeznaczenie'
  else if (physical === coverage && coverage < geometry) limiter = 'pow. zabudowy'
  else if (physical === bio && bio < geometry) limiter = 'biologicznie czynna'

  // Rozmieszczenie budynków do rysunku.
  const buildings: Rect[] = []
  if (envelope && count > 0) {
    const cols = useRoad ? colsB : colsA
    const xStart = envelope.x + (useRoad ? a.internalRoadWidth : 0)
    for (let i = 0; i < count; i++) {
      const col = i % cols
      const row = Math.floor(i / cols)
      buildings.push({
        x: xStart + col * (a.footprintW + a.gapBetween),
        y: envelope.y + row * (a.footprintD + a.gapBetween),
        w: a.footprintW,
        d: a.footprintD,
      })
    }
  }
  const road: Rect | null = useRoad ? { x: a.sideSetback, y: 0, w: a.internalRoadWidth, d: dims.depth } : null

  const units = count * unitsPer
  const usableTotal = count * a.usablePerBuilding
  const coverageUsedPct = (count * footprint * 100) / dims.area
  const bioLeftPct = (bioFor(count, useRoad) * 100) / dims.area
  const required = Math.ceil(units * a.parkingPerUnit)
  const provided = count * a.garagesPerBuilding + count * Math.floor(a.pavedPerBuilding / PARKING_SPOT_M2 / 2)

  // ---- Lista kontrolna ----
  checks.push({
    id: 'wymiary',
    label: 'Wymiary działki',
    status: dims.estimated ? 'warn' : 'ok',
    note: dims.estimated
      ? `Ogłoszenie nie podaje pełnych wymiarów. Przyjęto ok. ${fmt(dims.width)} × ${fmt(dims.depth)} m. Sprawdź na mapie (geoportal).`
      : `${fmt(dims.width)} × ${fmt(dims.depth)} m, ${fmt(dims.area)} m².`,
  })

  const minFront = a.footprintW + 2 * a.sideSetback
  checks.push({
    id: 'front',
    label: 'Szerokość frontu',
    status: dims.width >= minFront ? 'ok' : 'fail',
    note:
      dims.width >= minFront
        ? `Minimum dla jednego budynku to ok. ${fmt(minFront)} m (budynek ${fmt(a.footprintW)} m + 2 × ${fmt(a.sideSetback)} m od granic).`
        : `Za wąsko: potrzeba ok. ${fmt(minFront)} m (budynek ${fmt(a.footprintW)} m + 2 × ${fmt(a.sideSetback)} m od granic), jest ${fmt(dims.width)} m.`,
  })

  const ratio = dims.depth / dims.width
  if (ratio > 4) checks.push({ id: 'ksztalt', label: 'Kształt', status: 'warn', note: 'Bardzo wąska i długa działka. Drugi rząd budynków wymaga dojazdu wewnętrznego.' })

  checks.push(legal.check)

  checks.push({
    id: 'planowanie',
    label: 'MPZP / warunki zabudowy',
    status: p.zoning === 'MPZP' ? 'ok' : p.zoning === 'WZ' ? 'ok' : p.zoning === 'BRAK' ? 'warn' : 'unknown',
    note:
      p.zoning === 'MPZP'
        ? 'Jest plan miejscowy: parametry są przewidywalne.'
        : p.zoning === 'WZ'
          ? 'Są wydane warunki zabudowy. Sprawdź, na kogo i na jaką inwestycję.'
          : p.zoning === 'BRAK'
            ? 'Brak planu: trzeba wystąpić o WZ, a zabudowa musi pasować do sąsiedztwa. Ryzyko i czas.'
            : 'Ogłoszenie nie mówi nic o planie. Sprawdź w gminie lub na geoportalu.',
  })

  checks.push({
    id: 'zabudowa',
    label: 'Powierzchnia zabudowy',
    status: p.maxCoveragePct == null ? 'unknown' : coverage >= Math.min(geometry, a.targetMax) ? 'ok' : 'warn',
    note: `${p.maxCoveragePct == null ? `Brak danych, przyjęto ${DEFAULT_COVERAGE}%. ` : ''}Limit pozwala na ${coverage} bud. po ${fmt(footprint)} m².`,
  })

  checks.push({
    id: 'pbc',
    label: 'Biologicznie czynna',
    status: p.minBioPct == null ? 'unknown' : bio >= Math.min(geometry, a.targetMax) ? 'ok' : 'warn',
    note: `${p.minBioPct == null ? `Brak danych, przyjęto min. ${DEFAULT_BIO}%. ` : ''}Po odjęciu budynków i utwardzeń zostaje ${fmt(Math.max(0, bioLeftPct))}% zieleni.`,
  })

  const mediaLabels: Record<keyof PlotInput['media'], string> = { woda: 'Woda', prad: 'Prąd', gaz: 'Gaz', kanalizacja: 'Kanalizacja' }
  for (const key of Object.keys(mediaLabels) as (keyof PlotInput['media'])[]) {
    const v = p.media[key]
    const extra =
      key === 'kanalizacja' && v === false ? ' Szambo lub oczyszczalnia przy kilku lokalach to koszt i problem przy sprzedaży.' : ''
    checks.push({
      id: `media-${key}`,
      label: mediaLabels[key],
      status: v === true ? 'ok' : v === false ? (key === 'gaz' ? 'warn' : 'fail') : 'unknown',
      note: (v === true ? 'W ogłoszeniu: jest.' : v === false ? 'W ogłoszeniu: brak.' : 'Brak informacji. Zapytaj o warunki przyłączenia.') + extra,
    })
  }

  checks.push({
    id: 'droga',
    label: 'Dostęp do drogi publicznej',
    status: p.publicRoad === true ? 'ok' : p.publicRoad === false ? 'fail' : 'unknown',
    note:
      p.publicRoad === true
        ? 'Dojazd z drogi publicznej.'
        : p.publicRoad === false
          ? 'Dojazd drogą prywatną lub przez służebność. Zweryfikuj w księdze wieczystej.'
          : 'Nie wiadomo, czy jest bezpośredni dostęp do drogi publicznej.',
  })

  checks.push({
    id: 'parking',
    label: 'Miejsca postojowe',
    status: count === 0 ? 'unknown' : provided >= required ? 'ok' : 'warn',
    note: count === 0 ? '—' : `Potrzeba ${required}, mieści się ok. ${provided} (garaże + podjazdy). Wymóg sprawdź w MPZP.`,
  })

  for (const r of p.risks) {
    checks.push({ id: `ryzyko-${r}`, label: 'Ryzyko z ogłoszenia', status: 'warn', note: r })
  }

  // ---- Ocena ----
  let score = 100
  for (const c of checks) {
    if (c.status === 'fail') score -= c.id.startsWith('media-') ? 12 : 20
    else if (c.status === 'warn') score -= 7
    else if (c.status === 'unknown') score -= 4
  }
  score = Math.max(0, Math.min(100, Math.round(score)))
  const verdict: Result['verdict'] = count === 0 ? 'odrzuć' : score >= 70 ? 'mocny kandydat' : 'warunkowo'

  return {
    dims,
    envelope,
    buildings,
    road,
    caps,
    count,
    limiter,
    units,
    usableTotal,
    coverageUsedPct,
    bioLeftPct,
    parking: { required, provided },
    pricePerUnit: p.price && units ? p.price / units : null,
    pricePerUsable: p.price && usableTotal ? p.price / usableTotal : null,
    score: count === 0 ? Math.min(score, 25) : score,
    verdict,
    checks,
  }
}

function emptyResult(checks: Check[]): Result {
  return {
    dims: { width: 0, depth: 0, area: 0, estimated: true },
    envelope: null,
    buildings: [],
    road: null,
    caps: { geometry: 0, coverage: 0, bio: 0, legal: 0 },
    count: 0,
    limiter: 'brak danych',
    units: 0,
    usableTotal: 0,
    coverageUsedPct: 0,
    bioLeftPct: 0,
    parking: { required: 0, provided: 0 },
    pricePerUnit: null,
    pricePerUsable: null,
    score: 0,
    verdict: 'odrzuć',
    checks,
  }
}

export function fmt(n: number, digits = 0): string {
  return n.toLocaleString('pl-PL', { maximumFractionDigits: digits, minimumFractionDigits: 0 })
}
