import type { PlotInput, Purpose, Tri, Zoning } from './types'

/**
 * Parser bez AI. Działa zawsze, także bez klucza API, i jest punktem odniesienia dla wyniku z modelu.
 * Szuka typowych sformułowań z polskich ogłoszeń o działkach.
 */

const num = (s: string) => Number(s.replace(/\s/g, '').replace(',', '.'))

export function emptyPlot(): PlotInput {
  return {
    location: '',
    area: null,
    width: null,
    depth: null,
    price: null,
    zoning: 'NIEZNANE',
    purpose: 'NIEZNANE',
    maxCoveragePct: null,
    minBioPct: null,
    frontLine: null,
    publicRoad: null,
    media: { woda: null, prad: null, gaz: null, kanalizacja: null },
    risks: [],
  }
}

function mediaState(text: string, words: string[]): Tri {
  const t = text.toLowerCase()
  const stem = words.join('|')
  if (new RegExp(`(brak|bez|nie ma)\\s+(\\S+\\s+){0,2}(${stem})`).test(t)) return false
  if (new RegExp(`(${stem})[^.,;\\n]{0,25}(w drodze|w ulicy|na działce|na granicy|przy działce|dostępn|jest|podłączon|przyłącz)`).test(t)) return true
  if (new RegExp(`(media|uzbrojenie)[^.\\n]{0,60}(${stem})`).test(t)) return true
  if (new RegExp(`(pełne uzbrojenie|wszystkie media|pełne media)`).test(t)) return true
  return null
}

const RISK_PATTERNS: [RegExp, string][] = [
  [/służebnoś/i, 'Wzmianka o służebności. Sprawdź treść w księdze wieczystej.'],
  [/lini[aię] (wysokiego|średniego) napięcia|linia energetyczna|słup energetyczny/i, 'Linia energetyczna na lub przy działce: strefa ochronna może zabrać część terenu.'],
  [/zalew|powodzi|podmok/i, 'Możliwe ryzyko zalewowe lub podmokły teren.'],
  [/klas[ayi]\s*(I|II|III)\b|grunt rolny|rola\b/i, 'Grunt rolny w opisie: sprawdź klasę i możliwość wyłączenia z produkcji.'],
  [/udzia[łl][a-ząćęłńóśźż]*\s+w\s+drodze|drog[a-ząę]* gruntow|drog[a-ząę]* wewnętrzn/i, 'Dojazd drogą wewnętrzną lub przez udział: sprawdź status prawny.'],
  [/spadek terenu|skarpa|nachylon/i, 'Spadek terenu: wyższy koszt fundamentów i niwelacji.'],
  [/las\b|zadrzewion|drzewostan/i, 'Zadrzewienie: wycinka może wymagać zgody.'],
]

