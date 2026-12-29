// The map above the rows in a terminal, for a person who asked for it, and the loop of frames that keeps it moving:
// the picture (`terminalView: picture`), the desktop map's drawing painted to pixels, or the braille map
// (`terminalView: braille`), the same board as cells, for a terminal that shows no pictures.
import type { EngineInterface, RenderElement, RenderInputOf } from 'claude-code'

import type { Board } from '../types'
import { brailleSize, nextFrameIn, packCells, paintBraille } from './braille'
import { describeNow, drawMap } from './map'
import type { Setup } from './map'
import { imageSource } from './png'
import { paint, scaleFor } from './raster'
import { endlessEvery, nextChangeIn, parseMap } from './scene'
import type { Scene } from './scene'
import { FRAME_RATE } from './setup'

const MAP_KEY = 'map'
/**
 * Pixels per unit of the drawing: a frame of 460 by 430 pixels, some 80 KB as it is sent. It was 1.5, about what a
 * docked pane shows on a sharp screen, at some 133 KB a frame: more than `SENT_A_SECOND` lets through five times a
 * second. The Image's size limit may take it lower.
 */
export const SCALE = 1
/**
 * The most the picture sends in a second, in characters of base64. Above some 530 to 630 KB a second kitty 0.50 on
 * macOS stops showing the picture while the map moves, whatever the size of a frame and however often it comes: of
 * eight pairs of size and pace watched on 2026-11-22, the three under 532 KB a second moved evenly and the five over
 * 635 lost the map (issue #110). Whether the limit is kitty's or Claude Code's is not known.
 */
export const SENT_A_SECOND = 450 * 1024

/** How long a frame of this many characters must be left on show before the next, in ms, to keep under `SENT_A_SECOND`. */
export const paceFor = (characters: number): number => Math.ceil((characters * 1000) / SENT_A_SECOND)

/** A frame as an Image takes it. */
type Source = ReturnType<typeof imageSource>

/** How many characters a frame is as it is sent. */
const sizeOf = (source: Source): number => ('png' in source ? source.png : source.rgba).length

/** The shortest wait between two frames at the person's `frameRate`, in ms: 200 at the mod's own five. */
export const fastestFor = (setup: Setup): number => Math.round(1000 / setup.frameRate)

/**
 * How long a frame of this size is left on show before the next. At the mod's own rate the budget says, as it always
 * did; at a lower one, the budget or the rate, whichever waits longer. Above it the rate alone: the budget would hold
 * the picture at five frames whatever was asked, so a person who asks for more gets them, and the option's own words
 * say that a terminal may then stop showing the picture while the map moves.
 */
export function paceOf(setup: Setup, characters: number): number {
  if (setup.frameRate > FRAME_RATE) return fastestFor(setup)
  return setup.frameRate < FRAME_RATE ? Math.max(fastestFor(setup), paceFor(characters)) : paceFor(characters)
}

/** The wait before the next frame, never shorter than the frame just sent allows. */
const paced = (setup: Setup, next: number | undefined, sent: number): number | undefined => (next === undefined ? undefined : Math.max(next, paceOf(setup, sent)))
/** Narrower than this the map cannot be read, and the pane stays text. */
const MAP_MIN_COLUMNS = 24
const MAP_MAX_COLUMNS = 72
/** Rows left under the map for the current action and the first rows of the feed. */
const FEED_ROWS = 6
/** How soon after the first picture the loop tries a frame, to learn whether this terminal shows pictures. */
const PROBE_MS = 100
/**
 * How long a frame loads out of sight in iTerm2 before it comes on show, in ms. Nothing says when it has loaded: in
 * iTerm2 3.7.10 a frame of this size loaded in sight left the map blank for 6 to 32 ms, as a rule (2026-12-23).
 */
const LOAD_MS = 60
/** How long after two frames changed places the next may load where the old one was: by then the change is on the screen. */
const TURN_MS = 20

