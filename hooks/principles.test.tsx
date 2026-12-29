// What PRINCIPLES.md promises, held by tests. A principle that has no test here is named there as unproven.
import { expect, test as kitTest } from 'claude-code/testing'

import { test } from '../tests/kit'
import type { Board } from '../types'
import { BEHIND, inOrder } from './board'
import { afterClose } from './closed'
import { STATIONS, classify, clean, drawMap, foldRows, setupFrom } from './map'
import { imageSource } from './png'
import { paint, scaleFor } from './raster'
import { parseMap } from './scene'
import { SCALE } from './terminal'

// The tests of cost print their figures. The types a mod is checked against have no console, so the tests name it.
declare const console: { log: (...args: unknown[]) => void }

const PANE = {
  plugin: 'lot-map',
  component: 'Pane',
  requestId: 'lot-map',
  props: { title: 'Map', isFocused: false, bodyColumns: 60, placement: 'dock', scroll: { offset: 0, bodyRows: 40 }, view: {} },
} as const

const PLAIN = setupFrom({})

/** A conversation of one message: a compaction takes and leaves at least one. */
const TALK = [{ role: 'user', text: 'kept', toolUses: [] }]

// prettier-ignore
const DEFAULTS = {"language":"en","coreName":"CLAUDE","memoryServers":["memory"],"memoryCommands":[],"memorySubcommands":[],"memoryPaths":[],"memoryLabels":[],"serverStations":[],"commandStations":[],"hookRecords":false,"hookReasons":false,"guardedHooks":true,"openAtStart":true,"keepClosed":false,"subagentNames":false,"contextCost":false,"contextWindow":"model","theme":"auto","background":"solid","paneBackground":"theme","colors":[],"layout":"you-top","motion":"full","textSize":"footnote","logRows":"16","terminalView":"text","cellShape":2.4,"frameRate":5}

// ---- 1. It watches and changes nothing ------------------------------------------------------------

test('principle 1: every hook hands on the event it was given and returns what came back', async ($, on) => {
  on('clock.now', () => ({ value: 1_000_000 }))
  const got: Record<string, unknown> = {}
  const back: Record<string, object> = {
    'tool.call': { result: { stdout: 'kept' } },
    'prompt.submit': { text: 'kept' },
    'classic.UserPromptSubmit': { additionalContext: ['kept'] },
    'classic.SessionStart': { additionalContext: ['kept'] },
    'skill.prompt': { text: 'kept' },
    'session.compact': { skip: 'kept' },
    'turn.start': { turnId: 'kept' },
    'turn.complete': { text: 'kept' },
  }
  for (const event of Object.keys(back)) on(event as never, ((_: unknown, e: unknown) => ((got[event] = e), back[event])) as never)
  // The settings hooks' check before a tool rides the tool call; what it is handed is the call.
  on('classic.PreToolUse', ((_: unknown, e: unknown) => ((got['classic.PreToolUse'] = e), {})) as never)

  const sent: Record<string, Record<string, unknown>> = {
    'tool.call': { tool: 'Bash', command: 'make', description: 'Build' },
    'prompt.submit': { text: 'hello' },
    'classic.UserPromptSubmit': { prompt: 'hello', permission_mode: 'default' },
    'classic.SessionStart': { source: 'startup' },
    'skill.prompt': { skill: 'pdf', text: 'body' },
    'session.compact': { trigger: 'manual', messages: TALK },
    'turn.start': { text: 'hello', turnId: 't1' },
    'turn.complete': { answer: 'done', durationMs: 1, isAborted: false, turnId: 't1', reason: 'end' },
  }
  const fire: Record<string, (e: never) => Promise<unknown>> = {
    'tool.call': e => $.tool.call(e),
    'prompt.submit': e => $.prompt.submit(e),
    'classic.UserPromptSubmit': e => $.classic.UserPromptSubmit(e),
    'classic.SessionStart': e => $.classic.SessionStart(e),
    'skill.prompt': e => $.skill.prompt(e),
    'session.compact': e => $.session.compact(e),
    'turn.start': e => $.turn.start(e),
    'turn.complete': e => $.turn.complete(e),
  }

  for (const event of Object.keys(back)) {
    const returned = await fire[event]?.(sent[event] as never)
    expect([event, got[event]]).toEqual([event, expect.objectContaining(sent[event] ?? {})])
    expect([event, returned]).toEqual([event, expect.objectContaining(back[event] ?? {})])
  }
  expect(got['classic.PreToolUse']).toEqual(expect.objectContaining({ tool: 'Bash', command: 'make' }))
})

