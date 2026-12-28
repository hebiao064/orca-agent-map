// Every word the panel shows, in both languages.

import { agentKey, agentName } from './agents.js'

const MINUTE = 60_000

const TOOLS = {
  zh: { chrome: 'Chrome', search: '网页搜索', python: 'Python', xcode: 'Xcode', image: '查看图片', draw: '生成图片', git: 'Git', edit: '编辑文件', read: '阅读文件', shell: '终端', agents: 'Subagent' },
  en: { chrome: 'Chrome', search: 'Web search', python: 'Python', xcode: 'Xcode', image: 'View images', draw: 'Make images', git: 'Git', edit: 'Edit files', read: 'Read files', shell: 'Terminal', agents: 'Subagents' }
}

// An estimate is rough, so it never claims to the minute once it is long.
const rough = (ms) => {
  const m = Math.max(1, Math.round(ms / MINUTE))
  return (m > 90 ? Math.round(m / 10) * 10 : m > 30 ? Math.round(m / 5) * 5 : m) * MINUTE
}

function zhTime(ms) {
  const m = Math.floor(ms / MINUTE)
  if (m < 1) return '不到 1 分钟'
  if (m < 60) return `${m} 分钟`
  if (m < 1440) return `${Math.floor(m / 60)} 小时${m % 60 ? ` ${m % 60} 分钟` : ''}`
  return `${Math.floor(m / 1440)} 天`
}
function enTime(ms) {
  const m = Math.floor(ms / MINUTE)
  if (m < 1) return 'under 1 min'
  if (m < 60) return `${m} min`
  if (m < 1440) return `${Math.floor(m / 60)} hr${m % 60 ? ` ${m % 60} min` : ''}`
  const d = Math.floor(m / 1440)
  return `${d} day${d > 1 ? 's' : ''}`
}
// A number takes a space after a Chinese word; "不到" does not.
const zhAfter = (ms) => (ms < MINUTE ? '' : ' ') + zhTime(ms)
const capital = (s) => s[0].toUpperCase() + s.slice(1)

const zh = {
  lang: 'zh-CN',
  time: zhTime,
  now: '现在',
  map: 'Agent 地图',
  tool: (t) => TOOLS.zh[t] ?? (agentKey(t) ? agentName(t) : t),
  waiting: (ms) => (ms < MINUTE ? '刚开始等待' : `已等待 ${zhTime(ms)}`),
  left: (ms) => `还需约 ${zhTime(rough(ms))}`,
  subLeft: (ms) => `约 ${zhTime(rough(ms))}`,
  missed: (planned, spent) => [`预计${zhAfter(planned)}，`, `已进行${zhAfter(spent)}`],
  running: (ms) => (ms < MINUTE ? '刚刚开始' : `已进行 ${zhTime(ms)}`),
  finished: (ms) => (ms < MINUTE ? '刚刚完成' : `${zhTime(ms)}前完成`),
  failed: (ms) => (ms < MINUTE ? '刚刚失败' : `${zhTime(ms)}前失败`),
  stopped: (ms) => (ms < MINUTE ? '刚刚中断' : `${zhTime(ms)}前中断`),
  resumed: (name) => `${name} 接着做`,
  took: (ms, plan) => `用时${zhAfter(ms)}${plan ? `，原估约 ${zhTime(rough(plan))}` : ''}`,
  title(c) {
    const parts = []
    if (c.wait) parts.push(`${c.wait} 个在等你回复`)
    if (c.busy) parts.push(`${c.busy} 个进行中`)
    if (parts.length) return parts.join('，')
    if (c.fail) return `${c.fail} 个失败，其余已结束`
    return '全部已完成'
  },
  latest: (ms) => `最晚的还需约 ${zhTime(rough(ms))}`,
  more: (n) => `还有 ${n} 个已结束`,
  others: (n) => `其他 ${n} 个已结束`,
  less: '收起已结束的',
  moreSubs: (n) => `另有 ${n} 个 subagent`,
  elsewhere: (c) => (c.wait ? `其他工作区有 ${c.wait} 个在等你回复` : c.busy ? `其他工作区还有 ${c.busy} 个进行中` : '查看所有工作区'),
  hereOnly: '只看当前工作区',
  hideDone: '隐藏已完成',
  showDone: (n) => `显示 ${n} 个已完成`,
  emptyHere: '这个工作区还没有 agent',
  empty: '还没有 agent',
  emptyHint: '在 Orca 里启动一个，它就会出现在这里。',
  loading: '正在读取 agent 状态',
  stale: (ms) => `暂时读不到最新状态，下面是 ${zhTime(ms)}前的情况。`,
  unreadable: '读不到 agent 状态',
  retry: '重试',
  refresh: '立即刷新',
  updated: (ms) => (ms < MINUTE ? '刚刚更新' : `${zhTime(ms)}前更新`),
  interval: '有动静时会自动刷新，另外按这个间隔刷新',
  every: (min) => (min ? `每 ${min} 分钟` : '仅有动静时'),
  close: '关闭',
  details: '详情',
  closed: '这个会话已经关闭，只能在这里看记录。',
  notOpened: '没能在 Orca 里打开这个会话。',
  task: '任务', timing: '时间', tools: '工具', where: '工作区', type: '类型', by: '由谁启动', before: '前一位',
  elapsed: (ms) => `已用${zhAfter(ms)}`,
  plan: (ms) => `预计共需约 ${zhTime(rough(ms))}`,
  noPlan: '没报预计时间',
  using: (t) => `${t}（正在使用）`,
  chat: '聊天', terminal: '终端',
  states: { wait: '等你回复', busy: '进行中', done: '已完成', fail: '失败', stopped: '已中断' },
  dispatched: (n) => `启动了 ${n} 个 agent`,
  language: '语言', auto: '自动'
}

