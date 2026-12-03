import type { EngineInterface, Register, ThemeSetArgs, ThemeSound, ThemeStyle } from 'claude-code'

import { makeColors } from './make-colors.js'
import { viewOf } from './pixels'
import type { Mood } from './pixels'
import { registerTerminal } from './terminal'

// Gingerbread and cream by day, a firelit living room by night.
const { theme, problems } = makeColors({
  label: 'Cozy Christmas',
  roles: {
    accent: '#2f6d52', // pine
    danger: '#b3262f', // cranberry
    success: '#6a8f2e', // holly leaf
    warning: '#b07d1a', // candle gold
    pro: '#7a4d8c', // sugared plum
  },
  light: {
    gray: {
      anchors: {
        'surface-0': '#efe6d8',
        'surface-1': '#f5eee3',
        'surface-2': '#fbf7f0',
        'text-primary': '#2a1f1a',
        'text-secondary': '#52423a',
        'text-muted': '#6b5a4f',
      },
    },
  },
  dark: {
    gray: {
      anchors: {
        'surface-0': '#1b1613',
        'surface-1': '#231d19',
        'surface-2': '#2b241f',
        'surface-3': '#322a24',
        'text-primary': '#f4eadc',
        'text-secondary': '#d6c8b5',
        'text-muted': '#b0a18d',
      },
    },
  },
})

// The fireside scene: a stylized, softly shaded living room. A brick fireplace
// with a crackling fire and three hanging stockings sits in the left corner, a
// decorated tree with presents in the right, and string lights run along the top.
// Each group is pinned to its own corner, so it stays in view on any screen.

let seed = 1225
const rand = (): number => {
  seed = (seed * 16807) % 2147483647
  return (seed - 1) / 2147483646
}
const between = (lo: number, hi: number): number => lo + rand() * (hi - lo)
const n = (v: number): string => v.toFixed(1)
const timing = (lo: number, hi: number): string => {
  const t = between(lo, hi)
  return `animation-duration:${n(t)}s;animation-delay:-${n(between(0, t))}s`
}

/** A point on a quadratic curve. */
const quad = (p0: number[], p1: number[], p2: number[], t: number): [number, number] => {
  const u = 1 - t
  return [
    u * u * p0[0]! + 2 * u * t * p1[0]! + t * t * p2[0]!,
    u * u * p0[1]! + 2 * u * t * p1[1]! + t * t * p2[1]!,
  ]
}

const BULB = ['#ff5a4e', '#ffd166', '#5ec8ff', '#7ee081', '#ff8ad8', '#ffd166']

// ---------------------------------------------------------------- the room

const planks = Array.from({ length: 27 }, (_, i) => {
  const x = -800 + i * 120
  return `<line class="plank" x1="${x}" y1="730" x2="${n(800 + (x - 800) * 1.9)}" y2="1000"/>`
}).join('')

const panels = Array.from({ length: 12 }, (_, i) =>
  `<rect class="panel" x="${-400 + i * 200 + 20}" y="580" width="160" height="118" rx="4"/>`,
).join('')

const ROOM = `<svg width="100%" height="100%" viewBox="0 0 1600 900" preserveAspectRatio="xMidYMax slice">
<rect x="-400" y="-400" width="2400" height="1130" fill="url(#wallG)"/>
<rect x="-400" y="-400" width="2400" height="960" fill="url(#stripes)"/>
<rect class="wain" x="-400" y="560" width="2400" height="170"/>
${panels}
<rect class="rail" x="-400" y="550" width="2400" height="12"/>
<rect class="rail" x="-400" y="712" width="2400" height="20"/>
<rect x="-400" y="730" width="2400" height="300" fill="url(#floorG)"/>
${planks}
<rect x="-400" y="730" width="2400" height="40" fill="url(#floorShade)"/>
</svg>`

// ---------------------------------------------------------------- string lights

const swoops = [0, 1, 2, 3].map(i => [[i * 400, 18], [i * 400 + 200, 112], [i * 400 + 400, 18]])

const LIGHTS = `<svg x="0" y="0" width="100%" height="16%" viewBox="0 0 1600 150" preserveAspectRatio="xMidYMin slice" overflow="visible">
<path class="wire" d="M0 18 ${swoops.map(([, c, e]) => `Q${c![0]} ${c![1]} ${e![0]} ${e![1]}`).join(' ')}"/>
${swoops
  .flatMap(([a, c, e], s) =>
    [0.14, 0.32, 0.5, 0.68, 0.86].map((t, j) => {
      const [x, y] = quad(a!, c!, e!, t)
      const color = BULB[(s * 5 + j) % BULB.length]!
      return (
        `<g class="twinkle" style="${timing(5, 8)}">` +
        `<circle class="bulbGlow" cx="${n(x)}" cy="${n(y + 12)}" r="16" fill="${color}"/>` +
        `<rect x="${n(x - 3)}" y="${n(y - 2)}" width="6" height="6" rx="1" fill="#3b3b3b"/>` +
        `<ellipse cx="${n(x)}" cy="${n(y + 11)}" rx="5" ry="8" fill="${color}"/>` +
        `<ellipse cx="${n(x - 1.6)}" cy="${n(y + 8)}" rx="1.4" ry="3" fill="#ffffff" opacity=".6"/>` +
        `</g>`
      )
    }),
  )
  .join('')}
</svg>`

// ---------------------------------------------------------------- the fireplace

const flame = (cx: number, base: number, w: number, h: number, fill: string, t: [number, number]): string =>
  `<path class="flick" style="${timing(t[0], t[1])}" fill="${fill}" d="M${n(cx)} ${n(base - h)} ` +
  `C${n(cx + w * 0.25)} ${n(base - h * 0.62)} ${n(cx + w)} ${n(base - h * 0.48)} ${n(cx + w * 0.62)} ${n(base)} ` +
  `Q${n(cx)} ${n(base + w * 0.35)} ${n(cx - w * 0.62)} ${n(base)} ` +
  `C${n(cx - w)} ${n(base - h * 0.45)} ${n(cx - w * 0.15)} ${n(base - h * 0.55)} ${n(cx)} ${n(base - h)}Z"/>`

const fire = [
  flame(290, 666, 46, 150, 'url(#flameOuter)', [1.6, 2.4]),
  flame(392, 666, 44, 140, 'url(#flameOuter)', [1.7, 2.5]),
  flame(340, 668, 62, 200, 'url(#flameOuter)', [1.8, 2.6]),
  flame(300, 668, 32, 110, 'url(#flameMid)', [1.4, 2.2]),
  flame(382, 668, 30, 100, 'url(#flameMid)', [1.5, 2.2]),
  flame(340, 670, 42, 150, 'url(#flameMid)', [1.6, 2.4]),
  flame(340, 672, 24, 88, 'url(#flameCore)', [1.4, 2]),
].join('')

const stocking = (x: number, leg: string, patch: string, motif: string): string =>
  `<g transform="translate(${x} 270) scale(.92)"><g class="swing" style="${timing(5, 7)}">` +
  `<path d="M-22 22 V92 Q-22 124 8 126 H40 Q62 124 60 104 Q58 88 36 88 H24 V22Z" fill="${leg}"/>` +
  `<path d="M-22 22 V92 Q-22 110 -10 118 V22Z" fill="#ffffff" opacity=".16"/>` +
  `<path d="M30 88 H36 Q58 88 60 104 Q62 124 40 126 H30 Q42 106 30 88Z" fill="${patch}"/>` +
  `<path d="M-22 96 Q-22 124 8 126 L10 108 Q-8 106 -22 96Z" fill="${patch}"/>` +
  motif +
  `<rect x="-28" y="0" width="58" height="28" rx="9" fill="url(#cuffG)"/>` +
  `<rect x="-28" y="20" width="58" height="8" rx="4" fill="#000000" opacity=".08"/>` +
  `<path d="M1 -10 Q1 -2 1 2" stroke="#d9b26a" stroke-width="3" fill="none" stroke-linecap="round"/>` +
  `</g></g>`

