// A cozy Christmas living room in real 3D, seen through the eyes of someone in it.
//
// Idle, they sit on the sofa and look at the fire and the tree. While Claude works
// they get up and walk to the desk, where the monitor runs green code rain. In plan
// mode, or while Claude thinks something over, they walk to the whiteboard, and while
// a build runs to the workbench, where a
// 3D printer prints a little tree under a lamp. The walk between the four is animated here,
// stepped with `dt` in a tiny state buffer, from the session state the mod sends.
//
// Lighting (the fire's shadows, the window light's, ambient occlusion) is baked
// once into a 3D grid over the room, which does not depend on where the camera
// is. Each frame then ray traces the room from the moving camera, every shape by
// its exact ray hit, and lights it from the grid.

import {
  type Buffer,
  PI,
  abs,
  atan,
  buffer,
  clamp,
  cos,
  dot,
  dt,
  exp,
  first,
  floor,
  fract,
  length,
  max,
  min,
  mix,
  mod,
  normalize,
  picture,
  pow,
  range,
  scene,
  shader,
  sign,
  sin,
  size,
  smoothstep,
  sqrt,
  step,
  table,
  time,
  values,
  vec2,
  vec3,
  vec4,
} from 'claude-code/shader'

// What the session is doing, from the mod, each 0 to 1, eased by the app.
const mood = values({ work: [0, 1], wait: [0, 1], plan: [0, 1], build: [0, 1], think: [0, 1] })

// ---------------------------------------------------------------- the room (metres)
// x across (-4.6 left wall to 4.6 right wall), y up (floor 0, ceiling 3),
// z from the back wall (0) toward the front wall (6.8).

const RX = 4.6
const RZ = 6.8
const RY = 3.0
const FX = -2.2 // fireplace, on the back wall
const TX = 2.55 // tree, near the back right corner
const TZ = 0.95
const FIRE = vec3(-2.2, 0.32, 0.3)
const FLAME_Z = 0.27
const SOFA = vec3(-3.25, 0, 4.95) // sofa centre, turned toward the fire and tree
const SOFA_TURN = 0.62
const NONE = 100000

const TIERS = table([
  [0.36, 0.86, 1.0],
  [0.86, 0.68, 0.86],
  [1.3, 0.5, 0.72],
  [1.72, 0.32, 0.6],
])

const GIFT_AT = table([
  [1.93, 1.37, 0.35],
  [3.13, 1.31, -0.3],
  [2.53, 1.63, 0.12],
])

const GIFT_HALF = table([
  [0.17, 0.15, 0.15],
  [0.21, 0.12, 0.15],
  [0.13, 0.09, 0.11],
])

// The four places: eye position and where it looks (yaw: 0 toward the back
// wall, + to the right; pitch), seated or standing, and where one stands up to.
const VIEW_EYE = table([
  [-3.645, 1.05, 4.73], // sofa
  [3.28, 1.22, 4.3], // desk
  [-2.75, 1.65, 2.12], // whiteboard
  [2.25, 1.6, 5.45], // workbench
])
const VIEW_LOOK = table([
  [0.62, -0.1],
  [1.65, -0.16],
  [-1.5708, -0.05],
  [3.1416, -0.34],
])
const VIEW_STAND = table([
  [-3.3, 1.65, 4.15],
  [3.0, 1.65, 4.3],
  [-2.75, 1.65, 2.12],
  [2.25, 1.6, 5.45],
])

// The workbench against the front wall, behind the sofa: its 3D printer, and the
// lamp's bulb.
const PX = 1.85
const PZ = 6.45
const PRINT_Y = 1.01
const PRINT_R = 0.075
const PRINT_H = 0.17
const LAMP = vec3(2.6, 1.34, 6.45)

// How long the room starts on the flat drawing and in the current place, seconds.
const START_SECONDS = 1.6

/** The printer while a build runs: x print height, y head offset across, z bed offset in depth, w progress 0 to 1. Idle, a finished tree. */
function printer(): vec4 {
  const on = smoothstep(0.2, 0.8, mood.build)
  const progress = mix(1, fract(time / 30), on)
  const top = PRINT_R * (1 - progress)
  return vec4(PRINT_H * progress, sin(time * 6.3) * max(top, 0.012) * on, cos(time * 4.1) * 0.035 * on, progress)
}

// ---------------------------------------------------------------- helpers

function hash2(p: vec2): number {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453)
}

function noise(p: vec2): number {
  const i = vec2(floor(p))
  const f = vec2(fract(p))
  const u = vec2(f * f * (3 - f * 2))
  const a = hash2(i)
  const b = hash2(vec2(i + vec2(1, 0)))
  const c = hash2(vec2(i + vec2(0, 1)))
  const d = hash2(vec2(i + vec2(1, 1)))
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y)
}

function lin(c: vec3): vec3 {
  return vec3(pow(c, vec3(2.2)))
}

function cross(a: vec3, b: vec3): vec3 {
  return vec3(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x)
}

function rotY(p: vec3, a: number): vec3 {
  const c = cos(a)
  const s = sin(a)
  return vec3(c * p.x - s * p.z, p.y, s * p.x + c * p.z)
}

function wrapAngle(a: number): number {
  return mod(a + PI, 2 * PI) - PI
}

function packNormal(n: vec3): vec2 {
  const q = vec2(vec2(n.x, n.y) / (abs(n.x) + abs(n.y) + abs(n.z)))
  return n.z >= 0 ? q : vec2(vec2(1 - abs(q.y), 1 - abs(q.x)) * vec2(q.x >= 0 ? 1 : -1, q.y >= 0 ? 1 : -1))
}

function unpackNormal(e: vec2): vec3 {
  const z = 1 - abs(e.x) - abs(e.y)
  const xy = z >= 0 ? e : vec2(vec2(1 - abs(e.y), 1 - abs(e.x)) * vec2(e.x >= 0 ? 1 : -1, e.y >= 0 ? 1 : -1))
  return normalize(vec3(xy.x, xy.y, z))
}

// ---------------------------------------------------------------- exact ray hits

function iSphere(ro: vec3, rd: vec3, c: vec3, r: number): number {
  const oc = vec3(ro - c)
  const b = dot(oc, rd)
  const h = b * b - dot(oc, oc) + r * r
  const t = -b - sqrt(max(h, 0))
  return h > 0 && t > 0.001 ? t : NONE
}

/** x distance, yzw the face's normal. */
function iBox(ro: vec3, rd: vec3, c: vec3, h: vec3): vec4 {
  const m = vec3(1 / rd)
  const n = vec3(m * (ro - c))
  const k = vec3(abs(m) * h)
  const t1 = vec3(-n - k)
  const t2 = vec3(-n + k)
  const tn = max(max(t1.x, t1.y), t1.z)
  const tf = min(min(t2.x, t2.y), t2.z)
  const nor = vec3(-sign(rd) * step(vec3(t1.yzx), t1) * step(vec3(t1.zxy), t1))
  return tn < tf && tn > 0.001 ? vec4(tn, nor) : vec4(NONE, 0, 1, 0)
}

/** A box's span along the ray: x in, y out. */
function iBoxSpan(ro: vec3, rd: vec3, c: vec3, h: vec3): vec2 {
  const m = vec3(1 / rd)
  const n = vec3(m * (ro - c))
  const k = vec3(abs(m) * h)
  const t1 = vec3(-n - k)
  const t2 = vec3(-n + k)
  const tn = max(max(t1.x, t1.y), t1.z)
  const tf = min(min(t2.x, t2.y), t2.z)
  return tn < tf ? vec2(tn, tf) : vec2(NONE, NONE)
}

function boxExitNormal(ro: vec3, rd: vec3, c: vec3, h: vec3): vec3 {
  const m = vec3(1 / rd)
  const n = vec3(m * (ro - c))
  const k = vec3(abs(m) * h)
  const t2 = vec3(-n + k)
  return vec3(-sign(rd) * step(t2, vec3(t2.yzx)) * step(t2, vec3(t2.zxy)))
}

/** An upright cylinder with a top: x distance, yzw normal. */
function iCylinder(ro: vec3, rd: vec3, c: vec3, r: number, h: number): vec4 {
  const o = vec3(ro - c)
  const a = rd.x * rd.x + rd.z * rd.z + 0.000001
  const b = o.x * rd.x + o.z * rd.z
  const disc = b * b - a * (o.x * o.x + o.z * o.z - r * r)
  const ts = (-b - sqrt(max(disc, 0))) / a
  const ys = o.y + rd.y * ts
  let t = disc > 0 && ts > 0.001 && abs(ys) < h ? ts : NONE
  let n = normalize(vec3(o.x + rd.x * ts, 0, o.z + rd.z * ts))
  const tc = (h - o.y) / rd.y
  const q = vec3(o + rd * tc)
  if (tc > 0.001 && tc < t && q.x * q.x + q.z * q.z < r * r) {
    t = tc
    n = vec3(0, 1, 0)
  }
  return vec4(t, n)
}

function iCapsule(ro: vec3, rd: vec3, a: vec3, b: vec3, r: number): number {
  const ba = vec3(b - a)
  const oa = vec3(ro - a)
  const baba = dot(ba, ba)
  const bard = dot(ba, rd)
  const baoa = dot(ba, oa)
  const qa = baba - bard * bard
  const qb = baba * dot(rd, oa) - baoa * bard
  const qc = baba * dot(oa, oa) - baoa * baoa - r * r * baba
  const h = qb * qb - qa * qc
  const t = (-qb - sqrt(max(h, 0))) / qa
  const y = baoa + t * bard
  const side = h > 0 && y > 0 && y < baba && t > 0.001 ? t : NONE
  const cap = iSphere(ro, rd, y <= 0 ? a : b, r)
  return h > 0 ? min(side, cap) : NONE
}

function capsuleNormal(p: vec3, a: vec3, b: vec3): vec3 {
  const ba = vec3(b - a)
  const h = clamp(dot(vec3(p - a), ba) / dot(ba, ba), 0, 1)
  return normalize(vec3(p - a - ba * h))
}

/** A cone, base radius `r` at height `y0`, apex `h` above: x distance, yzw normal. */
function iCone(ro: vec3, rd: vec3, cx: number, cz: number, y0: number, r: number, h: number): vec4 {
  const k2 = (r / h) * (r / h)
  const o = vec3(ro - vec3(cx, y0 + h, cz))
  const a = rd.x * rd.x + rd.z * rd.z - k2 * rd.y * rd.y
  const b = o.x * rd.x + o.z * rd.z - k2 * o.y * rd.y
  const c = o.x * o.x + o.z * o.z - k2 * o.y * o.y
  const disc = b * b - a * c
  const s = sqrt(max(disc, 0))
  const t1 = (-b - s) / a
  const t2 = (-b + s) / a
  const y1 = o.y + rd.y * t1
  const y2 = o.y + rd.y * t2
  const ok1 = disc > 0 && t1 > 0.001 && y1 < 0 && y1 > -h
  const ok2 = disc > 0 && t2 > 0.001 && y2 < 0 && y2 > -h
  let t = ok1 ? t1 : ok2 ? t2 : NONE
  const q = vec3(o + rd * t)
  let n = normalize(vec3(q.x, -k2 * q.y, q.z))
  const tb = (-h - o.y) / rd.y
  const qb = vec3(o + rd * tb)
  if (tb > 0.001 && tb < t && qb.x * qb.x + qb.z * qb.z < r * r) {
    t = tb
    n = vec3(0, -1, 0)
  }
  return vec4(t, n)
}

