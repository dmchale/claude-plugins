import type { EngineInterface, Register, ThemeResult, ThemeSetArgs, ThemeSound } from 'claude-code'

import { makeColors } from './make-colors.js'
import { POOL_SVG } from './pool-svg'

// The tide pool: sea-glass colors, a pool you look down into, water that
// follows the pointer (in the desktop app), and quiet surf once sound is on.
// The terminal and editors draw no theme, so there it does nothing.

const PLUGIN = 'tide-pool'
const SCENE = 'tide-pool'
const POOL_ALT = 'Looking down into a shallow tide pool: sand, pebbles, kelp, a starfish and anemones'

// Sunlit shallows by day; the same pool under the moon by night.
const { theme, problems } = makeColors({
  label: 'Tide pool',
  id: 'tide-pool',
  roles: { accent: '#1d8a8c', danger: '#c4473b', success: '#347d42', warning: '#a86f12', pro: '#6b52a3' },
  light: {
    gray: {
      anchors: {
        'surface-0': '#e4f0ed',
        'surface-1': '#edf6f4',
        'surface-2': '#f6fbfa',
        'text-primary': '#0e2629',
        'text-secondary': '#2c4a4d',
        'text-muted': '#4a6669',
      },
    },
  },
  dark: {
    gray: {
      anchors: {
        'surface-0': '#0a181d',
        'surface-1': '#0f2128',
        'surface-2': '#142a31',
        'surface-3': '#162d35',
        'text-primary': '#e2f1ee',
        'text-secondary': '#b6d1cd',
        'text-muted': '#8eaeaa',
      },
    },
  },
})

// Numbers, not recordings: the desktop app makes these sounds itself, and only
// after the person presses the speaker in the session's title bar.
const SOUND: ThemeSound = {
  ambience: {
    layers: [
      // Surf: soft noise that swells and draws back every dozen seconds or so.
      {
        wave: 'pink',
        drone: true,
        gain: 0.16,
        filter: { type: 'lowpass', hz: 420, to: 900 },
        tremolo: { hz: 0.07, depth: 0.45 },
      },
      // A low hush under it.
      { wave: 'brown', drone: true, gain: 0.1, filter: { type: 'lowpass', hz: 220 } },
      // Now and then, a drop.
      {
        wave: 'sine',
        notes: ['E6', 'G6', 'A6', 'C7', 'D7'],
        scatter: 0.07,
        gain: 0.08,
        attack: 0.004,
        release: 0.22,
        glide: 9,
      },
    ],
    reverb: 0.25,
  },
  cues: {
    // A small splash as a message goes in.
    send: {
      layers: [
        { wave: 'pink', gain: 0.22, attack: 0.01, release: 0.45, filter: { type: 'bandpass', hz: 1400, to: 380 } },
      ],
    },
    // Tool calls come often: a pebble's tick, short and soft.
    tool: { layers: [{ wave: 'sine', notes: ['A6'], gain: 0.07, attack: 0.002, release: 0.06, glide: 5 }] },
    done: { layers: [{ wave: 'bell', notes: ['E5', 'B5', 'E6'], step: 0.13, gain: 0.22, release: 1.1 }], reverb: 0.35 },
    ask: { layers: [{ wave: 'sine', notes: ['A5', 'D6'], step: 0.16, gain: 0.18, release: 0.5 }], reverb: 0.2 },
    error: { layers: [{ wave: 'triangle', notes: ['E3'], gain: 0.2, release: 0.45, glide: -5 }] },
    // Bubbles rising when the conversation is compacted.
    compact: {
      layers: [{ wave: 'sine', notes: ['C6', 'E6', 'G6', 'C7'], step: 0.07, gain: 0.12, release: 0.14, glide: 7 }],
    },
    // A click on the bare water: a drop, higher the further right.
    click: {
      layers: [
        { wave: 'sine', notes: ['C6', 'D6', 'E6', 'G6', 'A6', 'C7'], gain: 0.16, attack: 0.003, release: 0.2, glide: 10 },
      ],
      reverb: 0.2,
    },
  },
}

const SILENT: ThemeSetArgs = {
  colors: theme,
  backdrop: { scene: SCENE, glass: { blur: 14, opacity: 0.55 } },
}

const LOOK: ThemeSetArgs = { ...SILENT, sound: SOUND }

// The person turned the pool off. Kept for the session, so a reload doesn't bring it back.
const isOff = { plugin: 'tide-pool', key: 'isOff' } as const

const ON = ['on', 'enable', 'start', 'show']
const OFF = ['off', 'disable', 'stop', 'hide']

// Whether the look went in with its sound. Some builds drop the sound without a word.
let hasSound = false

