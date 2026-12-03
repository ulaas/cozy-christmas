// The terminal's room: the same fireside living room, drawn as pixel art.
//
// A terminal draws no theme, so the room is painted in cells. Each cell holds
// two pixels, one over the other (a half block: the glyph's color is the top
// pixel, its background the bottom one), so a sprite of `columns` by `rows`
// cells is a picture of `columns` by `rows * 2` pixels.
//
// Everything here is plain arithmetic with no engine in it: a frame number and
// the session's mood go in, pixels come out. `terminal.tsx` places the sprites
// and repaints them.

export type Mood = { work: number; wait: number; plan: number; build: number; think: number }

/** Where the person in the room is, as the desktop's 3D room has it. */
export type View = 'sofa' | 'desk' | 'board' | 'bench'

/** Plan mode comes first, then a build, then thinking, then work. */
export function viewOf(mood: Mood): View {
  if (mood.plan > 0.5) return 'board'
  if (mood.build > 0.5) return 'bench'
  if (mood.think > 0.5) return 'board'
  if (mood.work > 0.5 || mood.wait > 0.5) return 'desk'
  return 'sofa'
}

export function captionOf(mood: Mood): string {
  const view = viewOf(mood)
  if (view === 'board') return mood.plan > 0.5 ? 'At the whiteboard, planning by candlelight' : 'At the whiteboard, thinking it over'
  if (view === 'bench') return 'At the workbench, the printer is running'
  if (view === 'desk') return mood.wait > 0.5 ? 'At the desk, waiting on you' : 'At the desk, the fire is built up'
  return 'On the sofa, by the fire'
}

/** A picture: `w` by `h` pixels, row by row, each 0xRRGGBB or CLEAR. `h` is even. */
export type Sprite = { w: number; h: number; px: Int32Array }

export const CLEAR = -1

function sprite(columns: number, rows: number): Sprite {
  const w = Math.max(1, Math.floor(columns))
  const h = Math.max(1, Math.floor(rows)) * 2
  return { w, h, px: new Int32Array(w * h).fill(CLEAR) }
}

function put(s: Sprite, x: number, y: number, color: number): void {
  const xi = Math.round(x)
  const yi = Math.round(y)
  if (xi >= 0 && yi >= 0 && xi < s.w && yi < s.h) s.px[yi * s.w + xi] = color
}

function get(s: Sprite, x: number, y: number): number {
  return x >= 0 && y >= 0 && x < s.w && y < s.h ? s.px[y * s.w + x]! : CLEAR
}

/** Fills from (x0, y0) up to, not including, (x1, y1). */
function fill(s: Sprite, x0: number, y0: number, x1: number, y1: number, color: number): void {
  for (let y = Math.round(y0); y < Math.round(y1); y++) {
    for (let x = Math.round(x0); x < Math.round(x1); x++) put(s, x, y, color)
  }
}

function line(s: Sprite, x0: number, y0: number, x1: number, y1: number, color: number): void {
  const steps = Math.max(Math.abs(Math.round(x1) - Math.round(x0)), Math.abs(Math.round(y1) - Math.round(y0)), 1)
  for (let i = 0; i <= steps; i++) put(s, x0 + ((x1 - x0) * i) / steps, y0 + ((y1 - y0) * i) / steps, color)
}

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v))

function mix(a: number, b: number, t: number): number {
  const k = clamp(t, 0, 1)
  const ch = (shift: number): number => {
    const x = (a >> shift) & 255
    const y = (b >> shift) & 255
    return Math.round(x + (y - x) * k) << shift
  }
  return ch(16) | ch(8) | ch(0)
}

function hash(x: number, y: number): number {
  const v = Math.sin(x * 127.1 + y * 311.7) * 43758.5453
  return v - Math.floor(v)
}

function noise(x: number, y: number): number {
  const xi = Math.floor(x)
  const yi = Math.floor(y)
  const xf = x - xi
  const yf = y - yi
  const u = xf * xf * (3 - 2 * xf)
  const v = yf * yf * (3 - 2 * yf)
  const a = hash(xi, yi)
  const b = hash(xi + 1, yi)
  const c = hash(xi, yi + 1)
  const d = hash(xi + 1, yi + 1)
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v
}

