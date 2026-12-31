import { atom, read, update } from 'claude-code'
import type { EngineInterface, McpToolResult, Register } from 'claude-code'

import type { Playback, Song, Track } from '../types'

// The side-panel pane versions before the row opened; closed if still up.
const OLD_PANE = 'now-playing'
const TICK_MS = 1_000

// Every session on a computer shares one answer from Spotify, kept in $.store
// with when Spotify is next due to be asked; whichever session's turn it is
// asks, and the rest read the answer. Each session looks at it this often (a
// file on this computer: no request to Spotify).
const SYNC_MS = 2_000
const FEED_KEY = 'feed'
// The asking session holds the others back this long at most, should it close mid-ask.
const LEASE_MS = 20_000
// How long until Spotify is asked again: while a song plays, while it is
// paused or nothing plays, and while it wants a sign-in.
const PLAYING_MS = 15_000
const QUIET_MS = 60_000
const AUTH_MS = 5 * 60_000
// After an error, a wait that doubles with each one in a row, up to its most:
// longer when Spotify says it is getting too many requests.
const BUSY_MS = 60_000
const BUSY_MAX_MS = 10 * 60_000
const ERROR_MS = 30_000
const ERROR_MAX_MS = 5 * 60_000
const BUSY = /rate.?limit|too many requests|quota|\b429\b/i
// Through an error, the song Spotify showed this recently stays up.
const KEEP_MS = 2 * 60_000
// How long a press of the heart outranks what Spotify says of the library.
const SETTLE_MS = 60_000
// A song's title, artists and heart are looked up again this often while it
// plays. Below SETTLE_MS, so that a settled press never meets an older look.
const DETAILS_MS = 45_000
// How long a press of play or pause outranks what Spotify says is happening,
// and the waits before asking whether Spotify did as told.
const STEER_MS = 6_000
const CONFIRM_WAITS = [1_000, 2_000, 4_000]
// Further into a song than this, Previous starts it over, as most players do;
// Spotify's own command always goes to the song before.
const RESTART_AFTER_MS = 4_000
// A restart has happened once Spotify's position is within this of the row's.
const RESTART_SLACK_MS = 3_000
// An answer older than this is not shown when a session starts.
const STALE_MS = 11 * 60_000

// Whether anyone is here: the last prompt sent, row press or app joining, on
// any session on this computer. Quiet this long, Spotify isn't asked until
// someone is back, and the row says so rather than show a song that may
// have ended long ago.
const SEEN_KEY = 'seenAt'
const SEEN_WRITE_MS = 30_000
const AWAY_AFTER_MS = 15 * 60_000
const PAUSED = "Spotify tracking paused · resumes when you're back in Claude"
// Prompts that mean a person is at the keyboard (or the phone), not a
// schedule, a notification or another session.
const PRESENT: ReadonlySet<string> = new Set(['composer', 'bridge', 'sdk'])
// Spotify's "Suggest a feature" page, which leads to its Ideas board; no
// country in the path, so Spotify picks the reader's.
const FEEDBACK_URL = 'https://support.spotify.com/article/suggest-feature/'
// The row's width with its link, which a terminal of 80 columns fits; a narrower
// one has room for the sentence and the buttons alone.
const FEEDBACK_COLUMNS = 72
// Spotify's icon (path from Simple Icons, CC0) in Spotify's green, as their
// branding guidelines ask of apps that show Spotify content.
const SPOTIFY_GREEN = '#1ED760'
const SPOTIFY_ICON =
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="${SPOTIFY_GREEN}" d="` +
  'M12 0C5.4 0 0 5.4 0 12s5.4 12 12 12 12-5.4 12-12S18.66 0 12 0zm5.521 17.34c-.24.359-.66.48-1.021.24-2.82-1.74-6.36-2.101-10.561-1.141-.418.122-.779-.179-.899-.539-.12-.421.18-.78.54-.9 4.56-1.021 8.52-.6 11.64 1.32.42.18.479.659.301 1.02zm1.44-3.3c-.301.42-.841.6-1.262.3-3.239-1.98-8.159-2.58-11.939-1.38-.479.12-1.02-.12-1.14-.6-.12-.48.12-1.021.6-1.141C9.6 9.9 15 10.561 18.72 12.84c.361.181.54.78.241 1.2zm.12-3.36C15.24 8.4 8.82 8.16 5.16 9.301c-.6.179-1.2-.181-1.38-.721-.18-.601.18-1.2.72-1.381 4.26-1.26 11.28-1.02 15.721 1.621.539.3.719 1.02.419 1.56-.299.421-1.02.599-1.559.3z' +
  '"/></svg>'
