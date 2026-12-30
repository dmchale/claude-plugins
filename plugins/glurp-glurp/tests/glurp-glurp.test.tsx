import { expect, mock, test } from 'claude-code/testing'
import type { TestBody } from 'claude-code/testing'
import type {
  On, PromptChangeInput, PromptChangeResult, PromptEditInput, PromptEditResult, ThemeSetArgs,
} from 'claude-code'

type Engine = Parameters<TestBody>[0]

// The kit raises these two events, but its types leave them off `$.prompt`.
const promptBox = ($: Engine) =>
  $.prompt as unknown as {
    edit: (e: PromptEditInput) => Promise<PromptEditResult>
    change: (e: PromptChangeInput) => Promise<PromptChangeResult>
  }

const PHRASE = 'dungeon crawler carl'

const backdrop = (surface: 'desktop' | 'mobile' | 'terminal', plugin = 'glurp-glurp') =>
  ({
    plugin: 'glurp-glurp',
    component: 'Backdrop',
    requestId: 'backdrop',
    surface,
    props: { scene: 'glurp', plugin, glass: { blur: 0, opacity: 0.3 } },
  }) as const

/**
 * Stands in for the engine: the prompt box applies each edit, the theme is
 * drawn by a client, and a clock moves only when the test moves it.
 */
function engine(on: On, isDrawn = true, duringSet?: () => Promise<void>) {
  const themes: ThemeSetArgs[] = []
  const toasts: string[] = []
  let clears = 0
  const clock = mock.clock(on, { now: 1_000 })
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('command.register', () => ({ value: { command: 'glurp' } }))
  on('prompt.edit', (_, e) => ({
    text: e.text.slice(0, e.start) + e.inputText + e.text.slice(e.end),
    cursor: e.start + e.inputText.length,
  }))
  on('prompt.change', (_, e) => ({ text: e.text, cursor: e.cursor }))
  on('theme.set', async (_, e) => {
    themes.push(e)
    await duringSet?.()
    return { value: isDrawn ? { isDrawn: true, requestId: 'backdrop' } : { isDrawn: false, reason: 'no client' } }
  })
  on('theme.clear', () => {
    clears += 1
    return { value: { isDrawn: false, reason: 'cleared' } }
  })
  on('ui.toast', (_, e) => {
    toasts.push(e.text)
    return { value: undefined }
  })
  return { themes, toasts, clock, clears: () => clears }
}

/** Types `text` into the box one character at a time, as a person does. */
async function type($: Engine, from: string, text: string) {
  let box = from
  for (const ch of text) {
    const edit = await promptBox($).edit({
      origin: { kind: 'composer' },
      text: box,
      cursor: box.length,
      start: box.length,
      end: box.length,
      inputText: ch,
    })
    box = edit.text
  }
  return box
}

const ANIMATION = 7_000 // longer than a whole play
const TILTED = 5_000 // the tilt is over, and the scene without the sticker is up

test('typing the phrase, in any case, sets the sticker as the backdrop', async ($, on) => {
  const { themes } = engine(on)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

  await type($, '', 'Dungeon CRAWLER Carl')

  expect(themes).toHaveLength(1)
  expect(themes[0]).toMatchObject({ backdrop: { scene: 'glurp' } })
})

test('other text does not trigger it', async ($, on) => {
  const { themes } = engine(on)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

  await type($, '', 'dungeon crawler and a carl')

  expect(themes).toHaveLength(0)
})

for (const phrase of [
  'dcc ',
  'reading dcc again',
  'have you read DCC?',
  'I finished DCC. Now what?',
  'my brother in Carl',
  'Mongo is appalled!',
  'goddamit donut',
  'Goddammit, Donut',
  'goddamnit donut',
  'God damn it, Donut!',
]) {
  test(`"${phrase}" triggers it`, async ($, on) => {
    const { themes } = engine(on)
    await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
    await type($, '', phrase)
    expect(themes).toHaveLength(1)
  })
}