const snowflake = (cx: number, cy: number): string =>
  `<g stroke="#ffffff" stroke-width="2.4" stroke-linecap="round" opacity=".85">` +
  [0, 60, 120].map(a => `<line x1="${cx}" y1="${cy - 9}" x2="${cx}" y2="${cy + 9}" transform="rotate(${a} ${cx} ${cy})"/>`).join('') +
  `</g>`

const stars = (cx: number, cy: number): string =>
  `<polygon fill="#ffd166" points="${[0, 1, 2, 3, 4, 5, 6, 7, 8, 9]
    .map(i => {
      const a = (Math.PI / 5) * i - Math.PI / 2
      const r = i % 2 === 0 ? 10 : 4.2
      return `${n(cx + r * Math.cos(a))},${n(cy + r * Math.sin(a))}`
    })
    .join(' ')}"/>`

const wreathBerries = [200, 230, 260, 300, 330, 20, 60, 100, 140]
  .map(d => {
    const a = (d * Math.PI) / 180
    return `<circle cx="${n(340 + 62 * Math.cos(a))}" cy="${n(130 + 62 * Math.sin(a))}" r="5" fill="#d7263d"/>`
  })
  .join('')

const swagBulbs = [140, 275, 405, 540]
  .map((x, i) =>
    `<g class="twinkle" style="${timing(4, 7)}"><circle class="bulbGlow" cx="${x}" cy="288" r="12" fill="${BULB[i]}"/>` +
    `<circle cx="${x}" cy="288" r="4.5" fill="${BULB[i]}"/></g>`,
  )
  .join('')

const candle = (x: number): string =>
  `<rect x="${x - 8}" y="186" width="16" height="42" rx="3" fill="url(#candleG)"/>` +
  `<ellipse cx="${x}" cy="186" rx="8" ry="3" fill="#fff8ea"/>` +
  `<line x1="${x}" y1="186" x2="${x}" y2="179" stroke="#3a2a20" stroke-width="1.6"/>` +
  `<g class="glowWrap"><circle cx="${x}" cy="168" r="26" fill="url(#glowG)"/></g>` +
  flame(x, 180, 7, 24, 'url(#flameMid)', [1.6, 2.4])

const FIREPLACE = `<svg x="0" y="22%" width="48%" height="78%" viewBox="0 0 700 820" preserveAspectRatio="xMinYMax meet" overflow="visible">
<g class="glowWrap"><circle class="glow" cx="340" cy="590" r="560" fill="url(#glowG)"/></g>
<ellipse cx="350" cy="790" rx="320" ry="30" fill="#000000" opacity=".18"/>
<ellipse cx="350" cy="786" rx="300" ry="26" fill="#8c2f2f"/>
<ellipse cx="350" cy="786" rx="276" ry="20" fill="none" stroke="#e0b866" stroke-width="3" stroke-dasharray="10 8"/>
<circle cx="340" cy="130" r="62" fill="none" stroke="#1f5a3a" stroke-width="28"/>
<circle cx="340" cy="130" r="62" fill="none" stroke="#3f8f5e" stroke-width="12" stroke-dasharray="5 9"/>
<circle cx="340" cy="130" r="74" fill="none" stroke="#164a2f" stroke-width="5" stroke-dasharray="3 7"/>
${wreathBerries}
<path d="M340 196 L310 180 L312 212Z M340 196 L370 180 L368 212Z" fill="#c1272d"/>
<path d="M336 198 L322 236 L334 232 Z M344 198 L358 236 L346 232Z" fill="#a01f25"/>
<circle cx="340" cy="196" r="8" fill="#d7263d"/>
<polygon points="580,268 606,254 606,692 580,700" fill="#5a2618"/>
<rect x="90" y="268" width="490" height="432" fill="url(#bricks)"/>
<rect x="90" y="268" width="490" height="432" fill="url(#brickShade)"/>
<path d="M200 700 V430 Q200 380 250 380 H430 Q480 380 480 430 V700Z" fill="#3a1d14"/>
<path d="M214 700 V436 Q214 394 256 394 H424 Q466 394 466 436 V700Z" fill="url(#fireboxG)"/>
<g class="emberWrap" style="${timing(2.6, 3.6)}"><ellipse cx="340" cy="684" rx="118" ry="14" fill="#ff7a1a"/></g>
<g transform="rotate(-7 340 668)"><rect x="248" y="654" width="186" height="26" rx="13" fill="url(#logG)"/><ellipse cx="434" cy="667" rx="9" ry="13" fill="#d39a62"/><ellipse cx="434" cy="667" rx="4" ry="6" fill="#b37a46"/></g>
<g transform="rotate(8 340 672)"><rect x="244" y="660" width="190" height="24" rx="12" fill="url(#logG)"/><ellipse cx="244" cy="672" rx="8" ry="12" fill="#d39a62"/><ellipse cx="244" cy="672" rx="3.5" ry="5.5" fill="#b37a46"/></g>
${fire}
<polygon points="60,240 80,224 632,224 612,240" fill="#8a5634"/>
<rect x="60" y="240" width="552" height="30" fill="url(#woodG)"/>
<polygon points="612,240 632,224 632,254 612,270" fill="#3e2212"/>
<rect x="60" y="268" width="552" height="8" fill="#000000" opacity=".18"/>
${candle(112)}${candle(574)}
<path d="M70 270 Q140 304 210 270 Q275 304 340 270 Q405 304 470 270 Q540 304 610 270" fill="none" stroke="#1f5a3a" stroke-width="16" stroke-linecap="round"/>
<path d="M70 270 Q140 304 210 270 Q275 304 340 270 Q405 304 470 270 Q540 304 610 270" fill="none" stroke="#3f8f5e" stroke-width="7" stroke-linecap="round" stroke-dasharray="2 9"/>
${swagBulbs}
${stocking(150, 'url(#stockRed)', '#f4ead8', snowflake(18, 58))}
${stocking(340, 'url(#stockGreen)', '#c1272d', stars(18, 58))}
${stocking(530, 'url(#stockCream)', '#c1272d', `<path d="M-22 44 H24 M-22 64 H24" stroke="#c1272d" stroke-width="6"/>`)}
<polygon points="40,712 640,712 662,698 62,698" fill="#a59a8e"/>
<rect x="40" y="712" width="600" height="22" fill="#7a6f64"/>
<polygon points="640,712 662,698 662,720 640,734" fill="#5c534a"/>
</svg>`

// ---------------------------------------------------------------- the tree

const tier = (top: number, bottom: number, hw: number): string => {
  const cx = 300
  const mid = top + (bottom - top) * 0.45
  return (
    `<ellipse cx="${cx}" cy="${bottom + 6}" rx="${n(hw * 0.92)}" ry="16" fill="#0a2417" opacity=".35"/>` +
    `<path fill="url(#treeG)" d="M${cx} ${top} C${n(cx - hw * 0.35)} ${n(mid)} ${n(cx - hw * 0.8)} ${bottom - 20} ${n(cx - hw)} ${bottom} ` +
    `Q${n(cx - hw * 0.5)} ${bottom + 18} ${cx} ${bottom + 10} Q${n(cx + hw * 0.5)} ${bottom + 18} ${n(cx + hw)} ${bottom} ` +
    `C${n(cx + hw * 0.8)} ${bottom - 20} ${n(cx + hw * 0.35)} ${n(mid)} ${cx} ${top}Z"/>`
  )
}