function star2(p0: vec2, r: number, rf: number): number {
  const k1 = vec2(0.809016994375, -0.587785252292)
  const k2 = vec2(-0.809016994375, -0.587785252292)
  let p = vec2(abs(p0.x), p0.y)
  p = vec2(p - k1 * (2 * max(dot(k1, p), 0)))
  p = vec2(p - k2 * (2 * max(dot(k2, p), 0)))
  p = vec2(abs(p.x), p.y - r)
  const ba = vec2(vec2(-k1.y, k1.x) * rf - vec2(0, 1))
  const h = clamp(dot(p, ba) / dot(ba, ba), 0, r)
  return length(vec2(p - ba * h)) * sign(p.y * ba.x - p.x * ba.y)
}

// ---------------------------------------------------------------- tracing

/** The nearest surface along a ray: x distance, y material id + extra, zw packed normal. */
function trace(ro: vec3, rd0: vec3): vec4 {
  const rd = vec3(rd0 + vec3(0.000001, 0.000001, 0.000001))
  let t = NONE
  let id = 0
  let n = vec3(0, 0, 1)

  // The room's shell: floor, ceiling and four walls, met from inside.
  const tx = rd.x > 0 ? (RX - ro.x) / rd.x : (-RX - ro.x) / rd.x
  const ty = rd.y > 0 ? (RY - ro.y) / rd.y : -ro.y / rd.y
  const tz = rd.z > 0 ? (RZ - ro.z) / rd.z : -ro.z / rd.z
  if (tx < t) {
    t = tx
    id = 2
    n = vec3(-sign(rd.x), 0, 0)
  }
  if (tz < t) {
    t = tz
    id = 2
    n = vec3(0, 0, -sign(rd.z))
  }
  if (ty < t) {
    t = ty
    id = rd.y > 0 ? 3 : 1
    n = vec3(0, -sign(rd.y), 0)
  }

  // String lights along the top of the back wall.
  for (const i of range(20)) {
    const bx = -4.37 + i * 0.46
    const c = vec3(bx, 2.72 + 0.07 * cos((bx * 2 * PI) / 1.84), 0.06)
    const ts = iSphere(ro, rd, c, 0.034)
    if (ts < t) {
      t = ts
      id = 26 + hash2(vec2(i, 3.1)) * 0.99
      n = normalize(vec3(ro + rd * ts - c))
    }
  }

  // Fireplace.
  const outer = iBox(ro, rd, vec3(FX, 0.62, 0.2), vec3(0.85, 0.62, 0.2))
  const holeC = vec3(FX, 0.37, 0.31)
  const holeH = vec3(0.42, 0.37, 0.25)
  const hole = iBoxSpan(ro, rd, holeC, holeH)
  if (outer.x < t) {
    if (!(outer.x >= hole.x && outer.x <= hole.y)) {
      t = outer.x
      id = 4
      n = vec3(outer.yzw)
    } else if (hole.y < t) {
      t = hole.y
      id = 5
      n = vec3(-boxExitNormal(ro, rd, holeC, holeH))
    }
  }
  const shelf = iBox(ro, rd, vec3(FX, 1.29, 0.26), vec3(1.0, 0.05, 0.25))
  if (shelf.x < t) {
    t = shelf.x
    id = 6
    n = vec3(shelf.yzw)
  }
  const hearth = iBox(ro, rd, vec3(FX, 0.035, 0.6), vec3(1.05, 0.035, 0.24))
  if (hearth.x < t) {
    t = hearth.x
    id = 7
    n = vec3(hearth.yzw)
  }
  const la = vec3(FX - 0.27, 0.09, 0.24)
  const lb = vec3(FX + 0.25, 0.11, 0.31)
  const log1 = iCapsule(ro, rd, la, lb, 0.065)
  if (log1 < t) {
    t = log1
    id = 8
    n = capsuleNormal(vec3(ro + rd * log1), la, lb)
  }
  const lc = vec3(FX - 0.24, 0.1, 0.33)
  const ld = vec3(FX + 0.28, 0.08, 0.22)
  const log2 = iCapsule(ro, rd, lc, ld, 0.058)
  if (log2 < t) {
    t = log2
    id = 8
    n = capsuleNormal(vec3(ro + rd * log2), lc, ld)
  }

  // Stockings.
  for (const s of range(3)) {
    const hook = vec3(FX + (s - 1) * 0.55, 1.225, 0.53)
    const cuff = iCylinder(ro, rd, vec3(hook + vec3(0.005, -0.05, 0)), 0.072, 0.045)
    if (cuff.x < t) {
      t = cuff.x
      id = 12
      n = vec3(cuff.yzw)
    }
    const k1 = vec3(hook + vec3(0, -0.1, 0))
    const k2 = vec3(hook + vec3(0, -0.29, 0))
    const leg = iCapsule(ro, rd, k1, k2, 0.056)
    if (leg < t) {
      t = leg
      id = 9 + s + 0.25
      n = capsuleNormal(vec3(ro + rd * leg), k1, k2)
    }
    const f1 = vec3(hook + vec3(0, -0.32, 0))
    const f2 = vec3(hook + vec3(0.1, -0.335, 0))
    const foot = iCapsule(ro, rd, f1, f2, 0.054)
    if (foot < t) {
      t = foot
      id = 9 + s + 0.25
      n = capsuleNormal(vec3(ro + rd * foot), f1, f2)
    }
  }

  // Garland with lights, candles, wreath and bow.
  for (const i of range(16)) {
    const gx = -0.98 + i * (1.96 / 15)
    const c = vec3(FX + gx, 1.215 + 0.045 * cos((gx * 2 * PI) / 0.55), 0.535)
    const ts = iSphere(ro, rd, c, 0.055)
    if (ts < t) {
      t = ts
      id = 23
      n = normalize(vec3(ro + rd * ts - c))
    }
  }
  for (const i of range(4)) {
    const c = vec3(FX - 0.825 + i * 0.55, 1.15, 0.575)
    const ts = iSphere(ro, rd, c, 0.026)
    if (ts < t) {
      t = ts
      id = 28 + hash2(vec2(i, 7.7)) * 0.99
      n = normalize(vec3(ro + rd * ts - c))
    }
  }
  for (const i of range(2)) {
    const kx = FX + (i * 2 - 1) * 0.84
    const candle = iCylinder(ro, rd, vec3(kx, 1.41, 0.3), 0.028, 0.07)
    if (candle.x < t) {
      t = candle.x
      id = 24
      n = vec3(candle.yzw)
    }
    const c = vec3(kx, 1.505, 0.3)
    const ts = iSphere(ro, rd, c, 0.02)
    if (ts < t) {
      t = ts
      id = 25
      n = normalize(vec3(ro + rd * ts - c))
    }
  }
  for (const i of range(12)) {
    const a = (i / 12) * 2 * PI
    const c = vec3(FX + cos(a) * 0.25, 1.82 + sin(a) * 0.25, 0.08)
    const ts = iSphere(ro, rd, c, 0.088)
    if (ts < t) {
      t = ts
      id = 23.5
      n = normalize(vec3(ro + rd * ts - c))
    }
  }
  const bow = iBox(ro, rd, vec3(FX, 1.565, 0.15), vec3(0.085, 0.04, 0.03))
  if (bow.x < t) {
    t = bow.x
    id = 27
    n = vec3(bow.yzw)
  }
  const tr = (0.012 - ro.y) / rd.y
  const rp = vec3(ro + rd * tr)
  if (tr > 0.001 && tr < t && length(vec2((rp.x - FX) / 0.95, (rp.z - 1.45) / 0.42)) < 1) {
    t = tr
    id = 22
    n = vec3(0, 1, 0)
  }

  // The tree.
  const pot = iCylinder(ro, rd, vec3(TX, 0.12, TZ), 0.25, 0.12)
  if (pot.x < t) {
    t = pot.x
    id = 15
    n = vec3(pot.yzw)
  }
  for (const i of range(4)) {
    const tier = TIERS.at(i)
    const cone = iCone(ro, rd, TX, TZ, tier.x, tier.y, tier.z)
    if (cone.x < t) {
      t = cone.x
      id = 13 + i * 0.2
      n = vec3(cone.yzw)
    }
  }
  for (const j of range(36)) {
    const i = floor(j / 9)
    const sec = j - i * 9
    const tier = TIERS.at(i)
    const odd = mod(sec, 2)
    const a0 = sec * ((2 * PI) / 9) + i * 0.5
    const oh = tier.z * mix(0.16, 0.5, odd)
    const or = tier.y * (1 - oh / tier.z) + mix(0.035, 0.018, odd)
    const c = vec3(TX + cos(a0) * or, tier.x + oh, TZ + sin(a0) * or)
    const ts = iSphere(ro, rd, c, mix(0.062, 0.028, odd))
    if (ts < t) {
      t = ts
      id = (odd > 0.5 ? 17 : 16) + hash2(vec2(sec, i)) * 0.99
      n = normalize(vec3(ro + rd * ts - c))
    }
  }
  const tStar = (TZ + 0.05 - ro.z) / rd.z
  const sp = vec3(ro + rd * tStar)
  if (tStar > 0.001 && tStar < t && star2(vec2(sp.x - TX, sp.y - 2.42), 0.14, 0.45) < 0) {
    t = tStar
    id = 18
    n = vec3(0, 0, sign(ro.z - TZ - 0.05))
  }
  for (const i of range(3)) {
    const g = GIFT_AT.at(i)
    const h = GIFT_HALF.at(i)
    const lo = rotY(vec3(ro - vec3(g.x, h.y, g.y)), -g.z)
    const ld2 = vec3(rotY(rd, -g.z) + vec3(0.000001, 0, 0.000001))
    const gift = iBox(lo, ld2, vec3(0), h)
    if (gift.x < t) {
      t = gift.x
      id = 19 + i
      n = rotY(vec3(gift.yzw), g.z)
    }
  }

  // The sofa and its coffee table, in the sofa's own turned frame.
  const so = rotY(vec3(ro - SOFA), -SOFA_TURN)
  const sd = vec3(rotY(rd, -SOFA_TURN) + vec3(0.000001, 0, 0.000001))
  const base = iBox(so, sd, vec3(0, 0.24, 0.02), vec3(1.0, 0.18, 0.45))
  if (base.x < t) {
    t = base.x
    id = 30
    n = rotY(vec3(base.yzw), SOFA_TURN)
  }
  const seat = iBox(so, sd, vec3(0, 0.49, -0.04), vec3(0.88, 0.08, 0.4))
  if (seat.x < t) {
    t = seat.x
    id = 31
    n = rotY(vec3(seat.yzw), SOFA_TURN)
  }
  const back = iBox(so, sd, vec3(0, 0.66, 0.36), vec3(1.0, 0.36, 0.12))
  if (back.x < t) {
    t = back.x
    id = 30
    n = rotY(vec3(back.yzw), SOFA_TURN)
  }
  for (const i of range(2)) {
    const arm = iBox(so, sd, vec3((i * 2 - 1) * 0.94, 0.5, 0.02), vec3(0.11, 0.2, 0.46))
    if (arm.x < t) {
      t = arm.x
      id = 30
      n = rotY(vec3(arm.yzw), SOFA_TURN)
    }
  }
  const table1 = iBox(so, sd, vec3(0, 0.42, -1.3), vec3(0.55, 0.03, 0.3))
  if (table1.x < t) {
    t = table1.x
    id = 32
    n = rotY(vec3(table1.yzw), SOFA_TURN)
  }
  const table2 = iBox(so, sd, vec3(0, 0.2, -1.3), vec3(0.47, 0.19, 0.22))
  if (table2.x < t) {
    t = table2.x
    id = 32.5
    n = rotY(vec3(table2.yzw), SOFA_TURN)
  }
  const mug = iCylinder(so, sd, vec3(0.22, 0.5, -1.22), 0.045, 0.05)
  if (mug.x < t) {
    t = mug.x
    id = 33
    n = rotY(vec3(mug.yzw), SOFA_TURN)
  }

  // The desk on the right wall, its monitor, keyboard and chair.
  const top = iBox(ro, rd, vec3(4.2, 0.74, 4.3), vec3(0.38, 0.02, 0.78))
  if (top.x < t) {
    t = top.x
    id = 34
    n = vec3(top.yzw)
  }
  for (const i of range(2)) {
    const side = iBox(ro, rd, vec3(4.2, 0.36, 3.56 + i * 1.48), vec3(0.36, 0.36, 0.02))
    if (side.x < t) {
      t = side.x
      id = 34
      n = vec3(side.yzw)
    }
  }
  const screen = iBox(ro, rd, vec3(4.42, 1.13, 4.3), vec3(0.025, 0.24, 0.4))
  if (screen.x < t) {
    t = screen.x
    id = screen.y < -0.5 ? 36 : 35
    n = vec3(screen.yzw)
  }
  const stand = iBox(ro, rd, vec3(4.47, 0.82, 4.3), vec3(0.06, 0.07, 0.05))
  if (stand.x < t) {
    t = stand.x
    id = 35
    n = vec3(stand.yzw)
  }
  const keys = iBox(ro, rd, vec3(4.02, 0.77, 4.3), vec3(0.08, 0.01, 0.23))
  if (keys.x < t) {
    t = keys.x
    id = 37
    n = vec3(keys.yzw)
  }
  const cup = iCylinder(ro, rd, vec3(3.98, 0.81, 4.64), 0.045, 0.05)
  if (cup.x < t) {
    t = cup.x
    id = 33
    n = vec3(cup.yzw)
  }
  // The PC: a tower standing on the desk right of the monitor, front to you.
  const pc = iBox(ro, rd, vec3(4.28, 0.98, 4.87), vec3(0.2, 0.22, 0.09))
  if (pc.x < t) {
    t = pc.x
    id = pc.y < -0.5 ? 40.5 : 40
    n = vec3(pc.yzw)
  }
  const mini = iCone(ro, rd, 4.38, 3.72, 0.84, 0.1, 0.28)
  if (mini.x < t) {
    t = mini.x
    id = 13.01
    n = vec3(mini.yzw)
  }
  const miniPot = iCylinder(ro, rd, vec3(4.38, 0.8, 3.72), 0.06, 0.05)
  if (miniPot.x < t) {
    t = miniPot.x
    id = 15
    n = vec3(miniPot.yzw)
  }
  const chairSeat = iBox(ro, rd, vec3(3.42, 0.47, 4.3), vec3(0.24, 0.045, 0.24))
  if (chairSeat.x < t) {
    t = chairSeat.x
    id = 38
    n = vec3(chairSeat.yzw)
  }
  const chairBack = iBox(ro, rd, vec3(3.16, 0.8, 4.3), vec3(0.03, 0.26, 0.22))
  if (chairBack.x < t) {
    t = chairBack.x
    id = 38
    n = vec3(chairBack.yzw)
  }
  const post = iCylinder(ro, rd, vec3(3.42, 0.22, 4.3), 0.035, 0.22)
  if (post.x < t) {
    t = post.x
    id = 35
    n = vec3(post.yzw)
  }

  // The whiteboard on the left wall, and its marker tray.
  const board = iBox(ro, rd, vec3(-4.575, 1.45, 2.1), vec3(0.03, 0.54, 0.88))
  if (board.x < t) {
    t = board.x
    id = 39
    n = vec3(board.yzw)
  }
  const tray = iBox(ro, rd, vec3(-4.52, 0.9, 2.1), vec3(0.04, 0.012, 0.6))
  if (tray.x < t) {
    t = tray.x
    id = 35
    n = vec3(tray.yzw)
  }

  // The workbench corner, tested only by rays that enter its box.
  const benchBox = iBoxSpan(ro, rd, vec3(2.2, 0.86, 6.45), vec3(0.82, 0.87, 0.36))
  if (benchBox.x < t) {
    // The workbench on the front wall: top, a drawer cabinet under it, a pegboard.
    const bench = iBox(ro, rd, vec3(2.2, 0.9, 6.47), vec3(0.8, 0.03, 0.31))
    if (bench.x < t) {
      t = bench.x
      id = 41
      n = vec3(bench.yzw)
    }
    const cabinet = iBox(ro, rd, vec3(2.2, 0.435, 6.5), vec3(0.76, 0.435, 0.27))
    if (cabinet.x < t) {
      t = cabinet.x
      id = 41.25
      n = vec3(cabinet.yzw)
    }
    const peg = iBox(ro, rd, vec3(2.2, 1.38, 6.785), vec3(0.75, 0.36, 0.012))
    if (peg.x < t) {
      t = peg.x
      id = 41.5
      n = vec3(peg.yzw)
    }

    // The lamp: a post into the bench, an arm and a shade whose open end is the bulb.
    const lampPost = iBox(ro, rd, vec3(2.74, 1.215, 6.45), vec3(0.012, 0.285, 0.012))
    if (lampPost.x < t) {
      t = lampPost.x
      id = 41.75
      n = vec3(lampPost.yzw)
    }
    const lampArm = iBox(ro, rd, vec3(2.67, 1.5, 6.45), vec3(0.075, 0.012, 0.012))
    if (lampArm.x < t) {
      t = lampArm.x
      id = 41.75
      n = vec3(lampArm.yzw)
    }
    const shadeHit = iCone(ro, rd, LAMP.x, LAMP.z, 1.36, 0.085, 0.15)
    if (shadeHit.x < t) {
      t = shadeHit.x
      id = shadeHit.z < -0.5 ? 42 : 41.75
      n = vec3(shadeHit.yzw)
    }

    // The 3D printer: a red frame, the bed sliding in depth, the head sliding
    // across on a gantry that climbs with the print.
    const pr = printer()
    const printBase = iBox(ro, rd, vec3(PX, 0.96, PZ), vec3(0.2, 0.03, 0.19))
    if (printBase.x < t) {
      t = printBase.x
      id = 42.25
      n = vec3(printBase.yzw)
    }
    for (const i of range(2)) {
      const post = iBox(ro, rd, vec3(PX - 0.19 + i * 0.38, 1.22, PZ + 0.06), vec3(0.016, 0.23, 0.016))
      if (post.x < t) {
        t = post.x
        id = 42.25
        n = vec3(post.yzw)
      }
    }
    const gantry = iBox(ro, rd, vec3(PX, PRINT_Y + pr.x + 0.075, PZ + 0.06), vec3(0.19, 0.011, 0.014))
    if (gantry.x < t) {
      t = gantry.x
      id = 42.25
      n = vec3(gantry.yzw)
    }
    const head = iBox(ro, rd, vec3(PX + pr.y, PRINT_Y + pr.x + 0.035, PZ + 0.02), vec3(0.028, 0.035, 0.04))
    if (head.x < t) {
      t = head.x
      id = 42.75
      n = vec3(head.yzw)
    }
    const bed = iBox(ro, rd, vec3(PX, 1.0, PZ + pr.z), vec3(0.14, 0.01, 0.14))
    if (bed.x < t) {
      t = bed.x
      id = 42.5
      n = vec3(bed.yzw)
    }
    // The print, a little tree cut off at the height printed so far, and its top layer.
    const cut = PRINT_Y + pr.x
    const tree = iCone(ro, rd, PX, PZ + pr.z, PRINT_Y, PRINT_R, PRINT_H)
    if (tree.x < t && ro.y + rd.y * tree.x < cut + 0.0005) {
      t = tree.x
      id = 43
      n = vec3(tree.yzw)
    }
    const tc = (cut - ro.y) / rd.y
    const cq = vec3(ro + rd * tc)
    const cr = PRINT_R * (1 - pr.x / PRINT_H)
    const cdx = cq.x - PX
    const cdz = cq.z - PZ - pr.z
    if (tc > 0.001 && tc < t && cdx * cdx + cdz * cdz < cr * cr) {
      t = tc
      id = 43
      n = vec3(0, 1, 0)
    }
  }

  return vec4(t, id, packNormal(n))
}

