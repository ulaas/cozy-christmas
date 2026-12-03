// The room in a terminal.
//
// A terminal draws no theme: no colors, no backdrop, no sound. So here the room
// is drawn in cells instead (`pixels.ts`), and it follows the session the same
// way the desktop's 3D room does:
//
// - In the fullscreen layout it is the `Underlay`, the layer behind the
//   conversation: string lights along the top, and the fireplace, the place
//   you are at and the tree standing in the lower right corner. The interface
//   always draws over it, so it shows where the window is empty.
// - On the main screen, which has no underlay, a smaller room sits in the band
//   above the prompt, with a line saying where you are.
//
// Both are repainted in place on a slow clock: the fire flickers, the lights
// twinkle, the code rains down the monitor, the printer prints its tree.

import type { EngineInterface, On } from 'claude-code'

import { captionOf, cellsOf, drawFireplace, drawLights, drawStation, drawTree } from './pixels'
import type { Mood, Sprite } from './pixels'

/** What the terminal's room reads from the mod: the mood to show, and whether to draw at all. */
export type Room = { mood: () => Mood; isShown: () => boolean }

type Part = {
  key: string
  columns: number
  rows: number
  left: number
  top: number
  /** Repainted every this many ticks. */
  every: number
  draw: (t: number, mood: Mood) => Sprite
}

type Site = {
  requestId: string
  parts: Part[]
  /** The cells last sent for each part, by key, so an unchanged picture is not sent again. */
  sent: Map<string, string>
  /** Ticks left before a site that refused a repaint is tried again. */
  rest: number
}

const TICK_MS = 250
const RETRY_TICKS = 20

// The room at full size, in cells: fireplace, the place you are at, tree.
const FIRE = [40, 15] as const
const PLACE = [34, 11] as const
const TREE = [28, 19] as const
const GAP = 2
/** Rows kept clear at the foot of the window, where the prompt sits. */
const FOOT = 7
/** The share of the window's width the room may take, so the words keep theirs. */
const SHARE = 0.56

const sites = new Map<string, Site>()
let frame = 0
let ticker: { cancel: () => void } | undefined

const scaled = (size: readonly [number, number], k: number): [number, number] => [
  Math.max(6, Math.round(size[0] * k)),
  Math.max(3, Math.round(size[1] * k)),
]

/**
 * The fireplace, the place and the tree side by side, as large as `columns` by
 * `rows` allow down to half size; then without the place; then the tree alone.
 * Their left edges count from the row's own left; all stand on its last row.
 */
function row(columns: number, rows: number, every: number): { parts: Part[]; width: number; height: number } | undefined {
  const build = (sizes: (readonly [string, readonly [number, number]])[], k: number) => {
    const parts: Part[] = []
    let left = 0
    let height = 0
    for (const [key, size] of sizes) {
      const [c, r] = scaled(size, k)
      const draw =
        key === 'fire'
          ? (t: number, mood: Mood) => drawFireplace(c, r, t, mood)
          : key === 'place'
            ? (t: number, mood: Mood) => drawStation(c, r, t, mood)
            : (t: number, mood: Mood) => drawTree(c, r, t, mood)
      parts.push({ key, columns: c, rows: r, left, top: 0, every: key === 'tree' ? every * 3 : every, draw })
      left += c + GAP
      height = Math.max(height, r)
    }
    for (const part of parts) part.top = height - part.rows
    return { parts, width: left - GAP, height }
  }
  const choices: (readonly [string, readonly [number, number]])[][] = [
    [['fire', FIRE], ['place', PLACE], ['tree', TREE]],
    [['fire', FIRE], ['tree', TREE]],
    [['tree', TREE]],
  ]
  for (const sizes of choices) {
    const full = sizes.reduce((sum, [, size]) => sum + size[0] + GAP, -GAP)
    const k = Math.min(1, columns / full, rows / TREE[1])
    if (k >= 0.42) return build(sizes, k)
  }
  return undefined
}

