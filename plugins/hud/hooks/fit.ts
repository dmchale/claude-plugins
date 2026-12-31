// Plays over the still picture: keeps it around the message box, and draws the liquid and the figures
// of both orbs itself, so that a new figure needs no new picture. A new picture starts the shader
// afresh, and one that starts while a question is open isn't told where the message box is.
import {
  abs, buffer, clamp, composer, cos, dt, exp, floor, length, max, min, mix, picture, res, scene, shader, shapes, sin, size,
  step, table, time, values, vec2, vec3, vec4,
} from 'claude-code/shader'
import type { Buffer, vec2 as Vec2, vec4 as Vec4 } from 'claude-code/shader'

// `pane` and `box`: the widths the picture was laid out for, in points. They only change along with it.
// `health` and `mana`: percent left, below zero while unknown. `motion`: 1 for moving liquid, else 0.
// These change while it plays. `look`: the theme, 0 for Reliquary and 1 for Neon Coast; it brings a new picture.
const now = values({ pane: [0, 8184], box: [0, 1023], health: [-5, 100], mana: [-5, 100], motion: [0, 1], look: [0, 1] })

// The numbers down to the next rule are the ones in themes/, and have to stay the same. Where a table
// holds both themes, Reliquary's rows come first.
const MASK_SCALE = 1.6
const MASK_CELL = 140
const MASK_Y = 242
const DIGIT_SCALE = 1.5
const DIGIT_CELL = 36
const DIGIT_Y = 76
const GROUND = table([[14 / 255, 13 / 255, 16 / 255, 1], [15 / 255, 11 / 255, 20 / 255, 1]])
// How wide each of 0123456789%- is.
const ADVANCE = table([23.8, 16.7, 21.3, 21.3, 22.1, 20.4, 22, 18.8, 23, 22, 29.9, 12.9, 20, 20, 20, 20, 20, 20, 20, 20, 20, 20, 30, 10])
// Six colors from brim to bottom, for each theme: the red orb's, its warning, the blue orb's.
const LIQUID = table([
  [1, 0.361, 0.275], [0.769, 0.043, 0.137], [0.396, 0.012, 0.086], [0.588, 0.024, 0.082], [1, 0.161, 0.106], [1, 0.694, 0.302],
  [0.451, 0.012, 0.067], [0.565, 0.027, 0.031], [0.741, 0.071, 0.028], [0.905, 0.188, 0.044], [1, 0.444, 0.161], [1, 0.933, 0.545],
  [0.322, 0.859, 1], [0.082, 0.42, 0.929], [0.024, 0.145, 0.569], [0.027, 0.235, 0.796], [0, 0.553, 1], [0.569, 0.961, 1],
  [1, 0.714, 0.455], [1, 0.459, 0.384], [1, 0.271, 0.412], [0.918, 0.09, 0.424], [0.675, 0.055, 0.392], [0.325, 0.051, 0.271],
  [0.29, 0, 0.047], [0.49, 0, 0.063], [0.722, 0, 0.078], [0.902, 0, 0.071], [1, 0.071, 0.094], [1, 0.227, 0.11],
  [0.514, 1, 0.945], [0.114, 0.91, 0.902], [0, 0.737, 0.851], [0.063, 0.482, 0.82], [0.125, 0.259, 0.643], [0.09, 0.118, 0.38],
])
const GLASS = table([[1, 1, 1, 0], [1, 1, 1, 0], [0.027, 0.008, 0.039, 0.16], [0.012, 0.004, 0.027, 0.64], [1, 0.737, 0.627, 0.24],
  [0.063, 0.047, 0.129, 0], [0.063, 0.047, 0.129, 0], [0.063, 0.047, 0.129, 0], [0.063, 0.047, 0.129, 0.2], [0.063, 0.047, 0.129, 0.35]])