/** 0 to 1, slowly back and forth, each `seed` in its own time. */
const twinkle = (t: number, seed: number): number => 0.5 + 0.5 * Math.sin(t * (0.35 + hash(seed, 3) * 0.3) + hash(seed, 7) * 6.283)

const BULBS = [0xff5a4e, 0xffd166, 0x5ec8ff, 0x7ee081, 0xff8ad8, 0xffd166]

// ---------------------------------------------------------------- string lights

/** A wire of bulbs along the top of the window: `columns` wide, 3 rows. */
export function drawLights(columns: number, t: number): Sprite {
  const s = sprite(columns, 3)
  const swoop = 26
  for (let x = 0; x < s.w; x++) {
    const y = Math.round(0.2 + 2.3 * Math.sin((Math.PI * (x % swoop)) / swoop))
    put(s, x, y, 0x5c5c5c)
    if (x % 4 === 2) {
      const n = Math.floor(x / 4)
      const lit = mix(mix(BULBS[n % BULBS.length]!, 0x202020, 0.6), BULBS[n % BULBS.length]!, twinkle(t, n))
      put(s, x, y + 1, lit)
      put(s, x, y + 2, lit)
    }
  }
  return s
}

// ---------------------------------------------------------------- the fireplace

/** The brick fireplace: a fire that builds up with `work`, candles lit in plan mode. */
export function drawFireplace(columns: number, rows: number, t: number, mood: Mood): Sprite {
  const s = sprite(columns, rows)
  const { w, h } = s
  const big = h >= 24
  const hearth = Math.max(1, Math.round(h * 0.07))
  const mantelY = Math.round(h * 0.27)
  const mantelH = Math.max(1, Math.round(h * 0.07))
  const x0 = Math.round(w * 0.08)
  const x1 = w - x0
  const y0 = mantelY + mantelH
  const y1 = h - hearth
  const fx0 = Math.round(w * 0.29)
  const fx1 = w - fx0
  const fy0 = y0 + Math.round((y1 - y0) * 0.34)
  const size = 0.6 + 0.5 * mood.work
  const flicker = 0.75 + 0.25 * Math.sin(t * 1.3) * Math.sin(t * 0.7 + 1)

  // Bricks, warmed by the fire near its mouth.
  const bh = big ? 3 : 2
  const bw = big ? 6 : 4
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const row = Math.floor((y - y0) / bh)
      const along = x - x0 + (row % 2) * (bw / 2)
      const mortar = (y - y0) % bh === bh - 1 || along % bw === bw - 1
      const tone = hash(row, Math.floor(along / bw))
      let color = mortar ? 0x6a2a1e : tone < 0.34 ? 0x9c3f2b : tone < 0.67 ? 0xa8452f : 0xb95539
      const dx = Math.max(0, fx0 - x, x - (fx1 - 1)) / w
      const dy = Math.max(0, fy0 - y) / h
      const glow = clamp(1 - (dx + dy) * 7, 0, 1) * (0.2 + 0.25 * mood.work) * flicker
      color = mix(color, 0xffb060, glow)
      put(s, x, y, color)
    }
  }

  // The firebox and its flames.
  for (let y = fy0; y < y1; y++) {
    for (let x = fx0; x < fx1; x++) {
      const arch = big && y - fy0 < 2 && (x - fx0 < 2 - (y - fy0) || fx1 - 1 - x < 2 - (y - fy0))
      if (arch) continue
      const fu = (x + 0.5 - w / 2) / ((fx1 - fx0) / 2)
      const fv = (y1 - (y + 0.5)) / (y1 - fy0)
      const n1 = noise(fu * 2.1 + 7, fv * 3 - t * 0.5)
      const n2 = noise(fu * 4.3 + 3.1, fv * 5.5 - t * 0.7)
      const body = 1 - (fv / size) * 1.05 - Math.abs(fu) * (0.85 + fv * 0.9) + n1 * 0.5 + n2 * 0.22 - 0.2
      const f = clamp(body * 2, 0, 1)
      const back = mix(0x160a07, 0x6a2a0e, clamp(1 - fv * 1.6, 0, 1) * (0.5 + 0.3 * mood.work) * flicker)
      put(s, x, y, f < 0.1 ? back : f < 0.4 ? 0xe5391a : f < 0.72 ? 0xff8a1f : f < 0.93 ? 0xffd35a : 0xfff3c4)
    }
  }
  const logs = big ? 2 : 1
  const lx0 = fx0 + Math.round((fx1 - fx0) * 0.14)
  const lx1 = fx1 - Math.round((fx1 - fx0) * 0.14)
  for (let x = lx0; x < lx1; x++) {
    put(s, x, y1 - 1, (x - lx0) % 5 === 4 ? 0x3f2414 : 0x6a4025)
    if (logs > 1 && x > lx0 + 1 && x < lx1 - 2) put(s, x, y1 - 2, hash(x, 9) < 0.5 ? 0x8a5a36 : get(s, x, y1 - 2))
  }
  // Embers under the logs glow with the fire.
  for (let x = lx0 + 1; x < lx1 - 1; x += 3) put(s, x, y1 - 1, mix(0xb3401a, 0xffa040, twinkle(t * 2, x)))

  // The mantel shelf, wider than the bricks.
  fill(s, 0, mantelY, w, mantelY + mantelH, 0x5e3820)
  fill(s, 0, mantelY, w, mantelY + 1, 0x8a5634)

  // A wreath over the mantel.
  const wr = big ? 3.2 : 1.6
  const wy = mantelY - wr - 0.6
  for (let y = 0; y < mantelY; y++) {
    for (let x = 0; x < w; x++) {
      const d = Math.hypot(x + 0.5 - w / 2, y + 0.5 - wy)
      if (Math.abs(d - wr * 0.8) < (big ? 1.1 : 0.9)) put(s, x, y, hash(x, y) < 0.22 ? 0xd7263d : hash(y, x) < 0.5 ? 0x1f5a3a : 0x3f8f5e)
    }
  }
  if (big) fill(s, w / 2 - 1, mantelY - 2, w / 2 + 1, mantelY - 1, 0xc1272d)

  // Candles at each end of the mantel, lit in plan mode.
  const ch = big ? 3 : 2
  for (const cx of [Math.round(w * 0.1), Math.round(w * 0.9) - 1]) {
    fill(s, cx, mantelY - ch, cx + (big ? 2 : 1), mantelY, 0xf4ead8)
    if (mood.plan > 0.5) {
      const lean = big && Math.sin(t * 0.9 + cx) > 0.3 ? 1 : 0
      put(s, cx + lean, mantelY - ch - 1, 0xffd35a)
      if (big) put(s, cx + lean, mantelY - ch - 2, mix(0xff8a1f, 0xfff3c4, twinkle(t * 2, cx)))
    } else {
      put(s, cx, mantelY - ch - 1, 0x3a2a20)
    }
  }

  // Three stockings hang from the mantel: red, green, cream.
  const legs = [0xc8362c, 0x2f7d4f, 0xe9dcc0]
  const toes = [0xf4ead8, 0xc1272d, 0xc1272d]
  const sw = big ? 3 : 2
  const sh = big ? 5 : 2
  ;[0.17, 0.5, 0.83].forEach((at, i) => {
    const sx = Math.round(w * at - sw / 2)
    const sway = big && Math.sin(t * 0.25 + i * 2) > 0.6 ? 1 : 0
    fill(s, sx, y0, sx + sw, y0 + sh, legs[i]!)
    fill(s, sx, y0, sx + sw, y0 + 1, 0xffffff)
    if (big) {
      fill(s, sx + sway, y0 + sh - 2, sx + sw + 1 + sway, y0 + sh, legs[i]!)
      put(s, sx + sw + sway, y0 + sh - 1, toes[i]!)
      put(s, sx + sway, y0 + sh - 1, toes[i]!)
    } else {
      put(s, sx + sw, y0 + sh - 1, legs[i]!)
    }
  })

  // The stone hearth.
  fill(s, 0, y1, w, h, 0x7a6f64)
  fill(s, 0, y1, w, y1 + 1, 0xa59a8e)
  return s
}

