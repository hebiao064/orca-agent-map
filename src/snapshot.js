// Turns what the orca CLI prints into the list of agents the map draws. No I/O here.
import { redact } from './shared/redact.js'
import { parseReport, toolFromCall } from './shared/report.js'

const MINUTE = 60_000
const KEEP = 7 * 24 * 60 * MINUTE

/** Orca prints UTC both as ISO and as "2026-01-01 10:00:00". */
export function timeOf(value) {
  if (!value) return null
  const text = String(value)
  const at = Date.parse(/[zZ]|[+-]\d\d:?\d\d$/.test(text) ? text : `${text.replace(' ', 'T')}Z`)
  return Number.isFinite(at) ? at : null
}

export function sessionOf(worker) {
  const incarnation = String(worker?.resource?.endpointIncarnation ?? '')
  return incarnation.startsWith('structured:') ? incarnation.slice('structured:'.length) : null
}

/** The newest dispatch of each listed agent, by the agent's id. Workers come newest first. */
export function dispatchesByAgent(rows, workers) {
  const bySession = new Map()
  const byHandle = new Map()
  for (const worker of workers) {
    const session = sessionOf(worker)
    if (session && !bySession.has(session)) bySession.set(session, worker)
    if (worker.agentTerminalHandle && !byHandle.has(worker.agentTerminalHandle)) byHandle.set(worker.agentTerminalHandle, worker)
  }
  const found = new Map()
  for (const { agent } of rows) {
    const worker = bySession.get(agent.orcaSessionId) ?? byHandle.get(agent.address)
    if (worker) found.set(idOf(agent), worker)
  }
  return found
}

/** The last time a clock showed "14:20", as a timestamp. */
export function clockTime(clock, now) {
  const [h, m] = clock.split(':').map(Number)
  if (h > 23 || m > 59) return null
  const at = new Date(now)
  at.setHours(h, m, 0, 0)
  if (at.getTime() > now + MINUTE) at.setDate(at.getDate() - 1)
  return at.getTime()
}

export const idOf = (agent) => agent.orcaSessionId || agent.paneKey

export function rowsOf(ps) {
  return (ps?.worktrees ?? []).flatMap((workspace) => (workspace.agents ?? []).map((agent) => ({ agent, workspace })))
}

function stateOf(agent, dispatch) {
  if (agent.state === 'blocked' || agent.state === 'waiting') return 'wait'
  if (agent.state === 'working') return 'busy'
  const outcome = agent.mainAgent?.outcome
  if (outcome === 'failure' || dispatch?.status === 'failed' || dispatch?.status === 'circuit_broken') return 'fail'
  if (agent.interrupted || outcome === 'cancellation' || outcome === 'interruption') return 'stopped'
  return 'done'
}

