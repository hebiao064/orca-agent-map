import { textFor } from '../shared/text.js'
import { NARROW, countAgents, layout } from './layout.js'
import { colourPicker, drawCard, drawMap, esc } from './map.js'

// One read runs one or two short orca commands, so these set what the open panel costs.
const REFRESH = 20_000
const AT_MOST = 5_000
const app = document.getElementById('app')
const live = document.getElementById('live')
const pickColours = colourPicker()

let language = 'auto'
let snapshot = null
let failing = false
let selected = null
let states = new Map()
let drawn = ''
const open = new Set()

const text = () => textFor(language, orca.locale)

function header(t, now) {
  const c = countAgents(snapshot.agents, now)
  const notes = [c.latest ? t.latest(c.latest) : '', c.late ? `<span class="late">${t.overCount(c.late)}</span>` : ''].filter(Boolean)
  const stale = failing ? `<p class="late">${t.stale(now - snapshot.at)} <button type="button" class="plain" data-retry>${t.retry}</button></p>` : ''
  return `<header class="head"><h1>${t.title(c)}</h1>${stale || (notes.length ? `<p>${notes.join(t.lang === 'en' ? ', ' : '，')}</p>` : '')}</header>`
}

function blank(title, hint, action = '') {
  return `<div class="blank"><svg width="150" height="64" viewBox="0 0 150 64" fill="none" aria-hidden="true"><path d="M92 -4h22v72H92z" fill="var(--water)"/><path d="M24 20v10q0 14 14 14h96" stroke="var(--dim)" stroke-width="3" stroke-linecap="round" stroke-dasharray="1 9"/><circle cx="24" cy="12" r="8" fill="var(--land)" stroke="var(--ink)" stroke-width="2.5"/></svg><b>${title}</b>${hint ? `<span>${hint}</span>` : ''}${action}</div>`
}

function footer(t) {
  const option = (value, name) => `<option value="${value}"${language === value ? ' selected' : ''}>${name}</option>`
  return `<footer class="foot"><label>${t.language}<select id="language">${option('auto', t.auto)}${option('zh', '中文')}${option('en', 'English')}</select></label></footer>`
}

function render() {
  const t = text()
  const now = Date.now()
  const width = document.documentElement.clientWidth
  document.documentElement.lang = t.lang
  document.title = t.map
  app.className = `${width < NARROW ? 'narrow' : ''} ${failing ? 'old' : ''} ${selected ? 'picked' : ''}`

  let html
  let card = null
  if (!snapshot) html = failing ? blank(t.unreadable, '', `<button type="button" class="go" data-retry>${t.retry}</button>`) : `<div class="blank" role="status">${t.loading}</div>`
  else if (!snapshot.agents.length) html = blank(t.empty, t.emptyHint)
  else {
    // The river runs to the bottom of the panel even when there are few lines.
    const fill = document.documentElement.clientHeight - (width < NARROW ? 124 : 44)
    const map = layout(snapshot, width, { now, open, fill })
    const colours = pickColours(snapshot.agents.map((agent) => agent.id))
    card = snapshot.agents.find((agent) => agent.id === selected) ?? null
    if (!card) selected = null
    html = `${header(t, now)}<main class="map" aria-label="${t.map}" style="height:${map.height}px">${drawMap(map, t, colours, selected)}${card ? `<section class="card" aria-label="${esc(card.name)}">${drawCard(card, snapshot.agents, t, now, colours(card.id))}</section>` : ''}</main>`
    if (card) app.dataset.place = JSON.stringify(placeOf(map, card))
  }
  html += footer(t)
  if (html === drawn) return
  drawn = html
  const active = document.activeElement
  const back = active && app.contains(active) ? active.id ? `#${active.id}` : ['id', 'fold'].filter((k) => active.dataset[k]).map((k) => `button[data-${k}="${CSS.escape(active.dataset[k])}"]`)[0] : null
  app.innerHTML = html
  if (card) place()
  if (back) app.querySelector(back)?.focus({ preventScroll: true })
}

