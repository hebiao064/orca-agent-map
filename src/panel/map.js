// Draws a layout as SVG lines with HTML labels on top.
import { ended, isLate, textWidth } from './layout.js'
import { agentKey, agentName } from '../shared/agents.js'
import { feel } from '../shared/scale.js'
import { LOGOS, TINTS, TOOL_LOGOS } from './logos.js'

export const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])

const ICONS = {
  search: '<circle cx="7" cy="7" r="4.5"/><path d="M10.4 10.4L14 14"/>',
  edit: '<path d="M3 13l.6-2.8L10.8 3 13 5.2 5.8 12.4z"/>',
  read: '<path d="M4 2.5h5.5L12 5v8.5H4zM6 7.5h4M6 10h4"/>',
  shell: '<path d="M3 5l3 3-3 3M8 12h5"/>',
  image: '<rect x="2.5" y="3" width="11" height="10" rx="1.5"/><path d="M3 11l3-3 5 5"/>',
  draw: '<path d="M13.5 2.5L7.6 8.6M7.6 8.6c-2-.8-3.8.4-3.8 2.3 0 1.1-.6 1.9-1.6 2.3 3 .9 6.7 0 6.6-2.7 0-.9-.5-1.6-1.2-1.9z"/>',
  git: '<circle cx="4.5" cy="3.8" r="1.8"/><circle cx="4.5" cy="12.2" r="1.8"/><circle cx="11.5" cy="5" r="1.8"/><path d="M4.5 5.6v4.8M11.5 6.8c0 2.6-4 1.8-6.2 3.9"/>',
  xcode: '<path d="M3 13l6.5-6.5M8 3.5L12.5 8 14 6.5 9.5 2z"/>',
  agents: '<circle cx="4" cy="4" r="2"/><circle cx="12" cy="12" r="2"/><path d="M4 6v3a3 3 0 0 0 3 3h3"/>',
  other: '<circle cx="8" cy="8" r="2.5"/>'
}
const mark = (key, size) => `<svg width="${size}" height="${size}" aria-hidden="true"><use href="#logo-${key}"/></svg>`

/** The colour of an agent without colours of its own: always the same one for the same name. */
function hueOf(kind) {
  const hues = Object.values(TINTS)
  let sum = 0
  for (const c of String(kind)) sum = (sum * 31 + c.codePointAt(0)) % 9973
  return hues[sum % hues.length]
}

/** Which agent this is, before its name. One without a known logo gets its first letter. */
function logo(kind) {
  if (!kind) return ''
  const name = esc(agentName(kind))
  const key = agentKey(kind)
  const known = Object.hasOwn(LOGOS, key ?? '')
  const hue = known ? TINTS[key] : hueOf(kind)
  const tint = hue === undefined ? '' : ` style="--h:${hue}"`
  return known
    ? `<span class="logo${tint && ' tint'}" title="${name}"${tint}>${mark(key, 14)}</span>`
    : `<span class="logo tint letter" title="${name}"${tint} aria-hidden="true">${esc([...agentName(kind)][0])}</span>`
}

function icon(tool) {
  const key = Object.hasOwn(TOOL_LOGOS, tool) ? tool : agentKey(tool)
  if (Object.hasOwn(TOOL_LOGOS, key ?? '') || Object.hasOwn(LOGOS, key ?? '')) return `<span class="ic own${TINTS[key] ? ' tint' : ''}"${TINTS[key] ? ` style="--h:${TINTS[key]}"` : ''}>${mark(key, 11)}</span>`
  return `<span class="ic"><svg width="10" height="10" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[tool] ?? ICONS.other}</svg></span>`
}