const ORNAMENTS: [number, number, string][] = [
  [255, 250, 'ornRed'], [335, 268, 'ornGold'], [300, 340, 'ornBlue'], [232, 384, 'ornGold'], [368, 392, 'ornRed'],
  [262, 452, 'ornSilver'], [346, 470, 'ornRed'], [206, 522, 'ornBlue'], [398, 530, 'ornGold'], [300, 566, 'ornRed'],
  [238, 622, 'ornGold'], [362, 632, 'ornBlue'], [176, 672, 'ornRed'], [430, 682, 'ornSilver'], [292, 704, 'ornGold'],
  [220, 772, 'ornBlue'], [384, 778, 'ornRed'], [470, 792, 'ornGold'], [130, 792, 'ornSilver'],
]

const ornaments = ORNAMENTS.map(([x, y, g], i) => {
  const r = 11 + (i % 3) * 2
  return (
    `<rect x="${x - 3}" y="${y - r - 5}" width="6" height="6" rx="1" fill="#c9a24a"/>` +
    `<circle cx="${x}" cy="${y}" r="${r}" fill="url(#${g})"/>`
  )
}).join('')

const GARLANDS = [
  [[240, 300], [300, 332], [366, 284]],
  [[204, 430], [310, 482], [412, 404]],
  [[160, 572], [300, 634], [452, 544]],
  [[120, 722], [300, 792], [492, 690]],
]

const garlands = GARLANDS.map(([a, c, e]) =>
  `<path d="M${a![0]} ${a![1]} Q${c![0]} ${c![1]} ${e![0]} ${e![1]}" fill="none" stroke="#e8c35a" stroke-width="5" stroke-linecap="round" stroke-dasharray=".1 9"/>`,
).join('')

const treeLights = GARLANDS.flatMap(([a, c, e], s) =>
  [0.1, 0.3, 0.5, 0.7, 0.9].map((t, j) => {
    const [x, y] = quad(a!, c!, e!, t)
    const color = (s + j) % 2 === 0 ? '#fff1b8' : BULB[(s * 5 + j) % BULB.length]!
    return (
      `<g class="twinkle" style="${timing(4, 7)}">` +
      `<circle class="bulbGlow" cx="${n(x)}" cy="${n(y - 6)}" r="11" fill="${color}"/>` +
      `<circle cx="${n(x)}" cy="${n(y - 6)}" r="3.6" fill="${color}"/></g>`
    )
  }),
).join('')

const present = (x: number, y: number, w: number, h: number, d: number, front: string, top: string, side: string, ribbon: string): string => {
  const dx = d
  const dy = d * 0.6
  const rx = x + w / 2
  return (
    `<polygon points="${x},${y} ${x + dx},${y - dy} ${x + w + dx},${y - dy} ${x + w},${y}" fill="${top}"/>` +
    `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${front}"/>` +
    `<polygon points="${x + w},${y} ${x + w + dx},${y - dy} ${x + w + dx},${y + h - dy} ${x + w},${y + h}" fill="${side}"/>` +
    `<rect x="${rx - 6}" y="${y}" width="12" height="${h}" fill="${ribbon}"/>` +
    `<polygon points="${rx - 6},${y} ${rx - 6 + dx},${y - dy} ${rx + 6 + dx},${y - dy} ${rx + 6},${y}" fill="${ribbon}"/>` +
    `<polygon points="${x + w},${y + h / 2 - 5} ${x + w + dx},${y + h / 2 - 5 - dy} ${x + w + dx},${y + h / 2 + 5 - dy} ${x + w},${y + h / 2 + 5}" fill="${ribbon}" opacity=".75"/>` +
    `<ellipse cx="${rx + dx / 2 - 10}" cy="${y - dy / 2 - 6}" rx="12" ry="7" fill="${ribbon}" transform="rotate(-20 ${rx + dx / 2 - 10} ${y - dy / 2 - 6})"/>` +
    `<ellipse cx="${rx + dx / 2 + 10}" cy="${y - dy / 2 - 6}" rx="12" ry="7" fill="${ribbon}" transform="rotate(20 ${rx + dx / 2 + 10} ${y - dy / 2 - 6})"/>` +
    `<circle cx="${rx + dx / 2}" cy="${y - dy / 2 - 4}" r="5" fill="${ribbon}"/>`
  )
}

const starPoints = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]
  .map(i => {
    const a = (Math.PI / 5) * i - Math.PI / 2
    const r = i % 2 === 0 ? 30 : 13
    return `${n(300 + r * Math.cos(a))},${n(116 + r * Math.sin(a))}`
  })
  .join(' ')

const TREE = `<svg x="52%" y="10%" width="48%" height="90%" viewBox="0 0 600 900" preserveAspectRatio="xMaxYMax meet" overflow="visible">
<ellipse cx="300" cy="884" rx="280" ry="24" fill="#000000" opacity=".22"/>
<rect x="284" y="800" width="32" height="52" fill="#5a3420"/>
${tier(540, 820, 245)}
${tier(420, 700, 205)}
${tier(310, 560, 165)}
${tier(210, 420, 125)}
${tier(130, 290, 85)}
${garlands}
${ornaments}
${treeLights}
<g class="starGlow"><circle cx="300" cy="116" r="60" fill="url(#starG)"/></g>
<polygon points="${starPoints}" fill="url(#starFill)"/>
<path d="M245 850 H355 V880 Q355 892 300 892 Q245 892 245 880Z" fill="url(#potG)"/>
<ellipse cx="300" cy="850" rx="55" ry="10" fill="#d0473a"/>
${present(408, 808, 112, 74, 30, '#2f7d4f', '#3f9a63', '#22603b', '#f2c14e')}
${present(96, 820, 92, 62, 26, '#c1272d', '#d9473a', '#8f1c22', '#f4ead8')}
${present(206, 852, 62, 38, 18, '#3a6fb0', '#4f86c9', '#2a5287', '#f2c14e')}
</svg>`

// ---------------------------------------------------------------- the whole