test('principle 1: a refusal comes back as it was written, from a plugin beneath or from a settings hook', async ($, on) => {
  on('clock.now', () => ({ value: 1_000_000 }))
  let refuses: 'plugin' | 'settings' = 'plugin'
  on('tool.call', () => (refuses === 'plugin' ? { deny: 'kept as written' } : { result: {} }))
  on('classic.PreToolUse', () => (refuses === 'settings' ? { deny: 'kept as written' } : {}))

  expect((await $.tool.call({ tool: 'Bash', command: 'make' })).deny).toBe('kept as written')
  refuses = 'settings'
  expect(await $.tool.call({ tool: 'Bash', command: 'make' })).toEqual(expect.objectContaining({ isError: true, text: 'kept as written' }))
})

// ---- 2. A label holds a name, never content ---------------------------------------------------------

const MARK = 'PRIVATE7Q'

/** Every field a call may carry, with the mark wherever content goes. A path keeps its last two parts and an address its host, so the mark sits before them. */
const loaded = (more: Record<string, unknown> = {}): Record<string, unknown> => ({
  command: `curl -H "token: ${MARK}" https://a.b/${MARK}`,
  file_path: `/Users/${MARK}/work/src/main.py`,
  path: `/Users/${MARK}/work/src`,
  notebook_path: `/Users/${MARK}/work/src/book.ipynb`,
  url: `https://user:${MARK}@a.b/${MARK}?q=${MARK}#${MARK}`,
  pattern: MARK,
  query: MARK,
  content: MARK,
  old_string: MARK,
  new_string: MARK,
  prompt: MARK,
  text: MARK,
  message: MARK,
  subject: MARK,
  plan: MARK,
  body: MARK,
  title: MARK,
  questions: [{ question: MARK }],
  files: [`/Users/${MARK}/a.txt`],
  script: MARK,
  args: MARK,
  uri: `file:///Users/${MARK}/notes.md`,
  server: MARK,
  ...more,
})

// The labels that are words the model wrote for the row: a command's, a monitor's and a subagent's short description.
// README and PRIVACY.md say so. Everything else is a name.
const WRITTEN_FOR_THE_ROW = new Set(['Bash', 'PowerShell', 'Monitor', 'Agent'])

const TOOLS = [
  'Bash', 'PowerShell', 'Read', 'Write', 'Edit', 'NotebookEdit', 'Grep', 'Glob', 'WebFetch', 'WebSearch', 'Artifact', 'ArtifactComments', 'ArtifactData',
  'SendToProject', 'SendToProjectContext', 'Agent', 'Monitor', 'Workflow', 'SendMessage', 'TaskStop', 'ListAgents', 'CronCreate', 'CronDelete', 'CronList',
  'ScheduleWakeup', 'RemoteTrigger', 'Skill', 'ToolSearch', 'ListSkills', 'SearchSkills', 'SuggestSkills', 'ListPlugins', 'SearchPlugins', 'SuggestPluginInstall',
  'AskUserQuestion', 'SendUserFile', 'TaskCreate', 'TaskUpdate', 'TaskList', 'TaskGet', 'TodoWrite', 'EnterPlanMode', 'ExitPlanMode', 'PushNotification',
  'ReportFindings', 'EnterWorktree', 'ExitWorktree', 'SendUserMessage', 'FetchInboxMessage', 'SendFeedback', 'ProposeGoal', 'propose_skills',
  'WrapUp', 'ShowOnboardingRolePicker', 'OfferChromeSetup', 'ReadWidgetContext', 'EndConversation', 'SubagentHandback', 'SendFile', 'Poll', 'Yield',
  'ReadNotifications', 'ListConnectors', 'SearchMcpRegistry', 'SuggestConnectors', 'WaitForMcpServers', 'Projects', 'ClaudeDesign', 'DesignSync',
  'ShareOnboardingGuide', 'PublishPlugin', 'ListMcpResourcesTool', 'ReadMcpResourceTool', 'ReadMcpResourceDirTool', 'LSP', 'REPL', 'AppifactRepl',
  'SomeToolOfTomorrow', 'mcp__memory__search', 'mcp__Claude_Browser__navigate', 'mcp__claude-in-chrome__navigate',
  'mcp__remote-devices__Claude_Browser__navigate', 'mcp__terminal__run_in_terminal', 'mcp__visualize__show_widget', 'mcp__ccd_turn__update_plan',
  'mcp__plugin-authoring__scan_secrets', 'mcp__some_server__some_tool',
]