/** A polyline with rounded corners. */
export function rounded(points, radius) {
  let d = `M${points[0]}`
  for (let i = 1; i < points.length - 1; i++) {
    const [a, b, c] = [points[i - 1], points[i], points[i + 1]]
    const before = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1
    const after = Math.hypot(c[0] - b[0], c[1] - b[1]) || 1
    const r = Math.min(radius, before / 2, after / 2)
    d += `L${b[0] - ((b[0] - a[0]) / before) * r} ${b[1] - ((b[1] - a[1]) / before) * r}`
    d += `Q${b} ${b[0] + ((c[0] - b[0]) / after) * r} ${b[1] + ((c[1] - b[1]) / after) * r}`
  }
  return `${d}L${points.at(-1)}`
}

const LINES = 8
/** Each agent keeps its colour for as long as it is listed, whatever order it is drawn in. */
export function colourPicker() {
  const held = new Map()
  return (ids) => {
    for (const id of [...held.keys()]) if (!ids.includes(id)) held.delete(id)
    for (const id of ids) {
      if (held.has(id)) continue
      const used = [...held.values()]
      const load = Array.from({ length: LINES }, (_, n) => used.filter((u) => u === n).length)
      held.set(id, load.indexOf(Math.min(...load)))
    }
    return (id) => `var(--l${held.get(id) ?? 0})`
  }
}

export function timeText(agent, t, now) {
  const for_ = Math.max(0, now - agent.since)
  if (agent.state === 'wait') return t.waiting(for_)
  if (agent.state === 'fail') return t.failed(for_)
  if (agent.state === 'stopped') return t.stopped(for_)
  if (agent.state === 'done') return t.finished(for_)
  if (agent.eta === null) return t.running(Math.max(0, now - (agent.start ?? agent.since)))
  return isLate(agent, now) ? t.over(now - agent.eta) : t.left(agent.eta - now)
}

const soft = (colour, percent) => `color-mix(in srgb,${colour} ${percent}%,var(--land))`
const line = (d, stroke, width, dash) => `<path class="ln" d="${d}" stroke="${stroke}" stroke-width="${width}"${dash ? ` stroke-dasharray="${dash}"` : ''}/>`

function background(m, t) {
  const { W, S, height: H, river, shift } = m
  const half = m.flow / 2
  const edge = (dx) =>
    shift
      ? [[river + dx, -20], [river + dx, shift.y - 8 + (dx > 0 ? 18 : 0)], [river + shift.by + dx, shift.y + 46 + (dx > 0 ? 18 : 0)], [river + shift.by + dx, H + 30]]
      : [[river + dx, -20], [river + dx, H + 30]]
  const water = `<path d="${rounded(edge(-half), 30)}L${rounded(edge(half).reverse(), 30).slice(1)}Z" fill="var(--water)"/>`
  if (S) return water
  // A park, where no line needs the space: beside the first ended line that has room next to it.
  const spot = m.rows.find((row, i) => ended(row.agent.state) && (!m.rows[i + 1] || ended(m.rows[i + 1].agent.state)))
  const py = spot ? spot.y + 24 : null
  const park = py
    ? `<path d="${rounded([[W + 20, py - 66], [W - 150, py - 66], [W - 226, py + 10], [W - 226, py + 40], [W - 160, py + 106], [W + 20, py + 106]], 24)}Z" fill="var(--park)"/>`
    : ''
  return `${water}${park}<text x="${m.riverAt(H)}" y="${H - 12}" text-anchor="middle" class="now">${t.now}</text>`
}

function train(agent, x, y, S) {
  if (agent.state === 'wait') {
    const r = S ? 9 : 11
    return `<circle cx="${x}" cy="${y}" r="${r}" fill="var(--wait)" stroke="var(--land)" stroke-width="2.5"/><g transform="translate(${x - r * 0.73} ${y - r * 0.73}) scale(${r / 11})" stroke="var(--on)" stroke-width="1.7" stroke-linecap="round" fill="none"><path d="M6 6.4a2 2 0 1 1 2.9 1.8c-.6.3-.9.7-.9 1.3"/><path d="M8 11.7v.01" stroke-width="2.1"/></g>`
  }
  const [w, h] = S ? [20, 12] : [30, 16]
  return `<rect x="${x - w / 2}" y="${y - h / 2}" width="${w}" height="${h}" rx="${h / 2}" fill="var(--ink)" stroke="var(--land)" stroke-width="2.5"/><circle class="lamp" cx="${x + w / 4}" cy="${y}" r="${S ? 2 : 2.5}" fill="var(--land)"/>`
}

