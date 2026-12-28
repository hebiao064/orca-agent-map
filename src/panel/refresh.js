// When to read: soon after something happens, and every so often in case nothing was reported.
const SOON = 1_000
const CALM = 10_000
const RETRY = 30_000

/** @param {{ read: () => Promise<boolean> }} options read resolves to false when it could not read */
export function createRefresher({ read, every, now = Date.now, later = setTimeout, cancel = clearTimeout }) {
  let readAt = -Infinity
  let due = Infinity
  let wanted = Infinity
  let timer
  let running = null

  function plan(at) {
    if (running) wanted = Math.min(wanted, at)
    else if (at < due) {
      cancel(timer)
      due = at
      timer = later(run, Math.max(0, at - now()))
    }
  }
  function run() {
    if (running) return running
    cancel(timer)
    due = wanted = Infinity
    readAt = now()
    running = read()
      .catch(() => false)
      .then((ok) => {
        running = null
        plan(Math.min(wanted, readAt + every, ok ? Infinity : readAt + RETRY))
      })
    return running
  }

  return {
    now: run,
    /** An agent reported something. A new state shows at once; an agent that is just busy reports all the time. */
    activity: (changed) => plan(Math.max(now(), readAt + (changed ? SOON : CALM))),
    /** Infinity turns timed reads off. */
    setEvery(ms) {
      every = ms
      cancel(timer)
      due = Infinity
      if (readAt > -Infinity) plan(Math.max(now(), readAt + every))
    }
  }
}