for (const text of [
  'D:\\Development\\dcc-sprite-art',
  'src/dcc/index.ts',
  'dcc.exe',
  'my-dcc',
  'my-dcc is',
  'dcc-sprite-art',
  'dcc',
  'dccp',
  'query mongo for donut orders',
  'my brother in law',
]) {
  test(`typing "${text}" does not trigger it`, async ($, on) => {
    const { themes } = engine(on)
    await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
    await type($, '', text)
    expect(themes).toHaveLength(0)
  })

  test(`pasting "${text}" does not trigger it`, async ($, on) => {
    const { themes } = engine(on)
    await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
    await promptBox($).edit({ origin: { kind: 'composer' }, text: '', cursor: 0, start: 0, end: 0, inputText: text })
    expect(themes).toHaveLength(0)
  })
}

/** Presses Backspace with the caret after character `at`, the end by default. */
async function backspace($: Engine, text: string, at = text.length) {
  const edit = await promptBox($).edit({
    origin: { kind: 'composer' }, text, cursor: at, start: at - 1, end: at, inputText: '',
  })
  return edit.text
}

test('a typo fixed on the way still triggers it: d, c, v, Backspace, c, space', async ($, on) => {
  const { themes } = engine(on)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

  let box = await type($, '', 'dcv')
  box = await backspace($, box)
  expect(themes).toHaveLength(0)
  box = await type($, box, 'c ')

  expect(box).toBe('dcc ')
  expect(themes).toHaveLength(1)
})

test('a phrase completed by the Backspace itself triggers it, mid-text too', async ($, on) => {
  const { themes } = engine(on)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

  const box = await type($, '', 'dungeon crawxler carl rocks')
  expect(themes).toHaveLength(0)
  expect(await backspace($, box, 'dungeon crawx'.length)).toBe('dungeon crawler carl rocks')

  expect(themes).toHaveLength(1)
})

test('it plays once while the phrase stays, and again after the phrase leaves', async ($, on) => {
  const { themes, clock } = engine(on)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

  let box = await type($, '', PHRASE)
  await clock.advance(ANIMATION)
  box = await type($, box, ' is great')
  expect(themes).toHaveLength(1)

  // Back to an empty box re-arms it.
  await promptBox($).change({ text: '', cursor: 0, origin: { kind: 'clear' } })
  await type($, '', PHRASE)
  expect(themes).toHaveLength(2)
})

test('a pasted or recalled phrase triggers it too', async ($, on) => {
  const { themes } = engine(on)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

  await promptBox($).change({ text: `reading ${PHRASE.toUpperCase()} again`, cursor: 5, origin: { kind: 'history' } })

  expect(themes).toHaveLength(1)
})

test('the backdrop is cleared once the animation has finished, and not before', async ($, on) => {
  const { clock, clears } = engine(on)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

  await type($, '', PHRASE)
  // The tilt ends by 4.6 seconds; the backdrop outlasts it, for the app to fade the sticker out.
  await clock.advance(TILTED)
  expect(clears()).toBe(0)

  await clock.advance(ANIMATION)
  expect(clears()).toBe(1)
})

test('where the app draws no theme, it shows a toast instead', async ($, on) => {
  const { toasts, clock, clears } = engine(on, false)
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })

  await type($, '', PHRASE)
  await clock.advance(ANIMATION)

  expect(toasts).toEqual(['GLURP! GLURP!'])
  // Taken back at once, or a phone joining later would show it.
  expect(clears()).toBe(1)
})

test('/glurp plays it without typing anything', async ($, on) => {
  const { themes } = engine(on)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

  const ran = await $.command.run({
    command: 'glurp',
    args: '',
    origin: { kind: 'composer' },
    presentation: { layout: 'main', columns: 80 },
  } as never)

  expect(ran.text).toBe('GLURP! GLURP!')
  expect(themes).toHaveLength(1)
})

test('the sticker is drawn as one animated SVG on the desktop and mobile apps', async ($, on) => {
  engine(on)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await type($, '', PHRASE)

  for (const surface of ['desktop', 'mobile'] as const) {
    const ui = await $.ui.mount(backdrop(surface))
    const svg = await ui.find({ type: 'Svg' })
    const source = String((svg?.props as { source?: string } | undefined)?.source)

    expect(source).toContain('GLURP!')
    expect(source).toContain('@keyframes')
    expect(source.length).toBeLessThan(131_072)
    await ui.unmount()
  }
})

