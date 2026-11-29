import { useMemo, useState } from 'react'
import { SitePlan } from './components/SitePlan'
import { analyze, fmt, PRESETS, UNITS_PER_BUILDING } from './lib/engine'
import { emptyPlot, parseListing, PURPOSES, ZONINGS } from './lib/parse'
import { SAMPLES } from './lib/samples'
import { sanitizePlot } from './lib/sanitize'
import type { Assumptions, BuildingType, Check, PlotInput, Purpose, Result, Tri, Zoning } from './lib/types'

type Source = 'ai' | 'parser' | 'manual'
type Brief = { headline: string; summary: string; questions: string[]; nextStep: string }

async function postJSON<T>(url: string, body: unknown, timeoutMs = 30_000): Promise<T> {
  const ctrl = new AbortController()
  const t = setTimeout(() => ctrl.abort(), timeoutMs)
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: ctrl.signal,
    })
    if (!res.ok) throw new Error(String(res.status))
    return (await res.json()) as T
  } finally {
    clearTimeout(t)
  }
}

export default function App() {
  const [text, setText] = useState('')
  const [plot, setPlot] = useState<PlotInput>(emptyPlot())
  const [assumptions, setAssumptions] = useState<Assumptions>(PRESETS.dwulokal)
  const [source, setSource] = useState<Source | null>(null)
  const [loading, setLoading] = useState(false)
  const [brief, setBrief] = useState<Brief | null>(null)
  const [briefState, setBriefState] = useState<'idle' | 'loading' | 'error'>('idle')
  const [copied, setCopied] = useState(false)

  const result = useMemo(() => analyze(plot, assumptions), [plot, assumptions])
  const hasData = source !== null

  async function run(input = text) {
    if (input.trim().length < 20) return
    setLoading(true)
    setBrief(null)
    setBriefState('idle')
    try {
      const data = await postJSON<{ plot: unknown }>('/api/extract', { text: input })
      const fromAi = sanitizePlot(data.plot)
      // Parser lokalny uzupełnia to, czego model nie podał.
      setPlot(mergePlots(fromAi, parseListing(input)))
      setSource('ai')
    } catch {
      setPlot(parseListing(input))
      setSource('parser')
    } finally {
      setLoading(false)
      if (window.innerWidth < 1024) setTimeout(() => document.getElementById('wynik')?.scrollIntoView({ behavior: 'smooth' }), 50)
    }
  }

  function edit(patch: Partial<PlotInput>) {
    setPlot((p) => ({ ...p, ...patch }))
    setSource((s) => s ?? 'manual')
    setBrief(null)
  }

  function setType(type: BuildingType) {
    setAssumptions((a) => ({ ...PRESETS[type], targetMax: a.targetMax }))
    setBrief(null)
  }

  async function makeBrief() {
    setBriefState('loading')
    try {
      const data = await postJSON<Brief>('/api/brief', {
        plot,
        typ: assumptions.type,
        wynik: {
          budynki: result.count,
          lokale: result.units,
          ograniczenie: result.limiter,
          ocena: result.score,
          werdykt: result.verdict,
          cenaZaLokal: result.pricePerUnit,
          kontrola: result.checks.map((c) => `${c.label}: ${c.status} (${c.note})`),
        },
      })
      setBrief(data)
      setBriefState('idle')
    } catch {
      setBriefState('error')
    }
  }

  async function copyReport() {
    await navigator.clipboard.writeText(reportText(plot, assumptions, result, brief))
    setCopied(true)
    setTimeout(() => setCopied(false), 1800)
  }

  return (
    <div className="mx-auto max-w-6xl px-4 pb-20 sm:px-6">
      <header className="flex items-center justify-between py-6">
        <div className="flex items-center gap-2.5">
          <img src="/favicon.svg" alt="" className="h-7 w-7" />
          <span className="font-serif text-lg font-semibold tracking-tight">Działka Check</span>
        </div>
        <a
          href="https://github.com/WBQ07/dzialka-check"
          className="rounded-full border border-ink/15 px-3 py-1 text-xs text-ink/60 transition hover:border-ink/40 hover:text-ink"
        >
          Kod na GitHubie
        </a>
      </header>

      <section className="pt-6 pb-10 sm:pt-10">
        <p className="mb-3 font-mono text-[11px] tracking-[0.2em] text-gold uppercase">Screening gruntów inwestycyjnych</p>
        <h1 className="max-w-3xl font-serif text-4xl leading-[1.05] font-semibold tracking-tight sm:text-5xl">
          Ile budynków naprawdę zmieści się na tej działce?
        </h1>
        <p className="mt-4 max-w-2xl text-base text-ink/65">
          Wklej ogłoszenie. AI wyciąga parametry, a kalkulator sprawdza odległości od granic, powierzchnię zabudowy, zieleń,
          media i przeznaczenie w planie. W 30 sekund wiesz, czy dzwonić do sprzedającego.
        </p>
      </section>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
        {/* LEWA KOLUMNA */}
        <div className="space-y-6">
          <div className="card">
            <label htmlFor="listing" className="label">
              Treść ogłoszenia
            </label>
            <textarea
              id="listing"
              value={text}
              onChange={(e) => setText(e.target.value)}
              rows={7}
              maxLength={8000}
              placeholder="Wklej opis działki z portalu, MLS albo wiadomości od agenta…"
              className="field resize-y leading-relaxed"
            />
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <button
                onClick={() => run()}
                disabled={loading || text.trim().length < 20}
                className="rounded-full bg-moss px-5 py-2.5 text-sm font-medium text-paper transition hover:bg-ink disabled:cursor-not-allowed disabled:opacity-40"
              >
                {loading ? 'Analizuję…' : 'Analizuj działkę'}
              </button>
              <span className="text-xs text-ink/45">albo przykład:</span>
              {SAMPLES.map((s) => (
                <button
                  key={s.label}
                  onClick={() => {
                    setText(s.text)
                    run(s.text)
                  }}
                  className="rounded-full border border-ink/15 px-3 py-1.5 text-xs text-ink/70 transition hover:border-moss hover:text-moss"
                >
                  {s.label}
                </button>
              ))}
            </div>
            {source && (
              <p className="mt-3 text-xs text-ink/50">
                {source === 'ai' && 'Parametry wyciągnięte przez AI. Sprawdź je i popraw poniżej.'}
                {source === 'parser' && 'AI niedostępne, użyto parsera lokalnego. Sprawdź parametry poniżej.'}
                {source === 'manual' && 'Parametry wpisane ręcznie.'}
              </p>
            )}
          </div>

          <PlotForm plot={plot} onChange={edit} />
          <AssumptionsPanel a={assumptions} setA={setAssumptions} setType={setType} />
        </div>

        {/* PRAWA KOLUMNA */}
        <div id="wynik" className="scroll-mt-4 space-y-6 lg:sticky lg:top-6 lg:self-start">
          <Verdict result={result} type={assumptions.type} active={hasData} />
          <div className="card">
            <SitePlan result={result} assumptions={assumptions} />
          </div>
          <Checklist checks={result.checks} active={hasData} />

          <div className="card">
            <div className="flex flex-wrap items-center gap-2">
              <button
                onClick={makeBrief}
                disabled={!hasData || briefState === 'loading'}
                className="rounded-full bg-ink px-4 py-2 text-sm font-medium text-paper transition hover:bg-moss disabled:opacity-40"
              >
                {briefState === 'loading' ? 'Piszę notatkę…' : 'Notatka dla inwestora (AI)'}
              </button>
              <button
                onClick={copyReport}
                disabled={!hasData}
                className="rounded-full border border-ink/20 px-4 py-2 text-sm transition hover:border-ink disabled:opacity-40"
              >
                {copied ? 'Skopiowano' : 'Kopiuj raport'}
              </button>
            </div>
            {briefState === 'error' && <p className="mt-3 text-sm text-brick">AI jest teraz niedostępne. Raport z kalkulatora możesz skopiować.</p>}
            {brief && (
              <div className="mt-4 space-y-3 text-sm">
                <p className="font-serif text-lg leading-snug">{brief.headline}</p>
                <p className="text-ink/75">{brief.summary}</p>
                {brief.questions.length > 0 && (
                  <div>
                    <p className="label">Zapytaj</p>
                    <ul className="list-disc space-y-1 pl-5 text-ink/75">
                      {brief.questions.map((q) => (
                        <li key={q}>{q}</li>
                      ))}
                    </ul>
                  </div>
                )}
                <p className="border-l-2 border-gold pl-3 text-ink/80">{brief.nextStep}</p>
              </div>
            )}
          </div>
        </div>
      </div>

      <footer className="mt-16 border-t border-ink/10 pt-6 text-xs leading-relaxed text-ink/45">
        Wynik to szybki screening, nie opinia urbanistyczna. Odległości od granic przyjęto wg § 12 rozporządzenia w sprawie warunków
        technicznych (4 m ściana z oknami, 3 m bez). Ostatecznie liczy się MPZP lub decyzja WZ, a wymiary sprawdź na geoportalu.
      </footer>
    </div>
  )
}

