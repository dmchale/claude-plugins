import type { EngineInterface, Register, RenderElement, ThemeSetArgs } from 'claude-code'

// Tested against the whole box after each edit, so a typo fixed on the way still counts.
const PHRASES = [
  /dungeon\s+crawler\s+carl/i,
  /my\s+brother\s+in\s+carl/i,
  /mongo\s+is\s+appalled/i,
  // goddamit, goddammit, goddamnit, "god damn it, donut"
  /god\W*dam+n?\W*it\W+donut/i,
  // A word of its own, and finished: typing dcc-sprite-art or dcc.exe passes through a bare "dcc".
  /(?<![\w\\/.-])dcc(?=[\s?!,;:)"']|\.\s)/i,
]
const PLUGIN = 'glurp-glurp'
const SCENE = 'glurp'
const W = 1600
const H = 900
const HOLD = 1 // seconds of tilting
const LEAD = 0.35 // invisible lead-in, so the backdrop can finish loading before the intro starts

const LINGER = 1.5 // seconds the finished, invisible scene stays up, in case the app started it late

// One animation drives the whole sticker. A stop is [seconds, x, y, scale, rotate, easing-after].
type Stop = [number, number, number, number, number, string?]
type Fade = [number, number] // [seconds, opacity]
type Fx = { dur: number; move: Stop[]; fade?: Fade[] }

const rand = (a: number, b: number) => a + Math.random() * (b - a)
const pick = <T,>(xs: T[]): T => xs[Math.floor(Math.random() * xs.length)]!
const r0 = (n: number) => Math.round(n)

const focal = () => ({ x: r0(rand(-550, 550)), y: r0(rand(-280, 280)) })
const edge = () =>
  pick([
    { x: -1300, y: r0(rand(-300, 300)) },
    { x: 1300, y: r0(rand(-300, 300)) },
    { x: r0(rand(-500, 500)), y: -800 },
    { x: r0(rand(-500, 500)), y: 800 },
  ])

const SNAP = 'cubic-bezier(.2,.9,.3,1)'
const IN = 'cubic-bezier(.6,0,.9,.4)'
const SOFT = 'cubic-bezier(.45,0,.55,1)'

const intros: (() => Fx)[] = [
  // grows from a random focal point
  () => { const f = focal(); return { dur: 0.55, move: [[0, f.x, f.y, 0.01, -25, SNAP], [0.3, 0, 0, 1.08, 3, SNAP], [0.55, 0, 0, 1, 0]], fade: [[0, 0], [0.12, 1]] } },
  // zips in from off-screen
  () => { const e = edge(); return { dur: 0.45, move: [[0, e.x, e.y, 1, r0(rand(-30, 30)), SNAP], [0.45, 0, 0, 1, 0]] } },
  // pops out of nowhere
  () => ({ dur: 0.4, move: [[0, 0, 0, 0.01, -10, SNAP], [0.24, 0, 0, 1.3, 6], [0.4, 0, 0, 1, 0]], fade: [[0, 0], [0.1, 1]] }),
  // drops in with a bounce
  () => ({ dur: 0.6, move: [[0, 0, -800, 1, 0, IN], [0.36, 0, 30, 1, 0], [0.48, 0, -12, 1, 0], [0.6, 0, 0, 1, 0]] }),
]
// Every outro ends fully transparent, so the sticker is already invisible when the backdrop goes.
const outros: (() => Fx)[] = [
  // zips off-screen
  () => { const e = edge(); return { dur: 0.45, move: [[0, 0, 0, 1, 0, IN], [0.45, e.x, e.y, 1, r0(rand(-40, 40))]], fade: [[0.44, 1], [0.45, 0]] } },
  // shrinks into a random focal point
  () => { const f = focal(); return { dur: 0.5, move: [[0, 0, 0, 1, 0, IN], [0.5, f.x, f.y, 0.01, 25]], fade: [[0, 1], [0.5, 0]] } },
  // blasts toward the viewer
  () => ({ dur: 0.38, move: [[0, 0, 0, 1, 0, IN], [0.38, 0, 0, 4, 0]], fade: [[0, 1], [0.38, 0]] }),
  // spins away like a coin
  () => ({ dur: 0.45, move: [[0, 0, 0, 1, 0, IN], [0.45, 0, 0, 0.01, 540]], fade: [[0, 1], [0.45, 0]] }),
]

// The sticker itself: four text layers (two lines each), fills only where a stroke is not needed.
const STICKER = (() => {
  const font =
    `font-family="Montserrat, Arial Black, Helvetica Neue, Impact, sans-serif" font-weight="900" ` +
    `font-size="215" letter-spacing="-8" text-anchor="middle" stroke-linejoin="round"`
  const layers = [
    { d: 9, fill: '#ffffff', sw: 64 },
    { d: 9, fill: '#000000', sw: 36 },
    { d: 9, fill: '#f6ee1b', sw: 0 },
    { d: 0, fill: '#08a8e8', sw: 0 },
  ]
  return layers
    .map(l => {
      const stroke = l.sw ? ` stroke="${l.fill}" stroke-width="${l.sw}"` : ''
      const x = Math.round(l.d * 0.67)
      return (
        `<text ${font} fill="${l.fill}"${stroke}>` +
        `<tspan x="${x}" y="${-35 + l.d}">GLURP!</tspan><tspan x="${x}" y="${170 + l.d}">GLURP!</tspan></text>`
      )
    })
    .join('')
})()

const pct = (t: number, total: number) => ((t / total) * 100).toFixed(3) + '%'

type Scene = { style: string; sticker: string; svg: string; seconds: number }

/** One full animation, intro and outro chosen at random; `sticker` is centered on 0,0. */
function buildScene(): Scene {
  const inFx = pick(intros)()
  const outFx = pick(outros)()
  const tIn = LEAD + inFx.dur
  const tOut = tIn + HOLD
  const total = tOut + outFx.dur

  const first = inFx.move[0]!
  const wobble: Stop[] = [0, 0.2, 0.4, 0.6, 0.8, 1].map((k, i) => [
    tIn + k * HOLD, 0, 0, 1, [0, -9, 9, -5, 3, 0][i]!, SOFT,
  ])
  const stops: Stop[] = [
    [0, first[1], first[2], first[3], first[4]], // waits, invisible, at the intro's first pose
    ...inFx.move.map((s): Stop => [LEAD + s[0], s[1], s[2], s[3], s[4], s[5]]),
    ...wobble.slice(1).map((s): Stop => s),
    ...outFx.move.map((s): Stop => [tOut + s[0], s[1], s[2], s[3], s[4], s[5]]),
  ]
  // wobble's first stop equals the intro's last; skip the duplicate by dropping it above (slice(1))
  const move = stops
    .map(([t, x, y, s, r, ease]) => {
      const e = ease ? `animation-timing-function:${ease};` : ''
      return `${pct(t, total)}{transform:translate(${x}px,${y}px) scale(${s}) rotate(${r}deg);${e}}`
    })
    .join('')

  const fadeStops: Fade[] = [
    [0, 0],
    [LEAD - 0.01, 0],
    ...(inFx.fade ? inFx.fade.map((f): Fade => [LEAD + f[0], f[1]]) : [[LEAD, 1] as Fade]),
    ...(outFx.fade ? outFx.fade.map((f): Fade => [tOut + f[0], f[1]]) : []),
    [total, 0],
  ]
  const fade = fadeStops.map(([t, o]) => `${pct(t, total)}{opacity:${o}}`).join('')

  // Visible at rest: the app takes the animation out for reduced motion, or holds the scene still.
  // The names are long because the sticker may share a document with another plugin's drawing.
  const style =
    `<style>.glurp{opacity:1;transform-origin:0 0;animation:glurp-move ${total.toFixed(3)}s linear both,glurp-fade ${total.toFixed(3)}s linear both}` +
    `@keyframes glurp-move{${move}}@keyframes glurp-fade{${fade}}</style>`
  const sticker = `<g class="glurp"><g transform="scale(0.9)">${STICKER}</g></g>`
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}">${style}` +
    `<g transform="translate(${W / 2} ${H / 2})">${sticker}</g></svg>`
  return { style, sticker, svg, seconds: total }
}