export function parseListing(text: string): PlotInput {
  const p = emptyPlot()
  const t = text.replace(/ /g, ' ')
  const lower = t.toLowerCase()

  // Powierzchnia: m², ary, hektary.
  const m2 = t.match(/(\d[\d\s]*(?:[.,]\d+)?)\s*(?:m2|m²|mkw|m\.\s?kw|metrów kw)/i)
  const ar = t.match(/(\d+(?:[.,]\d+)?)\s*(?:ar(?:y|ów)?)\b/i)
  const ha = t.match(/(\d+(?:[.,]\d+)?)\s*ha\b/i)
  if (m2) p.area = num(m2[1])
  else if (ar) p.area = num(ar[1]) * 100
  else if (ha) p.area = num(ha[1]) * 10000

  // Wymiary "30 x 45 m".
  const dims = t.match(/(\d+(?:[.,]\d+)?)\s*(?:m\s*)?[x×]\s*(\d+(?:[.,]\d+)?)\s*m/i)
  if (dims) {
    const a = num(dims[1])
    const b = num(dims[2])
    p.width = Math.min(a, b)
    p.depth = Math.max(a, b)
  }
  const front = t.match(/front[a-ząćęłńóśźż]*\s*(?:działki\s*)?(?:ok\.?|około|ma|o szerokości|:)?\s*(\d+(?:[.,]\d+)?)\s*m/i)
  if (front) p.width = num(front[1])

  // Cena.
  const price = t.match(/(?:cena[^\d]{0,15})?(\d{1,3}(?:[\s.]\d{3})+|\d{5,})\s*(?:zł|pln)/i)
  if (price) p.price = num(price[1].replace(/\./g, ''))

  // Plan i przeznaczenie.
  const hasWZ = /warunki zabudowy|\bwz\b/i.test(t)
  if (/brak (mpzp|planu)/i.test(t)) p.zoning = hasWZ ? 'WZ' : 'BRAK'
  else if (/mpzp|plan(?:ie|u)? miejscow/i.test(t)) p.zoning = 'MPZP'
  else if (hasWZ) p.zoning = 'WZ'

  const purposeMatch =
    t.match(/(?:\d+\s?|symbol[a-ząćęłńóśźż]*\s+|oznacz[a-ząćęłńóśźż]*\s+|teren[a-ząćęłńóśźż]*\s+)(MW|MN\/U|MNU|MN|U|R)\b/) ??
    t.match(/\b(MW|MN\/U|MNU|MN)\b/)
  const purposeMap: Record<string, Purpose> = { MW: 'MW', 'MN/U': 'MN/U', MNU: 'MN/U', MN: 'MN', U: 'U', R: 'R' }
  if (purposeMatch) p.purpose = purposeMap[purposeMatch[1]]
  else if (/wielorodzinn/i.test(t)) p.purpose = 'MW'
  else if (/jednorodzinn|bliźniak|szeregow/i.test(t)) p.purpose = 'MN'
  else if (/rolna|rolny/i.test(t)) p.purpose = 'R'

  const cov = t.match(/powierzchni[a-ząćęłńóśźż]* zabudowy[^\d%]{0,30}(\d{1,2})\s*%/i)
  if (cov) p.maxCoveragePct = num(cov[1])
  const bio = t.match(/biologicznie czynn[a-ząćęłńóśźż]*[^\d%]{0,30}(\d{1,2})\s*%/i)
  if (bio) p.minBioPct = num(bio[1])
  const line = t.match(/lini[a-ząćęłńóśźż]* zabudowy[^\d]{0,30}(\d+(?:[.,]\d+)?)\s*m/i)
  if (line) p.frontLine = num(line[1])

  // Media.
  p.media.woda = mediaState(lower, ['woda', 'wodociąg', 'wody'])
  p.media.prad = mediaState(lower, ['prąd', 'prądu', 'energia', 'energii'])
  p.media.gaz = mediaState(lower, ['gaz', 'gazu', 'gazowa'])
  p.media.kanalizacja = mediaState(lower, ['kanalizacja', 'kanalizacji', 'kanalizacyjn'])

  if (/drog[a-ząćęłńóśźż]* (publiczn|gminn|asfaltow|powiatow)|ulica asfaltowa|dojazd asfaltow/i.test(t)) p.publicRoad = true
  if (/drog[a-ząę]* gruntow|służebnoś[a-ząćęłńóśźż]* (drogi|przejazdu)|dojazd przez/i.test(t)) p.publicRoad = false

  // Lokalizacja: pierwsza fraza po "w"/"gm." z wielkiej litery.
  const loc = t.match(/(?:gm\.|gmina|miejscowo\w+|w)\s+([A-ZŁŚŻŹĆ][\wąćęłńóśźż-]+(?:\s+[A-ZŁŚŻŹĆ][\wąćęłńóśźż-]+)?)/)
  if (loc) p.location = loc[1]

  for (const [re, msg] of RISK_PATTERNS) if (re.test(t)) p.risks.push(msg)

  return p
}

export const ZONINGS: Zoning[] = ['MPZP', 'WZ', 'BRAK', 'NIEZNANE']
export const PURPOSES: Purpose[] = ['MN', 'MW', 'MN/U', 'U', 'R', 'NIEZNANE']
