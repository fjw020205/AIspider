import test from 'node:test'
import assert from 'node:assert/strict'
import {
  LAST_FRAME_KEY, MAX_FRAME_IMAGE_CHARS, MAX_VIEW_LOGS, RUN_LOGS_KEY,
  parseFrame, parseLogs, serializeFrame, serializeLogs
} from '../src/viewSnapshot.ts'

test('C90-1 运行日志保存与恢复：按业务匹配、最多 80 条、坏数据与错业务忽略', () => {
  assert.equal(RUN_LOGS_KEY, 'aispider.runLogs.v1')
  const logs = Array.from({length: MAX_VIEW_LOGS + 5}, (_, i) => `日志 ${MAX_VIEW_LOGS + 4 - i}`)
  const raw = serializeLogs('zhongtong', logs)
  const restored = parseLogs(raw, 'zhongtong')
  assert.equal(restored.length, MAX_VIEW_LOGS)
  assert.equal(restored[0], `日志 ${MAX_VIEW_LOGS + 4}`)
  assert.equal(restored.at(-1), '日志 5')
  assert.deepEqual(parseLogs(raw, 'notepad'), [])
  assert.deepEqual(parseLogs('{broken', 'zhongtong'), [])
  assert.deepEqual(parseLogs(JSON.stringify({target: 'zhongtong', logs: [1, 'ok', null]}), 'zhongtong'), ['ok'])
})

test('C90-2 最近画面保存与恢复：完整往返、超限图片拒绝、坏数据或未知方向忽略', () => {
  assert.equal(LAST_FRAME_KEY, 'aispider.lastFrame.v1')
  const frame = {
    time: 1700000000000,
    image: 'iVBORw0KGgo=',
    marks: [{role: 'Text', x: 0.2, y: 0.3}],
    rows: [{text: '你好', sender: '客服', fresh: true}, {text: '请问网点', sender: '未知'}],
    candidates: [{x: 0.2, y: 0.3, side: '客服' as const}, {x: 0.8, y: 0.7, side: '' as const}],
    method: 'UIA'
  }
  const raw = serializeFrame('zhongtong', frame)
  assert.ok(raw)
  assert.deepEqual(parseFrame(raw, 'zhongtong'), frame)
  assert.equal(parseFrame(raw, 'notepad'), undefined)
  assert.equal(parseFrame('{broken', 'zhongtong'), undefined)
  assert.equal(serializeFrame('zhongtong', {...frame, image: 'x'.repeat(MAX_FRAME_IMAGE_CHARS + 1)}), null)
  assert.equal(serializeFrame('zhongtong', {...frame, image: ''}), null)
  assert.equal(parseFrame(JSON.stringify({target: 'zhongtong', ...frame, image: 'x'.repeat(MAX_FRAME_IMAGE_CHARS + 1)}), 'zhongtong'), undefined)
  const badSide = JSON.stringify({target: 'zhongtong', ...frame, candidates: [{x: 0.2, y: 0.3, side: '对方'}]})
  assert.equal(parseFrame(badSide, 'zhongtong'), undefined)
  const badMark = JSON.stringify({target: 'zhongtong', ...frame, marks: [{role: 'Text', x: 'bad', y: 0.3}]})
  assert.equal(parseFrame(badMark, 'zhongtong'), undefined)
})
