import { assert, test } from 'orca/testing'
import { textFor } from '../src/shared/text.js'
import { countAgents, layout } from '../src/panel/layout.js'
import { colourPicker, drawCard, drawMap } from '../src/panel/map.js'
import { agent, crowd, demo, finished, one as single } from './fixture.js'

const NOW = 1_800_000_000_000
const draw = (snapshot, width, lang, selected) => {
  const map = layout(snapshot, width, { now: NOW })
  return { map, html: drawMap(map, textFor(lang), colourPicker()(snapshot.agents.map((one) => one.id)), selected) }
}

test('rows never overlap and stay on the map', () => {
  for (const make of [demo, crowd, single, finished]) {
    for (const width of [220, 280, 390, 560, 800, 1200]) {
      const { rows, height, stations } = layout(make('zh', NOW), width, { now: NOW })
      rows.forEach((row, i) => {
        if (i) assert.ok(row.y - rows[i - 1].y >= 64, `${width}: ${row.agent.id}`)
        if (row.subs.length && rows[i + 1]) assert.ok(rows[i + 1].y - row.subs.at(-1).y >= 32, `${width}: ${row.agent.id} branches`)
      })
      assert.ok(rows.at(-1).y < height)
      for (const station of stations) assert.ok(station.y < height)
    }
  }
})

test('draws no broken coordinates or missing words', () => {
  for (const lang of ['zh', 'en']) {
    for (const width of [220, 390, 800]) {
      const { html } = draw(crowd(lang, NOW), width, lang, 'shop')
      assert.doesNotMatch(html, /NaN|undefined|null|Infinity/)
    }
  }
})

test('survives one agent, none, and a parent loop', () => {
  assert.equal(layout({ at: NOW, agents: [] }, 280, { now: NOW }).rows.length, 0)
  assert.equal(layout({ at: NOW, agents: [agent('a', { since: NOW })] }, 280, { now: NOW }).rows.length, 1)
  layout({ at: NOW, agents: [agent('a', { parent: 'b' }), agent('b', { parent: 'a' })] }, 280, { now: NOW })
})

test('puts what needs you first and folds old finished work', () => {
  const { rows, folds } = layout(crowd('en', NOW), 800, { now: NOW })
  // Waiting, failed and late lead the list however many agents there are.
  assert.deepEqual(rows.slice(0, 3).map(({ agent }) => agent.id), ['pay', 'ship', 'data'])
  assert.ok(folds.some((one) => one.count > 0))
  const all = layout(crowd('en', NOW), 800, { now: NOW, open: new Set(['lead']) })
  assert.ok(all.rows.length > rows.length)
})

test('a resting coordinator is not counted as finished or busy', () => {
  const c = countAgents(demo('en', NOW).agents, NOW)
  assert.deepEqual([c.wait, c.busy, c.fail, c.late], [1, 3, 1, 1])
})

test('escapes what agents write', () => {
  const nasty = '<img src=x onerror=alert(1)>'
  const one = agent('a', { name: nasty, say: nasty, task: nasty, workspace: nasty, steps: [nasty, nasty], since: NOW, start: NOW, tools: [nasty], tool: nasty, subs: [{ id: 's', name: nasty, wait: false, start: NOW, eta: null, tool: null }] })
  const t = textFor('en')
  assert.doesNotMatch(draw({ at: NOW, agents: [one] }, 800, 'en').html + drawCard(one, [one], t, NOW, 'red'), /<img/)
})

test('an agent keeps its colour when others come and go', () => {
  const pick = colourPicker()
  const before = pick(['a', 'b', 'c'])('c')
  assert.equal(pick(['c', 'd'])('c'), before)
})

test('says when an agent gave no estimate, and never shows one', () => {
  const { html } = draw(single('zh', NOW), 280, 'zh')
  assert.match(html, /没报预计时间/)
  assert.doesNotMatch(html, /还需约/)
  assert.match(draw(demo('zh', NOW), 280, 'zh').html, /已晚点 5 分钟/)
})