// ---------------------------------------------------------------- the tree

/** The decorated tree with its presents; the star pulses while the session waits on you. */
export function drawTree(columns: number, rows: number, t: number, mood: Mood): Sprite {
  const s = sprite(columns, rows)
  const { w, h } = s
  const big = h >= 30
  const cx = w / 2
  const top = big ? 4 : 2
  const base = Math.round(h * 0.84)
  const tiers = big ? 4 : 3
  const widest = w / 2 - 1
  const halfWidth = (y: number): number => {
    const p = ((y + 0.5 - top) / (base - top)) * tiers
    const i = Math.min(tiers - 1, Math.floor(p))
    return (widest * (i * 0.72 + 0.22 + (p - i) * 1.03)) / (tiers * 0.72 + 0.53)
  }
  const tierPart = (y: number): number => {
    const p = ((y + 0.5 - top) / (base - top)) * tiers
    return p - Math.min(tiers - 1, Math.floor(p))
  }

  // Trunk and pot, behind the lowest branches.
  fill(s, cx - 1, base - 1, cx + 1, h - 2, 0x5a3420)
  fill(s, cx - (big ? 4 : 2), h - (big ? 5 : 3), cx + (big ? 4 : 2), h, 0xa8342b)
  fill(s, cx - (big ? 5 : 3), h - (big ? 5 : 3), cx + (big ? 5 : 3), h - (big ? 4 : 2), 0xd0473a)

  for (let y = top; y < base; y++) {
    const hw = halfWidth(y)
    const part = tierPart(y)
    for (let x = 0; x < w; x++) {
      const dx = x + 0.5 - cx
      if (Math.abs(dx) > hw) continue
      const side = dx / Math.max(hw, 1)
      let color = side < -0.35 ? 0x4c9e69 : side < 0.3 ? 0x2f7a4f : 0x1e5a3a
      if (part > 0.82) color = mix(color, 0x0c2a1b, 0.55)
      if (hash(x, y) < 0.12) color = mix(color, 0x0c2a1b, 0.3)
      // A gold garland sags across each tier.
      const sag = 0.3 + 0.32 * side * side + 0.12 * side
      if (Math.abs(part - sag) < (big ? 0.07 : 0.12) && (x + y) % 2 === 0) color = 0xe8c35a
      put(s, x, y, color)
    }
  }

  // Ornaments and lights, each in a fixed place.
  const count = big ? 16 : 6
  const paints = [0xe0362c, 0xe9b73a, 0x3b82d6, 0xd5dbe1]
  for (let k = 0; k < count * 2; k++) {
    const y = Math.round(top + (base - top) * (0.2 + 0.78 * hash(k, 11)))
    const x = Math.round(cx + (hash(k, 23) * 2 - 1) * Math.max(0, halfWidth(y) - 1.5) - 0.5)
    if (get(s, x, y) === CLEAR) continue
    if (k < count) {
      const paint = paints[k % paints.length]!
      put(s, x, y, paint)
      if (big) {
        put(s, x + 1, y, mix(paint, 0x000000, 0.25))
        put(s, x, y + 1, mix(paint, 0x000000, 0.25))
        put(s, x + 1, y + 1, mix(paint, 0x000000, 0.45))
        put(s, x, y, mix(paint, 0xffffff, 0.45))
      }
    } else {
      const bulb = k % 2 === 0 ? 0xfff1b8 : BULBS[k % BULBS.length]!
      put(s, x, y, mix(mix(bulb, 0x1e5a3a, 0.7), bulb, twinkle(t, k)))
    }
  }

  // The star.
  const waiting = mood.wait > 0.5
  const pulse = waiting ? 0.5 + 0.5 * Math.sin(t * 0.9) : 0.35 + 0.15 * twinkle(t, 99)
  const gold = mix(0xd9a02a, 0xfff6c4, pulse)
  const sy = top - (big ? 2 : 1)
  put(s, cx - 0.5, sy, gold)
  put(s, cx - 0.5, sy + 1, gold)
  if (big) {
    put(s, cx - 0.5, sy - 1, gold)
    put(s, cx - 1.5, sy, gold)
    put(s, cx + 0.5, sy, gold)
    put(s, cx - 0.5, sy + 2, gold)
    if (waiting && pulse > 0.55) {
      for (const [ox, oy] of [[-2.5, 0], [1.5, 0], [-1.5, -1], [0.5, -1], [-1.5, 1], [0.5, 1], [-0.5, -2]] as const) put(s, cx + ox, sy + oy, 0xffe58a)
    }
  } else if (waiting && pulse > 0.55) {
    put(s, cx - 1.5, sy, 0xffe58a)
    put(s, cx + 0.5, sy, 0xffe58a)
  }

  // Presents under the branches.
  const gift = (gx0: number, gx1: number, gy0: number, box: number, ribbon: number): void => {
    fill(s, gx0, gy0, gx1, h, box)
    fill(s, gx0, gy0, gx1, gy0 + 1, mix(box, 0xffffff, 0.25))
    const mid = Math.round((gx0 + gx1) / 2)
    fill(s, mid - (big ? 1 : 0), gy0, mid + 1, h, ribbon)
  }
  if (big) {
    gift(1, 8, h - 6, 0xc1272d, 0xf4ead8)
    gift(w - 9, w - 1, h - 7, 0x2f7d4f, 0xf2c14e)
    gift(8, 12, h - 3, 0x3a6fb0, 0xf2c14e)
  } else {
    gift(0, 4, h - 3, 0xc1272d, 0xf4ead8)
    gift(w - 4, w, h - 4, 0x2f7d4f, 0xf2c14e)
  }
  return s
}