// The empty glass from its middle out, three to a theme.
const HOLLOW = table([[0.216, 0.188, 0.227], [0.082, 0.071, 0.102], [0.02, 0.02, 0.039], [0.204, 0.125, 0.247], [0.125, 0.082, 0.18], [0.031, 0.031, 0.075]])
// The liquid's surface: the red orb's, then the blue one's.
const CREST = table([[1, 0.69, 0.576], [0.647, 0.973, 1], [1, 0.957, 0.741], [0.839, 1, 0.988]])
// The ring of low health, the figures and their outline.
const ALARM = table([[1, 0.4, 0.2], [1, 0.882, 0.302]])
const INK = table([[1, 0.957, 0.851], [1, 0.976, 0.941]])
const OUTLINE = table([[0.063, 0.031, 0.047], [0.063, 0.047, 0.129]])
// ---

// What each level was a frame ago (plus 10, as 0 means nothing is kept yet), and how stirred up it is.
const stirred: Buffer = buffer({ size: [1, 1], float: 32, filter: 'nearest' }, () => {
  const old = stirred.at(vec2(0, 0))
  const isKept = step(0.5, old.x)
  const calm = exp(-0.7 * dt)
  return vec4(
    now.health + 10,
    now.mana + 10,
    clamp(old.z * calm + abs(now.health + 10 - old.x) * 0.15, 0, 1) * isKept,
    clamp(old.w * calm + abs(now.mana + 10 - old.y) * 0.15, 0, 1) * isKept,
  )
})

const theme = () => step(0.5, now.look)

/** Where everything stands in the window, in points. */
const layout = () => {
  // Not `size`: the app caps the shader's picture at 1512 by 945 points' worth, so in a larger window
  // `size` falls short of the window. The message box's share of the window tells the real width.
  const share = composer.z - composer.x
  // Not told: the picture stands as drawn, with the figures it was drawn with.
  const isTold = step(0.02, share) * step(1, now.pane)
  const width = now.box / max(share, 0.02)
  const height = (width * size.y) / max(size.x, 1)
  // The picture is laid out for a pane that ends at the window's right edge. With a panel open on the
  // right the pane ends sooner, so all of it moves left.
  const off = ((composer.x + composer.z) / 2) * width - (width - now.pane / 2)
  // The app can hand over an old place for the message box. One that would put the pane past either
  // side of the window is surely old, so the picture stays put. A few points off is rounding.
  const isOld = max(step(12, off), step(width - now.pane + 24, -off))
  const shift = off * step(12, abs(off)) * (1 - isOld) * isTold
  // An orb's glass is 66 across the radius, at this scale, and its middle is this far from the pane's side.
  const gap = max(0, (now.pane - now.box) / 2)
  const dock = floor(max(1, min(360, gap - 20)) + 0.5)
  const scale = min(dock / 200, height / 245)
  return { isTold, width, height, shift, scale, dock, side: floor((gap - dock) / 2 + 0.5) + 106 * scale, start: width - now.pane }
}

const surface = picture(p => {
  const { isTold, width, height, shift, start } = layout()
  const x = p.uv.x * width - shift - start - now.pane / 2
  const y = p.uv.y * height
  // The stencils under the conversation are for reading, not for showing.
  if (isTold > 0.5 && abs(x) < 342 && y > 54 && y < 358) return GROUND.at(theme())
  // Past the pane's right edge there is no picture, only its last column over and over. A panel hides
  // that, but for one shut while a question is open: there it fades away.
  const past = clamp((x - now.pane / 2) / 140, 0, 1) * isTold
  return mix(scene.sample(vec2(p.uv.x - shift / width, p.uv.y)), GROUND.at(theme()), past)
})

// A square around each orb: all the work below is done there alone.
const REACH = 71
const orbs = shapes(
  { count: 6, instances: 2, cover: 0.1 },
  (vertex, instance) => {
    const { isTold, width, height, shift, scale, side, start } = layout()
    if (isTold < 0.5) return { hide: true }
    const right = vertex === 1 || vertex === 2 || vertex === 4 ? 1 : -1
    const up = vertex === 2 || vertex === 4 || vertex === 5 ? 1 : -1
    const x = start + shift + (instance === 0 ? side : now.pane - side) + right * REACH * scale
    const y = (96 + up * REACH) * scale
    return { at: vec2((x / width) * 2 - 1, (y / height) * 2 - 1), a: vec4(right * REACH, -up * REACH, instance, 0) }
  },
  p => orb(p.a.x, p.a.y, step(0.5, p.a.z)),
)