// The playback buttons: the connector's tool, what a failure is called, the
// name a screen reader says, a glyph no terminal draws as an emoji, and the
// desktop's icon.
const STEERS = {
  previous: { tool: 'skip_to_previous', verb: 'go back', name: 'Previous', glyph: '❚◄', path: 'M3 3h2v10H3zM13 3v10L6 8z' },
  play: { tool: 'resume_playback', verb: 'play', name: 'Play', glyph: '►', path: 'M4 2.5v11L13.5 8z' },
  pause: { tool: 'pause_playback', verb: 'pause', name: 'Pause', glyph: '❚❚', path: 'M4 3h3v10H4zM9 3h3v10H9z' },
  next: { tool: 'skip_to_next', verb: 'skip', name: 'Next', glyph: '►❚', path: 'M11 3h2v10h-2zM3 3v10l7-5z' },
} as const
type Steer = keyof typeof STEERS
// A gray that reads on light and dark alike: the icon can't see the theme.
const steerIcon = (path: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><path fill="#888" d="${path}"/></svg>`
const REFRESH_ICON =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><path fill="none" stroke="#888" stroke-width="1.6" ' +
  'd="M12.5 8A4.5 4.5 0 1 1 11.2 4.8"/><path fill="#888" d="M13.5 2v5h-5z"/></svg>'
const heartIcon = (isSaved: boolean) =>
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><path ' +
  `fill="${isSaved ? '#888' : 'none'}" stroke="#888" stroke-width="1.5" stroke-linejoin="round" ` +
  'd="M8 13.3 2.9 8.2a3.1 3.1 0 0 1 4.4-4.4L8 4.5l.7-.7a3.1 3.1 0 0 1 4.4 4.4z"/></svg>'
// The hover groups that show what the title, refresh and the heart do while
// the pointer is on them.
const OPEN_HINT = 'open-hint'
const REFRESH_HINT = 'refresh-hint'
const SAVE_HINT = 'save-hint'
// A hint gives up its room before the song does.
const HINT_SHRINK = 1_000
// The names the Spotify connector may be listed under in /mcp.
const SERVER_NAMES = ['claude.ai Spotify', 'Spotify']
// Where the newest published version is read from, and where the update steps are.
const LATEST_URL =
  'https://raw.githubusercontent.com/dmchale/claude-plugins/main/plugins/now-playing/.claude-plugin/plugin.json'
const UPDATING_URL = 'https://github.com/dmchale/claude-plugins#updating'
// GitHub is asked once a day at most, across sessions; the answer waits in $.store.
const UPDATE_CHECK_KEY = 'updateCheck'
const UPDATE_CHECK_MS = 24 * 60 * 60 * 1000

// Change the tag when Playback's fields change: it declines what an earlier
// version stored, which outlives a reload.
const playback = atom(
  { plugin: 'now-playing', key: 'playback' } as const,
  { status: 'loading', track: null, fetchedAt: 0 } as Playback,
  { shape: 'playback-4' },
)
const now = atom({ plugin: 'now-playing', key: 'now' } as const, 0)
const isHidden = atom({ plugin: 'now-playing', key: 'isHidden' } as const, false)
// Nobody here for a while: Spotify isn't asked, and the row says so.
const isAway = atom({ plugin: 'now-playing', key: 'isAway' } as const, false)
// A newer version on GitHub than the one running, or null.
const newer = atom({ plugin: 'now-playing', key: 'newer' } as const, null as string | null)

type Obj = Record<string, unknown>
const isObj = (v: unknown): v is Obj =>
  typeof v === 'object' && v !== null && !Array.isArray(v)
const str = (v: unknown): string | undefined =>
  typeof v === 'string' && v.trim() !== '' ? v : undefined
// Spotify's connector sends some numbers as strings ("duration_ms": "266733").
const num = (v: unknown): number | undefined => {
  const n = typeof v === 'string' && v.trim() !== '' ? Number(v) : v
  return typeof n === 'number' && Number.isFinite(n) ? n : undefined
}
const obj = (v: unknown): Obj => (isObj(v) ? v : {})

function names(v: unknown): string | undefined {
  if (Array.isArray(v)) {
    const list = v
      .map(a => (isObj(a) ? str(a.name) : str(a)))
      .filter((a): a is string => a !== undefined)
    return list.length > 0 ? list.join(', ') : undefined
  }
  return isObj(v) ? str(v.name) : str(v)
}

/**
 * Reads a track out of whatever object the connector returned. Spotify's
 * connector sends { currently_playing_entity: { name, creators, parent,
 * playback: { duration_ms }, library_status, url, uri } } with no position
 * (stateFrom reads that), and { entities: [the same] } for a look-up;
 * the Web API's { item: { name, artists, album, duration_ms }, progress_ms }
 * is read too.
 */
function trackFrom(o: Obj): Track | null {
  const listed = Array.isArray(o.entities) ? o.entities.find(isObj) : undefined
  const item =
    [
      o.currently_playing_entity,
      o.item,
      o.track,
      o.currently_playing,
      o.episode,
      o.entity,
      o.content,
      listed,
    ].find(isObj) ?? o
  const title = str(item.name) ?? str(item.title) ?? str(o.track_name) ?? str(o.title)
  if (title === undefined) return null

  const show = isObj(item.show) ? item.show : undefined
  const parent = obj(item.parent)
  const album = isObj(item.album) ? str(item.album.name) : str(item.album)
  const urls = obj(item.external_urls)
  const play = obj(item.playback)
  const outer = obj(o.playback)
  const device = isObj(o.device) ? str(o.device.name) : str(o.device)
  const state = str(o.state) ?? str(outer.state) ?? str(play.state)
  const isPlaying =
    o.is_playing ?? o.isPlaying ?? o.playing ?? outer.is_playing ?? play.is_playing ??
    (state ? /play/i.test(state) && !/pause/i.test(state) : undefined)
  const saved = str(item.library_status)

  return {
    title,
    artists:
      names(item.creators) ??
      names(item.artists) ??
      names(item.artist) ??
      names(o.artists) ??
      names(o.artist) ??
      (show ? str(show.name) : undefined) ??
      '',
    album: album ?? str(parent.name) ?? (show ? str(show.publisher) : undefined),
    uri: str(item.uri) ?? str(o.uri),
    url: str(urls.spotify) ?? str(item.url) ?? str(o.url),
    durationMs:
      num(item.duration_ms) ?? num(play.duration_ms) ?? num(item.durationMs) ?? num(o.duration_ms),
    progressMs:
      num(o.progress_ms) ?? num(o.progressMs) ?? num(o.position_ms) ??
      num(outer.progress_ms) ?? num(outer.position_ms) ??
      num(play.progress_ms) ?? num(play.position_ms) ?? num(item.progress_ms),
    isPlaying: typeof isPlaying === 'boolean' ? isPlaying : true,
    device,
    isSaved: saved === undefined ? undefined : saved === 'SAVED',
  }
}

function textOf(result: McpToolResult): string {
  return result.content
    .map(block => (block.type === 'text' ? (block.text ?? '') : ''))
    .join('\n')
    .trim()
}

/**
 * Reads an error the connector sent, often as JSON:
 * { "error": { "title", "message", "error_code" } }.
 */
function fromError(text: string, fetchedAt: number): Playback {
  let code: string | undefined
  let message: string | undefined
  try {
    const o: unknown = JSON.parse(text)
    const err = isObj(o) ? (isObj(o.error) ? o.error : o) : undefined
    if (err) {
      code = str(err.error_code) ?? str(err.code)
      message = str(err.message) ?? str(err.title)
    }
  } catch {
    // Plain text: used as written.
  }

  // Something plays, but its rights holder keeps the details from the API.
  if (code === 'LICENSOR_RESTRICTED') {
    return { status: 'playing', track: null, fetchedAt, isRestricted: true }
  }
  const said = message ?? text
  // Too many requests: the wait before the next ask is set from this.
  if (BUSY.test(said) || BUSY.test(text)) {
    return { status: 'error', track: null, fetchedAt, message: said, isBusy: true }
  }
  if (/requires authentication|sign.?in|not authenticated|unauthori[sz]ed|login/i.test(said)) {
    return { status: 'auth', track: null, fetchedAt, message: said }
  }
  return { status: 'error', track: null, fetchedAt, message: said || 'Spotify returned an error.' }
}

function parse(result: McpToolResult, fetchedAt: number): Playback {
  const text = textOf(result)

  if (result.isError) return fromError(text, fetchedAt)

  const candidates: unknown[] = [result.structuredContent]
  try {
    candidates.push(JSON.parse(text))
  } catch {
    // Not JSON: read as prose below.
  }
  const objects = candidates.filter(isObj)
  for (const c of objects) {
    const track = trackFrom(c)
    if (track) return { status: 'playing', track, fetchedAt }
  }

  // JSON with no track in it ({} when Spotify has no active playback): idle.
  if (objects.length > 0 || text === '' || /nothing (is )?(currently )?playing|no active|not playing|no playback/i.test(text)) {
    return { status: 'idle', track: null, fetchedAt }
  }
  // Prose we could not read as a track: show it as the connector wrote it.
  return { status: 'playing', track: null, fetchedAt, message: text.slice(0, 400) }
}

/** What get_playback_state says: how it plays, but not the song's name or heart. */
type State = {
  status: 'PLAYING' | 'PAUSED' | 'NONE'
  uri?: string
  progressMs?: number
  durationMs?: number
  device?: string
}

function stateFrom(result: McpToolResult): State | undefined {
  let o = obj(result.structuredContent)
  if (o.playback_status === undefined) {
    try {
      o = obj(JSON.parse(textOf(result)))
    } catch {
      return undefined
    }
  }
  const status = o.playback_status
  if (status !== 'PLAYING' && status !== 'PAUSED' && status !== 'NONE') return undefined
  const state = obj(o.playback_state)
  const item = obj(state.item)
  return {
    status,
    uri: str(item.uri),
    progressMs: num(state.progress_ms),
    durationMs: num(obj(item.playback).duration_ms),
    device: str(obj(state.device).name),
  }
}

function clockText(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000))
  const m = Math.floor(total / 60)
  const s = total % 60
  return `${m}:${String(s).padStart(2, '0')}`
}

/** How long until `at`, in words for the row: "in 40s", "in 2m". */
function untilText(at: number | undefined, t: number): string {
  if (at === undefined || at <= t) return 'shortly'
  const s = Math.ceil((at - t) / 1000)
  return s < 60 ? `in ${s}s` : `in ${Math.ceil(s / 60)}m`
}

// The module's own variables start over on each reload; $.state does not.
let server: string | undefined
let isSyncing = false
// When this session (or this load of the mod) started, by $.clock.now().
let startedAt = 0
// Until when this session leaves looking for its connector alone.
let lookAgainAt = 0
// The last time anyone was here, on any session (as this one knows it), and
// when this session last wrote it down for the others.
let seenAt = 0
let seenWrittenAt = -Infinity
// A prompt arrived: the next look records it (a prompt's own path stays quick).
let isSeenPending = false
// Retry was pressed: the next look asks Spotify whatever the schedule says.
let isAskPending = false
// Refresh was pressed: that ask looks the song itself up again too.
let isLookPending = false
// The shared answer this session shows, by when it was asked.
let adoptedAt = 0
// The heart's last press that Spotify took, and whether one is still under way.
let pressed: { uri: string; isSaved: boolean; at: number } | undefined
let isPressing = false
// The same for play and pause, and what Spotify itself last said to this session.
let steered: { uri: string; isPlaying: boolean; progressMs?: number; at: number } | undefined
let isSteering = false
let isRefreshing = false
let heard: Playback | undefined

// Claude Code joins claude.ai connectors a few seconds into a session, and
// until then Spotify's isn't listed. So for a while after start, a connector
// not listed yet or not answering yet reads as connecting, looked for often.
const STARTUP_GRACE_MS = 30_000
const STARTUP_POLL_MS = 2_000
// After that, a missing connector is looked for this often.
const LOOK_MS = 30_000
const CONNECTING = 'Connecting to Spotify…'

/** `isUnlisted`: no Spotify connector listed at all (yet). */
type Found =
  | { server: string }
  | { auth: string }
  | { missing: string; isUnlisted: boolean }
  | { error: string }

// What the row says when the person has no Spotify connector, or has it off.
// claude.ai's settings, not the app's: the terminal has no Settings to open.
const NO_CONNECTOR = 'Now Playing needs the Spotify connector · add it at claude.ai → Settings → Connectors'
// The $.store key that keeps the row hidden in later sessions too.
const HIDDEN_KEY = 'isHidden'
const CONNECTOR_OFF = 'Turn on the Spotify connector for this session to see Now Playing'

/** Finds the name the Spotify connector answers to, once per load. */
async function findServer($: EngineInterface): Promise<Found> {
  if (server) return { server }
  // A connector's tools may be spelled by its id (mcp__<id>__get_currently_playing):
  // find that spelling too, which $.mcp.call accepts as the server's name.
  const tools = await $.tool.list()
  const spelled = tools
    .filter(t => t.mcp && /spotify/i.test(t.description))
    .map(t => /^mcp__(.+)__get_currently_playing$/.exec(t.name)?.[1])
    .filter((s): s is string => s !== undefined)

  let isListed = spelled.length > 0
  let isOff = false
  let lastReason = 'The Spotify connector did not answer.'
  for (const name of [...SERVER_NAMES, ...spelled]) {
    const got = await $.mcp.connect(name)
    if (got.isConnected) {
      server = got.server
      return { server: got.server }
    }
    if (got.reason === 'auth') return { auth: got.message }
    if (got.reason === 'unlisted') continue
    isListed = true
    if (got.reason === 'disabled') isOff = true
    else lastReason = got.message
  }
  if (!isListed) return { missing: NO_CONNECTOR, isUnlisted: true }
  if (isOff) return { missing: CONNECTOR_OFF, isUnlisted: false }
  return { error: lastReason }
}

/** Shows "connecting" while the session starts, keeping any track already shown. */
async function stillConnecting($: EngineInterface, fetchedAt: number) {
  await update($, playback, (prev): Playback =>
    prev.track ? prev : { status: 'loading', track: null, fetchedAt },
  )
}

/** A song as last looked up, under the uri the playback state gives it. */
type Details = { uri: string; at: number; track: Track }

/** The answer every session on this computer shares, kept in $.store. */
type Feed = {
  details?: Details
  playback: Playback | null
  /** When Spotify was last asked, by any session. */
  askedAt: number
  /** When Spotify is next due to be asked. */
  nextAt: number
  /** A session is asking until then; the others wait. */
  askingUntil: number
  /** Errors in a row, for the wait after the next one. */
  failures: number
  /** Times Spotify was asked, all told. */
  asks: number
}

/** Reads the shared answer, as stored; nothing usable reads as never asked. */
function feedFrom(v: unknown): Feed {
  const o = obj(v)
  const p = obj(o.playback)
  const d = obj(o.details)
  const isDetails = typeof d.uri === 'string' && typeof d.at === 'number' && isObj(d.track)
  const isPlayback = typeof p.status === 'string' && typeof p.fetchedAt === 'number' && 'track' in p
  return {
    details: isDetails ? (d as unknown as Details) : undefined,
    playback: isPlayback ? (p as unknown as Playback) : null,
    askedAt: num(o.askedAt) ?? 0,
    nextAt: num(o.nextAt) ?? 0,
    askingUntil: num(o.askingUntil) ?? 0,
    failures: num(o.failures) ?? 0,
    asks: num(o.asks) ?? 0,
  }
}

/** When Spotify is next due: never while nobody has been here. */
function dueAt(feed: Feed, t: number): number {
  return t - seenAt >= AWAY_AFTER_MS ? Infinity : feed.nextAt
}

/** When to ask Spotify again after it answered `p` at `t`. */
function nextAfter(p: Playback, failures: number, t: number): number {
  if (p.status === 'error') {
    const [first, most] = p.isBusy ? [BUSY_MS, BUSY_MAX_MS] : [ERROR_MS, ERROR_MAX_MS]
    return t + Math.min(most, first * 2 ** Math.max(0, failures - 1))
  }
  if (p.status === 'auth') return t + AUTH_MS
  if (p.status === 'playing' && (songOf(p)?.isPlaying ?? true)) {
    const track = songOf(p)
    // Where Spotify says how far in the song is, ask again just after it ends.
    const left =
      track?.durationMs !== undefined && track.progressMs !== undefined
        ? track.durationMs - track.progressMs + 2_000
        : Infinity
    return t + Math.max(2_000, Math.min(PLAYING_MS, left))
  }
  return t + QUIET_MS // Paused, or nothing playing.
}

/** Notes that someone is here, for every session on this computer. */
async function markSeen($: EngineInterface, t: number) {
  seenAt = Math.max(seenAt, t)
  await update($, isAway, () => false)
  if (t - seenWrittenAt < SEEN_WRITE_MS) return
  seenWrittenAt = t
  try {
    await $.store.set(SEEN_KEY, t)
  } catch {
    seenWrittenAt = -Infinity // The store was busy: the next one writes it.
  }
}

/**
 * Whether a song just shown is in the library: Spotify's word, except that it
 * can lag a press of the heart, which stands until Spotify agrees or has had time to.
 */
function savedState(p: Playback): boolean | undefined {
  const said = p.track?.isSaved
  if (!pressed || p.track?.uri !== pressed.uri) return said
  if (p.fetchedAt < pressed.at + SETTLE_MS) return pressed.isSaved
  pressed = undefined
  return said
}

/** The song as it plays, named or not. */
const songOf = (p: Playback): Song | undefined => p.track ?? p.unnamed
/** What tells one song from the next: its uri, or nothing where Spotify gave none. */
const idOf = (p: Playback): string => songOf(p)?.uri ?? ''
const withSong = (p: Playback, change: Pick<Song, 'isPlaying' | 'progressMs'>): Playback =>
  p.track
    ? { ...p, track: { ...p.track, ...change } }
    : p.unnamed
      ? { ...p, unnamed: { ...p.unnamed, ...change } }
      : p

/** How the song plays, and how far in: Spotify's word, save just after a press of a button. */
function steeredSong(p: Playback): Playback {
  const song = songOf(p)
  if (!steered || !song || idOf(p) !== steered.uri) return p
  if (p.fetchedAt < steered.at + STEER_MS) {
    const { isPlaying, progressMs, at } = steered
    return withSong(p, {
      isPlaying,
      progressMs: progressAt({ ...song, isPlaying, progressMs }, at, p.fetchedAt) ?? song.progressMs,
    })
  }
  steered = undefined
  return p
}

/** Shows the shared answer when it is newer than what this session shows. */
async function adopt($: EngineInterface, feed: Feed, t: number) {
  const p = feed.playback
  if (!p || feed.askedAt <= adoptedAt || t - feed.askedAt > STALE_MS) return
  adoptedAt = feed.askedAt
  const isSaved = savedState(p)
  const shown = steeredSong(p)
  await update($, playback, (): Playback => ({ ...shown, isSaved }))
}

/**
 * This session's way to Spotify, or undefined after the row says why not
 * (unless another session's answer is showing).
 */
async function connectorFor($: EngineInterface, t: number, feed: Feed): Promise<string | undefined> {
  if (server) return server
  if (t < lookAgainAt) return undefined
  const isStarting = t - startedAt < STARTUP_GRACE_MS
  lookAgainAt = t + (isStarting ? STARTUP_POLL_MS : LOOK_MS)
  const found = await findServer($)
  if ('server' in found) return found.server
  // Another session's answer is current: that shows, not this one's trouble.
  if (feed.playback && t - feed.askedAt < 2 * PLAYING_MS) return undefined
  // Not listed or not answering yet may only mean not joined yet; off is certain.
  if (isStarting && ('error' in found || ('missing' in found && found.isUnlisted))) {
    await stillConnecting($, t)
    return undefined
  }
  const said: Playback =
    'auth' in found
      ? { status: 'auth', track: null, fetchedAt: t, message: found.auth }
      : 'missing' in found
        ? { status: 'missing', track: null, fetchedAt: t, message: found.missing }
        : { status: 'error', track: null, fetchedAt: t, message: found.error }
  await update($, playback, (): Playback => said)
  return undefined
}

// Marks this load's claims, where the store can't write on a condition.
const TOKEN = Math.random().toString(36).slice(2)


/**
 * Takes this session's turn to ask Spotify, answering the shared answer as it
 * stood; undefined when another session has the turn or it isn't due.
 */
async function takeTurn($: EngineInterface, t: number, isForced: boolean): Promise<Feed | undefined> {
  // $.store's versioned read and conditional write are newer than some Claude
  // Code builds, whose get and set take no options (hence the ts-ignores):
  // there the read answers the plain value, and the plain way below runs.
  let held: unknown
  try {
    // @ts-ignore: no options on earlier builds' $.store.get.
    held = await $.store.get(FEED_KEY, { isVersioned: true })
  } catch {
    held = undefined // The store was busy, or keeps no versions: the plain way below.
  }
  const version = isObj(held) && typeof held.version === 'number' ? held.version : undefined
  const feed = feedFrom(version !== undefined && isObj(held) ? held.value : await $.store.get(FEED_KEY))
  if (feed.askingUntil > t || (!isForced && t < dueAt(feed, t))) return undefined
  const mine = { ...feed, askingUntil: t + LEASE_MS, askedBy: TOKEN }
  if (version !== undefined) {
    // Lands only if no other session wrote since the read.
    // @ts-ignore: no options on earlier builds' $.store.set.
    const landed = obj(await $.store.set(FEED_KEY, mine, { ifVersion: version }))
    return landed.isSet === true ? feed : undefined
  }
  // A Claude Code without versioned writes: write, then read back whose turn it is.
  await $.store.set(FEED_KEY, mine)
  return obj(await $.store.get(FEED_KEY)).askedBy === TOKEN ? feed : undefined
}

type Answer = { fresh: Playback; details?: Details }

/**
 * What plays, from two of the connector's tools: one knows how it plays, the
 * other which song it is. The second is asked only about a song not just looked up.
 */
async function whatPlays($: EngineInterface, srv: string, t: number, held?: Details): Promise<Answer> {
  const result = await $.mcp.call(srv, 'get_playback_state', {})
  const state = result.isError ? undefined : stateFrom(result)
  if (!state) {
    const failed = result.isError ? fromError(textOf(result), t) : undefined
    if (failed && (failed.isBusy || failed.status !== 'error')) return { fresh: failed }
    return { fresh: parse(await $.mcp.call(srv, 'get_currently_playing', {}), t) }
  }
  if (state.status === 'NONE') return { fresh: { status: 'idle', track: null, fetchedAt: t } }

  const unnamed: Song = {
    uri: state.uri,
    isPlaying: state.status === 'PLAYING',
    progressMs: state.progressMs,
    durationMs: state.durationMs,
  }
  const known = held && held.uri === state.uri ? held : undefined
  let details = known && t - known.at < DETAILS_MS ? known : undefined
  let track = details?.track
  if (!track) {
    const said = parse(await $.mcp.call(srv, 'get_currently_playing', {}), t)
    if (said.track) {
      track = said.track
      // Between the two asks the song may have changed: then this is the next one's.
      if (state.uri && track.uri === state.uri) details = { uri: state.uri, at: t, track }
    } else if (said.status === 'error' && known) {
      track = known.track
    } else if (said.status !== 'idle') {
      return { fresh: said.status === 'playing' ? { ...said, unnamed } : said } // Restricted, prose, or an error.
    } else if (state.uri) {
      // It names nothing, as for a paused song: look the song up by its uri.
      const looked = parse(await $.mcp.call(srv, 'get_entity', { uris: [state.uri], language: 'en-US' }), t)
      track = looked.track ?? undefined
      if (track) details = { uri: state.uri, at: t, track }
      else if (looked.isRestricted) return { fresh: { ...looked, unnamed } }
    }
  }
  if (!track) return { fresh: { status: 'playing', track: null, unnamed, fetchedAt: t } }

  const isSame = track.uri === state.uri
  return {
    fresh: {
      status: 'playing',
      fetchedAt: t,
      track: {
        ...track,
        isPlaying: state.status === 'PLAYING',
        device: state.device,
        durationMs: (isSame ? state.durationMs : undefined) ?? track.durationMs,
        progressMs: isSame ? state.progressMs : undefined,
      },
    },
    details,
  }
}

/** Asks Spotify what plays, once; an error thrown comes back as its text. */
async function ask($: EngineInterface, srv: string, t: number, held?: Details): Promise<Answer & { isThrown: boolean }> {
  try {
    return { ...(await whatPlays($, srv, t, held)), isThrown: false }
  } catch (err) {
    return { fresh: fromError(err instanceof Error ? err.message : String(err), t), isThrown: true }
  }
}

/**
 * Looks at the shared answer and shows it; when Spotify is due and no other
 * session is asking, takes the turn and asks. One at a time per session.
 */
async function sync($: EngineInterface) {
  if (isSyncing) return
  // Hidden: no row to feed, so this session neither asks nor takes a turn.
  if (await read($, isHidden)) return
  isSyncing = true
  try {
    const t = await $.clock.now()
    if (isSeenPending) {
      isSeenPending = false
      await markSeen($, t)
    }
    const isForced = isAskPending
    isAskPending = false
    const isLook = isLookPending
    isLookPending = false
    seenAt = Math.max(seenAt, num(await $.store.get(SEEN_KEY)) ?? 0)
    let feed = feedFrom(await $.store.get(FEED_KEY))
    await adopt($, feed, t)
    const due = isForced ? t : dueAt(feed, t)
    await update($, isAway, () => due === Infinity)
    if (t < due || feed.askingUntil > t) return

    const srv = await connectorFor($, t, feed)
    if (!srv) return

    const claimed = await takeTurn($, t, isForced)
    if (!claimed) return
    feed = claimed

    const { fresh, details, isThrown } = await ask($, srv, t, isLook && feed.details ? { ...feed.details, at: -Infinity } : feed.details)
    heard = fresh
    if (isThrown && fresh.status === 'error' && !fresh.isBusy) {
      server = undefined // Look the connector up again next time.
      if (t - startedAt < STARTUP_GRACE_MS) {
        // Still settling into the session: give the turn back and look again soon.
        lookAgainAt = t + STARTUP_POLL_MS
        await $.store.set(FEED_KEY, { ...feed, askingUntil: 0 })
        await stillConnecting($, t)
        return
      }
    }
    const isFailure = fresh.status === 'error' || fresh.status === 'auth'
    const failures = isFailure ? feed.failures + 1 : 0
    const nextAt = nextAfter(fresh, failures, t)
    const prev = feed.playback
    const shown: Playback =
      fresh.status !== 'error'
        ? fresh
        : prev?.track && t - prev.fetchedAt < KEEP_MS
          ? prev // A passing error: the song stays up.
          : { ...fresh, retryAt: nextAt }
    const answered: Feed = {
      details: details ?? feed.details,
      playback: shown,
      askedAt: t,
      nextAt,
      askingUntil: 0,
      failures,
      asks: feed.asks + 1,
    }
    await adopt($, answered, t)
    await $.store.set(FEED_KEY, answered)
  } catch {
    // The store was busy, or the session is closing: the next look tries again.
  } finally {
    isSyncing = false
  }
}

/** Advances the progress bar between asks while a track plays, or a countdown. */
async function tick($: EngineInterface) {
  if ((await read($, isHidden)) || (await read($, isAway))) return
  const p = await read($, playback)
  if (
    (p.status === 'playing' && p.track?.isPlaying && p.track.progressMs !== undefined) ||
    p.retryAt !== undefined
  ) {
    const t = await $.clock.now()
    await update($, now, () => t)
  }
}

/** Saves the track to the person's Spotify library, or takes it out. */
async function setSaved($: EngineInterface, track: Track, isSaved: boolean) {
  const uri = track.uri
  if (!uri || isPressing) return
  isPressing = true
  try {
    await markSeen($, await $.clock.now())
    // The song may have come from another session's ask: find this one's connector.
    const found = server ? { server } : await findServer($)
    if (!('server' in found)) {
      $.ui.toast("Couldn't reach Spotify's connector from this session")
      return
    }
    const result = await $.mcp.call(found.server, isSaved ? 'save_to_library' : 'remove_from_library', { uri })
    if (result.isError) {
      $.ui.toast(`Couldn't ${isSaved ? 'save' : 'remove'}: ${textOf(result).slice(0, 120)}`)
      return
    }
    pressed = { uri, isSaved, at: await $.clock.now() }
    // The song may have changed while Spotify answered: only the pressed one's heart changes.
    await update($, playback, prev => (prev.track?.uri === uri ? { ...prev, isSaved } : prev))
    $.ui.toast(
      isSaved ? `Saved "${track.title}" to your Spotify library` : `Removed "${track.title}" from your Spotify library`,
    )
  } catch (err) {
    const why = err instanceof Error ? err.message : String(err)
    $.ui.toast(`Couldn't ${isSaved ? 'save' : 'remove'}: ${why.slice(0, 120)}`)
  } finally {
    isPressing = false
  }
}