/** The ANSI background indexes that are light: white (7) and the bright colours but bright black (9–15). */
const LIGHT_BACKGROUNDS = new Set([7, 9, 10, 11, 12, 13, 14, 15])

/**
 * The terminal's background from `COLORFGBG` (`fg;bg` or `fg;default;bg`, as iTerm2, rxvt and Konsole set it),
 * or undefined when it says nothing usable.
 */
export function schemeFrom(colorFgBg: string | undefined): 'light' | 'dark' | undefined {
  const last = (colorFgBg ?? '').trim().split(';').pop() ?? ''
  if (!/^\d{1,3}$/.test(last)) return undefined
  return LIGHT_BACKGROUNDS.has(Number(last)) ? 'light' : 'dark'
}

/** Only while something runs do the endless animations get frames. */
const isBusy = (board: Board): boolean => board.entries.some(x => x.status === 'run') || (board.agents ?? []).length > 0

/** The picture on show in a terminal, and the loop that keeps it moving between drawings. */
export type Picture = {
  setup: Setup
  /** The drawing on show, the pane it is on, when it was made, and whether anything runs. */
  shown: { scene: Scene; pane: string; drawnAt: number; isBusy: boolean } | undefined
  timer: { cancel: () => void } | undefined
  /** Whether this terminal shows pictures: unknown until the first frame, false once it drew the words instead. */
  showsPictures: boolean | undefined
  /** Under `auto`, until the first drawing has asked the terminal whether it is light or dark. */
  isSchemeUnknown: boolean
  /** Whether this terminal is iTerm2, and which: unknown until the first drawing has asked. */
  iTerm2: ITerm2 | undefined
  /** In an iTerm2 that shows the picture, the two frames that take turns; none elsewhere, nor before the first drawing. */
  turns: Turns | undefined
  /** The last frame sent, with a drawing or by the loop: when, and how large. The next one waits for it, whoever sends it. */
  sent: { at: number; size: number } | undefined
  /** The frame the last drawing gave its Image. A drawing that may send none gives the same one again, so the Image does not change. */
  given: Source | undefined
}

/** What the picture has to know of iTerm2: it is another terminal, or one that `keeps` every picture it is sent (before 3.7.8, no picture there), or one that `frees` them. */
export type ITerm2 = 'no' | 'keeps' | 'frees'

/**
 * Two Images at one place that take turns, for iTerm2. From Claude Code 2.1.352 on it may draw there by the kitty
 * graphics protocol, and iTerm2 3.7.10 shows nothing in a picture's place while its next frame loads: the map went
 * blank at nearly every frame (issue #189). So the next frame loads in the Image that is out of sight, cut off below
 * the one on show, and then the two change places, which sends cells and no picture.
 *
 * Every step but the first is taken by a drawing of the pane, since only a drawing changes places: `still`, nothing on
 * the way; `covered`, a frame is ready for the Image out of sight; `loading`, a drawing has given it; `turned`, the two
 * have changed places and a drawing has to show it. `$.ui.blit` is not used for frames: an Image drawn again after the
 * pane was closed shows what the last drawing gave it, which would then be an old frame.
 *
 * So a frame takes two drawings of the pane, and Claude Code makes no more than ten a second: a `frameRate` above five
 * gets five here (seen on 2.1.352 on 2026-12-23).
 */
export type Turns = {
  front: 0 | 1
  frames: [Source, Source]
  step: 'still' | 'covered' | 'loading' | 'turned'
  /** The board on show, as text: a drawing of the same board, as every step causes, starts no frame of its own. */
  board: string
  columns: number
  rows: number
  /** When the loop's next frame is due, or none while nothing will look different. */
  nextAt: number | undefined
}

