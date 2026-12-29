// The last model of each folder, kept between sessions, so that the map can say at a session's first step that the
// model is another one than last time. One list in the plugin's own store, under 'lastModels': a folder's mark and a
// model's name, the folder used last at the end, and nothing else. The key is written out in each call so that
// `scripts/surface.txt` names it.
import type { EngineInterface } from 'claude-code'

import { quietly } from './board'
import { clean, keepNewest } from './map'

/** How many folders are remembered; the one not used for the longest is forgotten first, and starts as a new one does. */
export const FOLDERS_KEPT = 200

const MARK = /^[0-9a-f]{16}$/

/**
 * A folder's mark in the store: sixteen hex digits made from its path, in place of the path, which usually holds an
 * account name. Two FNV-1a sums of 32 bits, the second turned at every step so that it is no copy of the first. The
 * path cannot be read back from it; someone who guesses a path can make its mark and compare. Not a secret.
 */
export function folderKey(path: string): string {
  let a = 0x811c9dc5
  let b = 0xc9dc5118
  for (let i = 0; i < path.length; i++) {
    const unit = path.charCodeAt(i)
    a = Math.imul(a ^ unit, 0x01000193)
    b = Math.imul(b ^ unit, 0x01000193)
    b = (b << 13) | (b >>> 19)
  }
  const hex = (n: number): string => (n >>> 0).toString(16).padStart(8, '0')
  return hex(a) + hex(b)
}

/**
 * The folder's mark in a key of the last model as earlier versions wrote it, one key a folder: `model:` and the mark, or
 * up to 0.15.2 the folder's full path. None in any other key.
 */
export function markInOldKey(key: string): string | undefined {
  if (!key.startsWith('model:')) return undefined
  const rest = key.slice('model:'.length)
  return MARK.test(rest) ? rest : folderKey(rest)
}

/** A model's name as it may be kept: cleaned like a label, since it is read back and drawn as text. */
const nameOf = (value: unknown): string => (typeof value === 'string' ? clean(value, 60) : '')

/** What the store gave back, as marks and names in their order: anything else is dropped. */
export function modelsOf(kept: unknown): Map<string, string> {
  const models = new Map<string, string>()
  if (!Array.isArray(kept)) return models
  for (const one of kept as unknown[]) {
    if (!Array.isArray(one)) continue
    const [mark, name] = one as unknown[]
    if (typeof mark === 'string' && MARK.test(mark) && nameOf(name) !== '') models.set(mark, nameOf(name))
  }
  return models
}

/** The model the last session in this folder ran on. Where this version has kept none, what an earlier one kept for it. */
export async function lastModelIn($: EngineInterface, path: string): Promise<string | undefined> {
  const mark = folderKey(path)
  const known = modelsOf(await $.store.get('lastModels')).get(mark)
  if (known !== undefined) return known
  return nameOf((await $.store.get(`model:${mark}`)) ?? (await $.store.get(`model:${path}`))) || undefined
}

/**
 * Keeps the folder's model at the end of the list, as the one used last. Nothing is written where that is so already. Of
 * two sessions that write at one moment the later one's list stands, and the other's folder starts as a new one does.
 */
export async function keepModel($: EngineInterface, path: string, model: string): Promise<void> {
  const mark = folderKey(path)
  const name = nameOf(model)
  const models = modelsOf(await $.store.get('lastModels'))
  if (name === '' || ([...models.keys()].at(-1) === mark && models.get(mark) === name)) return
  models.delete(mark)
  models.set(mark, name)
  keepNewest(models, FOLDERS_KEPT)
  await $.store.set('lastModels', [...models])
}

/**
 * Moves what earlier versions kept, a key for each folder, into the list and removes the keys: they had no end, and up
 * to 0.15.2 held the folders' paths. They come in the order they were made, so the newest are the ones that find room,
 * before the folders this version already knows. The list is written before a key goes.
 */
export async function moveOldModels($: EngineInterface): Promise<void> {
  const old = (await $.store.keys()).flatMap(key => {
    const mark = markInOldKey(key)
    return mark === undefined ? [] : [{ key, mark }]
  })
  if (old.length === 0) return
  const models = modelsOf(await $.store.get('lastModels'))
  const moved = new Map<string, string>()
  for (const { key, mark } of [...old].reverse()) {
    if (moved.size + models.size >= FOLDERS_KEPT) break
    if (models.has(mark) || moved.has(mark)) continue
    const name = nameOf(await $.store.get(key))
    if (name !== '') moved.set(mark, name)
  }
  if (moved.size > 0) await $.store.set('lastModels', [...[...moved].reverse(), ...models])
  for (const { key } of old) await quietly(() => $.store.delete(key))
}
