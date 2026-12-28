// Made-up agents, for tests and previews.
const M = 60_000

const NAMES = {
  zh: {
    lead: '产品总管', shop: '商店首页', pay: '支付流程', copy: '翻译文案', data: '整理用户反馈', icon: '应用图标', ship: '打包发布',
    ask: '两种付款方式先做哪一种？', shopNow: '正在做商品列表', payNow: '在等第三方文档', dataNow: '正在读第三批反馈', shipNow: '签名没有通过，缺少证书',
    s1: '看完设计稿', s2: '搭好页面骨架', sub1: '查竞品的首页', sub2: '写列表测试', blog: '写周报', trip: '规划周末行程', tripNow: '正在比较两条路线', side: '网站改版', sideA: '导航栏', sideB: '页脚', blocked: '安全检查拦下了这次回答', shipAgain: '正在重新签名'
  },
  en: {
    lead: 'Product lead', shop: 'Store home page', pay: 'Payment flow', copy: 'Translate the copy', data: 'Sort user feedback', icon: 'App icon', ship: 'Package the release',
    ask: 'Which payment method should come first?', shopNow: 'Building the product list', payNow: 'Reading the provider docs', dataNow: 'Reading the third batch', shipNow: 'Signing failed: no certificate',
    s1: 'Read the designs', s2: 'Page skeleton', sub1: 'Compare other home pages', sub2: 'Write list tests', blog: 'Weekly report', trip: 'Plan a weekend trip', tripNow: 'Comparing two routes', side: 'Website refresh', sideA: 'Navigation bar', sideB: 'Footer', blocked: 'Stopped by a safety check', shipAgain: 'Signing again'
  }
}

export function agent(id, over = {}) {
  return { id, name: id, kind: 'claude', chat: false, state: 'busy', since: 0, start: null, eta: null, plan: null, parent: null, workspace: 'demo', task: null, say: '', tool: null, tools: [], steps: [], before: [], subs: [], ...over }
}

export function demo(lang, now) {
  const n = NAMES[lang]
  const ago = (m) => now - m * M
  const lead = { parent: 'lead', workspace: 'store-app' }
  return {
    at: now,
    agents: [
      agent('lead', { name: n.lead, chat: true, state: 'done', since: ago(4), start: ago(95), workspace: 'store-app' }),
      agent('pay', { ...lead, name: n.pay, kind: 'codex', state: 'wait', since: ago(12), start: ago(50), say: n.ask, tools: ['search', 'edit'], steps: [n.s1, n.payNow] }),
      agent('shop', {
        ...lead, name: n.shop, since: ago(31), start: ago(31), eta: now + 38 * M, plan: 70 * M, say: n.shopNow, tool: 'edit', tools: ['edit', 'chrome', 'git'], steps: [n.s1, n.s2, n.shopNow],
        subs: [
          { id: 'x1', name: n.sub1, wait: false, start: ago(3), eta: now + 5 * M, tool: 'search' },
          { id: 'x2', name: n.sub2, wait: false, start: ago(6), eta: null, tool: 'edit' }
        ]
      }),
      agent('data', { ...lead, name: n.data, since: ago(44), start: ago(44), eta: ago(5), plan: 39 * M, say: n.dataNow, tool: 'python', tools: ['python', 'read', 'codex'], steps: [n.dataNow] }),
      agent('ship', { ...lead, name: n.ship, kind: 'codex', state: 'fail', since: ago(9), start: ago(30), say: n.shipNow }),
      agent('copy', { ...lead, name: n.copy, state: 'done', since: ago(26), start: ago(61), plan: 30 * M, say: '' }),
      agent('icon', { ...lead, name: n.icon, kind: 'gemini', state: 'done', since: ago(70), start: ago(88), say: '' }),
      agent('trip', { name: n.trip, kind: 'grok', chat: true, since: ago(8), start: ago(8), say: n.tripNow, tool: 'chrome', tools: ['chrome', 'search', 'draw'], workspace: 'personal' }),
      agent('blog', { name: n.blog, chat: true, state: 'done', since: ago(180), start: ago(195), workspace: 'personal' })
    ]
  }
}