/** A map's next frame in `delay` ms, in place of the one it was waiting for; none with no delay. */
function schedule($: EngineInterface, map: Picture | Braille, delay: number | undefined, frame: () => Promise<void>): void {
  map.timer?.cancel()
  map.timer = undefined
  if (delay === undefined) return
  try {
    // A fault in a frame must never reach the work, as `quietly` keeps it in register.tsx.
    map.timer = $.clock.after(delay, () => void frame().catch(() => undefined))
  } catch {
    // No timer: the map stays still.
  }
}

/** Under `auto`, a map's first drawing asks the terminal, through COLORFGBG, whether it is light or dark; where that says nothing, the map stays dark. */
async function settleScheme($: EngineInterface, map: Picture | Braille): Promise<void> {
  if (!map.isSchemeUnknown) return
  map.isSchemeUnknown = false
  try {
    const scheme = schemeFrom(await $.env.get('COLORFGBG'))
    if (scheme !== undefined) map.setup = { ...map.setup, theme: scheme }
  } catch {
    // Nothing to read: the map stays dark, which is no reason to lose it.
  }
}

/** iTerm2 by what it tells a program: `TERM_PROGRAM` in its own window, `LC_TERMINAL` over ssh and inside tmux. */
export const isITerm2 = (termProgram: string | undefined, lcTerminal: string | undefined): boolean => termProgram === 'iTerm.app' || lcTerminal === 'iTerm2'

/** The first iTerm2 that frees a picture drawn over: 3.7.8. */
const ITERM2_FREES_FROM = [3, 7, 8] as const

/** Whether a version as iTerm2 writes it, `3.7.8` or `3.7.8beta1`, is 3.7.8 or later. One it does not give, or that does not read as numbers, is not. */
export function freesFrames(version: string | undefined): boolean {
  const parts = /^(\d+)\.(\d+)(?:\.(\d+))?/.exec(version ?? '')
  if (parts === null) return false
  for (let i = 0; i < ITERM2_FREES_FROM.length; i++) {
    const part = Number(parts[i + 1] ?? 0)
    if (part !== ITERM2_FREES_FROM[i]) return part > ITERM2_FREES_FROM[i]!
  }
  return true
}

/**
 * Whether the terminal is iTerm2, and whether that one keeps every picture it is sent. Before 3.7.8 it does, until the
 * tab is closed: in 3.7.7 about 2 MB a frame, 17 GB in five minutes of a moving map (issue #81). 3.7.8 holds level: 1466
 * frames in four and a half minutes, 327 to 351 MB (measured on 2026-11-19). The version stands beside the name that
 * told of iTerm2: `TERM_PROGRAM_VERSION` in its own window, `LC_TERMINAL_VERSION` over ssh and inside tmux. Where
 * nothing can be read, no.
 */
async function whichITerm2($: EngineInterface): Promise<ITerm2> {
  try {
    const termProgram = await $.env.get('TERM_PROGRAM')
    const lcTerminal = await $.env.get('LC_TERMINAL')
    if (!isITerm2(termProgram, lcTerminal)) return 'no'
    return freesFrames(termProgram === 'iTerm.app' ? await $.env.get('TERM_PROGRAM_VERSION') : await $.env.get('LC_TERMINAL_VERSION')) ? 'frees' : 'keeps'
  } catch {
    return 'no'
  }
}

/** The terminal's picture for this setup, or none while `terminalView` is `text`. A reload starts afresh; the engine cancels the old timer. */
export function terminalPicture(setup: Setup): Picture | undefined {
  if (setup.terminalView !== 'picture') return undefined
  // Under `auto` the first drawing asks the terminal, through COLORFGBG; until then, or where it says nothing, dark.
  // No ground unless the person set a background colour.
  const pictureSetup: Setup = {
    ...setup,
    theme: setup.theme === 'auto' ? 'dark' : setup.theme,
    background: setup.colors.ground === undefined ? 'transparent' : setup.background,
  }
  return { setup: pictureSetup, shown: undefined, timer: undefined, showsPictures: undefined, isSchemeUnknown: setup.theme === 'auto', iTerm2: undefined, turns: undefined, sent: undefined, given: undefined }
}