function terminus(agent, x, y, colour) {
  if (agent.state === 'done') return `<circle cx="${x}" cy="${y}" r="8" fill="var(--land)" stroke="${colour}" stroke-width="2"/><path d="M${x - 3.5} ${y + 0.3}l2.5 2.5 4.5-5" class="mark" stroke="var(--ink)"/>`
  if (agent.state === 'fail') return `<rect x="${x - 8}" y="${y - 8}" width="16" height="16" rx="4" fill="var(--land)" stroke="var(--fail)" stroke-width="2"/><path d="M${x - 3} ${y - 3}l6 6m0-6l-6 6" class="mark" stroke="var(--fail)"/>`
  return `<circle cx="${x}" cy="${y}" r="8" fill="var(--land)" stroke="var(--dim)" stroke-width="2"/><path d="M${x - 3} ${y}h6" class="mark" stroke="var(--dim)"/>`
}

/** Where one agent broke off and the next took over. Grey, because it is dealt with. */
function handover({ state }, x, y, S) {
  const r = S ? 5 : 7
  const a = S ? 1.8 : 2.6
  return `<rect x="${x - r}" y="${y - r}" width="${r * 2}" height="${r * 2}" rx="${state === 'fail' ? r * 0.5 : r}" fill="var(--land)" stroke="var(--dim)" stroke-width="${S ? 1.5 : 1.8}"/><path d="${state === 'fail' ? `M${x - a} ${y - a}l${a * 2} ${a * 2}m0-${a * 2}l-${a * 2} ${a * 2}` : `M${x - a} ${y}h${a * 2}`}" class="mark" stroke="var(--dim)" style="stroke-width:${S ? 1.4 : 1.7}"/>`
}

