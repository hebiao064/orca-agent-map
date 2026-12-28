import { assert, test } from 'orca/testing'
import { textFor } from '../src/shared/text.js'
import { countAgents, layout, seenFrom, splitByPlace, unfinished } from '../src/panel/layout.js'
import { colourPicker, drawCard, drawMap } from '../src/panel/map.js'
import { LOGOS, SPRITE, TOOL_LOGOS } from '../src/panel/logos.js'
import { agent, atHome, atStore, crowd, demo, finished, nowhere, one as single, relay, solo, urgent } from './fixture.js'

const NOW = 1_800_000_000_000
const draw = (snapshot, width, lang, selected) => {
  const map = layout(snapshot, width, { now: NOW })
  return { map, html: drawMap(map, textFor(lang), colourPicker()(snapshot.agents.map((one) => one.id)), selected) }
}

test('rows never overlap and stay on the map', () => {
  for (const make of [demo, crowd, single, finished, solo, urgent, relay]) {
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
      for (const make of [crowd, relay]) assert.doesNotMatch(draw(make(lang, NOW), width, lang, 'shop').html, /NaN|undefined|null|Infinity/)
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
  // Waiting, failed and past the estimate lead the list however many agents there are.
  assert.deepEqual(rows.slice(0, 3).map(({ agent }) => agent.id), ['pay', 'ship', 'data'])
  assert.ok(folds.some((one) => one.count > 0))
  const all = layout(crowd('en', NOW), 800, { now: NOW, open: new Set(['lead']) })
  assert.ok(all.rows.length > rows.length)
})

test('a resting coordinator is not counted as finished or busy', () => {
  const c = countAgents(demo('en', NOW).agents, NOW)
  assert.deepEqual([c.wait, c.busy, c.fail], [1, 3, 1])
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

test('shows how long an agent has run when it gave no estimate', () => {
  const [trip] = single('zh', NOW).agents
  const { html } = draw(single('zh', NOW), 280, 'zh')
  assert.match(html, /已进行 8 分钟/)
  assert.doesNotMatch(html, /还需约/)
  assert.match(drawCard(trip, [trip], textFor('zh'), NOW, 'red'), /没报预计时间/)
})

test('past its estimate, an agent shows both the estimate and the time it has really run', () => {
  for (const width of [280, 500, 800]) {
    assert.match(draw(demo('zh', NOW), width, 'zh').html, /预计 39 分钟，<\/i><i>已进行 44 分钟/)
    assert.doesNotMatch(draw(demo('en', NOW), width, 'en').html, /\blate\b/)
  }
  const data = demo('en', NOW).agents.find((one) => one.id === 'data')
  assert.match(drawCard(data, [data], textFor('en'), NOW, 'red'), /Estimated 39 min, running for 44 min/)
})

test('coordinators are the topmost start, and nothing stands for you', () => {
  for (const width of [280, 800]) {
    const { map, html } = draw(demo('zh', NOW), width, 'zh')
    assert.ok(map.rows.every((row) => row.y > map.stations[0].y))
    assert.equal(map.stations.length, 1)
    assert.match(draw(crowd('zh', NOW), width, 'zh').html, /产品总管, 启动了 15 个 agent/)
    assert.doesNotMatch(html, />你</)
    assert.equal(draw(solo('zh', NOW), width, 'zh').map.stations.length, 0)
  }
  assert.doesNotMatch(drawCard(solo('zh', NOW).agents[0], solo('zh', NOW).agents, textFor('zh'), NOW, 'red'), /由谁启动/)
  assert.match(drawCard(demo('zh', NOW).agents[1], demo('zh', NOW).agents, textFor('zh'), NOW, 'red'), /由谁启动<\/dt><dd>产品总管/)
})

test('an agent you opened starts on its own row, clear of every trunk', () => {
  for (const make of [demo, crowd, urgent]) {
    for (const width of [220, 280, 390, 720, 800]) {
      const { rows, riverAt, gap } = layout(make('zh', NOW), width, { now: NOW })
      for (const row of rows.filter(({ group }) => group === 'own')) {
        assert.equal(row.top, undefined)
        assert.ok(row.from < riverAt(row.y) - 10, `${width}: ${row.agent.id} has a line`)
        for (const other of rows) {
          if (other.top < row.y && other.y > row.y) assert.ok(row.from - other.x - (other.bend && other.bend.y < row.y ? other.bend.by : 0) > gap, `${width}: ${row.agent.id} touches ${other.agent.id}`)
        }
      }
    }
  }
})

test('busy and waiting agents come before finished ones, whoever started them', () => {
  for (const make of [demo, urgent]) {
    const states = layout(make('zh', NOW), 280, { now: NOW }).rows.map(({ agent }) => agent.state === 'done')
    assert.deepEqual(states, [...states].sort())
  }
  assert.equal(layout(urgent('zh', NOW), 280, { now: NOW }).rows[0].agent.id, 'trip')
})

test('folds finished agents that are not on the main line', () => {
  const side = (over) => [agent('s1', { state: 'done', since: NOW - 1000 }), agent('s2', { state: 'stopped', since: NOW - 1000 }), agent('s3', { state: 'fail', since: NOW - 1000, ...over })]
  const snapshot = { at: NOW, agents: [...demo('zh', NOW).agents, ...side()] }
  for (const width of [280, 800]) {
    const { map, html } = draw(snapshot, width, 'zh')
    const own = map.rows.filter(({ group }) => group === 'own').map((row) => row.agent.id)
    // A failure still needs a look, so it is never folded away.
    assert.deepEqual(own.sort(), ['s3', 'trip'])
    assert.match(html, /其他 3 个已结束/)
    assert.ok(map.rows.some((row) => row.agent.id === 'copy'), 'the main line keeps its recent finished work')
    const all = layout(snapshot, width, { now: NOW, open: new Set(['own']) })
    assert.equal(all.rows.filter(({ group }) => group === 'own').length, 5)
    assert.ok(all.folds.some(({ key, open }) => key === 'own' && open))
  }
  // With no coordinator there is no main line, so recent finished work stays.
  assert.equal(layout(solo('zh', NOW), 280, { now: NOW }).rows.length, 8)
})

test('keeps what agents say off the map, for the card to show', () => {
  for (const make of [demo, relay]) {
    const { agents } = make('zh', NOW)
    for (const width of [280, 800]) {
      const { html } = draw(make('zh', NOW), width, 'zh')
      for (const said of new Set(agents.flatMap((one) => [one.say, ...one.steps]).filter(Boolean))) assert.ok(!html.includes(said), said)
    }
  }
  const { agents } = demo('zh', NOW)
  assert.match(drawCard(agents.find((one) => one.id === 'pay'), agents, textFor('zh'), NOW, 'red'), /两种付款方式先做哪一种？/)
})

test('every agent on the map can be opened and has details', () => {
  for (const width of [280, 800]) {
    const { html } = draw(crowd('zh', NOW), width, 'zh')
    const ids = (name) => new Set([...html.matchAll(new RegExp(`data-${name}="([^"]+)"`, 'g'))].map((match) => match[1]))
    assert.deepEqual(ids('info'), ids('id'))
  }
  const [trip] = single('zh', NOW).agents
  assert.match(drawCard({ ...trip, closed: true }, [], textFor('zh'), NOW, 'red'), /这个会话已经关闭/)
  assert.doesNotMatch(drawCard(trip, [], textFor('zh'), NOW, 'red'), /会话/)
})

test('a line that ended early branches into whoever took over', () => {
  const snapshot = relay('zh', NOW)
  assert.equal(countAgents(snapshot.agents, NOW).fail, 0)
  for (const width of [220, 280, 500, 800, 1200]) {
    const { rows } = layout(snapshot, width, { now: NOW })
    const at = rows.findIndex((row) => row.agent.id === 'first')
    const [first, second, ship] = rows.slice(at, at + 3)
    assert.deepEqual([second.agent.id, ship.agent.id], ['second', 'ship'])
    // Only the first leaves the coordinator; the others start exactly where the one before stopped.
    assert.deepEqual([first.top !== undefined, second.top, ship.top], [true, undefined, undefined])
    assert.deepEqual([second.stem, ship.stem], [{ x: first.end, y: first.y }, { x: second.end, y: second.y }])
    assert.ok(first.end > first.from && ship.stem.x < width)
  }
  const { html } = draw(snapshot, 280, 'zh')
  assert.match(html, /16 分钟前失败/)
  assert.match(html, /Claude 接着做/)
  // With room for it, the time stands beside the mark, clear of the line that goes down from there.
  const wide = layout(snapshot, 800, { now: NOW }).rows.find((row) => row.agent.id === 'second')
  const [, left, margin] = draw(snapshot, 800, 'zh').html.match(/data-id="second" style="left:([\d.]+)px[^>]*>.*?margin-left:([\d.]+)px/)
  assert.ok(Number(left) + Number(margin) >= wide.end + 10)
  // One that Orca still lists under a title of its own keeps it.
  const own = snapshot.agents.map((one) => (one.id === 'ship' ? { ...one, name: '重新打包' } : one))
  assert.match(draw({ at: NOW, agents: own }, 280, 'zh').html, /重新打包/)
  const ship = snapshot.agents.find((one) => one.id === 'ship')
  assert.match(drawCard(ship, snapshot.agents, textFor('zh'), NOW, 'red'), /Grok.*40 分钟前中断.*Codex.*16 分钟前失败：安全检查拦下了这次回答/s)
  assert.match(drawCard({ ...ship, before: [{ ...ship.before[1], say: '<img src=x>' }] }, [], textFor('en'), NOW, 'red'), /&lt;img/)
})

test('says which agent each one is', () => {
  const { html } = draw(crowd('zh', NOW), 800, 'zh')
  for (const name of ['Claude', 'Codex', 'Grok']) assert.match(html, new RegExp(`class="logo" title="${name}"[^>]*><svg[^>]*><use href="#logo-${name.toLowerCase()}"`))
  assert.match(html, /class="logo letter" title="My-own"[^>]*>M</)
  assert.match(html, /支付流程, Codex, 等你回复/)
  // An unknown or hostile id can only ever become text.
  assert.doesNotMatch(draw({ at: NOW, agents: [agent('a', { kind: '<img src=x>', since: NOW })] }, 280, 'en').html, /<img/)
  assert.doesNotMatch(draw({ at: NOW, agents: [agent('a', { kind: 'constructor', since: NOW }), agent('b', { kind: null, since: NOW })] }, 280, 'en').html, /undefined|native code/)
})

test('shows the team of the workspace on screen, wherever its agents work', () => {
  const ids = (agents) => agents.map((one) => one.id).sort()
  const { here, elsewhere } = splitByPlace(atHome('zh', NOW).agents)
  assert.deepEqual(ids(here), ['blog', 'trip'])
  assert.equal(here.length + elsewhere.length, demo('zh', NOW).agents.length)
  assert.deepEqual(ids(splitByPlace(atStore('zh', NOW).agents).elsewhere), ['blog', 'trip'])
  assert.deepEqual(splitByPlace(nowhere('zh', NOW).agents).here, [])
  // A dispatched agent in a workspace of its own still belongs to its coordinator's team.
  const team = [agent('boss'), agent('a', { parent: 'boss', here: true }), agent('b', { parent: 'boss' }), agent('c')]
  assert.deepEqual(ids(splitByPlace(team).here), ['a', 'b', 'boss'])
})

test('follows a switch of workspaces from what it already knows', () => {
  const store = atStore('zh', NOW)
  const listed = (id) => store.agents.filter((one) => one.id === id).map((one) => ({ agent: one.kind, stateStartedAt: one.since }))
  assert.deepEqual(seenFrom(store, listed('trip')), atHome('zh', NOW))
  // An empty workspace, or an agent it has not read yet: only a read can tell.
  assert.equal(seenFrom(store, []), null)
  assert.equal(seenFrom(store, [{ agent: 'claude', stateStartedAt: NOW + 1 }]), null)
})

test('draws every logo it refers to, from inside the plugin', () => {
  const ids = [...SPRITE.matchAll(/ id="([^"]+)"/g)].map((match) => match[1])
  assert.equal(new Set(ids).size, ids.length)
  for (const [, id] of SPRITE.matchAll(/url\(#([^)]+)\)/g)) assert.ok(ids.includes(id), id)
  const kinds = [...Object.keys(LOGOS), 'claude-code', 'opencode2', 'qwen-code', 'qoder-cn']
  const { html } = draw({ at: NOW, agents: kinds.map((kind) => agent(kind, { kind, since: NOW, tools: Object.keys(TOOL_LOGOS), tool: 'codex' })) }, 800, 'en')
  for (const [, id] of html.matchAll(/<use href="#([^"]+)"/g)) assert.ok(ids.includes(id), id)
  assert.doesNotMatch(html, /logo[^"]* letter/)
  assert.doesNotMatch(SPRITE, /https?:|<script|<image/)
})

test('leaves out finished work, but nothing that still matters', () => {
  const ids = (agents) => agents.map((one) => one.id).sort()
  // The coordinator has finished its own turn, but its team has not.
  assert.deepEqual(ids(unfinished(demo('zh', NOW).agents)), ['data', 'lead', 'pay', 'ship', 'shop', 'trip'])
  assert.deepEqual(unfinished(finished('zh', NOW).agents), [])
  const team = [agent('boss', { state: 'done' }), agent('a', { state: 'done', parent: 'boss' }), agent('b', { parent: 'a' }), agent('c', { state: 'done', parent: 'boss' }), agent('d', { state: 'stopped' })]
  assert.deepEqual(ids(unfinished(team)), ['a', 'b', 'boss', 'd'])
  unfinished([agent('a', { parent: 'b' }), agent('b', { parent: 'a' })])
})