// ---------------------------------------------------------------- where you are

function drawSofa(s: Sprite, t: number): void {
  const { w, h } = s
  const big = h >= 18
  const rug = h - 1
  fill(s, w * 0.04, rug, w * 0.96, h, 0x8c2f2f)
  for (let x = Math.round(w * 0.08); x < w * 0.92; x += 3) put(s, x, rug, 0xe0b866)
  const back = Math.round(h * 0.3)
  const seat = Math.round(h * 0.58)
  const foot = h - (big ? 3 : 2)
  fill(s, w * 0.14, back, w * 0.86, seat, 0x356b52)
  fill(s, w * 0.14, back, w * 0.86, back + 1, 0x4c8a6c)
  fill(s, w * 0.1, seat, w * 0.9, foot, 0x2f6d52)
  fill(s, w * 0.1, seat, w * 0.9, seat + 1, 0x478f6c)
  put(s, w * 0.5, seat, 0x245240)
  fill(s, w * 0.04, back + (big ? 3 : 1), w * 0.15, foot, 0x285a45)
  fill(s, w * 0.85, back + (big ? 3 : 1), w * 0.96, foot, 0x285a45)
  fill(s, w * 0.04, back + (big ? 3 : 1), w * 0.15, back + (big ? 4 : 2), 0x3f7d60)
  fill(s, w * 0.85, back + (big ? 3 : 1), w * 0.96, back + (big ? 4 : 2), 0x3f7d60)
  put(s, w * 0.08, foot, 0x3a2414)
  put(s, w * 0.92 - 1, foot, 0x3a2414)
  if (big) {
    put(s, w * 0.08, foot + 1, 0x3a2414)
    put(s, w * 0.92 - 1, foot + 1, 0x3a2414)
  }
  // A cranberry cushion and a plaid throw.
  fill(s, w * 0.19, back + 2, w * 0.33, seat, 0xb3262f)
  fill(s, w * 0.19, back + 2, w * 0.33, back + 3, 0xcf4a4f)
  for (let y = seat - (big ? 3 : 1); y < foot; y++) {
    for (let x = Math.round(w * 0.68); x < w * 0.84; x++) put(s, x, y, (x + y) % 3 === 0 ? 0xc1272d : (x - y) % 3 === 0 ? 0xf2c14e : 0xf4ead8)
  }
  // A cat asleep on the seat, breathing.
  if (big) {
    const breath = Math.sin(t * 0.35) > 0 ? 1 : 0
    const cat = Math.round(w * 0.42)
    fill(s, cat, seat - 2 - breath, cat + 6, seat, 0xd98a3a)
    fill(s, cat + 5, seat - 3, cat + 8, seat, 0xd98a3a)
    put(s, cat + 5, seat - 4, 0xd98a3a)
    put(s, cat + 7, seat - 4, 0xd98a3a)
    put(s, cat - 1, seat - 1, 0xd98a3a)
    put(s, cat - 2, seat - 2, 0xd98a3a)
    put(s, cat + 2, seat - 1, 0xb5651f)
    put(s, cat + 4, seat - 1, 0xb5651f)
  }
}

