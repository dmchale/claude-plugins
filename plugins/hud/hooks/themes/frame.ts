import type { Gauges, Left, Room } from '../../types'

/** What a theme brings. All of it is vector markup, as a backdrop must be; each {name} is filled in below. */
export type Look = {
  ground: string
  /** Gradients and shared shapes, `veil` among them, which hides the scenery's inner edge. */
  defs: string
  /** The bar and both orbs, in the order they are painted. */
  art: string
  /** One side's scenery, 212 by 420; the other side is its mirror image. */
  scenery: string
  /** What lies over each orb's glass, seen from the glass's middle. */
  over: { left: string; right: string }
  /** The gradients of the red orb's liquid. */
  liquid: { usual: string; low: string }
  caption: { font: string; size: number }
  /** The orbs' figures. fit.ts holds how wide each glyph is at this size. */
  figures: { font: string; size: number }
  /** Where the week's figure ends, from the middle of the blue orb's glass, with captions and without. */
  weekly: [{ x: number; y: number; size: number }, { x: number; y: number; size: number }]
  /** The top edge of a marker's fill, when empty and when full. */
  marker: [number, number]
}

const SIZE = 'width="100%" height="100%"'

/** How far the liquid sits below the brim; the wave needs a little more room at both ends. */
function drop(left: Left): number {
  if (left === null || left <= 0) return 136
  return left >= 100 ? -4 : Math.round(132 * (100 - left)) / 100
}

const text = (left: Left) => (left === null ? '--' : `${Math.round(left)}%`)

/** The scenery at the pane's two edges, faded out before it reaches the message box. */
function scenery(look: Look, pane: number, gap: number): string {
  const side = `<svg width="${gap + 40}" height="100%"><svg width="8000" height="100%" viewBox="0 0 212 420" preserveAspectRatio="xMinYMax meet">${look.scenery}</svg><rect ${SIZE} fill="url(#veil)"/></svg>`
  return `<g id="background">${side}<g transform="translate(${pane} 0) scale(-1 1)">${side}</g></g>`
}

/**
 * Shapes for the shader to read, hardly told from the ground and behind the conversation: what lies over
 * each orb's glass, its shine, and the glyphs of the figures. The shader paints them out. Blue is the
 * shape; red is a second one, or a glyph's outline. fit.ts holds the same places and sizes.
 */
function stencil(look: Look, pane: number, isNamed: boolean, isLow: boolean): string {
  const BLUE = '#0e0d28'
  const RED = '#260d10'
  const flat = (art: string) => art.replace(/<defs>.*?<\/defs>/gs, '').replace(/(fill|stroke)="(?!none)[^"]*"/g, `$1="${BLUE}"`)
  const caption = (name: string) =>
    isNamed ? `<text y="29" font-size="${look.caption.size}" letter-spacing="1.2" fill="${BLUE}" stroke="${BLUE}" stroke-width="2.2" text-anchor="middle" ${look.caption.font}>${name}</text>` : ''
  const cell = (index: number, art: string) =>
    `<g transform="translate(${(index - 1) * 140} 0)"><g clip-path="url(#stencil-clip)">${art}</g></g>`
  const over = [
    flat(look.over.left) + caption('5 HOUR') + (isLow ? `<path d="M-11 65L0 47L11 65Z" fill="${BLUE}" stroke="${BLUE}" stroke-width="2"/>` : ''),
    `${flat(look.over.right)}${caption('CONTEXT')}`,
    `<path d="M-53 -27Q-32 -69 14 -57Q-3 -56 -13 -44Q-38 -43 -53 -27" fill="${BLUE}"/><path d="M-38 43Q0 75 39 42M31 -49Q47 -40 52 -24" fill="none" stroke="${RED}" stroke-width="1.7"/>`,
  ]
  const glyphs = [...'0123456789%-'].map((glyph, index) => `<text x="${(index - 5.5) * 36}">${glyph}</text>`).join('')
  // The shader tells the shapes by their red and blue, so those are these on every theme's ground. The clip
  // reaches past the glass, or its edge would show through whatever lies over it.
  const ground = `<clipPath id="stencil-clip"><circle r="70"/></clipPath><rect id="stencil-ground" x="-340" y="-356" width="680" height="300" fill="#0e${look.ground.slice(3, 5)}10"/>`
  return `<svg id="stencils" x="${pane / 2}" y="100%" overflow="visible">${ground}<g transform="translate(0 -242) scale(1.6)">${over.map((art, index) => cell(index, art)).join('')}</g><g transform="translate(0 -76) scale(1.5)" ${look.figures.font} font-size="${look.figures.size}" text-anchor="middle" paint-order="stroke" stroke="${RED}" stroke-width="2.2" fill="#260d28">${glyphs}</g></svg>`
}

