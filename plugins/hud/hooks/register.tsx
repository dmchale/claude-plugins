import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register, SessionUsage, ThemeColors } from 'claude-code'

import type { Gauges, Left, Picture, Room, Size } from '../types'
import { blackChrome, blackChromeColors } from './themes/black-chrome'
import { clearOrbit, clearOrbitColors } from './themes/clear-orbit'
import { neonCoast, neonCoastColors } from './themes/neon-coast'
import { paleDeep, paleDeepColors } from './themes/pale-deep'
import { reliquary, reliquaryColors } from './themes/reliquary'
import { savePoint, savePointColors } from './themes/save-point'

// A game HUD on the backdrop. The desktop and mobile apps draw one; the terminal and editors don't.

const PLUGIN = 'hud'
const SCENE = 'hud'

// `look` tells fit.ts which theme's liquid, glass and glyphs to draw.
type Theme = { label: string; look: number; ground: string; colors: ThemeColors; draw: (gauges: Gauges, room: Room | undefined, hasScenery: boolean) => string }

// The order is the numbers people type (/hud 3), so new themes go at the end.
const THEMES: Record<string, Theme> = {
  'reliquary': { label: 'Reliquary', look: 0, ground: '#0e0d10', colors: reliquaryColors, draw: reliquary },
  'neon-coast': { label: 'Neon Coast', look: 1, ground: '#0f0b14', colors: neonCoastColors, draw: neonCoast },
  'pale-deep': { label: 'Pale Deep', look: 2, ground: '#0a0d13', colors: paleDeepColors, draw: paleDeep },
  'clear-orbit': { label: 'Clear Orbit', look: 3, ground: '#0a0d12', colors: clearOrbitColors, draw: clearOrbit },
  'black-chrome': { label: 'Black Chrome', look: 4, ground: '#0b0b0d', colors: blackChromeColors, draw: blackChrome },
  'save-point': { label: 'Save Point', look: 5, ground: '#0d0b16', colors: savePointColors, draw: savePoint },
}
const FIRST = 'reliquary'
const themeOf = (name: string): Theme => THEMES[name] ?? (THEMES[FIRST] as Theme)

const UNKNOWN: Gauges = { health: null, mana: null, weekly: null }
const gauges = atom({ plugin: 'hud', key: 'gauges' } as const, UNKNOWN)
const picture = atom({ plugin: 'hud', key: 'picture' } as const, { left: UNKNOWN, size: { pane: 0, beside: 0 } } as Picture)
const theme = atom({ plugin: 'hud', key: 'theme' } as const, FIRST)

// $.store keys: the person's choices, kept for later sessions.
const OFF_KEY = 'isOff'
const THEME_KEY = 'theme'
const PLAIN_KEY = 'isPlain'
const STILL_KEY = 'isStill'

const MINUTE = 60_000

const hasScenery = atom({ plugin: 'hud', key: 'hasScenery' } as const, true)
const hasMotion = atom({ plugin: 'hud', key: 'hasMotion' } as const, true)
// Ours is the theme that stands: nobody has replaced or cleared it since.
let isUp = false

const has = (name: string) => Object.hasOwn(THEMES, name)
const numbered = (names: string[], current?: string) =>
  names.map((name, i) => `${i + 1}. ${name}${name === current ? ' (current)' : ''}`).join('\n')
const text = (left: Left) => (left === null ? 'unknown' : `${Math.round(left)}% left`)

const leftOf = (used: number | undefined): Left =>
  used === undefined ? null : Math.round(Math.min(100, Math.max(0, 100 - used)))

// The window the app's own context bar measures against, in tokens: the one the conversation is compacted
// at, which can be far smaller than the model's. Zero until known.
let compactsWithin = 0

/** Asks how large that window is. Counted here, with no request sent. */
async function findWindow($: EngineInterface) {
  try {
    const { context } = await $.session.usage({ breakdown: 'summary' })
    compactsWithin = context.breakdown?.rawMaxTokens ?? 0
  } catch (error) {
    $.ui.log(`no context breakdown: ${String(error)}`, { to: 'debug' })
  }
}

