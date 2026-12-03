import { expect, mock, test } from 'claude-code/testing'

import { captionOf, cellsOf, drawFireplace, drawLights, drawStation, drawTree, viewOf } from '../hooks/pixels'
import type { Mood } from '../hooks/pixels'

const IDLE: Mood = { work: 0, wait: 0, plan: 0, build: 0, think: 0 }

const UNDERLAY = {
  plugin: 'cozy-christmas',
  surface: 'terminal',
  component: 'Underlay',
  requestId: 'site:underlay',
} as const

const BAND = {
  plugin: 'cozy-christmas',
  surface: 'terminal',
  component: 'AbovePrompt',
  props: {
    hasSurvey: false,
    isCollapsed: false,
    isWorking: false,
    maxRows: 20,
    bodyColumns: 115,
    scroll: { offset: 0, bodyRows: 20 },
    view: {},
  },
} as const

/** `/cozy <args>` as the person types it at a fullscreen terminal's prompt. */
const cozy = (args: string) =>
  ({ command: 'cozy', args, origin: { kind: 'composer' }, presentation: { isFullscreen: true, columns: 120 } }) as const
/** How many cells a Raster's `cells` hold: 12 bytes each, in base64. */
const cellCount = (cells: unknown): number => (typeof cells === 'string' ? (cells.length / 4) * 3 : -1) / 12

test('the pictures are the size they are asked for', () => {
  for (const [columns, rows] of [[40, 15], [22, 7], [17, 6]] as const) {
    for (const draw of [drawFireplace, drawStation, drawTree]) {
      const sprite = draw(columns, rows, 3, IDLE)
      expect(sprite.w).toBe(columns)
      expect(sprite.h).toBe(rows * 2)
      expect(cellCount(cellsOf(sprite))).toBe(columns * rows)
    }
  }
  expect(cellCount(cellsOf(drawLights(120, 0)))).toBe(120 * 3)
})

test('the place follows the session: plan, then a build, then thinking, then work', () => {
  expect(viewOf(IDLE)).toBe('sofa')
  expect(viewOf({ ...IDLE, work: 1 })).toBe('desk')
  expect(viewOf({ ...IDLE, wait: 1 })).toBe('desk')
  expect(viewOf({ ...IDLE, work: 1, think: 1 })).toBe('board')
  expect(viewOf({ ...IDLE, work: 1, think: 1, build: 1 })).toBe('bench')
  expect(viewOf({ work: 1, wait: 1, plan: 1, build: 1, think: 1 })).toBe('board')
  expect(captionOf(IDLE)).toBe('On the sofa, by the fire')
})

test('a wide fullscreen terminal gets the whole room behind the conversation', async ($, on) => {
  mock.clock(on)
  on('ui.blit', () => ({ value: {} }))

  const ui = await $.ui.mount({ ...UNDERLAY, props: { columns: 200, rows: 50, isWorking: false, view: {} } })
  const rasters = await ui.findAll({ type: 'Raster' })

  expect(rasters.map(raster => raster.key)).toEqual(['lights', 'fire', 'place', 'tree'])
  for (const raster of rasters) {
    expect(cellCount(raster.props.cells)).toBe(Number(raster.props.columns) * Number(raster.props.rows))
  }
  expect((await ui.find({ key: 'lights' }))?.props.columns).toBe(200)
  await ui.unmount()
})

test('a narrow one keeps what fits, and a tiny one is left alone', async ($, on) => {
  mock.clock(on)
  on('ui.blit', () => ({ value: {} }))

  const narrow = await $.ui.mount({ ...UNDERLAY, props: { columns: 70, rows: 30, isWorking: false, view: {} } })
  const keys = (await narrow.findAll({ type: 'Raster' })).map(raster => raster.key)
  expect(keys).toContain('lights')
  expect(keys).toContain('tree')
  expect(keys).not.toContain('place')
  await narrow.unmount()

  const tiny = await $.ui.mount({ ...UNDERLAY, props: { columns: 60, rows: 12, isWorking: false, view: {} } })
  expect(await tiny.findAll({ type: 'Raster' })).toEqual([])
  await tiny.unmount()
})

test('the main screen gets a small room above the prompt; fullscreen and the desktop app do not', async ($, on) => {
  mock.clock(on)
  on('ui.blit', () => ({ value: {} }))

  const main = await $.ui.mount({ ...BAND, viewport: { columns: 120, rows: 40, isFullscreen: false } })
  expect((await main.findAll({ type: 'Raster' })).map(raster => raster.key)).toEqual(['fire', 'place', 'tree'])
  expect((await main.find({ type: 'Text', text: /sofa/ }))?.text).toBe('On the sofa, by the fire')
  await main.unmount()

  const fullscreen = await $.ui.mount({ ...BAND, viewport: { columns: 120, rows: 40, isFullscreen: true } })
  expect(await fullscreen.findAll({ type: 'Raster' })).toEqual([])
  await fullscreen.unmount()

  const desktop = await $.ui.mount({ ...BAND, surface: 'desktop', viewport: { columns: 120, rows: 40, isFullscreen: false } })
  expect(await desktop.find({ type: 'Text', text: /sofa/ })).toBeUndefined()
  await desktop.unmount()
})

test('/cozy version and /cozy whatsnew read the manifest and the changelog', async ($, on) => {
  on('fs.read', (_, e) => ({
    value: String(e.path).endsWith('plugin.json')
      ? '{ "name": "cozy-christmas", "version": "9.8.7" }'
      : '# Changelog\n\n## 9.8.7\n\n- The newest thing.\n\n## 9.8.6\n\n- An older thing.\n',
  }))

  const version = await $.command.run(cozy('version'))
  expect(version.text).toContain('Cozy Christmas 9.8.7')

  const news = await $.command.run(cozy('whatsnew'))
  expect(news.text).toContain('The newest thing.')
  expect(news.text).not.toContain('An older thing.')

  const all = await $.command.run(cozy('whatsnew all'))
  expect(all.text).toContain('An older thing.')
})

test('/cozy scene off hides the terminal room, and on brings it back', async ($, on) => {
  mock.clock(on)
  mock.store(on)
  on('ui.blit', () => ({ value: {} }))
  on('ui.invalidate', () => ({ value: undefined }))
  const props = { columns: 200, rows: 50, isWorking: false, view: {} }

  await $.command.run(cozy('scene off'))
  const hidden = await $.ui.mount({ ...UNDERLAY, props })
  expect(await hidden.findAll({ type: 'Raster' })).toEqual([])
  await hidden.unmount()

  await $.command.run(cozy('scene on'))
  const shown = await $.ui.mount({ ...UNDERLAY, props })
  expect((await shown.findAll({ type: 'Raster' })).length).toBe(4)
  await shown.unmount()
})
