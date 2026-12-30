// Builds the tide pool SVG once, so the mod ships it as a constant string.
import { writeFileSync } from 'node:fs'

const r = n => Math.round(n * 10) / 10

// A five-armed starfish with soft arm tips.
function starfish(cx, cy, outer, inner, turn) {
  const pts = []
  for (let i = 0; i < 10; i++) {
    const a = turn + (i * Math.PI) / 5
    const rad = i % 2 === 0 ? outer : inner
    pts.push([cx + Math.cos(a) * rad, cy + Math.sin(a) * rad])
  }
  // Rounded star: quadratic curves through the inner points, controls at the tips.
  let d = ''
  for (let i = 0; i < 10; i += 2) {
    const tip = pts[i]
    const prev = pts[(i + 9) % 10]
    const next = pts[(i + 1) % 10]
    if (i === 0) d += `M${r(prev[0])} ${r(prev[1])}`
    d += `Q${r(tip[0])} ${r(tip[1])} ${r(next[0])} ${r(next[1])}`
  }
  return d + 'Z'
}

// Dots down each arm of the starfish.
function starDots(cx, cy, outer, turn) {
  let out = ''
  for (let i = 0; i < 5; i++) {
    const a = turn + (i * 2 * Math.PI) / 5
    for (const f of [0.35, 0.55, 0.72]) {
      out += `<circle cx="${r(cx + Math.cos(a) * outer * f)}" cy="${r(cy + Math.sin(a) * outer * f)}" r="${r(3.2 - f * 2)}"/>`
    }
  }
  return out
}

// An anemone seen from above: tentacles around a mouth.
function anemone(cx, cy, n, len) {
  let d = ''
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2
    const bend = 0.25
    const x1 = cx + Math.cos(a) * 14
    const y1 = cy + Math.sin(a) * 14
    const xc = cx + Math.cos(a + bend) * (len * 0.6)
    const yc = cy + Math.sin(a + bend) * (len * 0.6)
    const x2 = cx + Math.cos(a) * len
    const y2 = cy + Math.sin(a) * len
    d += `M${r(x1)} ${r(y1)}Q${r(xc)} ${r(yc)} ${r(x2)} ${r(y2)}`
  }
  return d
}

