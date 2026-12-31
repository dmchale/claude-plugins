import { expect, mock, test } from 'claude-code/testing'
import type { Mounted } from 'claude-code/testing'
import type { McpToolResult, On } from 'claude-code'

// What Spotify's connector answered for a playing track (trimmed).
const PLAYING = JSON.stringify({
  currently_playing_entity: {
    uri: 'spotify:track:0KeDuUqEX3P0cKzRD5pEom',
    entity_type: 'MUSIC',
    name: 'If I Had $1,000,000',
    creators: [{ name: 'Barenaked Ladies', uri: 'spotify:artist:0dEvJpkqhrcn64d3oI8v79' }],
    url: 'https://open.spotify.com/track/0KeDuUqEX3P0cKzRD5pEom',
    parent: { uri: 'spotify:album:42U1vGhrWUN6TeM5mwN691', entity_type: 'COLLECTION', name: 'Gordon' },
    playback: { status: 'PLAYABLE', duration_ms: '266733' },
    library_status: 'NOT_SAVED',
  },
})
const RESTRICTED = JSON.stringify({
  is_error: true,
  error: {
    title: 'Content not available',
    message: 'The currently playing content cannot be displayed.',
    error_code: 'LICENSOR_RESTRICTED',
  },
})

const band = (surface: 'desktop' | 'terminal', bodyColumns = 75) =>
  ({
    plugin: 'now-playing',
    component: 'AbovePrompt',
    surface,
    props: {
      hasSurvey: false,
      isCollapsed: false,
      isWorking: false,
      maxRows: 6,
      bodyColumns,
      scroll: { offset: 0, bodyRows: 6 },
      view: {},
    },
  }) as const

type Extra = {
  /** What the mod's store holds from earlier sessions. */
  stored?: Record<string, unknown>
  /** The version in the mod's own plugin.json. */
  installed?: string
  /** The version GitHub publishes; null when GitHub answers 404. */
  published?: string | null
  env?: Record<string, string>
  /** Collects each URL the mod fetched. */
  fetched?: string[]
  /** What Spotify answers a save or a removal; it takes them when absent. */
  onLibrary?: () => McpToolResult | Promise<McpToolResult>
  /** The playback state; made from `answer`, with no position, when absent. */
  state?: () => McpToolResult
  /** What Spotify answers play, pause and the skips; it takes them when absent. */
  onSteer?: (tool: string) => McpToolResult
}

const json = (value: unknown): McpToolResult => ({
  content: [{ type: 'text', text: JSON.stringify(value) }],
  isError: false,
})

/** Spotify's playback state (trimmed). */
const stateOf = (playback_status: 'PLAYING' | 'PAUSED', uri?: string, progress_ms?: number) =>
  json({
    playback_status,
    playback_state: {
      progress_ms,
      device: { name: 'LAPTOP' },
      item: uri && { uri, entity_type: 'MUSIC', playback: { status: 'PLAYABLE', duration_ms: '266733' } },
    },
  })

function stateFor(answer: McpToolResult): McpToolResult {
  const text = answer.content[0]?.text ?? ''
  if (text.includes('LICENSOR_RESTRICTED')) return stateOf('PLAYING')
  if (answer.isError) return answer
  const uri = /"uri":"(spotify:track:[^"]+)"/.exec(text)?.[1]
  return uri ? stateOf('PLAYING', uri) : json({ playback_status: 'NONE' })
}

const DONE: McpToolResult = { content: [{ type: 'text', text: 'Done' }], isError: false }

/**
 * Stands in for the engine and Spotify's connector, answering with `answer`,
 * on a local Windows machine where `hasApp` says whether Spotify's app is
 * installed. Returns the commands the mod ran on that machine.
 */
type Connector = 'connected' | 'missing' | 'off'