const inputFor = (tool: string): Record<string, unknown> =>
  loaded({ description: WRITTEN_FOR_THE_ROW.has(tool) ? 'Fetch the page' : MARK, skill: tool === 'Skill' ? 'pdf' : MARK, id: `${MARK} and more words than an id has` })

test('principle 2: no tool puts content on its label, whatever its input carries', () => {
  for (const tool of TOOLS) expect(`${tool}: ${classify(tool, inputFor(tool), PLAIN).label}`).not.toContain(MARK)
})

test('principle 2: a shell line with no description is named by its command, wherever the content stands in it', () => {
  // The model may leave the description out. Then the label is the first command's name, and no value, text or address.
  const LINES: Record<'Bash' | 'PowerShell', string[]> = {
    Bash: [
      `curl -H "token: ${MARK}" https://a.b/${MARK}`, `TOKEN=${MARK} ./deploy.sh`, `TOKEN[0]=${MARK} ./deploy.sh`, `<<<"${MARK}" gh auth login --with-token`,
      `2>/tmp/${MARK} make`, `>${MARK} echo done`, `export TOKEN=${MARK}; make`, `env TOKEN=${MARK} make`, `${MARK}=1 make`, `echo ${MARK} | gh auth login`,
      `TOKEN="${MARK}"`, `: ${MARK}`, `[ "$X" = "${MARK}" ] && make`, `case ${MARK} in ${MARK}) make ;; esac`, `arr=(${MARK} ${MARK}); make`,
    ],
    PowerShell: [
      `$token = "${MARK}"; Invoke-RestMethod https://a.b`, `$env:KEY="${MARK}"; python app.py`, `$h = @{Authorization="Bearer ${MARK}"}; irm https://a.b`,
      `$body = '{"password":"${MARK}"}'; irm https://a.b`, `$x += "${MARK}"`, `"${MARK}" | Set-Content key.txt`, `[Environment]::SetEnvironmentVariable("K", "${MARK}")`,
      `$token="${MARK}"`, `@{a="${MARK}"}`, `Invoke-RestMethod https://a.b -Headers @{Authorization="${MARK}"}`, `$r = irm "https://a.b/${MARK}"`,
    ],
  }
  for (const tool of ['Bash', 'PowerShell'] as const) {
    for (const command of LINES[tool]) expect(`${tool}: ${classify(tool, { command }, PLAIN).label}`).not.toContain(MARK)
  }
})

// Eighty-seven calls through the mod: up to 3.8 s on a slow CI runner, against a default of 5 s.
test('principle 2: nothing a session carries reaches what the mod keeps or draws', { timeoutMs: 30_000 }, async ($, on) => {
  on('clock.now', () => ({ value: 1_000_000 }))
  const kept: unknown[] = []
  for (const write of ['state.set', 'store.set']) on(write as never, ((_: unknown, e: unknown, next: (e: unknown) => unknown) => (kept.push(e), next(e))) as never)
  on('tool.call', () => ({ result: { stdout: MARK, content: MARK } }) as never)
  on('classic.PreToolUse', () => ({ deny: `refused because of ${MARK}` }))
  on('classic.UserPromptSubmit', () => ({ additionalContext: [`[#12 note] ${MARK}`] }))
  on('classic.SessionStart', () => ({ additionalContext: [MARK] }))
  on('turn.start', (_, e) => ({ turnId: e.turnId }) as never)
  on('prompt.submit', (_, e) => ({ text: e.text }) as never)

  await $.turn.start({ text: MARK, turnId: 't1' } as never)
  await $.prompt.submit({ text: MARK } as never)
  await $.classic.UserPromptSubmit({ prompt: MARK, permission_mode: 'default' } as never)
  await $.classic.SessionStart({ source: 'startup' } as never)
  for (const tool of TOOLS) await $.tool.call({ tool, ...inputFor(tool) } as never)

  // Everything the mod wrote to the session's state and to its store, in every version it passed through.
  const written = JSON.stringify(kept)
  expect(written).toContain('src/main.py')
  expect(written).not.toContain(MARK)
  const labels = kept.flatMap(e => ((e as { value?: { value?: Board } }).value?.value?.entries ?? []).map(x => x.label))
  expect(labels.length).toBeGreaterThan(TOOLS.length)
  for (const label of labels) expect(label.length).toBeLessThanOrEqual(120)

  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: new RegExp(MARK) })).toBeUndefined()
  await ui.unmount()
})