/** The whole picture. With no `room`, as on a phone, the orbs take the window's corners. */
export function drawHud(look: Look, { health, mana, weekly }: Gauges, room?: Room, hasScenery = true): string {
  const isLow = health !== null && health <= 20
  const pane = room?.pane ?? 0
  const gap = room ? Math.max(0, (pane - room.box) / 2) : 0
  // An orb fills the gap beside the message box, up to a size.
  const dock = Math.round(Math.max(1, Math.min(360, gap - 20)))
  const dockX = Math.round((gap - dock) / 2)
  // On a small orb, as on any phone, the captions would be too small to read, so the figures stand alone.
  const isNamed = room !== undefined && dock >= 240
  const week = look.weekly[isNamed ? 0 : 1]
  const values: Record<string, string | number> = {
    'health-y': drop(health),
    'health-text': text(health),
    'health-fill': isLow ? look.liquid.low : look.liquid.usual,
    'health-low': isLow ? 1 : 0,
    'mana-y': drop(mana),
    'mana-text': text(mana),
    'weekly-text': `${isNamed ? 'WEEKLY ' : ''}${text(weekly)}`,
    'health-name': isNamed ? '5 HOUR' : '',
    'mana-name': isNamed ? 'CONTEXT' : '',
    'value-y': isNamed ? 9 : 12,
    'weekly-size': week.size,
    'weekly-x': week.x,
    'weekly-y': week.y,
    'dock': room ? dock : '24%',
    'health-x': room ? dockX : '0%',
    'mana-x': room ? pane - dockX - dock : '76%',
    // From the middle of one orb to the middle of the other.
    'bar-x': room ? dockX + 0.53 * dock : '12.72%',
    'bar-width': room ? pane - 2 * (dockX + 0.53 * dock) : '74.56%',
    'bar-y': room ? 22 : 0,
  }
  // They empty from the left, toward the figure.
  const [empty, brim] = look.marker
  for (let vial = 0; vial < 7; vial++) {
    const full = Math.min(1, Math.max(0, (7 * (weekly ?? 0)) / 100 - (6 - vial)))
    values[`vial-${vial}`] = Math.round((empty - (empty - brim) * full) * 100) / 100
  }
  const stencils = room ? stencil(look, pane, isNamed, isLow) : ''
  // The pane is taken to end at the window's right edge; the shader sees to it where it doesn't.
  const placed = room
    ? `<svg x="100%" ${SIZE} overflow="visible"><g transform="translate(${-pane} 0)"><svg width="${pane}" height="100%" overflow="visible">${hasScenery ? scenery(look, pane, gap) : ''}${stencils}${look.art}</svg></g></svg>`
    : look.art
  const source = `<svg xmlns="http://www.w3.org/2000/svg" ${SIZE} pointer-events="none" stroke-linejoin="round">${look.defs}<rect ${SIZE} fill="${look.ground}"/>${placed}</svg>`
  return source.replace(/\{([a-z]+(?:-[a-z0-9]+)?)\}/g, (_, name: string) => String(values[name]))
}
