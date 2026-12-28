import { assert, test } from 'orca/testing'
import { parseReport, toolFromCall } from '../src/shared/report.js'

test('reads a full progress note', () => {
  assert.deepEqual(parseReport('ETA 40m | tools: Chrome, Python | Building the login form'), { minutes: 40, clock: null, tools: ['chrome', 'python'], text: 'Building the login form' })
  assert.deepEqual(parseReport('预计还需 1 小时 20 分钟｜工具：浏览器、网页搜索｜正在做登录页'), { minutes: 80, clock: null, tools: ['chrome', 'search'], text: '正在做登录页' })
})

test('reads durations in both languages', () => {
  for (const [text, minutes] of [['ETA: 1.5h', 90], ['ETA 1h30m', 90], ['半小时后', null], ['预计半小时', 30], ['~5m Check links', 5], ['约 10 分钟 查资料', 10], ['ETA 2 hours', 120]]) {
    assert.equal(parseReport(text).minutes, minutes, text)
  }
})

test('leaves ordinary words alone', () => {
  assert.equal(parseReport('Compare 5 months of data').minutes, null)
  assert.equal(parseReport('Fix the 30m timeout').minutes, null)
  assert.equal(parseReport('It took about 40 minutes.', { strict: true }).minutes, null)
  assert.equal(parseReport('Working on it.\nETA: 40m | tools: Chrome', { strict: true }).minutes, 40)
})

test('names the tool a call uses', () => {
  assert.equal(toolFromCall('Bash', 'python3 a.py'), 'python')
  assert.equal(toolFromCall('Bash', 'ls'), 'shell')
  assert.equal(toolFromCall('Bash', 'cd app && codex exec "review this"'), 'codex')
  assert.equal(toolFromCall('Bash', 'cat ~/.claude/notes.md; ls /tmp/grok x'), 'shell')
  assert.deepEqual(parseReport('ETA 5m | tools: Grok, Codex CLI').tools, ['grok', 'codex'])
  assert.equal(toolFromCall('mcp__claude-in-chrome__navigate', ''), 'chrome')
  assert.equal(toolFromCall('Read', 'a.png'), 'image')
  assert.equal(toolFromCall('image_genimagegen', ''), 'draw')
  assert.deepEqual(parseReport('ETA 5m | tools: gh, git, image_gen, screenshots').tools, ['git', 'draw', 'image'])
  assert.equal(toolFromCall(null), null)
})

test('reads when an estimate was made', () => {
  assert.deepEqual(parseReport('预计 40 分钟 @14:20 | 工具：Chrome、Python | 正在搭登录页'), { minutes: 40, clock: '14:20', tools: ['chrome', 'python'], text: '正在搭登录页' })
})
