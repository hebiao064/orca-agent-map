import { textFor } from '../shared/text.js'
import { NARROW, countAgents, everyone, layout, seenFrom, splitByPlace, unfinished } from './layout.js'
import { colourPicker, drawCard, drawMap, esc } from './map.js'
import { SPRITE } from './logos.js'
import { patch } from './patch.js'
import { createRefresher } from './refresh.js'

const MINUTE = 60_000
/** Minutes between timed reads; 0 reads only when something happens. */
const INTERVALS = [1, 5, 15, 30, 0]
const LOOK = 1_000
/** Opening usually takes less than this. Only a slower one says that it is loading. */
const PATIENCE = 500
const app = document.getElementById('app')
const tools = document.getElementById('tools')
const live = document.getElementById('live')
const pickColours = colourPicker()
document.body.insertAdjacentHTML('beforeend', SPRITE)

let language = 'auto'
let scope = 'workspace'
let interval = 5
let hideDone = false
let snapshot = null
let failing = false
let selected = null
let missed = null
let states = new Map()
let drawn = ''
const open = new Set()

const text = () => textFor(language, orca.locale)

/** The agents to draw, those left out because they work elsewhere, and how many have finished. */
function inView() {
  const { agents, focused } = snapshot
  const { here, elsewhere } = focused ? splitByPlace(agents) : { here: agents, elsewhere: [] }
  const all = scope === 'all' ? agents : here
  const open = unfinished(all)
  return { all, shown: hideDone ? open : all, done: all.length - open.length, others: scope === 'all' ? [] : elsewhere, whole: scope === 'all' && elsewhere.length > 0 }
}

function links(t, now, view, look = 'link') {
  const done = view.done ? `<button type="button" class="${look}" id="done">${hideDone ? t.showDone(view.done) : t.hideDone}</button>` : ''
  const both = scopeLink(t, now, view, look) + done
  return both && `<div class="links">${both}</div>`
}

function scopeLink(t, now, { others, whole }, look) {
  if (whole) return `<button type="button" class="${look}" id="scope" data-scope="workspace">${t.hereOnly}</button>`
  if (!others.length) return ''
  const c = countAgents(others, now)
  return `<button type="button" class="${look}${c.wait ? ' late' : ''}" id="scope" data-scope="all">${t.elsewhere(c)}</button>`
}

function header(t, now, view) {
  const c = countAgents(view.shown, now)
  const notes = [c.latest ? t.latest(c.latest) : ''].filter(Boolean)
  const stale = failing ? `<p class="late">${t.stale(now - snapshot.at)} <button type="button" class="plain" data-retry>${t.retry}</button></p>` : ''
  return `<header class="head"><h1>${t.title(c)}</h1>${stale || (notes.length ? `<p>${notes.join(t.lang === 'en' ? ', ' : '，')}</p>` : '')}${links(t, now, view)}</header>`
}

function blank(title, hint, action = '') {
  return `<div class="blank"><svg width="150" height="64" viewBox="0 0 150 64" fill="none" aria-hidden="true"><path d="M92 -4h22v72H92z" fill="var(--water)"/><path d="M24 32h110" stroke="var(--dim)" stroke-width="3" stroke-linecap="round" stroke-dasharray="1 9"/></svg><b>${title}</b>${hint ? `<span>${hint}</span>` : ''}${action}</div>`
}

function footer(t) {
  const option = (value, name) => `<option value="${value}"${language === value ? ' selected' : ''}>${name}</option>`
  return `<footer class="foot"><label>${t.language}<select id="language">${option('auto', t.auto)}${option('zh', '中文')}${option('en', 'English')}</select></label></footer>`
}

/** Kept apart from the map, so that a redraw never closes the open list. */
function drawTools(t) {
  const key = `${t.lang} ${interval}`
  if (tools.dataset.key !== key) {
    tools.dataset.key = key
    tools.innerHTML = `<button type="button" id="refresh" aria-label="${t.refresh}"><svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M13.5 8a5.5 5.5 0 1 1-1.7-4M13.5 1.8v3h-3"/></svg></button><select id="interval" aria-label="${t.interval}" title="${t.interval}">${INTERVALS.map((min) => `<option value="${min}"${min === interval ? ' selected' : ''}>${t.every(min)}</option>`).join('')}</select>`
    app.style.setProperty('--tools', `${tools.offsetWidth}px`)
  }
  tools.firstChild.title = snapshot ? `${t.refresh} · ${t.updated(Date.now() - snapshot.at)}` : t.refresh
}

