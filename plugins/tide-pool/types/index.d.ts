/** The person turned the pool off, in this session. */
export type TidePoolIsOff = boolean

declare module 'claude-code' {
  interface PluginState {
    'tide-pool': { isOff: TidePoolIsOff }
  }
}