function drawDesk(s: Sprite, t: number, mood: Mood): void {
  const { w, h } = s
  const big = h >= 18
  const top = Math.round(h * 0.7)
  fill(s, w * 0.04, top, w * 0.96, top + (big ? 2 : 1), 0x8a5a36)
  fill(s, w * 0.04, top, w * 0.96, top + 1, 0xa87248)
  fill(s, w * 0.08, top + 1, w * 0.08 + (big ? 2 : 1), h, 0x5e3820)
  fill(s, w * 0.92 - (big ? 2 : 1), top + 1, w * 0.92, h, 0x5e3820)
  // The monitor, running code rain: green while it works, amber while it waits on you.
  const mx0 = Math.round(w * 0.26)
  const mx1 = Math.round(w * 0.74)
  const my0 = Math.round(h * 0.08)
  const my1 = top - (big ? 3 : 2)
  fill(s, mx0, my0, mx1, my1, 0x2b2b2e)
  const waiting = mood.wait > 0.5
  const head = waiting ? 0xffe9b0 : 0xc8ffd6
  const tail = waiting ? 0xffa826 : 0x25e06a
  const screenH = my1 - my0 - 2
  for (let x = mx0 + 1; x < mx1 - 1; x++) {
    const speed = 0.35 + hash(x, 5) * 0.5
    const lead = (t * speed + hash(x, 17) * 40) % (screenH + 7)
    for (let y = 0; y < screenH; y++) {
      const d = lead - y
      const glow = d >= 0 && d < 1 ? head : d >= 1 && d < 6 ? mix(tail, 0x06120a, (d - 1) / 5) : 0x06120a
      put(s, x, my0 + 1 + y, waiting ? mix(0x120c04, glow, glow === 0x06120a ? 0 : 1) : glow)
    }
  }
  fill(s, w * 0.5 - 1, my1, w * 0.5 + 1, top, 0x3a3a3e)
  fill(s, w * 0.4, top - 1, w * 0.6, top, 0x55555a)
  // A keyboard and a mug of something hot.
  if (big) {
    fill(s, w * 0.34, top, w * 0.66, top + 1, 0xd9d4cb)
    const mug = Math.round(w * 0.13)
    fill(s, mug, top - 3, mug + 3, top, 0xf4ead8)
    put(s, mug + 3, top - 2, 0xf4ead8)
    put(s, mug + 1, top - 3, 0x5a3420)
    const drift = Math.floor(t / 2) % 3
    put(s, mug + (drift === 1 ? 2 : 1), top - 5 - drift, 0xb8b0a6)
  } else {
    put(s, w * 0.14, top - 1, 0xf4ead8)
  }
}