function repaint($: EngineInterface, room: Room): void {
  frame += 1
  const mood = room.mood()
  for (const site of sites.values()) {
    if (site.rest > 0) {
      site.rest -= 1
      continue
    }
    for (const part of site.parts) {
      if (frame % part.every !== 0) continue
      const cells = cellsOf(part.draw(frame, mood))
      if (site.sent.get(part.key) === cells) continue
      site.sent.set(part.key, cells)
      // A site that is not on screen now refuses; it is asked again later, and
      // drawn afresh whenever its hook runs.
      const refused = (): void => {
        site.rest = RETRY_TICKS
        site.sent.clear()
      }
      $.ui.blit({ requestId: site.requestId, key: part.key, cells }).then(result => {
        if (result.deny !== undefined) refused()
      }, refused)
    }
  }
}

function place($: EngineInterface, room: Room, requestId: string, parts: Part[]): Map<string, string> {
  const mood = room.mood()
  const sent = new Map<string, string>()
  for (const part of parts) sent.set(part.key, cellsOf(part.draw(frame, mood)))
  sites.set(requestId, { requestId, parts, sent, rest: 0 })
  if (ticker === undefined) ticker = $.clock.every(TICK_MS, () => repaint($, room))
  return sent
}

function remove(requestId: string): void {
  sites.delete(requestId)
  if (sites.size === 0) {
    ticker?.cancel()
    ticker = undefined
  }
}

export function registerTerminal(on: On, room: Room): void {
  // The fullscreen layout: the room behind the conversation.
  on('ui.render', { component: 'Underlay' }, ($, e, next) => {
    const id = 'site:underlay'
    if (e.surface !== 'terminal') return next(e)
    const { columns, rows } = e.props
    const fit = room.isShown() && rows >= 18 ? row(Math.floor(columns * SHARE), rows - FOOT - 5, 1) : undefined
    if (fit === undefined) {
      remove(id)
      return next(e)
    }
    const { Box, Raster } = $.ui.resolve(e)
    const left = columns - 2 - fit.width
    const top = rows - FOOT - fit.height
    const parts: Part[] = [
      { key: 'lights', columns, rows: 3, left: 0, top: 0, every: 3, draw: t => drawLights(columns, t) },
      ...fit.parts.map(part => ({ ...part, left: left + part.left, top: top + part.top })),
    ]
    const cells = place($, room, id, parts)
    return (
      <Box width={columns} height={rows}>
        {parts.map(part => (
          <Box position="absolute" left={part.left} top={part.top}>
            <Raster key={part.key} columns={part.columns} rows={part.rows} cells={cells.get(part.key) ?? ''} />
          </Box>
        ))}
      </Box>
    )
  })

  // The main screen: a smaller room in the band above the prompt.
  on('ui.render', { component: 'AbovePrompt' }, ($, e, next) => {
    if (e.surface !== 'terminal') return next(e)
    const id = e.requestId
    const isMainScreen = e.viewport?.isFullscreen === false
    const fit =
      id !== undefined && isMainScreen && room.isShown() && !e.props.hasSurvey && e.props.maxRows >= 10
        ? row(Math.min(e.props.bodyColumns, 64), 8, 3)
        : undefined
    if (id === undefined || fit === undefined) {
      if (id !== undefined) remove(id)
      return next(e)
    }
    const { Box, Raster, Text } = $.ui.resolve(e)
    const cells = place($, room, id, fit.parts)
    // Nothing of a collapsed band is on screen, so nothing of it is repainted.
    if (e.props.isCollapsed) remove(id)
    return (
      <Box flexDirection="column">
        <Box flexDirection="row" height={fit.height}>
          {fit.parts.map(part => (
            <Box marginTop={part.top} marginLeft={part.left === 0 ? 0 : GAP}>
              <Raster key={part.key} columns={part.columns} rows={part.rows} cells={cells.get(part.key) ?? ''} />
            </Box>
          ))}
        </Box>
        <Text dimColor>{captionOf(room.mood())}</Text>
      </Box>
    )
  })
}