const usedOf = ({ tokens, window, percent }: SessionUsage['context']) =>
  tokens === undefined ? percent : (100 * tokens) / (compactsWithin || window)

async function measure($: EngineInterface, usage: Pick<SessionUsage, 'context' | 'rateLimits'>) {
  const now = await $.clock.now()
  const limit = (kind: string): Left => {
    const found = usage.rateLimits.find(each => each.kind === kind)
    // The figure is as old as the last reply: past its reset, the limit is whole again.
    if (found?.resetsAt !== undefined && Date.parse(found.resetsAt) <= now) return 100
    return leftOf(found?.percentUsed)
  }
  const next = { health: limit('five_hour'), mana: leftOf(usedOf(usage.context)), weekly: limit('seven_day') }
  const live = await read($, gauges)
  if (!isSame(live, next)) await update($, gauges, () => next)
  // The first figures there are go straight in the picture.
  const { left } = await read($, picture)
  if ((['health', 'mana', 'weekly'] as const).some(name => left[name] === null && next[name] !== null)) await redraw($)
}

const isSame = (a: Gauges, b: Gauges) => a.health === b.health && a.mana === b.mana && a.weekly === b.weekly

// The shader draws the orbs' liquid and figures from `gauges` as they change. The picture under it holds
// them too, for a person whose app plays no shader (Reduce Motion, say), and holds the flasks. But a new
// picture starts the shader afresh, and while a question is open the app won't say where the message box
// is, which a fresh shader needs. So the picture is brought up to date when nothing is asked.

/** The session waits on the person: a permission prompt, a question, a dialog. */
let isWaiting = false
/** The app shows its own question at the end of a turn, until the person writes. Nothing says it was shut. */
let hasAsked = false
let isWorking = false
/** What the app last said of the chat pane. */
let latest: Size = { pane: 0, beside: 0 }

/** Draws the picture from what is now known, unless a question is open. */
async function redraw($: EngineInterface) {
  if (isWaiting || hasAsked) return
  const left = await read($, gauges)
  const drawn = await read($, picture)
  const size = latest.pane === 0 ? drawn.size : latest
  if (isSame(left, drawn.left) && size.pane === drawn.size.pane && size.beside === drawn.size.beside) return
  await update($, picture, () => ({ left, size }))
}

let redraws = 0
/** The same after a pause; of several asked for, only the last. */
function redrawIn($: EngineInterface, pause: number, isWanted = () => true) {
  const mine = ++redraws
  $.clock.after(pause, async () => {
    if (mine === redraws && isWanted()) await redraw($)
  })
}

// The app drops the shader when the person leaves and returns. A look that differs by a hair brings it back.
let isNudged = false
let asks = 0
let nudgedAt = -Infinity
function nudge($: EngineInterface) {
  const mine = ++asks
  $.clock.after(400, async () => {
    // Only the last of a burst.
    if (mine !== asks || !isUp) return
    nudgedAt = await $.clock.now()
    isNudged = !isNudged
    await redraw($)
    await show($)
  })
}

// A sidebar slides open, so the app says a new size many times over: the HUD waits for the last.
const QUIET = 400
function resize($: EngineInterface, next: Size) {
  if (next.pane === latest.pane && next.beside === latest.beside) return
  // With nothing drawn yet, there is nothing to wait for.
  const wait = latest.pane === 0 ? 0 : QUIET
  latest = next
  redrawIn($, wait)
}