test('principle 2: of what the context holds, asked for with contextWindow compaction, only the window\'s size is kept or drawn', { options: { contextWindow: 'compaction' } }, async ($, on) => {
  on('clock.now', () => ({ value: 1_000_000 }))
  const kept: unknown[] = []
  for (const write of ['state.set', 'store.set']) on(write as never, ((_: unknown, e: unknown, next: (e: unknown) => unknown) => (kept.push(e), next(e))) as never)
  // The breakdown as /context gives it: it names memory files, MCP tools, agents and skills. Each name carries the mark.
  const named = (name: string) => ({ name: `${MARK} ${name}`, path: `/home/someone/${MARK}/${name}`, serverName: `${MARK} server`, agentType: `${MARK} agent`, source: MARK, tokens: 1200 })
  const breakdown = {
    categories: [{ name: `${MARK} category`, kind: 'used', tokens: 450_000, color: MARK }],
    totalTokens: 450_000,
    maxTokens: 600_000,
    rawMaxTokens: 600_000,
    autocompactSource: MARK,
    percentage: 75,
    gridRows: [[{ categoryName: MARK, color: MARK }]],
    model: `${MARK} model`,
    memoryFiles: [named('CLAUDE.md')],
    mcpTools: [named('search')],
    agents: [named('reviewer')],
    slashCommands: { totalCommands: 3, includedCommands: 3, tokens: 100, commands: [named('deploy')] },
    skills: { totalSkills: 2, includedSkills: 2, tokens: 100, skillFrontmatter: [named('pdf')] },
    isAutoCompactEnabled: true,
    apiUsage: null,
  }
  let asked = 0
  on('session.usage', (_, args) => {
    const detailed = (args as { breakdown?: string } | undefined)?.breakdown !== undefined
    if (detailed) asked++
    const context = { window: 1_000_000, percent: 45, tokens: 450_000 }
    return { value: { startedAt: 0, context: detailed ? { ...context, breakdown } : context } } as never
  })
  on('turn.step', async function* (_, e) {
    return { turnId: e.turnId, index: e.index, answer: '', toolUses: [] } as never
  })
  for await (const _ of $.turn.step({ turnId: 't1', index: 0, model: 'claude-opus-5-5', messageCount: 1 } as never)) void _

  // The answer was asked for and used: the ring stands at 450k of 600k.
  expect(asked).toBe(1)
  const written = JSON.stringify(kept)
  expect(written).toContain('claude-opus-5-5')
  expect(written).not.toContain(MARK)
  for (const surface of ['desktop', 'terminal'] as const) {
    const ui = await $.ui.mount({ ...PANE, surface })
    if (surface === 'desktop') {
      const source = String((await ui.find({ type: 'Svg' }))?.props.source)
      expect(source).toContain('>75%<')
      expect(source).not.toContain(MARK)
    }
    expect(await ui.find({ type: 'Text', text: new RegExp(MARK) })).toBeUndefined()
    await ui.unmount()
  }
})

// ---- 3. It costs next to nothing --------------------------------------------------------------------

// Each budget is many times what was measured (PRINCIPLES.md has the figures and the machine), so that a slow
// runner passes and only a change of kind fails: a scan that grew with the session, a drawing that doubled.
const now = (): number => performance.now()
const timed = (times: number, work: (i: number) => void): number => {
  for (let i = 0; i < Math.min(200, times); i++) work(i)
  const started = now()
  for (let i = 0; i < times; i++) work(i)
  return (now() - started) / times
}

// Many times the measured figures, as the other budgets are: 1 ms to read a drawing, 20 ms for a frame at work.
// A frame had 100 ms until Claude Code 2.1.339, which runs this code several times slower than 2.1.337 did: 11.7 ms a
// frame became 78.0 ms on an Apple M1 Pro, and a CI runner took 114 to 197 ms on the days it was read (2026-12-20).
const READING_BUDGET_MS = 20
const FRAME_BUDGET_MS = 400

const ORDINARY: [string, Record<string, unknown>][] = [
  ['Bash', { command: 'cd /a/b && sudo env X=1 git -C dir push origin main | tee out.log; find . -name "*.ts" -exec grep -l foo {} +', description: 'Push' }],
  ['Bash', { command: 'git status', description: 'Status' }],
  ['Read', { file_path: '/Users/a/work/src/main.py' }],
  ['Edit', { file_path: '/Users/a/work/src/main.py', old_string: 'a'.repeat(2000), new_string: 'b'.repeat(2000) }],
  ['WebFetch', { url: 'https://user:pw@a.b.example.com:8080/x/y?q=1#z' }],
  ['mcp__memory__search', { query: 'x' }],
  ['TaskCreate', { subject: 's' }],
]

