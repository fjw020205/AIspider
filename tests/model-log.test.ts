import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync, readFileSync, rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import * as api from '../src/dify.ts'
import {defaultModelLog, setModelLog} from '../src/modelLog.ts'

function setup(t: test.TestContext, file = 'nested/model-calls.jsonl') {
  const root = mkdtempSync(join(tmpdir(), 'aispider-calls-'))
  const target = join(root, file)
  setModelLog(target)
  t.after(() => {
    setModelLog(undefined)
    rmSync(root, {recursive: true, force: true})
  })
  return {root, target}
}

test('模型调用追加本机记录，含输入返回耗时用量且不含密钥', async t => {
  const {target} = setup(t)
  Object.assign(process.env, {
    DIFY_API_KEY: 'app-secret-key', DIFY_APP_TYPE: 'workflow', DIFY_BASE_URL: 'https://api.dify.ai/v1',
  })
  let count = 0
  t.mock.method(globalThis, 'fetch', async () => {
    count++
    return Response.json(count === 1
      ? {data: {status: 'succeeded', outputs: {output: 'OK'}, total_tokens: 7}}
      : {data: {status: 'succeeded', outputs: {output: '请提供快递单号'}, total_tokens: 21}})
  })
  assert.match(await api.checkModel('Dify'), /^成功/)
  const input = '目标：查件\n订单号：TEST-0000\n客服最新消息：请提供快递单号\n最近对话记录：\n客服：请提供快递单号'
  assert.equal(await api.conversation()(input), '请提供快递单号')
  const raw = readFileSync(target, 'utf8')
  assert.ok(!raw.includes('app-secret-key') && !raw.includes('Bearer'))
  const rows = raw.trim().split('\n').map(line => JSON.parse(line))
  assert.equal(rows.length, 2)
  assert.equal(rows[0].service, 'Dify')
  assert.equal(rows[0].operation, 'check')
  assert.equal(rows[0].appType, 'workflow')
  assert.match(rows[0].endpoint, /\/workflows\/run$/)
  assert.match(rows[0].input, /连接测试，请只回复 OK/)
  assert.equal(rows[0].output, 'OK')
  assert.equal(rows[0].status, 'ok')
  assert.equal(rows[0].tokens, 7)
  assert.equal(rows[0].cost, 0.000007)
  assert.equal(rows[0].currency, 'CNY')
  assert.ok(typeof rows[0].durationMs === 'number' && rows[0].durationMs >= 0)
  assert.ok(!Number.isNaN(Date.parse(rows[0].at)))
  assert.equal(rows[1].operation, 'reply')
  assert.equal(rows[1].input, input.replace('订单号：TEST-0000', '订单号：[已脱敏]'))
  assert.equal(rows[1].output, '请提供快递单号')
  assert.equal(rows[1].tokens, 21)
  assert.equal(rows[1].cost, 0.000021)
  assert.equal(rows[1].currency, 'CNY')
  assert.equal(rows[1].status, 'ok')
})

test('拦截、超时和错误均写入调用记录', async t => {
  const {target} = setup(t)
  Object.assign(process.env, {DIFY_API_KEY: 'test', DIFY_APP_TYPE: 'workflow', DIFY_BASE_URL: 'https://api.dify.ai/v1'})
  let mode = 0
  t.mock.method(globalThis, 'fetch', async () => {
    if (mode === 0) return Response.json({data: {status: 'succeeded', outputs: {output: '<think>private</think>'}}})
    if (mode === 1) throw new DOMException('private', 'TimeoutError')
    return new Response('private', {status: 500})
  })
  const reply = api.conversation()
  await assert.rejects(reply('样本'), /停止发送/)
  mode = 1
  await assert.rejects(reply('样本'), /超时/)
  mode = 2
  await assert.rejects(reply('样本'), /HTTP 500/)
  const rows = readFileSync(target, 'utf8').trim().split('\n').map(line => JSON.parse(line))
  assert.deepEqual(rows.map(r => r.status), ['blocked', 'error', 'error'])
  assert.equal(rows[0].issue, '思考标记')
  assert.equal(rows[1].error, '超时')
  assert.equal(rows[2].error, 'HTTP 500')
  assert.ok(rows.every(r => typeof r.durationMs === 'number' && r.durationMs >= 0))
})

test('调用记录写入失败不中断调用并输出可读告警', async t => {
  const root = mkdtempSync(join(tmpdir(), 'aispider-calls-'))
  setModelLog(root)
  t.after(() => {
    setModelLog(undefined)
    rmSync(root, {recursive: true, force: true})
  })
  Object.assign(process.env, {DIFY_API_KEY: 'test', DIFY_APP_TYPE: 'workflow', DIFY_BASE_URL: 'https://api.dify.ai/v1'})
  t.mock.method(globalThis, 'fetch', async () => Response.json({data: {status: 'succeeded', outputs: {output: '正常回复'}}}))
  const warnings: unknown[] = []
  t.mock.method(console, 'warn', (...args: unknown[]) => { warnings.push(args.join(' ')) })
  assert.equal(await api.conversation()('样本'), '正常回复')
  assert.equal(warnings.length, 1)
  assert.match(String(warnings[0]), /调用记录写入失败/)
})

test('默认调用记录路径位于本机用户目录且可由模型变量覆盖', () => {
  assert.equal(defaultModelLog({LOCALAPPDATA: 'C:/Users/demo/AppData/Local'} as NodeJS.ProcessEnv),
    join('C:/Users/demo/AppData/Local', 'AIspider', 'zhongtong', 'model-calls.jsonl'))
  assert.equal(defaultModelLog({LOCALAPPDATA: 'C:/x', MODEL_CALL_LOG: 'D:/logs/calls.jsonl'} as NodeJS.ProcessEnv),
    'D:/logs/calls.jsonl')
})
