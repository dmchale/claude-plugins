import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import { CHAT, GROUPS, PLACE, PROMPT } from './parts'

const PANE = 'hitbox'
const INK = '#000000'
/** A border costs a terminal two lines, so there these get their name beside them. */
const ONE_LINE = ['ToolGroup', 'Spinner', 'ToolProgress', 'TurnDuration', 'InfoNotice']
const isOn = atom({ plugin: 'hitbox', key: 'isOn' } as const, false)

async function turn($: EngineInterface, on: boolean) {
  await update($, isOn, () => on)
  if (on) await $.ui.open({ id: PANE, title: 'Hitboxes' })
  else await $.ui.close({ id: PANE })
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: 'hitbox',
      description: 'Outline and name every part of the app a mod can change, or stop',
    })

    return next(e)
  })

  on('command.run', { command: 'hitbox' }, async $ => {
    const turnOn = !(await read($, isOn))
    await turn($, turnOn)

    return { text: turnOn ? 'Hitboxes on. /hitbox again turns them off.' : 'Hitboxes off.' }
  })

  on(
    'ui.render',
    {
      component: [
        'UserMessage',
        'AssistantMessage',
        'ToolUse',
        'ToolResult',
        'ToolGroup',
        'CommandOutput',
        'Placed',
        'Spinner',
        'ToolProgress',
        'TurnDuration',
        'Welcome',
        'InfoNotice',
      ],
      plugin: '*',
    },
    async ($, e, next) => {
      if (!(await read($, isOn))) return next(e)
      const { Box, Text } = $.ui.resolve(e)
      const tool = e.component === 'ToolUse' || e.component === 'ToolResult' ? ` · ${e.props.tool}` : ''

      if (e.surface === 'terminal' && ONE_LINE.includes(e.component)) {
        return (
          <Box gap={1}>
            <Box flexShrink={0}>
              <Text color={INK} backgroundColor={CHAT}>{` ${e.component} `}</Text>
            </Box>
            {await next(e)}
          </Box>
        )
      }

      return (
        <Box flexDirection="column" gap="xs" borderStyle="round" borderColor={CHAT}>
          <Box>
            <Text size="caption" mono color={INK} backgroundColor={CHAT}>{` ${e.component}${tool} `}</Text>
          </Box>
          {await next(e)}
        </Box>
      )
    },
  )

  on('ui.render', { component: 'CodeBlock' }, async ($, e, next) => {
    // An answer to an open block would hide the code as it streams in.
    if (!e.props.isClosed || !(await read($, isOn))) return next(e)
    const { Box, Text } = $.ui.resolve(e)

    return (
      <Box flexDirection="column" borderStyle="round" borderColor={CHAT}>
        <Box>
          <Text color={INK} backgroundColor={CHAT}>{` CodeBlock${e.props.language && ` · ${e.props.language}`} `}</Text>
        </Box>
        {await next(e)}
      </Box>
    )
  })

  // The permission prompt itself is the engine's: a border would go around our part alone.
  on('ui.render', { component: 'Ask' }, async ($, e, next) => {
    if (!(await read($, isOn))) return next(e)
    const { Box, Text } = $.ui.resolve(e)

    return (
      <Box flexDirection="column">
        <Text color={INK} backgroundColor={PROMPT}>{` Ask · ${e.props.tool} `}</Text>
        {await next(e)}
      </Box>
    )
  })

  on('ui.render', { component: 'Placeholder' }, async ($, e, next) => {
    if (!(await read($, isOn))) return next(e)

    return next({ ...e, props: { ...e.props, text: `[Placeholder] ${e.props.text ?? 'your hint here'}` } })
  })

  on(
    'ui.render',
    { component: ['AbovePromptList', 'AskUserQuestion'] },
    async ($, e, next) => {
      if (!(await read($, isOn))) return next(e)
      const { Box, Text } = $.ui.resolve(e)

      return (
        <Box flexDirection="column" gap="xs" borderStyle="round" borderColor={PROMPT}>
          <Box>
            <Text size="caption" mono color={INK} backgroundColor={PROMPT}>{` ${e.component} `}</Text>
          </Box>
          {await next(e)}
        </Box>
      )
    },
  )

  // One line each: the name goes beside what is there. The desktop app draws no border here.
  on('ui.render', { component: ['PromptHint', 'SessionMode', 'StatusLine'] }, async ($, e, next) => {
    if (!(await read($, isOn))) return next(e)
    const { Box, Text } = $.ui.resolve(e)

    return (
      <Box gap={1}>
        <Text size="caption" mono color={INK} backgroundColor={PROMPT}>{` ${e.component} `}</Text>
        {await next(e)}
      </Box>
    )
  })

  // A row of our own, to show where one goes, and a name on every other mod's.
  on('ui.render', { component: 'AbovePrompt', plugin: '*' }, async ($, e, next) => {
    if (e.props.hasSurvey || !(await read($, isOn))) return next(e)
    const { Box, Text } = $.ui.resolve(e)
    const owner = e.plugin ?? 'hitbox'
    const isTerminal = e.surface === 'terminal'

    if (owner === 'hitbox') {
      return (
        <Box gap={1} {...(isTerminal ? {} : { borderStyle: 'round', borderColor: PROMPT })}>
          <Text size="caption" mono color={INK} backgroundColor={PROMPT}>{' AbovePrompt '}</Text>
          <Text size="caption" dimColor>your row here</Text>
        </Box>
      )
    }

    const row = await next(e)
    // That mod has nothing to show now.
    if (row.type === 'engine') return row

    if (isTerminal) {
      return (
        <Box flexDirection="column">
          <Box>
            <Text color={INK} backgroundColor={PROMPT}>{` AbovePrompt · ${owner} `}</Text>
          </Box>
          {row}
        </Box>
      )
    }

    return (
      <Box flexDirection="column" gap="xs" borderStyle="round" borderColor={PROMPT}>
        <Box>
          <Text size="caption" mono color={INK} backgroundColor={PROMPT}>{` AbovePrompt · ${owner} `}</Text>
        </Box>
        {row}
      </Box>
    )
  })

  on('ui.render', { component: 'BesidePrompt' }, async ($, e, next) => {
    const label = [' BesidePrompt ', ' Beside ', 'Beside', 'BP'].find(one => one.length <= e.props.maxColumns)
    if (label === undefined || !(await read($, isOn))) return next(e)
    const { Text } = $.ui.resolve(e)

    return <Text color={INK} backgroundColor={PROMPT}>{label}</Text>
  })

  // The slash menu takes one line of text, and no border.
  on('ui.render', { component: 'CommandRow' }, async ($, e, next) => {
    if (!(await read($, isOn))) return next(e)
    const { Box, Text } = $.ui.resolve(e)

    return (
      <Box>
        <Text color={INK} backgroundColor={PROMPT}>{' CommandRow '}</Text>
        <Text> </Text>
        {await next(e)}
      </Box>
    )
  })

  on('ui.render', { component: 'AgentRow' }, async ($, e, next) => {
    if (!(await read($, isOn))) return next(e)

    return next({ ...e, props: { ...e.props, label: `[AgentRow] ${e.props.label}` } })
  })

  on('ui.render', { component: 'ContextMenu' }, async ($, e, next) => {
    if (!(await read($, isOn))) return next(e)
    const { Button, Text } = $.ui.resolve(e)

    return (
      <Button key="off" onPress={() => turn($, false)}>
        Hide hitboxes <Text dimColor>{`ContextMenu on ${e.props.row?.component ?? 'an unnamed part'}`}</Text>
      </Button>
    )
  })

  on('ui.render', { component: 'Pane', plugin: '*' }, async ($, e, next) => {
    // Not every drawing says whose pane it is.
    const isOurs = e.requestId === PANE && (e.plugin ?? 'hitbox') === 'hitbox'
    if (!isOurs && !(await read($, isOn))) return next(e)
    const { Box, Button, Text } = $.ui.resolve(e)

    return (
      <Box flexDirection="column" gap="xs" borderStyle="round" borderColor={PLACE}>
        <Box>
          <Text size="caption" mono color={INK} backgroundColor={PLACE}>{` Pane · ${e.plugin ?? e.props.title} `}</Text>
        </Box>
        {isOurs ? (
          <Box flexDirection="column" gap={1} padding={1}>
            <Box>
              {(await read($, isOn)) ? (
                <Button key="toggle" onPress={() => turn($, false)}>Hide hitboxes</Button>
              ) : (
                <Button key="toggle" onPress={() => turn($, true)}>Show hitboxes</Button>
              )}
            </Box>
            {GROUPS.map(group => (
              <Box flexDirection="column">
                <Text weight="semibold">{group.title}</Text>
                {group.parts.filter(part => !part.on || part.on.includes(e.surface)).map(part => (
                  <Box flexDirection="column" gap="xs" paddingTop="sm">
                    <Box>
                      <Text size="caption" mono color={INK} backgroundColor={group.color}>{` ${part.name} `}</Text>
                    </Box>
                    <Text size="footnote" dimColor>{part.note}</Text>
                  </Box>
                ))}
              </Box>
            ))}
            <Text size="footnote" dimColor>
              {e.surface === 'desktop'
                ? "Anything without an outline or a line here, such as the sidebar and the title bar, is out of a mod's reach. Themes can still recolor it."
                : "Anything without a name on it or a line here is out of a mod's reach."}
            </Text>
          </Box>
        ) : (
          await next(e)
        )}
      </Box>
    )
  })
}
