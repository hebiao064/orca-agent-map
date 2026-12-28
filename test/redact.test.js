import { assert, test } from 'orca/testing'
import { redact } from '../src/shared/redact.js'

test('hides what looks like a secret', () => {
  // Assembled here so that no real-looking key sits in the repository.
  const run = 'a1B2c3D4e5F6g7H8'
  for (const secret of ['ada@example.com', `sk-ant-${run}`, `ghp_${run}${run}`, `AKIA${run}`, `eyJ${run}.${run}`, '10.1.2.3:8080', 'https://box.example.com/x?key=1', 'db.example.com', `${run}${run}`, '/Users/ada']) {
    const out = redact(`看这里 ${secret} 完成`)
    assert.ok(!out.includes(secret), secret)
    assert.match(out, /^看这里 .+ 完成$/)
  }
  assert.equal(redact('password: hunter2, next'), 'password: •••, next')
  assert.equal(redact('密码是 abc123，继续'), '密码是 •••，继续')
})

test('leaves ordinary words alone', () => {
  for (const text of ['预计 40 分钟 @14:20 | 工具：Chrome', 'origin/main (64ad34d) merged into ui-redesign', 'Fix src/panel/map.js, version 1.4.324', 'testActivatePlanAndCancel 没过']) assert.equal(redact(text), text)
  assert.equal(redact(null), '')
})
