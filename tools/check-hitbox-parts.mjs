#!/usr/bin/env node
// Checks hitbox's list of parts against the ones Claude Code says a mod can draw, and where it draws each.
//   node tools/check-hitbox-parts.mjs [a claude-code.d.ts to read instead]
// Claude Code writes its API's types into a mod it loads, before it needs an account. So this loads
// an empty mod with a blank config: it never signs in and calls no model.
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const SURFACES = ['terminal', 'desktop', 'vscode', 'mobile']

function fail(message) {
  console.error(`FAIL  hitbox parts: ${message}`)
  process.exit(1)
}

async function typesFromClaude() {
  const dir = mkdtempSync(join(tmpdir(), 'hitbox-parts-'))
  const mod = join(dir, 'mod')
  const config = join(dir, 'config')
  for (const folder of [join(mod, '.claude-plugin'), join(mod, 'hooks'), config]) mkdirSync(folder, { recursive: true })
  writeFileSync(join(mod, '.claude-plugin/plugin.json'), '{ "name": "probe", "version": "0.0.1", "description": "Empty" }')
  writeFileSync(join(mod, 'hooks/hooks.json'), '{ "modules": ["./register.ts"] }')
  writeFileSync(join(mod, 'hooks/register.ts'), "export const register = on => { on('session.start', ($, e, next) => next(e)) }\n")

  const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !/^(CLAUDE|ANTHROPIC)/i.test(name)))
  Object.assign(env, {
    HOME: config,
    USERPROFILE: config,
    CLAUDE_CONFIG_DIR: config,
    CLAUDE_CODE_PLUGIN_DIR_WATCH: '1',
    CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1',
  })
  const claude = process.env.CLAUDE_CODE_EXECPATH || 'claude'
  const child = spawn(claude, ['-p', 'hi', '--plugin-dir', mod], { cwd: dir, env, stdio: ['ignore', 'pipe', 'pipe'] })
  let output = ''
  child.stdout.on('data', data => (output += data))
  child.stderr.on('data', data => (output += data))
  const timer = setTimeout(() => child.kill(), 45_000)
  await new Promise(done => child.on('close', done).on('error', error => done((output += error.message))))
  clearTimeout(timer)

  const file = join(mod, '.claude-plugin/types/claude-code/index.d.ts')
  const types = existsSync(file) ? readFileSync(file, 'utf8') : undefined
  rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
  return types ?? fail(`Claude Code wrote no types to compare with. It said: ${output.trim() || 'nothing'}`)
}

/** Each part's name, and the surfaces its doc comment says draw it. */
function partsInApi(types) {
  const union = /export type RenderComponent = ([^\n]+)/.exec(types)?.[1]
  if (!union) fail("the API's list of parts has moved: update this script")
  const names = new Set([...union.matchAll(/'(\w+)'/g)].map(match => match[1]))

  const parts = new Map()
  let raisedOn
  for (const line of types.split(/\r?\n/)) {
    raisedOn = /\* Raised on (.+)\.$/.exec(line)?.[1] ?? raisedOn
    const name = /^ {6}([A-Z]\w*): /.exec(line)?.[1]
    if (!name || !names.has(name) || parts.has(name) || !raisedOn) continue
    parts.set(name, raisedOn.includes('every') ? SURFACES : SURFACES.filter(surface => raisedOn.includes(surface)))
    raisedOn = undefined
  }
  const unread = [...names].filter(name => !parts.get(name)?.length)
  if (unread.length) fail(`can't tell where Claude Code draws ${unread.join(', ')}: update this script`)
  return parts
}

async function partsInHitbox() {
  // Its only TypeScript is types, which Node drops from 22.18 on.
  const { GROUPS } = await import('../plugins/hitbox/hooks/parts.ts')
  return new Map(GROUPS.flatMap(group => group.parts.map(part => [part.name, part.on ?? SURFACES])))
}

const [api, ours] = [
  partsInApi(process.argv[2] ? readFileSync(process.argv[2], 'utf8') : await typesFromClaude()),
  await partsInHitbox(),
]
const where = surfaces => SURFACES.filter(surface => surfaces.includes(surface)).join(', ')
const problems = []
for (const [name, surfaces] of api) {
  if (!ours.has(name)) problems.push(`${name} is new (${where(surfaces)}): add it to plugins/hitbox/hooks/parts.ts`)
  else if (where(surfaces) !== where(ours.get(name))) {
    problems.push(`${name} is drawn on ${where(surfaces)}, but hitbox says ${where(ours.get(name))}`)
  }
}
for (const name of ours.keys()) if (!api.has(name)) problems.push(`${name} is gone from Claude Code`)

if (problems.length) fail(problems.join('\n      '))
console.log(`ok    hitbox parts: all ${api.size} match Claude Code`)
