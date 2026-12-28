import { assert, mockHost, mountWorker, test } from 'orca/testing'
import { buildSnapshot } from '../src/snapshot.js'
import * as plugin from '../src/worker.js'

const { createReader, show } = plugin
const NOW = Date.parse('2026-01-01T12:00:00Z')
const M = 60_000
const row = (id, over = {}) => ({ paneKey: `pane-${id}`, orcaSessionId: id, address: `orca_session_id:${id}`, state: 'working', stateStartedAt: NOW - 10 * M, conversationName: id, agentType: 'claude', ...over })
const ps = (...agents) => ({ worktrees: [{ worktreeId: 'w1', displayName: 'demo', path: '/demo', agents }] })
const worker = (id) => ({ taskId: `task-${id}`, resource: { endpointIncarnation: `structured:${id}` } })
const dispatch = (over = {}) => ({ status: 'dispatched', dispatched_at: '2026-01-01 11:30:00', creator_orca_session_id: 'lead', ...over })

test('reads states', () => {
  const states = buildSnapshot({
    ps: ps(row('a'), row('b', { state: 'blocked' }), row('c', { state: 'waiting' }), row('d', { state: 'done' }), row('e', { state: 'done', mainAgent: { outcome: 'failure' } }), row('f', { state: 'done', interrupted: true }))
  }, {}, NOW).agents.map((agent) => agent.state)
  assert.deepEqual(states, ['busy', 'wait', 'wait', 'done', 'fail', 'stopped'])
})

test('finds the parent, start and estimate from the dispatch', () => {
  const raw = { ps: ps(row('lead'), row('a')), workers: [worker('a')], dispatches: new Map([['task-a', dispatch({ progress_note: 'ETA 40m | tools: Python | Sorting', progress_updated_at: '2026-01-01 11:50:00' })]]) }
  const a = buildSnapshot(raw, {}, NOW).agents[1]
  assert.equal(a.parent, 'lead')
  assert.equal(a.start, NOW - 30 * M)
  assert.equal(a.eta, NOW + 30 * M)
  assert.equal(a.plan, 60 * M)
  assert.deepEqual(a.tools, ['python'])
  assert.equal(a.say, 'Sorting')
})

test('remembers steps and the plan after the note is gone', () => {
  const memory = {}
  const raw = (over, state) => ({ ps: ps(row('lead'), row('a', state)), workers: [worker('a')], dispatches: new Map([['task-a', dispatch(over)]]) })
  buildSnapshot(raw({ progress_note: 'ETA 40m | One', progress_updated_at: '2026-01-01 11:30:00' }), memory, NOW - 20 * M)
  buildSnapshot(raw({ progress_note: 'ETA 10m | Two', progress_updated_at: '2026-01-01 11:55:00' }), memory, NOW - 5 * M)
  const a = buildSnapshot(raw({ status: 'completed' }, { state: 'done', stateStartedAt: NOW }), memory, NOW).agents[1]
  assert.deepEqual(a.steps, ['One', 'Two'])
  assert.equal(a.plan, 40 * M)
  assert.equal(a.eta, null)
})

test('forgets the estimate of a task it has handed in', () => {
  const memory = {}
  const raw = (over, state) => ({ ps: ps(row('lead'), row('a', state)), workers: [worker('a')], dispatches: new Map([['task-a', dispatch({ id: 'ctx-1', ...over })]]) })
  assert.ok(buildSnapshot(raw({ progress_note: 'ETA 40m | tools: Python | One', progress_updated_at: '2026-01-01 11:58:00' }), memory, NOW).agents[1].eta)
  // Straight on to something else, without the map ever seeing it rest.
  const a = buildSnapshot(raw({ status: 'completed' }, { stateStartedAt: NOW + M }), memory, NOW + 2 * M).agents[1]
  assert.deepEqual([a.state, a.eta, a.plan, a.steps, a.tools, a.start], ['busy', null, null, [], [], NOW + M])
})

test('never invents an estimate', () => {
  const [a] = buildSnapshot({ ps: ps(row('a', { lastAssistantMessage: 'This takes about 40 minutes.' })) }, {}, NOW).agents
  assert.equal(a.eta, null)
  assert.equal(a.plan, null)
})

test('says why a dispatch failed', () => {
  const last_failure = JSON.stringify({ subject: 'Worker failed', body: 'Worker x hit an error.\nError: Stopped by a safety check.\nMore.' })
  const raw = { ps: ps(row('lead'), row('a', { state: 'done', lastAssistantMessage: 'Halfway there' })), workers: [worker('a')], dispatches: new Map([['task-a', dispatch({ status: 'failed', last_failure })]]) }
  const a = buildSnapshot(raw, {}, NOW).agents[1]
  assert.deepEqual([a.state, a.say], ['fail', 'Stopped by a safety check.'])
})

