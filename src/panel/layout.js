// Where everything goes. Pure numbers, so it can be tested without a browser.
import { lengthFor } from '../shared/scale.js'

export const NARROW = 720
const RANK = { wait: 0, fail: 1, busy: 2, stopped: 3, done: 4 }
const RECENT = 12 * 60 * 60_000
const SHOWN = 3
const SUBS = 5

export const ended = (state) => state === 'done' || state === 'fail' || state === 'stopped'
/** Past the estimate it gave. The map then shows the estimate next to how long it has really taken. */
export const isLate = (agent, now) => agent.state === 'busy' && agent.eta !== null && agent.eta < now

function order(a, b, now) {
  // What needs a look comes first: waiting, failed, late, then the rest.
  return RANK[a.state] - RANK[b.state] || isLate(b, now) - isLate(a, now) || (ended(a.state) ? b.since - a.since : (a.start ?? a.since) - (b.start ?? b.since))
}

/** Finds who an agent's chain of starters begins with. */
const topFinder = (byId) => (agent) => {
  const seen = new Set()
  let at = agent
  while (at.parent && byId.has(at.parent) && !seen.has(at.id)) {
    seen.add(at.id)
    at = byId.get(at.parent)
  }
  return at
}
/** With those who broke off and left their work to another. */
export const everyone = (agents) => agents.flatMap((agent) => [...agent.before, agent])
const idMap = (agents) => new Map(agents.map((agent) => [agent.id, agent]))

/** The agents of the workspace on screen with everyone in their teams, and the rest. */
export function splitByPlace(agents) {
  const topOf = topFinder(idMap(agents))
  const teams = new Set(agents.filter((agent) => agent.here).map(topOf))
  const here = agents.filter((agent) => teams.has(topOf(agent)))
  return { here, elsewhere: agents.filter((agent) => !here.includes(agent)) }
}

/** Leaves out finished work, except where a helper it started still has something to show. */
export function unfinished(agents) {
  const byId = idMap(agents)
  const kept = new Set()
  for (const agent of agents) {
    if (agent.state === 'done') continue
    for (let at = agent; at && !kept.has(at); at = byId.get(at.parent)) kept.add(at)
  }
  return agents.filter((agent) => kept.has(agent))
}

/**
 * The snapshot as seen from the workspace now on screen, or null when none of its agents is known yet.
 * Orca's own list has no shared id, but the moment an agent entered its state tells it apart.
 */
export function seenFrom(snapshot, listed) {
  const known = snapshot.agents.find((agent) => everyone([agent]).some((who) => listed.some((one) => one.agent === who.kind && one.stateStartedAt === who.since)))
  return known ? { ...snapshot, focused: true, agents: snapshot.agents.map((agent) => ({ ...agent, here: agent.place === known.place })) } : null
}

/** Groups agents under whoever started them: each starter is a station, each agent a line. The rest are yours. */
export function groupAgents(agents) {
  const byId = idMap(agents)
  const topOf = topFinder(byId)
  const hubs = new Map()
  const own = []
  for (const agent of agents) {
    const top = topOf(agent)
    if (top !== agent) {
      if (!hubs.has(top.id)) hubs.set(top.id, { hub: top, lines: [], nested: new Map() })
      const group = hubs.get(top.id)
      if (agent.parent === top.id) group.lines.push(agent)
      else {
        // Deeper helpers branch off the line they belong to, however deep they are.
        let line = agent
        while (line.parent !== top.id) line = byId.get(line.parent)
        group.nested.set(line.id, [...(group.nested.get(line.id) ?? []), agent])
      }
    }
  }
  for (const agent of agents) if (topOf(agent) === agent && !hubs.has(agent.id)) own.push(agent)
  return { groups: [...hubs.values()], own }
}

/** How much a list needs you, from its most pressing agent: 0 waiting, 1 failed, 2 late, 3 busy, 4 all ended. */
const pressing = (lines, now) =>
  Math.min(4, ...lines.map((agent) => (agent.state === 'wait' ? 0 : agent.state === 'fail' ? 1 : isLate(agent, now) ? 2 : agent.state === 'busy' ? 3 : 4)))

function fold(lines, key, now, open, most = SHOWN) {
  const sorted = [...lines].sort((a, b) => order(a, b, now))
  if (open.has(key)) return { shown: sorted, hidden: 0, open: true }
  const over = sorted.filter((agent) => agent.state === 'done' || agent.state === 'stopped')
  const recent = over.filter((agent) => now - agent.since < RECENT)
  // Folding a single line would save nothing.
  const keep = new Set(recent.length === over.length && most > 0 && over.length <= most + 1 ? over : recent.slice(0, most))
  const shown = sorted.filter((agent) => !over.includes(agent) || keep.has(agent))
  return { shown, hidden: sorted.length - shown.length, open: false }
}

