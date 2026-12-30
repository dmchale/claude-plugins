import { expect, test } from 'claude-code/testing'
import type { ThemeSetArgs } from 'claude-code'

// What a person typing the command at the prompt sends.
const TYPED = { origin: { kind: 'composer' }, presentation: { isFullscreen: false, columns: 100 } } as const

const DRAWN = { isDrawn: true, requestId: 'backdrop' } as const

const BACKDROP = {
  plugin: 'tide-pool',
  component: 'Backdrop',
  requestId: 'backdrop',
  props: { scene: 'tide-pool', plugin: 'tide-pool', glass: { blur: 14, opacity: 0.55 } },
} as const

test('a session starts with the tide pool look, sound and all', async ($, on) => {
  // Nothing sits beneath the plugin: each hook here stands for the engine.
  const sets: ThemeSetArgs[] = []
  on('command.register', () => ({ value: { command: 'tide-pool' } }))
  on('theme.set', (_, e) => {
    sets.push(e)

    return { value: DRAWN }
  })
  on('session.start', (_, e) => ({ cwd: e.cwd }))

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

  expect(sets.length).toBe(1)
  const look = sets[0]
  expect(look?.backdrop).toEqual({ scene: 'tide-pool', glass: { blur: 14, opacity: 0.55 } })
  expect(look?.colors?.label).toBe('Tide pool')
  expect(look?.sound?.cues?.click).toBeDefined()
  // Leaves the person's own light or dark choice alone.
  expect(look?.overrideColorScheme).toBeUndefined()
})

test('a build that refuses the sound still gets the look', async ($, on) => {
  const sets: ThemeSetArgs[] = []
  on('command.register', () => ({ value: { command: 'tide-pool' } }))
  on('theme.set', (_, e) => {
    sets.push(e)
    if (e.sound !== undefined) {
      throw new Error('sound: not taken by this build')
    }

    return { value: DRAWN }
  })
  on('session.start', (_, e) => ({ cwd: e.cwd }))

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

  expect(sets.length).toBe(2)
  expect(sets[1]?.sound).toBeUndefined()
  expect(sets[1]?.backdrop).toEqual({ scene: 'tide-pool', glass: { blur: 14, opacity: 0.55 } })
})

test('a look that cannot be set never holds up the session', async ($, on) => {
  on('command.register', () => ({ value: { command: 'tide-pool' } }))
  on('theme.set', () => {
    throw new Error('no theme here')
  })
  on('session.start', (_, e) => ({ cwd: e.cwd }))

  const started = await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })

  expect(started.cwd).toBe('/')
})

test('the pool is drawn as water over a still picture, on desktop and phone', async $ => {
  for (const surface of ['desktop', 'mobile'] as const) {
    const ui = await $.ui.mount({ ...BACKDROP, surface })
    const shader = await ui.find({ type: 'Shader' })
    const svg = await ui.find({ type: 'Svg' })

    // The engine hands the surface the file's path inside the mod.
    expect(shader?.props.module).toBe('hooks/water.ts')
    expect(String(svg?.props.source)).toContain('preserveAspectRatio="xMidYMid slice"')
    // Animating the picture under the water costs frames.
    expect(String(svg?.props.source)).not.toContain('animation')
    expect(String(svg?.props.alt)).toContain('tide pool')
    await ui.unmount()
  }
})

test('an Svg from a plugin beneath is laid over the pool, and the water is back once it goes', async ($, on) => {
  let layer: string | undefined = '<svg xmlns="http://www.w3.org/2000/svg" width="50" height="30" viewBox="0 0 160 90"><path class="hat" width="7" d="M0 0H9"/></svg>'
  on('ui.render', { component: 'Backdrop' }, ($, e, next) => {
    if (e.surface !== 'desktop' && e.surface !== 'mobile') return next(e)
    const { Svg, Text } = $.ui.resolve(e)

    return layer === undefined ? <Text>nothing</Text> : <Svg source={layer} alt="a hat" />
  })
  const drawn = async (surface: 'desktop' | 'mobile') => {
    const ui = await $.ui.mount({ ...BACKDROP, surface })
    const svg = await ui.find({ type: 'Svg' })
    const isWater = (await ui.find({ type: 'Shader' })) !== undefined
    await ui.unmount()

    return { source: String(svg?.props.source), alt: String(svg?.props.alt), isWater }
  }

  for (const surface of ['desktop', 'mobile'] as const) {
    const { source, alt, isWater } = await drawn(surface)
    expect(isWater).toBe(false)
    expect(source).toContain('id="floor"')
    // Fitted to the whole pool, whatever size it gave itself; what's inside is untouched.
    expect(source).toContain('<svg x="0" y="0" width="1600" height="1000" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 90"><path class="hat" width="7"')
    expect(source.endsWith('</svg></svg>')).toBe(true)
    expect(alt).toContain('with a hat')
  }

  // One that can't be fitted, or would make the picture too big to draw, is left out.
  for (const bad of ['<svg><path d="M0 0H9"/></svg>', `<svg viewBox="0 0 9 9"><path d="${'M0 0H9'.repeat(21_800)}"/></svg>`]) {
    layer = bad
    expect((await drawn('desktop')).isWater).toBe(true)
  }

  layer = undefined
  const { source, isWater } = await drawn('desktop')
  expect(isWater).toBe(true)
  expect(source).not.toContain('hat')
})

