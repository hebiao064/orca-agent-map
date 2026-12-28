// When to read: soon after something happens, and every so often in case nothing was reported.
const SOON = 1_000
const CALM = 10_000
const RETRY = 30_000

/**
 * @param {{ read: () => Promise<boolean>, ready?: () => Promise<void> | null }} options
 * read resolves to false when it could not read; ready holds a read back until someone can see it
 */
export function createRefresher({ read, every, ready = () => null, now = Date.now, later = setTimeout, cancel = clearTimeout }) {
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
  function start() {
    // Covers whatever happened while it was held back.
    wanted = Infinity
    readAt = now()
    return read()
  }
  function run() {
    if (running) return running
    cancel(timer)
    due = Infinity
    const held = ready()
    running = (held ? held.then(start) : start())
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