/** Close enough to decide whether words fit, without asking the browser. */
export function textWidth(text, size = 12) {
  let em = 0
  for (const c of String(text)) em += c > '\u2e7f' ? 1 : /[A-Z0-9mw]/.test(c) ? 0.66 : 0.53
  return em * size
}

const showsTools = (agent) => agent.state === 'busy' && agent.tools.length > 0
/** Room for a name, a time and perhaps a row of tools. Nothing else is written on the map. */
function heights(agent, S, under) {
  if (agent.state === 'busy') return under + (S ? 36 : 34)
  if (agent.state === 'done') return S ? 66 : 84
  return S ? 74 : 70
}

export function layout(snapshot, width, { now = snapshot.at, open = new Set(), fill = 0 } = {}) {
  const S = width < NARROW
  const { groups, own } = groupAgents(snapshot.agents)
  groups.sort((a, b) => pressing(a.lines, now) - pressing(b.lines, now) || b.lines.length - a.lines.length)
  // With several coordinators, finished work gives way so that the next one's busy lines stay near the top.
  const most = groups.length > 1 ? 1 : SHOWN
  const folded = (lines, key, most) => ({ ...fold(lines, key, now, open, most), folds: fold(lines, key, now, new Set(), most).hidden > 0 })
  const sections = groups.map((group) => ({ ...group, ...folded(group.lines, group.hub.id, most) }))
  // Beside a coordinator's work, your own finished agents are off the main line, so they fold into one row.
  const mine = folded(own, 'own', groups.length ? 0 : SHOWN)
  const widest = Math.max(1, ...sections.map(({ shown }) => shown.length))
  const hubs = groups.length > 0
  const g = {
    W: width,
    S,
    edge: S ? 8 : 28,
    chamfer: S ? 12 : 34,
    flow: S ? 12 : 46,
    hubY: S ? 40 : 52,
    pad: S ? 14 : 20,
    gap: S ? Math.min(6, 32 / widest) : Math.min(9, 84 / widest)
  }
  // Without a coordinator nothing runs down the left, so the river moves over and the words get the room.
  g.river = Math.round(S ? (hubs ? 70 : 48) : Math.min(width * (hubs ? 0.46 : 0.4), hubs ? 440 : 380))
  // A crowded trunk gets thinner lines instead of a solid band.
  g.stroke = Math.min(S ? 4 : 6, Math.max(S ? 1.8 : 3, g.gap * 0.8))
  g.casing = Math.min(3, Math.max(0.8, (g.gap - g.stroke) * 2))
  const rows = []
  const stations = []
  const folds = []
  let y = g.hubY
  let bendAt = null

  const place = (agent, start, nested = []) => {
    // Everyone who broke off keeps a line that ends there; the next one branches off below it.
    agent.before.forEach((one, i) => {
      const room = g.river - g.flow / 2 - 74 - start.from
      // Short of where lines usually end, so that the branch has room to curve away.
      const end = S ? (start.stem?.x ?? Math.max(start.from + 2, g.river - 26)) : start.from + room / (agent.before.length - i + 1)
      rows.push({ agent: one, y, subs: [], ...start, end })
      start = { group: start.group, from: S ? end : end + 8, stem: { x: end, y } }
      y += 64 + (width < 250 ? 18 : 0)
    })
    const row = { agent, y, subs: [], ...start }
    // At the very narrowest a time can take two lines.
    // How far its words reach below the line. Two times need a second row, except where the panel is wide enough for both.
    const second = isLate(agent, now) && (!S || width < 420) ? 20 : 0
    const under = (S ? 40 : 26) + (showsTools(agent) ? 20 : 0) + second
    y += heights(agent, S, under) + (width < 250 ? 18 : 0)
    const branches = [
      ...(ended(agent.state) ? [] : agent.subs.map((sub) => ({ ...sub, state: sub.wait ? 'wait' : 'busy' }))),
      ...nested.map((one) => ({ ...one, agent: true }))
    ]
    const first = row.y + under + 24
    branches.slice(0, SUBS).forEach((sub, i) => row.subs.push({ ...sub, y: first + i * 28 }))
    if (branches.length) y += row.subs.length * 28 + 18
    if (branches.length > SUBS) {
      row.moreSubs = { count: branches.length - SUBS, y: first + SUBS * 28 }
      y += 24
    }
    rows.push(row)
  }
  const foldRow = (key, { hidden, open: isOpen, folds: any }) => {
    if (!hidden && !(isOpen && any)) return
    folds.push({ key, count: hidden, open: isOpen, y: y - (S ? 34 : 30), left: S ? null : (rows.findLast((row) => !row.stem)?.from ?? g.edge) + 8 })
    y += S ? 28 : 26
  }
  const active = (lines) => lines.filter((agent) => agent.state !== 'done' && agent.state !== 'stopped')
  const over = (lines) => lines.filter((agent) => agent.state === 'done' || agent.state === 'stopped')

  /** Agents you opened yourself: short lines of their own, clear of any trunk that passes on their left. */
  const placeOwn = (lines, passing) => {
    if (!lines.length) return
    if (rows.length || stations.length) y += S ? 14 : 24
    const from = Math.max(S ? g.edge + 6 : g.edge, passing + (S ? 9 : 30))
    for (const agent of lines) place(agent, { group: 'own', from })
    y += S ? 14 : 24
  }

  sections.forEach((section, i) => {
    const count = section.shown.length
    const span = Math.max(0, count - 1) * g.gap
    if (i > 0) y += S ? 12 : 20
    const at = { hub: section.hub, y, total: section.lines.length, left: g.edge, x: g.edge + (span + g.pad) / 2 }
    stations.push(at)
    y += S ? 52 : 72
    // The first line to leave is the one furthest right.
    const xOf = (index) => at.x + span / 2 - index * g.gap
    let index = 0
    const placeLines = (lines) => {
      for (const agent of lines) {
        const x = xOf(index) + (at.bend ? at.bend.by : 0)
        const chamfer = S ? Math.min(g.chamfer, g.river - 14 - x) : g.chamfer
        place(agent, { group: section.hub.id, index, x: xOf(index), top: at.y, bend: at.bend ?? null, chamfer, from: x + chamfer }, section.nested.get(agent.id))
        index++
      }
    }
    const [front, back] = [active(section.shown), over(section.shown)]
    const mineActive = i === 0 ? active(mine.shown) : []
    // Yours come after the coordinator's busy lines, or before them when yours need you more.
    const first = pressing(mineActive, now) < pressing(front, now)
    if (first) placeOwn(mineActive, xOf(0))
    placeLines(front)
    if (!first) {
      const passing = back.length ? xOf(front.length) : 0
      placeOwn(mineActive, passing)
    }
    // The river and the trunk each bend once, so the finished lines need a little more room above them.
    if (!S && back.length && front.length) y += 40
    // The trunk steps sideways once, where the ended lines begin and there is room for a clean bend.
    const last = rows.at(-1)
    if (!S && back.length && front.length && last.group === section.hub.id && y - last.y > 104) at.bend = { y: last.y + 24, by: 44 }
    if (i === sections.length - 1 && back.length && front.length) bendAt = rows.length
    placeLines(back)
    foldRow(section.hub.id, section)
  })
  if (!hubs) {
    y = S ? 40 : 118
    active(mine.shown).forEach((agent) => place(agent, { group: 'own', from: S ? 14 : g.edge }))
  }
  const tail = rows.length
  const mineOver = over(mine.shown)
  if (hubs) placeOwn(mineOver, 0)
  // Room for the river to bend between the busy lines and the finished ones.
  else if (tail > 0 && !S) y += 28
  if (!hubs) mineOver.forEach((agent) => place(agent, { group: 'own', from: S ? 14 : g.edge }))
  if (hubs && mine.hidden) y += S ? 10 : 16
  foldRow('own', mine)

  const height = Math.max(y - (S ? 18 : 6), g.hubY + 90, fill)
  // Finished lines are drawn left of the river, so beside a coordinator's it bends away from them.
  const turn = bendAt ?? tail
  const shift = !S && turn > 0 && rows[turn] ? { y: rows[turn].y - 94, by: bendAt !== null ? 44 : hubs ? -54 : -40 } : null
  const riverAt = (v) => (shift && v > shift.y + 40 ? g.river + shift.by : g.river)
  const lengthAt = (v, ms) => lengthFor(ms, S ? 18 : 34, width - riverAt(v) - g.flow / 2 - (S ? 18 : 44))
  return { ...g, rows, stations, folds, height, shift, riverAt, lengthAt, now }
}

export function countAgents(agents, now) {
  const { groups } = groupAgents(agents)
  const hubs = new Set(groups.map(({ hub }) => hub.id))
  const c = { wait: 0, busy: 0, fail: 0, latest: 0 }
  let hubBusy = false
  for (const agent of agents) {
    // Coordinators are stations, not trains, so the count matches the trains on the map.
    if (hubs.has(agent.id) && agent.state !== 'wait') {
      if (agent.state === 'busy') hubBusy = true
      continue
    }
    if (agent.state in c) c[agent.state]++
    if (agent.state === 'busy' && agent.eta > now) c.latest = Math.max(c.latest, agent.eta - now)
  }
  if (!c.wait && !c.busy && hubBusy) c.busy = 1
  return c
}