const busy = (): Board => {
  const entries = Array.from({ length: 80 }, (_, i) => ({
    id: `e${i}`,
    station: STATIONS[i % STATIONS.length]?.id ?? 'shell',
    label: `call ${i} with a label of ordinary length`,
    from: i % 7 === 0 ? ('agents' as const) : ('core' as const),
    startedAt: 1_000_000 + i * 400,
    ...(i > 74 ? {} : { endedAt: 1_000_200 + i * 400 }),
    status: i > 74 ? ('run' as const) : i % 13 === 0 ? ('err' as const) : ('ok' as const),
    ...(i % 7 === 0 ? { agentId: `a${i % 3}` } : {}),
  }))
  return { entries, counts: Object.fromEntries(STATIONS.map(x => [x.id, 400])), context: 61, model: 'claude-opus-5-5', step: 4, agents: ['a0', 'a1', 'a2'], faults: { web: 2 }, pushed: 5 }
}

test('principle 3: naming a call, drawing the map and folding the rows each stay within their budget', () => {
  const naming = timed(3000, i => { const [tool, input] = ORDINARY[i % ORDINARY.length] ?? ['Read', {}]; classify(tool, input, PLAIN) })
  const board = busy()
  const drawing = timed(400, i => { drawMap(board, 1_033_000 + i * 16, PLAIN) })
  const folding = timed(3000, () => { foldRows(board.entries) })
  // A script of 20,000 characters written into the command line: the longest thing the mod ever reads.
  const script = `cat > /tmp/f.py <<'EOF'\n${'print("a line of code")\n'.repeat(800)}EOF`
  const long = timed(10, () => { classify('Bash', { command: script }, PLAIN) })
  console.log(`COST naming ${(naming * 1000).toFixed(1)}us | drawing ${(drawing * 1000).toFixed(1)}us | folding ${(folding * 1000).toFixed(1)}us | a ${Math.round(script.length / 1000)}k script ${long.toFixed(1)}ms`)
  expect(naming).toBeLessThan(0.5)
  expect(drawing).toBeLessThan(2)
  expect(folding).toBeLessThan(0.2)
  expect(long).toBeLessThan(20)
})

// The budget is the one the test checks; this is only room for a slow CI runner, where the whole test has taken 4 s.
test('principle 3: a tool call through the mod stays within its budget, and the two hundredth costs what the first did', { timeoutMs: 30_000 }, async ($, on) => {
  let clock = 1_000_000
  on('clock.now', () => ({ value: clock++ }))
  on('tool.call', () => ({ result: {} }))
  const call = async (i: number): Promise<number> => {
    const started = now()
    await $.tool.call({ tool: i % 2 === 0 ? 'Read' : 'Bash', file_path: `/a/b/${i}.py`, command: 'git status', description: 'Status' } as never)
    return now() - started
  }
  const median = (times: number[]): number => [...times].sort((a, b) => a - b)[Math.floor(times.length / 2)] ?? 0
  for (let i = 0; i < 50; i++) await call(i)
  const early: number[] = []
  for (let i = 0; i < 100; i++) early.push(await call(i))
  for (let i = 0; i < 200; i++) await call(i)
  const late: number[] = []
  for (let i = 0; i < 100; i++) late.push(await call(i))
  console.log(`COST a tool call through the mod and the test kit: median ${median(early).toFixed(2)}ms, after 300 more ${median(late).toFixed(2)}ms`)
  expect(median(early)).toBeLessThan(15)
  expect(median(late)).toBeLessThan(median(early) * 3 + 1)
})

// ---- 4. A fault on the map never reaches the work ---------------------------------------------------

// A slow reading is a fault too: the mod names a call before the call runs, so the call waits for the naming.
test('principle 4: a line nested as deep as it can be holds its call no longer than any other', { timeoutMs: 60_000 }, async ($, on) => {
  let ranAt = 0
  on('clock.now', () => ({ value: 1_000_000 }))
  on('tool.call', () => {
    ranAt = now()
    return { result: {} }
  })
  // An ordinary call first: the first call through the mod in a test also pays for starting it.
  await $.tool.call({ tool: 'Bash', command: 'ls', description: 'List' } as never)
  const waited: number[] = []
  for (const command of [`${'find . -exec '.repeat(19)}ls`, `${'find . -exec '.repeat(600)}ls`, `${'sh -c "sh -c \\"sh -c ls\\""; '.repeat(250)}`, 'cat <<A '.repeat(1000), 'cat <<A '.repeat(6000)]) {
    const started = now()
    await $.tool.call({ tool: 'Bash', command, description: 'Find' } as never)
    waited.push(ranAt - started)
  }
  console.log(`COST before a nested line's call runs: ${waited.map(ms => `${ms.toFixed(1)}ms`).join(', ')}`)
  // The first of these took ten seconds before the tool beneath ran, and the last, 48,000 characters of here-document
  // marks, six. The budget is many times what they take now.
  for (const ms of waited) expect(ms).toBeLessThan(500)
})