/** The diagram on the whiteboard, as strokes in the board's own 0-to-1 space. */
const INK: readonly (readonly [number, number, number, number, number])[] = [
  [0.08, 0.2, 0.3, 0.2, 0x2f5d8c],
  [0.3, 0.2, 0.3, 0.5, 0x2f5d8c],
  [0.3, 0.5, 0.08, 0.5, 0x2f5d8c],
  [0.08, 0.5, 0.08, 0.2, 0x2f5d8c],
  [0.3, 0.35, 0.48, 0.35, 0xb3262f],
  [0.48, 0.35, 0.43, 0.25, 0xb3262f],
  [0.48, 0.35, 0.43, 0.45, 0xb3262f],
  [0.52, 0.2, 0.74, 0.2, 0x2f5d8c],
  [0.74, 0.2, 0.74, 0.5, 0x2f5d8c],
  [0.74, 0.5, 0.52, 0.5, 0x2f5d8c],
  [0.52, 0.5, 0.52, 0.2, 0x2f5d8c],
  [0.63, 0.5, 0.63, 0.74, 0xb3262f],
  [0.12, 0.74, 0.44, 0.74, 0x3a3a3e],
  [0.12, 0.88, 0.36, 0.88, 0x3a3a3e],
  [0.56, 0.78, 0.86, 0.78, 0x2f6d52],
  [0.86, 0.78, 0.86, 0.94, 0x2f6d52],
  [0.86, 0.94, 0.56, 0.94, 0x2f6d52],
  [0.56, 0.94, 0.56, 0.78, 0x2f6d52],
]

