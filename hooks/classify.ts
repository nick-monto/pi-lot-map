// Which station an action belongs to and what to call it: a name, never content.
// Nothing here touches the engine.
import type { StationId } from '../types'
import { hostOf, isMemoryPath, lastTwo, str } from './label'
import type { Setup } from './setup'
import { classifyShell } from './shell'

// Handed on under their old address, for what read them from here.
export { clean, cut, firstLine, formatMs, formatTokens, memoryIds, shortModel } from './label'

export type Classified = { station: StationId; label: string }

export function classify(tool: string, input: Record<string, unknown>, setup: Setup): Classified {
  const { t } = setup
  switch (tool) {
    case 'Read':
    case 'Write':
    case 'Edit':
    case 'NotebookEdit': {
      const path = str(input.file_path) || str(input.notebook_path)
      return { station: isMemoryPath(path, setup) ? 'memory' : 'files', label: lastTwo(path) || tool }
    }
    case 'Grep':
    case 'Glob':
    // Code intelligence from a language server.
    case 'LSP':
      return { station: 'files', label: tool }
    case 'Bash':
      return classifyShell(str(input.command), str(input.description), setup)
    case 'PowerShell':
      return classifyShell(str(input.command), str(input.description), setup, true)
    case 'WebFetch':
      return { station: 'web', label: hostOf(str(input.url)) }
    case 'WebSearch':
      return { station: 'web', label: t.webSearch }
    case 'Artifact':
      return { station: 'web', label: t.artifact }
    // Work kept on claude.ai: an artifact's comments and data, a Claude Project, a design, a shared guide, a published plugin.
    case 'ArtifactComments':
    case 'ArtifactData':
    case 'SendToProject':
    case 'SendToProjectContext':
    case 'Projects':
    case 'ClaudeDesign':
    case 'DesignSync':
    case 'ShareOnboardingGuide':
    case 'PublishPlugin':
      return { station: 'web', label: tool }
    // An MCP server's resources: Memory when the server is one of the person's memory servers, the station the person
    // gave it in `serverStations`, else as any MCP call.
    // The server's name decides the station; the label is the tool's name, never the resource's address.
    case 'ListMcpResourcesTool':
    case 'ReadMcpResourceTool':
    case 'ReadMcpResourceDirTool':
      return { station: setup.memoryServers.has(str(input.server)) ? 'memory' : (setup.serverStations.get(str(input.server)) ?? 'web'), label: tool }
    case 'Agent':
      return { station: 'agents', label: str(input.description) || t.subagent }
    case 'Monitor':
      // Named as a shell command is: by its description, or else by its command's name if that is known, or the word
      // `shell`. The station stays Shell's.
      return { station: 'shell', label: str(input.description) || classifyShell(str(input.command), '', setup).label }
    case 'Workflow':
      return { station: 'agents', label: t.workflow }
    case 'SendMessage':
    case 'TaskStop':
    case 'ListAgents':
    // Work that runs later, apart from the turn: schedules and routines.
    case 'CronCreate':
    case 'CronDelete':
    case 'CronList':
    case 'ScheduleWakeup':
    case 'RemoteTrigger':
    // A subagent handing its work back, files sent to another session, waiting on background work and what it reported.
    case 'SubagentHandback':
    case 'SendFile':
    case 'Poll':
    case 'Yield':
    case 'ReadNotifications':
      return { station: 'agents', label: tool }
    case 'Skill':
      return { station: 'skills', label: str(input.skill) || t.skill }
    case 'ToolSearch':
      return { station: 'skills', label: t.loadingTools }
    // The skill and plugin catalogue.
    case 'ListSkills':
    case 'SearchSkills':
    case 'SuggestSkills':
    case 'ListPlugins':
    case 'SearchPlugins':
    case 'SuggestPluginInstall':
    // The connector catalogue, and waiting for MCP tools to load, as a tool search loads them.
    case 'ListConnectors':
    case 'SearchMcpRegistry':
    case 'SuggestConnectors':
    case 'WaitForMcpServers':
      return { station: 'skills', label: tool }
    case 'AskUserQuestion':
      return { station: 'you', label: t.questionForYou }
    case 'SendUserFile':
      return { station: 'you', label: t.fileForYou }
    // What is shown to or asked of the person: the task list, the plan, a notification, review findings.
    // The name alone: a task's subject and description are content.
    case 'TaskCreate':
    case 'TaskUpdate':
    case 'TaskList':
    case 'TaskGet':
    case 'TodoWrite':
    case 'EnterPlanMode':
    case 'ExitPlanMode':
    case 'PushNotification':
    case 'ReportFindings':
    // A message to the person or one from them, a goal or skills for them to approve, a next step offered, a card
    // they are shown, the end of the conversation.
    case 'SendUserMessage':
    case 'FetchInboxMessage':
    case 'SendFeedback':
    case 'ProposeGoal':
    case 'propose_skills':
    case 'WrapUp':
    case 'ShowOnboardingRolePicker':
    case 'OfferChromeSetup':
    case 'ReadWidgetContext':
    case 'EndConversation':
      return { station: 'you', label: tool }
  }
  const mcp = /^mcp__([^_].*?)__(.+)$/.exec(tool)
  if (mcp === null) return { station: 'shell', label: tool }
  const [, server = '', name = ''] = mcp
  if (setup.memoryServers.has(server)) {
    // A number, or a short identifier: a longer string under `id` could be anything.
    const id = typeof input.id === 'number' || (typeof input.id === 'string' && /^[\w-]{1,24}$/.test(input.id)) ? ` #${input.id}` : ''
    return { station: 'memory', label: (setup.memoryLabels.get(name) ?? name.replace(/_+/g, ' ')) + id }
  }
  // What the person set wins over the mod's own routes below, which is why it comes before them. Memory was decided above.
  const chosen = setup.serverStations.get(server)
  if (chosen !== undefined) return { station: chosen, label: `${server}: ${name.replace(/_+/g, ' ')}` }
  // A cloud session linked to the person's computer reaches the same browser under `remote-devices`.
  const remote = server === 'remote-devices' ? /^Claude_Browser__(.+)$/.exec(name) : null
  if (server === 'Claude_Browser' || server === 'claude-in-chrome' || remote !== null) {
    const url = str(input.url)
    const action = remote?.[1] ?? name
    return { station: 'browser', label: url && /^[a-z]+:/i.test(url) ? hostOf(url) : action.replace(/_+/g, ' ') }
  }
  if (server === 'terminal') return { station: 'shell', label: name.replace(/_+/g, ' ') }
  if (server === 'visualize' || server.startsWith('ccd_')) return { station: 'you', label: name.replace(/_+/g, ' ') }
  if (server === 'plugin-authoring') return { station: 'skills', label: name.replace(/_+/g, ' ') }
  return { station: 'web', label: `${server}: ${name.replace(/_+/g, ' ')}` }
}