/** How far into the song Spotify is by `t`, where it said. */
function progressAt(track: Song, fetchedAt: number, t: number): number | undefined {
  if (track.progressMs === undefined) return undefined
  const since = track.isPlaying ? Math.max(0, t - fetchedAt) : 0
  return Math.min(track.durationMs ?? Infinity, track.progressMs + since)
}

/** Asks Spotify, a few times at most, until it says what was asked for has happened. */
function confirm($: EngineInterface, isSettled: () => boolean, waits: readonly number[] = CONFIRM_WAITS) {
  const [wait, ...rest] = waits
  if (wait === undefined) return
  $.clock.after(wait, async () => {
    isAskPending = true
    await sync($)
    if (!isSettled()) confirm($, isSettled, rest)
  })
}

/**
 * Plays, pauses, skips or starts the song over. Spotify answers that it took the command, not that
 * it is done, so the row then asks. Never sent twice: that could skip two songs.
 */
async function steer($: EngineInterface, action: Steer) {
  if (isSteering) return
  isSteering = true
  const { tool, verb } = STEERS[action]
  try {
    const pressedAt = await $.clock.now()
    const shown = await read($, playback)
    await markSeen($, pressedAt)
    const found = server ? { server } : await findServer($)
    if (!('server' in found)) {
      $.ui.toast("Couldn't reach Spotify's connector from this session")
      return
    }
    const restart = () => $.mcp.call(found.server, 'seek_to_position', { position_ms: 0 })
    const song = songOf(shown)
    const progress = song ? progressAt(song, shown.fetchedAt, pressedAt) : undefined
    let isRestart = action === 'previous' && progress !== undefined && progress > RESTART_AFTER_MS
    let result = isRestart ? await restart() : await $.mcp.call(found.server, tool, {})
    if (action === 'previous' && !isRestart && result.isError && !/OUTCOME_UNKNOWN/.test(textOf(result))) {
      // Refused, as on a playlist's first song: start this one over instead.
      if (!fromError(textOf(result), pressedAt).isBusy) {
        const again = await restart()
        if (!again.isError || /OUTCOME_UNKNOWN/.test(textOf(again))) {
          result = again
          isRestart = true
        }
      }
    }
    const isUnsure = result.isError && /OUTCOME_UNKNOWN/.test(textOf(result))
    const at = await $.clock.now()
    if (result.isError && !isUnsure) {
      $.ui.toast(`Couldn't ${verb}: ${(fromError(textOf(result), at).message ?? 'Spotify refused').slice(0, 120)}`)
      return
    }

    const uri = idOf(shown)
    if (!isRestart && (action === 'next' || action === 'previous')) {
      confirm($, () => heard !== undefined && heard.fetchedAt >= at && idOf(heard) !== uri)
      return
    }
    const p = await read($, playback)
    const current = songOf(p)
    const isPlaying = isRestart ? (current?.isPlaying ?? true) : action === 'play'
    if (!isUnsure && current && idOf(p) === uri) {
      const progressMs = isRestart ? 0 : progressAt(current, p.fetchedAt, at)
      steered = { uri, isPlaying, progressMs, at }
      await update($, playback, prev =>
        idOf(prev) === uri ? { ...withSong(prev, { isPlaying, progressMs }), fetchedAt: at } : prev,
      )
    }
    if (isRestart) {
      confirm($, () =>
        heard !== undefined && heard.fetchedAt >= at &&
        (idOf(heard) !== uri || (songOf(heard)?.progressMs ?? 0) <= heard.fetchedAt - at + RESTART_SLACK_MS))
      return
    }
    confirm($, () => heard !== undefined && heard.fetchedAt >= at && songOf(heard)?.isPlaying === isPlaying)
  } catch (err) {
    $.ui.toast(`Couldn't ${verb}: ${(err instanceof Error ? err.message : String(err)).slice(0, 120)}`)
  } finally {
    isSteering = false
  }
}

