import { assert, test } from 'orca/testing'
import { createRefresher } from '../src/panel/refresh.js'

const M = 60_000
/** A clock that only moves when told to, and what was read when. */
function setup({ every = 5 * M, ok = () => true, ready } = {}) {
  let time = 0
  let timer = null
  const reads = []
  const refresher = createRefresher({
    every,
    ready,
    read: async () => (reads.push(time), ok()),
    now: () => time,
    later: (run, ms) => (timer = { run, at: time + ms }),
    cancel: (one) => one === timer && (timer = null)
  })
  const pass = async (ms) => {
    const end = time + ms
    await new Promise((done) => setImmediate(done))
    while (timer && timer.at <= end) {
      const { run, at } = timer
      timer = null
      time = at
      run()
      await new Promise((done) => setImmediate(done))
    }
    time = end
  }
  return { refresher, reads, pass }
}

test('with nothing happening it reads only as often as chosen', async () => {
  const { refresher, reads, pass } = setup()
  await refresher.now()
  await pass(11 * M)
  assert.deepEqual(reads, [0, 5 * M, 10 * M])
  refresher.setEvery(Infinity)
  await pass(120 * M)
  assert.equal(reads.length, 3)
})

test('a new state shows within a second, constant work every ten', async () => {
  const { refresher, reads, pass } = setup()
  await refresher.now()
  await pass(30_000)
  refresher.activity(true)
  await pass(0)
  assert.deepEqual(reads, [0, 30_000])
  for (let i = 0; i < 40; i++) {
    refresher.activity(false)
    await pass(500)
  }
  assert.deepEqual(reads, [0, 30_000, 40_000, 50_000])
})

test('what happens during a read is not missed', async () => {
  const { refresher, reads, pass } = setup()
  const first = refresher.now()
  refresher.activity(true)
  await first
  await pass(1_000)
  assert.deepEqual(reads, [0, 1_000])
})

test('tries again soon after a failed read', async () => {
  let fine = false
  const { refresher, reads, pass } = setup({ ok: () => fine })
  await refresher.now()
  fine = true
  await pass(4 * M)
  assert.deepEqual(reads, [0, 30_000])
})

test('a hidden panel rests, then reads once when it is back', async () => {
  let show
  let hidden = false
  const { refresher, reads, pass } = setup({ ready: () => (hidden ? new Promise((done) => (show = done)) : null) })
  await refresher.now()
  hidden = true
  await pass(M)
  for (let i = 0; i < 40; i++) {
    refresher.activity(true)
    await pass(M)
  }
  assert.deepEqual(reads, [0])
  hidden = false
  show()
  await pass(4 * M)
  assert.deepEqual(reads, [0, 41 * M])
})