// ---------------------------------------------------------------- the light grid
// A distance field of the bigger shapes, marched from each grid point toward the
// fire and the window light: 92 x 30 x 68 points, 10 cm apart, laid out as 68
// slices of 92 x 30, eight to a row.

function sdBox(p: vec3, b: vec3): number {
  const q = vec3(abs(p) - b)
  return length(vec3(max(q, 0))) + min(max(q.x, max(q.y, q.z)), 0)
}

function sdCone(p: vec3, r: number, h: number): number {
  const q = vec2(length(vec2(p.x, p.z)), p.y)
  const pa = vec2(q - vec2(r, 0))
  const ba = vec2(-r, h)
  const t = clamp(dot(pa, ba) / dot(ba, ba), 0, 1)
  const side = length(vec2(pa - ba * t))
  const bottom = length(vec2(q.x - clamp(q.x, 0, r), q.y))
  const inside = q.y > 0 && q.x < r * (1 - q.y / h)
  return min(side, bottom) * (inside ? -1 : 1)
}

/** `shell` 1 counts the floor, walls and ceiling too, for occlusion; shadows leave them out. */
function occluders(p: vec3, shell: number): number {
  let d = shell > 0.5 ? min(min(min(p.y, RY - p.y), min(p.z, RZ - p.z)), RX - abs(p.x)) : NONE
  const f = vec3(p - vec3(FX, 0, 0))
  d = min(d, max(sdBox(vec3(f - vec3(0, 0.62, 0.2)), vec3(0.85, 0.62, 0.2)), -sdBox(vec3(f - vec3(0, 0.37, 0.31)), vec3(0.42, 0.37, 0.25))))
  d = min(d, sdBox(vec3(f - vec3(0, 1.29, 0.26)), vec3(1.0, 0.05, 0.25)))
  d = min(d, sdBox(vec3(f - vec3(0, 0.1, 0.27)), vec3(0.3, 0.07, 0.07)))
  const t = vec3(p - vec3(TX, 0, TZ))
  d = min(d, sdBox(vec3(t - vec3(0, 0.2, 0)), vec3(0.24, 0.2, 0.24)))
  const y = t.y + 0.15
  const k = step(0.86, y) + step(1.3, y) + step(1.72, y)
  const a = TIERS.at(k)
  const b = TIERS.at(max(k - 1, 0))
  d = min(d, sdCone(vec3(t - vec3(0, a.x, 0)), a.y, a.z) * 0.8)
  d = min(d, sdCone(vec3(t - vec3(0, b.x, 0)), b.y, b.z) * 0.8)
  d = min(d, sdBox(vec3(p - vec3(2.53, 0.13, 1.45)), vec3(0.75, 0.13, 0.3)))
  const s = rotY(vec3(p - SOFA), -SOFA_TURN)
  d = min(d, sdBox(vec3(s - vec3(0, 0.33, 0.02)), vec3(1.05, 0.27, 0.46)))
  d = min(d, sdBox(vec3(s - vec3(0, 0.66, 0.36)), vec3(1.0, 0.36, 0.12)))
  d = min(d, sdBox(vec3(s - vec3(0, 0.22, -1.3)), vec3(0.55, 0.21, 0.3)))
  d = min(d, sdBox(vec3(p - vec3(4.2, 0.38, 4.3)), vec3(0.38, 0.38, 0.78)))
  d = min(d, sdBox(vec3(p - vec3(4.44, 1.08, 4.3)), vec3(0.06, 0.3, 0.4)))
  d = min(d, sdBox(vec3(p - vec3(3.3, 0.5, 4.3)), vec3(0.24, 0.5, 0.24)))
  d = min(d, sdBox(vec3(p - vec3(4.28, 0.98, 4.87)), vec3(0.2, 0.22, 0.09)))
  d = min(d, sdBox(vec3(p - vec3(2.2, 0.47, 6.5)), vec3(0.8, 0.47, 0.3)))
  d = min(d, sdBox(vec3(p - vec3(PX, 1.2, PZ)), vec3(0.2, 0.28, 0.19)))
  return d
}