/** Asks Spotify now, whatever the schedule, from a fresh look-up of the connector. */
async function refresh($: EngineInterface) {
  await markSeen($, await $.clock.now())
  await update($, playback, (prev): Playback =>
    prev.track ? prev : { ...prev, status: 'loading' },
  )
  server = undefined
  lookAgainAt = 0
  isAskPending = true // Taken by this look, or the next if one is under way.
  await sync($)
}

/** The row's refresh: asks now for how the song plays, its details and its heart. */
async function refreshSong($: EngineInterface) {
  if (isRefreshing) return
  isRefreshing = true
  try {
    const at = await $.clock.now()
    await markSeen($, at)
    pressed = undefined // Spotify has the last word on the heart now.
    isAskPending = true
    isLookPending = true
    await sync($)
    // These leave the row as it was, so it alone wouldn't say it had been asked.
    if (heard && heard.fetchedAt >= at && heard.isRestricted) $.ui.toast("Spotify still can't tell us what's playing")
    if (heard && heard.fetchedAt >= at && heard.status === 'error') {
      $.ui.toast(heard.isBusy ? 'Spotify is busy · try again in a minute' : `Couldn't refresh: ${(heard.message ?? 'no answer').slice(0, 120)}`)
    }
  } finally {
    isRefreshing = false
  }
}

