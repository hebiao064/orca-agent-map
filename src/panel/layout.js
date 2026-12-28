// Where everything goes. Pure numbers, so it can be tested without a browser.
import { lengthFor } from '../shared/scale.js'

export const NARROW = 720
const RANK = { wait: 0, fail: 1, busy: 2, stopped: 3, done: 4 }
const RECENT = 12 * 60 * 60_000
const SHOWN = 3
const SUBS = 5

export const ended = (state) => state === 'done' || state === 'fail' || state === 'stopped'
export const isLate = (agent, now) => agent.state === 'busy' && agent.eta !== null && agent.eta < now

function order(a, b, now) {
  // What needs a look comes first: waiting, failed, late, then the rest.
  return RANK[a.state] - RANK[b.state] || isLate(b, now) - isLate(a, now) || (ended(a.state) ? b.since - a.since : (a.start ?? a.since) - (b.start ?? b.since))
}

/** Groups agents under whoever started them: each starter is a station, each agent a line. */
export function groupAgents(agents) {
  const byId = new Map(agents.map((agent) => [agent.id, agent]))
  const topOf = (agent) => {
    const seen = new Set()
    let at = agent
    while (at.parent && byId.has(at.parent) && !seen.has(at.id)) {
      seen.add(at.id)
      at = byId.get(at.parent)
    }
    return at
  }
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
  const groups = [...hubs.values()].sort((a, b) => b.lines.length - a.lines.length)
  return { groups, own }
}

function fold(lines, key, now, open) {
  const sorted = [...lines].sort((a, b) => order(a, b, now))
  if (open.has(key)) return { shown: sorted, hidden: 0, open: true }
  const over = sorted.filter((agent) => agent.state === 'done' || agent.state === 'stopped')
  const recent = over.filter((agent) => now - agent.since < RECENT)
  // Folding a single line would save nothing.
  const keep = new Set(recent.length === over.length && over.length <= SHOWN + 1 ? over : recent.slice(0, SHOWN))
  const shown = sorted.filter((agent) => !over.includes(agent) || keep.has(agent))
  return { shown, hidden: sorted.length - shown.length, open: false }
}

/** Close enough to decide whether words fit, without asking the browser. */
export function textWidth(text, size = 12) {
  let em = 0
  for (const c of String(text)) em += c > '\u2e7f' ? 1 : /[A-Z0-9mw]/.test(c) ? 0.66 : 0.53
  return em * size
}

function heights(agent, S, room) {
  if (agent.state === 'busy') return S ? 112 : 96
  if (agent.state === 'wait') return S ? (textWidth(agent.say) > room ? 112 : 96) : 92
  if (agent.state === 'fail') return S ? 80 : 88
  return S ? 66 : 84
}

