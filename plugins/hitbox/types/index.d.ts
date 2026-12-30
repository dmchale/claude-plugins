/** The outlines are showing, in this session. */
export type HitboxIsOn = boolean

declare module 'claude-code' {
  interface PluginState {
    hitbox: { isOn: HitboxIsOn }
  }
}