/** Back after being away: Spotify is asked again as usual. */
async function resume($: EngineInterface) {
  await markSeen($, await $.clock.now())
  await sync($)
}

type Platform = 'macos' | 'windows' | 'wsl' | 'linux' | 'unknown'

// The machine this session runs on, read once per load at session.start.
let host: { platform: Platform; isHosted: boolean } | undefined
// Whether that machine has Spotify's app to take spotify: links; asked once.
let hasApp: boolean | undefined

/** The command that hands `target` (a spotify: or https: link) to the OS. */
function opener(platform: Platform, target: string): string[] | undefined {
  switch (platform) {
    case 'windows':
    case 'wsl': // Windows programs run from WSL by their .exe names.
      return ['rundll32.exe', 'url.dll,FileProtocolHandler', target]
    case 'macos':
      return ['open', target]
    case 'linux':
      return ['xdg-open', target]
    default:
      return undefined
  }
}

/** Asks the OS whether something handles spotify: links (Spotify's app). */
async function findApp($: EngineInterface, platform: Platform): Promise<boolean> {
  try {
    switch (platform) {
      case 'windows':
      case 'wsl':
        return (await $.process.run(['reg.exe', 'query', 'HKCR\\spotify\\shell\\open\\command'])).exitCode === 0
      case 'macos':
        return (await $.process.run(['open', '-Ra', 'Spotify'])).exitCode === 0
      case 'linux': {
        const asked = await $.process.run(['xdg-mime', 'query', 'default', 'x-scheme-handler/spotify'])
        return asked.exitCode === 0 && asked.stdout.trim() !== ''
      }
      default:
        return false
    }
  } catch {
    return false // The check could not run: the web will do.
  }
}