const en = {
  lang: 'en',
  time: enTime,
  now: 'Now',
  map: 'Agent map',
  tool: (t) => TOOLS.en[t] ?? (agentKey(t) ? agentName(t) : t),
  waiting: (ms) => (ms < MINUTE ? 'Just started waiting' : `Waiting ${enTime(ms)}`),
  left: (ms) => `About ${enTime(rough(ms))} left`,
  subLeft: (ms) => `~${enTime(rough(ms))}`,
  missed: (planned, spent) => [`Estimated ${enTime(planned)}, `, `running for ${enTime(spent)}`],
  running: (ms) => (ms < MINUTE ? 'Just started' : `Running for ${enTime(ms)}`),
  finished: (ms) => (ms < MINUTE ? 'Just finished' : `Finished ${enTime(ms)} ago`),
  failed: (ms) => (ms < MINUTE ? 'Just failed' : `Failed ${enTime(ms)} ago`),
  stopped: (ms) => (ms < MINUTE ? 'Just stopped' : `Stopped ${enTime(ms)} ago`),
  resumed: (name) => `${name} resumed`,
  took: (ms, plan) => `Took ${enTime(ms)}${plan ? `, planned about ${enTime(rough(plan))}` : ''}`,
  title(c) {
    const parts = []
    if (c.wait) parts.push(`${c.wait} waiting for you`)
    if (c.busy) parts.push(`${c.busy} in progress`)
    if (parts.length) return parts.join(', ')
    if (c.fail) return `${c.fail} failed, the rest ended`
    return 'All done'
  },
  latest: (ms) => `Longest has about ${enTime(rough(ms))} left`,
  more: (n) => `${n} more ended`,
  others: (n) => `${n} other${n > 1 ? 's' : ''} ended`,
  less: 'Show fewer ended',
  moreSubs: (n) => `${n} more subagent${n > 1 ? 's' : ''}`,
  elsewhere: (c) => (c.wait ? `${c.wait} waiting for you in other workspaces` : c.busy ? `${c.busy} in progress in other workspaces` : 'Show all workspaces'),
  hereOnly: 'Show this workspace only',
  hideDone: 'Hide finished',
  showDone: (n) => `Show ${n} finished`,
  emptyHere: 'No agents in this workspace',
  empty: 'No agents yet',
  emptyHint: 'Start one in Orca and it appears here.',
  loading: 'Reading agent status',
  stale: (ms) => `Can’t read the latest status. This is from ${enTime(ms)} ago.`,
  unreadable: 'Can’t read agent status',
  retry: 'Retry',
  refresh: 'Refresh now',
  updated: (ms) => (ms < MINUTE ? 'Updated just now' : `Updated ${enTime(ms)} ago`),
  interval: 'Refreshes when agents do something, and also this often',
  every: (min) => (min ? `Every ${min} min` : 'Activity only'),
  close: 'Close',
  details: 'Details',
  closed: 'This session is closed. Here is what is known about it.',
  notOpened: 'Orca could not open this session.',
  task: 'Task', timing: 'Time', tools: 'Tools', where: 'Workspace', type: 'Type', by: 'Started by', before: 'Before',
  elapsed: (ms) => `${capital(enTime(ms))} so far`,
  plan: (ms) => `about ${enTime(rough(ms))} planned`,
  noPlan: 'no estimate given',
  using: (t) => `${t} (in use)`,
  chat: 'chat', terminal: 'terminal',
  states: { wait: 'waiting for you', busy: 'in progress', done: 'done', fail: 'failed', stopped: 'stopped' },
  dispatched: (n) => `Started ${n} agent${n > 1 ? 's' : ''}`,
  language: 'Language', auto: 'Auto'
}

/** `setting` is auto, zh or en; auto follows Orca, which itself follows the system by default. */
export function textFor(setting, locale) {
  const pick = setting === 'zh' || setting === 'en' ? setting : /^zh/i.test(String(locale ?? '')) ? 'zh' : 'en'
  return pick === 'zh' ? zh : en
}
export { rough }
