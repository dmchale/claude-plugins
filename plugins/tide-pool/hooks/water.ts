// The water over the tide pool, played on the GPU by the desktop app.
// The pool itself is the Svg beneath (`scene`); this bends and lights it.
// - Light drifts across the sand, so slowly that no spot brightens and dims
//   more than once every several seconds.
// - A moving pointer presses a small dimple into the surface, ringed with a
//   thin bright edge, and leaves a wake in the water: two narrow arms of small
//   waves that open in a V of about 15 degrees behind it, stay where they were
//   made, and drift outward as they fade, in under a second.
// - Each press sends out one ring, gone within a second.
import {
  abs,
  buffer,
  clamp,
  composer,
  cos,
  dot,
  dt,
  exp,
  first,
  frame,
  fresh,
  length,
  max,
  mix,
  mod,
  picture,
  pointers,
  pow,
  scene,
  shader,
  sin,
  size,
  smoothstep,
  step,
  still,
  time,
  vec2,
  vec3,
  vec4,
} from 'claude-code/shader'
import type { Buffer } from 'claude-code/shader'

// The wake's arms lean out from the pointer's path by LEAN for every point of
// path behind it, and drift outward at SPREAD points a second. Together, at a
// brisk pace, the V opens about 15 degrees; a slow pointer's opens a little wider.
const LEAN = 0.1
const SPREAD = 20
// How long, in seconds, the wake lasts: full until FADE_FROM, gone by FADE_TO.
// A fast pointer's wake reaches a few hundred points behind it in that time.
const FADE_FROM = 0.3
const FADE_TO = 0.9
// Half the width of an arm's crest where it starts, in points (it broadens as
// it drifts out), and the gap to the fainter ripple just inside it.
const ARM = 3
const RIPPLE = 8
// How far, in points, the waves shift the sand seen through them.
const WAVE_BEND = 9
// The dimple under the pointer: its radius in points, and how far it bends the sand.
const DIMPLE = 11
const DIMPLE_BEND = 60
// How quickly the dimple relaxes once the pointer stops: at 4, mostly gone in
// about three quarters of a second.
const LINGER = 4
// How fast the pointer must move, in points a second, for the full effect.
const FULL = 400
// How many points of the pointer's path the water remembers, one every other
// frame: at 30 frames a second, just over a second, past FADE_TO.
const SPAN = 16
// The path's length is kept modulo this, so the numbers stay small.
const WRAP = 65536

// The pointer the water follows: the one hovering, or else any that's there.
// Its position now and last frame, whether it's over part of the app, and
// whether there's one at all. Every pass that needs it works it out the same way.
function follow(): { at: vec2; was: vec2; over: number; found: number } {
  let at = vec2(0)
  let was = vec2(0)
  let over = 0
  let found = 0
  for (const q of pointers) {
    const take = (1 - step(0.0001, q.gone)) * (1 - q.down) * (1 - found)
    at = vec2(mix(at, q.at, take))
    was = vec2(mix(was, q.was, take))
    over = mix(over, q.over, take)
    found = max(found, take)
  }
  for (const q of pointers) {
    const take = (1 - step(0.0001, q.gone)) * (1 - found)
    at = vec2(mix(at, q.at, take))
    was = vec2(mix(was, q.was, take))
    over = mix(over, q.over, take)
    found = max(found, take)
  }

  return { at, was, over, found }
}

// The pointer's recent path, newest first: where it is now, then one texel
// every other frame, each (x, y, time, distance travelled). The time is
// negative while the pointer was over part of the app, where the wake is fainter.
const trail: Buffer = buffer({ size: [SPAN, 1], float: 32, filter: 'nearest' }, p => {
  const { at, over, found } = follow()
  const last = trail.at(vec2(0, 0))
  // With no pointer on the window, hold still: no movement makes no wake.
  const now = vec2(mix(last.xy, at, found))
  const travelled = mod(last.w + length(vec2(now - last.xy)), WRAP)
  const stamp = over > 0.5 ? -time : time

  if (first || fresh) {
    return vec4(now, time, 0)
  }
  if (p.cell.x < 0.5) {
    return vec4(now, stamp, travelled)
  }

  // Every other frame the path moves along one texel; in between it holds.
  return mod(frame, 2) < 0.5 ? trail.at(vec2(p.cell.x - 1, 0)) : trail.at(p.cell)
})

// How hard the pointer presses on the water, for the dimple: (x, y, over,
// strength). The strength rises at once and relaxes slowly.
const touch: Buffer = buffer({ size: [1, 1], float: 32, filter: 'nearest' }, () => {
  const { at, was, over, found } = follow()
  const moved = length(vec2(at - was)) / max(dt, 0.001)
  // A jump, such as the pointer leaving the window and coming back elsewhere, isn't movement.
  const now = smoothstep(30, FULL, moved) * found * (1 - step(6000, moved))
  const last = touch.at(vec2(0, 0)).w
  const eased = mix(last, now, now > last ? 1 - exp(-dt * 12) : 1 - exp(-dt * LINGER))

  return first || fresh ? vec4(at, over, 0) : vec4(at, over, eased)
})