function render() {
  const t = text()
  const now = Date.now()
  const width = document.documentElement.clientWidth
  if (!width || (!snapshot && !failing && performance.now() < PATIENCE)) return
  document.documentElement.lang = t.lang
  document.title = t.map
  drawTools(t)

  let html
  let card = null
  if (!snapshot) html = failing ? blank(t.unreadable, '', `<button type="button" class="go" data-retry>${t.retry}</button>`) : `<div class="blank" role="status">${t.loading}</div>`
  else if (!snapshot.agents.length) html = blank(t.empty, t.emptyHint)
  else if (!inView().shown.length) {
    const view = inView()
    html = blank(view.all.length ? t.title(countAgents(view.all, now)) : t.emptyHere, '', links(t, now, view, 'go'))
  } else {
    const view = inView()
    // The river runs to the bottom of the panel even when there are few lines.
    const fill = document.documentElement.clientHeight - (width < NARROW ? (view.others.length || view.whole || view.done ? 126 : 104) : 44)
    const map = layout({ ...snapshot, agents: view.shown }, width, { now, open, fill })
    const colours = pickColours(everyone(view.shown).map((agent) => agent.id))
    card = everyone(view.shown).find((agent) => agent.id === selected) ?? null
    let drawing = drawMap(map, t, colours, selected)
    // Folded away or gone since the card was opened.
    if (selected && !(card && drawing.includes(`data-info="${esc(selected)}"`))) {
      card = selected = null
      drawing = drawMap(map, t, colours, null)
    }
    html = `${header(t, now, view)}<main class="map" aria-label="${t.map}" style="height:${map.height}px">${drawing}${card ? `<section class="card" aria-label="${esc(card.name)}">${drawCard(card, snapshot.agents, t, now, colours(card.id), missed === card.id ? t.notOpened : undefined)}</section>` : ''}</main>`
  }
  html += footer(t)
  app.className = `${width < NARROW ? 'narrow' : ''} ${failing ? 'old' : ''} ${selected ? 'picked' : ''}`
  if (html === drawn) return
  drawn = html
  const active = document.activeElement
  const back = active && app.contains(active) ? active.id ? `#${active.id}` : ['id', 'info', 'fold'].filter((k) => active.dataset[k]).map((k) => `button[data-${k}="${CSS.escape(active.dataset[k])}"]`)[0] : null
  const next = document.createElement('template')
  next.innerHTML = html
  patch(app, next.content)
  if (card) place(app.querySelector('.card'))
  const kept = back && app.querySelector(back)
  if (kept && kept !== document.activeElement) kept.focus({ preventScroll: true })
}

/** The card opens right below the name it belongs to, clear of the lines on its left where there is room. */
function place(card) {
  const map = app.querySelector('.map')
  const label = app.querySelector(`button[data-info="${CSS.escape(selected)}"]`).closest('.lb')
  const name = label.querySelector('.name')
  const [area, at] = [map, name].map((one) => one.getBoundingClientRect())
  const title = name.querySelector('b')
  // The name is already there to read, unless it is cut short or stands for another.
  card.querySelector('h2').hidden = title.textContent === card.getAttribute('aria-label') && title.scrollWidth <= title.clientWidth
  const left = Math.max(at.left - area.left, Number(label.dataset.clear ?? 0))
  // Close enough to cover the whole mark at the end of its line, not half of it.
  const top = at.bottom - area.top + 2
  card.style.left = `${Math.max(10, Math.min(left, area.width - card.offsetWidth - 10))}px`
  card.style.top = `${top}px`
  map.style.height = `${Math.max(map.offsetHeight, top + card.offsetHeight + 12)}px`
}

function announce(next) {
  const t = text()
  const said = next.agents
    .filter((agent) => states.has(agent.id) && states.get(agent.id) !== agent.state && agent.state !== 'busy')
    .map((agent) => `${agent.name}, ${t.states[agent.state]}`)
  if (said.length) live.textContent = said.join('; ')
  states = new Map(next.agents.map((agent) => [agent.id, agent.state]))
}

const pause = (ms) => new Promise((done) => setTimeout(done, ms))
/** Resolves once the panel is on screen. Orca keeps a hidden panel but does not draw it, so what waits here rests until it is back. */
async function shown() {
  await new Promise(requestAnimationFrame)
  while (!document.documentElement.clientWidth) await pause(LOOK)
}