const GRID = vec3(92, 30, 68)
const GRID_W = 736
const GRID_H = 270

function gridPoint(cell: vec2): vec3 {
  const tile = vec2(floor(cell.x / 92), floor(cell.y / 30))
  const z = tile.y * 8 + tile.x
  const xy = vec2(cell - tile * vec2(92, 30))
  return vec3(-RX + (xy.x + 0.5) * 0.1, (xy.y + 0.5) * 0.1, (z + 0.5) * 0.1)
}

const SUN = normalize(vec3(0.5, 0.75, 0.55))

/** x: open to the fire, z: ambient occlusion. */
const fireGrid = buffer({ once: true, size: [GRID_W, GRID_H], float: 16 }, p => {
  const pos = gridPoint(p.cell)
  const toFire = vec3(FIRE - pos)
  const fd = length(toFire)
  const dir = vec3(toFire / fd)
  let res = 1
  let t = 0.05
  let occ = 0
  let weight = 1
  for (const i of range(24)) {
    const tap = i < 4
    const ao = vec3(pos + vec3(0, 1, 0) * (0.05 + 0.1 * i))
    const at = tap ? ao : vec3(pos + dir * t)
    const live = tap || (t < fd - 0.18 && res > 0.02)
    if (live) {
      const h = occluders(at, tap ? 1 : 0)
      if (tap) {
        occ += max(0.05 + 0.1 * i - h, 0) * weight
        weight *= 0.6
      } else {
        res = min(res, (9 * h) / t)
        t += clamp(h, 0.04, 0.35)
      }
    }
  }
  const inside = occluders(pos, 0) < 0 ? 0 : 1
  return vec4(clamp(res, 0, 1) * inside, 0, clamp(1 - 2.4 * occ, 0, 1), 1)
})

/** Adds y: open to the window light. */
const grid = buffer({ once: true, size: [GRID_W, GRID_H], float: 16 }, p => {
  const pos = gridPoint(p.cell)
  let res = 1
  let t = 0.05
  for (const i of range(20)) {
    if (res > 0.02 && t < 6) {
      const h = occluders(vec3(pos + SUN * t), 0)
      res = min(res, (6 * h) / t)
      t += clamp(h, 0.05, 0.4)
    }
  }
  const f = fireGrid.at(p.cell)
  const inside = occluders(pos, 0) < 0 ? 0 : 1
  return vec4(f.x, clamp(res, 0, 1) * inside, f.z, 1)
})

/** The grid's light at a surface point, eased between the eight nearest points. */
function lightAt(pos: vec3, n: vec3): vec3 {
  const g = vec3(vec3(pos + n * 0.07 - vec3(-RX, 0, 0)) / 0.1 - 0.5)
  const z0 = clamp(floor(g.z), 0, 67)
  const z1 = min(z0 + 1, 67)
  const fz = clamp(g.z - z0, 0, 1)
  const xy = vec2(clamp(g.x, 0, 91), clamp(g.y, 0, 29))
  const t0 = vec2(mod(z0, 8), floor(z0 / 8))
  const t1 = vec2(mod(z1, 8), floor(z1 / 8))
  const a = grid.sample(vec2((t0 * vec2(92, 30) + xy + 0.5) / vec2(GRID_W, GRID_H)))
  const b = grid.sample(vec2((t1 * vec2(92, 30) + xy + 0.5) / vec2(GRID_W, GRID_H)))
  return vec3(mix(vec3(a.xyz), vec3(b.xyz), fz))
}

// ---------------------------------------------------------------- the walk

/** Place `i`'s seat (where the eye rests there); place 4 is where they stood when the plan changed, `o`. */
function seatOf(i: number, o: vec4): vec3 {
  return i > 3.5 ? vec3(clamp(vec3(o.x, o.y, o.z), vec3(-4.2, 0.9, 0.6), vec3(4.2, 1.75, 6.2))) : vec3(VIEW_EYE.at(i))
}

/** Where one stands at place `i`, to set off or arrive. */
function standOf(i: number, o: vec4): vec3 {
  return i > 3.5 ? vec3(clamp(o.x, -4.2, 4.2), 1.65, clamp(o.z, 0.6, 6.2)) : vec3(VIEW_STAND.at(i))
}

/** Where one looks at place `i`: yaw and pitch. */
function lookOf(i: number, o: vec4, op: number): vec2 {
  const l = VIEW_LOOK.at(i)
  return i > 3.5 ? vec2(clamp(o.w, -7, 7), clamp(op, -0.6, 0.3)) : vec2(l.x, l.y)
}

/**
 * The camera along walk `w` (from, to, progress), `o`/`op` the stopping point
 * a walk from place 4 starts at: `which` 0 the eye and yaw, 1 the pitch (x).
 */
function walkPose(w: vec4, o: vec4, op: number, which: number): vec4 {
  const a = w.x
  const b = w.y
  const k = abs(a - b) > 0.5 ? w.z : 1
  const seatA = seatOf(a, o)
  const seatB = seatOf(b, o)
  const standA = standOf(a, o)
  const standB = standOf(b, o)
  const lookA = lookOf(a, o, op)
  const lookB = lookOf(b, o, op)
  const mid = vec3(mix(vec3((standA + standB) * 0.5), vec3(0.3, 1.65, 3.7), 0.5))

  // Stand up (first 18%), walk a curve (to 82%), then turn and settle.
  const up = smoothstep(0, 0.18, k)
  const go = smoothstep(0.18, 0.82, k)
  const down = smoothstep(0.82, 1, k)
  const s = go
  const curve = vec3(mix(vec3(mix(standA, mid, s)), vec3(mix(mid, standB, s)), s))
  const tangent = vec3(mix(vec3(mid - standA), vec3(standB - mid), s))
  const heading = atan(tangent.x, -tangent.z)
  const len = length(vec3(mid - standA)) + length(vec3(standB - mid))
  const stride = sin(s * len * 2.6 * PI) * 0.022 * smoothstep(0, 0.1, s) * smoothstep(1, 0.9, s)

  let eye = vec3(mix(seatA, standA, up))
  eye = vec3(mix(eye, curve, step(0.18, k)))
  eye = vec3(mix(eye, seatB, down) + vec3(0, abs(stride), 0))

  // Turn toward the way out while standing, follow the path, then turn to face
  // what is there.
  const start = vec3(mid - standA)
  const leave = atan(start.x, -start.z)
  let yaw = lookB.x
  if (abs(a - b) > 0.5) {
    yaw = k < 0.18 ? lookA.x + wrapAngle(leave - lookA.x) * up : k < 0.82 ? heading : heading + wrapAngle(lookB.x - heading) * down
  }
  const pitch = abs(a - b) < 0.5 ? lookB.y : k < 0.18 ? mix(lookA.y, -0.03, up) : k < 0.82 ? -0.03 + stride * 0.4 : mix(-0.03, lookB.y, down)
  return which < 0.5 ? vec4(eye, yaw) : vec4(pitch, 0, 0, 1)
}

/**
 * The walk. Texel 0: x from place, y to place (0 sofa, 1 desk, 2 whiteboard,
 * 3 workbench, 4 the point they stopped at), z progress 0 to 1, w seconds idle.
 * Texel 1: that stopping point's eye and yaw; texel 2: its pitch (x), and how
 * long the room has been showing (y, seconds, up to 10).
 *
 * Any place can follow any other, at any moment: when the session changes its
 * mind mid-walk, they stop where they are, turn, and head for the new place.
 * For its first moments (while the flat drawing fades out, and the session's
 * state settles in) the room shows the current place outright, with no walk.
 */
