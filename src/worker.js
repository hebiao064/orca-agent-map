// Reads agent status through the orca CLI, only when an open panel asks. It never changes an agent;
// the one thing it does in Orca is show the session a person clicked.
import { execFile } from 'node:child_process'
import { buildSnapshot, dispatchesByAgent, heirsOf, idOf, rowOf, rowsOf } from './snapshot.js'

const CLI = process.env.ORCA_CLI_COMMAND || 'orca'
const WORKERS_EVERY = 60_000
const NOTES_EVERY = 20_000

/** The only commands this plugin runs. All of them read. */
const READS = {
  agents: ['worktree', 'ps', '--json'],
  workers: ['orchestration', 'worker-list', '--full', '--json'],
  dispatch: (task) => ['orchestration', 'dispatch-show', '--task', task, '--json'],
  worker: (dispatch) => ['orchestration', 'worker-show', '--dispatch', dispatch, '--json']
}

function runCli(args) {
  return new Promise((resolve, reject) => {
    execFile(CLI, args, { timeout: 20_000, maxBuffer: 32 * 1024 * 1024 }, (error, stdout) => {
      try {
        const answer = JSON.parse(stdout)
        if (answer.ok === false) throw new Error(answer.error?.message ?? 'orca refused the read')
        resolve(answer.result ?? answer)
      } catch (parseError) {
        reject(error ?? parseError)
      }
    })
  })
}

export function createReader({ run = runCli, now = Date.now, load = async () => ({}), save = async () => {} } = {}) {
  let memory = null
  let saved = ''
  let workers = []
  let workersAt = -Infinity
  let known = ''
  let pending = null
  let last = null
  let listed = []
  const dispatches = new Map()
  const readAt = new Map()
  const models = new Map()

  async function readWorkers() {
    // The map still works without orchestration data; it only loses past parents and notes.
    workers = (await run(READS.workers).catch(() => ({ workers }))).workers ?? []
    workersAt = now()
  }

  async function readDispatches(rows) {
    const jobs = new Map()
    const readTask = (task) => async () => {
      const answer = await run(READS.dispatch(task)).catch(() => null)
      if (answer?.dispatch) dispatches.set(task, answer.dispatch)
      readAt.set(task, now())
    }
    const want = ({ taskId }) => {
      const have = dispatches.get(taskId)
      const newest = workers.find((worker) => worker.taskId === taskId)?.dispatchId
      const moving = have?.status === 'dispatched' || (have?.id && newest && have.id !== newest)
      if (!have || (moving && now() - (readAt.get(taskId) ?? -Infinity) > NOTES_EVERY)) jobs.set(taskId, readTask(taskId))
    }
    const found = dispatchesByAgent(rows, workers)
    for (const { agent } of rows) {
      const worker = found.get(idOf(agent))
      if (!worker) continue
      const { taskId, dispatchId, dispatchStatus } = worker
      // Orca stops an idle worker after a few minutes. What was handed in before that is remembered, not read again.
      if (!dispatches.has(taskId) && dispatchId && dispatchStatus === 'completed' && memory[idOf(agent)]?.settled === dispatchId) dispatches.set(taskId, { id: dispatchId, status: dispatchStatus })
      want(worker)
      if (agent.state !== 'done') continue
      for (const heir of heirsOf(worker, workers)) {
        want(heir)
        const { dispatchId: id, projection } = heir
        // Only the model tells what kind of agent it was, once it is closed.
        if (!models.has(id) && !projection?.provider?.model && !rowOf(heir, rows)) jobs.set(id, async () => void models.set(id, (await run(READS.worker(id)).catch(() => null))?.settings?.runtime?.model ?? null))
      }
    }
    // Three at a time, so opening the panel never starts a burst of processes.
    const due = [...jobs.values()]
    const next = async () => {
      for (let job = due.shift(); job; job = due.shift()) await job()
    }
    await Promise.all([next(), next(), next()])
  }

  async function read() {
    memory ??= (await load()) ?? {}
    const old = now() - workersAt > WORKERS_EVERY
    const [ps] = await Promise.all([run(READS.agents), old && readWorkers()])
    const rows = (listed = rowsOf(ps))
    const key = rows.map(({ agent }) => `${agent.paneKey}:${agent.state}`).join()
    if (key !== known && !old) await readWorkers()
    known = key
    await readDispatches(rows)
    const snapshot = buildSnapshot({ ps, workers, dispatches, models }, memory, now())
    const kept = JSON.stringify(memory, (key, value) => (key === 'at' ? undefined : value))
    if (kept !== saved) {
      saved = kept
      await save(memory)
    }
    return (last = snapshot)
  }

  return {
    read: () => (pending ??= read().finally(() => (pending = null))),
    /** What the last read found, or null. Kept in memory only. */
    last: () => last,
    /** Where Orca has this agent, or null when it no longer lists it. */
    async where(id) {
      const find = () => listed.find(({ agent }) => idOf(agent) === id)
      if (!find()) listed = rowsOf(await run(READS.agents))
      const { agent, workspace } = find() ?? {}
      return agent ? { workspaceId: workspace.worktreeId, terminalId: /^term_/.test(agent.address) ? agent.address : null } : null
    }
  }
}

/** Shows an agent as clicking it in Orca's own sidebar does. Resolves to false when it could not. */
export async function show(id, reader, host) {
  const at = await reader.where(id)
  if (!at) return false
  if (at.terminalId) {
    const pane = await host.call('terminal.focus', { terminalId: at.terminalId }).catch(() => null)
    if (pane) return pane.focused
  }
  // Orca lets plugins open a chat's workspace, not the chat itself; it comes back to the tab last used there.
  return host.call('workspace.open', { workspaceId: at.workspaceId }).then(() => true, () => false)
}

export default function activate(orca) {
  const reader = createReader({
    load: () => orca.storage.get('seen'),
    save: (memory) => orca.storage.set('seen', memory)
  })
  orca.panels.handle('map.open', async ({ id }) => ({ opened: await show(id, reader, orca.host) }))
  orca.panels.handle('map.read', (input) => (input?.last ? reader.last() : reader.read()))
}