/** Whether a press on `surface` reaches the computer the session runs on. */
function canOpenHere(surface: string): boolean {
  return host !== undefined && !host.isHosted && host.platform !== 'unknown' && surface !== 'mobile'
}

/** Opens the track in Spotify's app when this computer has it, else on the web. */
async function openTrack($: EngineInterface, track: Track) {
  await markSeen($, await $.clock.now())
  const platform = host?.platform ?? 'unknown'
  if (hasApp === undefined) hasApp = await findApp($, platform)

  const targets = [hasApp ? track.uri : undefined, track.url].filter(
    (t): t is string => t !== undefined,
  )
  for (const target of targets) {
    const argv = opener(platform, target)
    if (!argv) break
    try {
      if ((await $.process.run(argv)).exitCode === 0) return
    } catch {
      // Try the next way in.
    }
  }
  $.ui.toast("Couldn't open Spotify from here")
}

/** Closes the side-panel pane an earlier version of this mod opened. */
async function closeOldPane($: EngineInterface) {
  const panes = await $.ui.panes()
  if (panes.some(pane => pane.id === OLD_PANE)) await $.ui.close({ id: OLD_PANE })
}

/** A version's numbers, from "1.2.3" (a leading "v" allowed). */
function versionParts(v: string): number[] | undefined {
  const m = /^v?(\d+)\.(\d+)\.(\d+)/.exec(v.trim())
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : undefined
}

/** Whether `latest` is a later version than `current`. */
function isNewer(latest: string, current: string): boolean {
  const a = versionParts(latest)
  const b = versionParts(current)
  if (!a || !b) return false
  for (let i = 0; i < 3; i++) {
    const x = a[i] ?? 0
    const y = b[i] ?? 0
    if (x !== y) return x > y
  }
  return false
}

/** The version this copy of the mod was installed at, from its own plugin.json. */
async function ownVersion($: EngineInterface): Promise<string | undefined> {
  const text = await $.fs.read(`${$.plugin.root}/.claude-plugin/plugin.json`)
  return typeof text === 'string' ? str(obj(JSON.parse(text)).version) : undefined
}

/**
 * Notes a newer published version for the row. Asks GitHub once a day at
 * most; sends nothing about the person. Skipped where Claude Code is told to
 * keep to essential traffic.
 */