/** Resolves to false when Orca could not be read. */
async function read() {
  try {
    const next = await orca.plugin.request('map.read', {}, { timeoutMs: 30_000 })
    failing = false
    announce(next)
    snapshot = next
  } catch {
    failing = true
  }
  render()
  return !failing
}
const refresher = createRefresher({ read, ready: () => snapshot && shown(), every: interval * MINUTE })

const lastState = new Map()
function onActivity({ paneKey, state } = {}) {
  const changed = lastState.get(paneKey) !== state
  lastState.set(paneKey, state)
  refresher.activity(changed)
}

/** Orca does not report a switch of workspaces, so this asks it which agents are on screen. It runs no command. */
let onScreen = null
async function look() {
  const answer = await orca.host.call('agents.list').catch(() => null)
  if (!answer) return
  const next = answer.agents.map((agent) => agent.sessionId ?? agent.terminalId ?? agent.title).sort().join()
  if (onScreen !== null && next !== onScreen) {
    // Usually these agents are already known, so the map moves at once and the read only confirms it.
    const moved = snapshot && seenFrom(snapshot, answer.agents)
    if (moved) {
      snapshot = moved
      render()
    }
    refresher.activity(true)
  }
  onScreen = next
}

async function watch() {
  for (;;) {
    await shown()
    // Keeps "3 minutes" honest between reads.
    render()
    await look()
    await pause(LOOK)
  }
}

tools.addEventListener('click', (event) => {
  const button = event.target.closest('#refresh')
  if (!button) return
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches
  const turning = still ? null : button.firstChild.animate({ rotate: ['0deg', '360deg'] }, { duration: 600, easing: 'ease-in-out', iterations: Infinity })
  // Turns until the read is done, then finishes its round.
  refresher.now().then(() => turning?.effect.updateTiming({ iterations: turning.effect.getComputedTiming().currentIteration + 1 }))
})
tools.addEventListener('change', (event) => {
  interval = Number(event.target.value)
  refresher.setEvery(interval ? interval * MINUTE : Infinity)
  orca.storage.set('interval', interval).catch(() => {})
})

/** Goes to the agent's session in Orca. When there is none to go to, the card tells what is known. */
async function goTo(id) {
  missed = null
  const agent = everyone(snapshot.agents).find((one) => one.id === id)
  if (agent?.closed) return choose(id)
  if (selected) choose(selected)
  const { opened } = await orca.plugin.request('map.open', { id }).catch(() => ({ opened: false }))
  if (opened || !everyone(snapshot.agents).some((one) => one.id === id)) return
  missed = id
  if (selected !== id) choose(id)
}

function choose(id) {
  selected = selected === id ? null : id
  if (selected !== missed) missed = null
  render()
  if (selected) app.querySelector('.card')?.scrollIntoView({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
}

app.addEventListener('click', (event) => {
  const at = (selector) => event.target.closest(selector)
  if (at('[data-retry]')) return void refresher.now()
  if (at('[data-close]')) return void close()
  if (at('.card') || at('.foot')) return
  const scoped = at('[data-scope]')
  if (scoped) {
    scope = scoped.dataset.scope
    render()
    return void orca.storage.set('scope', scope).catch(() => {})
  }
  if (at('#done')) {
    hideDone = !hideDone
    render()
    return void orca.storage.set('hideDone', hideDone).catch(() => {})
  }
  const folded = at('[data-fold]')
  if (folded) {
    const key = folded.dataset.fold
    open.has(key) ? open.delete(key) : open.add(key)
    return render()
  }
  const details = at('[data-info]')
  if (details) return choose(details.dataset.info)
  const target = at('[data-id]')
  if (target) goTo(target.dataset.id)
  else if (selected) choose(selected)
})
function close() {
  const id = selected
  selected = null
  render()
  app.querySelector(`button[data-info="${CSS.escape(id)}"]`)?.focus({ preventScroll: true })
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
orca.on('agent.status.changed', onActivity)
orca.on('theme', () => render())
new ResizeObserver(() => render()).observe(document.documentElement)
setTimeout(render, PATIENCE)

const stored = (key) => orca.storage.get(key).catch(() => null)
// All at once, so that the first thing on screen is the map as it was when the panel was last open.
const [seen, minutes, hidden, , last] = await Promise.all([stored('scope'), stored('interval'), stored('hideDone'), readLanguage(), orca.plugin.request('map.read', { last: true }).catch(() => null)])
scope = seen ?? scope
hideDone = hidden === true
if (INTERVALS.includes(minutes)) interval = minutes
refresher.setEvery(interval ? interval * MINUTE : Infinity)
snapshot = last
if (snapshot) render()
refresher.now()
watch()
