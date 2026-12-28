// Reads agent status through the orca CLI. Reads only when an open panel asks, and changes nothing.
import { execFile } from 'node:child_process'
import { buildSnapshot, dispatchesByAgent, rowsOf } from './snapshot.js'

const CLI = process.env.ORCA_CLI_COMMAND || 'orca'
const WORKERS_EVERY = 60_000
const NOTES_EVERY = 20_000

/** The only commands this plugin runs. All of them read. */
const READS = {
  agents: ['worktree', 'ps', '--json'],
  workers: ['orchestration', 'worker-list', '--full', '--json'],
  dispatch: (task) => ['orchestration', 'dispatch-show', '--task', task, '--json']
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
  const dispatches = new Map()
  const readAt = new Map()

  async function readWorkers() {
    // The map still works without orchestration data; it only loses past parents and notes.
    workers = (await run(READS.workers).catch(() => ({ workers }))).workers ?? []
    workersAt = now()
  }

  async function readDispatches(rows) {
    const tasks = new Set()
    for (const [id, { taskId, dispatchId, dispatchStatus }] of dispatchesByAgent(rows, workers)) {
      const have = dispatches.get(taskId)
      // Orca stops an idle worker after a few minutes. What was handed in before that is remembered, not read again.
      if (!have && dispatchId && dispatchStatus === 'completed' && memory[id]?.settled === dispatchId) dispatches.set(taskId, { id: dispatchId, status: dispatchStatus })
      else if (!have || (have.status === 'dispatched' && now() - readAt.get(taskId) > NOTES_EVERY)) tasks.add(taskId)
    }
    const due = [...tasks]
    // Three at a time, so opening the panel never starts a burst of processes.
    const next = async () => {
      for (let task = due.shift(); task; task = due.shift()) {
        const answer = await run(READS.dispatch(task)).catch(() => null)
        if (answer?.dispatch) dispatches.set(task, answer.dispatch)
        readAt.set(task, now())
      }
    }
    await Promise.all([next(), next(), next()])
  }

  async function read() {
    memory ??= (await load()) ?? {}
    const old = now() - workersAt > WORKERS_EVERY
    const [ps] = await Promise.all([run(READS.agents), old && readWorkers()])
    const rows = rowsOf(ps)
    const key = rows.map(({ agent }) => `${agent.paneKey}:${agent.state}`).join()
    if (key !== known && !old) await readWorkers()
    known = key
    await readDispatches(rows)
    const snapshot = buildSnapshot({ ps, workers, dispatches }, memory, now())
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
    last: () => last
  }
}

export default function activate(orca) {
  const reader = createReader({
    load: () => orca.storage.get('seen'),
    save: (memory) => orca.storage.set('seen', memory)
  })
  orca.panels.handle('map.read', (input) => (input?.last ? reader.last() : reader.read()))
}