/** A map as the pane draws it, and the rows of the pane it takes: the list under it gets what is left. No rows for a line that stands in a map's place. */
export type Drawn = { map: RenderElement; rows: number }

/** The cells the picture takes in this pane, or none where it is too narrow to read the map in. */
function pictureSize(e: RenderInputOf<'Pane', 'terminal'>, scene: Scene, setup: Setup): { columns: number; rows: number } | undefined {
  // Rows per column that keep the map round on cells `cellShape` times taller than wide.
  const perColumn = scene.height / scene.width / setup.cellShape
  const room = e.props.scroll.bodyRows - FEED_ROWS
  const columns = Math.min(e.props.bodyColumns, MAP_MAX_COLUMNS, room > 0 ? Math.floor(room / perColumn) : MAP_MAX_COLUMNS)
  return columns < MAP_MIN_COLUMNS ? undefined : { columns, rows: Math.max(1, Math.round(columns * perColumn)) }
}

/** The picture above the rows for this board; its loop then keeps it moving. None in a pane too narrow, or a terminal that shows no pictures; in iTerm2 before 3.7.8, a line saying why there is none. */
export async function drawPicture($: EngineInterface, e: RenderInputOf<'Pane', 'terminal'>, board: Board, now: number, picture: Picture): Promise<Drawn | undefined> {
  if (picture.iTerm2 === undefined) picture.iTerm2 = await whichITerm2($)
  if (picture.iTerm2 === 'keeps') {
    // No picture and no loop: one line in its place says why the rows stand alone.
    const { Text } = $.ui.resolve(e)
    return { map: <Text dimColor>{picture.setup.t.noPictureHere}</Text>, rows: 0 }
  }
  if (picture.showsPictures === false) return undefined
  await settleScheme($, picture)
  if (picture.iTerm2 === 'frees') return drawInTurns($, e, board, now, picture)
  const { setup } = picture
  const { Image } = $.ui.resolve(e)
  const scene = parseMap(drawMap(board, now, setup))
  const size = pictureSize(e, scene, setup)
  if (size === undefined) {
    picture.shown = undefined
    return undefined
  }
  const busy = isBusy(board)
  picture.shown = { scene, pane: e.requestId, drawnAt: now, isBusy: busy }
  // The pane is drawn again at every change of the board, and a burst of calls changes it many times a second. A
  // drawing that comes sooner than the last frame's size allows sends no frame of its own: the frame on show stays,
  // and the loop paints this drawing as soon as it may. Without this the drawings alone sent twice the budget.
  const last = picture.sent
  const wait = last === undefined ? 0 : last.at + paceOf(setup, last.size) - now
  // The frame of the drawing before, not the loop's last one. The engine compares a drawing with the drawing before
  // it: given the same source it sends nothing and the frame the loop put there stays on show; given the loop's own
  // frame it sends that frame a second time. Measured on Claude Code 2.1.330 in a pseudo-terminal answering as kitty,
  // on 2026-12-05: of three redraws, the one with the earlier drawing's source sent nothing and the two with a
  // frame just swapped in sent it again.
  const held = wait > 0 ? picture.given : undefined
  // This frame goes with the drawing; the loop sends the rest, and its first frame tells whether pictures show here.
  const source = held ?? imageSource(paint(scene, 0, scaleFor(scene, SCALE)))
  if (held === undefined) {
    picture.sent = { at: now, size: sizeOf(source) }
    picture.given = source
  }
  const fastest = fastestFor(setup)
  const next = held === undefined ? paced(setup, nextChangeIn(scene, 0, endlessEvery(0, busy, fastest), fastest), sizeOf(source)) : wait
  schedule($, picture, picture.showsPictures || held !== undefined ? next : Math.min(PROBE_MS, next ?? PROBE_MS), () => tick($, picture))
  return { map: <Image key={MAP_KEY} source={source} {...size} alt={`${setup.t.title}. ${describeNow(board, setup.t)}`} />, rows: size.rows }
}