export function layout(snapshot, width, { now = snapshot.at, open = new Set(), fill = 0 } = {}) {
  const S = width < NARROW
  const { groups, own } = groupAgents(snapshot.agents)
  const most = Math.max(1, ...groups.map(({ lines, hub }) => fold(lines, hub.id, now, open).shown.length))
  const ownFold = fold(own, 'own', now, open)
  const linksBelow = Math.max(0, groups.length - 1)
  const trunk = linksBelow + ownFold.shown.length
  const g = {
    W: width,
    S,
    chamfer: S ? 12 : 34,
    flow: S ? 12 : 46,
    hubY: S ? 40 : 52,
    youX: S ? 14 : 48,
    hubX: S ? 51 : 152,
    gap: S ? Math.min(6, 32 / most) : Math.min(9, 84 / most),
    youGap: S ? Math.min(6, 14 / Math.max(1, trunk)) : Math.min(9, 56 / Math.max(1, trunk))
  }
  // A crowded trunk gets thinner lines instead of a solid band.
  const tightest = Math.min(g.gap, g.youGap)
  g.stroke = Math.min(S ? 4 : 6, Math.max(S ? 1.8 : 3, tightest * 0.8))
  g.casing = Math.min(3, Math.max(0.8, (tightest - g.stroke) * 2))
  const rows = []
  const stations = []
  const folds = []
  let y = groups.length || own.length ? (S ? 92 : 124) : g.hubY + 60

  const place = (agent, group, index, count, nested = []) => {
    const row = { agent, y, group, index, count, subs: [] }
    // At the very narrowest a time can take two lines.
    y += heights(agent, S, width - 110) + (width < 250 ? 18 : 0)
    const branches = [
      ...(ended(agent.state) ? [] : agent.subs.map((sub) => ({ ...sub, state: sub.wait ? 'wait' : 'busy' }))),
      ...nested.map((one) => ({ ...one, agent: true }))
    ]
    branches.slice(0, SUBS).forEach((sub, i) => row.subs.push({ ...sub, y: row.y + (S ? 100 : 84) + i * 28 }))
    if (branches.length) y += (S ? 6 : 6) + row.subs.length * 28 + 12
    if (branches.length > SUBS) {
      row.moreSubs = { count: branches.length - SUBS, y: row.y + (S ? 100 : 84) + SUBS * 28 }
      y += 24
    }
    rows.push(row)
  }
  const foldRow = (key, hidden, isOpen, folded) => {
    if (!hidden && !(isOpen && folded)) return
    folds.push({ key, count: hidden, open: isOpen, y: y - (S ? 34 : 30) })
    y += S ? 28 : 26
  }

  groups.forEach((group, i) => {
    if (i > 0) y += S ? 20 : 26
    const hubY = i === 0 ? g.hubY : y - (S ? 8 : 6)
    if (i > 0) y = hubY + (S ? 52 : 72)
    const { shown, hidden, open: isOpen } = fold(group.lines, group.hub.id, now, open)
    stations.push({ hub: group.hub, x: g.hubX, y: hubY, count: shown.length, first: i === 0 })
    const from = rows.length
    shown.forEach((agent, k) => place(agent, group.hub.id, k, shown.length, group.nested.get(agent.id)))
    foldRow(group.hub.id, hidden, isOpen, fold(group.lines, group.hub.id, now, new Set()).hidden)
    // The trunk steps sideways once, only where there is room for a clean bend.
    if (!S) {
      for (let k = from + Math.floor(shown.length / 2); k > from && k < rows.length - 1; k--) {
        if (rows[k + 1].y - rows[k].y > 112) {
          stations.at(-1).bend = { after: k - from, y: rows[k].y + 24, by: 44 }
          break
        }
      }
    }
  })
  const ownFrom = rows.length
  if (groups.length && ownFold.shown.length) y += S ? 0 : 26
  ownFold.shown.forEach((agent, k) => place(agent, 'you', linksBelow + k, trunk))
  foldRow('own', ownFold.hidden, ownFold.open, fold(own, 'own', now, new Set()).hidden)

  const height = Math.max(y - (S ? 18 : 6), g.hubY + 90, fill)
  const river = Math.round(S ? 86 : Math.min(width * 0.52, 470))
  const shift = !S && groups.length && rows[ownFrom] ? { y: rows[ownFrom].y - 94, by: -54 } : null
  const riverAt = (v) => (shift && v > shift.y + 40 ? river + shift.by : river)
  const lengthAt = (v, ms) => lengthFor(ms, S ? 18 : 34, width - riverAt(v) - g.flow / 2 - (S ? 18 : 44))
  return { ...g, rows, stations, folds, height, river, shift, riverAt, lengthAt, trunk, linksBelow, now }
}

export function countAgents(agents, now) {
  const { groups, own } = groupAgents(agents)
  const hubs = new Set(groups.map(({ hub }) => hub.id))
  const c = { wait: 0, busy: 0, fail: 0, late: 0, total: own.length, latest: 0 }
  let hubBusy = false
  for (const agent of agents) {
    // Coordinators are stations, not trains, so the count matches the trains on the map.
    if (hubs.has(agent.id) && agent.state !== 'wait') {
      if (agent.state === 'busy') hubBusy = true
      continue
    }
    if (agent.state in c) c[agent.state]++
    if (isLate(agent, now)) c.late++
    else if (agent.state === 'busy' && agent.eta) c.latest = Math.max(c.latest, agent.eta - now)
  }
  if (!c.wait && !c.busy && hubBusy) c.busy = 1
  return c
}
