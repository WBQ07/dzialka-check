import type { Assumptions, Result } from '../lib/types'
import { fmt } from '../lib/engine'

/** Rzut działki w skali. Góra rysunku = front od drogi. */
export function SitePlan({ result, assumptions }: { result: Result; assumptions: Assumptions }) {
  const { dims, envelope, buildings, road } = result
  if (!dims.area) {
    return (
      <div className="grid h-64 place-items-center rounded-2xl border border-dashed border-ink/15 text-sm text-ink/50">
        Rzut pojawi się po podaniu wymiarów
      </div>
    )
  }

  const pad = 26
  const maxW = 520
  const maxH = 420
  const scale = Math.min((maxW - 2 * pad) / dims.width, (maxH - 2 * pad - 18) / dims.depth)
  const W = dims.width * scale + 2 * pad
  const H = dims.depth * scale + 2 * pad + 18
  const X = (m: number) => pad + m * scale
  const Y = (m: number) => pad + 18 + m * scale

  return (
    <figure className="m-0">
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label="Rzut działki z rozmieszczeniem budynków">
        <defs>
          <pattern id="hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <line x1="0" y1="0" x2="0" y2="6" stroke="currentColor" strokeWidth="1" className="text-moss/25" />
          </pattern>
        </defs>

        {/* droga */}
        <rect x={pad - 8} y={2} width={W - 2 * pad + 16} height={16} rx={3} className="fill-ink/[0.06]" />
        <text x={W / 2} y={13.5} textAnchor="middle" className="fill-ink/50 font-mono text-[9px] tracking-widest">
          DROGA
        </text>

        {/* działka */}
        <rect x={X(0)} y={Y(0)} width={dims.width * scale} height={dims.depth * scale} className="fill-paper stroke-ink" strokeWidth={1.5} />
        <rect x={X(0)} y={Y(0)} width={dims.width * scale} height={dims.depth * scale} fill="url(#hatch)" />

        {/* obszar dozwolonej zabudowy */}
        {envelope && (
          <rect
            x={X(envelope.x)}
            y={Y(envelope.y)}
            width={envelope.w * scale}
            height={envelope.d * scale}
            className="fill-paper stroke-moss/60"
            strokeDasharray="4 3"
            strokeWidth={1}
          />
        )}

        {road && <rect x={X(road.x)} y={Y(road.y)} width={road.w * scale} height={road.d * scale} className="fill-ink/10" />}

        {buildings.map((b, i) => (
          <g key={i}>
            <rect x={X(b.x)} y={Y(b.y)} width={b.w * scale} height={b.d * scale} rx={2} className="fill-moss" />
            <text
              x={X(b.x + b.w / 2)}
              y={Y(b.y + b.d / 2) + 4}
              textAnchor="middle"
              className="fill-paper font-mono text-[11px] font-medium"
            >
              B{i + 1} · {assumptions.type === 'dwulokal' ? '2' : '4'} lok.
            </text>
          </g>
        ))}

        {/* wymiary */}
        <text x={X(dims.width / 2)} y={H - 6} textAnchor="middle" className="fill-ink/60 font-mono text-[10px]">
          {fmt(dims.width, 1)} m
        </text>
        <text
          x={pad - 10}
          y={Y(dims.depth / 2)}
          textAnchor="middle"
          transform={`rotate(-90 ${pad - 10} ${Y(dims.depth / 2)})`}
          className="fill-ink/60 font-mono text-[10px]"
        >
          {fmt(dims.depth, 1)} m
        </text>
      </svg>
      <figcaption className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink/55">
        <span className="inline-flex items-center gap-1.5">
          <i className="inline-block h-2.5 w-2.5 rounded-sm bg-moss" /> budynek {fmt(assumptions.footprintW)} × {fmt(assumptions.footprintD)} m
        </span>
        <span className="inline-flex items-center gap-1.5">
          <i className="inline-block h-2.5 w-2.5 rounded-sm border border-dashed border-moss/60" /> obszar zabudowy
        </span>
        {road && (
          <span className="inline-flex items-center gap-1.5">
            <i className="inline-block h-2.5 w-2.5 rounded-sm bg-ink/10" /> dojazd wewnętrzny
          </span>
        )}
        {dims.estimated && <span className="text-amber">wymiary szacunkowe</span>}
      </figcaption>
    </figure>
  )
}