// The whole look, or the look without sound where this build refuses the sound.
// Never throws: a look that can't be set mustn't hold up the session.
async function setLook($: EngineInterface): Promise<ThemeResult> {
  try {
    return await $.theme.set(LOOK)
  } catch (error) {
    $.ui.log(`set again without sound: ${String(error)}`, { to: 'debug' })
  }
  try {
    return await $.theme.set(SILENT)
  } catch (error) {
    $.ui.log(`not set: ${String(error)}`, { to: 'debug' })

    return { isDrawn: false, reason: String(error) }
  }
}

// The most an Svg's source may hold.
const MAX_SOURCE = 131_072

/** The pool with another plugin's Svg over all of it, or undefined where that doesn't fit. */
function poolUnder(layer: string): string | undefined {
  const [tag] = /<svg\b[^>]*>/.exec(layer) ?? []
  if (tag === undefined || !/\sviewBox=/.test(tag)) return undefined
  // Its own size and place give way to the pool's; its viewBox scales it to fit.
  const fitted = tag
    .replace(/\s(?:x|y|width|height)=(?:"[^"]*"|'[^']*')/g, '')
    .replace('<svg', '<svg x="0" y="0" width="1600" height="1000"')
  const end = POOL_SVG.lastIndexOf('</svg>')
  const source = `${POOL_SVG.slice(0, end)}${layer.slice(layer.indexOf(tag)).replace(tag, () => fitted)}</svg>`
  return source.length <= MAX_SOURCE ? source : undefined
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: 'tide-pool',
      description: 'Turn the tide pool look on or off',
      argumentHint: '[on|off]',
    })

    // While building: the one kind of contrast line that stops Desktop painting the colors.
    const unpainted = problems.find(line => line.startsWith("Desktop won't paint"))
    if (unpainted !== undefined) {
      $.ui.log(unpainted)
    }

    if ((await $.state.get(isOff)).value === true) return next(e)

    const set = await setLook($)
    if (!set.isDrawn) {
      // The terminal draws no theme: that belongs in the debug log, not on screen.
      $.ui.log(set.reason, { to: 'debug' })
    }

    return next(e)
  })

  on('theme.set', ($, e, next) => {
    if (next.origin.plugin === PLUGIN) hasSound = e.sound !== undefined

    return next(e)
  })

  on('command.run', { command: 'tide-pool' }, async ($, e) => {
    const typed = e.args.trim().toLowerCase()
    // On its own, the command flips the look.
    const arg = typed || ((await $.state.get(isOff)).value === true ? 'on' : 'off')
    if (OFF.includes(arg)) {
      await $.state.set(isOff, true)
      // The person asked: this clears whatever theme stands, as any clear does.
      await $.theme.clear()

      return { text: 'Tide pool is off for this session. /tide-pool brings it back.' }
    }
    if (!ON.includes(arg)) {
      return { text: `Nothing changed: "${arg}" isn't something /tide-pool knows. Use /tide-pool on or /tide-pool off.` }
    }
    await $.state.set(isOff, false)
    // Clear first, then set: the app gets a new backdrop rather than the same
    // one again, in the hope it loads a shader edited during the session at
    // once instead of at the next turn. The person asked for this look, so
    // replacing whatever theme stands is what they want.
    await $.theme.clear()
    const set = await setLook($)

    return {
      text: set.isDrawn
        ? `Tide pool is on.${hasSound ? ' In the desktop app, the speaker in the title bar turns on the surf.' : ''}`
        : `Tide pool is set, but nothing here draws it: ${set.reason}`,
    }
  })

  // The pool and the water over it. Another mod's scene is left to that mod.
  on('ui.render', { component: 'Backdrop' }, async ($, e, next) => {
    if (e.surface !== 'desktop' && e.surface !== 'mobile') {
      return next(e)
    }
    if (e.props.plugin !== PLUGIN || e.props.scene !== SCENE) {
      return next(e)
    }
    const { Shader, Svg } = $.ui.resolve(e)

    // A plugin beneath this one may answer with an Svg of its own to lay over the pool.
    // The water would cover it, so the pool holds still for as long as one does.
    const layer = await next(e)
    if (layer?.type === 'Svg') {
      const source = poolUnder(layer.props.source)
      if (source !== undefined) return <Svg source={source} alt={`${POOL_ALT}, with ${layer.props.alt}`} isInteractive />
    }

    // The phone, Reduce Motion, and any app that plays no shader show the Svg alone.
    return (
      <Shader module="./water.ts">
        <Svg
          source={POOL_SVG}
          alt={POOL_ALT}
          isInteractive
        />
      </Shader>
    )
  })
}
