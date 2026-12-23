import test from 'node:test'
import assert from 'node:assert/strict'
import {PassThrough} from 'node:stream'
import {worker, forwardStderr} from '../src/worker.ts'

test('Python worker responds over JSON Lines', async () => {
  const instance = worker()
  try { assert.equal(await instance.call('ping'), '就绪') }
  finally { instance.close() }
})

test('Python UTF-8 日志透传到控制台不乱码', async () => {
  const source = new PassThrough()
  const out: string[] = []
  forwardStderr(source, {write(chunk: string) { out.push(chunk); return true }})
  const line = '登录状态恢复：关键 cookie 布尔值 customerId=True\n'
  source.write(Buffer.from(line, 'utf8'))
  source.end()
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(out.join(''), line)
})