// It paints some ninety frames, 1.7 s on the machine PRINCIPLES.md names and once 5.06 s on a CI runner, past the test
// kit's 5 s: the time allowed is for the whole test, and the budgets below still hold each frame.
test('principle 3: a frame of the terminal picture stays within its budget, at rest and with the map at work', { timeoutMs: 30_000 }, () => {
  // What `terminalView: picture` does: the drawing is read once when the board changes, and then each frame is
  // painted and packed into a PNG, up to five times a second while something moves.
  const at = 1_033_000
  const figures: string[] = []
  for (const [name, board] of [['at rest', { entries: [], counts: {} } as Board], ['at work', busy()]] as const) {
    const svg = drawMap(board, at, PLAIN)
    const reading = timed(15, () => { parseMap(svg) })
    const scene = parseMap(svg)
    const scale = scaleFor(scene, SCALE)
    const painting = timed(15, i => { paint(scene, i * 200, scale) })
    const frame = timed(15, i => { imageSource(paint(scene, i * 200, scale)) })
    const size = paint(scene, 0, scale)
    figures.push(`${name}: reading the drawing ${reading.toFixed(2)}ms | painting ${painting.toFixed(2)}ms | painted and packed ${frame.toFixed(2)}ms (${size.width}x${size.height})`)
    expect(reading).toBeLessThan(READING_BUDGET_MS)
    expect(frame).toBeLessThan(FRAME_BUDGET_MS)
  }
  console.log(`COST a picture frame, ${figures.join(' ; ')}`)
})

test('principle 4: with the engine refusing every call the mod makes, each event still goes through', async ($, on) => {
  for (const call of ['state.get', 'state.set', 'store.get', 'store.set', 'clock.now', 'session.usage'] as const) on(call as never, (() => { throw new Error('broken') }) as never)
  on('tool.call', () => ({ result: { ok: true } }))
  on('prompt.submit', (_, e) => ({ text: e.text }) as never)
  on('classic.UserPromptSubmit', () => ({ additionalContext: ['x'] }))
  on('classic.SessionStart', () => ({ additionalContext: ['x'] }))
  on('skill.prompt', (_, e) => ({ text: e.text }) as never)
  on('session.compact', () => ({ skip: 'kept' }) as never)
  on('turn.start', (_, e) => ({ turnId: e.turnId }) as never)
  on('turn.complete', () => ({ text: 'kept' }))

  expect((await $.tool.call({ tool: 'Read', file_path: '/a' })).result).toEqual({ ok: true })
  expect(await $.prompt.submit({ text: 'hello' } as never)).toEqual(expect.objectContaining({ text: 'hello' }))
  expect((await $.classic.UserPromptSubmit({ prompt: 'x', permission_mode: 'default' } as never)).additionalContext).toEqual(['x'])
  expect((await $.classic.SessionStart({ source: 'startup' } as never)).additionalContext).toEqual(['x'])
  expect(await $.skill.prompt({ skill: 'pdf', text: 'body' } as never)).toEqual(expect.objectContaining({ text: 'body' }))
  expect(await $.session.compact({ trigger: 'manual', messages: TALK } as never)).toEqual(expect.objectContaining({ skip: 'kept' }))
  expect(await $.turn.start({ text: 'hello', turnId: 't1' } as never)).toEqual(expect.objectContaining({ turnId: 't1' }))
  expect(await $.turn.complete({ answer: '', durationMs: 1, isAborted: false, turnId: 't1', reason: 'end' } as never)).toEqual(expect.objectContaining({ text: 'kept' }))
})