const walk: Buffer = buffer({ size: [3, 1], float: 32 }, p => {
  const prev = walk.at(vec2(0, 0))
  const prevStop = walk.at(vec2(1, 0))
  const prevStopPitch = walk.at(vec2(2, 0)).x
  const age = first ? 0 : min(walk.at(vec2(2, 0)).y + dt, 10)
  const working = mood.work > 0.5
  const building = mood.build > 0.5
  const idle = working || building ? 0 : prev.w + dt
  // Back to the sofa only after a few idle seconds, so short pauses don't send
  // them walking away and straight back. A running build wins over work: it is
  // what may take long, and the bench shows it is still going.
  const atDesk = prev.y > 0.5 && prev.y < 1.5
  const atBench = prev.y > 2.5 && prev.y < 3.5
  // Waiting on you, they wait at the desk, where the code has turned amber.
  const target = mood.plan > 0.5 ? 2 : building || (atBench && !working && idle < 4) ? 3 : mood.think > 0.5 ? 2 : working || mood.wait > 0.5 || (atDesk && idle < 4) ? 1 : 0
  if (first || age < START_SECONDS) return p.cell.x < 0.5 ? vec4(target, target, 1, idle) : p.cell.x < 1.5 ? vec4(0, 0, 0, 0) : vec4(0, age, 0, 1)
  let from = prev.x
  let to = prev.y
  let progress = prev.z
  let stop = prevStop
  let stopPitch = prevStopPitch
  if (abs(target - to) > 0.5) {
    if (abs(from - to) > 0.5) {
      // Mid-walk: stop here and set off from this point.
      stop = walkPose(prev, prevStop, prevStopPitch, 0)
      stopPitch = walkPose(prev, prevStop, prevStopPitch, 1).x
      from = 4
    }
    to = target
    progress = 0
  } else if (abs(from - to) > 0.5) {
    const distance = length(vec3(standOf(to, stop) - standOf(from, stop)))
    const seconds = (from > 3.5 ? 1.6 : 2.6) + distance / 1.25
    progress = min(progress + dt / seconds, 1)
    if (progress >= 1) from = to
  }
  return p.cell.x < 0.5 ? vec4(from, to, progress, idle) : p.cell.x < 1.5 ? stop : vec4(stopPitch, age, 0, 1)
})

/** The camera: texel 0 the eye (xyz) and yaw, texel 1 the pitch. */
const cam = buffer({ size: [2, 1], float: 32 }, p =>
  walkPose(walk.at(vec2(0, 0)), walk.at(vec2(1, 0)), walk.at(vec2(2, 0)).x, p.cell.x),
)

/** The camera's ray through a point of the window, 0 to 1 each way, y up. */
function camRay(uv: vec2): vec3 {
  const c = cam.at(vec2(0, 0))
  const pitch = cam.at(vec2(1, 0)).x
  const aspect = size.x / max(size.y, 1)
  const tv = max(0.36, 0.66 / aspect)
  const fw = vec3(sin(c.w) * cos(pitch), sin(pitch), -cos(c.w) * cos(pitch))
  const rt = normalize(cross(fw, vec3(0, 1, 0)))
  const up = cross(rt, fw)
  return normalize(vec3(fw + rt * ((uv.x * 2 - 1) * tv * aspect) + up * ((uv.y * 2 - 1) * tv)))
}

/** Where a point shows in the window, 0 to 1 each way; z below 0 when it is behind. */
function toWindow(w: vec3): vec3 {
  const c = cam.at(vec2(0, 0))
  const pitch = cam.at(vec2(1, 0)).x
  const aspect = size.x / max(size.y, 1)
  const tv = max(0.36, 0.66 / aspect)
  const fw = vec3(sin(c.w) * cos(pitch), sin(pitch), -cos(c.w) * cos(pitch))
  const rt = normalize(cross(fw, vec3(0, 1, 0)))
  const up = cross(rt, fw)
  const v = vec3(w - vec3(c.xyz))
  const z = dot(v, fw)
  return vec3((dot(v, rt) / z / (tv * aspect) + 1) * 0.5, (dot(v, up) / z / tv + 1) * 0.5, z)
}

// ---------------------------------------------------------------- materials

const C_RED = vec3(0.78, 0.12, 0.12)
const C_GREEN = vec3(0.12, 0.48, 0.27)
const C_CREAM = vec3(0.93, 0.87, 0.76)
const C_GOLD = vec3(0.86, 0.64, 0.2)

function bulbColor(h: number): vec3 {
  return h < 0.3 ? vec3(1, 0.82, 0.5) : h < 0.48 ? vec3(1, 0.28, 0.22) : h < 0.64 ? vec3(0.35, 1, 0.42) : h < 0.82 ? vec3(0.4, 0.68, 1) : vec3(1, 0.78, 0.25)
}

function brick(u: number, y: number, sooty: number): vec3 {
  const row = floor(y / 0.075)
  const bx = u / 0.22 + row * 0.5
  const mortar = max(smoothstep(0.035, 0.0, fract(bx)) + smoothstep(0.965, 1, fract(bx)), smoothstep(0.1, 0, fract(y / 0.075)))
  const brickCol = mix(vec3(0.6, 0.22, 0.14), vec3(0.72, 0.32, 0.2), hash2(vec2(floor(bx), row)))
  const col = vec3(mix(brickCol, vec3(0.72, 0.66, 0.6), min(mortar, 1)))
  return vec3(mix(col, vec3(0.1, 0.07, 0.06), sooty))
}

/** A marker stroke along a segment: 1 on the line. */
function stroke(p: vec2, a: vec2, b: vec2, w: number): number {
  const pa = vec2(p - a)
  const ba = vec2(b - a)
  const h = clamp(dot(pa, ba) / dot(ba, ba), 0, 1)
  return smoothstep(w, w * 0.4, length(vec2(pa - ba * h)))
}

function outline(p: vec2, c: vec2, h: vec2, w: number): number {
  const q = vec2(abs(vec2(p - c)) - h)
  const d = length(vec2(max(q, 0))) + min(max(q.x, q.y), 0)
  return smoothstep(w, w * 0.4, abs(d))
}

/** What's drawn on the whiteboard, at a point in metres from its centre: rgb ink, a amount. */
function boardInk(p: vec2): vec4 {
  const blue = vec3(0.12, 0.25, 0.75)
  const red = vec3(0.78, 0.12, 0.12)
  const ink = vec3(0.12, 0.12, 0.14)
  const w = 0.008
  // A heading, as a scribble.
  let a = smoothstep(w, w * 0.4, abs(p.y - 0.4 - 0.018 * sin(p.x * 55) * smoothstep(-0.72, -0.7, p.x) * smoothstep(-0.22, -0.24, p.x)))
  a *= smoothstep(-0.73, -0.71, p.x) * smoothstep(-0.2, -0.22, p.x)
  let col = ink
  // Three boxes joined by arrows.
  const boxes = max(max(outline(p, vec2(-0.5, 0.12), vec2(0.18, 0.09), w), outline(p, vec2(0.05, 0.12), vec2(0.18, 0.09), w)), outline(p, vec2(0.55, -0.2), vec2(0.17, 0.09), w))
  const arrows = max(
    max(stroke(p, vec2(-0.32, 0.12), vec2(-0.13, 0.12), w), stroke(p, vec2(-0.13, 0.12), vec2(-0.17, 0.15), w)),
    max(max(stroke(p, vec2(-0.13, 0.12), vec2(-0.17, 0.09), w), stroke(p, vec2(0.23, 0.12), vec2(0.5, -0.11), w)), stroke(p, vec2(0.5, -0.11), vec2(0.46, -0.1), w)),
  )
  if (max(boxes, arrows) > a) {
    a = max(boxes, arrows)
    col = blue
  }
  // A checklist: ticked boxes and lines.
  let list = 0
  for (const i of range(3)) {
    const y = -0.14 - i * 0.12
    list = max(list, outline(p, vec2(-0.66, y), vec2(0.025, 0.025), w * 0.8))
    list = max(list, stroke(p, vec2(-0.6, y), vec2(-0.6 + 0.3 - i * 0.05, y + 0.006 * sin(p.x * 80)), w * 0.8))
  }
  if (list > a) {
    a = list
    col = ink
  }
  const ticks = max(stroke(p, vec2(-0.68, -0.14), vec2(-0.66, -0.165), w), stroke(p, vec2(-0.66, -0.165), vec2(-0.62, -0.11), w))
  const ticks2 = max(stroke(p, vec2(-0.68, -0.26), vec2(-0.66, -0.285), w), stroke(p, vec2(-0.66, -0.285), vec2(-0.62, -0.23), w))
  const circle = smoothstep(w, w * 0.4, abs(length(vec2(vec2(p - vec2(0.05, 0.12)) * vec2(0.8, 1.3))) - 0.2))
  if (max(max(ticks, ticks2), circle) > a) {
    a = max(max(ticks, ticks2), circle)
    col = red
  }
  return vec4(col, a)
}

/** The pegboard at (u, v) metres from its centre, u to the right as you face it: holes, and tools hung on it. */
function pegboard(u: number, v: number): vec3 {
  const hole = smoothstep(0.009, 0.006, length(vec2(fract(vec2(vec2(u, v) / 0.045)) - 0.5)) * 0.045)
  let col = vec3(mix(vec3(0.62, 0.46, 0.3), vec3(0.2, 0.13, 0.08), hole))
  const steel = vec3(0.62, 0.64, 0.68)
  const wood = vec3(0.6, 0.38, 0.2)
  // A hammer.
  if (abs(u - 0.02) < 0.013 && v > -0.24 && v < 0.12) col = wood
  if (abs(u - 0.02) < 0.06 && abs(v - 0.13) < 0.022) col = steel
  // A wrench, open at both ends.
  const wu = u + 0.33
  if (abs(wu) < 0.011 && abs(v + 0.04) < 0.16) col = steel
  if (length(vec2(wu, v - 0.14)) < 0.032 && length(vec2(wu, v - 0.17)) > 0.018) col = steel
  if (length(vec2(wu, v + 0.22)) < 0.028 && length(vec2(wu, v + 0.25)) > 0.016) col = steel
  // Two screwdrivers, a red and a green.
  for (const i of range(2)) {
    const su = u + 0.16 - i * 0.07
    if (abs(su) < 0.0035 && v > -0.17 && v < 0.02) col = steel
    if (abs(su) < 0.015 && v > 0.02 && v < 0.12) col = i < 0.5 ? vec3(0.75, 0.14, 0.13) : vec3(0.14, 0.5, 0.28)
  }
  // A saw: a tapering blade with teeth, and a red handle.
  const sx = (u - 0.12) / 0.34
  if (sx > 0 && sx < 1 && v < 0.06 && v > -0.08 + sx * 0.06 - smoothstep(0.4, 0.6, abs(fract(u / 0.012) - 0.5)) * 0.008) col = steel
  if (u > 0.44 && u < 0.53 && abs(v) < 0.07 && length(vec2(u - 0.485, v)) > 0.025) col = vec3(0.7, 0.13, 0.12)
  // A sprig of holly in the corner.
  const hu = vec2(u - 0.3, v - 0.24)
  if (length(vec2(hu.x * 0.6 + hu.y * 0.4, hu.y * 1.4 - hu.x * 0.5)) < 0.035) col = vec3(0.12, 0.42, 0.22)
  if (length(vec2(hu.x * 0.6 - hu.y * 0.4 + 0.045, hu.y * 1.4 + hu.x * 0.5)) < 0.035) col = vec3(0.1, 0.36, 0.2)
  for (const i of range(3)) {
    if (length(vec2(hu - vec2(-0.005 + i * 0.014, 0.012 - abs(i - 1) * 0.01))) < 0.009) col = vec3(0.8, 0.1, 0.12)
  }
  return col
}