test('lists running subagents only', () => {
  const children = [
    { id: '1', kind: 'agent', state: 'working', description: '~5m Compare pages', firstObservedAt: NOW - 2 * M },
    { id: '2', kind: 'shell', state: 'working' },
    { id: '3', kind: 'agent', state: 'done' }
  ]
  const [a] = buildSnapshot({ ps: ps(row('a', { children })) }, {}, NOW).agents
  assert.deepEqual(a.subs.map((sub) => [sub.name, sub.eta]), [['Compare pages', NOW + 3 * M]])
})

test('still draws agents when orchestration cannot be read', async () => {
  const run = async (args) => {
    if (args[0] === 'worktree') return ps(row('a'))
    throw new Error('unavailable')
  }
  assert.equal((await createReader({ run, now: () => NOW }).read()).agents.length, 1)
})

test('runs only commands that read', async () => {
  const ran = []
  const run = async (args) => {
    ran.push(args.slice(0, 2).join(' '))
    if (args[0] === 'worktree') return ps(row('lead'), row('a'))
    return args[1] === 'worker-list' ? { workers: [worker('a')] } : { dispatch: dispatch() }
  }
  const reader = createReader({ run, now: () => NOW })
  await Promise.all([reader.read(), reader.read()])
  assert.deepEqual(ran, ['worktree ps', 'orchestration worker-list', 'orchestration dispatch-show'])
})

test('reads a handed-in dispatch once, even after the worker was stopped', async () => {
  const kept = {}
  const agents = [row('lead', { state: 'done' }), row('a', { state: 'done' }), row('b')]
  const status = { a: 'completed', b: 'dispatched' }
  const start = () => {
    const asked = []
    const run = async (args) => {
      if (args[0] === 'worktree') return ps(...agents)
      if (args[1] === 'worker-list') return { workers: ['a', 'b'].map((id) => ({ ...worker(id), dispatchId: `ctx-${id}`, dispatchStatus: status[id] })) }
      const id = args[3].slice('task-'.length)
      asked.push(id)
      return { dispatch: dispatch({ id: `ctx-${id}`, status: status[id] }) }
    }
    const reader = createReader({ run, now: () => NOW, load: async () => structuredClone(kept.memory), save: async (memory) => void (kept.memory = structuredClone(memory)) })
    return { reader, asked }
  }
  const first = start()
  assert.equal(first.reader.last(), null)
  const before = await first.reader.read()
  assert.deepEqual(first.asked, ['a', 'b'])
  assert.equal(first.reader.last(), before)
  const second = start()
  assert.deepEqual(await second.reader.read(), before)
  assert.deepEqual(second.asked, ['b'])
})

/** A Codex agent that broke off at 11:40 in a workspace of its own, and what came after it. */
function relayed({ next = {}, nextWorker = {}, first = {}, rows = [] } = {}) {
  const at = (id, over) => ({ ...worker(id), dispatchId: `ctx-${id}`, projection: { workspace: { id: 'w2' } }, ...over })
  return {
    ps: { worktrees: [{ worktreeId: 'w1', agents: [row('lead')] }, { worktreeId: 'w2', displayName: 'audit', agents: [row('a', { agentType: 'codex', conversationName: 'Audit', state: 'done', stateStartedAt: NOW - 5 * M, mainAgent: { outcome: 'failure' } }), ...rows] }] },
    workers: [at('b', { dispatchStatus: 'completed', ...nextWorker }), at('a', { dispatchStatus: 'failed' })],
    dispatches: new Map([
      ['task-b', dispatch({ id: 'ctx-b', status: 'completed', assignee_orca_session_id: 'b', dispatched_at: '2026-01-01 11:41:00', completed_at: '2026-01-01T11:55:00.000Z', ...next })],
      ['task-a', dispatch({ id: 'ctx-a', status: 'failed', completed_at: '2026-01-01T11:40:00.000Z', last_failure: 'Stopped by a safety check.', ...first })]
    ]),
    models: new Map([['ctx-b', 'claude-opus-5-6']])
  }
}
const audit = (raw) => buildSnapshot(raw, {}, NOW).agents.filter((agent) => agent.id !== 'lead')