function engine(
  on: On,
  /** What Spotify answers; a function for answers that change. */
  answer: McpToolResult | (() => McpToolResult),
  hasApp = true,
  /** How the Spotify connector stands; a function for one that changes. */
  connector: Connector | (() => Connector) = 'connected',
  extra: Extra = {},
) {
  const { stored = {}, installed = '0.3.0', published = installed, env = {}, fetched } = extra
  const ran: string[][] = []
  // The time of each ask for what plays.
  const asked: number[] = []
  // Each press of the heart that reached Spotify: the tool and the track.
  const library: string[] = []
  const toasts: string[] = []
  // Every other tool the mod called, by name.
  const called: string[] = []
  const clock = mock.clock(on, { now: 1_000 })
  mock.store(on, stored)
  mock.env(on, env)
  // The one file the mod reads: its own plugin.json (the path in the host's own spelling).
  on('fs.read', (_, e) => ({
    value: /plugin\.json$/.test(e.path) ? JSON.stringify({ version: installed }) : '',
  }))
  on('http.fetch', (_, e) => {
    fetched?.push(e.url)
    return {
      value:
        published === null
          ? { status: 404, ok: false, headers: {}, text: '404: Not Found' }
          : { status: 200, ok: true, headers: {}, text: JSON.stringify({ version: published }) },
    }
  })
  on('command.register', () => ({ value: { command: 'now-playing' } }))
  on('ui.panes', () => ({ value: [] }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.info', () => ({
    value: { transcriptPath: '/t.jsonl', platform: 'windows', isHosted: false },
  }))
  on('tool.list', () => ({ value: [] }))
  on('mcp.connect', (_, e) => {
    const now = typeof connector === 'function' ? connector() : connector
    return {
      value:
        now === 'connected'
          ? { isConnected: true, server: e.server }
          : now === 'off'
            ? { isConnected: false, reason: 'disabled', message: 'The server is turned off.' }
            : { isConnected: false, reason: 'unlisted', message: 'No such server.' },
    }
  })
  on('mcp.call', async (_, e) => {
    const current = () => (typeof answer === 'function' ? answer() : answer)
    if (e.tool === 'get_playback_state') {
      asked.push(clock.now())
      return { value: extra.state?.() ?? stateFor(current()) }
    }
    if (!e.tool.endsWith('_library')) {
      called.push(e.tool)
      if (e.tool === 'get_currently_playing') return { value: current() }
      if (e.tool === 'get_entity') {
        return { value: json({ entities: [JSON.parse(PLAYING).currently_playing_entity] }) }
      }
      return { value: extra.onSteer?.(e.tool) ?? json({ status: 'ACCEPTED' }) }
    }
    {
      library.push(`${e.tool} ${String((e.args as { uri?: string }).uri)}`)
      return { value: (await extra.onLibrary?.()) ?? DONE }
    }
  })
  on('ui.toast', (_, e) => {
    toasts.push(e.text)
    return { value: undefined }
  })
  on('prompt.submit', (_, e) => ({ text: e.text }))
  on('process.run', (_, e) => {
    ran.push([...e.argv])
    const isAppCheck = e.argv[0] === 'reg.exe'
    return {
      value: {
        exitCode: isAppCheck && !hasApp ? 1 : 0,
        stdout: '',
        stderr: '',
        isStdoutTruncated: false,
        isStderrTruncated: false,
      },
    }
  })
  return { ran, clock, asked, library, toasts, called }
}

const TRACK_URI = 'spotify:track:0KeDuUqEX3P0cKzRD5pEom'
const TRACK_URL = 'https://open.spotify.com/track/0KeDuUqEX3P0cKzRD5pEom'
const HANDOFF = ['rundll32.exe', 'url.dll,FileProtocolHandler']

test('a playing track shows as one row: title, artist and length', async ($, on) => {
  engine(on, { content: [{ type: 'text', text: PLAYING }], isError: false })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

  for (const surface of ['desktop', 'terminal'] as const) {
    const ui = await $.ui.mount(band(surface))
    expect((await ui.find({ type: 'Text', text: /If I Had/ }))?.text).toBe('If I Had $1,000,000')
    expect(await byline(ui)).toBe('· Barenaked Ladies · 4:26')
    expect(await ui.find({ type: 'Button', key: 'save' })).toBeTruthy()
    // The heart's label waits hidden; hovering the heart reveals it (the
    // surface applies `hover`, which the kit's found props don't carry).
    const hint = await ui.find({ type: 'Box', key: 'save-hint' })
    expect(hint?.props.display).toBe('none')
    expect(hint?.text).toBe('Save to your Spotify library')
    await expectLogo(ui, surface)
    await ui.unmount()
  }
})

/** Spotify's icon on a surface that draws SVG; its green note on the terminal. */
async function expectLogo(
  ui: Mounted<'desktop' | 'terminal', 'AbovePrompt'>,
  surface: 'desktop' | 'terminal',
) {
  if (surface === 'desktop') {
    const icon = await ui.find({ type: 'Svg' })
    expect(icon?.props.alt).toBe('Spotify')
    expect(String(icon?.props.source)).toContain('#1ED760')
  } else {
    expect((await ui.find({ type: 'Text', text: /♫/ }))?.text).toBe('♫')
  }
}

test('Open in Spotify opens the app when it is installed', async ($, on) => {
  const { ran } = engine(on, { content: [{ type: 'text', text: PLAYING }], isError: false })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

  const ui = await $.ui.mount(band('desktop'))
  await ui.press({ key: 'open' })
  expect(ran).toEqual([
    ['reg.exe', 'query', 'HKCR\\spotify\\shell\\open\\command'],
    [...HANDOFF, TRACK_URI],
  ])
  await ui.unmount()
})

test('the title is the button, and hovering it says so', async ($, on) => {
  engine(on, { content: [{ type: 'text', text: PLAYING }], isError: false })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  for (const surface of ['desktop', 'terminal'] as const) {
    const ui = await $.ui.mount(band(surface))
    expect((await ui.find({ type: 'Button', key: 'open' }))?.text).toContain('If I Had $1,000,000')
    const hint = await ui.find({ type: 'Box', key: 'open-hint' })
    expect(hint?.props.display).toBe('none')
    expect(hint?.text).toBe('Open in Spotify')
    await ui.unmount()
  }
})