/** The workbench's parts, ids 41 to 43. */
function benchMaterial(p: vec3, n: vec3, id: number): vec4 {
  // The top: a light, worn oak.
  if (id < 41.1) return vec4(vec3(vec3(0.72, 0.55, 0.36) * (0.88 + 0.18 * noise(vec2(p.x * 3, p.z * 60)))), 0)
  // The cabinet and leg: painted pine green, two drawers with brass knobs.
  if (id < 41.4) {
    const front = n.z < -0.5 ? 1 : 0
    const dy = p.y - 0.435
    const col = (p.x - 1.44) / 0.507
    const cx = fract(col)
    const seam = smoothstep(0.012, 0.004, abs(dy)) + smoothstep(0.012, 0.004, min(cx, 1 - cx)) + smoothstep(0.006, 0.002, abs(abs(dy) - 0.42))
    const knob = length(vec2((cx - 0.5) * 0.507, abs(dy) - 0.21)) < 0.018 ? 1 : 0
    const green = vec3(vec3(0.16, 0.36, 0.26) * (1 - min(seam, 1) * front * 0.5))
    return vec4(vec3(mix(green, vec3(0.85, 0.66, 0.3), knob * front)), 0)
  }
  if (id < 41.6) return vec4(n.z < -0.5 ? pegboard(-(p.x - 2.2), p.y - 1.38) : vec3(0.5, 0.36, 0.24), 0)
  // The lamp's metal, and its bulb, lit while the build runs.
  if (id < 41.9) return vec4(0.22, 0.24, 0.23, 0)
  if (id < 42.1) return vec4(vec3(vec3(1, 0.9, 0.7) * mix(0.06, 1, smoothstep(0.1, 0.9, mood.build))), 1)
  const pr = printer()
  // The printer's red frame, its little screen showing how far the print is.
  if (id < 42.4) {
    const su = -(p.x - PX) - 0.07
    const sv = p.y - 0.96
    if (n.z < -0.5 && abs(su) < 0.06 && abs(sv) < 0.019 && p.y < 1.0) {
      const bar = abs(sv) < 0.006 && (su + 0.05) / 0.1 < pr.w && su > -0.05 ? 1 : 0
      return vec4(vec3(mix(vec3(0.04, 0.12, 0.1), vec3(0.35, 1, 0.55), bar)), 1)
    }
    return vec4(0.7, 0.13, 0.12, 0)
  }
  // The bed: black, a faint grid.
  if (id < 42.6) return vec4(vec3(0.05 + 0.03 * smoothstep(0.3, 0.5, abs(fract(p.x * 40) - 0.5))), 0)
  // The head: grey, its nozzle glowing hot while it prints.
  if (id < 42.9) {
    const nozzle = p.y < PRINT_Y + pr.x + 0.006 && abs(p.x - PX - pr.y) < 0.008 ? 1 : 0
    if (nozzle > 0.5) return vec4(vec3(vec3(1, 0.42, 0.12) * mix(0.1, 1, smoothstep(0.2, 0.8, mood.build))), 1)
    return vec4(0.3, 0.31, 0.33, 0)
  }
  // The print: green, in fine layers.
  const layer = smoothstep(0.25, 0.5, abs(fract(p.y * 220) - 0.5)) * (n.y > 0.5 ? 0 : 1)
  return vec4(vec3(vec3(0.15, 0.55, 0.3) * (1 - layer * 0.25)), 0)
}

/** Albedo (sRGB) and tag: 0 lit, 1 glows, 2 firebox, 3 twinkles, 4 painted wall, 5 candle flame, 6 star, 7 screen, 8 window. */
function material(p: vec3, n: vec3, id: number, aux: number): vec4 {
  if (id < 1.5 && abs(p.x - FX) < 0.43 && p.z < 0.43) return vec4(brick(p.x, p.z, 0.85), 2)
  if (id < 1.5) {
    const plank = floor(p.x / 0.16)
    const ph = hash2(vec2(plank, 1.3))
    const seam = smoothstep(0.035, 0.0, fract(p.x / 0.16)) + smoothstep(0.012, 0.0, abs(fract((p.z + ph * 1.2) / 1.2) - 0.5) - 0.49)
    const grain = noise(vec2(p.x * 40, p.z * 3)) * 0.12
    const wood = mix(vec3(0.5, 0.31, 0.18), vec3(0.62, 0.4, 0.24), ph)
    return vec4(vec3(mix(vec3(wood * (0.94 + grain)), vec3(0.22, 0.13, 0.08), min(seam, 1))), 0)
  }
  if (id < 2.5 && n.x < -0.5 && abs(p.z - 3.05) < 0.5 && abs(p.y - 1.62) < 0.58) {
    const w = vec2(p.z - 3.05, p.y - 1.62)
    const bars = max(smoothstep(0.02, 0.012, abs(w.x)), smoothstep(0.02, 0.012, abs(w.y)))
    const frame = smoothstep(0.44, 0.45, abs(w.x)) + smoothstep(0.52, 0.53, abs(w.y))
    return min(bars + frame, 1) > 0.5 ? vec4(0.94, 0.92, 0.88, 0) : vec4(w.x, w.y, 0, 8)
  }
  if (id < 2.5) {
    const u = abs(n.z) > 0.5 ? p.x : p.z
    const rail = smoothstep(0.925, 0.93, p.y) * smoothstep(0.975, 0.97, p.y)
    const skirt = smoothstep(0.155, 0.15, p.y)
    if (rail + skirt > 0.5) return vec4(vec3(vec3(0.93, 0.89, 0.81) * (1 - 0.12 * smoothstep(0.95, 0.97, p.y) * rail)), 0)
    if (p.y < 0.93) {
      const px = fract(u / 1.0)
      const inner = smoothstep(0.07, 0.08, px) * smoothstep(0.93, 0.92, px) * smoothstep(0.24, 0.25, p.y) * smoothstep(0.82, 0.81, p.y)
      const edge = smoothstep(0.065, 0.085, px) * smoothstep(0.935, 0.915, px) * smoothstep(0.23, 0.255, p.y) * smoothstep(0.83, 0.805, p.y)
      return vec4(vec3(vec3(0.2, 0.36, 0.27) * (1 + (edge - inner) * 0.3)), 0)
    }
    return vec4(0.93 + 0.07 * smoothstep(0.48, 0.52, fract(u / 0.3)), 0, 0, 4)
  }
  if (id < 3.5) return vec4(0.92, 0.9, 0.86, 0)
  if (id < 4.5) return vec4(brick(abs(n.x) > 0.5 ? p.z : p.x, abs(n.y) > 0.5 ? p.z : p.y, 0), 0)
  if (id < 5.5) return vec4(brick(abs(n.x) > 0.5 ? p.z : p.x, abs(n.y) > 0.5 ? p.z : p.y, 0.82), 2)
  if (id < 6.5) return vec4(vec3(vec3(0.42, 0.24, 0.13) * (0.9 + 0.2 * noise(vec2(p.x * 30, p.y * 200 + p.z * 200)))), 0)
  if (id < 7.5) return vec4(vec3(vec3(0.56, 0.53, 0.49) * (0.92 + 0.16 * noise(vec2(p.x * 9, p.z * 9)))), 0)
  if (id < 8.5) {
    const ring = smoothstep(0.7, 0.9, abs(dot(n, normalize(vec3(1, 0.06, 0.13)))))
    const bark = vec3(vec3(0.3, 0.19, 0.11) * (0.75 + 0.5 * noise(vec2(p.x * 60, p.y * 40 + p.z * 40))))
    return vec4(vec3(mix(bark, vec3(0.74, 0.55, 0.34), ring)), 0)
  }
  if (id < 11.5) {
    const s = floor(id) - 9
    const local = vec3(p - vec3(FX + (s - 1) * 0.55, 1.225, 0.53))
    const toe = smoothstep(0.055, 0.065, local.x) * smoothstep(-0.28, -0.29, local.y)
    const heel = smoothstep(-0.03, -0.04, local.x) * smoothstep(-0.29, -0.3, local.y)
    const stripe = smoothstep(0.45, 0.5, abs(fract(local.y / 0.06) - 0.5) * 2)
    if (s < 0.5) return vec4(vec3(mix(C_RED, vec3(0.96), max(toe, heel))), 0)
    if (s < 1.5) return vec4(vec3(mix(C_GREEN, C_RED, max(toe, heel))), 0)
    return vec4(vec3(mix(C_CREAM, C_RED, max(max(toe, heel), stripe * smoothstep(-0.27, -0.25, local.y)))), 0)
  }
  if (id < 12.5) return vec4(0.97, 0.96, 0.94, 0)
  if (id < 13.99) {
    const tp = vec3(p - vec3(TX, 0, TZ))
    const needles = noise(vec2(atan(tp.z, tp.x) * 22, p.y * 46))
    const tier = TIERS.at(floor((id - 13) * 5 + 0.5))
    const low = smoothstep(0.3, 0.0, (p.y - tier.x) / tier.z)
    return vec4(vec3(vec3(mix(vec3(0.1, 0.33, 0.19), vec3(0.22, 0.54, 0.31), needles)) * (1 - low * 0.35)), 0)
  }
  if (id < 15.5) {
    const band = smoothstep(0.205, 0.21, p.y) * smoothstep(0.235, 0.23, p.y)
    return vec4(vec3(mix(vec3(0.72, 0.14, 0.11), C_GOLD, band)), 0)
  }
  if (id < 16.99) {
    const base = aux < 0.3 ? C_RED : aux < 0.55 ? C_GOLD : aux < 0.8 ? vec3(0.16, 0.36, 0.82) : vec3(0.78, 0.8, 0.84)
    const glint = smoothstep(0.86, 0.95, dot(n, normalize(vec3(-0.45, 0.65, 0.6))))
    return vec4(vec3(mix(base, vec3(1), glint * 0.85)), 0)
  }
  if (id < 17.99) return vec4(bulbColor(aux), 3)
  if (id < 18.5) return vec4(1, 0.8, 0.32, 6)
  if (id < 21.99) {
    const i = floor(id) - 19
    const g = GIFT_AT.at(i)
    const q = rotY(vec3(p - vec3(g.x, GIFT_HALF.at(i).y, g.y)), -g.z)
    const ribbon = max(smoothstep(0.03, 0.022, abs(q.x)), smoothstep(0.03, 0.022, abs(q.z)))
    const wrap = i < 0.5 ? vec3(0.76, 0.13, 0.15) : i < 1.5 ? vec3(0.14, 0.5, 0.3) : vec3(0.2, 0.42, 0.78)
    const tie = i > 0.5 && i < 1.5 ? vec3(0.8, 0.14, 0.15) : C_GOLD
    return vec4(vec3(mix(wrap, tie, ribbon)), 0)
  }
  if (id < 22.5) {
    const r = length(vec2((p.x - FX) / 0.95, (p.z - 1.45) / 0.42))
    const ring = smoothstep(0.8, 0.81, r) * smoothstep(0.88, 0.87, r) + smoothstep(0.58, 0.59, r) * smoothstep(0.62, 0.61, r)
    return vec4(vec3(mix(vec3(0.55, 0.13, 0.13), C_GOLD, ring)), 0)
  }
  if (id < 23.99) {
    const tuft = noise(vec2(p.x * 70 + p.z * 50, p.y * 70))
    const berry = smoothstep(0.82, 0.86, noise(vec2(p.x * 34, p.y * 34))) * (id > 23.25 ? 1 : 0)
    return vec4(vec3(mix(vec3(mix(vec3(0.09, 0.3, 0.17), vec3(0.2, 0.5, 0.29), tuft)), vec3(0.85, 0.1, 0.12), berry)), 0)
  }
  if (id < 24.5) return vec4(0.96, 0.93, 0.85, 0)
  if (id < 25.5) return vec4(1, 0.78, 0.4, 5)
  if (id < 26.99) return vec4(bulbColor(aux), 3)
  if (id < 27.5) return vec4(0.82, 0.08, 0.1, 0)
  if (id < 28.99) return vec4(bulbColor(aux), 3)
  if (id < 30.5) {
    const s = rotY(vec3(p - SOFA), -SOFA_TURN)
    const weave = 0.94 + 0.06 * noise(vec2(s.x * 140, (s.y + s.z) * 140))
    return vec4(vec3(vec3(0.13, 0.34, 0.37) * weave), 0)
  }
  if (id < 31.5) {
    // A tartan blanket on the seat.
    const s = rotY(vec3(p - SOFA), -SOFA_TURN)
    const a = smoothstep(0.3, 0.32, abs(fract(s.x * 6) - 0.5))
    const b = smoothstep(0.3, 0.32, abs(fract(s.z * 6) - 0.5))
    const thin = smoothstep(0.46, 0.48, abs(fract(s.x * 6 + 0.25) - 0.5)) + smoothstep(0.46, 0.48, abs(fract(s.z * 6 + 0.25) - 0.5))
    const tartan = vec3(mix(vec3(0.62, 0.1, 0.11), vec3(0.1, 0.3, 0.18), (a + b) * 0.5))
    return vec4(vec3(mix(tartan, vec3(0.9, 0.78, 0.4), min(thin, 1) * 0.7)), 0)
  }
  if (id < 32.99) {
    const s = rotY(vec3(p - SOFA), -SOFA_TURN)
    return vec4(vec3(vec3(id > 32.25 ? 0.32 : 0.45, id > 32.25 ? 0.19 : 0.28, id > 32.25 ? 0.1 : 0.16) * (0.85 + 0.25 * noise(vec2(s.x * 50, s.z * 8 + s.y * 8)))), 0)
  }
  if (id < 33.5) {
    const band = smoothstep(0.025, 0.03, abs(fract(p.y * 8) - 0.5))
    return vec4(n.y > 0.5 ? vec3(0.28, 0.15, 0.09) : vec3(mix(vec3(0.95, 0.95, 0.93), vec3(0.8, 0.12, 0.12), band)), 0)
  }
  if (id < 34.5) return vec4(vec3(vec3(0.6, 0.44, 0.29) * (0.88 + 0.2 * noise(vec2(p.z * 6, p.x * 70 + p.y * 70)))), 0)
  if (id < 35.5) return vec4(0.06, 0.06, 0.07, 0)
  if (id < 36.5) {
    const u = (p.z - 4.3) / 0.4
    const v = (p.y - 1.13) / 0.24
    const inside = abs(u) < 0.94 && abs(v) < 0.9 ? 1 : 0
    return inside > 0.5 ? vec4(u, v, 0, 7) : vec4(0.05, 0.05, 0.06, 0)
  }
  if (id < 37.5) return vec4(0.16, 0.16, 0.18, 0)
  if (id < 38.5) return vec4(0.22, 0.2, 0.22, 0)
  if (id > 40.75) return benchMaterial(p, n, id)
  // The PC tower: charcoal, its front a mesh with a power light and a light
  // strip that drifts between Christmas red and green.
  if (id > 39.75) {
    if (id < 40.25) return vec4(0.2, 0.2, 0.22, 0)
    const fz = p.z - 4.87
    const fy = p.y - 0.98
    const led = length(vec2(fz, fy - 0.17))
    if (led < 0.009) return vec4(0.35, 0.75, 1, 1)
    if (abs(fz + 0.072) < 0.005 && abs(fy) < 0.19) {
      const k = 0.5 + 0.5 * sin(time * 0.7 + fy * 9)
      return vec4(vec3(mix(vec3(1, 0.18, 0.15), vec3(0.2, 1, 0.4), k)), 1)
    }
    const slot = smoothstep(0.3, 0.1, abs(fract(fy * 32) - 0.5)) * (abs(fz) < 0.05 && abs(fy + 0.02) < 0.13 ? 1 : 0)
    const bezel = abs(fz) > 0.08 || abs(fy) > 0.205 ? 1 : 0
    return vec4(vec3(mix(vec3(vec3(0.26, 0.26, 0.29) * (1 - slot * 0.6)), vec3(0.36, 0.36, 0.4), bezel)), 0)
  }
  // The whiteboard: an aluminium frame round white, with a plan drawn on it.
  const bp = vec2(-(p.z - 2.1), p.y - 1.45)
  const frame = abs(bp.x) > 0.85 || abs(bp.y) > 0.51 || n.x < 0.5 ? 1 : 0
  if (frame > 0.5) return vec4(0.72, 0.74, 0.77, 0)
  const ink = boardInk(bp)
  return vec4(vec3(mix(vec3(0.97, 0.97, 0.96), vec3(ink.rgb), ink.w)), 0)
}