/** Two coordinators, twenty-odd agents, a deep helper and very different durations. */
export function crowd(lang, now) {
  const n = NAMES[lang]
  const base = demo(lang, now)
  const more = Array.from({ length: 9 }, (_, i) =>
    agent(`more${i}`, { parent: 'lead', name: `${n.data} ${i + 2}`, state: i > 5 ? 'done' : 'busy', since: now - (i + 1) * 17 * M, start: now - (i + 2) * 17 * M, eta: i > 5 ? null : now + [1, 4, 25, 90, 400, 2000][i] * M, say: n.dataNow, tool: 'python', tools: ['python', 'read', 'search', 'chrome', 'shell'] })
  )
  const second = [
    agent('side', { name: n.side, chat: true, state: 'busy', since: now - 20 * M, start: now - 20 * M }),
    agent('sideA', { parent: 'side', name: n.sideA, since: now - 18 * M, start: now - 18 * M, eta: now + 12 * M, tool: 'edit', tools: ['edit'], say: n.shopNow }),
    agent('sideB', { parent: 'side', kind: 'my-own', name: n.sideB, state: 'stopped', since: now - 6 * M, start: now - 18 * M }),
    agent('deep', { parent: 'sideA', name: n.sub2, since: now - 5 * M, start: now - 5 * M, tool: 'shell', tools: ['shell'] })
  ]
  return { at: now, agents: [...base.agents, ...more, ...second] }
}

/** The same agents with one workspace on screen. */
export const placed = (snapshot, workspace) => ({ ...snapshot, focused: true, agents: snapshot.agents.map((one) => ({ ...one, place: one.workspace, here: one.workspace === workspace })) })
export const atStore = (lang, now) => placed(demo(lang, now), 'store-app')
export const atHome = (lang, now) => placed(demo(lang, now), 'personal')
export const nowhere = (lang, now) => placed(demo(lang, now), 'empty')

/** One agent on its own. */
export const one = (lang, now) => ({ at: now, agents: demo(lang, now).agents.filter(({ id }) => id === 'trip') })

/** Everything has ended. */
export const finished = (lang, now) => ({ at: now, agents: demo(lang, now).agents.filter(({ state }) => state === 'done') })

/** No coordinator: you opened every agent yourself. */
export function solo(lang, now) {
  const { agents } = demo(lang, now)
  return { at: now, agents: agents.filter(({ id }) => id !== 'lead').map((one) => ({ ...one, parent: null })) }
}

/** An agent you opened is the only one waiting for you. */
export function urgent(lang, now) {
  const { agents } = demo(lang, now)
  return {
    at: now,
    agents: agents.map((one) =>
      one.id === 'pay' ? { ...one, state: 'busy', since: one.start } : one.id === 'trip' ? { ...one, state: 'wait', since: now - 3 * M, say: NAMES[lang].ask, tool: null } : one
    )
  }
}

/** Agents that broke off, and others that finished their work or still do. */
export function relay(lang, now) {
  const n = NAMES[lang]
  const { agents } = demo(lang, now)
  const lost = (id, over) => agent(id, { name: n.ship, kind: 'codex', state: 'fail', since: now - 16 * M, start: now - 30 * M, say: n.blocked, parent: 'lead', workspace: 'store-app', ...over })
  return {
    at: now,
    agents: agents.map((one) =>
      one.id === 'ship'
        ? { ...one, kind: 'claude', state: 'busy', since: now - 14 * M, start: now - 14 * M, eta: now + 20 * M, plan: 34 * M, say: n.shipAgain, tool: 'shell', tools: ['shell', 'xcode'], steps: [n.shipAgain], before: [lost('first', { state: 'stopped', kind: 'grok', since: now - 40 * M, start: now - 50 * M, say: '' }), lost('second')] }
        : one.id === 'copy'
          ? { ...one, before: [lost('third', { name: n.copy, since: now - 62 * M, start: now - 70 * M })] }
          : one
    )
  }
}
