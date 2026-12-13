// `keepClosed`: the sessions the map is turned off in, by the pane's close mark or `/lot-map off`. Off by default; with
// the option off, nothing here is reached.
import type { EngineInterface, PaneCloseInput, PaneOpenArgs } from 'claude-code'

import { quietly } from './board'

// The list is kept under 'offSessions' in the plugin's own store: the session's id and nothing else. The key is written
// out in each call so that `scripts/surface.txt` names it.

/** How many sessions are remembered; the oldest is forgotten first, and opens as any session does. */
export const OFF_KEPT = 200

/**
 * What this run of the mod was last told and the store has not yet kept: a close or a `/lot-map` is known here at
 * once, so a surface that joins before the store has answered does not open a map just turned off. Once the store has
 * kept it, the store is asked again, and a write that failed leaves the answer here for as long as the mod runs.
 */
export type Told = { off: boolean | undefined }

const isId = (one: unknown): one is string => typeof one === 'string' && one.length > 0 && one.length <= 128

/** The ids in what the store gave back: anything that is not a short id is dropped, so the list holds ids alone. */
export function idsOf(kept: unknown): string[] {
  if (!Array.isArray(kept)) return []
  return kept.filter(isId)
}

/** Whether the person turned the map off in this session. Where the session or the store cannot be read, it is on. */
export async function isOff($: EngineInterface, told?: Told): Promise<boolean> {
  if (told?.off !== undefined) return told.off
  const off = await quietly(async () => {
    const id = await $.session.id()
    return idsOf(await $.store.get('offSessions')).includes(id)
  })
  return off === true
}

/**
 * Opens the pane without waiting, as the mod does when a session starts or a surface joins. With `keepClosed`, whether
 * the person turned the map off in this session is read in the same background step as the open, so the event never
 * waits on the session's id or the store.
 */
export function openUnlessOff($: EngineInterface, pane: PaneOpenArgs, keepClosed: boolean, told?: Told): void {
  void quietly(async () => {
    if (keepClosed && (await isOff($, told))) return
    await $.ui.open(pane)
  })
}

/**
 * Turns the map off, or on again, for this session alone, and says whether the list now holds it. A failure leaves the
 * list as it was, and so does a session's id that is no id: the list holds ids alone when written as when read.
 */
export async function setOff($: EngineInterface, off: boolean, told?: Told): Promise<boolean> {
  if (told !== undefined) told.off = off
  const isKept = await quietly(async () => {
    const id: unknown = await $.session.id()
    if (!isId(id)) return false
    const ids = idsOf(await $.store.get('offSessions')).filter(one => one !== id)
    if (off) ids.push(id)
    await $.store.set('offSessions', ids.slice(-OFF_KEPT))
    if (told !== undefined && told.off === off) told.off = undefined
    return true
  })
  return isKept === true
}

/**
 * The `ui.close` hook: it only looks. The close goes on first and its answer comes back as it was, whatever the mod's
 * own calls then do; only a close by the person's mark or key turns the session off.
 */
export async function afterClose<R>($: EngineInterface, e: PaneCloseInput, next: (e: PaneCloseInput) => Promise<R>, said: string, told?: Told): Promise<R> {
  const closed = await next(e)
  // Not awaited: a call of the mod's that hangs or fails keeps nothing waiting.
  if (e.origin.kind === 'person') {
    void quietly(async () => {
      // Said only when it is so: a list that could not be written will open the map again after a restart.
      if (!(await setOff($, true, told))) return
      // Awaited, though a toast answers nothing, so that one that failed later would still be caught here.
      await $.ui.toast(said)
    })
  }
  return closed
}
