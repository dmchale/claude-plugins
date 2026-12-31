import { expect, mock, test } from 'claude-code/testing'
import type { TestBody } from 'claude-code/testing'
import type { ThemeSetArgs } from 'claude-code'

const TYPED = { origin: { kind: 'composer' }, presentation: { isFullscreen: false, columns: 100 } } as const
const BACKDROP = {
  plugin: 'hud',
  component: 'Backdrop',
  requestId: 'backdrop',
  props: { scene: 'hud', plugin: 'hud', glass: { blur: 10, opacity: 0.6 } },
  surface: 'desktop',
} as const
const START = { cwd: '/', surface: 'desktop', isInteractive: true } as const
const RESET = '2030-01-01T05:00:00Z'
const BEFORE = Date.parse('2030-01-01T04:00:00Z')

const usage = (five: number, percent: number | undefined, week: number) => ({
  startedAt: 0,
  context: { window: 200_000, percent },
  rateLimits: [
    { kind: 'five_hour', percentUsed: five, resetsAt: RESET },
    { kind: 'seven_day', percentUsed: week },
  ],
})
const NOTHING = { startedAt: 0, context: { window: 200_000 }, rateLimits: [] }

type On = Parameters<typeof mock.store>[0]

let lastSet: ThemeSetArgs | undefined
let clock: ReturnType<typeof mock.clock>

function engine(on: On, said: object, stored: Record<string, unknown> = {}, now = BEFORE) {
  const calls: string[] = []
  mock.store(on, stored)
  on('command.register', () => ({ value: { command: 'hud' } }))
  on('session.usage', () => ({ value: said }) as never)
  clock = mock.clock(on, { now })
  on('theme.set', (_, e) => {
    calls.push('set')
    lastSet = e
    return { value: { isDrawn: true, requestId: 'backdrop' } }
  })
  on('theme.clear', () => {
    calls.push('clear')
    return { value: undefined } as never
  })
  on('ui.render', { component: 'BesidePrompt' }, ($, e) => {
    const { Text } = $.ui.resolve(e)
    return <Text>.</Text>
  })
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  return calls
}

type Mounts = Parameters<TestBody>[0]

/** The app says how wide the chat pane is, and how much is free beside the message box. */
async function resize($: Mounts, floatColumns: number, maxColumns: number) {
  const props = { floatColumns, maxColumns, floatRows: 9, isWorking: false, view: {} }
  const ui = await $.ui.mount({ plugin: 'hud', component: 'BesidePrompt', requestId: 'beside', surface: 'desktop', props })
  await clock.settle()
  await ui.unmount()
}

async function start($: Mounts) {
  await $.session.start(START)
  await resize($, 197, 48)
  await clock.advance(2000)
}