function drawRow(m, row, colours, t, selected) {
  const { S, now } = m
  const { agent, y } = row
  const colour = colours(agent.id)
  const last = agent.before.at(-1)
  const half = m.flow / 2
  const river = m.riverAt(y)
  const { from } = row
  const over = ended(agent.state)
  const end = over ? (S ? river - 12 : Math.max(from + 60, river - half - 14 - feel(now - agent.since) * 60)) : river
  const points = [[from, y], [end, y]]
  if (row.top !== undefined) {
    // Down the coordinator's trunk, then off to the right.
    const by = row.bend?.by ?? 0
    const slant = (row.x - m.edge) * 0.414
    points.unshift([row.x, row.top], ...(row.bend ? [[row.x, row.bend.y - slant], [row.x + by, row.bend.y + by - slant]] : []), [row.x + by, y - row.chamfer])
  }
  const path = rounded(points, S ? 9 : 20)

  const late = isLate(agent, now)
  const length = agent.eta !== null && !late ? m.lengthAt(y, agent.eta - now) : 0
  const stop = river + half + length
  let art = line(path, 'var(--land)', m.stroke + m.casing)
  if (length) art += line(`M${river} ${y}H${stop}`, soft(colour, 34), m.stroke) + `<circle class="st" cx="${stop}" cy="${y}" r="${S ? 5 : 6.5}" style="stroke:${colour}" stroke-width="2.5"/>`
  else if (!over) art += line(`M${river + (S ? 17 : 22)} ${y}h${S ? 32 : 84}`, late ? 'var(--wait)' : soft(colour, 60), S ? 3 : 5, `1 ${S ? 8 : 10}`)
  // An agent that gave no estimate says so, instead of getting a guessed one.
  if (agent.state === 'busy' && agent.eta === null) art += `<text x="${river + (S ? 58 : 118)}" y="${y + 4}">${t.unreported}</text>`
  let labels = ''

  if (row.subs.length) {
    const vx = S ? Math.min(from - 1 + (row.top === undefined ? 8 : 0), river - 9) : from + (river - from) * 0.5
    const c = S ? 7 : 18
    for (const sub of row.subs) {
      const subLate = sub.eta !== null && sub.eta < now
      const subLength = sub.eta !== null && !subLate ? m.lengthAt(sub.y, sub.eta - now) * 0.4 : S ? 16 : 34
      const known = sub.eta !== null && !subLate
      const subOver = ended(sub.state)
      const tip = subOver ? river : river + half + subLength
      const w = S ? 2 : 2.5
      art += line(rounded([[vx - (S ? 6 : 14), y], [vx, y + (S ? 6 : 14)], [vx, sub.y - c], [vx + c, sub.y], [river, sub.y]], S ? 6 : 12), soft(colour, subOver ? 45 : 100), w)
      if (!subOver) art += line(`M${river} ${sub.y}H${tip}`, soft(colour, 50), w, known ? '' : '1 5')
      art += `<rect${subOver ? '' : ' class="lamp"'} x="${river - (S ? 5 : 7)}" y="${sub.y - 3.5}" width="${S ? 10 : 14}" height="7" rx="3.5" fill="${sub.state === 'wait' ? 'var(--wait)' : subOver ? soft(colour, 45) : colour}"/>`
      if (known && !subOver) art += `<circle class="st" cx="${tip}" cy="${sub.y}" r="3.5" style="stroke:${colour}" stroke-width="2"/>`
      const left = tip + (S ? 9 : 11)
      let time = sub.agent && (subOver || sub.state === 'wait') ? timeText(sub, t, now) : known ? t.subLeft(sub.eta - now) : t.running(now - (sub.start ?? now))
      // How long it has run matters less than what it is, so the name wins the space.
      if (sub.state !== 'wait' && !known && textWidth(sub.name) + textWidth(time) + 40 > m.W - left) time = ''
      const target = sub.agent ? sub.id : agent.id
      labels += `<button type="button" class="lb sub ${selected === agent.id || selected === target ? 'on' : ''}" tabindex="${sub.agent ? 0 : -1}" data-id="${esc(target)}" title="${esc(sub.name)}" style="left:${left}px;top:${sub.y - 9}px;max-width:${m.W - left - 8}px">${sub.agent ? logo(sub.kind) : ''}${sub.tool && !(S && sub.agent) ? icon(sub.tool) : ''}<b>${esc(sub.name)}</b>${time ? `<em>${time}</em>` : ''}</button>`
    }
    if (row.moreSubs) labels += `<span class="lb rest" style="left:${river + half + (S ? 10 : 16)}px;top:${row.moreSubs.y - 14}px">${t.moreSubs(row.moreSubs.count)}</span>`
  }

  // The words need no room on the line, so they stay when the mark does not fit.
  const free = end - (over ? 8 : S ? 10 : 15) - from
  const change = last && free > 11 ? from + (S ? free / 2 : 18) : null
  const own = agent.state === 'done' || agent.state === 'stopped' ? soft(colour, 45) : colour
  if (change) art += line(rounded([...points.slice(0, -1), [change, y]], S ? 9 : 20), soft(colours(last.id), 45), m.stroke) + line(`M${change} ${y}H${end}`, own, m.stroke) + handover(last, change, y, S)
  else art += line(path, own, m.stroke)
  if (!S && agent.steps.length) {
    const [a, b] = [(change ?? from) + 26, over ? end - 26 : river - half - 34]
    const steps = b > a ? agent.steps.slice(-3) : []
    let room = river - half - 12
    for (let i = steps.length - 1; i >= 0; i--) {
      const sx = steps.length > 1 ? a + (i * (b - a)) / (steps.length - 1) : (a + b) / 2
      art += `<circle class="stop" cx="${sx}" cy="${y}" r="2.8"/>`
      // The newest step is already spelled out beside the train. Older ones are named only if they fit whole.
      if (over || i === steps.length - 1) continue
      const wide = textWidth(steps[i])
      const tx = Math.max(from - 8, Math.min(sx - wide / 2, room - wide))
      if (tx + wide > room) continue
      art += `<text x="${tx}" y="${y - 12}">${esc(steps[i])}</text>`
      room = tx - 14
    }
  }
  art += over ? terminus(agent, end, y, colour) : train(agent, river, y, S)
  art += `<path class="hit" data-id="${esc(agent.id)}" d="M${from} ${y}H${over ? end : Math.max(stop, river + 60)}"/>`

  const left = over && !S ? from + 8 : river + half + (S ? 10 : 16)
  const width = over && !S ? river - half - left - 6 : m.W - left - (S ? 8 : 14)
  const time = `<span class="tm${late ? ' late' : ''}">${timeText(agent, t, now)}</span>`
  const took = agent.state === 'done' && agent.start ? t.took(agent.since - agent.start) : ''
  const say = agent.state === 'done' ? (S ? '' : took) : agent.say
  // Beside a running train the time shares the name's line; everywhere else it needs a line of its own.
  const inline = !S && !over
  let space = width
  const fitting = agent.tools.filter((tool) => (space -= 30 + (!S || tool === agent.tool ? textWidth(t.tool(tool), 12.5) : 0)) > -10)
  const tools = agent.state === 'busy' && fitting.length
    ? `<span class="tl">${fitting.map((tool) => `<i class="${tool === agent.tool ? 'use' : ''}" title="${esc(tool === agent.tool ? t.using(t.tool(tool)) : t.tool(tool))}">${icon(tool)}${!S || tool === agent.tool ? esc(t.tool(tool)) : ''}</i>`).join('')}</span>`
    : ''
  const aria = `${agent.name}, ${agent.kind ? `${agentName(agent.kind)}, ` : ''}${t.states[agent.state]}, ${timeText(agent, t, now)}${last ? `, ${t.tookOver(agentName(last.kind), last.state)}` : ''}`
  // Before its branches, so the keyboard reaches them in reading order.
  labels = `<button type="button" class="lb ${agent.state}${over && S ? ' tight' : ''} ${selected === agent.id ? 'on' : ''}" data-id="${esc(agent.id)}" aria-label="${esc(aria)}" aria-expanded="${selected === agent.id}" style="left:${left}px;top:${y - (over && S ? 19 : 31)}px;width:${width}px"><span class="n">${logo(agent.kind)}<b title="${esc(agent.name)}">${esc(agent.name)}</b>${inline ? time : ''}</span><span class="x">${inline ? '' : time}${last ? `<span class="h">${esc(t.tookOver(agentName(last.kind), last.state))}</span>` : ''}${say ? `<span class="p">${esc(say)}</span>` : ''}${tools}</span></button>` + labels
  const on = selected === agent.id || row.subs.some((sub) => sub.agent && sub.id === selected)
  return { art: `<g class="g ${on ? 'on' : ''}">${art}</g>`, labels }
}