/** Another plugin's SVG with the sticker drawn on top, or undefined where it has no viewBox to go by. */
function stickOnto(source: string, isPhone: boolean): string | undefined {
  const box = /^[^>]*?<svg\b[^>]*?\sviewBox=["']([^"']+)["']/.exec(source)?.[1]
  const [x, y, w, h] = (box ?? '').trim().split(/[\s,]+/).map(Number)
  const end = source.lastIndexOf('</svg>')
  if (x === undefined || y === undefined || !w || !h || end < 0) return undefined
  // A wide scene that fills a phone shows only its middle, so the sticker is drawn smaller there.
  const size = Math.min(w / W, h / H) * (isPhone ? 0.5 : 1)
  const at = `translate(${x + w / 2} ${y + h / 2}) scale(${size.toFixed(4)})`
  return `${source.slice(0, end)}${scene.style}<g transform="${at}">${scene.sticker}</g></svg>`
}

/** The sticker with nothing behind it, for a theme to lay over its own scene. */
function stickerAlone(isPhone: boolean): string {
  const blank = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}"></svg>`
  return stickOnto(blank, isPhone) ?? scene.svg
}

let scene = buildScene() // built ahead of time; a fresh one is prepared after each play
let isArmed = true
let isShowing = false

// The session holds one theme, with no stack: setting ours replaces whatever stands. So we note
// what other plugins set, to give it back.
let standing: ThemeSetArgs | undefined
// Another plugin's scene has been drawn by an app. Only its owner can set a scene so that it draws,
// so we never replace one: the sticker is drawn into it.
let isTheirSceneDrawn = false
// Our own theme is up, and no other plugin has set or cleared one since.
let isOursUp = false

