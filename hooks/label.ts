// The small tools every label is made with: a text cut and cleaned, a path's last two parts, an address's host,
// and how a time, a count of tokens and a model's name are written. Nothing here touches the engine.
import type { Setup } from './setup'
import type { Strings } from './text'

/** A path with Windows separators written as `/`, so that one rule reads paths from every system. */
export const slashes = (path: string): string => path.replace(/\\/g, '/')

export const lastTwo = (path: string): string => slashes(path).split('/').filter(Boolean).slice(-2).join('/')

const HOST = /^(?:[\p{L}\p{N}.-]+|\[[0-9a-f:.]+\])(?::\d+)?$/iu

/** Schemes whose address names no host at all: the scheme is all there is to show. */
const HOSTLESS = new Set(['mailto', 'data', 'javascript', 'tel', 'sms', 'blob', 'about', 'urn', 'magnet', 'view-source'])

/**
 * Only the host: a login, a password, a path or a query never reach a label.
 * A password may hold `/`, `?` or `#` unencoded, so the first of them is not always where the host ends. An address
 * that can be read both ways, `name:word/…@…`, gives its scheme alone: the `@` may close a password or stand in a path
 * or a query, and what follows it may be anything.
 */
export function hostOf(url: string): string {
  // `word:` with no `//` after it and no port: an address with no host (`mailto:`, `data:`), or a login and a password
  // with no scheme. One of the known hostless schemes is shown by its name; any other word may be a login and is not.
  const hostless = /^([a-z][a-z0-9+.-]*):(?![/\\]{2})(?!\d*(?:[/?#\\]|$))/i.exec(url)?.[1]
  if (hostless !== undefined && !/^(?:https?|wss?|ftp)$/i.test(hostless)) return HOSTLESS.has(hostless.toLowerCase()) ? hostless : ''
  // After `http:`, `https:`, `ws:`, `wss:` and `ftp:` any number of slashes, or none, comes before the host: that is
  // how a browser and `new URL` read `https:/a.example/x` and `https:a.example/x`.
  const [, special = '', other = '', rest = ''] = /^(?:(https?|wss?|ftp):[/\\]*|([a-z][a-z0-9+.-]*):\/\/)?(.*)$/is.exec(url) ?? []
  const scheme = special || other
  // A backslash ends the host as a slash does: that is how a browser and `new URL` read `https://a.example\@b.example/`.
  const end = rest.search(/[/?#\\]/)
  const first = end < 0 ? rest : rest.slice(0, end)
  const beyond = end < 0 ? '' : rest.slice(end)
  let host = first.split('@').pop() ?? ''
  if (!first.startsWith('[') && !first.includes('@') && first.includes(':') && beyond.includes('@')) {
    // `name:word` before an `@` further on: a host and its port with an `@` in the path, or a login and a password
    // with a `/` in it. Neither reading is shown.
    host = ''
  }
  return HOST.test(host) ? host.slice(0, 40) : scheme
}

/** A text cut to `max` characters, the last of them `…`. Counted in whole characters: an emoji is never cut in two. */
export function cut(text: string, max: number): string {
  if (text.length <= max) return text
  const all = [...text]
  return all.length > max ? `${all.slice(0, max - 1).join('')}…` : text
}

/**
 * A label as it may be shown: no control characters, which a terminal would act on; no characters that take no room
 * and change how the rest reads, the direction marks, the zero-width space, the soft hyphen; no separators of lines
 * and paragraphs. The zero-width joiner and non-joiner stay: an emoji of several parts and some scripts are written with them.
 */
export function clean(label: string, max = 120): string {
  const text = label.replace(/(?:(?![\u200c\u200d])[\p{Cc}\p{Cf}\p{Zl}\p{Zp}])+/gu, ' ').replace(/ {2,}/g, ' ').trim()
  return cut(text, max)
}

/** Claude Code's own memory folder counts for everyone; anything else is the person's to name. */
export const isMemoryPath = (path: string, setup: Setup): boolean => {
  const p = slashes(path)
  return /\/\.claude\/projects\/[^/]+\/memory\//.test(p) || setup.memoryPaths.some(part => p.includes(slashes(part)))
}
export const str = (v: unknown): string => (typeof v === 'string' ? v : '')

/** `claude-opus-5-5` reads as `opus 5.5`. */
export function shortModel(model: string): string {
  const m = /claude-([a-z]+)-(\d+)(?:-(\d+))?/.exec(model)
  return m === null ? model : `${m[1]} ${m[2]}${m[3] !== undefined ? `.${m[3]}` : ''}`
}

export function formatMs(ms: number, t: Strings): string {
  // A time that is no number reads as none.
  if (!Number.isFinite(ms)) return t.ms(1)
  // Rounded before the unit is chosen, so that no part reaches the size of the next unit: never `1 min 60 s`.
  const tenths = Math.round(ms / 100)
  const seconds = Math.round(ms / 1000)
  if (Math.round(ms) < 1000) return t.ms(Math.max(1, Math.round(ms)))
  if (tenths < 600) return t.seconds((tenths / 10).toFixed(1))
  if (seconds < 3600) return t.minutes(Math.floor(seconds / 60), seconds % 60)
  // From an hour on, hours and whole minutes: a background task that ran a day reads `24 h 0 min`, not `1440 min 0 s`.
  const minutes = Math.round(seconds / 60)
  return t.hours(Math.floor(minutes / 60), minutes % 60)
}

/**
 * A count of tokens, short and in whole numbers: `420`, `42k`, `2M`. Whole, so that no language needs its own decimal
 * mark, and short, so that it fits a row's time column and a station's count line.
 */
export function formatTokens(tokens: number): string {
  // A count that is no number reads as none.
  const n = Number.isFinite(tokens) ? Math.max(0, Math.round(tokens)) : 0
  if (n < 1000) return String(n)
  const k = Math.round(n / 1000)
  return k < 1000 ? `${k}k` : `${Math.round(n / 1_000_000)}M`
}

/** The first line of a hook's refusal, cut short: the lines after it may repeat the whole command. */
export function firstLine(text: string, max = 72): string {
  const line = (text.split('\n').find(l => l.trim() !== '') ?? '').trim()
  return cut(line, max)
}

/** The record numbers a memory hook put in front of the model: `[#123`, `[now #123`, `[todo #123`. */
export function memoryIds(text: string): string[] {
  return [...new Set([...text.matchAll(/\[(?:[a-z]+ )?#(\d+)/g)].map(m => m[1] ?? ''))]
}