function station(m, { left, x, y, hub }) {
  const w = (x - left) * 2
  const h = m.pad
  const wait = hub.state === 'wait'
  return `<rect x="${left}" y="${y - h / 2}" width="${w}" height="${h}" rx="${h / 2}" fill="${wait ? 'var(--wait)' : 'var(--land)'}" stroke="${wait ? 'var(--wait)' : 'var(--ink)'}" stroke-width="${m.S ? 2 : 2.5}"/>`
}

export function drawMap(m, t, colours, selected) {
  let art = ''
  // Labels go in reading order, whatever is drawn on top, so the keyboard follows the map downwards.
  const labels = []
  // Drawn last to first, so the line that leaves the trunk first lies on top.
  for (const row of [...m.rows].reverse()) {
    const drawn = drawRow(m, row, colours, t, selected)
    art += drawn.art
    labels.push({ y: row.y, html: drawn.labels })
  }
  for (const at of m.stations) {
    art += station(m, at)
    const top = at.y - (m.S ? 29 : 35)
    const width = m.S ? m.W - at.left - 8 : m.river - m.flow / 2 - at.left - 10
    const wait = at.hub.state === 'wait' ? `<span class="tm late">${t.waiting(m.now - at.hub.since)}</span>` : ''
    labels.push({
      y: at.y,
      html: `<button type="button" class="lb hub ${selected === at.hub.id ? 'on' : ''}" data-id="${esc(at.hub.id)}" aria-expanded="${selected === at.hub.id}" aria-label="${esc(`${at.hub.name}, ${t.dispatched(at.total)}${at.hub.state === 'wait' ? `, ${t.waiting(m.now - at.hub.since)}` : ''}`)}" style="left:${at.left}px;top:${top}px;width:${width}px">${logo(at.hub.kind)}<b title="${esc(at.hub.name)}">${esc(at.hub.name)}</b>${wait}</button>`
    })
  }
  for (const one of m.folds) {
    const left = one.left ?? m.flow / 2 + m.riverAt(one.y) + 10
    labels.push({ y: one.y, html: `<button type="button" class="lb more" data-fold="${esc(one.key)}" aria-expanded="${one.open}" style="left:${left}px;top:${one.y}px">${one.open ? t.less : one.key === 'own' && m.stations.length ? t.others(one.count) : t.more(one.count)}</button>` })
  }
  labels.sort((a, b) => a.y - b.y)
  return `<svg class="m" width="${m.W}" height="${m.height}" viewBox="0 0 ${m.W} ${m.height}" aria-hidden="true">${background(m, t)}${art}</svg>${labels.map(({ html }) => html).join('')}`
}