function drawBoard(s: Sprite, t: number, mood: Mood): void {
  const { w, h } = s
  const big = h >= 18
  const bx0 = Math.round(w * 0.1)
  const bx1 = Math.round(w * 0.9)
  const by0 = 0
  const by1 = Math.round(h * 0.7)
  fill(s, bx0, by0, bx1, by1, 0xa9afb6)
  fill(s, bx0 + 1, by0 + 1, bx1 - 1, by1 - 1, 0xf4f1ea)
  fill(s, bx0 + 2, by1, bx1 - 2, by1 + 1, 0x7a7f85)
  line(s, w * 0.24, by1 + 1, w * 0.18, h - 1, 0x7a7f85)
  line(s, w * 0.76, by1 + 1, w * 0.82, h - 1, 0x7a7f85)
  // The diagram is drawn stroke by stroke, held, then wiped and begun again.
  const iw = bx1 - bx0 - 3
  const ih = by1 - by0 - 3
  const strokes = big ? INK : INK.filter((_, i) => i < 12)
  const shown = Math.min(strokes.length, Math.floor((t % (strokes.length * 3 + 30)) / 3) + 1)
  for (let i = 0; i < shown; i++) {
    const [ax, ay, bx, by, ink] = strokes[i]!
    line(s, bx0 + 1 + ax * iw, by0 + 1 + ay * ih, bx0 + 1 + bx * iw, by0 + 1 + by * ih, ink)
  }
  // The pen rests on the tray; in plan mode a tick goes beside each line of the list.
  put(s, bx0 + 4, by1, 0xb3262f)
  put(s, bx0 + 5, by1, 0xb3262f)
  if (mood.plan > 0.5 && big && shown >= 14) {
    for (const ty of [0.74, 0.88]) {
      put(s, bx0 + 1 + 0.03 * iw, by0 + 1 + ty * ih, 0x2f9d5c)
      put(s, bx0 + 2 + 0.03 * iw, by0 + ty * ih, 0x2f9d5c)
    }
  }
}

function drawBench(s: Sprite, t: number): void {
  const { w, h } = s
  const big = h >= 18
  const top = Math.round(h * 0.72)
  fill(s, w * 0.02, top, w * 0.98, top + (big ? 2 : 1), 0x7a5232)
  fill(s, w * 0.02, top, w * 0.98, top + 1, 0xa87248)
  fill(s, w * 0.06, top + 1, w * 0.06 + (big ? 2 : 1), h, 0x4a2c1a)
  fill(s, w * 0.94 - (big ? 2 : 1), top + 1, w * 0.94, h, 0x4a2c1a)
  if (big) fill(s, w * 0.12, top + 4, w * 0.88, top + 5, 0x5e3820)

  // The printer: two posts, a bar that climbs, and a little tree growing under it.
  const px0 = Math.round(w * 0.14)
  const px1 = Math.round(w * 0.5)
  const ptop = Math.round(h * 0.08)
  fill(s, px0, ptop, px0 + 1, top, 0x4a4f57)
  fill(s, px1, ptop, px1 + 1, top, 0x4a4f57)
  fill(s, px0, ptop, px1 + 1, ptop + 1, 0x4a4f57)
  fill(s, px0 + 1, top - 1, px1, top, 0xa9afb6)
  const mid = (px0 + px1) / 2
  const tall = top - 2 - (ptop + 3)
  const cycle = tall * 6 + 24
  const layer = Math.min(tall, Math.floor((t % cycle) / 6))
  for (let i = 0; i < layer; i++) {
    const y = top - 2 - i
    const half = Math.max(0, ((tall - i) / tall) * (px1 - px0 - 4) * 0.5 * (0.55 + 0.45 * ((i % 3) / 2)))
    for (let x = Math.round(mid - half); x <= Math.round(mid + half) - 1; x++) put(s, x, y, i % 3 === 0 ? 0x1e5a3a : 0x2f7a4f)
    if (half < 1) put(s, mid - 0.5, y, 0x2f7a4f)
  }
  const bar = top - 3 - layer
  if (layer < tall) {
    fill(s, px0 + 1, bar, px1, bar + 1, 0x6a7079)
    const reach = Math.max(1, ((tall - layer) / tall) * (px1 - px0 - 4) * 0.5)
    const nozzle = Math.round(mid + Math.sin(t * 1.1) * reach - 0.5)
    put(s, nozzle, bar, 0xe9b73a)
    put(s, nozzle, bar + 1, 0xff7a1a)
  } else {
    fill(s, px0 + 1, ptop + 1, px1, ptop + 2, 0x6a7079)
    put(s, mid - 0.5, top - 2 - tall, 0xf2c14e)
  }

  // The lamp, on.
  const lx = Math.round(w * 0.86)
  const ly = Math.round(h * 0.34)
  fill(s, lx - 1, top - 1, lx + 2, top, 0x3a3a3e)
  line(s, lx, top - 1, lx, ly + 1, 0x3a3a3e)
  line(s, lx, ly, lx - (big ? 5 : 3), ly, 0x3a3a3e)
  const hx = lx - (big ? 6 : 4)
  fill(s, hx - 1, ly, hx + 2, ly + 1, 0x55555a)
  put(s, hx, ly + 1, 0xfff3c4)
  for (let i = 2; big && i < top - ly - 1; i += 2) {
    put(s, hx - Math.floor(i / 3), ly + i, 0xffe9b0)
    put(s, hx + Math.floor(i / 3), ly + i, 0xffe9b0)
  }
  // Tools on the bench.
  if (big) {
    fill(s, w * 0.64, top - 1, w * 0.74, top, 0xb3262f)
    put(s, w * 0.74, top - 1, 0xa9afb6)
    put(s, w * 0.74 + 1, top - 1, 0xa9afb6)
  }
}