const SCENE = `<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="100%">
<style>
.w1{stop-color:#3d1d1b}.w2{stop-color:#241110}
.fl1{stop-color:#4a2c1a}.fl2{stop-color:#24150c}
.wain{fill:#17291f}.panel{fill:none;stroke:#0d1a13;stroke-width:3}.rail{fill:#4a2a1f}
.plank{stroke:#120a05;stroke-width:2;opacity:.6}
.stripe{fill:#ffffff;opacity:.025}
.wire{fill:none;stroke:#1d1d1d;stroke-width:2.5}
.bulbGlow{opacity:.4}
.glowWrap{opacity:.95}
.glow{animation:glowp 3.2s ease-in-out infinite alternate}
.emberWrap{opacity:.75;animation-name:ember;animation-timing-function:ease-in-out;animation-iteration-count:infinite;animation-direction:alternate}
.flick{transform-box:fill-box;transform-origin:50% 100%;animation-name:flick;animation-timing-function:ease-in-out;animation-iteration-count:infinite;animation-direction:alternate}
.swing{transform-box:fill-box;transform-origin:50% 0%;animation-name:swing;animation-timing-function:ease-in-out;animation-iteration-count:infinite;animation-direction:alternate}
.twinkle{animation-name:twinkle;animation-timing-function:ease-in-out;animation-iteration-count:infinite;animation-direction:alternate}
.starGlow{transform-box:fill-box;transform-origin:50% 50%;animation:pulse 4s ease-in-out infinite alternate}
@keyframes flick{0%{transform:scale(1,1) skewX(0deg)}50%{transform:scale(.94,1.07) skewX(2deg)}100%{transform:scale(1.03,.95) skewX(-2deg)}}
@keyframes swing{from{transform:rotate(-1.6deg)}to{transform:rotate(1.6deg)}}
@keyframes twinkle{from{opacity:.5}to{opacity:1}}
@keyframes glowp{from{opacity:.82}to{opacity:1}}
@keyframes ember{from{opacity:.55}to{opacity:.85}}
@keyframes pulse{from{transform:scale(.92)}to{transform:scale(1.08)}}
@media (prefers-color-scheme: light){
.w1{stop-color:#f1e4cf}.w2{stop-color:#e2cfb2}
.fl1{stop-color:#c08a5a}.fl2{stop-color:#93613b}
.wain{fill:#3d6b52}.panel{stroke:#2f5541}.rail{fill:#f4ebdb}
.plank{stroke:#6e4426;opacity:.45}
.stripe{fill:#7a5a3a;opacity:.04}
.wire{stroke:#4a4a4a}
.bulbGlow{opacity:.18}
.glowWrap{opacity:.4}
}
</style>
<defs>
<linearGradient id="wallG" x1="0" y1="0" x2="0" y2="1"><stop offset="0" class="w2"/><stop offset="1" class="w1"/></linearGradient>
<linearGradient id="floorG" x1="0" y1="0" x2="0" y2="1"><stop offset="0" class="fl1"/><stop offset="1" class="fl2"/></linearGradient>
<linearGradient id="floorShade" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#000000" stop-opacity=".3"/><stop offset="1" stop-color="#000000" stop-opacity="0"/></linearGradient>
<pattern id="stripes" width="48" height="48" patternUnits="userSpaceOnUse"><rect class="stripe" width="24" height="48"/></pattern>
<pattern id="bricks" width="70" height="36" patternUnits="userSpaceOnUse" x="90" y="268">
<rect width="70" height="36" fill="#a8452f"/>
<rect x="2" y="2" width="66" height="14" rx="2" fill="#b95539"/>
<rect x="-33" y="20" width="66" height="14" rx="2" fill="#9c3f2b"/>
<rect x="37" y="20" width="66" height="14" rx="2" fill="#b04b33"/>
</pattern>
<linearGradient id="brickShade" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#ffffff" stop-opacity=".1"/><stop offset=".5" stop-color="#000000" stop-opacity="0"/><stop offset="1" stop-color="#000000" stop-opacity=".25"/></linearGradient>
<radialGradient id="fireboxG" cx=".5" cy=".9" r=".8"><stop offset="0" stop-color="#7a2e0e"/><stop offset=".45" stop-color="#2a120a"/><stop offset="1" stop-color="#120806"/></radialGradient>
<radialGradient id="glowG"><stop offset="0" stop-color="#ffa040" stop-opacity=".55"/><stop offset=".5" stop-color="#ff8a2a" stop-opacity=".16"/><stop offset="1" stop-color="#ff8a2a" stop-opacity="0"/></radialGradient>
<linearGradient id="flameOuter" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#ff6a1a"/><stop offset=".6" stop-color="#f2421b"/><stop offset="1" stop-color="#c62a16" stop-opacity=".85"/></linearGradient>
<linearGradient id="flameMid" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#ffd35a"/><stop offset="1" stop-color="#ff9a1f"/></linearGradient>
<linearGradient id="flameCore" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#fffbe0"/><stop offset="1" stop-color="#ffe27a"/></linearGradient>
<linearGradient id="logG" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8a5a36"/><stop offset="1" stop-color="#3f2414"/></linearGradient>
<linearGradient id="woodG" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#74452a"/><stop offset="1" stop-color="#4a2a17"/></linearGradient>
<linearGradient id="candleG" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#fff8ea"/><stop offset="1" stop-color="#d9c7a6"/></linearGradient>
<linearGradient id="cuffG" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#e2ddd4"/></linearGradient>
<linearGradient id="stockRed" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#e0483b"/><stop offset="1" stop-color="#9e241d"/></linearGradient>
<linearGradient id="stockGreen" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#45a86c"/><stop offset="1" stop-color="#1f5a3a"/></linearGradient>
<linearGradient id="stockCream" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#fbf4e6"/><stop offset="1" stop-color="#d4c2a0"/></linearGradient>
<linearGradient id="treeG" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#4c9e69"/><stop offset=".45" stop-color="#2a6e47"/><stop offset="1" stop-color="#143f29"/></linearGradient>
<linearGradient id="potG" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#d0473a"/><stop offset="1" stop-color="#7d231b"/></linearGradient>
<radialGradient id="ornRed" fx=".34" fy=".3"><stop offset="0" stop-color="#ffd0c8"/><stop offset=".25" stop-color="#e0362c"/><stop offset="1" stop-color="#7a1410"/></radialGradient>
<radialGradient id="ornGold" fx=".34" fy=".3"><stop offset="0" stop-color="#fff6cf"/><stop offset=".25" stop-color="#e9b73a"/><stop offset="1" stop-color="#8a5e10"/></radialGradient>
<radialGradient id="ornBlue" fx=".34" fy=".3"><stop offset="0" stop-color="#d6ecff"/><stop offset=".25" stop-color="#3b82d6"/><stop offset="1" stop-color="#173d73"/></radialGradient>
<radialGradient id="ornSilver" fx=".34" fy=".3"><stop offset="0" stop-color="#ffffff"/><stop offset=".25" stop-color="#c9d1d9"/><stop offset="1" stop-color="#6b7580"/></radialGradient>
<radialGradient id="starG"><stop offset="0" stop-color="#ffe58a" stop-opacity=".7"/><stop offset="1" stop-color="#ffe58a" stop-opacity="0"/></radialGradient>
<linearGradient id="starFill" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff2a8"/><stop offset="1" stop-color="#e0a92a"/></linearGradient>
</defs>
${ROOM}
${LIGHTS}
${FIREPLACE}
${TREE}
</svg>`

// ---------------------------------------------------------------- the sound

// A crackling hearth, a low rumble of fire, and now and then a far-off bell.
// ---------------------------------------------------------------- the sound
//
// All of it is numbers the app synthesises, never a recording, so the music is
// written here: an original lo-fi jazz loop, nobody else's.

type Layers = NonNullable<ThemeSound['ambience']>['layers']

// The fire: its crackle, whose loudness wanders so no two crackles sound alike,
// a single much louder crack every few seconds, and the low breath of the flames
// swelling slowly. The app plays at most 8 layers, so with the music the fire
// keeps to these 3 and the music has 5.
const FIRE: Layers = [
  { wave: 'crackle', scatter: 3, gain: 0.18, filter: { type: 'bandpass', hz: 2400 }, release: 0.06, tremolo: { hz: 0.83, depth: 0.7 } },
  { wave: 'crackle', scatter: 0.25, gain: 0.5, filter: { type: 'bandpass', hz: 2000 }, attack: 0.002, release: 0.08 },
  { wave: 'brown', drone: true, gain: 0.1, filter: { type: 'lowpass', hz: 280 }, tremolo: { hz: 0.13, depth: 0.25 } },
]

// With the fire alone, a rarer crack louder still.
const BIG_CRACK: Layers = [{ wave: 'crackle', scatter: 0.1, gain: 0.85, filter: { type: 'bandpass', hz: 1700 }, attack: 0.002, release: 0.1 }]