test('Open in Spotify falls back to the web without the app', async ($, on) => {
  const { ran } = engine(on, { content: [{ type: 'text', text: PLAYING }], isError: false }, false)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

  const ui = await $.ui.mount(band('desktop'))
  await ui.press({ key: 'open' })
  expect(ran.at(-1)).toEqual([...HANDOFF, TRACK_URL])
  await ui.unmount()
})

test('a phone gets the plain web link, which it opens in its own app', async ($, on) => {
  engine(on, { content: [{ type: 'text', text: PLAYING }], isError: false })
  await $.session.start({ cwd: '/', surface: 'mobile', isInteractive: true })

  const ui = await $.ui.mount({ ...band('desktop'), surface: 'mobile' })
  expect(await ui.find({ type: 'Button', key: 'open' })).toBeFalsy()
  expect((await ui.find({ type: 'Link' }))?.props.href).toBe(TRACK_URL)
  await ui.unmount()
})

const STARTUP_GRACE_MS = 30_000

test('while the session starts, a connector not listed yet reads as connecting', async ($, on) => {
  const { clock } = engine(on, { content: [], isError: false }, true, 'missing')
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await clock.settle()

  for (const surface of ['desktop', 'terminal'] as const) {
    const ui = await $.ui.mount(band(surface))
    expect((await ui.find({ type: 'Text', text: /Spotify/ }))?.text).toBe('Connecting to Spotify…')
    expect(await ui.find({ type: 'Text', text: /needs the Spotify connector/ })).toBeFalsy()
    await expectLogo(ui, surface)
    await ui.unmount()
  }
})

test('a connector that joins a few seconds in goes straight to the track', async ($, on) => {
  let connector: Connector = 'missing'
  const playing = { content: [{ type: 'text' as const, text: PLAYING }], isError: false }
  const { clock } = engine(on, playing, true, () => connector)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await clock.settle()

  connector = 'connected'
  await clock.advance(2_000) // The next quick look, well before the 10-second poll.
  const ui = await $.ui.mount(band('desktop'))
  expect((await ui.find({ type: 'Text', text: /If I Had/ }))?.text).toBe('If I Had $1,000,000')
  await ui.unmount()
})

test('without the Spotify connector, the row says where to add it', async ($, on) => {
  const { clock } = engine(on, { content: [], isError: false }, true, 'missing')
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  // Past the startup wait: by now a connector would have joined.
  await clock.advance(STARTUP_GRACE_MS + 1_000)

  for (const surface of ['desktop', 'terminal'] as const) {
    const ui = await $.ui.mount(band(surface))
    expect((await ui.find({ type: 'Text', text: /connector/ }))?.text).toBe(
      'Now Playing needs the Spotify connector · add it at claude.ai → Settings → Connectors',
    )
    expect(await ui.find({ type: 'Button', key: 'retry' })).toBeTruthy()
    // With its chrome: a terminal draws `[ Retry ]`, not one more word of the sentence.
    expect((await ui.find({ type: 'Button', key: 'retry' }))?.props.plain).toBeUndefined()
    await expectLogo(ui, surface)
    await ui.unmount()
  }
})

test('with the connector turned off, the row asks to turn it on', async ($, on) => {
  engine(on, { content: [], isError: false }, true, 'off')
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

  const ui = await $.ui.mount(band('desktop'))
  expect((await ui.find({ type: 'Text', text: /connector/ }))?.text).toBe(
    'Turn on the Spotify connector for this session to see Now Playing',
  )
  await ui.unmount()
})

// The person typing /now-playing at the prompt.
const TYPED = {
  command: 'now-playing',
  args: '',
  origin: { kind: 'composer' },
  presentation: { isFullscreen: false, columns: 80 },
} as const

test('/now-playing hides the row and shows it again', async ($, on) => {
  engine(on, { content: [{ type: 'text', text: PLAYING }], isError: false })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

  expect((await $.command.run(TYPED)).text).toMatch(/hidden, here and in new sessions/)
  const hidden = await $.ui.mount(band('desktop'))
  expect(await hidden.find({ type: 'Text', text: /If I Had/ })).toBeFalsy()
  await hidden.unmount()

  expect((await $.command.run(TYPED)).text).toMatch(/shown/)
  const shown = await $.ui.mount(band('desktop'))
  expect(await shown.find({ type: 'Text', text: /If I Had/ })).toBeTruthy()
  await shown.unmount()
})

test('a row hidden in an earlier session stays hidden until /now-playing', async ($, on) => {
  const playing = { content: [{ type: 'text' as const, text: PLAYING }], isError: false }
  engine(on, playing, true, 'connected', { stored: { isHidden: true } })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

  const hidden = await $.ui.mount(band('desktop'))
  expect(await hidden.find({ type: 'Text', text: /If I Had/ })).toBeFalsy()
  await hidden.unmount()

  // Shown again, with the track filled in straight away.
  expect((await $.command.run(TYPED)).text).toMatch(/shown/)
  const shown = await $.ui.mount(band('desktop'))
  expect(await shown.find({ type: 'Text', text: /If I Had/ })).toBeTruthy()
  await shown.unmount()
})

