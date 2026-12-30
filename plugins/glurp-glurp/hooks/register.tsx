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
// The desktop app fades a new scene in held still, for a second or more, then starts its animation.
// Held still means at rest, with the animation taken out, and it shows a scene that way again as it
// removes it. So the sticker starts and ends at rest, and the app's own fade is its entrance and its
// exit: to leave, the same scene is drawn again without it.
const REST = 0.3 // seconds at rest once the animation starts
const TILT = 1.8 // seconds of tilting: the app holds a scene that flashes still, and quick swings of these hard edges do
const LATE = 2.5 // seconds allowed for the app to fade the sticker in and start it
const LEAVE = 2 // seconds the scene without the sticker stays, for the app to fade it in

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

const PLAY = REST + TILT
const TURNS = [[0, 0], [REST, 0], [REST + TILT * 0.28, -7], [REST + TILT * 0.72, 6], [PLAY, 0]]
  .map(([t, deg]) => `${((t! / PLAY) * 100).toFixed(3)}%{transform:rotate(${deg}deg)}`)
  .join('')

// The names are long because the sticker may share a document with another plugin's drawing.
const STYLE =
  `<style>.glurp{will-change:transform;transform-origin:0 0;animation:glurp-tilt ${PLAY}s cubic-bezier(.45,0,.55,1) both}` +
  `@keyframes glurp-tilt{${TURNS}}</style>`
const BLANK = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}"></svg>`

/** Another plugin's SVG with the sticker drawn on top, or undefined where it has no viewBox to go by. */
function stickOnto(source: string, isPhone: boolean): string | undefined {
  const box = /^[^>]*?<svg\b[^>]*?\sviewBox=["']([^"']+)["']/.exec(source)?.[1]
  const [x, y, w, h] = (box ?? '').trim().split(/[\s,]+/).map(Number)
  const end = source.lastIndexOf('</svg>')
  if (x === undefined || y === undefined || !w || !h || end < 0) return undefined
  // A wide scene that fills a phone shows only its middle, so the sticker is drawn smaller there.
  const size = Math.min(w / W, h / H) * (isPhone ? 0.5 : 1)
  const at = `translate(${x + w / 2} ${y + h / 2}) scale(${size.toFixed(4)})`
  return `${source.slice(0, end)}${STYLE}<g transform="${at}"><g class="glurp"><g transform="scale(0.9)">${STICKER}</g></g></g></svg>`
}

/** The sticker with nothing behind it, for a theme to lay over its own scene. */
const stickerAlone = (isPhone: boolean) => stickOnto(BLANK, isPhone) ?? BLANK

let isArmed = true
let stage: 'idle' | 'playing' | 'leaving' = 'idle'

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
  if (stage !== 'idle') return
  stage = 'playing'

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
    stage = 'idle'
    $.ui.toast('GLURP! GLURP!')
    return
  }
  $.clock.after(Math.round((LATE + PLAY) * 1000), () => {
    stage = 'leaving'
    $.ui.invalidate('ui.render')
    $.clock.after(LEAVE * 1000, () => {
      void giveBack($)
        .catch(() => {})
        .finally(() => {
          stage = 'idle'
          if (isOverTheirs) $.ui.invalidate('ui.render')
        })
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
    const isPhone = e.surface === 'mobile'
    const isLeaving = stage === 'leaving'
    if (e.props.plugin === PLUGIN) {
      return <Svg source={isLeaving ? BLANK : stickerAlone(false)} alt={isLeaving ? 'An empty backdrop' : 'GLURP! GLURP! sticker'} isInteractive />
    }

    isTheirSceneDrawn = true
    const theirs = await next(e)
    if (stage === 'idle') return theirs
    // Nothing beneath us: the scene's owner is above, and may lay what we answer over its scene.
    if (!hasPicture(theirs)) {
      return <Svg source={isLeaving ? BLANK : stickerAlone(isPhone)} alt={isLeaving ? 'nothing over it' : 'a GLURP! GLURP! sticker'} isInteractive />
    }
    const drawing = svgOf(theirs)
    // Still an Svg, not their Shader, so the app fades it in over the sticker.
    if (drawing && isLeaving) return <Svg source={drawing.source} alt={drawing.alt} isInteractive />
    const source = drawing && stickOnto(drawing.source, isPhone)
    // A scene we can't draw into is left as it is.
    return source ? <Svg source={source} alt={`${drawing.alt}, with a GLURP! GLURP! sticker`} isInteractive /> : theirs
  })
}