// Lo-fi jazz in D Dorian at 80 beats a minute (a beat 0.75 s, a bar 3 s). The
// pulses are tremolos at the tempo's rates, so they keep time together.
const MUSIC: Layers = [
  // Electric piano: a Dm9 that wobbles, and a rootless G13 swelling in and out
  // every four bars.
  { wave: 'triangle', drone: true, notes: ['D3', 'F3', 'A3', 'C4', 'E4'], gain: 0.1, filter: { type: 'lowpass', hz: 1100, to: 1700 }, tremolo: { hz: 4.5, depth: 0.12 } },
  { wave: 'sine', drone: true, notes: ['F3', 'B3', 'E4', 'A4'], gain: 0.08, filter: { type: 'lowpass', hz: 1400 }, tremolo: { hz: 1 / 12, depth: 0.9 } },
  // Bass pulsing in half notes.
  { wave: 'sine', drone: true, notes: ['D2'], gain: 0.18, filter: { type: 'lowpass', hz: 300 }, tremolo: { hz: 2 / 3, depth: 0.7 } },
  // A shaker on the eighths.
  { wave: 'white', drone: true, gain: 0.035, filter: { type: 'highpass', hz: 7000 }, tremolo: { hz: 8 / 3, depth: 0.85 } },
  // A lick on the electric piano drifting in.
  { wave: 'bell', notes: ['A4', 'C5', 'D5', 0, 'E5', 'D5', 'C5', 'A4'], step: 0.25, scatter: 0.08, gain: 0.08, release: 0.9, filter: { type: 'lowpass', hz: 3000 } },
]

const CUES: ThemeSound['cues'] = {
  send: { layers: [{ wave: 'bell', notes: ['G6'], gain: 0.12, release: 0.4 }] },
  done: { layers: [{ wave: 'bell', notes: ['E6', 'G6', 'C7'], step: 0.08, gain: 0.22, release: 0.8 }], reverb: 0.3 },
  ask: { layers: [{ wave: 'bell', notes: ['C6', 'E6'], step: 0.15, gain: 0.2, release: 0.8 }] },
  error: { layers: [{ wave: 'triangle', notes: ['E4', 'C4'], step: 0.18, gain: 0.18, release: 0.5 }] },
  click: { layers: [{ wave: 'bell', notes: ['C6', 'D6', 'E6', 'G6', 'A6', 'C7'], gain: 0.14, release: 1 }] },
}

function sound(music: boolean): ThemeSound {
  return {
    ambience: { layers: music ? [...FIRE, ...MUSIC] : [...FIRE, ...BIG_CRACK], reverb: music ? 0.3 : 0.25 },
    cues: CUES,
  }
}

// ---------------------------------------------------------------- the rows

const STYLE: ThemeStyle = {
  UserMessage: [
    { backgroundColor: 'surface-1', borderColor: '#b3262f', borderWidth: 1.5, radius: 16, paddingX: 14, paddingY: 10 },
    { backgroundColor: 'surface-1', borderColor: '#2f6d52', borderWidth: 1.5, radius: 16, paddingX: 14, paddingY: 10 },
  ],
  AssistantMessage: {
    backgroundColor: 'surface-2',
    radius: 14,
    paddingX: 16,
    paddingY: 12,
    shadow: { y: 2, blur: 10, color: '#0000001f' },
  },
  ToolUse: { backgroundColor: 'surface-1', radius: 10, paddingX: 8 },
}

const BASE: ThemeSetArgs = {
  colors: theme,
  backdrop: { scene: 'fireside', glass: { blur: 18, opacity: 0.7 } },
}

// ---------------------------------------------------------------- what the session is doing
//
// Five numbers the shader reads, each 0 or 1; the app eases between them.
// work: a main-loop turn is running (to the desk; the fire builds up).
// wait: a prompt or question waits on the person (the star glows, the code turns amber).
// plan: plan mode is on (to the whiteboard; the mantel candles are lit).
// build: a build command is running, in the foreground or the background (to the
//   workbench, where the lamp is on and the 3D printer prints).
// think: Claude has been thinking for a while (to the whiteboard).

let mood: Mood = { work: 0, wait: 0, plan: 0, build: 0, think: 0 }

function setMood($: EngineInterface, change: Partial<Mood>): void {
  const updated = { ...mood, ...change }
  if (
    updated.work === mood.work &&
    updated.wait === mood.wait &&
    updated.plan === mood.plan &&
    updated.build === mood.build &&
    updated.think === mood.think
  ) {
    return
  }
  mood = updated
  try {
    $.ui.invalidate('ui.render')
  } catch {
    // A missed redraw only delays the look; never let it touch the session.
  }
}

// ---------------------------------------------------------------- getting up
//
// A turn starts with a request, and only then does the model think, write or call
// a tool. They get up once it does something: thinking sends them to the
// whiteboard, writing or a tool call to the desk. So a turn that opens with
// thinking walks straight to the whiteboard, not by way of the desk. Where no
// spinner says what the turn is doing, a few seconds in counts as working.

const WORK_FALLBACK_MS = 8000

let workTimer: { cancel: () => void } | undefined
let turnWorking = false
// A main-loop turn is running. The desktop draws a finished turn's row again
// (coming back to the session, scrolling), so its spinner counts only now.
let turnActive = false

/** Working: the turn is at it, or work it sent to the background still runs. */
function refreshWork($: EngineInterface): void {
  let background = false
  for (const task of tasks.values()) {
    background = background || task.kind === 'busy'
  }
  setMood($, { work: turnWorking || background ? 1 : 0 })
}

function startWork($: EngineInterface): void {
  workTimer?.cancel()
  workTimer = undefined
  turnWorking = true
  refreshWork($)
}

// ---------------------------------------------------------------- waiting on you
//
// Besides a prompt mid-turn, a turn that ends on a question waits on you: one
// put in the desktop app's next-step box, or an answer whose last line asks.
// The code stays amber and the star glows until your next message.

let asked = false