const firstLine = (text) =>
  redact(text)
    .split('\n')
    .map((line) => line.replace(/^[#>*\-\s]+|[*`_]+/g, '').trim())
    .find(Boolean)
    ?.slice(0, 160) ?? ''

/** Why a dispatch failed, in the words of whatever stopped it. */
function failureOf(dispatch) {
  let failure = dispatch?.last_failure
  if (typeof failure === 'string') {
    try {
      failure = JSON.parse(failure)
    } catch {
      return firstLine(failure)
    }
  }
  const body = String(failure?.body ?? '')
  return firstLine(body.match(/^Error:\s*(.+)$/m)?.[1] ?? failure?.subject ?? '')
}

/**
 * @param {{ ps: any, workers?: any[], dispatches?: Map<string, any> }} raw dispatches by task id
 * @param {Record<string, any>} memory what earlier snapshots saw; updated in place
 */
export function buildSnapshot(raw, memory, now) {
  const rows = rowsOf(raw.ps)
  const workers = dispatchesByAgent(rows, raw.workers ?? [])
  const byPane = new Map(rows.map(({ agent }) => [agent.paneKey, idOf(agent)]))
  const ids = new Set(byPane.values())
  // A workspace note belongs to no one in particular, so it counts only when a single agent could have written it.
  const alone = new Map()
  for (const { agent, workspace } of rows) {
    const own = raw.dispatches?.get(workers.get(idOf(agent))?.taskId)?.status === 'dispatched'
    if (agent.state !== 'done' && !own) alone.set(workspace, alone.has(workspace) ? null : idOf(agent))
  }

  const agents = rows.map(({ agent, workspace }) => {
    const id = idOf(agent)
    const worker = workers.get(id)
    const dispatch = worker ? raw.dispatches?.get(worker.taskId) : null
    const state = stateOf(agent, dispatch)
    const since = agent.stateStartedAt ?? now
    const seen = (memory[id] ??= {})
    seen.at = now

    // A settled dispatch no longer describes an agent that went back to work on something else.
    const active = state === 'busy' || state === 'wait'
    const open = dispatch?.status === 'dispatched'
    const current = dispatch && (open || !active) ? dispatch : null
    // New work of its own: after a rest, or straight after handing in a dispatched task.
    if (active && !current && (seen.dispatch !== null || (seen.state !== 'busy' && seen.state !== 'wait'))) {
      Object.assign(seen, { start: since, eta: null, plan: null, tools: [], used: [], steps: [], note: null })
    }
    const start = timeOf(current?.dispatched_at) ?? seen.start ?? (active ? since : null)
    if (seen.start !== start) {
      if (seen.start && start && start > seen.start) Object.assign(seen, { eta: null, plan: null, tools: [], used: [], steps: [], note: null })
      seen.start = start
    }
    seen.state = state
    seen.dispatch = open ? dispatch.id ?? true : null
    if (dispatch && !open) seen.settled = dispatch.id

    const note = current?.progress_note ? redact(current.progress_note) : null
    if (note && note !== seen.note) {
      const report = parseReport(note)
      const at = timeOf(current.progress_updated_at) ?? now
      seen.note = note
      if (report.minutes) learn(seen, report, at, start)
      if (report.tools.length) seen.tools = report.tools
      if (report.text) seen.steps = [...(seen.steps ?? []), { text: report.text.slice(0, 80), at }].slice(-8)
    }
    const comment = alone.get(workspace) === id ? redact(workspace.comment) : ''
    if (comment && comment !== seen.note) {
      const report = parseReport(comment)
      const at = report.minutes && report.clock ? clockTime(report.clock, now) : null
      // Without a time, or from before this job began, the note may describe earlier work.
      if (at && at >= (start ?? now) - 2 * MINUTE) {
        seen.note = comment
        learn(seen, report, at, start)
        if (report.tools.length) seen.tools = report.tools
        if (report.text) seen.steps = [...(seen.steps ?? []), { text: report.text.slice(0, 80), at }].slice(-8)
      }
    }
    const message = parseReport(redact(agent.lastAssistantMessage), { strict: true })
    if (state === 'busy' && message.minutes && seen.said !== message.minutes) {
      seen.said = message.minutes
      learn(seen, message, agent.updatedAt ?? now, start)
      if (message.tools.length) seen.tools = message.tools
    }

    const tool = state === 'busy' ? toolFromCall(agent.toolName, agent.toolInput) : null
    if (tool && !(seen.used ??= []).includes(tool)) seen.used = [...seen.used, tool].slice(-8)

    const parentId = byPane.get(agent.parentPaneKey) ?? dispatch?.creator_orca_session_id ?? seen.parent ?? null
    if (parentId) seen.parent = parentId
    const steps = seen.steps ?? []
    return {
      id,
      name: redact(agent.conversationName || agent.displayName || agent.taskTitle || agent.agentType || 'agent').slice(0, 120),
      kind: agent.agentType ?? null,
      chat: Boolean(agent.structuredHostOwned) || String(agent.address ?? '').startsWith('orca_session_id:'),
      state,
      since,
      start,
      eta: state === 'busy' ? (seen.eta ?? null) : null,
      plan: seen.plan ?? null,
      parent: parentId !== id && ids.has(parentId) ? parentId : null,
      workspace: redact(workspace.displayName || workspace.repo),
      here: workspace.isActive === true,
      place: raw.ps.worktrees.indexOf(workspace),
      task: agent.taskTitle ? redact(agent.taskTitle).slice(0, 160) : null,
      say: (state === 'busy' && steps.at(-1)?.text) || (state === 'fail' && failureOf(dispatch)) || firstLine(agent.lastAssistantMessage),
      tool,
      tools: [...new Set([...(tool ? [tool] : []), ...(seen.tools ?? []), ...(seen.used ?? [])])].slice(0, 6),
      steps: steps.map((step) => step.text),
      subs: (agent.children ?? [])
        .filter((child) => child.kind === 'agent' && child.state !== 'done')
        .map((child) => {
          const report = parseReport(redact(child.description || child.name))
          const from = child.firstObservedAt ?? now
          return {
            id: child.id,
            name: (report.text || redact(child.name) || 'subagent').slice(0, 120),
            wait: child.state === 'blocked' || child.state === 'waiting',
            start: from,
            eta: report.minutes ? from + report.minutes * MINUTE : null,
            tool: toolFromCall(child.operation?.toolName, child.operation?.input)
          }
        })
    }
  })

  for (const [id, seen] of Object.entries(memory)) if (now - (seen.at ?? 0) > KEEP) delete memory[id]
  // Orca marks the workspace on screen, whether or not an agent runs in it.
  return { at: now, focused: (raw.ps?.worktrees ?? []).some((workspace) => workspace.isActive === true), agents }
}

function learn(seen, report, at, start) {
  seen.eta = at + report.minutes * MINUTE
  seen.plan ??= seen.eta - (start ?? at)
}
