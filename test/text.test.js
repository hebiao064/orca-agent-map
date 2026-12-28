import { assert, test } from 'orca/testing'
import { lengthFor } from '../src/shared/scale.js'
import { textFor } from '../src/shared/text.js'

const M = 60_000

test('follows Orca unless a language is chosen', () => {
  assert.equal(textFor('auto', 'zh-Hans-US').lang, 'zh-CN')
  assert.equal(textFor('auto', 'en-US').lang, 'en')
  assert.equal(textFor('auto', undefined).lang, 'en')
  assert.equal(textFor('en', 'zh-CN').lang, 'en')
  assert.equal(textFor('zh', 'en-US').lang, 'zh-CN')
})

test('both languages say the same things', () => {
  const [zh, en] = [textFor('zh'), textFor('en')]
  assert.deepEqual(Object.keys(zh).sort(), Object.keys(en).sort())
  for (const key of Object.keys(zh)) assert.equal(typeof zh[key], typeof en[key], key)
  assert.deepEqual(Object.keys(zh.states).sort(), Object.keys(en.states).sort())
})

test('writes times as full phrases', () => {
  const zh = textFor('zh')
  assert.equal(zh.waiting(12 * M), '已等待 12 分钟')
  assert.equal(zh.left(70 * M), '还需约 1 小时 10 分钟')
  assert.equal(zh.missed(39 * M, 44 * M).join(''), '预计 39 分钟，已进行 44 分钟')
  assert.equal(zh.running(0), '刚刚开始')
  assert.equal(zh.missed(0, 5 * M).join(''), '预计不到 1 分钟，已进行 5 分钟')
  assert.equal(textFor('en').waiting(12 * M), 'Waiting 12 min')
})

test('line length grows with time but stays within bounds', () => {
  const lengths = [1, 5, 30, 120, 240, 5000].map((m) => lengthFor(m * M, 30, 200))
  assert.deepEqual([...lengths].sort((a, b) => a - b), lengths)
  assert.ok(lengths[0] >= 30 && lengths.at(-1) <= 200)
  // Thirty times the wait draws nowhere near thirty times the line.
  assert.ok(lengths[4] / lengths[0] < 6)
})