test("another mod's scene is left to that mod", async ($, on) => {
  on('ui.render', ($, e) => {
    const { Text } = $.ui.resolve(e)

    return <Text>other scene</Text>
  })

  const ui = await $.ui.mount({
    ...BACKDROP,
    surface: 'desktop',
    props: { ...BACKDROP.props, scene: 'warp', plugin: 'easter-eggs' },
  })

  expect(await ui.find({ type: 'Shader' })).toBeUndefined()
  expect((await ui.find({ type: 'Text' }))?.text).toBe('other scene')
  await ui.unmount()
})

test('/tide-pool off clears the look, and /tide-pool brings it back', async ($, on) => {
  let clears = 0
  let sets = 0
  on('theme.clear', () => {
    clears += 1

    return { value: { isDrawn: false, reason: 'cleared' } }
  })
  on('theme.set', () => {
    sets += 1

    return { value: DRAWN }
  })

  const off = await $.command.run({ command: 'tide-pool', args: 'off', ...TYPED })
  expect(clears).toBe(1)
  expect(off.text).toContain('off')

  const on_ = await $.command.run({ command: 'tide-pool', args: '', ...TYPED })
  // Cleared first, so the app gets a new backdrop, then set.
  expect(clears).toBe(2)
  expect(sets).toBe(1)
  expect(on_.text).toContain('Tide pool is on')
  expect(on_.text).toContain('speaker')
})

test('without its sound, the look says nothing of a speaker', async ($, on) => {
  on('theme.clear', () => ({ value: { isDrawn: false, reason: 'cleared' } }))
  on('theme.set', (_, e) => {
    if (e.sound !== undefined) {
      throw new Error('sound: not taken by this build')
    }

    return { value: DRAWN }
  })

  const ran = await $.command.run({ command: 'tide-pool', args: 'on', ...TYPED })
  expect(ran.text).toBe('Tide pool is on.')
})

test('/tide-pool takes the usual words for on and off, and changes nothing for others', async ($, on) => {
  const calls: string[] = []
  on('theme.clear', () => {
    calls.push('clear')

    return { value: { isDrawn: false, reason: 'cleared' } }
  })
  on('theme.set', () => {
    calls.push('set')

    return { value: DRAWN }
  })
  const run = async (args: string) => {
    calls.length = 0

    return (await $.command.run({ command: 'tide-pool', args, ...TYPED })).text
  }

  for (const word of ['off', 'disable', 'stop', 'hide', ' OFF ']) {
    expect(await run(word)).toContain('Tide pool is off')
    expect(calls).toEqual(['clear'])
  }
  for (const word of ['on', 'enable', 'start', 'show']) {
    expect(await run(word)).toContain('Tide pool is on')
    expect(calls).toEqual(['clear', 'set'])
  }
  // On its own it flips: the pool is on here.
  expect(await run('')).toContain('Tide pool is off')
  expect(await run('')).toContain('Tide pool is on')
  expect(await run('sideways')).toContain('Nothing changed')
  expect(calls).toEqual([])
})

test('turned off, the pool stays off through a reload until it is turned on', async ($, on) => {
  let sets = 0
  on('command.register', () => ({ value: { command: 'tide-pool' } }))
  on('theme.clear', () => ({ value: { isDrawn: false, reason: 'cleared' } }))
  on('theme.set', () => {
    sets += 1

    return { value: DRAWN }
  })
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  // A reload runs session.start again.
  const start = () => $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

  await $.command.run({ command: 'tide-pool', args: 'off', ...TYPED })
  await start()
  expect(sets).toBe(0)

  await $.command.run({ command: 'tide-pool', args: 'on', ...TYPED })
  await start()
  expect(sets).toBe(2)
})
