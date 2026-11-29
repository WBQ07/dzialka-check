/**
 * Minimalny klient LLM po stronie serwera. Klucz nigdy nie trafia do przeglądarki.
 * Obsługuje Gemini (endpoint zgodny z OpenAI) albo OpenAI, zależnie od ustawionej zmiennej.
 */

type Msg = { role: 'system' | 'user'; content: string }

export function llmConfigured(): boolean {
  return Boolean(process.env.GEMINI_API_KEY || process.env.OPENAI_API_KEY)
}

export async function chatJSON(messages: Msg[], { temperature = 0.1, timeoutMs = 25_000 } = {}): Promise<unknown> {
  const gemini = process.env.GEMINI_API_KEY
  const openai = process.env.OPENAI_API_KEY
  if (!gemini && !openai) throw new Error('LLM_NOT_CONFIGURED')

  const url = gemini
    ? 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions'
    : 'https://api.openai.com/v1/chat/completions'
  const model = process.env.LLM_MODEL || (gemini ? 'gemini-2.5-flash' : 'gpt-4o-mini')

  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), timeoutMs)
  try {
    const res = await fetch(url, {
      method: 'POST',
      signal: ctrl.signal,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${gemini || openai}` },
      body: JSON.stringify({ model, messages, temperature, response_format: { type: 'json_object' } }),
    })
    if (!res.ok) throw new Error(`LLM_HTTP_${res.status}`)
    const data = (await res.json()) as { choices?: { message?: { content?: string } }[] }
    const content = data.choices?.[0]?.message?.content ?? ''
    const json = content.slice(content.indexOf('{'), content.lastIndexOf('}') + 1)
    return JSON.parse(json)
  } finally {
    clearTimeout(timer)
  }
}

/** Prosty limit zapytań na instancję funkcji. Nie zastępuje porządnego rate limitu, ale tnie najprostsze nadużycia. */
const hits = new Map<string, number[]>()
export function rateLimited(req: Request, max = 12, windowMs = 60_000): boolean {
  const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown'
  const now = Date.now()
  const list = (hits.get(ip) ?? []).filter((t) => now - t < windowMs)
  list.push(now)
  hits.set(ip, list)
  return list.length > max
}

export async function readJsonBody(req: Request, maxBytes: number): Promise<unknown> {
  const raw = await req.text()
  if (raw.length > maxBytes) throw new Error('TOO_LARGE')
  return JSON.parse(raw)
}

export function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json; charset=utf-8' } })
}
