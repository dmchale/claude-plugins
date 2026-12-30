import { expect, test } from 'claude-code/testing'
import type { On } from 'claude-code'

const VIEW = { scroll: { offset: 0, bodyRows: 40 }, view: {} } as const

const BAND = {
  hasSurvey: false,
  isCollapsed: false,
  isWorking: false,
  maxRows: 6,
  bodyColumns: 80,
  ...VIEW,
} as const

const PANE = {
  title: 'Hitboxes',
  isFocused: false,
  bodyColumns: 40,
  placement: 'dock',
  ...VIEW,
} as const

const RUN = { command: 'hitbox', args: '', origin: { kind: 'composer' }, presentation: { isFullscreen: false, columns: 80 } } as const

const REPLY = {
  plugin: 'hitbox',
  component: 'AssistantMessage',
  surface: 'desktop',
  requestId: 'm1',
  props: { text: 'Hello', isFirstOfReply: true },
} as const

/** Stands in for the engine: its own drawing of every part is the word "engine". */
function engine(on: On) {
  const panes: string[] = []
  on('command.register', () => ({ value: { command: 'hitbox' } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('ui.open', (_, e) => {
    panes.push(`open ${e.id}`)
    return { value: { isPlaced: true } }
  })
  on('ui.close', (_, e) => {
    panes.push(`close ${e.id}`)
    return { value: undefined }
  })
  on('ui.render', { plugin: '*' }, ($, e) => {
    const { Text } = $.ui.resolve(e)
    return <Text>engine</Text>
  })
  return panes
}

test('off, every part is the engine\'s own', async ($, on) => {
  engine(on)
  const ui = await $.ui.mount(REPLY)

  expect(await ui.find({ type: 'Text', text: /AssistantMessage/ })).toBeUndefined()
  expect((await ui.find({ type: 'Text' }))?.text).toBe('engine')
  await ui.unmount()
})

test('/hitbox outlines a reply already on screen, and again puts it back', async ($, on) => {
  const panes = engine(on)
  const ui = await $.ui.mount(REPLY)

  await $.command.run(RUN)
  expect((await ui.find({ type: 'Text', text: /AssistantMessage/ }))?.text).toBe(' AssistantMessage ')
  expect(await ui.find({ type: 'Text', text: /^engine$/ })).toBeDefined()

  await $.command.run(RUN)
  expect(await ui.find({ type: 'Text', text: /AssistantMessage/ })).toBeUndefined()
  expect(panes).toEqual(['open hitbox', 'close hitbox'])
  await ui.unmount()
})

test('a tool call is named, and keeps its row', async ($, on) => {
  engine(on)
  await $.command.run(RUN)
  const ui = await $.ui.mount({
    plugin: 'hitbox',
    component: 'ToolUse',
    surface: 'desktop',
    requestId: 't1',
    props: {
      tool_use_id: 't1',
      tool: 'Bash',
      input: { command: 'ls' },
      isRunning: false,
      isErrored: false,
      isInterrupted: false,
    },
  })

  expect(await ui.find({ type: 'Text', text: /ToolUse · Bash/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /^engine$/ })).toBeDefined()
  await ui.unmount()
})

test('the band shows where a row goes, and yields to a survey', async ($, on) => {
  engine(on)
  await $.command.run(RUN)
  const site = { plugin: 'hitbox', component: 'AbovePrompt', surface: 'desktop' } as const

  const ui = await $.ui.mount({ ...site, props: BAND })
  expect(await ui.find({ type: 'Text', text: /^ AbovePrompt $/ })).toBeDefined()
  await ui.unmount()

  const busy = await $.ui.mount({ ...site, props: { ...BAND, hasSurvey: true } })
  expect(await busy.find({ type: 'Text', text: /^ AbovePrompt $/ })).toBeUndefined()
  await busy.unmount()
})

test('the gutter marker fits the room there is', async ($, on) => {
  engine(on)
  await $.command.run(RUN)

  for (const [maxColumns, label] of [[14, ' BesidePrompt '], [8, ' Beside '], [6, 'Beside'], [2, 'BP'], [1, 'engine']] as const) {
    const ui = await $.ui.mount({
      plugin: 'hitbox',
      component: 'BesidePrompt',
      surface: 'desktop',
      props: { maxColumns, floatRows: 10, floatColumns: 80, isWorking: false, view: {} },
    })
    expect((await ui.find({ type: 'Text' }))?.text).toBe(label)
    await ui.unmount()
  }
})

test('a slash menu row is marked in one line', async ($, on) => {
  engine(on)
  await $.command.run(RUN)
  const ui = await $.ui.mount({
    plugin: 'hitbox',
    component: 'CommandRow',
    surface: 'desktop',
    props: { name: 'compact', description: 'Compact', source: 'builtin' },
  })

  expect(await ui.find({ type: 'Text', text: /CommandRow/ })).toBeDefined()
  await ui.unmount()
})

test('the right-click menu names the part, and turns the outlines off', async ($, on) => {
  engine(on)
  await $.command.run(RUN)
  const ui = await $.ui.mount({
    plugin: 'hitbox',
    component: 'ContextMenu',
    surface: 'desktop',
    props: { row: { component: 'UserMessage', requestId: 'm0' } },
  })

  expect(await ui.find({ type: 'Text', text: /ContextMenu on UserMessage/ })).toBeDefined()
  await ui.press({ key: 'off' })
  expect(await ui.find({ key: 'off' })).toBeUndefined()
  await ui.unmount()
})

test('the pane lists the parts and has a switch, on every surface', async ($, on) => {
  engine(on)
  for (const surface of ['terminal', 'desktop', 'vscode', 'mobile'] as const) {
    const ui = await $.ui.mount({ plugin: 'hitbox', component: 'Pane', requestId: 'hitbox', surface, props: PANE })

    expect(await ui.find({ type: 'Text', text: /Backdrop/ })).toBeDefined()
    expect((await ui.find({ key: 'toggle' }))?.text).toBe('Show hitboxes')
    await ui.press({ key: 'toggle' })
    expect((await ui.find({ key: 'toggle' }))?.text).toBe('Hide hitboxes')
    await ui.press({ key: 'toggle' })
    await ui.unmount()
  }
})

test("another mod's pane is outlined around its own drawing", async ($, on) => {
  engine(on)
  await $.command.run(RUN)
  const ui = await $.ui.mount({ plugin: 'notes', component: 'Pane', requestId: 'notes', surface: 'desktop', props: { ...PANE, title: 'notes' } })

  expect(await ui.find({ type: 'Text', text: /Pane · notes/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /^engine$/ })).toBeDefined()
  await ui.unmount()
})

// The engine draws the whole band, a row for each plugin; the test's own hooks are the plugin "test".
test("another mod's row above the box gets its name", async ($, on) => {
  engine(on)
  await $.command.run(RUN)
  const ui = await $.ui.mount({ plugin: 'hitbox', component: 'AbovePrompt', surface: 'desktop', props: BAND })

  expect(await ui.find({ type: 'Text', text: /AbovePrompt · test/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /^engine$/ })).toBeDefined()
  await ui.unmount()
})

test('a mod with nothing to show above the box gets no outline', async ($, on) => {
  on('ui.render', { component: 'AbovePrompt' }, (_, e, next) => next(e))
  on('command.register', () => ({ value: { command: 'hitbox' } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  await $.command.run(RUN)
  const ui = await $.ui.mount({ plugin: 'hitbox', component: 'AbovePrompt', surface: 'desktop', props: BAND })

  expect(await ui.find({ type: 'Text', text: /your row here/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /AbovePrompt · test/ })).toBeUndefined()
  await ui.unmount()
})