test('an agent that took over a failed one continues its line, even once it is closed', () => {
  const [b, ...rest] = audit(relayed())
  assert.deepEqual(rest, [])
  assert.deepEqual([b.id, b.name, b.kind, b.state, b.since, b.start, b.parent, b.workspace], ['b', 'Audit', 'claude', 'done', NOW - 5 * M, NOW - 19 * M, 'lead', 'audit'])
  assert.deepEqual(b.before.map((one) => [one.id, one.kind, one.state, one.say]), [['a', 'codex', 'fail', 'Stopped by a safety check.']])
  assert.equal(b.closed, true)
  // While Orca still lists it, it speaks for itself.
  const [open, ...others] = audit(relayed({ rows: [row('b', { conversationName: 'Audit, continued' })], next: { status: 'dispatched', completed_at: null }, nextWorker: { dispatchStatus: 'dispatched' } }))
  assert.deepEqual(others, [])
  assert.deepEqual([open.name, open.state, open.before[0].id], ['Audit, continued', 'busy', 'a'])
  assert.ok(!open.closed)
})

test('claims no handover it cannot be sure of', () => {
  const alone = (over) => audit(relayed(over)).some((agent) => agent.id === 'a' && agent.state === 'fail' && !agent.before.length)
  assert.ok(alone({ next: { dispatched_at: '2026-01-01 11:39:00' } }), 'already at work before the failure')
  assert.ok(alone({ next: { creator_orca_session_id: 'someone' } }), 'started by someone else')
  assert.ok(alone({ nextWorker: { projection: { workspace: { id: 'w3' } } } }), 'in another workspace')
  assert.ok(alone({ nextWorker: { dispatchStatus: 'pending' } }), 'not started yet')
  const shared = relayed()
  shared.ps.worktrees[1].agents.push(shared.ps.worktrees[0].agents.pop())
  assert.ok(audit(shared).some((agent) => agent.id === 'a'), 'in the workspace of whoever started both')
  // The same task given out again needs no guess, wherever it runs, and does not rewrite what happened to the first.
  const again = relayed({ nextWorker: { taskId: 'task-a', projection: { workspace: { id: 'w3' } } } })
  again.dispatches = new Map([['task-a', { ...again.dispatches.get('task-b') }]])
  assert.deepEqual(audit(again).map((agent) => [agent.id, agent.before[0]?.state]), [['b', 'fail']])
})

test('follows a job through several agents', () => {
  const raw = relayed({ next: { status: 'failed' }, nextWorker: { dispatchStatus: 'failed' }, rows: [row('c')] })
  raw.workers.unshift({ ...worker('c'), dispatchId: 'ctx-c', dispatchStatus: 'dispatched', projection: { workspace: { id: 'w2' } } })
  raw.dispatches.set('task-c', dispatch({ id: 'ctx-c', dispatched_at: '2026-01-01 11:56:00' }))
  const agents = audit(raw)
  assert.deepEqual(agents.map((agent) => [agent.id, agent.before.map((one) => one.id)]), [['c', ['a', 'b']]])
})

test('asks once which agent took over and was closed', async () => {
  const raw = relayed()
  const ran = []
  const run = async (args) => {
    ran.push(args[1])
    if (args[0] === 'worktree') return raw.ps
    if (args[1] === 'worker-list') return { workers: raw.workers }
    return args[1] === 'worker-show' ? { settings: { runtime: { model: 'claude-opus-5-6' } } } : { dispatch: raw.dispatches.get(args[3]) }
  }
  const reader = createReader({ run, now: () => NOW })
  assert.deepEqual((await reader.read()).agents.map((agent) => agent.kind), ['claude', 'claude'])
  await reader.read()
  assert.deepEqual(ran.sort(), ['dispatch-show', 'dispatch-show', 'ps', 'ps', 'worker-list', 'worker-show'])
})

test('takes an estimate from the workspace note of a lone agent', () => {
  const clock = (ms) => new Date(ms).toTimeString().slice(0, 5)
  const note = (at, ...agents) => {
    const page = ps(...agents)
    page.worktrees[0].comment = `预计 40 分钟 @${clock(at)} | 工具：Chrome、Python | 正在搭登录页`
    return buildSnapshot({ ps: page }, {}, NOW).agents[0]
  }
  const a = note(NOW - 10 * M, row('a'))
  assert.deepEqual([a.eta, a.tools, a.say], [NOW + 30 * M, ['chrome', 'python'], '正在搭登录页'])
  assert.equal(note(NOW - 60 * M, row('a')).eta, null, 'written before this job began')
  assert.equal(note(NOW - 10 * M, row('a'), row('b')).eta, null, 'could be from either agent')
  assert.equal(note(NOW - 10 * M, row('a'), row('b', { state: 'done' })).eta, NOW + 30 * M)
})