test('the orbs and flasks show what is left', async ($, on) => {
  engine(on, usage(28, 42, 36))
  await start($)
  const ui = await $.ui.mount(BACKDROP)
  const svg = await ui.find({ type: 'Svg' })
  const source = String(svg?.props.source)
  expect(source).toContain('id="health-level" transform="translate(0 36.96)"')
  expect(source).toContain('id="mana-level" transform="translate(0 55.44)"')
  expect(source).toContain('>72%<')
  expect(source).toContain('>58%<')
  expect(source).toContain('WEEKLY 64%')
  expect(source).toContain('id="vial-2" x="-10" width="20" y="0.84"')
  expect(source).toContain('id="low-health" opacity="0"')
  expect(source).not.toMatch(/\{|undefined|NaN/)
  expect(source.length).toBeLessThan(131_072)
  await ui.unmount()
})

test('low health warns', async ($, on) => {
  engine(on, usage(80, 42, 36))
  await start($)
  const ui = await $.ui.mount(BACKDROP)
  const source = String((await ui.find({ type: 'Svg' }))?.props.source)
  expect(source).toContain('id="low-health" opacity="1"')
  expect(source).toContain('fill="url(#warning)"')
  await ui.unmount()
})

test('figures nobody has yet read as unknown, not as empty', async ($, on) => {
  engine(on, NOTHING)
  await start($)
  const ui = await $.ui.mount(BACKDROP)
  const svg = await ui.find({ type: 'Svg' })
  expect(String(svg?.props.source)).toContain('id="low-health" opacity="0"')
  expect(String(svg?.props.source)).toContain('WEEKLY --')
  expect(String(svg?.props.alt)).toContain('5-hour limit: unknown')
  await ui.unmount()
})

test('a limit past its reset is whole again', async ($, on) => {
  engine(on, usage(95, 42, 36), {}, Date.parse(RESET) + 1)
  await start($)
  const ui = await $.ui.mount(BACKDROP)
  expect(String((await ui.find({ type: 'Svg' }))?.props.alt)).toContain('5-hour limit: 100% left')
  await ui.unmount()
})

test('/hud turns it off and on, and an unknown theme changes nothing', async ($, on) => {
  const calls = engine(on, NOTHING)
  await start($)
  calls.length = 0
  await $.command.run({ command: 'hud', args: '', ...TYPED })
  await $.command.run({ command: 'hud', args: '', ...TYPED })
  await $.command.run({ command: 'hud', args: 'nope', ...TYPED })
  expect(calls).toEqual(['clear', 'set'])
})

test('/hud themes numbers the themes, and marks the one you have', async ($, on) => {
  engine(on, NOTHING, { theme: 'neon-coast' })
  await start($)
  const { text } = await $.command.run({ command: 'hud', args: 'themes', ...TYPED })
  expect(text).toContain('1. reliquary\n2. neon-coast (current)\n3. pale-deep\n4. clear-orbit\n5. black-chrome\n6. save-point\n')
})

test('/hud <number> picks that theme', async ($, on) => {
  engine(on, NOTHING)
  await start($)
  const labels = ['Reliquary', 'Neon Coast', 'Pale Deep', 'Clear Orbit', 'Black Chrome', 'Save Point']
  for (const [i, label] of labels.entries()) {
    const { text } = await $.command.run({ command: 'hud', args: String(i + 1), ...TYPED })
    expect(text).toBe(`The HUD is on: ${label}.`)
    expect(lastSet?.colors?.label).toBe(label)
  }
})

test('a number with no theme changes nothing', async ($, on) => {
  const calls = engine(on, NOTHING)
  await start($)
  calls.length = 0
  for (const args of ['0', '7', '-1', '1.5', '03', '1e0', '3 4']) {
    const { text } = await $.command.run({ command: 'hud', args, ...TYPED })
    expect(text).toContain('Nothing changed')
  }
  expect(calls).toEqual([])
})

test('turned off, it stays off in a new session', async ($, on) => {
  const calls = engine(on, NOTHING, { isOff: true })
  await $.session.start(START)
  expect(calls).toEqual([])
})
async function drawn($: Mounts) {
  const ui = await $.ui.mount(BACKDROP)
  const { values } = (await ui.find({ type: 'Shader' }))?.props as { values: { pane: number; box: number; health: number; mana: number; motion: number; look: number } }
  const source = String((await ui.find({ type: 'Svg' }))?.props.source)
  await ui.unmount()
  const x = (dock: string) => Number(new RegExp(`id="${dock}-dock" x="([\\d.]+)" width="([\\d.]+)"`).exec(source)?.[1])
  return { ...values, health100: values.health, mana100: values.mana, source, health: x('health'), mana: x('mana'), width: Number(/id="health-dock" x="[\d.]+" width="([\d.]+)"/.exec(source)?.[1]) }
}

test('the picture alone puts the orbs beside the message box, at any width', async ($, on) => {
  engine(on, usage(28, 42, 36))
  await $.session.start(START)
  // What the app reported at each width, and how wide the pane was, in points.
  for (const [cells, free, points] of [[243, 71, 1918], [197, 48, 1558], [148, 23, 1176]] as const) {
    await resize($, cells, free)
    await clock.advance(2000)
    const { pane, box, health, mana, width } = await drawn($)
    expect(box).toBe(768)
    expect(Math.abs(pane - points)).toBeLessThan(12)
    const gap = (pane - 768) / 2
    expect(health).toBeGreaterThan(0)
    expect(health + width).toBeLessThan(gap)
    expect(mana).toBeGreaterThan(pane - gap)
    expect(mana + width).toBeLessThan(pane)
  }
})

test('no room beside the message box is no trouble', async ($, on) => {
  engine(on, usage(28, 42, 36))
  await $.session.start(START)
  await resize($, 90, 0)
  await clock.advance(2000)
  expect((await drawn($)).source).not.toMatch(/\{|undefined|NaN|width="-/)
})

test('a sidebar sliding open redraws the HUD once, when it has stopped', async ($, on) => {
  const calls = engine(on, usage(28, 42, 36))
  await start($)
  const before = await drawn($)
  calls.length = 0
  // What the app reported as a right panel opened.
  for (const [cells, free] of [[168, 33], [178, 38], [197, 47], [202, 50]] as const) {
    await resize($, cells, free)
    await clock.advance(200)
    expect((await drawn($)).source).toBe(before.source)
  }
  await resize($, 206, 52)
  await clock.advance(1000)
  expect(Math.abs((await drawn($)).pane - 1640)).toBeLessThan(12)
  // The theme is not sent again, which would only draw it a second time.
  expect(calls).toEqual([])
})

test('a sidebar opened and shut again at once redraws nothing', async ($, on) => {
  engine(on, usage(28, 42, 36))
  await start($)
  const before = await drawn($)
  await resize($, 154, 27)
  await clock.advance(100)
  await resize($, 197, 48)
  await clock.advance(1000)
  expect((await drawn($)).source).toBe(before.source)
})

test('/hud bg and /hud background both switch the scenery', async ($, on) => {
  engine(on, NOTHING)
  await start($)
  const hasChapel = async () => (await drawn($)).source.includes('<g id="background">')
  expect(await hasChapel()).toBe(true)
  await $.command.run({ command: 'hud', args: 'bg', ...TYPED })
  expect(await hasChapel()).toBe(false)
  await $.command.run({ command: 'hud', args: 'background', ...TYPED })
  expect(await hasChapel()).toBe(true)
})

test('scenery turned off stays off in a new session', async ($, on) => {
  engine(on, NOTHING, { isPlain: true })
  await start($)
  expect((await drawn($)).source).not.toContain('<g id="background">')
})

test('a phone gets the picture alone, orbs in its corners', async ($, on) => {
  engine(on, usage(28, 42, 36))
  await start($)
  const ui = await $.ui.mount({ ...BACKDROP, surface: 'mobile' })
  expect(await ui.find({ type: 'Shader' })).toBeUndefined()
  expect(String((await ui.find({ type: 'Svg' }))?.props.source)).toContain('id="mana-dock" x="76%" width="24%"')
  await ui.unmount()
})

test('the mana orb measures the window the app does, not the larger one of the model', async ($, on) => {
  const context = { window: 1_000_000, tokens: 339_300, percent: 34 }
  engine(on, { ...usage(28, 34, 36), context: { ...context, breakdown: { rawMaxTokens: 400_000 } } })
  on('session.measure', (_, e) => ({ changed: e.changed }))
  await start($)
  expect((await drawn($)).source).toContain('id="mana-value" y="9" font-size="34" font-weight="bold">15%<')

  // What is pushed after a turn carries no breakdown.
  await $.session.measure({ context: { ...context, tokens: 100_000 }, rateLimits: [], changed: ['context'] })
  expect((await drawn($)).mana100).toBe(75)
})

test('the look always brings its own colors, so none linger from another theme', async ($, on) => {
  engine(on, NOTHING)
  await start($)
  expect(lastSet?.colors?.label).toBe('Reliquary')
  expect(lastSet?.overrideColorScheme).toBe('dark')
})

test('captions go once the orbs are too small for them', async ($, on) => {
  engine(on, usage(28, 42, 36))
  await start($)
  const words = async () => (await drawn($)).source.replace(/<svg id="stencils".*?<\/svg>/, '').match(/5 HOUR|CONTEXT|WEEKLY/g) ?? []
  expect(await words()).toEqual(['5 HOUR', 'WEEKLY', 'CONTEXT'])
  // Both sidebars open.
  await resize($, 154, 27)
  await clock.advance(1000)
  expect(await words()).toEqual([])
  // The figures stay.
  for (const figure of ['72%', '64%', '58%']) expect((await drawn($)).source).toContain(`>${figure}<`)
})

test('the flasks empty from the left', async ($, on) => {
  // Half the week left: three and a half flasks.
  engine(on, usage(28, 42, 50))
  await start($)
  const { source } = await drawn($)
  const tops = [0, 1, 2, 3, 4, 5, 6].map(vial => Number(new RegExp(`id="vial-${vial}"[^>]* y="([-\\d.]+)"`).exec(source)?.[1]))
  // 9 is empty, -8 is full.
  expect(tops).toEqual([9, 9, 9, 0.5, -8, -8, -8])
})

const said = (percent: number) => ({ context: { window: 200_000, percent }, rateLimits: [], changed: ['context' as const] })
const WRAP = 'mcp__ccd_turn__wrap_up'

function turns(on: On) {
  on('session.measure', (_, e) => ({ changed: e.changed }))
  on('turn.start', (_, e) => ({ turnId: e.turnId }))
  on('turn.complete', () => ({ text: '' }))
  on('session.state', (_, e) => ({ status: e.status }))
  on('tool.call', () => ({ result: 'ok' }) as never)
}

test('a new figure moves the liquid and leaves the picture, so the shader plays on', async ($, on) => {
  engine(on, usage(28, 42, 36))
  turns(on)
  await start($)
  const before = await drawn($)
  await $.session.measure(said(60))
  const after = await drawn($)
  expect(after.mana100).toBe(40)
  expect(after.source).toBe(before.source)
})

test('with nothing asked, the picture catches up a while after the turn', async ($, on) => {
  engine(on, usage(28, 42, 36))
  turns(on)
  await start($)
  await $.turn.start({ text: 'hi', turnId: 't' })
  await $.session.measure(said(60))
  await $.turn.complete({ turnId: 't', reason: 'answer', answer: '', durationMs: 1 } as never)
  expect((await drawn($)).source).not.toContain('>40%<')
  await clock.advance(11_000)
  expect((await drawn($)).source).toContain('>40%<')
})

test('while the app asks something, nothing redraws the picture: not a figure, a panel or a key', async ($, on) => {
  const calls = engine(on, usage(28, 42, 36))
  turns(on)
  on('prompt.edit', (_, e) => ({ text: e.text, cursor: e.cursor }) as never)
  await start($)
  const before = await drawn($)
  calls.length = 0
  await $.tool.call({ tool: WRAP, ask: 'Push?', recap: 'Done.' } as never)
  await $.session.measure(said(60))
  await $.turn.complete({ turnId: 't', reason: 'answer', answer: '', durationMs: 1 } as never)
  await resize($, 154, 27)
  await clock.advance(20_000)
  const asked = await drawn($)
  expect(asked.source).toBe(before.source)
  expect(asked.pane).toBe(before.pane)
  expect(asked.mana100).toBe(40)
  expect(calls).toEqual([])
  // The person writes, and all of it is drawn.
  await $.turn.start({ text: 'yes', turnId: 'u' })
  await clock.advance(1000)
  const after = await drawn($)
  expect(after.pane).toBeLessThan(before.pane)
  expect(after.source).toContain('>40%<')
})

test('a permission prompt holds the picture too, until it is answered', async ($, on) => {
  engine(on, usage(28, 42, 36))
  turns(on)
  await start($)
  const before = await drawn($)
  await $.session.state({ status: 'waiting', waitingFor: 'permission prompt' })
  await resize($, 154, 27)
  await clock.advance(5000)
  expect((await drawn($)).source).toBe(before.source)
  await $.session.state({ status: 'busy' })
  await clock.advance(1000)
  expect((await drawn($)).pane).toBeLessThan(before.pane)
})

test('/hud animation and /hud anim both switch the motion, with no new picture', async ($, on) => {
  engine(on, usage(28, 42, 36))
  await start($)
  const before = await drawn($)
  expect(before.motion).toBe(1)
  await $.command.run({ command: 'hud', args: 'animation', ...TYPED })
  const still = await drawn($)
  expect(still.motion).toBe(0)
  expect(still.source).toBe(before.source)
  await $.command.run({ command: 'hud', args: 'anim', ...TYPED })
  expect((await drawn($)).motion).toBe(1)
})

test('/hud neon-coast switches the picture, its colors and the shader', async ($, on) => {
  engine(on, usage(85, 42, 50))
  await start($)
  const before = await drawn($)
  expect(before.look).toBe(0)
  await $.command.run({ command: 'hud', args: 'neon-coast', ...TYPED })
  const { source, look, health, mana, width } = await drawn($)
  expect(look).toBe(1)
  expect(lastSet?.colors?.label).toBe('Neon Coast')
  expect(source).toContain('id="star-full"')
  expect(source).toContain('fill="url(#siren)"')
  expect(source).toContain('>15%<')
  expect(source).toContain('WEEKLY 50%')
  expect(source).not.toMatch(/\{|undefined|NaN/)
  expect(source.length).toBeLessThan(131_072)
  // The orbs stand where Reliquary's do, as the shader expects.
  expect([health, mana, width]).toEqual([before.health, before.mana, before.width])
})

for (const [name, label, look, low] of [
  ['pale-deep', 'Pale Deep', 2, 'ember'],
  ['clear-orbit', 'Clear Orbit', 3, 'overheat'],
  ['black-chrome', 'Black Chrome', 4, 'redline'],
  ['save-point', 'Save Point', 5, 'fever'],
] as const) {
  test(`/hud ${name} draws the whole theme`, async ($, on) => {
    engine(on, usage(85, 42, 50))
    await start($)
    const before = await drawn($)
    await $.command.run({ command: 'hud', args: name, ...TYPED })
    const { source, look: shown, health, mana, width } = await drawn($)
    expect(shown).toBe(look)
    expect(lastSet?.colors?.label).toBe(label)
    expect(source).toContain(`fill="url(#${low})"`)
    expect(source).toContain('id="low-health" opacity="1"')
    expect(source).toContain('id="vial-6"')
    expect(source).not.toMatch(/\{|undefined|NaN/)
    expect(source.length).toBeLessThan(131_072)
    expect([health, mana, width]).toEqual([before.health, before.mana, before.width])
    // Every part that is pointed at is there, and only once, but for the scenery, which stands on both sides.
    const ids = [...source.matchAll(/ id="([^"]+)"/g)].map(found => found[1] ?? '')
    const others = ids.filter(id => !id.startsWith('scenery-'))
    expect(others.length).toBe(new Set(others).size)
    for (const [, id] of source.matchAll(/(?:url\(|href=")#([^")]+)/g)) expect(ids).toContain(id)
  })
}

test('Neon Coast has five stars to the week', async ($, on) => {
  engine(on, usage(28, 42, 50), { theme: 'neon-coast' })
  await start($)
  const { source } = await drawn($)
  const tops = [...source.matchAll(/id="vial-\d"[^>]* y="([-\d.]+)"/g)].map(found => Number(found[1]))
  // Half a week is two and a half stars; 10 is empty, -11.5 is full.
  expect(tops).toEqual([10, 10, -0.75, -11.5, -11.5])
})

test('Save Point writes in pixels, not in a font', async ($, on) => {
  engine(on, usage(28, 42, 36), { theme: 'save-point' })
  await start($)
  const { source } = await drawn($)
  expect(source).not.toContain('<text')
  expect(source).toMatch(/id="health-value"[^>]* d="M/)
  expect(source).toMatch(/id="weekly-value"[^>]* d="M/)
})

test('the theme picked last is up in a new session', async ($, on) => {
  engine(on, NOTHING, { theme: 'neon-coast' })
  await start($)
  expect(lastSet?.colors?.label).toBe('Neon Coast')
  expect((await drawn($)).look).toBe(1)
})

test('motion turned off stays off in a new session', async ($, on) => {
  engine(on, usage(28, 42, 36), { isStill: true })
  await start($)
  expect((await drawn($)).motion).toBe(0)
})