function mergePlots(primary: PlotInput, backup: PlotInput): PlotInput {
  const out: PlotInput = { ...primary, media: { ...primary.media } }
  for (const k of ['area', 'width', 'depth', 'price', 'maxCoveragePct', 'minBioPct', 'frontLine'] as const) {
    if (out[k] == null) out[k] = backup[k]
  }
  if (out.zoning === 'NIEZNANE') out.zoning = backup.zoning
  if (out.purpose === 'NIEZNANE') out.purpose = backup.purpose
  if (out.publicRoad == null) out.publicRoad = backup.publicRoad
  if (!out.location) out.location = backup.location
  for (const k of Object.keys(out.media) as (keyof PlotInput['media'])[]) {
    if (out.media[k] == null) out.media[k] = backup.media[k]
  }
  if (out.risks.length === 0) out.risks = backup.risks
  return out
}

/* ---------- Formularz parametrów ---------- */

function NumField({ label, value, onChange, suffix }: { label: string; value: number | null; onChange: (v: number | null) => void; suffix?: string }) {
  return (
    <label className="block">
      <span className="label">{label}</span>
      <div className="relative">
        <input
          type="number"
          inputMode="decimal"
          min={0}
          value={value ?? ''}
          onChange={(e) => {
            const v = e.target.value === '' ? null : Number(e.target.value)
            onChange(v != null && Number.isFinite(v) && v >= 0 ? v : null)
          }}
          className="field pr-10"
        />
        {suffix && <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-xs text-ink/40">{suffix}</span>}
      </div>
    </label>
  )
}

function TriToggle({ label, value, onChange }: { label: string; value: Tri; onChange: (v: Tri) => void }) {
  const next = value === null ? true : value === true ? false : null
  const style = value === true ? 'border-moss bg-moss text-paper' : value === false ? 'border-brick/50 bg-brick/10 text-brick' : 'border-ink/15 text-ink/50'
  return (
    <button type="button" onClick={() => onChange(next)} className={`rounded-full border px-3 py-1.5 text-xs transition ${style}`} title="Kliknij: jest / brak / nie wiadomo">
      {value === true ? '✓ ' : value === false ? '✕ ' : '? '}
      {label}
    </button>
  )
}

function PlotForm({ plot, onChange }: { plot: PlotInput; onChange: (p: Partial<PlotInput>) => void }) {
  return (
    <div className="card">
      <div className="mb-4 flex items-baseline justify-between">
        <h2 className="font-serif text-xl font-semibold">Parametry działki</h2>
        <span className="text-xs text-ink/40">edytowalne</span>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <label className="col-span-2 block sm:col-span-3">
          <span className="label">Lokalizacja</span>
          <input value={plot.location} maxLength={80} onChange={(e) => onChange({ location: e.target.value })} className="field" />
        </label>
        <NumField label="Powierzchnia" suffix="m²" value={plot.area} onChange={(v) => onChange({ area: v })} />
        <NumField label="Front" suffix="m" value={plot.width} onChange={(v) => onChange({ width: v })} />
        <NumField label="Głębokość" suffix="m" value={plot.depth} onChange={(v) => onChange({ depth: v })} />
        <NumField label="Cena" suffix="zł" value={plot.price} onChange={(v) => onChange({ price: v })} />
        <NumField label="Maks. zabudowa" suffix="%" value={plot.maxCoveragePct} onChange={(v) => onChange({ maxCoveragePct: v })} />
        <NumField label="Min. bio. czynna" suffix="%" value={plot.minBioPct} onChange={(v) => onChange({ minBioPct: v })} />
        <NumField label="Linia zabudowy" suffix="m" value={plot.frontLine} onChange={(v) => onChange({ frontLine: v })} />
        <label className="block">
          <span className="label">Plan</span>
          <select value={plot.zoning} onChange={(e) => onChange({ zoning: e.target.value as Zoning })} className="field">
            {ZONINGS.map((z) => (
              <option key={z} value={z}>
                {z === 'BRAK' ? 'brak planu' : z === 'NIEZNANE' ? 'nie wiadomo' : z}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="label">Przeznaczenie</span>
          <select value={plot.purpose} onChange={(e) => onChange({ purpose: e.target.value as Purpose })} className="field">
            {PURPOSES.map((p) => (
              <option key={p} value={p}>
                {p === 'NIEZNANE' ? 'nie wiadomo' : p}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="mt-4">
        <span className="label">Media i dojazd</span>
        <div className="flex flex-wrap gap-2">
          <TriToggle label="woda" value={plot.media.woda} onChange={(v) => onChange({ media: { ...plot.media, woda: v } })} />
          <TriToggle label="prąd" value={plot.media.prad} onChange={(v) => onChange({ media: { ...plot.media, prad: v } })} />
          <TriToggle label="gaz" value={plot.media.gaz} onChange={(v) => onChange({ media: { ...plot.media, gaz: v } })} />
          <TriToggle label="kanalizacja" value={plot.media.kanalizacja} onChange={(v) => onChange({ media: { ...plot.media, kanalizacja: v } })} />
          <TriToggle label="droga publiczna" value={plot.publicRoad} onChange={(v) => onChange({ publicRoad: v })} />
        </div>
      </div>
    </div>
  )
}

function AssumptionsPanel({ a, setA, setType }: { a: Assumptions; setA: (fn: (a: Assumptions) => Assumptions) => void; setType: (t: BuildingType) => void }) {
  const set = (patch: Partial<Assumptions>) => setA((x) => ({ ...x, ...patch }))
  return (
    <div className="card">
      <h2 className="mb-3 font-serif text-xl font-semibold">Co chcesz postawić</h2>
      <div className="mb-4 inline-flex rounded-full bg-sand p-1">
        {(['dwulokal', 'czterolokal'] as BuildingType[]).map((t) => (
          <button
            key={t}
            onClick={() => setType(t)}
            className={`rounded-full px-4 py-1.5 text-sm transition ${a.type === t ? 'bg-white shadow-sm' : 'text-ink/55 hover:text-ink'}`}
          >
            {t === 'dwulokal' ? 'Budynek 2-lokalowy' : 'Budynek 4-lokalowy'}
          </button>
        ))}
      </div>
      <details className="group">
        <summary className="cursor-pointer text-sm text-ink/60 select-none hover:text-ink">Założenia projektowe (wymiary, odległości, parking)</summary>
        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
          <NumField label="Szer. budynku" suffix="m" value={a.footprintW} onChange={(v) => v && set({ footprintW: v })} />
          <NumField label="Głęb. budynku" suffix="m" value={a.footprintD} onChange={(v) => v && set({ footprintD: v })} />
          <NumField label="Od granicy bocznej" suffix="m" value={a.sideSetback} onChange={(v) => v != null && set({ sideSetback: v })} />
          <NumField label="Od granicy tylnej" suffix="m" value={a.rearSetback} onChange={(v) => v != null && set({ rearSetback: v })} />
          <NumField label="Między budynkami" suffix="m" value={a.gapBetween} onChange={(v) => v != null && set({ gapBetween: v })} />
          <NumField label="Utwardzenia / bud." suffix="m²" value={a.pavedPerBuilding} onChange={(v) => v != null && set({ pavedPerBuilding: v })} />
          <NumField label="PUM / budynek" suffix="m²" value={a.usablePerBuilding} onChange={(v) => v && set({ usablePerBuilding: v })} />
          <NumField label="Miejsca / lokal" value={a.parkingPerUnit} onChange={(v) => v != null && set({ parkingPerUnit: v })} />
          <NumField label="Cel: maks. budynków" value={a.targetMax} onChange={(v) => v && set({ targetMax: Math.min(10, Math.round(v)) })} />
        </div>
        <p className="mt-3 text-xs text-ink/45">
          4 m od granicy dotyczy ściany z oknami. Jeśli boczne ściany będą bez okien, zmień na 3 m. Odstęp między budynkami to założenie
          (przesłanianie, ppoż.), nie sztywny przepis.
        </p>
      </details>
    </div>
  )
}

/* ---------- Wynik ---------- */

const STROKE: Record<Result['verdict'], string> = { 'mocny kandydat': '#1f3a2e', warunkowo: '#a86a12', 'odrzuć': '#a13d2d' }

function Verdict({ result, type, active }: { result: Result; type: BuildingType; active: boolean }) {
  const tone =
    result.verdict === 'mocny kandydat' ? 'text-moss' : result.verdict === 'warunkowo' ? 'text-amber' : 'text-brick'
  const ring = active ? result.score : 0
  const C = 2 * Math.PI * 34
  return (
    <div className="card overflow-hidden">
      <div className="flex items-start gap-5">
        <svg viewBox="0 0 80 80" className="h-20 w-20 shrink-0">
          <circle cx="40" cy="40" r="34" fill="none" stroke="rgba(23,32,27,0.1)" strokeWidth="7" />
          <circle
            cx="40"
            cy="40"
            r="34"
            fill="none"
            stroke={active ? STROKE[result.verdict] : 'transparent'}
            strokeWidth="7"
            strokeLinecap="round"
            strokeDasharray={`${(ring / 100) * C} ${C}`}
            transform="rotate(-90 40 40)"
            style={{ transition: 'stroke-dasharray 700ms ease' }}
          />
          <text x="40" y="47" textAnchor="middle" fontSize="20" fontWeight="600" fill="#17201b" fontFamily="Fraunces, Georgia, serif">
            {active ? result.score : '–'}
          </text>
        </svg>
        <div className="min-w-0">
          <p className="label">Werdykt</p>
          <p className={`font-serif text-2xl font-semibold ${active ? tone : 'text-ink/30'}`}>{active ? result.verdict : 'czeka na dane'}</p>
          {active && (
            <p className="mt-1 text-sm text-ink/60">
              Ogranicza: <span className="font-medium text-ink">{result.limiter}</span>
            </p>
          )}
        </div>
      </div>
      <dl className="mt-5 grid grid-cols-2 gap-px overflow-hidden rounded-xl bg-ink/10 sm:grid-cols-4">
        <Stat k="Budynki" v={active ? String(result.count) : '–'} hint={`maks. geometrycznie ${result.caps.geometry}`} />
        <Stat k="Lokale" v={active ? String(result.units) : '–'} hint={`po ${UNITS_PER_BUILDING[type]} w budynku`} />
        <Stat k="PUM" v={active && result.usableTotal ? `${fmt(result.usableTotal)} m²` : '–'} hint="pow. użytkowa" />
        <Stat
          k="Grunt / lokal"
          v={active && result.pricePerUnit ? `${fmt(result.pricePerUnit / 1000)} tys.` : '–'}
          hint={result.pricePerUsable ? `${fmt(result.pricePerUsable)} zł/m² PUM` : 'brak ceny'}
        />
      </dl>
    </div>
  )
}

function Stat({ k, v, hint }: { k: string; v: string; hint: string }) {
  return (
    <div className="bg-paper/90 px-3 py-3">
      <dt className="text-[11px] tracking-wide text-ink/50 uppercase">{k}</dt>
      <dd className="mt-0.5 font-serif text-xl font-semibold">{v}</dd>
      <dd className="truncate text-[11px] text-ink/45">{hint}</dd>
    </div>
  )
}

const ICON: Record<Check['status'], string> = { ok: '✓', warn: '!', fail: '✕', unknown: '?' }
const ICON_STYLE: Record<Check['status'], string> = {
  ok: 'bg-moss text-paper',
  warn: 'bg-amber/15 text-amber',
  fail: 'bg-brick text-paper',
  unknown: 'bg-ink/10 text-ink/50',
}

function Checklist({ checks, active }: { checks: Check[]; active: boolean }) {
  if (!active) return null
  const order: Check['status'][] = ['fail', 'warn', 'unknown', 'ok']
  const sorted = [...checks].sort((a, b) => order.indexOf(a.status) - order.indexOf(b.status))
  return (
    <div className="card">
      <h2 className="mb-3 font-serif text-xl font-semibold">Lista kontrolna</h2>
      <ul className="divide-y divide-ink/8">
        {sorted.map((c) => (
          <li key={c.id + c.note} className="flex gap-3 py-2.5">
            <span className={`mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full text-[11px] font-bold ${ICON_STYLE[c.status]}`}>{ICON[c.status]}</span>
            <div className="min-w-0 text-sm">
              <p className="font-medium">{c.label}</p>
              <p className="text-ink/60">{c.note}</p>
            </div>
          </li>
        ))}
      </ul>
    </div>
  )
}

function reportText(p: PlotInput, a: Assumptions, r: Result, brief: Brief | null): string {
  const lines = [
    `DZIAŁKA: ${p.location || 'lokalizacja nieznana'}, ${fmt(r.dims.area)} m² (${fmt(r.dims.width, 1)} × ${fmt(r.dims.depth, 1)} m)${p.price ? `, ${fmt(p.price)} zł` : ''}`,
    `Typ: budynek ${a.type === 'dwulokal' ? '2' : '4'}-lokalowy. Mieści się: ${r.count} bud. / ${r.units} lokali. Ogranicza: ${r.limiter}.`,
    `Ocena: ${r.score}/100, ${r.verdict}.`,
    r.pricePerUnit ? `Grunt na lokal: ${fmt(r.pricePerUnit)} zł.` : '',
    '',
    ...r.checks.filter((c) => c.status !== 'ok').map((c) => `[${ICON[c.status]}] ${c.label}: ${c.note}`),
  ]
  if (brief) lines.push('', brief.headline, brief.summary, ...brief.questions.map((q) => `- ${q}`), brief.nextStep)
  return lines.filter((l, i, arr) => !(l === '' && arr[i - 1] === '')).join('\n')
}