/** The engine did not take a frame: the drawing is not on show any more, or the terminal draws the words instead. It says which only in words. */
function refused($: EngineInterface, picture: Picture, drawing: Picture['shown'], deny: string): void {
  if (picture.shown === drawing) picture.shown = undefined
  if (picture.showsPictures !== undefined || !/\balt\b/.test(deny)) return
  picture.showsPictures = false
  $.ui.invalidate('ui.render')
}

/** The next frame of the drawing on show, in place of the last; then the one after, when it will look different. */
async function tick($: EngineInterface, picture: Picture): Promise<void> {
  picture.timer = undefined
  const drawing = picture.shown
  if (drawing === undefined) return
  const t = (await $.clock.now()) - drawing.drawnAt
  const source = imageSource(paint(drawing.scene, t, scaleFor(drawing.scene, SCALE)))
  const sent = await $.ui.blit({ requestId: drawing.pane, key: MAP_KEY, source })
  if (sent.deny !== undefined) return refused($, picture, drawing, sent.deny)
  picture.showsPictures = true
  picture.sent = { at: drawing.drawnAt + t, size: sizeOf(source) }
  if (picture.shown !== drawing) return
  const fastest = fastestFor(picture.setup)
  const next = paced(picture.setup, nextChangeIn(drawing.scene, t, endlessEvery(t, drawing.isBusy, fastest), fastest), sizeOf(source))
  // Less the time this frame took, but at least a third of the wait, to leave the mod's other hooks their turn.
  const spent = (await $.clock.now()) - drawing.drawnAt - t
  schedule($, picture, next === undefined ? undefined : Math.round(Math.max(next - spent, next / 3)), () => tick($, picture))
}

// ---- the picture in iTerm2, by turns ---------------------------------------------------------------

/** The Image out of sight. */
const back = (turns: Turns): 0 | 1 => (turns.front === 0 ? 1 : 0)

/** The key of one of the two Images: it stays with its frame when they change places, so the change sends no picture. */
const turnKey = (which: 0 | 1): string => `${MAP_KEY}-${which}`

/** The picture for this board in iTerm2: the frame on show, and under it, cut off, the one that loads. Takes the step that was waiting for a drawing. */
function drawInTurns($: EngineInterface, e: RenderInputOf<'Pane', 'terminal'>, board: Board, now: number, picture: Picture): Drawn | undefined {
  const { setup } = picture
  const before = picture.shown?.pane === e.requestId ? picture.shown : undefined
  const text = JSON.stringify(board)
  const isSameBoard = before !== undefined && picture.turns?.board === text
  const scene = isSameBoard ? before.scene : parseMap(drawMap(board, now, setup))
  const size = pictureSize(e, scene, setup)
  if (size === undefined) {
    picture.shown = undefined
    return undefined
  }
  if (!isSameBoard) picture.shown = { scene, pane: e.requestId, drawnAt: now, isBusy: isBusy(board) }
  const last = picture.turns
  let turns: Turns
  if (before === undefined || last === undefined || last.columns !== size.columns || last.rows !== size.rows) {
    // The first drawing here, or one of another size: there is no frame on show to keep, so both hold this one.
    const t = now - (picture.shown?.drawnAt ?? now)
    const source = imageSource(paint(scene, t, scaleFor(scene, SCALE)))
    picture.sent = { at: now, size: sizeOf(source) }
    turns = picture.turns = { front: 0, frames: [source, source], step: 'still', board: text, ...size, nextAt: nextFrameAt(picture, t) }
    if (picture.showsPictures === undefined) schedule($, picture, PROBE_MS, () => probe($, picture))
    else schedule($, picture, waitUntil(turns.nextAt, now), () => load($, picture))
  } else {
    turns = last
    if (!isSameBoard) {
      turns.board = text
      turns.nextAt = picture.sent === undefined ? now : picture.sent.at + paceOf(setup, picture.sent.size)
    }
    if (turns.step === 'covered') {
      turns.step = 'loading'
      schedule($, picture, LOAD_MS, () => turn($, picture))
    } else if (turns.step === 'turned' || (turns.step === 'still' && !isSameBoard && picture.showsPictures !== undefined)) {
      turns.step = 'still'
      schedule($, picture, waitUntil(turns.nextAt, now), () => load($, picture))
    }
  }
  const { Box, Image } = $.ui.resolve(e)
  const alt = `${setup.t.title}. ${describeNow(board, setup.t)}`
  const image = (which: 0 | 1): RenderElement => <Image key={turnKey(which)} source={turns.frames[which]} {...size} alt={alt} />
  return {
    map: (
      <Box flexDirection="column" flexShrink={0} width={size.columns} height={size.rows} overflow="hidden">
        {image(turns.front)}
        {image(back(turns))}
      </Box>
    ),
    rows: size.rows,
  }
}