// The kit's own `test`: it measures when an event comes back, so nothing here waits for the map. The kit lets a hook that
// never answers go after ten seconds, so an event that waited for the map would come back after ten or more.
kitTest('principle 4: with the engine never answering the map, each event goes through as fast as ever', { timeoutMs: 25_000 }, async ($, on) => {
  for (const call of ['state.get', 'state.set', 'store.get', 'store.set', 'store.keys', 'clock.now', 'session.usage', 'session.surfaces', 'command.register', 'ui.open'] as const) on(call as never, (() => new Promise(() => {})) as never)
  let ranAt = 0
  on('tool.call', () => {
    ranAt = now()
    return { result: { ok: true } }
  })
  on('classic.PreToolUse', () => ({}))
  on('prompt.submit', (_, e) => ({ text: e.text }) as never)
  on('classic.UserPromptSubmit', () => ({ additionalContext: ['x'] }))
  on('classic.SessionStart', () => ({ additionalContext: ['x'] }))
  on('skill.prompt', (_, e) => ({ text: e.text }) as never)
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.compact', () => ({ skip: 'kept' }) as never)
  on('turn.start', (_, e) => ({ turnId: e.turnId }) as never)
  on('turn.step', async function* (_, e) {
    return { turnId: e.turnId, index: e.index, answer: 'kept', toolUses: [] } as never
  })
  on('turn.complete', () => ({ text: 'kept' }))

  const events: Record<string, () => Promise<unknown>> = {
    'session.start': () => $.session.start({ cwd: '/w', surface: 'desktop', isInteractive: true }),
    'classic.SessionStart': () => $.classic.SessionStart({ source: 'startup' } as never),
    'prompt.submit': () => $.prompt.submit({ text: 'hello' } as never),
    'classic.UserPromptSubmit': () => $.classic.UserPromptSubmit({ prompt: 'x', permission_mode: 'default' } as never),
    'turn.start': () => $.turn.start({ text: 'hello', turnId: 't1' } as never),
    'turn.step': async () => {
      for await (const _ of $.turn.step({ turnId: 't1', index: 0, model: 'claude-opus-5-5', messageCount: 1 } as never)) void _
    },
    'tool.call': () => $.tool.call({ tool: 'Read', file_path: '/a' }),
    'skill.prompt': () => $.skill.prompt({ skill: 'pdf', text: 'body' } as never),
    'session.compact': () => $.session.compact({ trigger: 'manual', messages: TALK } as never),
    'turn.complete': () => $.turn.complete({ answer: '', durationMs: 1, isAborted: false, turnId: 't1', reason: 'end' } as never),
  }
  // The first event also pays for loading the mod.
  await $.prompt.submit({ text: 'first' } as never)
  const took: Record<string, number> = {}
  let calledAt = 0
  for (const [name, event] of Object.entries(events)) {
    calledAt = now()
    await event()
    took[name] = now() - calledAt
    if (name === 'tool.call') took['before the tool ran'] = ranAt - calledAt
  }
  // Twice more, once the map's work has begun to pile up.
  for (const again of [1, 2]) {
    calledAt = now()
    await $.tool.call({ tool: 'Read', file_path: '/a' })
    took[`tool.call again, ${again}`] = now() - calledAt
  }
  expect(Object.entries(took).filter(([, ms]) => ms > 2_000).map(([name, ms]) => `${name}: ${Math.round(ms)} ms`)).toEqual([])
})

test('principle 4: the map\'s work is done in the order it was asked for, and a piece that never ends does not stop the rest for good', async () => {
  const breath = async (): Promise<void> => {
    for (let i = 0; i < 2000; i++) await Promise.resolve()
  }
  // One at a time, in order, however long each takes; a piece that fails answers with nothing and holds nobody.
  const later = inOrder()
  const done: string[] = []
  let going = 0
  let most = 0
  const piece = (name: string, trips: number) => async (): Promise<string> => {
    most = Math.max(most, ++going)
    for (let i = 0; i < trips; i++) await Promise.resolve()
    going--
    done.push(name)
    return name
  }
  const answers = [later(piece('slow', 200)), later(piece('quick', 0)), later(async () => { throw new Error('refused') }), later(piece('last', 5))]
  // Nothing has started in the caller's own step: the event goes on first.
  expect(going).toBe(0)
  expect(await Promise.all(answers)).toEqual(['slow', 'quick', undefined, 'last'])
  expect(done).toEqual(['slow', 'quick', 'last'])
  expect(most).toBe(1)

  // One that never answers holds those behind it until BEHIND of them wait, and then they go on, in order.
  let letGo = (): void => {}
  const stuck = later(() => new Promise<string>(answer => { letGo = () => answer('late') }))
  const after: number[] = []
  for (let i = 0; i < BEHIND; i++) void later(async () => after.push(i))
  await breath()
  expect(after).toEqual([])
  void later(async () => after.push(BEHIND))
  await breath()
  expect(after).toEqual(Array.from({ length: BEHIND + 1 }, (_, i) => i))
  // Its answer coming late is still its own, and the work goes on one piece at a time.
  letGo()
  expect(await stuck).toBe('late')
  most = 0
  await Promise.all([later(piece('a', 50)), later(piece('b', 0)), later(piece('c', 5))])
  expect(done.slice(-3)).toEqual(['a', 'b', 'c'])
  expect(most).toBe(1)
})