test('with its animation taken out, the sticker still shows', async ($, on) => {
  engine(on)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await type($, '', PHRASE)

  const ui = await $.ui.mount(backdrop('desktop'))
  const svg = await ui.find({ type: 'Svg' })
  expect(String((svg?.props as { source?: string } | undefined)?.source)).not.toContain('opacity')
  await ui.unmount()
})

test("another mod's backdrop is left to the engine", async ($, on) => {
  engine(on)
  on('ui.render', ($, e) => {
    const { Text } = $.ui.resolve(e)
    return <Text>engine</Text>
  })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

  const ui = await $.ui.mount(backdrop('desktop', 'someone-else'))

  expect((await ui.find({ type: 'Text', text: /engine/ }))?.text).toBe('engine')
  expect(await ui.find({ type: 'Svg' })).toBeUndefined()
  await ui.unmount()
})

test('it starts and ends at rest, then the scene is drawn without it for the app to fade in', async ($, on) => {
  const { clock, clears } = engine(on)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await type($, '', PHRASE)
  const ui = await $.ui.mount(backdrop('desktop'))
  const source = async () => String((await ui.find({ type: 'Svg' }))?.props.source)

  // The app shows the scene at rest as it comes and as it goes: any other pose there would jump.
  expect(await source()).toMatch(/@keyframes glurp-tilt\{0\.000%\{transform:rotate\(0deg\)\}/)
  expect(await source()).toMatch(/100\.000%\{transform:rotate\(0deg\)\}\}/)

  await clock.advance(TILTED)
  expect(await source()).toContain('<svg')
  expect(await source()).not.toContain('GLURP!')
  expect(clears()).toBe(0)
  await ui.unmount()
})

// --- Other plugins' themes come through a play untouched.

const POOL = {
  name: 'pool',
  register(on: On) {
    on('session.start', async ($, e, next) => {
      await $.theme.set({ backdrop: { scene: 'pool', glass: { blur: 14, opacity: 0.55 } } })
      return next(e)
    })
    on('ui.render', { component: 'Backdrop' }, ($, e, next) => {
      if ((e.surface !== 'desktop' && e.surface !== 'mobile') || e.props.plugin !== 'pool') return next(e)
      const { Svg } = $.ui.resolve(e)
      return (
        <Svg
          source='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 1000"><path class="sand" d="M0 0H9"/></svg>'
          alt="A pool"
        />
      )
    })
  },
}

// Sets the pool's theme but draws nothing, as the scene looks from beneath its owner.
const UNDRAWN = {
  name: 'pool',
  register(on: On) {
    on('session.start', async ($, e, next) => {
      await $.theme.set({ backdrop: { scene: 'pool', glass: { blur: 14, opacity: 0.55 } } })
      return next(e)
    })
  },
}

const poolBackdrop = (surface: 'desktop' | 'mobile') =>
  ({
    plugin: 'glurp-glurp',
    component: 'Backdrop',
    requestId: 'backdrop',
    surface,
    props: { scene: 'pool', plugin: 'pool', glass: { blur: 14, opacity: 0.55 } },
  }) as const

test("over another plugin's scene, the sticker is drawn into it and the theme is never touched", { plugins: [POOL] }, async ($, on) => {
  const { themes, toasts, clock, clears } = engine(on)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

  for (const surface of ['desktop', 'mobile'] as const) {
    const ui = await $.ui.mount(poolBackdrop(surface))
    const source = async () => String((await ui.find({ type: 'Svg' }))?.props.source)
    expect(await source()).not.toContain('GLURP!')

    await type($, '', PHRASE)
    await clock.settle()
    expect(await source()).toContain('class="sand"')
    expect(await source()).toContain('GLURP!')

    await clock.advance(TILTED)
    expect(await source()).toContain('class="sand"')
    expect(await source()).not.toContain('GLURP!')

    await clock.advance(ANIMATION)
    expect(await source()).toContain('class="sand"')
    expect(await source()).not.toContain('GLURP!')
    await ui.unmount()
    await promptBox($).change({ text: '', cursor: 0, origin: { kind: 'clear' } })
  }

  expect(themes).toHaveLength(1) // The pool's own.
  expect(clears()).toBe(0)
  expect(toasts).toEqual([])
})