export function drawCard(agent, all, t, now, colour) {
  const parent = all.find((one) => one.id === agent.parent)
  const started = all.filter((one) => one.parent === agent.id).length
  const row = (name, value) => (value ? `<dt>${name}</dt><dd>${value}</dd>` : '')
  const spent = agent.start ? (ended(agent.state) ? agent.since : now) - agent.start : null
  const timing = ended(agent.state)
    ? [spent > 0 ? t.took(spent, agent.plan) : '']
    : [spent >= 0 && spent !== null ? t.elapsed(spent) : '', agent.plan ? t.plan(agent.plan) : t.noPlan].filter(Boolean)
  const steps = agent.steps.filter((text, i) => i < agent.steps.length - 1 || text !== agent.say).slice(-5)
  // Its predecessors, with what stopped each of them.
  const earlier = agent.before.map((one) => `${esc([agentName(one.kind), one.name === agent.name ? '' : one.name].filter(Boolean).join(' · '))}<br><span class="when">${[timeText(one, t, now), esc(one.say)].filter(Boolean).join(t.lang === 'en' ? ': ' : '：')}</span>`).join('<br>')
  return `<h2>${logo(agent.kind)}<span>${esc(agent.name)}</span><button type="button" class="plain" data-close>${t.close}</button></h2>
<p class="when ${agent.state}${isLate(agent, now) ? ' wait' : ''}">${timeText(agent, t, now)}</p>
${agent.say || steps.length ? `<ol style="--c:${colour}">${steps.map((text) => `<li>${esc(text)}</li>`).join('')}${agent.say ? `<li class="last">${esc(agent.say)}</li>` : ''}</ol>` : ''}
<dl>${row(t.task, agent.task && agent.task !== agent.name ? esc(agent.task) : '')}${started ? row(t.map, t.dispatched(started)) : ''}${row(t.before, earlier)}${row(t.timing, timing.join(t.lang === 'en' ? ', ' : '，'))}${row(t.tools, agent.tools.map((tool) => esc(tool === agent.tool ? t.using(t.tool(tool)) : t.tool(tool))).join(t.lang === 'en' ? ', ' : '、'))}${row(t.where, esc(agent.workspace))}${row(t.type, esc(`${agentName(agent.kind)} ${agent.chat ? t.chat : t.terminal}`))}${row(t.by, parent && esc(parent.name))}</dl>`
}
