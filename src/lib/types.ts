export type Zoning = 'MPZP' | 'WZ' | 'BRAK' | 'NIEZNANE'
export type Purpose = 'MN' | 'MW' | 'MN/U' | 'U' | 'R' | 'NIEZNANE'
export type BuildingType = 'dwulokal' | 'czterolokal'
export type Tri = boolean | null

export interface Media {
  woda: Tri
  prad: Tri
  gaz: Tri
  kanalizacja: Tri
}

/** Parametry działki: wyciągnięte z ogłoszenia (AI lub parser) i poprawiane ręcznie. */
export interface PlotInput {
  location: string
  area: number | null // m²
  width: number | null // front działki, m
  depth: number | null // m
  price: number | null // zł
  zoning: Zoning
  purpose: Purpose
  maxCoveragePct: number | null // maks. powierzchnia zabudowy z MPZP/WZ
  minBioPct: number | null // min. powierzchnia biologicznie czynna
  frontLine: number | null // nieprzekraczalna linia zabudowy od drogi, m
  publicRoad: Tri
  media: Media
  risks: string[]
}

/** Założenia projektowe: typ budynku i odległości. Wszystko edytowalne w UI. */
export interface Assumptions {
  type: BuildingType
  footprintW: number // szerokość budynku wzdłuż frontu, m
  footprintD: number // głębokość budynku, m
  sideSetback: number // od granicy bocznej, m
  rearSetback: number // od granicy tylnej, m
  gapBetween: number // między budynkami na działce, m
  pavedPerBuilding: number // podjazdy, dojścia, m²
  internalRoadWidth: number // dojazd wewnętrzny przy drugim rzędzie, m
  parkingPerUnit: number // wymagane miejsca na lokal
  garagesPerBuilding: number
  usablePerBuilding: number // PUM na budynek, m²
  targetMax: number // ile budynków chce klient maksymalnie
}

export type CheckStatus = 'ok' | 'warn' | 'fail' | 'unknown'

export interface Check {
  id: string
  label: string
  status: CheckStatus
  note: string
}

export interface Rect {
  x: number
  y: number
  w: number
  d: number
}

export type Limiter = 'geometria' | 'pow. zabudowy' | 'biologicznie czynna' | 'przeznaczenie' | 'brak danych'

export interface Result {
  dims: { width: number; depth: number; area: number; estimated: boolean }
  envelope: Rect | null
  buildings: Rect[]
  road: Rect | null
  caps: { geometry: number; coverage: number; bio: number; legal: number }
  count: number
  limiter: Limiter
  units: number
  usableTotal: number
  coverageUsedPct: number
  bioLeftPct: number
  parking: { required: number; provided: number }
  pricePerUnit: number | null
  pricePerUsable: number | null
  score: number
  verdict: 'mocny kandydat' | 'warunkowo' | 'odrzuć'
  checks: Check[]
}
