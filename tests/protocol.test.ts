import test from 'node:test'
import assert from 'node:assert/strict'
import {PassThrough} from 'node:stream'
import {worker, forwardStderr, codePageEncoding} from '../src/worker.ts'

test('Python worker responds over JSON Lines', async () => {
  const instance = worker()
  try { assert.equal(await instance.call('ping'), '就绪') }
  finally { instance.close() }
})

test('控制台代码页识别：936 用 cp936，65001 或未知用 UTF-8', () => {
  assert.equal(codePageEncoding('Active code page: 936\r\n'), 'cp936:replace')
  assert.equal(codePageEncoding('活动代码页: 936\r\n'), 'cp936:replace')
  assert.equal(codePageEncoding('Active code page: 65001\r\n'), 'utf-8:replace')
  assert.equal(codePageEncoding(''), 'utf-8:replace')
})

test('stderr 透传原始字节，不按 UTF-8 重编码', async () => {
  const source = new PassThrough()
  const out: Buffer[] = []
  forwardStderr(source, {write(chunk: Uint8Array | string) { out.push(Buffer.from(chunk)); return true }})
  const bytes = Buffer.from([0xb5, 0xc7, 0xc2, 0xbc, 0xd7, 0xb4, 0xcc, 0xac, 0x0a])
  source.write(bytes)
  source.end()
  await new Promise(resolve => setImmediate(resolve))
  assert.deepEqual(Buffer.concat(out), bytes)
})

test('Python worker 在 cp936 控制台编码下协议仍为 UTF-8', async () => {
  const instance = worker('cp936:replace')
  try { assert.equal(await instance.call('ping'), '就绪') }
  finally { instance.close() }
})