function endsOnQuestion(text: string): boolean {
  const lines = text.split(/\r?\n/).map(line => line.trim().replace(/[*_`)\]]+$/, '')).filter(line => line !== '')
  return (lines[lines.length - 1] ?? '').endsWith('?')
}

// ---------------------------------------------------------------- thinking
//
// The turn's spinner says when the model is thinking. Thinking that opens a turn
// sends them straight to the whiteboard. At the desk, only a long think does
// (30 seconds), so the thoughts between tool calls leave them working. They stay
// a little after it ends, so short gaps between thoughts don't send them back
// and forth.

const THINK_FROM_DESK_MS = 30000
const THINK_LINGER_MS = 6000

let thinking = false
let thinkTimer: { cancel: () => void } | undefined

function setThinking($: EngineInterface, on: boolean): void {
  if (on === thinking) {
    return
  }
  thinking = on
  thinkTimer?.cancel()
  thinkTimer = undefined
  if (on && (mood.think === 1 || mood.work === 0)) {
    setMood($, { think: 1 })
  } else if (on) {
    thinkTimer = $.clock.after(THINK_FROM_DESK_MS, () => {
      thinkTimer = undefined
      setMood($, { think: 1 })
    })
  } else if (mood.think === 1) {
    thinkTimer = $.clock.after(THINK_LINGER_MS, () => {
      thinkTimer = undefined
      setMood($, { think: 0 })
    })
  }
}

// ---------------------------------------------------------------- builds and background work
//
// A shell command (Bash or PowerShell, Claude's or a subagent's) that builds or
// lints: a build script, a common build tool for Rust, C/C++, Node, .NET, Java,
// Go, Swift, Zig, Docker, Unreal, Godot or Unity, or a linter or type checker.
// One running in the foreground counts until its call returns; one sent to the
// background (or backgrounded while it ran) counts until its task's
// notification arrives, or it is stopped, or 6 hours pass.
//
// Other work sent to the background (a shell command, a subagent, a workflow, a
// monitor with a time limit) keeps them at the desk the same way: the session is
// waiting on it, not on you.

const SCRIPT = /(^|[\\/])(build|rebuild|compile|package|make|runuat)[\w.-]*\.(ps1|sh|bat|cmd|py)$/
const SHELLS = new Set(['pwsh', 'powershell', 'bash', 'sh', 'zsh', 'cmd', 'python', 'python3', 'py', 'call', 'source', '.'])
const ALWAYS = new Set(['tsc', 'eslint', 'tslint', 'svelte-check', 'vue-tsc', 'stylelint', 'oxlint', 'flake8', 'pylint', 'mypy', 'pyright', 'golangci-lint', 'staticcheck', 'clang-tidy', 'cppcheck', 'shellcheck', 'rubocop', 'ktlint', 'detekt', 'swiftlint', 'hadolint', 'markdownlint', 'make', 'gmake', 'mingw32-make', 'nmake', 'jom', 'ninja', 'msbuild', 'xcodebuild', 'scons', 'webpack', 'rollup', 'esbuild', 'electron-builder', 'unrealbuildtool', 'ubt', 'gcc', 'g++', 'clang', 'clang++', 'cl', 'clang-cl', 'rustc', 'javac', 'kotlinc'])
const SUBCOMMANDS: Record<string, RegExp> = {
  cargo: /^(build|b|test|t|bench|check|c|clippy|install|nextest|doc|rustc)$/,
  dotnet: /^(build|publish|pack|test|msbuild)$/,
  go: /^(build|install|test|vet)$/,
  ruff: /^check$/,
  biome: /^(check|lint|ci)$/,
  deno: /^(lint|check|compile)$/,
  bazel: /^(build|test)$/,
  bazelisk: /^(build|test)$/,
  meson: /^(compile|install)$/,
  swift: /^(build|test)$/,
  zig: /^build$/,
  flutter: /^build$/,
  docker: /^(build|buildx|compose)$/,
  podman: /^(build|compose)$/,
  mvn: /^(compile|package|install|verify|test|deploy)$/,
  mvnw: /^(compile|package|install|verify|test|deploy)$/,
}
const BUILD_WORD = /(^|[:._-])(build|rebuild|compile|bundle|package|pack|dist|make|assemble\w*|export\w*|lint\w*|check|typecheck|type-check)([:._-]|$)/

/** Whether one command (of a line split at `&&`, `;`, `|`) builds, given its words. */
function wordsBuild(words: readonly string[]): boolean {
  const first = words[0]
  if (first === undefined) {
    return false
  }
  if (SCRIPT.test(first)) {
    return true
  }
  const tool = (first.split(/[\\/]/).pop() ?? '').replace(/\.(exe|cmd|bat)$/, '')
  const rest = words.slice(1)
  const args = rest.filter(w => !w.startsWith('-') && !w.startsWith('+') && !w.startsWith('/'))
  if (rest.some(w => w === '--version' || w === '--help' || w === '-h')) {
    return false
  }
  if (SHELLS.has(tool)) {
    return rest.some(w => SCRIPT.test(w)) || (rest.includes('-m') && rest.includes('build'))
  }
  if (ALWAYS.has(tool)) {
    return true
  }
  if (tool === 'npx' || tool === 'pnpx' || tool === 'bunx') {
    const start = rest.findIndex(w => !w.startsWith('-'))
    return start >= 0 && wordsBuild(rest.slice(start))
  }
  if (tool === 'npm' || tool === 'pnpm' || tool === 'yarn' || tool === 'bun') {
    if (args[0] === 'exec' || args[0] === 'dlx' || args[0] === 'x') {
      return wordsBuild(args.slice(1))
    }
    return args.some(w => BUILD_WORD.test(w))
  }
  if (tool === 'cmake') {
    return rest.includes('--build')
  }
  if (tool === 'prettier' || tool === 'black') {
    return rest.includes('--check') || rest.includes('-c')
  }
  if (tool === 'devenv') {
    return rest.some(w => /^\/(re)?build$/.test(w))
  }
  if (tool === 'gradle' || tool === 'gradlew') {
    return args.some(w => /(^|:)(build|assemble\w*|compile\w*|bundle\w*|install\w*|test|jar|bootjar|shadowjar)$/.test(w))
  }
  if (tool === 'godot' || tool.startsWith('godot_') || tool.startsWith('godot.')) {
    return rest.some(w => w.startsWith('--export'))
  }
  if (tool === 'unity' || tool === 'unity editor') {
    return rest.includes('-batchmode') && rest.some(w => /build/.test(w))
  }
  if (['vite', 'next', 'nuxt', 'astro', 'svelte-kit', 'remix', 'turbo', 'nx', 'ng', 'parcel', 'tauri', 'electron-forge', 'expo', 'vue-cli-service'].includes(tool)) {
    return args.some(w => BUILD_WORD.test(w))
  }
  const sub = SUBCOMMANDS[tool]
  return sub !== undefined && args[0] !== undefined && sub.test(args[0])
}

/** Whether a shell command line runs a build anywhere in it. */
function isBuild(command: string): boolean {
  return command
    .toLowerCase()
    .split(/&&|\|\||[;|\n]/)
    .some(part => {
      const words = part
        .trim()
        .replace(/^[&.]\s+/, '')
        .split(/\s+/)
        .map(w => w.replace(/^["'(]+|["')]+$/g, ''))
        .filter(w => w !== '' && !/^[\w$:]+=/.test(w) && w !== 'time' && w !== 'nice' && w !== 'env' && w !== 'sudo')
      return wordsBuild(words)
    })
}

/** Background work, by task id: a build, or other work; when to stop counting it. */
type Task = { kind: 'build' | 'busy'; until: number; agent: boolean; monitor: boolean }

const TASK_LIMIT_MS = 6 * 60 * 60 * 1000
const ENDED = new Set(['completed', 'failed', 'killed'])

let foregroundBuilds = 0
const tasks = new Map<string, Task>()
let sweep: { cancel: () => void } | undefined

function refreshTasks($: EngineInterface): void {
  const now = Date.now()
  for (const [id, task] of tasks) {
    if (now > task.until) {
      tasks.delete(id)
    }
  }
  if (tasks.size > 0 && sweep === undefined) {
    // A notification missed for whatever reason must not keep them up forever,
    // and a subagent's end is also read from the agent list.
    sweep = $.clock.every(15_000, () => {
      void checkAgents($)
    })
  } else if (tasks.size === 0 && sweep !== undefined) {
    sweep.cancel()
    sweep = undefined
  }
  let build = foregroundBuilds > 0
  for (const task of tasks.values()) {
    build = build || task.kind === 'build'
  }
  setMood($, { build: build ? 1 : 0 })
  refreshWork($)
}

async function checkAgents($: EngineInterface): Promise<void> {
  if ([...tasks.values()].some(task => task.agent)) {
    try {
      const agents = await $.agent.list()
      for (const [id, task] of tasks) {
        const agent = agents.find(a => a.id === id)
        if (task.agent && (agent === undefined || ENDED.has(agent.status) || agent.status === 'idle')) {
          tasks.delete(id)
        }
      }
    } catch {
      // The list is only a second way to notice; the notification is the first.
    }
  }
  refreshTasks($)
}

function addTask($: EngineInterface, id: unknown, task: Omit<Task, 'until'>, limitMs = TASK_LIMIT_MS): void {
  if (typeof id === 'string' && id !== '') {
    tasks.set(id, { ...task, until: Date.now() + limitMs })
    refreshTasks($)
  }
}

/** A task ended: `status` as its notification says, when it says. A monitor ends only on a final status. */
function endTask($: EngineInterface, id: string | undefined, status?: string): void {
  const task = id === undefined ? undefined : tasks.get(id)
  if (id === undefined || task === undefined) {
    return
  }
  if (task.monitor && (status === undefined || !ENDED.has(status))) {
    return
  }
  tasks.delete(id)
  refreshTasks($)
}

// ---------------------------------------------------------------- the theme, with music or without

const MUSIC_KEY = 'music'

let music = false

/**
 * Sets the theme, with the music or the fire alone; falls back to less where the
 * app refuses more. Resolves whether the music is in it, and the first refusal.
 */
async function applyTheme($: EngineInterface): Promise<{ withMusic: boolean; refusal?: string }> {
  const tries: ThemeSetArgs[] = [
    { ...BASE, sound: sound(music), style: STYLE },
    { ...BASE, sound: sound(false), style: STYLE },
    { ...BASE, sound: sound(false) },
    BASE,
  ]
  let refusal: string | undefined
  for (const [i, args] of (music ? tries : tries.slice(1)).entries()) {
    try {
      const set = await $.theme.set(args)
      if (!set.isDrawn) {
        // No desktop or mobile app is attached, as in a terminal session, which
        // draws no theme: the theme stands for an app that attaches later, and
        // the terminal gets the room of `terminal.tsx`. Nothing is wrong, so the
        // reason goes to the debug log, not onto the status line as a warning.
        $.ui.log(set.reason)
      }
      return { withMusic: music && i === 0, refusal }
    } catch (error) {
      refusal = refusal ?? String(error)
      $.ui.log(String(error))
    }
  }
  return { withMusic: false, refusal }
}

// ---------------------------------------------------------------- the terminal's room, on or off

const SCENE_KEY = 'scene'

let sceneShown = true

/** The spinner's word in a terminal says where you are, as the room shows it. */
const SPINNER_WORDS = { sofa: 'Stoking the fire', desk: 'Typing at the desk', board: 'Thinking at the whiteboard', bench: 'Tinkering at the workbench' } as const

// ---------------------------------------------------------------- /cozy version, /cozy whatsnew
//
// Both read the mod's own files, so the manifest and CHANGELOG.md are the one
// place a release is written down.

async function readVersion($: EngineInterface): Promise<string> {
  try {
    const manifest = JSON.parse(await $.fs.read(`${$.plugin.root}/.claude-plugin/plugin.json`)) as { version?: unknown }
    return typeof manifest.version === 'string' ? manifest.version : 'unknown'
  } catch {
    return 'unknown'
  }
}

/** The newest release's section of CHANGELOG.md, or every section with `all`. */
async function readWhatsNew($: EngineInterface, all: boolean): Promise<string> {
  try {
    const log = (await $.fs.read(`${$.plugin.root}/CHANGELOG.md`)).replace(/\r\n/g, '\n')
    const sections = log.split(/\n(?=## )/).filter(section => section.startsWith('## '))
    const shown = all ? sections : sections.slice(0, 1)
    if (shown.length === 0) {
      return 'CHANGELOG.md lists no release yet.'
    }
    return shown.map(section => section.trim()).join('\n\n')
  } catch {
    return "CHANGELOG.md is not in this copy of the mod, so there is nothing to show."
  }
}

// ---------------------------------------------------------------- /cozy: preview the views
//
// `/cozy sofa|desk|wait|bench|think|board` holds one view whatever the session does,
// `/cozy tour` walks through them all, `/cozy live` hands back to the session.

let preview: Mood | undefined
let tourTimer: { cancel: () => void } | undefined

const VIEWS: Record<string, Mood> = {
  sofa: { work: 0, wait: 0, plan: 0, build: 0, think: 0 },
  desk: { work: 1, wait: 0, plan: 0, build: 0, think: 0 },
  wait: { work: 1, wait: 1, plan: 0, build: 0, think: 0 },
  bench: { work: 0, wait: 0, plan: 0, build: 1, think: 0 },
  think: { work: 1, wait: 0, plan: 0, build: 0, think: 1 },
  board: { work: 0, wait: 0, plan: 1, build: 0, think: 0 },
}

// Each stop with how long to stay, long enough for the walk (5-8 s) and a look.
const TOUR: readonly (readonly [string, number])[] = [
  ['sofa', 6000],
  ['desk', 14000],
  ['wait', 6000],
  ['bench', 16000],
  ['board', 14000],
  ['sofa', 12000],
]

function showPreview($: EngineInterface, view: string | undefined): void {
  preview = view === undefined ? undefined : VIEWS[view]
  try {
    $.ui.status(view === undefined ? undefined : `Cozy preview: ${view} (/cozy live to stop)`)
    $.ui.invalidate('ui.render')
  } catch {
    // Only the look; never let it touch the session.
  }
}

function stopTour(): void {
  tourTimer?.cancel()
  tourTimer = undefined
}

function runTour($: EngineInterface, stop: number): void {
  const next = TOUR[stop]
  if (next === undefined) {
    tourTimer = undefined
    showPreview($, undefined)
    return
  }
  const [view, ms] = next
  showPreview($, view)
  tourTimer = $.clock.after(ms, () => runTour($, stop + 1))
}

export const register: Register = on => {
  registerTerminal(on, { mood: () => preview ?? mood, isShown: () => sceneShown })

  on('command.run', { command: 'cozy' }, async ($, e) => {
    const arg = e.args.trim().toLowerCase()
    if (arg === 'version') {
      return { text: `Cozy Christmas ${await readVersion($)}. /cozy whatsnew shows what changed.`, context: [] }
    }
    if (arg === 'whatsnew' || arg === 'whatsnew all') {
      const text = await readWhatsNew($, arg === 'whatsnew all')
      return { text: `Cozy Christmas ${await readVersion($)}\n\n${text}`, context: [] }
    }
    if (arg === 'scene' || arg === 'scene on' || arg === 'scene off') {
      sceneShown = arg === 'scene' ? !sceneShown : arg === 'scene on'
      try {
        await $.store.set(SCENE_KEY, sceneShown)
        $.ui.invalidate('ui.render')
      } catch (error) {
        $.ui.log(String(error))
      }
      return {
        text: sceneShown
          ? 'The room is drawn in the terminal again. /cozy scene off hides it.'
          : 'The room is hidden in the terminal. /cozy scene on brings it back. (The desktop app keeps its own.)',
        context: [],
      }
    }
    if (arg === 'music' || arg === 'music on' || arg === 'music off') {
      music = arg === 'music' ? !music : arg === 'music on'
      try {
        await $.store.set(MUSIC_KEY, music)
      } catch (error) {
        $.ui.log(String(error))
      }
      const applied = await applyTheme($)
      if (music && !applied.withMusic) {
        return { text: `The app refused the music, so it's the fire alone: ${applied.refusal ?? 'no reason given'}`, context: [] }
      }
      return {
        text: music
          ? 'Lo-fi jazz by the fire. /cozy music again for the fire alone. (The theme sound has to be on in the app.)'
          : 'The fire alone. /cozy music again for the lo-fi jazz.',
        context: [],
      }
    }
    stopTour()
    if (arg === 'tour') {
      runTour($, 0)
      return { text: 'Touring the room: sofa → desk → desk waiting on you → workbench → whiteboard → sofa (about 70 seconds), then back to live.', context: [] }
    }
    if (arg === '' || arg === 'live') {
      showPreview($, undefined)
      return { text: 'The room follows the session again.', context: [] }
    }
    if (VIEWS[arg] === undefined) {
      return {
        text: 'Use /cozy sofa, desk, wait, bench, think, board, tour or live to preview a view, /cozy music to switch the lo-fi jazz on or off, /cozy scene to show or hide the room in a terminal, /cozy version, or /cozy whatsnew.',
        context: [],
      }
    }
    showPreview($, arg)
    return { text: `Holding the ${arg} view. /cozy live hands it back to the session.`, context: [] }
  })

  on('turn.start', ($, e, next) => {
    if (e.agentId === undefined) {
      turnActive = true
      asked = false
      setMood($, { wait: 0 })
      workTimer?.cancel()
      workTimer = turnWorking ? undefined : $.clock.after(WORK_FALLBACK_MS, () => startWork($))
    }
    return next(e)
  })

  on('turn.complete', async ($, e, next) => {
    const result = await next(e)
    if (e.agentId === undefined) {
      workTimer?.cancel()
      workTimer = undefined
      turnWorking = false
      turnActive = false
      setThinking($, false)
      const question = e.reason === 'answer' && (asked || endsOnQuestion(result.text))
      asked = false
      setMood($, { wait: question ? 1 : 0 })
      refreshWork($)
    }
    return result
  })

  // What the turn is doing now: thinking, writing, a tool. A new request in
  // between changes nothing.
  on('ui.render', { component: 'Spinner' }, ($, e, next) => {
    if (!turnActive) {
      return next(e)
    }
    const mode = e.props.mode
    if (mode === 'thinking') {
      setThinking($, true)
    } else if (mode !== 'requesting') {
      setThinking($, false)
      startWork($)
    }
    // In a terminal the spinner's word says where you are in the room.
    if (e.surface === 'terminal' && sceneShown) {
      return next({ ...e, props: { ...e.props, word: SPINNER_WORDS[viewOf(preview ?? mood)] } })
    }
    return next(e)
  })

  // A call put to the person (a permission prompt, a question, a plan to approve).
  on('tool.check', async ($, e, next) => {
    const result = await next(e)
    if (result.decision === 'ask' && e.agentId === undefined) {
      setMood($, { wait: 1 })
    }
    return result
  })

  // Auto mode's classifier may settle an ask without the person.
  on('tool.judge', async ($, e, next) => {
    const result = await next(e)
    if (result.decision !== 'ask') {
      setMood($, { wait: 0 })
    }
    return result
  })

  on('tool.run', ($, e, next) => {
    setMood($, { wait: 0 })
    return next(e)
  })

  on('tool.call', async ($, e, next) => {
    if (e.agentId === undefined && !turnWorking && workTimer !== undefined) {
      startWork($)
    }
    // The desktop app's next-step box, when it holds a question for you.
    if (e.agentId === undefined && /wrap_?up$/i.test(e.tool)) {
      const ask = (e as unknown as { ask?: unknown }).ask
      asked = asked || (typeof ask === 'string' && ask.trim() !== '')
    }
    // A build, by its command line; whether it went to the background is read
    // from its result.
    const shell = e.tool === 'Bash' || e.tool === 'PowerShell'
    const build = shell && isBuild(e.command)
    const foreground = build && e.run_in_background !== true
    if (foreground) {
      foregroundBuilds += 1
      refreshTasks($)
    }
    let result
    try {
      result = await next(e)
    } finally {
      if (foreground) {
        foregroundBuilds -= 1
        refreshTasks($)
      }
    }
    if (result.deny === undefined && result.isError !== true) {
      const out = result.result as
        | { backgroundTaskId?: unknown; status?: unknown; agentId?: unknown; taskId?: unknown; timeoutMs?: unknown; persistent?: unknown }
        | undefined
      if (shell) {
        addTask($, out?.backgroundTaskId, { kind: build ? 'build' : 'busy', agent: false, monitor: false })
      } else if (e.tool === 'Agent' && out?.status === 'async_launched') {
        addTask($, out.agentId, { kind: 'busy', agent: true, monitor: false })
      } else if (e.tool === 'Workflow' && out?.status === 'async_launched') {
        addTask($, out.taskId, { kind: 'busy', agent: false, monitor: false })
      } else if (e.tool === 'Monitor' && out?.persistent !== true && typeof out?.timeoutMs === 'number') {
        addTask($, out.taskId, { kind: 'busy', agent: false, monitor: true }, out.timeoutMs + 60_000)
      } else if (e.tool === 'TaskStop') {
        endTask($, e.task_id ?? e.shell_id, 'killed')
      }
    }
    if (e.agentId === undefined) {
      setMood($, { wait: 0 })
    }
    return result
  })

  // Background work's end: its task notification, as it is delivered and as its
  // row is drawn.
  on('prompt.submit', ($, e, next) => {
    if (e.origin.kind === 'task-notification' && tasks.size > 0) {
      for (const [id, task] of [...tasks]) {
        if (!task.monitor && e.text.includes(id)) {
          endTask($, id)
        }
      }
    }
    return next(e)
  })

  on('ui.render', { component: 'UserMessage' }, ($, e, next) => {
    if (tasks.size > 0 && e.props.task !== undefined) {
      endTask($, e.props.task.id, e.props.task.status ?? 'completed')
    }
    return next(e)
  })

  // Plan mode: the footer's mode labels, read as they are drawn, and the
  // engine's own plan-mode notes as a request carries them.
  on('ui.render', { component: 'SessionMode' }, ($, e, next) => {
    setMood($, { plan: e.props.modes.some(label => /plan/i.test(label)) ? 1 : 0 })
    return next(e)
  })

  on('prompt.attachment', { type: 'plan_mode' }, ($, e, next) => {
    setMood($, { plan: 1 })
    return next(e)
  })

  on('prompt.attachment', { type: 'plan_mode_exit' }, ($, e, next) => {
    setMood($, { plan: 0 })
    return next(e)
  })

  on('session.start', async ($, e, next) => {
    try {
      music = (await $.store.get(MUSIC_KEY)) === true
    } catch {
      music = false
    }
    try {
      sceneShown = (await $.store.get(SCENE_KEY)) !== false
    } catch {
      sceneShown = true
    }

    const unpainted = problems.find(line => line.startsWith("Desktop won't paint"))

    if (unpainted !== undefined) {
      $.ui.toast(unpainted)
    }

    try {
      await $.command.register({
        name: 'cozy',
        description: 'Christmas room: preview a view (sofa, desk, wait, bench, think, board, tour, live), switch the lo-fi jazz (music), show or hide the terminal room (scene), or see the version and what is new (version, whatsnew)',
        argumentHint: 'sofa|desk|wait|bench|think|board|tour|live|music|scene|version|whatsnew',
        immediate: true,
      })
    } catch (error) {
      $.ui.log(String(error))
    }

    await applyTheme($)

    return next(e)
  })

  on('ui.render', { component: 'Backdrop' }, ($, e, next) => {
    if ((e.surface !== 'desktop' && e.surface !== 'mobile') || e.props.scene !== 'fireside') {
      return next(e)
    }

    const { Shader, Svg } = $.ui.resolve(e)

    // The desktop app plays the 3D room, seen by someone in it: on the sofa by
    // the fire when idle, at the desk while Claude works, at the whiteboard in
    // plan mode, walking between them. The flat SVG room shows on mobile, under
    // Reduce Motion, on a weak GPU, and if the shader can't run.
    return (
      <Shader module="./room.ts" values={preview ?? mood}>
        <Svg source={SCENE} alt="A cozy Christmas living room with a crackling fireplace, stockings and a decorated tree" isInteractive />
      </Shader>
    )
  })
}