test('principle 4: with keepClosed and the engine refusing every call the mod makes, a pane closed by hand still closes', async () => {
  // The kit raises no close by a person, so the hook's function is driven directly, with an engine whose every call
  // throws at once or rejects, and with one whose calls never answer.
  const refusing = (how: 'throw' | 'reject' | 'hang'): never => {
    const call = (): unknown => {
      if (how === 'throw') throw new Error('refused')
      return how === 'reject' ? Promise.reject(new Error('refused')) : new Promise(() => {})
    }
    return new Proxy({}, { get: () => new Proxy({}, { get: () => call }) }) as never
  }
  for (const how of ['throw', 'reject', 'hang'] as const) {
    for (const kind of ['person', 'plugin', 'unload'] as const) {
      const e = { id: 'lot-map', origin: { kind } }
      const passed: unknown[] = []
      const answer = await afterClose(refusing(how), e, async given => {
        passed.push(given)
        return { closed: true }
      }, 'off')
      expect(passed).toEqual([e])
      expect(answer).toEqual({ closed: true })
    }
  }
})

test('principle 4: a result that could fail when read never reaches the mod: the engine hands a hook plain data alone', async ($, on) => {
  // The tool.call hook reads the result after the tool has answered, to tell a background task. A result whose
  // fields throw when read would make that reading fail; the engine refuses such a result before any hook sees it.
  const unreadable = new Proxy({}, { get: () => { throw new Error('unreadable') } })
  on('tool.call', () => ({ result: unreadable }) as never)
  let refusal = ''
  try {
    await $.tool.call({ tool: 'Read', file_path: '/a/b/kept.py' })
  } catch (failure) {
    refusal = String(failure)
  }
  expect(refusal).toContain('not plain data')
})

// ---- 5. A calm map ----------------------------------------------------------------------------------

test('principle 5: ten stations, a label of at most 120 characters, and a drawing that does not grow with the session', () => {
  expect(STATIONS.length).toBe(10)
  expect(clean('x'.repeat(500)).length).toBe(120)
  for (const tool of TOOLS) expect(clean(classify(tool, loaded({ description: 'd'.repeat(500), skill: 's'.repeat(500) }), PLAIN).label).length).toBeLessThanOrEqual(120)

  const session = (calls: number): Board => {
    const entries = Array.from({ length: calls }, (_, i) => {
      const station = STATIONS[i % STATIONS.length]?.id ?? 'shell'
      return { id: `e${i}`, station, label: `call ${i}`, from: 'core' as const, startedAt: 1000 + i * 10, endedAt: 1005 + i * 10, status: 'ok' as const }
    })
    return { entries: entries.slice(-80), counts: Object.fromEntries(STATIONS.map(s => [s.id, calls])) }
  }
  const elements = (svg: string): number => svg.split('<').length - 1
  const far = 10_000_000
  // Past the first eighty calls the drawing has what it will ever have: more work adds to the counts, not to the picture.
  expect(elements(drawMap(session(5000), far, PLAIN))).toBe(elements(drawMap(session(80), far, PLAIN)))
  expect(foldRows(session(5000).entries).length).toBeLessThanOrEqual(80)
})

// ---- 6. It works with nothing set -------------------------------------------------------------------

test('principle 6: every option left unset behaves as its documented default', () => {
  // The defaults as `.claude-plugin/plugin.json` documents them. A test cannot read that file, so `scripts/check-surface.mjs` holds this list to it.
  const defaults = DEFAULTS
  const plain = (v: unknown): string => JSON.stringify(v, (_, x: unknown) => (x instanceof Set || x instanceof Map ? [...x] : x))
  // The one default the code does not repeat is the list the manifest fills: the memory server every install may have.
  expect(plain(setupFrom(defaults))).toBe(plain(setupFrom({ memoryServers: ['memory'] })))
})

test('principle 6: with no options set, the engine hands the mod its documented defaults', async ($, on) => {
  on('clock.now', () => ({ value: 1_000_000 }))
  on('tool.call', () => ({ result: {} }))
  await $.tool.call({ tool: 'mcp__memory__search', query: 'x' } as never)

  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect((await ui.find({ type: 'Text', text: /search/ }))?.text).toContain('Memory')
  await ui.unmount()
})
