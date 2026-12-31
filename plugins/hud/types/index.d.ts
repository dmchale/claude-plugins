/** Percent left, 0 to 100, or null while Claude Code has no figure for it. */
export type Left = number | null

/** The three figures every theme draws. */
export type Gauges = { health: Left; mana: Left; weekly: Left }

/** What the app says of the chat pane, in cells: its width, and what is free beside the message box. */
export type Size = { pane: number; beside: number }

/** The chat pane's width and the message box's, in points. */
export type Room = { pane: number; box: number }

/** What the still picture was last drawn from. */
export type Picture = { left: Gauges; size: Size }

declare module 'claude-code' {
  interface PluginState {
    'hud': {
      /** The 5-hour limit, the context window and the 7-day limit, in whole percents. */
      gauges: Gauges
      theme: string
      /** The theme's scenery is drawn behind the orbs. */
      hasScenery: boolean
      /** The liquid moves, on an app that plays shaders. */
      hasMotion: boolean
      /** Behind `gauges` and the true size at times: a new picture waits until no question is open. */
      picture: Picture
    }
  }
}