/** Beside the line it describes, and below its branches, so the line stays readable. */
function placeOf(map, agent) {
  const row = map.rows.find((one) => one.agent.id === agent.id) ?? map.rows.find((one) => one.subs.some((sub) => sub.id === agent.id))
  if (!row) return { left: map.S ? 10 : 40, top: (map.stations.find(({ hub }) => hub.id === agent.id)?.y ?? map.hubY) + 18 }
  const last = row.subs.at(-1)
  const under = last ? last.y + 18 : row.y + (map.S ? 76 : agent.state === 'busy' ? 56 : 36)
  return { left: map.S ? 10 : Math.min(map.riverAt(row.y) + map.flow / 2 + 16, map.W - 286), top: under }
}

function place() {
  const at = JSON.parse(app.dataset.place)
  const card = app.querySelector('.card')
  card.style.left = `${at.left}px`
  card.style.top = `${at.top}px`
  const map = app.querySelector('.map')
  map.style.height = `${Math.max(map.offsetHeight, at.top + card.offsetHeight + 12)}px`
}

function announce(next) {
  const t = text()
  const said = next.agents
    .filter((agent) => states.has(agent.id) && states.get(agent.id) !== agent.state && agent.state !== 'busy')
    .map((agent) => `${agent.name}, ${t.states[agent.state]}`)
  if (said.length) live.textContent = said.join('; ')
  states = new Map(next.agents.map((agent) => [agent.id, agent.state]))
}

let reading = null
let readAt = -Infinity
let again = false
let timer = 0
function readIn(ms) {
  clearTimeout(timer)
  timer = setTimeout(refresh, ms)
}
function refresh() {
  // Orca closes a hidden panel; this covers a window that is minimised or behind another tab.
  if (document.hidden) return readIn(REFRESH)
  if (reading) return reading
  readAt = Date.now()
  reading = orca.plugin
    .request('map.read', {}, { timeoutMs: 30_000 })
    .then((next) => {
      failing = false
      announce(next)
      snapshot = next
    })
    .catch(() => {
      failing = true
    })
    .finally(() => {
      reading = null
      render()
      readIn(again ? AT_MOST : REFRESH)
      again = false
    })
  return reading
}
/** After a status change: soon, but never more often than every few seconds however busy the agents are. */
const refreshSoon = () => {
  if (reading) again = true
  else readIn(Math.max(800, readAt + AT_MOST - Date.now()))
}

function choose(id) {
  selected = selected === id ? null : id
  render()
  if (selected) app.querySelector('.card')?.scrollIntoView({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
}

app.addEventListener('click', (event) => {
  const at = (selector) => event.target.closest(selector)
  if (at('[data-retry]')) return void refresh()
  if (at('[data-close]')) return void close()
  if (at('.card') || at('.foot')) return
  const folded = at('[data-fold]')
  if (folded) {
    const key = folded.dataset.fold
    open.has(key) ? open.delete(key) : open.add(key)
    return render()
  }
  const target = at('[data-id]')
  if (target) choose(target.dataset.id)
  else if (selected) choose(selected)
})
function close() {
  const id = selected
  selected = null
  render()
  app.querySelector(`button[data-id="${CSS.escape(id)}"]`)?.focus({ preventScroll: true })
}
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && selected) close()
})
app.addEventListener('change', (event) => {
  if (event.target.id !== 'language') return
  language = event.target.value
  render()
  orca.settings.set('language', language).catch(() => {})
})

async function readLanguage() {
  language = (await orca.settings.get('language').catch(() => null)) ?? 'auto'
  render()
}
orca.settings.onDidChange(readLanguage)
orca.on('agent.status.changed', refreshSoon)
orca.on('theme', () => render())
document.addEventListener('visibilitychange', () => document.hidden || refreshSoon())
new ResizeObserver(() => render()).observe(document.documentElement)
// Keeps "3 minutes" honest between reads.
setInterval(render, 20_000)

await readLanguage()
await refresh()