const PLAYING_RESULT: McpToolResult = { content: [{ type: 'text', text: PLAYING }], isError: false }
const LATEST_URL =
  'https://raw.githubusercontent.com/dmchale/claude-plugins/main/plugins/now-playing/.claude-plugin/plugin.json'
const DAY_MS = 24 * 60 * 60 * 1000

test('a newer version on GitHub puts an update link in the row', async ($, on) => {
  const fetched: string[] = []
  const { clock } = engine(on, PLAYING_RESULT, true, 'connected', { installed: '0.3.0', published: '0.4.0', fetched })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await clock.settle() // The check runs in the background after start.

  for (const surface of ['desktop', 'terminal'] as const) {
    const ui = await $.ui.mount(band(surface))
    const link = await ui.find({ type: 'Link' })
    expect(link?.props.label).toBe('Update available (0.4.0)')
    expect(link?.props.href).toBe('https://github.com/dmchale/claude-plugins#updating')
    await ui.unmount()
  }
  expect(fetched).toEqual([LATEST_URL])
})

for (const [published, why] of [
  ['0.3.0', 'the same version'],
  ['0.2.9', 'an older version'],
  [null, 'no answer from GitHub'],
] as const) {
  test(`${why} on GitHub adds no update link`, async ($, on) => {
    const { clock } = engine(on, PLAYING_RESULT, true, 'connected', { installed: '0.3.0', published })
    await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
    await clock.settle()
    const ui = await $.ui.mount(band('desktop'))
    expect(await ui.find({ type: 'Text', text: /If I Had/ })).toBeTruthy()
    expect(await ui.find({ type: 'Link' })).toBeFalsy()
    await ui.unmount()
  })
}

test('GitHub is asked at most once a day, across sessions', async ($, on) => {
  const fetched: string[] = []
  const { clock } = engine(on, PLAYING_RESULT, true, 'connected', {
    installed: '0.3.0',
    published: '0.9.0', // What GitHub would say now; the stored answer stands.
    stored: { updateCheck: { checkedAt: 1_000 - DAY_MS / 2, latest: '0.4.0' } },
    fetched,
  })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await clock.settle()

  const ui = await $.ui.mount(band('desktop'))
  expect((await ui.find({ type: 'Link' }))?.props.label).toBe('Update available (0.4.0)')
  await ui.unmount()
  expect(fetched).toEqual([])
})

