import test from 'node:test'
import assert from 'node:assert/strict'
import {createControl} from '../src/control.ts'

test('暂停时发送前检查点等待，继续后放行', async () => {
  const control = createControl(() => {})
  control.pause()
  let released = false
  const pending = control.checkpoint().then(() => { released = true })
  await new Promise(resolve => setTimeout(resolve, 20))
  assert.equal(released, false)
  control.resume()
  await pending
  assert.equal(released, true)
})

test('附加真实 TTY 时启用 raw mode 并支持单键暂停继续', () => {
  const control = createControl(() => {})
  const rawModes: boolean[] = []
  let onData: ((chunk: string) => void) | undefined
  const stream = {
    setEncoding() {},
    resume() {},
    setRawMode(value: boolean) { rawModes.push(value) },
    on(event: string, handler: (chunk: string) => void) {
      if (event === 'data') onData = handler
    }
  } as unknown as NodeJS.ReadStream
  control.attach(stream)
  assert.deepEqual(rawModes, [true])
  onData!('p')
  assert.equal(control.state(), 'paused')
  onData!('p')
  assert.equal(control.state(), 'run')
})

test('停止和人工接管都会在检查点终止发送', async () => {
  const stopped = createControl(() => {})
  stopped.stop()
  await assert.rejects(stopped.checkpoint(), /已停止/)
  const manual = createControl(() => {})
  manual.takeover()
  await assert.rejects(manual.checkpoint(), /人工接管/)
})