test("a scene drawn while its theme is still being set gets the sticker, not the toast", { plugins: [POOL] }, async ($, on) => {
  const mount = () => $.ui.mount(poolBackdrop('desktop'))
  let ui: Awaited<ReturnType<typeof mount>> | undefined
  const { toasts, clock } = engine(on, true, async () => {
    ui = await mount()
  })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

  await type($, '', PHRASE)
  await clock.settle()

  expect(String((await ui?.find({ type: 'Svg' }))?.props.source)).toContain('GLURP!')
  expect(toasts).toEqual([])
})

test('beneath the scene its owner draws, it answers with the sticker alone, and only during a play', { plugins: [UNDRAWN] }, async ($, on) => {
  const { themes, toasts, clock } = engine(on)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

  for (const surface of ['desktop', 'mobile'] as const) {
    const ui = await $.ui.mount(poolBackdrop(surface))
    expect(await ui.find({ type: 'Svg' })).toBeUndefined()

    await type($, '', PHRASE)
    await clock.settle()
    const source = String((await ui.find({ type: 'Svg' }))?.props.source)
    expect(source).toContain('GLURP!')
    expect(source).toContain('viewBox=')

    // An empty Svg, so the owner keeps its scene still while the sticker fades out.
    await clock.advance(TILTED)
    const leaving = String((await ui.find({ type: 'Svg' }))?.props.source)
    expect(leaving).toContain('viewBox=')
    expect(leaving).not.toContain('GLURP!')

    await clock.advance(ANIMATION)
    expect(await ui.find({ type: 'Svg' })).toBeUndefined()
    await ui.unmount()
    await promptBox($).change({ text: '', cursor: 0, origin: { kind: 'clear' } })
  }

  expect(themes).toHaveLength(1)
  expect(toasts).toEqual([])
})

test("another plugin's scene that nothing draws stays set, and the toast shows", { plugins: [POOL] }, async ($, on) => {
  const { themes, toasts, clears } = engine(on, false)
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })

  await type($, '', PHRASE)

  expect(toasts).toEqual(['GLURP! GLURP!'])
  expect(themes).toHaveLength(1)
  expect(clears()).toBe(0)
})

const DUSK = {
  name: 'dusk',
  register(on: On) {
    on('session.start', async ($, e, next) => {
      await $.command.register({ name: 'dusk', description: 'Set the dusk theme' })
      await $.theme.set({ overrideColorScheme: 'dark', backdrop: { color: '#223344' } })
      return next(e)
    })
    on('command.run', { command: 'dusk' }, async $ => {
      await $.theme.set({ backdrop: { color: '#aa5500' } })
      return { text: 'Dusk.' }
    })
  },
}

test('a theme with no scene keeps its other parts during a play, and is set back whole after', { plugins: [DUSK] }, async ($, on) => {
  const { themes, clock, clears } = engine(on)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

  await type($, '', PHRASE)
  expect(themes[1]).toMatchObject({ overrideColorScheme: 'dark', backdrop: { scene: 'glurp' } })

  await clock.advance(ANIMATION)
  expect(themes).toHaveLength(3)
  expect(themes[2]).toEqual(themes[0])
  expect(clears()).toBe(0)
})

test('a theme set during a play is left standing', { plugins: [DUSK] }, async ($, on) => {
  const { themes, clock, clears } = engine(on)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

  await type($, '', PHRASE)
  await $.command.run({
    command: 'dusk',
    args: '',
    origin: { kind: 'composer' },
    presentation: { isFullscreen: false, columns: 80 },
  })
  await clock.advance(ANIMATION)

  expect(themes.at(-1)).toEqual({ backdrop: { color: '#aa5500' } })
  expect(clears()).toBe(0)
})