test('an unknown parent leaves the agent with you', () => {
  const raw = { ps: ps(row('a')), workers: [worker('a')], dispatches: new Map([['task-a', dispatch({ creator_orca_session_id: 'closed-long-ago' })]]) }
  assert.equal(buildSnapshot(raw, {}, NOW).agents[0].parent, null)
})

test('a finished subagent disappears without a trace', () => {
  const memory = {}
  const child = { id: '1', kind: 'agent', state: 'working', description: 'Look around' }
  assert.equal(buildSnapshot({ ps: ps(row('a', { children: [child] })) }, memory, NOW).agents[0].subs.length, 1)
  assert.equal(buildSnapshot({ ps: ps(row('a', { children: [] })) }, memory, NOW + M).agents[0].subs.length, 0)
})

test('survives missing fields and unknown shapes', () => {
  assert.deepEqual(buildSnapshot({ ps: null }, {}, NOW).agents, [])
  assert.deepEqual(buildSnapshot({ ps: { worktrees: [{}] } }, {}, NOW).agents, [])
  const [bare, odd] = buildSnapshot({
    ps: ps({ paneKey: 'p1' }, { paneKey: 'p2', state: 'something-new', children: [{ kind: 'agent' }], stateStartedAt: null, toolName: 7, lastAssistantMessage: { text: 'x' } }),
    workers: [{}, { resource: null }],
    dispatches: new Map()
  }, {}, NOW).agents
  assert.equal(bare.name, 'agent')
  assert.equal(odd.subs[0].name, 'subagent')
})

test('hides secrets in everything an agent wrote', () => {
  const secret = 'ada@example.com sk-proj-abcdefghijklmnop1234 10.0.0.12:8080'
  const memory = {}
  const raw = { ps: ps(row('lead'), row('a', { conversationName: secret, taskTitle: secret, lastAssistantMessage: secret, children: [{ id: '1', kind: 'agent', state: 'working', description: secret }] })), workers: [worker('a')], dispatches: new Map([['task-a', dispatch({ progress_note: `ETA 5m | ${secret}` })]]) }
  assert.doesNotMatch(JSON.stringify([buildSnapshot(raw, memory, NOW), memory]), /ada@|sk-proj|10\.0\.0/)
})

test('loads in a plugin worker', async () => {
  const worker = await mountWorker(plugin, { host: mockHost() })
  assert.deepEqual(worker.refusals, [])
  await worker.deactivate()
})

test('a click shows the session, a terminal by its pane and a chat by its workspace', async () => {
  const listed = ps(row('chat'), row('term', { address: 'term_1' }), row('gone', { address: 'term_2' }))
  let reads = 0
  const reader = createReader({ now: () => NOW, run: async (args) => (args[0] === 'worktree' ? (reads++, listed) : { workers: [] }) })
  const calls = []
  const call = async (method, params) => {
    calls.push([method, ...Object.values(params)])
    if (params.terminalId === 'term_2') throw new Error('terminal_exited')
    return method === 'terminal.focus' ? { focused: true } : { opened: true }
  }
  // Works right after Orca restarted the worker, and reads again only for an agent it does not know.
  for (const id of ['chat', 'term', 'gone']) assert.equal(await show(id, reader, { call }), true)
  assert.equal(reads, 1)
  assert.deepEqual(calls, [['workspace.open', 'w1'], ['terminal.focus', 'term_1'], ['terminal.focus', 'term_2'], ['workspace.open', 'w1']])
  assert.equal(await show('closed', reader, { call }), false)
  assert.equal(await show('chat', reader, { call: () => Promise.reject(new Error('not_found')) }), false)
})

test('knows which workspace is on screen', () => {
  const at = (isActive) => buildSnapshot({ ps: { worktrees: [{ ...ps(row('a')).worktrees[0], isActive }, { worktreeId: 'w2', displayName: 'other', agents: [row('b')] }] } }, {}, NOW)
  assert.deepEqual(at(true).agents.map((agent) => agent.here), [true, false])
  assert.equal(at(true).focused, true)
  assert.equal(at(false).focused, false)
  // One with no agents still counts, so its map says there are none.
  assert.equal(buildSnapshot({ ps: { worktrees: [{ worktreeId: 'w', isActive: true, agents: [] }] } }, {}, NOW).focused, true)
})