test('no update check where Claude Code keeps to essential traffic', async ($, on) => {
  const fetched: string[] = []
  const { clock } = engine(on, PLAYING_RESULT, true, 'connected', {
    installed: '0.3.0',
    published: '0.4.0',
    env: { CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1' },
    fetched,
  })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await clock.settle()

  const ui = await $.ui.mount(band('desktop'))
  expect(await ui.find({ type: 'Link' })).toBeFalsy()
  await ui.unmount()
  expect(fetched).toEqual([])
})

test('a track Spotify restricts says so instead of showing the error, and can be checked again', async ($, on) => {
  const { asked, toasts } = engine(on, { content: [{ type: 'text', text: RESTRICTED }], isError: true })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

  for (const surface of ['desktop', 'terminal'] as const) {
    const ui = await $.ui.mount(band(surface))
    expect((await ui.find({ type: 'Text', text: /Spotify/ }))?.text).toBe(
      "Spotify won't name this one ·",
    )
    await expectLogo(ui, surface)
    const link = await ui.find({ type: 'Link' })
    expect(link?.props.href).toBe('https://support.spotify.com/article/suggest-feature/')
    expect(link?.props.label).toBe("click here to complain")
    const before = asked.length
    await ui.press({ key: 'refresh' })
    expect(asked).toHaveLength(before + 1)
    expect(toasts.at(-1)).toBe("Spotify still can't tell us what's playing")
    await ui.unmount()
  }
})

test('nothing playing leaves the row out', async ($, on) => {
  engine(on, { content: [{ type: 'text', text: '{}' }], isError: false })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

  const ui = await $.ui.mount(band('desktop'))
  expect(await ui.find({ type: 'Text', text: /Spotify|♫/ })).toBeFalsy()
  expect(await ui.find({ type: 'Svg' })).toBeFalsy()
  await ui.unmount()
})

// --- One ask per computer, on a schedule, backing off, and pausing while away.

const MIN = 60_000
const SONG = {
  title: 'If I Had $1,000,000',
  artists: 'Barenaked Ladies',
  durationMs: 266_733,
  isPlaying: true,
  uri: TRACK_URI,
  url: TRACK_URL,
}
const BUSY_RESULT: McpToolResult = {
  content: [{ type: 'text', text: "The connector's server is rate-limiting requests. You can try again." }],
  isError: true,
}
const NOTHING: McpToolResult = { content: [{ type: 'text', text: '{}' }], isError: false }

test("another session's fresh answer shows without asking Spotify", async ($, on) => {
  const { clock, asked } = engine(on, PLAYING_RESULT, true, 'connected', {
    stored: {
      feed: {
        playback: { status: 'playing', track: SONG, fetchedAt: 500 },
        askedAt: 500,
        nextAt: 15_500,
        askingUntil: 0,
        failures: 0,
        asks: 7,
      },
    },
  })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await clock.settle()

  const ui = await $.ui.mount(band('desktop'))
  expect((await ui.find({ type: 'Text', text: /If I Had/ }))?.text).toBe('If I Had $1,000,000')
  await ui.unmount()
  expect(asked).toEqual([])
})

test('a session already asking holds the others back', async ($, on) => {
  const { clock, asked } = engine(on, PLAYING_RESULT, true, 'connected', {
    stored: { feed: { playback: null, askedAt: 0, nextAt: 0, askingUntil: 10_000, failures: 0, asks: 0 } },
  })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await clock.advance(8_000)
  expect(asked).toEqual([])

  // Its turn ran out (it closed mid-ask, say): the next look takes it.
  await clock.advance(2_000)
  expect(asked).toEqual([11_000])
})

test('while a song plays, Spotify is asked every 15 seconds', async ($, on) => {
  const { clock, asked } = engine(on, PLAYING_RESULT)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await clock.advance(MIN)
  expect(asked).toEqual([1_000, 17_000, 33_000, 49_000])
})

test('with nothing playing, Spotify is asked once a minute', async ($, on) => {
  const { clock, asked } = engine(on, NOTHING)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await clock.advance(2 * MIN - 1_000)
  expect(asked).toEqual([1_000, 61_000])
})

test('told to slow down, it waits a minute, then two, and says so', async ($, on) => {
  const { clock, asked } = engine(on, BUSY_RESULT)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await clock.settle()

  for (const surface of ['desktop', 'terminal'] as const) {
    const ui = await $.ui.mount(band(surface))
    expect((await ui.find({ type: 'Text', text: /Spotify/ }))?.text).toBe('Spotify is busy · trying again in 1m')
    expect(await ui.find({ type: 'Button', key: 'retry' })).toBeTruthy()
    await ui.unmount()
  }

  await clock.advance(MIN + 1_000)
  expect(asked).toEqual([1_000, 61_000])
  await clock.advance(2 * MIN - 2_000)
  expect(asked).toEqual([1_000, 61_000])
  await clock.advance(2_000)
  expect(asked).toEqual([1_000, 61_000, 181_000])

  // Retry asks straight away, whatever the wait.
  const ui = await $.ui.mount(band('desktop'))
  await ui.press({ key: 'retry' })
  expect(asked).toHaveLength(4)
  await ui.unmount()
})

test('a passing error keeps the song up; a lasting one says what went wrong', async ($, on) => {
  let isDown = false
  const { clock, asked } = engine(on, () =>
    !isDown ? PLAYING_RESULT : { content: [{ type: 'text', text: 'Server error' }], isError: true },
  )
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await clock.settle()
  isDown = true
  await clock.advance(16_000) // The second ask, which fails.
  expect(asked).toHaveLength(2)
  const kept = await $.ui.mount(band('desktop'))
  expect(await kept.find({ type: 'Text', text: /If I Had/ })).toBeTruthy()
  await kept.unmount()

  await clock.advance(4 * MIN) // Past two minutes since Spotify last showed the song.
  const failed = await $.ui.mount(band('desktop'))
  expect((await failed.find({ type: 'Text', text: /Spotify/ }))?.text).toMatch(/^Spotify unavailable · Server error/)
  await failed.unmount()
})

// A prompt the person sends at the terminal, or one a schedule sends.
const prompt = (kind: 'composer' | 'scheduled-trigger') => ({
  text: 'hello',
  wait: false,
  origin: { kind },
}) as const

test('quiet 15 minutes, it stops asking and says so; a prompt brings it back', async ($, on) => {
  const { clock, asked } = engine(on, PLAYING_RESULT)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await clock.advance(14 * MIN)
  // Up to then, the usual every 15 seconds: no song shown is older than that.
  expect(asked.at(-1)).toBeGreaterThanOrEqual(14 * MIN - 15_000)
  await clock.advance(2 * MIN)
  const before = asked.length
  await clock.advance(30 * MIN)
  expect(asked.length).toBe(before)

  for (const surface of ['desktop', 'terminal'] as const) {
    const ui = await $.ui.mount(band(surface))
    expect((await ui.find({ type: 'Text', text: /Spotify/ }))?.text).toBe(
      "Spotify tracking paused · resumes when you're back in Claude",
    )
    expect(await ui.find({ type: 'Button', key: 'resume' })).toBeTruthy()
    // With its chrome: a terminal draws `[ Resume ]`, not one more word of the sentence.
    expect((await ui.find({ type: 'Button', key: 'resume' }))?.props.plain).toBeUndefined()
    expect(await ui.find({ type: 'Text', text: /If I Had/ })).toBeFalsy()
    await ui.unmount()
  }

  // A schedule's prompt isn't someone being here.
  await $.prompt.submit(prompt('scheduled-trigger'))
  await clock.advance(4_000)
  expect(asked.length).toBe(before)

  await $.prompt.submit(prompt('composer'))
  await clock.advance(2_000)
  expect(asked.length).toBe(before + 1)
  const back = await $.ui.mount(band('desktop'))
  expect(await back.find({ type: 'Text', text: /If I Had/ })).toBeTruthy()
  await back.unmount()
})

test('Resume on the paused row asks Spotify again', async ($, on) => {
  const { clock, asked } = engine(on, PLAYING_RESULT)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await clock.advance(16 * MIN)
  const before = asked.length

  const ui = await $.ui.mount(band('desktop'))
  await ui.press({ key: 'resume' })
  expect(asked.length).toBe(before + 1)
  expect(await ui.find({ type: 'Text', text: /If I Had/ })).toBeTruthy()
  await ui.unmount()
})

// --- The heart: Spotify's word on the library, and a toggle.

/** Spotify's answer for a song, in the library or not. */
const song = (isSaved: boolean, uri = TRACK_URI): McpToolResult => ({
  content: [{
    type: 'text',
    text: PLAYING.replace('"NOT_SAVED"', isSaved ? '"SAVED"' : '"NOT_SAVED"').replace(TRACK_URI, uri),
  }],
  isError: false,
})
const OTHER_URI = 'spotify:track:other'

test("the heart starts as Spotify has it, for each song", async ($, on) => {
  let playing = song(true)
  const { clock } = engine(on, () => playing)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

  const ui = await $.ui.mount(band('desktop'))
  expect((await ui.find({ key: 'save' }))?.props.label).toBe('Remove from library')
  expect((await ui.find({ key: 'save-hint' }))?.text).toBe('Remove from your Spotify library')

  playing = song(false, OTHER_URI)
  await clock.advance(16_000)
  expect((await ui.find({ key: 'save' }))?.props.label).toBe('Save to library')

  playing = song(true)
  await clock.advance(16_000)
  expect((await ui.find({ key: 'save' }))?.props.label).toBe('Remove from library')
  await ui.unmount()
})

test('a press saves, another takes it back', async ($, on) => {
  const { library, toasts } = engine(on, song(false))
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

  const ui = await $.ui.mount(band('desktop'))
  await ui.press({ key: 'save' })
  expect((await ui.find({ key: 'save' }))?.props.label).toBe('Remove from library')
  await ui.press({ key: 'save' })
  expect((await ui.find({ key: 'save' }))?.props.label).toBe('Save to library')
  await ui.unmount()

  expect(library).toEqual([`save_to_library ${TRACK_URI}`, `remove_from_library ${TRACK_URI}`])
  expect(toasts).toEqual([
    'Saved "If I Had $1,000,000" to your Spotify library',
    'Removed "If I Had $1,000,000" from your Spotify library',
  ])
})

test('a removal holds while Spotify still says saved, then Spotify has the last word', async ($, on) => {
  const { clock } = engine(on, song(true)) // Never catches up.
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

  const ui = await $.ui.mount(band('desktop'))
  await ui.press({ key: 'save' })
  await clock.advance(33_000)
  expect((await ui.find({ key: 'save' }))?.props.label).toBe('Save to library')
  await clock.advance(MIN)
  expect((await ui.find({ key: 'save' }))?.props.label).toBe('Remove from library')
  await ui.unmount()
})

test("a song that starts while a save is under way doesn't take its heart", async ($, on) => {
  let playing = song(false)
  let finish = () => {}
  const { clock, library } = engine(on, () => playing, true, 'connected', {
    onLibrary: () => new Promise(answer => (finish = () => answer(DONE))),
  })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

  const ui = await $.ui.mount(band('desktop'))
  const press = ui.press({ key: 'save' })
  playing = song(false, OTHER_URI)
  await clock.advance(16_000)
  finish()
  await press

  expect(library).toEqual([`save_to_library ${TRACK_URI}`])
  expect((await ui.find({ key: 'save' }))?.props.label).toBe('Save to library')
  await ui.unmount()
})

test('a refused removal leaves the heart and says why', async ($, on) => {
  const { toasts } = engine(on, song(true), true, 'connected', {
    onLibrary: () => ({ content: [{ type: 'text', text: 'Not now' }], isError: true }),
  })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

  const ui = await $.ui.mount(band('desktop'))
  await ui.press({ key: 'save' })
  expect((await ui.find({ key: 'save' }))?.props.label).toBe('Remove from library')
  expect(toasts).toEqual(["Couldn't remove: Not now"])
  await ui.unmount()
})

test('a narrow terminal leaves out the link beside a restricted track', async ($, on) => {
  engine(on, { content: [{ type: 'text', text: RESTRICTED }], isError: true })
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  const ui = await $.ui.mount(band('terminal', 60))
  expect((await ui.find({ type: 'Text', text: /Spotify/ }))?.text).toBe("Spotify won't name this one")
  expect(await ui.find({ type: 'Link' })).toBeFalsy()
  await ui.unmount()
})

test("a song Spotify can't name keeps its play controls, without a heart", async ($, on) => {
  let status: 'PLAYING' | 'PAUSED' = 'PLAYING'
  const restricted = { content: [{ type: 'text' as const, text: RESTRICTED }], isError: true }
  const { clock, called } = engine(on, () => (status === 'PLAYING' ? restricted : NOTHING), true, 'connected', {
    state: () => stateOf(status, undefined, 90_000),
  })
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  const ui = await $.ui.mount(band('terminal'))
  const actions = async () =>
    (await ui.find({ type: 'Box', key: 'actions' }))?.text.replace(/\s+/g, ' ').trim()
  expect(await actions()).toBe('❚◄ ❚❚ ►❚ ↻')

  await ui.press({ key: 'play' })
  expect(called.at(-1)).toBe('pause_playback')
  expect(await actions()).toBe('❚◄ ► ►❚ ↻')
  status = 'PAUSED'
  await clock.advance(2_000)
  expect(await ui.find({ type: 'Text', text: 'Paused on Spotify' })).toBeTruthy()
  expect(await actions()).toBe('❚◄ ► ►❚ ↻')

  await ui.press({ key: 'previous' }) // Well into the song: over again.
  expect(called.at(-1)).toBe('seek_to_position')
  await ui.press({ key: 'next' })
  expect(called.at(-1)).toBe('skip_to_next')
  await ui.unmount()
})

test('the heart leads the buttons and refresh ends them', async ($, on) => {
  engine(on, PLAYING_RESULT)
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  const ui = await $.ui.mount(band('terminal'))
  expect((await ui.find({ type: 'Box', key: 'actions' }))?.text.replace(/\s+/g, ' ').trim()).toBe('♡ ❚◄ ❚❚ ►❚ ↻')
  await ui.unmount()
})

test('refresh asks at once, for the heart too, and says when Spotify is out of quota', async ($, on) => {
  let playing = song(false)
  const { clock, asked, called, toasts } = engine(on, () => playing)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  const ui = await $.ui.mount(band('desktop'))
  await clock.advance(3_000)
  playing = song(true) // Saved in Spotify itself.
  await ui.press({ key: 'refresh' })
  expect((await ui.find({ key: 'save' }))?.props.label).toBe('Remove from library')
  expect(asked).toEqual([1_000, 4_000])
  expect(called).toEqual(['get_currently_playing', 'get_currently_playing'])

  playing = { ...json({ error: { message: 'Quota exceeded', error_code: 'QUOTA_EXCEEDED' } }), isError: true }
  await ui.press({ key: 'refresh' })
  expect(toasts).toEqual(['Spotify is busy · try again in a minute'])
  expect(await ui.find({ type: 'Text', text: /If I Had/ })).toBeTruthy()
  await clock.advance(50_000) // Backing off: a minute, not fifteen seconds.
  expect(asked).toHaveLength(3)
  await ui.unmount()
})

// --- The clock, and play, pause and the skips.

// The artist and the time, which keeps a Box of its own that never shrinks.
const byline = async (ui: Mounted<'desktop' | 'terminal', 'AbovePrompt'>) => {
  const time = await ui.find({ type: 'Box', key: 'time' })
  expect(time?.props.flexShrink).toBe(0)
  return `${(await ui.find({ type: 'Text', text: /Barenaked/ }))?.text} ${time?.text}`
}

test('the clock runs between asks, and the song is looked up once', async ($, on) => {
  const { clock, called } = engine(on, PLAYING_RESULT, true, 'connected', {
    state: () => stateOf('PLAYING', TRACK_URI, 60_000 + clock.now() - 1_000),
  })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  const ui = await $.ui.mount(band('desktop'))
  expect(await byline(ui)).toBe('· Barenaked Ladies · 1:00 / 4:26')
  await clock.advance(5_000)
  expect(await byline(ui)).toBe('· Barenaked Ladies · 1:05 / 4:26')
  await clock.advance(25_000)
  expect(await byline(ui)).toBe('· Barenaked Ladies · 1:30 / 4:26')
  expect(called).toEqual(['get_currently_playing'])
  await ui.unmount()
})

test('a paused song keeps its row, named by its uri, with a play button', async ($, on) => {
  const { called } = engine(on, NOTHING, true, 'connected', { state: () => stateOf('PAUSED', TRACK_URI, 60_000) })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  const ui = await $.ui.mount(band('desktop'))
  expect(await byline(ui)).toBe('· Barenaked Ladies · 1:00 / 4:26 · paused')
  expect((await ui.find({ key: 'play' }))?.props.label).toBe('Play')
  expect(called).toEqual(['get_currently_playing', 'get_entity'])
  await ui.unmount()
})

test('pause stops the clock at once, and holds while Spotify catches up', async ($, on) => {
  let status: 'PLAYING' | 'PAUSED' = 'PLAYING'
  const { clock, called, asked } = engine(on, PLAYING_RESULT, true, 'connected', {
    state: () => stateOf(status, TRACK_URI, 60_000),
  })
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  const ui = await $.ui.mount(band('terminal'))
  expect((await ui.find({ key: 'play' }))?.props.label).toBe(' ❚❚ ')
  expect((await ui.find({ key: 'previous' }))?.props.label).toBe(' ❚◄ ')
  expect((await ui.find({ key: 'next' }))?.props.label).toBe(' ►❚ ')
  expect((await ui.find({ key: 'save' }))?.props.label).toBe(' ♡ ')
  await ui.press({ key: 'play' })
  expect(called.at(-1)).toBe('pause_playback')
  expect((await ui.find({ key: 'play' }))?.props.label).toBe(' ► ')

  await clock.advance(1_000) // Spotify still says it plays.
  expect(await byline(ui)).toBe('· Barenaked Ladies · 1:00 / 4:26 · paused')
  status = 'PAUSED'
  await clock.advance(2_000)
  expect(asked).toHaveLength(3)
  await clock.advance(10_000) // Confirmed: no more asks until the usual one.
  expect(asked).toHaveLength(3)
  expect(await byline(ui)).toBe('· Barenaked Ladies · 1:00 / 4:26 · paused')
  await ui.unmount()
})

test('a pause that Spotify never carries out gives the pause button back', async ($, on) => {
  const { clock } = engine(on, PLAYING_RESULT, true, 'connected', { state: () => stateOf('PLAYING', TRACK_URI, 60_000) })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  const ui = await $.ui.mount(band('desktop'))
  await ui.press({ key: 'play' })
  expect((await ui.find({ key: 'play' }))?.props.label).toBe('Play')
  await clock.advance(8_000)
  expect((await ui.find({ key: 'play' }))?.props.label).toBe('Pause')
  await ui.unmount()
})

test('a skip is sent once, and the next song shows when Spotify has it', async ($, on) => {
  let playing = song(false)
  const { clock, called } = engine(on, () => playing)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  const ui = await $.ui.mount(band('desktop'))
  await ui.press({ key: 'next' })
  await clock.advance(1_000)
  playing = { ...song(true, OTHER_URI) }
  await clock.advance(2_000)
  expect((await ui.find({ key: 'save' }))?.props.label).toBe('Remove from library')
  await clock.advance(5_000)
  expect(called.filter(tool => tool === 'skip_to_next')).toHaveLength(1)
  await ui.press({ key: 'previous' })
  expect(called.at(-1)).toBe('skip_to_previous')
  await ui.unmount()
})

test('Previous starts the song over, and a second press goes to the one before', async ($, on) => {
  let from = 90_000
  let since = 1_000
  const { clock, called, asked } = engine(on, PLAYING_RESULT, true, 'connected', {
    state: () => stateOf('PLAYING', TRACK_URI, from + clock.now() - since),
  })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  const ui = await $.ui.mount(band('desktop'))
  await ui.press({ key: 'previous' })
  expect(called.at(-1)).toBe('seek_to_position')
  expect(await byline(ui)).toBe('· Barenaked Ladies · 0:00 / 4:26')

  await clock.advance(1_000) // Spotify still gives the old position.
  expect(await byline(ui)).toBe('· Barenaked Ladies · 0:01 / 4:26')
  from = 0
  await clock.advance(2_000)
  expect(asked).toHaveLength(3)
  await clock.advance(5_000) // Confirmed: no more asks.
  expect(asked).toHaveLength(3)

  await ui.press({ key: 'previous' }) // Eight seconds in: over again.
  expect(called.at(-1)).toBe('seek_to_position')
  since = clock.now()
  await clock.advance(1_000)
  await ui.press({ key: 'previous' })
  expect(called.at(-1)).toBe('skip_to_previous')
  await ui.unmount()
})

test("early in a playlist's first song, Previous starts it over instead of failing", async ($, on) => {
  let isSeekRefused = false
  const { called, toasts } = engine(on, PLAYING_RESULT, true, 'connected', {
    state: () => stateOf('PLAYING', TRACK_URI, 2_000),
    onSteer: tool =>
      tool === 'skip_to_previous' || isSeekRefused
        ? { ...json({ error: { message: `No ${tool}`, error_code: 'RESTRICTED' } }), isError: true }
        : json({ status: 'ACCEPTED' }),
  })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  const ui = await $.ui.mount(band('desktop'))
  await ui.press({ key: 'previous' })
  expect(called.slice(-2)).toEqual(['skip_to_previous', 'seek_to_position'])
  expect(toasts).toEqual([])
  expect(await byline(ui)).toBe('· Barenaked Ladies · 0:00 / 4:26')

  isSeekRefused = true
  await ui.press({ key: 'previous' })
  expect(toasts).toEqual(["Couldn't go back: No skip_to_previous"])
  await ui.unmount()
})

test('a refused press says why, and one Spotify is unsure of is checked, not resent', async ($, on) => {
  let code = 'PREMIUM_REQUIRED'
  const { clock, called, toasts, asked } = engine(on, PLAYING_RESULT, true, 'connected', {
    onSteer: () => ({ ...json({ error: { message: 'Needs Premium', error_code: code } }), isError: true }),
  })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  const ui = await $.ui.mount(band('desktop'))
  await ui.press({ key: 'play' })
  expect((await ui.find({ key: 'play' }))?.props.label).toBe('Pause')
  expect(toasts).toEqual(["Couldn't pause: Needs Premium"])

  code = 'COMMAND_OUTCOME_UNKNOWN'
  await ui.press({ key: 'next' })
  await clock.advance(8_000)
  expect(toasts).toHaveLength(1)
  expect(called.filter(tool => tool === 'skip_to_next')).toHaveLength(1)
  expect(asked.length).toBeGreaterThan(1)
  await ui.unmount()
})
