export const CHAT = '#ff4fd8'
export const PROMPT = '#22d3ee'
export const PLACE = '#a3e635'

export type Part = { name: string; note: string }

/** What the pane lists: every part the desktop app lets a mod draw, by where it is. */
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
      { name: 'Spinner', note: 'While Claude is working' },
    ],
  },
  {
    title: 'Around the message box',
    color: PROMPT,
    parts: [
      { name: 'AbovePrompt', note: 'A row of your own above the box' },
      { name: 'AbovePromptList', note: "All mods' rows above the box: hide, reorder or wrap them" },
      { name: 'BesidePrompt', note: 'The gutter right of the box, if the window is wide enough' },
      { name: 'BesidePromptList', note: 'Hides or reorders what is in that gutter. Nothing to outline' },
      { name: 'PromptHint', note: 'The hint line under the box' },
      { name: 'SessionMode', note: 'Mode labels under the box' },
      { name: 'CommandRow', note: 'A command in the slash menu: type / to see them' },
      { name: 'AskUserQuestion', note: 'Above a question Claude asks you' },
    ],
  },
  {
    title: 'Elsewhere',
    color: PLACE,
    parts: [
      { name: 'Pane', note: 'A side panel, like this one' },
      { name: 'ContextMenu', note: 'Rows in the right-click menu: right-click a message' },
      { name: 'AgentRow', note: 'A subagent in Background tasks' },
      { name: 'Backdrop', note: "A theme's scene behind everything. Not outlined, to leave your theme alone" },
    ],
  },
]