// Drifting light at half resolution: thin bright lines where two slow waves cancel.
const light: Buffer = buffer({ scale: 0.5 }, p => {
  const t = time * (1 - still)
  const c = vec2(p.point / 95)
  const w1 = sin(c.x * 1.6 + t * 0.31 + sin(c.y * 1.2 - t * 0.19) * 1.4)
  const w2 = sin(c.y * 1.8 - t * 0.27 + sin(c.x * 1.1 + t * 0.15) * 1.4)

  return vec4(pow(clamp(1 - abs(w1 + w2) * 0.6, 0, 1), 5), 0, 0, 1)
})

// The wake, at about a third of full resolution: how high the water stands.
const wake: Buffer = buffer({ scale: 0.35, float: 16 }, p => {
  const head = trail.at(vec2(0, 0))
  let newer = head
  let height = 0

  // Each piece of the path, from the pointer backwards.
  for (let i = 1; i < SPAN; i += 1) {
    const older = trail.at(vec2(i, 0))
    const run = vec2(newer.xy - older.xy)
    const reach = max(dot(run, run), 0.0001)
    const raw = dot(vec2(p.point - older.xy), run) / reach
    const along = clamp(raw, 0, 1)
    const off = length(vec2(p.point - (older.xy + run * along)))

    // When the pointer passed here, and how much path lies between here and it.
    const age = time - mix(abs(older.z), abs(newer.z), along)
    const behind = mod(head.w - older.w, WRAP) - mod(newer.w - older.w, WRAP) * along

    // A wake needs movement: none from a pointer at rest, and none from a jump.
    const span = max(abs(newer.z) - abs(older.z), 0.001)
    const speed = length(run) / span
    const power = smoothstep(20, FULL, speed) * (1 - step(9000, speed)) * mix(1, 0.6, step(older.z, 0))

    // Each arm: a crest out at the V's edge, and a fainter ripple just inside
    // it, broadening as they drift out.
    const out = LEAN * behind + SPREAD * age
    const width = ARM + out * 0.08
    const crest = (off - out) / width
    const inner = (off - out + RIPPLE) / width
    const waves = max(exp(-crest * crest), exp(-inner * inner) * 0.45)
    // Counted only beside this piece of path, so the arms stay clean.
    const beside = 1 - smoothstep(0, 0.4, max(-raw, raw - 1))
    const fade = 1 - smoothstep(FADE_FROM, FADE_TO, age)
    height = max(height, waves * fade * beside * power)

    newer = older
  }

  return vec4(height, 0, 0, 1)
})

// Drawn below the display's own sharpness: most of it is seen
// through frosted glass, and any sharper, a weak GPU cannot play it at all.
const water: Buffer = buffer({ scale: 0.7 }, p => {
  const t = time * (1 - still)

  // Less of everything over the message box, where the person is typing.
  const inBox =
    step(composer.x, p.uv.x) * step(p.uv.x, composer.z) * step(composer.y, p.uv.y) * step(p.uv.y, composer.w)
  const calm = 1 - inBox * 0.7

  // The wake's slope bends the sand beneath, as a real surface would.
  const height = wake.sample(p.uv).x
  const ex = wake.sample(vec2(p.uv.x + 1 / wake.size.x, p.uv.y)).x - height
  const ey = wake.sample(vec2(p.uv.x, p.uv.y + 1 / wake.size.y)).x - height
  const waveShift = vec2(vec2(ex, ey) * WAVE_BEND * calm)

  // The dimple: a soft cup under the pointer with a thin bright rim, a little
  // fainter over the app's panels.
  const spot = touch.at(vec2(0, 0))
  const press = spot.w * mix(1, 0.7, spot.z) * calm
  const rel = vec2(p.point - spot.xy)
  const far = length(rel)
  const k = far / DIMPLE
  const cup = exp(-k * k)
  const dimpleShift = vec2((rel / max(far, 0.001)) * ((2 * k * cup) / DIMPLE) * press * DIMPLE_BEND)
  const edge = (far - DIMPLE * 1.15) / 2.5
  const rim = exp(-edge * edge) * press

  // One ring a press. Several quick presses share the brightness, so fast
  // clicking never adds up to a flicker.
  let presses = 0
  for (const q of pointers) {
    presses = presses + q.down * (1 - step(0.95, q.age))
  }
  let ring = 0
  for (const q of pointers) {
    const ringGap = (length(vec2(p.point - q.at)) - q.age * 170) / 4.5
    const band = exp(-ringGap * ringGap)
    const fading = 1 - smoothstep(0.5, 0.95, q.age)
    ring = max(ring, band * q.down * fading * mix(1, 0.45, q.over))
  }
  ring = ring / max(presses, 1)

  // The whole pool sways a hair, as water over sand does.
  const sway = vec2(sin(t * 0.4 + p.uv.y * 9), cos(t * 0.35 + p.uv.x * 9)) * 0.0007
  const shift = vec2(waveShift + dimpleShift)
  const bend = vec2(shift.x / max(size.x, 1), shift.y / max(size.y, 1))
  const base = scene.sample(vec2(p.uv + bend + sway))

  // The waves and the rim catch the light; the cup's middle dims only faintly.
  const glints = light.sample(p.uv).x
  const lift = glints * 0.2 + height * 0.14 * calm + rim * 0.08 - cup * press * 0.04 + ring * 0.28 * calm
  const lit = vec3(clamp(base.rgb * (1 + lift) + glints * 0.03 * base.a, 0, base.a))

  return vec4(lit, base.a)
})

const surface = picture(p => water.sample(p.uv))

export default shader({ fps: 30, passes: [trail, touch, light, wake, water, surface] })
