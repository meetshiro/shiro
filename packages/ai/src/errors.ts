/**
 * Turns a provider error ("400 {"type":"error",…}") into a kind the UI can say in plain words.
 * The raw text stays available as `detail` for a Details line.
 */
export type ErrorKind =
  'key' | 'credit' | 'rate' | 'busy' | 'model' | 'tooLong' | 'network' | 'request' | 'other'

export interface ExplainedError {
  kind: ErrorKind
  /** The provider's own message when one could be read, else the raw text. */
  detail: string
  /** The provider's request id, for a bug report. */
  requestId?: string
}

export function explainError(raw: string): ExplainedError {
  const text = raw.trim()
  const status = Number(/^(\d{3})\b/.exec(text)?.[1] ?? NaN)
  let message = text
  let type = ''
  let requestId: string | undefined
  const start = text.indexOf('{')
  if (start >= 0) {
    try {
      const body = JSON.parse(text.slice(start)) as {
        error?: { type?: string; message?: string; code?: string }
        request_id?: string
      }
      message = body.error?.message ?? message
      type = body.error?.type ?? body.error?.code ?? ''
      requestId = body.request_id
    } catch {
      // Not JSON: keep the text as it is.
    }
  }
  const m = message.toLowerCase()
  const kind = ((): ErrorKind => {
    if (
      status === 401 ||
      status === 403 ||
      /authentication|invalid.*api.?key|incorrect api key/.test(m)
    )
      return 'key'
    // A 402 is a provider saying the key is out of funds (Shiro Cloud's own are stops, not errors).
    if (
      status === 402 ||
      /credit balance|insufficient_quota|billing|quota/.test(m) ||
      type === 'insufficient_quota'
    )
      return 'credit'
    if (status === 429 || type === 'rate_limit_error') return 'rate'
    if (status === 529 || status === 503 || status === 502 || type === 'overloaded_error')
      return 'busy'
    if (status === 404 || type === 'not_found_error' || /model.*(not found|does not exist)/.test(m))
      return 'model'
    if (/prompt is too long|context length|too many tokens|maximum context/.test(m))
      return 'tooLong'
    if (/fetch failed|network|econnrefused|enotfound|etimedout|connection error/.test(m))
      return 'network'
    if (status === 400 || type === 'invalid_request_error') return 'request'
    return 'other'
  })()
  return { kind, detail: message, ...(requestId ? { requestId } : {}) }
}