const hasScene = (theme: ThemeSetArgs | undefined) =>
  typeof theme?.backdrop === 'object' && 'scene' in theme.backdrop

async function giveBack($: EngineInterface) {
  if (!isOursUp) return
  isOursUp = false
  await (standing ? $.theme.set(standing) : $.theme.clear())
}

async function play($: EngineInterface) {
  if (isShowing) return
  isShowing = true

  const isOverTheirs = isTheirSceneDrawn || hasScene(standing)
  let isDrawn = isTheirSceneDrawn
  if (isOverTheirs) {
    $.ui.invalidate('ui.render')
  } else {
    // Lightly frosted panels, so the sticker shows through; the rest of a standing theme stays.
    isOursUp = true
    const set = await $.theme
      .set({ ...standing, backdrop: { scene: SCENE, glass: { blur: 0, opacity: 0.3 } } })
      .catch(() => ({ isDrawn: false }))
    isDrawn = set.isDrawn
  }
  if (!isDrawn) {
    // Undrawn, our theme would still stand, and show up on a phone that joins later.
    await giveBack($).catch(() => {})
    isShowing = false
    $.ui.toast('GLURP! GLURP!')
    return
  }
  $.clock.after(Math.round((scene.seconds + LINGER) * 1000), () => {
    void giveBack($)
      .catch(() => {})
      .finally(() => {
        scene = buildScene()
        isShowing = false
        if (isOverTheirs) $.ui.invalidate('ui.render')
      })
  })
}

// fires once when a phrase appears; re-arms once the box holds none
function watch($: EngineInterface, text: string) {
  const has = PHRASES.some(p => p.test(text))
  if (has && isArmed) {
    isArmed = false
    void play($)
  } else if (!has) {
    isArmed = true
  }
}

/** The one Svg a scene is made of: bare, or the still picture under a Shader. */
function svgOf(tree: RenderElement): { source: string; alt: string } | undefined {
  if (tree.type === 'Svg') return tree.props
  if (tree.type !== 'Shader') return undefined
  const under = tree.children?.[0]
  return typeof under === 'object' && under.type === 'Svg' ? under.props : undefined
}

/** Whether a tree draws any picture: with none beneath us, nobody there drew the scene. */
function hasPicture(tree: unknown): boolean {
  if (typeof tree !== 'object' || tree === null) return false
  const { type, children } = tree as { type?: string; children?: unknown }
  return type === 'Svg' || type === 'Shader' || (Array.isArray(children) && children.some(hasPicture))
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({ name: 'glurp', description: 'Replay the GLURP! GLURP! sticker' })
    return next(e)
  })

  on('command.run', { command: 'glurp' }, async $ => {
    void play($)
    return { text: 'GLURP! GLURP!' }
  })

  // typed or pasted text arrives as prompt.edit; the result is the box after the edit
  on('prompt.edit', async ($, e, next) => {
    const after = await next(e)
    watch($, after.text)
    return after
  })

  // everything else that writes the box (history recall, completions, fills)
  on('prompt.change', ($, e, next) => {
    watch($, e.text)
    return next(e)
  })

  on('theme.set', async ($, e, next) => {
    const isTheirs = next.origin.plugin !== PLUGIN
    // Forgotten before the set, not after: an app may draw the new scene while the set is under way.
    if (isTheirs) isTheirSceneDrawn = false
    const set = await next(e)
    if (isTheirs) {
      standing = e
      isOursUp = false
    }
    return set
  })

  on('theme.clear', async ($, e, next) => {
    const cleared = await next(e)
    if (next.origin.plugin !== PLUGIN) {
      standing = undefined
      isOursUp = false
      isTheirSceneDrawn = false
    }
    return cleared
  })

  on('ui.render', { component: 'Backdrop' }, async ($, e, next) => {
    if (e.surface !== 'desktop' && e.surface !== 'mobile') return next(e)
    const { Svg } = $.ui.resolve(e)
    if (e.props.plugin === PLUGIN) {
      return <Svg source={scene.svg} alt="GLURP! GLURP! sticker" isInteractive />
    }

    isTheirSceneDrawn = true
    const theirs = await next(e)
    if (!isShowing) return theirs
    // Nothing beneath us: the scene's owner is above, and may lay what we answer over its scene.
    if (!hasPicture(theirs)) {
      return <Svg source={stickerAlone(e.surface === 'mobile')} alt="a GLURP! GLURP! sticker" isInteractive />
    }
    const drawing = svgOf(theirs)
    const source = drawing && stickOnto(drawing.source, e.surface === 'mobile')
    // A scene we can't draw into is left as it is.
    return source ? <Svg source={source} alt={`${drawing.alt}, with a GLURP! GLURP! sticker`} isInteractive /> : theirs
  })
}