// The same "random" numbers every run, so the file only changes when this does.
function seeded(seed) {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = s
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// Light lines on the sand: a net of bent strands between jittered points,
// so the cells come out uneven, as caustics do.
function causticLines() {
  const rand = seeded(7)
  const step = 92
  const cols = Math.ceil(1760 / step)
  const rows = Math.ceil(1160 / step)
  const pts = []
  for (let j = 0; j <= rows; j++) {
    const row = []
    for (let i = 0; i <= cols; i++) {
      row.push([-80 + i * step + (rand() - 0.5) * step * 0.8, -80 + j * step + (rand() - 0.5) * step * 0.8])
    }
    pts.push(row)
  }
  let d = ''
  const strand = (a, b) => {
    const mx = (a[0] + b[0]) / 2
    const my = (a[1] + b[1]) / 2
    const bend = (rand() - 0.5) * step * 0.6
    // Bend across the strand's own direction.
    const dx = b[0] - a[0]
    const dy = b[1] - a[1]
    const len = Math.hypot(dx, dy) || 1
    d += `M${r(a[0])} ${r(a[1])}Q${r(mx - (dy / len) * bend)} ${r(my + (dx / len) * bend)} ${r(b[0])} ${r(b[1])}`
  }
  for (let j = 0; j <= rows; j++) {
    for (let i = 0; i <= cols; i++) {
      if (i < cols) strand(pts[j][i], pts[j][i + 1])
      if (j < rows) strand(pts[j][i], pts[j + 1][i])
    }
  }
  return d
}

const sandRipples = [180, 330, 470, 610, 760, 880]
  .map((y, i) => {
    const off = i % 2 === 0 ? 0 : 90
    return `M-60 ${y}C${200 + off} ${y - 30} ${450 + off} ${y + 30} ${800 + off} ${y}S${1300 + off} ${y - 28} 1680 ${y + 6}`
  })
  .join('')

const pebbles = [
  [300, 150, 24, 15, 1], [348, 182, 15, 10, 2], [404, 128, 10, 7, 3], [262, 196, 9, 6, 2],
  [1186, 868, 19, 12, 1], [1138, 906, 12, 8, 3], [1252, 846, 9, 6, 2],
  [96, 872, 17, 11, 2], [150, 905, 10, 7, 1], [1502, 148, 15, 10, 3], [1458, 112, 9, 6, 1],
  [64, 520, 12, 8, 3], [1544, 488, 14, 9, 1], [1560, 540, 8, 5, 2],
]
  .map(([cx, cy, rx, ry, k], i) => `<ellipse class="pb${k}" cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" transform="rotate(${(i * 37) % 70 - 35} ${cx} ${cy})"/>`)
  .join('')

const STAR_TURN = -Math.PI / 2 + 0.3
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 1000" preserveAspectRatio="xMidYMid slice">
<defs>
<radialGradient id="floor" cx="50%" cy="48%" r="75%">
<stop offset="0" class="f0"/><stop offset="0.55" class="f1"/><stop offset="1" class="f2"/>
</radialGradient>
<radialGradient id="sheen" cx="22%" cy="14%" r="60%">
<stop offset="0" class="s0"/><stop offset="1" class="s1"/>
</radialGradient>
</defs>
<style>
.f0{stop-color:#efe6cc}.f1{stop-color:#d3e6da}.f2{stop-color:#8fbdb5}
.s0{stop-color:#ffffff;stop-opacity:0.45}.s1{stop-color:#ffffff;stop-opacity:0}
.ripple{fill:none;stroke:#b9a77f;stroke-width:3;opacity:0.22}
.caustics{fill:none;stroke:#ffffff;stroke-width:2.4;stroke-linecap:round;opacity:0.3}
.rock{fill:#7f9d95}.rock2{fill:#94b2aa}.rockhi{fill:#a9c4bc}
.pb1{fill:#9aaba3}.pb2{fill:#c4b89b}.pb3{fill:#7d948d}
.kelp{fill:none;stroke:#5b8a4a;stroke-linecap:round}.kelphi{fill:none;stroke:#8bb672;stroke-linecap:round;stroke-width:3;opacity:0.7}
.star{fill:#e07b55}.stardots{fill:#f6c2a0}
.anem{fill:none;stroke:#d77fa0;stroke-width:5;stroke-linecap:round}.anemc{fill:#b85a7e}
.bub{fill:none;stroke:#ffffff;stroke-width:2;opacity:0.6}
.tint{fill:#3aa39c;opacity:0.07}
@media (prefers-color-scheme: dark){
.f0{stop-color:#183a40}.f1{stop-color:#10292f}.f2{stop-color:#06131a}
.s0{stop-color:#bfe3ff;stop-opacity:0.16}
.ripple{stroke:#2c4d52;opacity:0.4}
.caustics{stroke:#bfe6ff;opacity:0.1}
.rock{fill:#0b1d23}.rock2{fill:#10262d}.rockhi{fill:#173239}
.pb1{fill:#21383d}.pb2{fill:#2d3f3c}.pb3{fill:#1a2f34}
.kelp{stroke:#24452f}.kelphi{stroke:#37603f;opacity:0.6}
.star{fill:#8c4b3a}.stardots{fill:#a8705a}
.anem{stroke:#7d4a63}.anemc{fill:#5a3248}
.bub{stroke:#bfe6ff;opacity:0.35}
.tint{fill:#1b6f78;opacity:0.12}
}
.caustics{animation:drift 36s ease-in-out infinite alternate}
.sway{transform-box:fill-box;transform-origin:50% 100%;animation:sway 11s ease-in-out infinite alternate}
.sway.b{animation-duration:13s;animation-delay:-4s}
.sway.c{animation-duration:9s;animation-delay:-7s}
.bub{animation:rise 16s linear infinite}
.bub.b{animation-delay:-6s}.bub.c{animation-delay:-11s}
@keyframes drift{from{transform:translate(0px,0px)}to{transform:translate(-46px,24px)}}
@keyframes sway{from{transform:rotate(-3deg)}to{transform:rotate(3deg)}}
@keyframes rise{0%{transform:translateY(0px);opacity:0}15%{opacity:0.6}100%{transform:translateY(-220px);opacity:0}}
</style>
<rect width="1600" height="1000" fill="url(#floor)"/>
<path class="ripple" d="${sandRipples}"/>
<path class="caustics" d="${causticLines()}"/>
<path class="rock" d="M-40 -40L390 -40C372 38 306 92 232 112C160 132 122 192 62 212C22 224 -18 204 -40 192Z"/>
<path class="rockhi" d="M40 -40L250 -40C236 10 196 46 140 60C96 71 64 96 30 104C10 72 18 20 40 -40Z"/>
<path class="rock" d="M1640 1040L1176 1040C1196 958 1258 918 1330 898C1402 878 1442 818 1502 798C1562 780 1612 798 1640 818Z"/>
<path class="rockhi" d="M1640 1040L1420 1040C1430 990 1470 950 1530 930C1580 914 1620 900 1640 896Z"/>
<path class="rock2" d="M1640 -40L1446 -40C1466 22 1518 52 1570 62C1610 70 1630 92 1640 112Z"/>
<path class="rock2" d="M-40 1040L304 1040C284 988 222 958 150 954C80 950 20 920 -40 898Z"/>
${pebbles}
<g class="sway"><path class="kelp" stroke-width="16" d="M150 1040C140 900 176 820 160 700C150 620 170 560 165 500"/><path class="kelphi" d="M156 1000C150 900 178 820 164 712"/></g>
<g class="sway b"><path class="kelp" stroke-width="12" d="M196 1040C206 920 180 840 200 740C215 660 195 610 205 560"/><path class="kelphi" d="M200 1000C208 920 186 846 204 752"/></g>
<g class="sway c"><path class="kelp" stroke-width="10" d="M240 1040C230 950 256 880 245 800"/></g>
<g class="sway b"><path class="kelp" stroke-width="14" d="M1420 1040C1430 920 1400 840 1415 740C1425 670 1405 620 1412 560"/><path class="kelphi" d="M1424 990C1430 910 1404 840 1418 752"/></g>
<g class="sway c"><path class="kelp" stroke-width="10" d="M1466 1040C1456 940 1480 870 1470 780"/></g>
<path class="star" d="${starfish(1322, 214, 50, 19, STAR_TURN)}"/>
<g class="stardots">${starDots(1322, 214, 50, STAR_TURN)}</g>
<path class="anem" d="${anemone(1520, 330, 22, 40)}"/>
<circle class="anemc" cx="1520" cy="330" r="13"/>
<path class="anem" d="${anemone(84, 360, 18, 32)}"/>
<circle class="anemc" cx="84" cy="360" r="10"/>
<circle class="bub" cx="176" cy="640" r="6"/>
<circle class="bub b" cx="204" cy="700" r="4"/>
<circle class="bub c" cx="1418" cy="610" r="5"/>
<rect width="1600" height="1000" fill="url(#sheen)"/>
<rect class="tint" width="1600" height="1000"/>
</svg>`

const ts = `// The tide pool, drawn once as a constant. It shows by itself on the phone,
// under Reduce Motion, and wherever the water shader doesn't play.
// Generated by make-svg.mjs; edit that and run it again.
export const POOL_SVG = ${JSON.stringify(svg)}
`
writeFileSync(process.argv[2], ts)
console.log('svg chars', svg.length)