/** The view through the window at (x, y) metres from its centre: a snowy night or a pale winter day, with snow falling. */
function outside(x: number, y: number, k: number): vec3 {
  const sky = vec3(mix(lin(vec3(mix(vec3(0.78, 0.84, 0.9), vec3(0.95, 0.96, 0.97), y + 0.5))), vec3(mix(vec3(0.01, 0.015, 0.04), vec3(0.03, 0.04, 0.09), y + 0.5)), k))
  const ground = smoothstep(-0.3, -0.33, y + 0.04 * sin(x * 9))
  let col = vec3(mix(sky, vec3(mix(vec3(0.85), vec3(0.06, 0.07, 0.11), k)), ground))
  let snow = 0
  for (const i of range(2)) {
    const s = vec2(x * (14 + i * 9), y * (14 + i * 9) + time * (0.5 + i * 0.3))
    const cell = vec2(floor(s))
    const jitter = vec2(hash2(cell), hash2(vec2(cell + 7.1)))
    const f = vec2(fract(s) - jitter * 0.8 - 0.1 + vec2(0.08 * sin(time * 0.6 + cell.y), 0))
    snow = max(snow, smoothstep(0.09, 0.03, length(f)) * step(0.55, hash2(vec2(cell + 3.3))))
  }
  return vec3(col + vec3(1) * snow * mix(0.8, 0.5, k))
}

/** The code rain on the monitor at screen point (u, v), each -1 to 1. */
function codeRain(u: number, v: number, tint: vec3): vec3 {
  const col = floor((u + 0.94) / 1.88 * 46)
  const row = floor((v + 0.9) / 1.8 * 28)
  const speed = 5 + 7 * hash2(vec2(col, 1.7))
  const head = 28 - mod(time * speed + hash2(vec2(col, 9.3)) * 60, 48)
  const d = row - head
  const trail = d >= 0 && d < 16 ? exp(-d * 0.22) : 0
  const cell = vec2(fract((u + 0.94) / 1.88 * 46), fract((v + 0.9) / 1.8 * 28))
  const glyph = floor(time * 0.6 + hash2(vec2(col, row)) * 7)
  const bit = vec2(floor(cell.x * 5), floor(cell.y * 7))
  const on = hash2(vec2(bit.x + glyph * 13.1 + col * 0.37, bit.y + row * 7.3)) > 0.48 && cell.x > 0.12 && cell.x < 0.88 && cell.y > 0.1 && cell.y < 0.9 ? 1 : 0
  const lead = d >= 0 && d < 1 ? 1 : 0
  return vec3(vec3(mix(tint, vec3(0.85, 1, 0.9), lead * 0.7)) * (on * trail * (1 + lead)) + vec3(tint * 0.03))
}

// ---------------------------------------------------------------- each frame

/** x: distance, y: material id + extra, zw: packed normal; from the moving camera. */
const hit = buffer({ scale: 0.6, float: 32, filter: 'nearest' }, p => trace(vec3(cam.at(vec2(0, 0)).xyz), camRay(p.uv)))

/** 1 at night, 0 by day, eased. The SVG underneath paints its wall dark or light. */
const night: Buffer = buffer({ size: [1, 1], float: 16 }, p => {
  const wall = scene.sample(vec2(0.5, 0.5))
  const target = dot(vec3(wall.rgb), vec3(0.3, 0.59, 0.11)) > 0.45 ? 0 : 1
  const prev = night.at(vec2(0, 0)).x
  return vec4(mix(prev, target, first ? 1 : clamp(dt * 2.5, 0, 1)), 0, 0, 1)
})

function flames(eye: vec3, rd: vec3, size: number): vec4 {
  const hp = vec3(eye + rd * ((FLAME_Z - eye.z) / rd.z))
  const u = (hp.x - FX) / (0.34 * (0.7 + 0.3 * size))
  const v = (hp.y - 0.1) / (0.58 * size)
  const n1 = noise(vec2(u * 2.1, v * 2.4 - time * 1.1))
  const n2 = noise(vec2(u * 4.3 + 3.1, v * 4.6 - time * 1.2))
  const body = 1 - v * 1.05 - abs(u) * (0.85 + v * 0.9) + n1 * 0.5 + n2 * 0.22 - 0.22
  const f = clamp(body * 2.0, 0, 1) * smoothstep(-0.05, 0.05, v)
  const col = mix(mix(vec3(0.9, 0.16, 0.03), vec3(1, 0.5, 0.08), smoothstep(0.05, 0.45, f)), vec3(1, 0.93, 0.6), smoothstep(0.55, 0.95, f))
  const a = smoothstep(0.0, 0.18, f)
  return vec4(vec3(col * a * 3.2), a)
}