const empty = (ground: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="100%"><rect width="100%" height="100%" fill="${ground}"/></svg>`

// The app counts the pane in cells and never says how big one is. At its usual size a cell is 7.826
// points, and the message box, 768 at its widest, tells when the person's is another.
const CELL = 7.826
const BOX = 768
function roomOf(pane: number, beside: number): Room | undefined {
  if (pane <= 0) return undefined
  const measured = (BOX + 22) / Math.max(pane - 2 * beside, 1)
  const cell = beside < 4 || Math.abs(measured / CELL - 1) < 0.03 ? CELL : measured
  // In steps of 8, as fine as the shader is told it, and never short of the sidebar's edge.
  return { pane: Math.ceil((pane * cell + 16) / 8) * 8, box: BOX }
}

/** Puts the HUD up, or says why nothing draws it. */
async function show($: EngineInterface): Promise<string | undefined> {
  try {
    const set = await $.theme.set({
      // Always named: with none, the app can go on showing the colors of a theme that is gone.
      colors: themeOf(await read($, theme)).colors,
      backdrop: { scene: SCENE, glass: { blur: 10, opacity: isNudged ? 0.601 : 0.6 } },
      overrideColorScheme: 'dark',
    })
    return set.isDrawn ? undefined : set.reason
  } catch (error) {
    return String(error)
  }
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: 'hud',
      description: 'Turn the game HUD on or off, or pick its theme',
      argumentHint: '[on|off|bg|animation|themes|<theme or its number>]',
    })
    const started = await next(e)
    const kept = await $.store.get(THEME_KEY)
    if (typeof kept === 'string' && has(kept)) await update($, theme, () => kept)
    if ((await $.store.get(PLAIN_KEY)) === true) await update($, hasScenery, () => false)
    if ((await $.store.get(STILL_KEY)) === true) await update($, hasMotion, () => false)
    await findWindow($)
    await measure($, await $.session.usage())
    // Between replies, the clock alone can refill a limit.
    $.clock.every(MINUTE, async () => {
      if (!isUp) return
      await measure($, await $.session.usage())
      if (!isWorking) await redraw($)
    })
    if ((await $.store.get(OFF_KEY)) !== true) {
      const problem = await show($)
      if (problem !== undefined) $.ui.log(problem, { to: 'debug' })
      nudge($)
    }
    return started
  })

  // Coming back after a long absence.
  on('session.attach', async ($, e, next) => {
    if (e.surface === 'desktop') nudge($)
    return next(e)
  })

  // A quick return goes unsaid, and leaves the shader off: the first key after a pause brings it back.
  on('prompt.edit', async ($, e, next) => {
    // A shader started under a question would not know where to draw.
    if (isUp && !isWaiting && !hasAsked && (await $.clock.now()) - nudgedAt > 15_000) nudge($)
    return next(e)
  })

  on('session.measure', async ($, e, next) => {
    // The window changes with the model and the person's settings.
    if (e.changed.includes('context')) await findWindow($)
    await measure($, e)
    return next(e)
  })

  on('session.state', ($, e, next) => {
    const wasWaiting = isWaiting
    isWaiting = e.status === 'waiting'
    // Answered: whatever was put off, such as a sidebar's new place, is drawn now.
    if (wasWaiting && !isWaiting) redrawIn($, QUIET)
    return next(e)
  })

  // The desktop app's question at the end of a turn is a tool of its own, and no state tells of it.
  on('tool.call', { tool: 'mcp__ccd_turn__wrap_up' }, ($, e, next) => {
    if (e.agentId === undefined && 'ask' in e && Boolean(e.ask)) hasAsked = true
    return next(e)
  })

  on('turn.start', ($, e, next) => {
    if (e.agentId === undefined) {
      isWorking = true
      hasAsked = false
      redrawIn($, QUIET)
    }
    return next(e)
  })

  // Long enough for the level to have run down to its new place, so the change of picture goes unseen.
  on('turn.complete', ($, e, next) => {
    if (e.agentId === undefined) {
      isWorking = false
      redrawIn($, 10_000, () => !isWorking)
    }
    return next(e)
  })

  on('theme.set', async ($, e, next) => {
    const set = await next(e)
    isUp = next.origin.plugin === PLUGIN
    return set
  })

  on('theme.clear', async ($, e, next) => {
    const cleared = await next(e)
    isUp = false
    return cleared
  })

  on('command.run', { command: 'hud' }, async ($, e) => {
    const typed = e.args.trim().toLowerCase()
    const names = Object.keys(THEMES)
    if (typed === 'background' || typed === 'bg') {
      const isOn = !(await read($, hasScenery))
      await update($, hasScenery, () => isOn)
      await $.store.set(PLAIN_KEY, !isOn)
      return { text: `The theme's background is ${isOn ? 'on' : 'off'}. /hud bg turns it back ${isOn ? 'off' : 'on'}.` }
    }
    if (typed === 'animation' || typed === 'anim') {
      const isOn = !(await read($, hasMotion))
      await update($, hasMotion, () => isOn)
      await $.store.set(STILL_KEY, !isOn)
      return { text: `The liquid ${isOn ? 'moves' : 'stands still, which uses less power'}. /hud animation ${isOn ? 'stops it' : 'moves it again'}.` }
    }
    if (typed === 'themes') {
      const current = await read($, theme)
      return { text: `HUD themes:\n\n${numbered(names, current)}\n\nSwitch with /hud and a number or name, like /hud 3.` }
    }
    const arg = names.find((_, i) => String(i + 1) === typed) ?? (typed || (isUp ? 'off' : 'on'))
    if (arg === 'off') {
      await $.store.set(OFF_KEY, true)
      // Another mod's theme isn't ours to take down.
      if (isUp) await $.theme.clear()
      return { text: 'The HUD is off, in new sessions too. /hud brings it back.' }
    }
    if (arg !== 'on' && !has(arg)) {
      return { text: `Nothing changed: /hud knows on, off, bg (or background), animation (or anim), themes, and these themes, by name or number:\n\n${numbered(names)}` }
    }
    if (arg !== 'on') {
      await update($, theme, () => arg)
      await $.store.set(THEME_KEY, arg)
    }
    await $.store.set(OFF_KEY, false)
    const problem = await show($)
    nudge($)
    const { label } = themeOf(await read($, theme))
    return { text: problem === undefined ? `The HUD is on: ${label}.` : `The HUD is set, but nothing here draws it: ${problem}` }
  })

  // Draws nothing: it only hears how much room there is.
  on('ui.render', { component: 'BesidePrompt' }, ($, e, next) => {
    const { floatColumns, maxColumns } = e.props
    if (e.surface === 'desktop' && e.plugin === PLUGIN) {
      resize($, { pane: floatColumns, beside: maxColumns })
    }
    return next(e)
  })

  on('ui.render', { component: 'Backdrop' }, async ($, e, next) => {
    if (e.surface !== 'desktop' && e.surface !== 'mobile') return next(e)
    if (e.props.plugin !== PLUGIN || e.props.scene !== SCENE) return next(e)
    const { Shader, Svg } = $.ui.resolve(e)
    const live = await read($, gauges)
    const { left, size } = await read($, picture)
    const { draw, look, ground } = themeOf(await read($, theme))
    const describe = (now: Gauges) =>
      `Game HUD. 5-hour limit: ${text(now.health)}. Context: ${text(now.mana)}. Week: ${text(now.weekly)}.`
    const scenery = await read($, hasScenery)
    if (e.surface === 'mobile') return <Svg source={draw(live, undefined, scenery)} alt={describe(live)} isInteractive />
    const room = roomOf(size.pane, size.beside)
    const values = {
      pane: Math.min(8184, room?.pane ?? 0),
      box: room?.box ?? 0,
      health: live.health ?? -5,
      mana: live.mana ?? -5,
      motion: (await read($, hasMotion)) ? 1 : 0,
      look,
    }
    return (
      <Shader module="./fit.ts" values={values}>
        <Svg source={room ? draw(left, room, scenery) : empty(ground)} alt={describe(left)} isInteractive />
      </Shader>
    )
  })
}