/** One orb, seen from the middle of its glass, down positive. */
function orb(u: number, v: number, isMana: number): Vec4 {
  const { width, height, scale, dock, start } = layout()
  const at = (px: number, py: number): Vec2 => vec2((px + start) / width, py / height)
  const middle = now.pane / 2
  const r = length(vec2(u, v))
  const fine = width / max(res.x, 1) / scale
  const left = mix(now.health, now.mana, isMana)
  const isLow = (1 - isMana) * step(-0.5, left) * step(left, 20.5)
  const stir = mix(stirred.at(vec2(0, 0)).z, stirred.at(vec2(0, 0)).w, isMana)

  // The empty glass.
  const isNeon = theme()
  // Reliquary's is lit from the upper left, Neon Coast's evenly.
  const deep = mix(clamp(length(vec2(u + 13.2, v + 23.8)) / 92.4, 0, 1), clamp(r / 66, 0, 1), isNeon)
  const hollow = isNeon * 3
  let c = mix(
    mix(HOLLOW.at(hollow), HOLLOW.at(hollow + 1), clamp(deep * 2, 0, 1)),
    HOLLOW.at(hollow + 2),
    clamp(deep * 2 - 1, 0, 1),
  )

  // The liquid: a slow swell, and a slosh from side to side for a while after the level moves.
  // Held still, nothing changes from one frame to the next, and the app soon all but stops drawing them.
  const isMoving = step(0.5, now.motion)
  const t = time * isMoving + 6 + isMana * 40
  const brim = left >= 99.9 ? -70 : 66 - 1.32 * left
  const slosh = isMoving * stir * 7 * (u / 66) * sin(t * 3.6)
  const swell = (1.7 + 1.6 * stir * isMoving) * sin(u * 0.055 + t * 1.15) + 0.8 * sin(u * 0.125 - t * 1.7)
  const swellBehind = 1.9 * sin(u * 0.06 - t * 0.9 + 2) + 0.7 * sin(u * 0.14 + t * 1.3)
  const under = v - (brim + slosh + swell)
  const underBack = v - (brim - 2.6 + slosh * 0.6 + swellBehind)
  const isFilled = step(0.2, left)
  const row = floor(mix(isLow * 6, 12, isMana) + isNeon * 18 + 0.5)
  const flow = 0.03 * sin(u * 0.05 + t * 0.5 + v * 0.04) + 0.02 * sin(u * 0.09 - t * 0.37 - v * 0.06)
  const band = clamp((v + 66) / 132 + flow, 0, 0.999) * 5
  const color = mix(LIQUID.at(row + floor(band)), LIQUID.at(row + floor(band) + 1), band - floor(band))
  const crest = CREST.at(isNeon * 2 + isMana)
  c = mix(c, mix(color, vec3(0, 0, 0), 0.45), clamp(underBack / fine + 0.5, 0, 1) * isFilled)
  c = mix(c, color, clamp(under / fine + 0.5, 0, 1) * isFilled)
  // Light caught just under the surface, then the surface itself.
  c = mix(c, crest, 0.22 * exp(-max(under, 0) / 7) * step(0, under) * isFilled)
  c = mix(c, crest, clamp((0.8 - abs(under)) / fine + 0.5, 0, 1) * 0.9 * isFilled)

  // Bubbles, each on its own slow way up.
  let sparks = 0
  for (let i = 0; i < 9; i++) {
    const rise = (t * (3.5 + 1.3 * (i % 3)) + i * 37) % 136
    const bx = 52 * sin(i * 2.4 + 0.6) + 2.5 * sin(t * 0.8 + i * 1.7)
    const near = length(vec2(u - bx, v - (68 - rise)))
    sparks = max(sparks, clamp((0.7 + 0.35 * (i % 4) - near) / fine + 0.5, 0, 1) * (0.25 + 0.08 * (i % 4)))
  }
  c = mix(c, vec3(1, 0.976, 0.816), sparks * clamp((under - 2) / 6, 0, 1) * isFilled)

  // The glass over it, and its shine.
  const ring = clamp(r / 66, 0, 0.999) * 4
  const glass = mix(GLASS.at(isNeon * 5 + floor(ring)), GLASS.at(isNeon * 5 + floor(ring) + 1), ring - floor(ring))
  c = mix(c, vec3(glass.x, glass.y, glass.z), glass.w)
  const mark = (cell: number): Vec4 =>
    scene.sample(at(middle + ((cell - 1) * MASK_CELL + clamp(u, -69, 69)) * MASK_SCALE, MASK_Y - clamp(v, -69, 69) * MASK_SCALE))
  const shine = mark(2)
  c = mix(c, vec3(1, 1, 1), clamp((shine.z * 255 - 16) / 24, 0, 1) * mix(0.76, 0.03, clamp((v + 59.7) / 32.7, 0, 1)))
  c = mix(c, vec3(1, 0.945, 0.82), clamp((shine.x * 255 - 14) / 24, 0, 1) * 0.56 * (1 - isNeon))

  // Claws, hood and captions lie over the glass: where they do, the picture shows.
  const covered = clamp((mark(isMana).z * 255 - 16) / 24, 0, 1)
  let shown = clamp((66 - r) / fine + 0.5, 0, 1) * (1 - covered)
  let over = mix(vec3(0, 0, 0), c, shown)
  // Low health rings the glass, breathing slowly, behind Neon Coast's flamingo.
  const alarm = isLow * clamp((1.5 - abs(r - 68)) / fine + 0.5, 0, 1) * (0.8 - 0.2 * cos(t * 1.8) * isMoving) * (1 - covered * isNeon)
  over = mix(over, ALARM.at(isNeon), alarm)
  shown = mix(shown, 1, alarm)

  // The figure, a glyph at a time: "72%", or "--" while unknown.
  const n = floor(left + 0.5)
  const isKnown = left > -0.5
  const first = !isKnown ? 11 : n >= 100 ? 1 : n >= 10 ? floor(n / 10) : n
  const second = !isKnown ? 11 : n >= 100 ? 0 : n >= 10 ? n % 10 : 10
  const third = n >= 100 ? 0 : 10
  const wide = (index: number) => ADVANCE.at(isNeon * 12 + index)
  const a = wide(first)
  const b = wide(second)
  const d = n >= 10 ? wide(third) : 0
  const e = n >= 100 ? wide(10) : 0
  const along = u + (a + b + d + e) / 2
  const isFirst = along < a
  const isSecond = along < a + b || n < 10
  const isThird = along < a + b + d || n < 100
  const glyph = isFirst ? first : isSecond ? second : isThird ? third : 10
  const center = isFirst ? a / 2 : isSecond ? a + b / 2 : isThird ? a + b + d / 2 : a + b + d + e / 2
  const gu = along - center
  const gv = v - (dock >= 240 ? 9 : 12)
  if (abs(gu) < 17.5 && gv > -30 && gv < 10) {
    const ink = scene.sample(at(middle + ((glyph - 5.5) * DIGIT_CELL + gu) * DIGIT_SCALE, DIGIT_Y - gv * DIGIT_SCALE))
    const outline = clamp((ink.x * 255 - 14) / 24, 0, 1)
    over = mix(over, OUTLINE.at(isNeon), outline)
    over = mix(over, INK.at(isNeon), clamp((ink.z * 255 - 16) / 24, 0, 1))
    shown = mix(shown, 1, outline)
  }
  return vec4(over, shown)
}

export default shader({ fps: 30, passes: [stirred, surface, orbs] })