/** The lit room in linear light, before tone mapping. */
const shade = buffer({ scale: 0.6, float: 16 }, p => {
  const h = hit.at(p.cell)
  const eye = vec3(cam.at(vec2(0, 0)).xyz)
  const rd = camRay(p.uv)
  const pos = vec3(eye + rd * h.x)
  const n = unpackNormal(vec2(h.z, h.w))
  const id = h.y
  const mat = material(pos, n, id, fract(id))
  const tag = mat.w
  const k = night.at(vec2(0, 0)).x

  const flicker = 1 + 0.07 * sin(time * 2.3) + 0.05 * sin(time * 3.7 + 1.3) + 0.03 * sin(time * 5.1 + 0.4)
  const fireSize = mix(0.55, 1.1, mood.work)
  const fireCol = vec3(vec3(1, 0.48, 0.18) * mix(1.5, 4.0, k) * mix(0.5, 1.15, mood.work) * flicker)
  const skyCol = vec3(mix(vec3(0.66, 0.64, 0.62), vec3(0.13, 0.11, 0.13), k))
  const keyCol = vec3(mix(vec3(1, 0.9, 0.78) * 0.8, vec3(0.05, 0.06, 0.1), k))
  const wallCol = lin(vec3(mix(vec3(0.93, 0.86, 0.73), vec3(0.42, 0.13, 0.12), k)))
  const screenOn = smoothstep(0.1, 0.9, max(mood.work, mood.wait))
  const tint = vec3(mix(vec3(0.25, 1, 0.45), vec3(1, 0.7, 0.2), mood.wait))

  const albedo = vec3(tag > 6.5 ? vec3(0) : tag > 3.5 && tag < 4.5 ? vec3(wallCol * mat.x) : lin(vec3(mat.rgb)))
  const g = lightAt(pos, n)

  const toFire = vec3(FIRE - pos)
  const fd = length(toFire)
  const fireLight = (max(dot(n, vec3(toFire / fd)), 0) * g.x) / (1 + fd * fd * 0.9) + (g.z * 0.035) / (1 + fd * fd)
  const sky = (0.62 + 0.22 * n.y + 0.16 * abs(n.z)) * g.z
  const key = max(dot(n, SUN), 0) * g.y

  // The small lights: the tree's own, the candles in plan mode, the monitor's glow.
  const onTree = id > 12.99 && id < 17.99 ? 1 : 0
  const td = length(vec3(pos - vec3(TX, 1.2, TZ + 0.3)))
  let small = vec3(vec3(1, 0.72, 0.42) * (onTree * 0.3 + (1 - onTree) * (0.05 / (1 + td * td * 1.5))))
  const cx = pos.x < FX ? FX - 0.84 : FX + 0.84
  const toCandle = vec3(vec3(cx, 1.515, 0.3) - pos)
  const cd = length(toCandle)
  small = vec3(small + vec3(1, 0.62, 0.28) * mood.plan * (0.025 / (cd * cd + 0.01)) * (0.35 + 0.65 * max(dot(n, vec3(toCandle / cd)), 0)))
  const toScreen = vec3(vec3(4.39, 1.13, 4.3) - pos)
  const sd = length(toScreen)
  small = vec3(small + tint * screenOn * 0.05 * smoothstep(4.4, 4.2, pos.x) * max(dot(n, vec3(toScreen / sd)), 0) / (sd * sd + 0.05))
  const lampOn = smoothstep(0.1, 0.9, mood.build)
  const toLamp = vec3(LAMP - pos)
  const ld = length(toLamp)
  const below = smoothstep(0.15, 0.7, toLamp.y / ld)
  small = vec3(small + vec3(1, 0.84, 0.6) * lampOn * 0.09 * below * max(dot(n, vec3(toLamp / ld)), 0) / (ld * ld + 0.02))
  const ember = smoothstep(0.32, 0.0, length(vec2((pos.x - FX) * 0.75, (pos.z - 0.27) * 1.6))) * smoothstep(0.22, 0.04, pos.y)
  small = vec3(small + vec3(1, 0.32, 0.06) * ember * (id > 7.9 && id < 8.5 ? 1.6 : 0.8))

  const shiny = id > 15.9 && id < 16.99 ? 1 : id > 18.9 && id < 21.99 ? 0.25 : 0
  const half = normalize(vec3(vec3(toFire / fd) - rd))
  const shine = (shiny * pow(max(dot(n, half), 0), 40) * 4 * g.x) / (1 + fd * fd * 0.4)

  let col = vec3(albedo * (skyCol * sky + fireCol * fireLight + keyCol * key + small * mix(0.55, 1, k)) + fireCol * shine)

  if (tag > 0.5 && tag < 1.5) col = vec3(albedo * 2.4)
  if (tag > 2.5 && tag < 3.5) col = vec3(albedo * (1.5 + 0.9 * sin(time * 1.1 + fract(id) * 40)))
  if (tag > 4.5 && tag < 5.5) col = vec3(mix(vec3(0.03, 0.025, 0.02), vec3(albedo * 2.6 * (0.92 + 0.08 * flicker)), mood.plan))
  const pulse = mood.wait * (0.55 + 0.45 * sin(time * 2.4))
  if (tag > 5.5 && tag < 6.5) col = vec3(albedo * (2.0 + 2.2 * pulse))
  if (tag > 6.5 && tag < 7.5) col = vec3(mix(vec3(0.004, 0.006, 0.01), codeRain(mat.x, mat.y, tint) * 1.6, screenOn))
  if (tag > 7.5) col = outside(mat.x, mat.y, k)
  if (tag > 1.5 && tag < 2.5) {
    const fl = flames(eye, rd, fireSize)
    col = vec3(col * (1 - fl.w) + fl.rgb)
  }
  return vec4(col, 1)
})

// ---------------------------------------------------------------- antialiasing
//
// The room is traced with one ray a texel, so every edge of a shape is a
// staircase. This pass smooths them the way FXAA does: where the brightness
// around a texel jumps, it finds which way the edge runs from the four
// diagonal neighbours and blends along it; flat areas pass through untouched.
// It runs as the picture is drawn, at the window's own sharpness, and costs
// nine reads of the lit room a pixel and no extra rays.

/** Brightness as it will show, after the tone curve, so edges are judged as seen. */
function luma(c: vec3): number {
  return dot(vec3(1 - exp(-c * 1.3)), vec3(0.299, 0.587, 0.114))
}

function lit(uv: vec2): vec3 {
  return vec3(shade.sample(uv).rgb)
}

/** The lit room at a point of the window with its edges smoothed, in linear light. */
function soft(uv: vec2): vec3 {
  const texel = vec2(1 / shade.size)
  const m = lit(uv)
  const lM = luma(m)
  const lNW = luma(lit(vec2(uv + vec2(-1, -1) * texel)))
  const lNE = luma(lit(vec2(uv + vec2(1, -1) * texel)))
  const lSW = luma(lit(vec2(uv + vec2(-1, 1) * texel)))
  const lSE = luma(lit(vec2(uv + vec2(1, 1) * texel)))
  const low = min(lM, min(min(lNW, lNE), min(lSW, lSE)))
  const high = max(lM, max(max(lNW, lNE), max(lSW, lSE)))
  const flat = high - low < max(0.02, high * 0.1) ? 1 : 0

  const along = vec2(lSW + lSE - lNW - lNE, lNW + lSW - lNE - lSE)
  const reduce = max((lNW + lNE + lSW + lSE) * 0.03125, 0.0078125)
  const reach = 1 / (min(abs(along.x), abs(along.y)) + reduce)
  const dir = vec2(clamp(vec2(along * reach), -8, 8) * texel)
  const near = vec3((lit(vec2(uv - dir * (1 / 6))) + lit(vec2(uv + dir * (1 / 6)))) * 0.5)
  const far = vec3(near * 0.5 + (lit(vec2(uv - dir * 0.5)) + lit(vec2(uv + dir * 0.5))) * 0.25)
  const lFar = luma(far)
  const blended = vec3(lFar < low || lFar > high ? near : far)
  return vec3(mix(blended, m, flat))
}

export default shader({
  fps: 30,
  passes: [
    fireGrid,
    grid,
    walk,
    cam,
    hit,
    night,
    shade,
    picture(p => {
      let col = soft(p.uv)
      const k = night.at(vec2(0, 0)).x
      const flicker = 1 + 0.07 * sin(time * 2.3) + 0.05 * sin(time * 3.7 + 1.3)
      const fireCol = vec3(vec3(1, 0.48, 0.18) * mix(1.5, 4.0, k) * mix(0.5, 1.15, mood.work) * flicker)

      // Soft blooms: round the fire, the star while it waits on you, the monitor.
      const fw = toWindow(FIRE)
      const fo = vec2((p.uv - vec2(fw.x, fw.y)) * size)
      col = vec3(col + fireCol * exp(-dot(fo, fo) / (150 * 150)) * mix(0.02, 0.06, k) * step(0, fw.z))
      const sw = toWindow(vec3(TX, 2.42, TZ + 0.05))
      const so = vec2((p.uv - vec2(sw.x, sw.y)) * size)
      const pulse = mood.wait * (0.55 + 0.45 * sin(time * 2.4))
      col = vec3(col + vec3(1, 0.82, 0.4) * pulse * exp(-dot(so, so) / (70 * 70)) * 0.6 * step(0, sw.z))
      const mw = toWindow(vec3(4.39, 1.13, 4.3))
      const mo = vec2((p.uv - vec2(mw.x, mw.y)) * size)
      const tint = vec3(mix(vec3(0.25, 1, 0.45), vec3(1, 0.7, 0.2), mood.wait))
      col = vec3(col + tint * smoothstep(0.1, 0.9, max(mood.work, mood.wait)) * exp(-dot(mo, mo) / (420 * 420)) * 0.05 * step(0, mw.z))

      const lw = toWindow(LAMP)
      const lo = vec2((p.uv - vec2(lw.x, lw.y)) * size)
      col = vec3(col + vec3(1, 0.82, 0.55) * smoothstep(0.1, 0.9, mood.build) * exp(-dot(lo, lo) / (110 * 110)) * 0.12 * step(0, lw.z))

      col = vec3(1 - exp(-col * mix(1.15, 1.5, k)))
      // It opens on the flat drawing beneath, then fades into the room.
      const shown = smoothstep(START_SECONDS * 0.45, START_SECONDS, walk.at(vec2(2, 0)).y)
      return vec4(vec3(mix(vec3(scene.sample(p.uv).rgb), vec3(pow(col, vec3(1 / 2.2))), shown)), 1)
    }),
  ],
})