async function checkForUpdate($: EngineInterface) {
  try {
    if (await $.env.get('CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC')) return
    const current = await ownVersion($)
    if (!current) return
    const t = await $.clock.now()
    const held = obj(await $.store.get(UPDATE_CHECK_KEY))
    let latest: string | undefined
    if (typeof held.checkedAt === 'number' && t - held.checkedAt < UPDATE_CHECK_MS) {
      latest = str(held.latest)
    } else {
      const res = await $.http.fetch(LATEST_URL)
      if (!res.ok) return
      latest = str(obj(JSON.parse(res.text)).version)
      await $.store.set(UPDATE_CHECK_KEY, { checkedAt: t, latest: latest ?? null })
    }
    const found = latest !== undefined && isNewer(latest, current) ? latest : null
    await update($, newer, () => found)
  } catch {
    // Offline, or GitHub didn't answer: the next check tries again.
  }
}

/** Whether the person hid the row in an earlier session. */
async function wasHidden($: EngineInterface): Promise<boolean> {
  try {
    return (await $.store.get(HIDDEN_KEY)) === true
  } catch {
    return false
  }
}

/** Shows or hides the row, in this session and later ones; answers what it did. */
async function toggle($: EngineInterface) {
  const hidden = await update($, isHidden, was => !was)
  let isKept = true
  try {
    await $.store.set(HIDDEN_KEY, hidden)
  } catch {
    isKept = false // The store was busy: this session still follows the command.
  }
  if (!hidden) {
    await sync($) // This session didn't look while hidden: fill the row now.
    return 'Now Playing row shown.'
  }
  return isKept
    ? 'Now Playing row hidden, here and in new sessions. /now-playing brings it back.'
    : 'Now Playing row hidden for this session. /now-playing brings it back.'
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: 'now-playing',
      description: 'Show or hide the Spotify Now Playing row above the prompt',
    })

    const info = await $.session.info()
    host = { platform: info.platform ?? 'unknown', isHosted: info.isHosted ?? false }
    hasApp = undefined
    // Hidden in an earlier session: stays hidden until /now-playing.
    const isStillHidden = await wasHidden($)
    await update($, isHidden, () => isStillHidden)

    startedAt = await $.clock.now()
    lookAgainAt = 0
    adoptedAt = 0
    // Starting a session is someone being here.
    await markSeen($, startedAt)
    $.clock.every(TICK_MS, () => void tick($))
    $.clock.every(SYNC_MS, () => void sync($))
    // Long sessions look again; the store keeps GitHub to once a day.
    $.clock.every(UPDATE_CHECK_MS / 4, () => void checkForUpdate($))
    void sync($)
    void closeOldPane($)
    void checkForUpdate($)

    return next(e)
  })

  // A prompt the person sent (not a schedule's, a notification's or another
  // session's) says they're here; the next look writes it down.
  on('prompt.submit', ($, e, next) => {
    if (PRESENT.has(e.origin.kind)) isSeenPending = true
    return next(e)
  })

  // So does an app or a phone joining the session.
  on('session.attach', ($, e, next) => {
    isSeenPending = true
    return next(e)
  })

  on('command.run', { command: 'now-playing' }, async $ => ({ text: await toggle($) }))

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const p = await read($, playback)
    // Nothing to say, or a survey holds the band: leave the row out.
    if (
      e.props.hasSurvey ||
      (await read($, isHidden)) ||
      p.status === 'idle'
    ) {
      return next(e)
    }

    const table = $.ui.resolve(e)
    const { Box, Text, Button, Link } = table
    // Spotify's icon leads every row: the data is theirs, and it's no control.
    // The terminal draws no SVG, so it gets a note in Spotify's green.
    const logo =
      e.surface !== 'terminal' && 'Svg' in table ? (
        <table.Svg source={SPOTIFY_ICON} alt="Spotify" width={16} height={16} />
      ) : (
        <Text color={SPOTIFY_GREEN}>♫</Text>
      )

    if (await read($, isAway)) {
      // Nobody here for a while: Spotify isn't being asked, so no song is shown.
      // The button keeps its chrome, `[ Resume ]` in a terminal: drawn plain, it
      // read as the sentence's last word. It sits at the right edge, as the
      // track row's actions do.
      return (
        <Box flexDirection="row" alignItems="center" justifyContent="space-between" width="100%" gap={1}>
          <Box key="said" flexDirection="row" alignItems="center" gap={1} flexShrink={1} minWidth={0}>
            {logo}
            <Text dimColor wrap="truncate-end">
              {PAUSED}
            </Text>
          </Box>
          <Box key="actions" flexShrink={0}>
            <Button key="resume" label="Resume" onPress={() => resume($)} />
          </Box>
        </Box>
      )
    }

    if (p.status === 'loading') {
      // The first look, or the connector still joining the session.
      return (
        <Box flexDirection="row" alignItems="center" gap={1}>
          {logo}
          <Text dimColor wrap="truncate-end">
            {CONNECTING}
          </Text>
        </Box>
      )
    }

    if (p.status === 'auth' || p.status === 'error' || p.status === 'missing') {
      const t = Math.max(await read($, now), p.fetchedAt)
      const reason = p.message?.replace(/\s+/g, ' ').trim()
      const said =
        p.status === 'missing'
          ? (p.message ?? NO_CONNECTOR)
          : p.status === 'auth'
            ? 'Spotify needs you to sign in'
            : p.isBusy
              ? `Spotify is busy · trying again ${untilText(p.retryAt, t)}`
              : reason
                ? `Spotify unavailable · ${reason}`
                : 'Spotify unavailable'
      // Laid out as the paused row: what went wrong, and `[ Retry ]` at the right.
      return (
        <Box flexDirection="row" alignItems="center" justifyContent="space-between" width="100%" gap={1}>
          <Box key="said" flexDirection="row" alignItems="center" gap={1} flexShrink={1} minWidth={0}>
            {logo}
            <Text dimColor wrap="truncate-end">
              {said}
            </Text>
          </Box>
          <Box key="actions" flexShrink={0}>
            <Button key="retry" label="Retry" onPress={() => refresh($)} />
          </Box>
        </Box>
      )
    }

    // An icon alone is a tiny target, so its Box is larger, within the height the
    // row has anyway. The app highlights icon buttons in a shape of its own, not
    // that of its text buttons: on the desktop every button here is an icon.
    const iconButton = (key: string, name: string, source: string, onPress: () => Promise<void>, scope?: string) =>
      'Svg' in table && (
        <Button key={key} label={name} plain hover={scope ? { scope } : undefined} onPress={onPress}>
          <Box
            flexDirection="row"
            alignItems="center"
            justifyContent="center"
            width={3.5}
            height={1.3}
          >
            <table.Svg source={source} alt={name} width={14} height={14} />
          </Box>
        </Button>
      )
    // In a terminal a space each side gives the glyph a wider target and
    // highlight, and room for one drawn wider than its cell, as ↻ and ♡ can be.
    const glyphLabel = (glyph: string) => (e.surface === 'terminal' ? ` ${glyph} ` : glyph)
    const refreshButton =
      e.surface === 'desktop' ? (
        iconButton('refresh', 'Refresh', REFRESH_ICON, () => refreshSong($), REFRESH_HINT)
      ) : (
        <Button key="refresh" label={glyphLabel('↻')} plain hover={{ scope: REFRESH_HINT }} onPress={() => refreshSong($)} />
      )
    // Hidden until the pointer is on the button that shares its group. Left of
    // the buttons, so showing it moves none, and first to give way.
    const refreshHint = (
      <Box key={REFRESH_HINT} display="none" flexShrink={HINT_SHRINK} minWidth={0} hover={{ scope: REFRESH_HINT, display: 'flex' }}>
        <Text dimColor italic wrap="truncate-end">
          Refresh from Spotify
        </Text>
      </Box>
    )
    const steerButton = (action: Steer) => {
      const { name, glyph, path } = STEERS[action]
      const onPress = () => steer($, action)
      // Play and pause share a key, so the focus stays put as one becomes the other.
      const key = action === 'pause' ? 'play' : action
      return e.surface === 'desktop' ? (
        iconButton(key, name, steerIcon(path), onPress)
      ) : (
        <Button key={key} label={glyphLabel(glyph)} plain onPress={onPress} />
      )
    }
    const song = songOf(p)
    const canSteer = p.track ? Boolean(p.track.uri) : p.unnamed !== undefined
    const actionsGap = e.surface === 'terminal' ? 0 : 1
    // Something plays that can't be named: what is known, and at the right all
    // that works without a name, so no heart.
    const unnamed = (said: string, more?: ReturnType<typeof Link>) => (
      <Box flexDirection="row" alignItems="center" justifyContent="space-between" width="100%" gap={1}>
        <Box key="said" flexDirection="row" alignItems="center" gap={1} flexGrow={1} flexShrink={1} minWidth={0}>
          {logo}
          <Box flexShrink={1} minWidth={0}>
            <Text dimColor wrap="truncate-end">
              {said}
            </Text>
          </Box>
          {more && <Box flexShrink={0}>{more}</Box>}
        </Box>
        {refreshHint}
        <Box key="actions" flexDirection="row" alignItems="center" gap={actionsGap} flexShrink={0}>
          {canSteer && steerButton('previous')}
          {canSteer && steerButton(song?.isPlaying ? 'pause' : 'play')}
          {canSteer && steerButton('next')}
          {refreshButton}
        </Box>
      </Box>
    )

    const track = p.track
    if (!track && p.isRestricted) {
      // Playing, but the track's rights holder keeps its details from the API.
      const said = "Spotify won't name this one"
      if (e.surface === 'terminal' && e.props.bodyColumns < FEEDBACK_COLUMNS) return unnamed(said)
      return unnamed(
        `${said} ·`,
        <Link href={FEEDBACK_URL} label="click here to complain" />,
      )
    }
    if (!track) {
      // Playing, in words we could not read as a track: show them as sent.
      return unnamed(p.message ?? (song?.isPlaying === false ? 'Paused on Spotify' : 'Playing on Spotify'))
    }

    const duration = track.durationMs
    const t = Math.max(await read($, now), p.fetchedAt)
    const progress = progressAt(track, p.fetchedAt, t)
    const time =
      duration === undefined
        ? ''
        : progress === undefined
          ? `· ${clockText(duration)}`
          : `· ${clockText(progress)} / ${clockText(duration)}`
    const timing = [time, track.isPlaying ? '' : '· paused'].filter(Boolean).join(' ')
    const latest = await read($, newer)
    const title = (
      <Text weight="semibold" wrap="truncate-end" hover={{ scope: OPEN_HINT, underline: true }}>
        {track.title}
      </Text>
    )
    const canOpen = canOpenHere(e.surface) && Boolean(track.uri || track.url)
    // The logo and title open Spotify. On this computer a press opens its app
    // (the web without it). A phone, or a session on someone else's machine,
    // gets the web link, which a phone hands to its Spotify app by itself.
    const lead = !canOpen ? (
      <Box flexDirection="row" alignItems="center" gap={1} flexShrink={1} minWidth={0}>
        {logo}
        {track.url ? <Link href={track.url} label={track.title} /> : title}
      </Box>
    ) : e.surface === 'desktop' || e.surface === 'terminal' ? (
      <Button key="open" label={`Open ${track.title} in Spotify`} plain onPress={() => openTrack($, track)}>
        <Box flexDirection="row" alignItems="center" gap={1} flexShrink={1} minWidth={0}>
          {logo}
          <Box flexShrink={1} minWidth={0}>
            {title}
          </Box>
        </Box>
      </Button>
    ) : (
      // Elsewhere a button draws its label alone.
      <Box flexDirection="row" alignItems="center" gap={1} flexShrink={1} minWidth={0}>
        {logo}
        <Button key="open" label={track.title} plain onPress={() => openTrack($, track)} />
      </Box>
    )
    return (
      <Box flexDirection="row" alignItems="center" justifyContent="space-between" width="100%" gap={1}>
        {/* The track, from the left edge; it gives way first when room runs out. */}
        <Box key="track" flexDirection="row" alignItems="center" gap={1} flexGrow={1} flexShrink={1} minWidth={0}>
          <Box key="lead" flexShrink={1} minWidth={0} hover={{ scope: OPEN_HINT }}>
            {lead}
          </Box>
          {track.artists && (
            <Box flexShrink={2} minWidth={0}>
              <Text dimColor wrap="truncate-end">
                {`· ${track.artists}`}
              </Text>
            </Box>
          )}
          {timing && (
            // Never gives way: the title and artists do.
            <Box key="time" flexShrink={0}>
              <Text dimColor>{timing}</Text>
            </Box>
          )}
          {(canOpen || track.url) && (
            // Last on the line, so showing it moves nothing.
            <Box key={OPEN_HINT} display="none" flexShrink={HINT_SHRINK} minWidth={0} hover={{ scope: OPEN_HINT, display: 'flex' }}>
              <Text dimColor italic wrap="truncate-end">
                Open in Spotify
              </Text>
            </Box>
          )}
        </Box>
        {refreshHint}
        {track.uri && (
          <Box key={SAVE_HINT} display="none" flexShrink={HINT_SHRINK} minWidth={0} hover={{ scope: SAVE_HINT, display: 'flex' }}>
            <Text dimColor italic wrap="truncate-end">
              {p.isSaved ? 'Remove from your Spotify library' : 'Save to your Spotify library'}
            </Text>
          </Box>
        )}
        {/* The actions, held to the right edge. */}
        <Box key="actions" flexDirection="row" alignItems="center" gap={actionsGap} flexShrink={0}>
          {latest && <Link key="update" href={UPDATING_URL} label={`Update available (${latest})`} />}
          {track.uri &&
            (e.surface === 'desktop' ? (
              iconButton(
                'save',
                p.isSaved ? 'Remove from library' : 'Save to library',
                heartIcon(p.isSaved === true),
                () => setSaved($, track, !p.isSaved),
                SAVE_HINT,
              )
            ) : (
              <Button
                key="save"
                label={glyphLabel(p.isSaved ? '♥' : '♡')}
                plain
                dimColor={!p.isSaved}
                hover={{ scope: SAVE_HINT }}
                onPress={() => setSaved($, track, !p.isSaved)}
              />
            ))}
          {canSteer && steerButton('previous')}
          {canSteer && steerButton(track.isPlaying ? 'pause' : 'play')}
          {canSteer && steerButton('next')}
          {/* Last, where the rows that name no song have it too. */}
          {refreshButton}
        </Box>
      </Box>
    )
  })
}