/** The place the person is at: the sofa, the desk, the whiteboard or the workbench. */
export function drawStation(columns: number, rows: number, t: number, mood: Mood): Sprite {
  const s = sprite(columns, rows)
  const view = viewOf(mood)
  if (view === 'desk') drawDesk(s, t, mood)
  else if (view === 'board') drawBoard(s, t, mood)
  else if (view === 'bench') drawBench(s, t)
  else drawSofa(s, t)
  return s
}

// ---------------------------------------------------------------- cells

const DEFAULT = 0x01000000
const UPPER = 0x2580
const LOWER = 0x2584
const SPACE = 0x20

/**
 * Packs a sprite as a Raster's `cells`: base64 of one little-endian u32 triplet
 * (glyph, foreground, background) a cell. A clear pixel is the terminal's own
 * background, and a cell of two clear pixels is left unpainted.
 */
export function cellsOf(s: Sprite): string {
  const rows = s.h / 2
  const bytes = new Uint8Array(s.w * rows * 12)
  const view = new DataView(bytes.buffer)
  let at = 0
  for (let row = 0; row < rows; row++) {
    for (let x = 0; x < s.w; x++) {
      const upper = s.px[row * 2 * s.w + x]!
      const lower = s.px[(row * 2 + 1) * s.w + x]!
      let glyph = SPACE
      let fg = DEFAULT
      let bg = DEFAULT
      if (upper !== CLEAR && lower !== CLEAR) {
        glyph = UPPER
        fg = upper
        bg = lower
      } else if (upper !== CLEAR) {
        glyph = UPPER
        fg = upper
      } else if (lower !== CLEAR) {
        glyph = LOWER
        fg = lower
      }
      view.setUint32(at, glyph, true)
      view.setUint32(at + 4, fg, true)
      view.setUint32(at + 8, bg, true)
      at += 12
    }
  }
  return base64(bytes)
}

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'

function base64(bytes: Uint8Array): string {
  const parts: string[] = []
  let chunk = ''
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i]!
    const b = bytes[i + 1]
    const c = bytes[i + 2]
    chunk += ALPHABET[a >> 2]! + ALPHABET[((a & 3) << 4) | ((b ?? 0) >> 4)]!
    chunk += b === undefined ? '=' : ALPHABET[((b & 15) << 2) | ((c ?? 0) >> 6)]!
    chunk += c === undefined ? '=' : ALPHABET[c & 63]!
    if (chunk.length >= 4096) {
      parts.push(chunk)
      chunk = ''
    }
  }
  parts.push(chunk)
  return parts.join('')
}