/** When the frame after the one painted at `t` of the drawing on show is due: when it will look different, and no sooner than that one's size allows. */
function nextFrameAt(picture: Picture, t: number): number | undefined {
  const { setup, shown, sent } = picture
  if (shown === undefined || sent === undefined) return undefined
  const fastest = fastestFor(setup)
  const next = paced(setup, nextChangeIn(shown.scene, t, endlessEvery(t, shown.isBusy, fastest), fastest), sent.size)
  return next === undefined ? undefined : sent.at + next
}

/** The wait from `now` until a frame is due, long enough for the last change of places to be on the screen. */
const waitUntil = (at: number | undefined, now: number): number | undefined => (at === undefined ? undefined : Math.max(at - now, TURN_MS))

/** Whether this terminal shows pictures, asked once by sending the Image out of sight the frame it has; then the loop. */
async function probe($: EngineInterface, picture: Picture): Promise<void> {
  picture.timer = undefined
  const { shown: drawing, turns } = picture
  if (drawing === undefined || turns === undefined) return
  const which = back(turns)
  const sent = await $.ui.blit({ requestId: drawing.pane, key: turnKey(which), source: turns.frames[which] })
  if (sent.deny !== undefined) return refused($, picture, drawing, sent.deny)
  picture.showsPictures = true
  schedule($, picture, waitUntil(turns.nextAt, await $.clock.now()), () => load($, picture))
}

/** Gives the Image out of sight the drawing on show as it looks now, for the next drawing of the pane to send. */
async function load($: EngineInterface, picture: Picture): Promise<void> {
  picture.timer = undefined
  const now = await $.clock.now()
  const { shown: drawing, turns } = picture
  if (drawing === undefined || turns === undefined || turns.step !== 'still') return
  const t = now - drawing.drawnAt
  const source = imageSource(paint(drawing.scene, t, scaleFor(drawing.scene, SCALE)))
  turns.frames[back(turns)] = source
  turns.step = 'covered'
  picture.sent = { at: now, size: sizeOf(source) }
  turns.nextAt = nextFrameAt(picture, t)
  $.ui.invalidate('ui.render')
}

/** The frame out of sight has loaded: the two change places at the next drawing. */
async function turn($: EngineInterface, picture: Picture): Promise<void> {
  picture.timer = undefined
  const { turns } = picture
  if (turns === undefined || turns.step !== 'loading') return
  turns.front = back(turns)
  turns.step = 'turned'
  $.ui.invalidate('ui.render')
}

// ---- the braille map -----------------------------------------------------------------------------

