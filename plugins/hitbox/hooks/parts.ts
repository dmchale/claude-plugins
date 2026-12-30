export const CHAT = '#ff4fd8'
export const PROMPT = '#22d3ee'
export const PLACE = '#a3e635'

export type Surface = 'terminal' | 'desktop' | 'vscode' | 'mobile'

/** `on` is where Claude Code draws the part; without it, everywhere. tools/check-hitbox-parts.mjs holds it to the API. */
export type Part = { name: string; note: string; on?: readonly Surface[] }

const TERMINAL = ['terminal'] as const
const TERMINAL_AND_DESKTOP = ['terminal', 'desktop'] as const

/** What the pane lists: every part a mod can draw, by where it is. */
export const GROUPS: { title: string; color: string; parts: Part[] }[] = [
  {
    title: 'In the conversation',
    color: CHAT,
    parts: [
      { name: 'UserMessage', note: 'What you sent, and messages from agents and background tasks' },
      { name: 'AssistantMessage', note: "Claude's replies" },
      { name: 'ToolUse', note: 'One tool call' },
      { name: 'ToolResult', note: 'What a tool call returned' },
      { name: 'ToolGroup', note: 'Several calls folded into one line' },
      { name: 'CommandOutput', note: 'What a slash command printed' },
      { name: 'Placed', note: 'A row a mod added with $.ui.place' },
      { name: 'Spinner', note: 'While Claude is working', on: ['terminal', 'desktop', 'vscode'] },
      { name: 'CodeBlock', note: 'A finished code block in a reply', on: TERMINAL },
      { name: 'ToolProgress', note: 'The hint under a running command', on: TERMINAL },
      { name: 'TurnDuration', note: 'How long the turn took', on: TERMINAL },
      { name: 'Welcome', note: 'The logo at the top', on: TERMINAL },
      { name: 'InfoNotice', note: 'A notice under the logo', on: TERMINAL },
    ],
  },
  {
    title: 'Around the message box',
    color: PROMPT,
    parts: [
      { name: 'AbovePrompt', note: 'A row of your own above the box' },
      { name: 'AbovePromptList', note: "All mods' rows above the box: hide, reorder or wrap them" },
      { name: 'BesidePrompt', note: 'The gutter right of the box, if there is room', on: TERMINAL_AND_DESKTOP },
      { name: 'BesidePromptList', note: 'Hides or reorders what is in that gutter. Nothing to outline', on: TERMINAL_AND_DESKTOP },
      { name: 'PromptHint', note: 'The hint line under the box', on: ['terminal', 'desktop', 'mobile'] },
      { name: 'SessionMode', note: 'Mode labels under the box', on: TERMINAL_AND_DESKTOP },
      { name: 'StatusLine', note: 'The status line under the box', on: TERMINAL },
      { name: 'Placeholder', note: 'The hint in an empty box. Only its words can change', on: TERMINAL },
      { name: 'CommandRow', note: 'A command in the slash menu: type / to see them', on: TERMINAL_AND_DESKTOP },
      { name: 'AskUserQuestion', note: 'Above a question Claude asks you' },
      { name: 'Ask', note: 'Above a request for your permission', on: TERMINAL },
    ],
  },
  {
    title: 'Elsewhere',
    color: PLACE,
    parts: [
      { name: 'Pane', note: 'A side panel, like this one' },
      { name: 'ContextMenu', note: 'Rows in the right-click menu: right-click a message', on: ['desktop'] },
      { name: 'AgentRow', note: 'A subagent in the list of background tasks' },
      { name: 'Backdrop', note: "A theme's scene behind everything. Not outlined, to leave your theme alone", on: ['desktop', 'mobile'] },
      { name: 'Underlay', note: 'Paints the blank space behind everything. Nothing to outline', on: TERMINAL },
      { name: 'UnderlayList', note: 'Hides or reorders those layers. Nothing to outline', on: TERMINAL },
    ],
  },
]