/** The braille map on show in a terminal, and the loop that keeps it moving between drawings. */
export type Braille = {
  setup: Setup
  /** The board on show, the pane it is on, the cells it takes, and when it was drawn. */
  shown: { board: Board; pane: string; columns: number; rows: number; drawnAt: number } | undefined
  timer: { cancel: () => void } | undefined
  /** Under `auto`, until the first drawing has asked the terminal whether it is light or dark. */
  isSchemeUnknown: boolean
}

/** The terminal's braille map for this setup, or none unless `terminalView` is `braille`. A reload starts afresh; the engine cancels the old timer. */
export function terminalBraille(setup: Setup): Braille | undefined {
  if (setup.terminalView !== 'braille') return undefined
  // Light or dark as the picture is: under `auto` the first drawing asks the terminal, and until then, or where it says nothing, dark.
  return { setup: { ...setup, theme: setup.theme === 'auto' ? 'dark' : setup.theme }, shown: undefined, timer: undefined, isSchemeUnknown: setup.theme === 'auto' }
}

/** The braille map above the rows for this board; its loop then keeps it moving. None in a pane too small to read it in. */
export async function drawBraille($: EngineInterface, e: RenderInputOf<'Pane', 'terminal'>, board: Board, now: number, braille: Braille): Promise<Drawn | undefined> {
  await settleScheme($, braille)
  const { setup } = braille
  const size = brailleSize(e.props.bodyColumns, e.props.scroll.bodyRows)
  if (size === undefined) {
    braille.shown = undefined
    return undefined
  }
  const { Raster } = $.ui.resolve(e)
  braille.shown = { board, pane: e.requestId, ...size, drawnAt: now }
  // This frame goes with the drawing; the loop sends the rest, and none while nothing on the map moves.
  schedule($, braille, nextFrameIn(board, now, setup), () => frame($, braille))
  return { map: <Raster key={MAP_KEY} columns={size.columns} rows={size.rows} cells={packCells(paintBraille(board, now, setup, size.columns, size.rows))} />, rows: size.rows }
}

/** The board on show as it looks now, in place of the last frame; then the one after, when it will look different. */
async function frame($: EngineInterface, braille: Braille): Promise<void> {
  braille.timer = undefined
  const shown = braille.shown
  if (shown === undefined) return
  const now = await $.clock.now()
  const cells = packCells(paintBraille(shown.board, now, braille.setup, shown.columns, shown.rows))
  const sent = await $.ui.blit({ requestId: shown.pane, key: MAP_KEY, cells, columns: shown.columns, rows: shown.rows })
  // Refused: the pane is closed, behind another one, or of another size by now. The next drawing starts the frames again.
  if (sent.deny !== undefined) {
    if (braille.shown === shown) braille.shown = undefined
    return
  }
  if (braille.shown !== shown) return
  const next = nextFrameIn(shown.board, now, braille.setup, now - shown.drawnAt)
  // Less the time this frame took, but at least a third of the wait, to leave the mod's other hooks their turn.
  const spent = (await $.clock.now()) - now
  schedule($, braille, next === undefined ? undefined : Math.round(Math.max(next - spent, next / 3)), () => frame($, braille))
}

// ---- which of them -------------------------------------------------------------------------------

/** What a terminal draws above the rows for this setup: the picture or the braille map, as the person chose. Neither falls back to the other. */
export type TerminalMap = { picture: Picture | undefined; braille: Braille | undefined }

export function terminalMap(setup: Setup): TerminalMap {
  return { picture: terminalPicture(setup), braille: terminalBraille(setup) }
}

/** The map above the rows for this board, or none: with `terminalView` on `text`, in a pane too small, or where the picture cannot show. */
export async function drawTerminalMap($: EngineInterface, e: RenderInputOf<'Pane', 'terminal'>, board: Board, now: number, map: TerminalMap): Promise<Drawn | undefined> {
  if (map.picture !== undefined) return drawPicture($, e, board, now, map.picture)
  if (map.braille !== undefined) return drawBraille($, e, board, now, map.braille)
  return undefined
}
