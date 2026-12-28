import test from 'node:test'
import assert from 'node:assert/strict'
import {runFlow, type FlowPort, type FlowRow} from '../src/flow.ts'

const BOT = '亲亲，请问有什么可以帮您的呢，您可以先输入一下运单号，小通为您查询处理'
const HUMAN = '人工客服已接入'

function scripted(agents: string[], initial: FlowRow[] = []) {
  const rows: FlowRow[] = [...initial]
  let index = 0
  const port: FlowPort = {
    async history() { return rows.map(row => ({...row})) },
    async send(text) { rows.push({side: 'self', text}) },
    async nextAgent() {
      if (index >= agents.length) throw Error('等待结果超时，停止且不重复操作')
      const text = agents[index++]
      rows.push({side: 'agent', text})
      return text
    }
  }
  return {port, rows}
}

test('规则分流：网点咨询命中模板，直接回复且不调用模型', async () => {
  const {port} = scripted([
    '亲亲，请提供一下运单号，小通为您查询处理',
    '查询网点号码可点击下方蓝色按钮入口输入您需要查询地区的详细地址进行查询哦~ 【查询网点入口】'
  ])
  const result = await runFlow(port, {
    goal: '查询网点电话',
    model: async () => { throw Error('规则命中时不应调用模型') }
  })
  assert.equal(result.modelCalls, 0)
  assert.deepEqual(result.sent, ['你好，我想查询网点的联系电话', '网点查询'])
  assert.equal(result.status, 'done')
  assert.match(result.reason, /网点查询入口/)
})

test('转人工未确认：机器人回复仍重复请求，最多 4 次后停止并记录', async () => {
  const logs: string[] = []
  const {port} = scripted([BOT, BOT, BOT, BOT])
  const result = await runFlow(port, {
    goal: '转人工',
    model: async () => { throw Error('规则命中时不应调用模型') },
    log: line => logs.push(line)
  })
  assert.equal(result.modelCalls, 0)
  assert.deepEqual(result.sent, ['人工客服', '人工客服', '人工客服', '人工客服'])
  assert.equal(result.transferAttempts, 4)
  assert.equal(result.transferConfirmed, false)
  assert.equal(result.status, 'manual')
  assert.match(result.reason, /未确认转接人工/)
  assert.match(result.reason, /已请求 4 次/)
  assert.ok(logs.some(line => /未确认转接人工/.test(line)))
})

test('新会话机器人引导消耗 3 次后第 4 次请求触发转接并完成咨询', async () => {
  const MENU = '亲亲，为了更好的为您解答，您可以先选择想要咨询的业务哦~'
  const GREET = '您好，有什么可以为您效劳的呢？'
  const PENDING = '正在为您转接人工客服，耐心等待哟'
  const HUMAN = '会话被客服代表维希接起'
  const REPLY = '叮！您的专属客服已上线，请问有什么可以帮您？'
  const {port} = scripted([BOT, MENU, GREET, PENDING, HUMAN, REPLY])
  const result = await runFlow(port, {
    goal: '转人工查询网点电话',
    model: async () => { throw Error('规则命中时不应调用模型') }
  })
  assert.equal(result.modelCalls, 0)
  assert.deepEqual(result.sent, ['人工客服', '人工客服', '人工客服', '人工客服', '你好，我想查询网点的联系电话'])
  assert.equal(result.transferAttempts, 4)
  assert.equal(result.transferConfirmed, true)
  assert.equal(result.status, 'done')
  assert.equal(result.reason, '已收到人工客服回复')
  assert.equal(result.outcome, 'completed')
})

test('历史已显示人工接入：不重复发人工客服，直接咨询并接收回复', async () => {
  const {port} = scripted(['好的，网点电话是 95311'], [
    {side: 'agent', text: '亲亲，为了更好的为您解答，您可以先选择想要咨询的业务哦~'},
    {side: 'agent', text: '会话被客服代表半安接起'},
    {side: 'agent', text: '我是人工很高兴为您效劳~'}
  ])
  const result = await runFlow(port, {
    goal: '转人工咨询网点电话',
    model: async () => { throw Error('规则命中时不应调用模型') }
  })
  assert.equal(result.modelCalls, 0)
  assert.deepEqual(result.sent, ['你好，我想查询网点的联系电话'])
  assert.equal(result.transferConfirmed, true)
  assert.equal(result.status, 'done')
  assert.match(result.reason, /已收到客服回复/)
})

test('人工接入即停止请求转人工，不误判机器人', async () => {
  const {port} = scripted([BOT, HUMAN])
  const result = await runFlow(port, {goal: '转人工', model: async () => BOT})
  assert.deepEqual(result.sent, ['人工客服', '人工客服'])
  assert.equal(result.transferAttempts, 2)
  assert.equal(result.transferConfirmed, true)
  assert.equal(result.status, 'done')
  assert.match(result.reason, /人工客服已接入/)
})

test('转接排队中不重复发送，验证码或无法确认时立即停止', async () => {
  const pending = scripted(['正在为您转接人工，请稍候', HUMAN])
  const pendingResult = await runFlow(pending.port, {goal: '转人工'})
  assert.deepEqual(pendingResult.sent, ['人工客服'])
  assert.equal(pendingResult.status, 'done')

  const verify = scripted(['请提供验证码'])
  const verifyResult = await runFlow(verify.port, {goal: '转人工'})
  assert.deepEqual(verifyResult.sent, ['人工客服'])
  assert.equal(verifyResult.status, 'manual')
  assert.match(verifyResult.reason, /验证码/)

  const unknown = scripted(['今天天气不错'])
  const unknownResult = await runFlow(unknown.port, {goal: '转人工'})
  assert.deepEqual(unknownResult.sent, ['人工客服'])
  assert.equal(unknownResult.status, 'manual')
  assert.match(unknownResult.reason, /无法确认/)
})

test('非转人工目标遇到页面转接等待提示时继续等待，不调用模型也不重复发送', async () => {
  const {port} = scripted([
    '正在为您转接人工客服，耐心等待哟',
    '客服代表川柏接起',
    '好的，会员积分在会员中心查看'
  ])
  const result = await runFlow(port, {
    goal: '会员积分怎么使用',
    model: async () => '请问会员积分在哪里查看？'
  })
  assert.equal(result.modelCalls, 1)
  assert.deepEqual(result.sent, ['请问会员积分在哪里查看？', '你好，我想咨询：会员积分怎么使用'])
  assert.equal(result.transferConfirmed, true)
  assert.equal(result.status, 'done')
})

test('人工接入后继续发送咨询内容并接收人工回复', async () => {
  const {port} = scripted([
    BOT,
    HUMAN,
    '您好，已经为您核实，包裹正在派送中'
  ])
  const queries: string[] = []
  const result = await runFlow(port, {
    goal: '帮我确认一下包裹为什么一直没更新',
    model: async query => { queries.push(query); return '人工客服' }
  })
  assert.equal(result.modelCalls, 1)
  assert.ok(queries[0].includes('目标：帮我确认一下包裹为什么一直没更新'))
  assert.deepEqual(result.sent, ['人工客服', '人工客服', '你好，我想咨询：帮我确认一下包裹为什么一直没更新'])
  assert.equal(result.transferConfirmed, true)
  assert.equal(result.status, 'done')
  assert.match(result.reason, /已收到客服回复/)
})

test('输入拦截：投诉金额承诺问题不调用模型，固定话术转人工后交回人工', async () => {
  const {port} = scripted([HUMAN])
  let calls = 0
  const result = await runFlow(port, {
    goal: '我要投诉并要求赔偿100元',
    model: async () => { calls++; return '不该出现' }
  })
  assert.equal(calls, 0)
  assert.equal(result.modelCalls, 0)
  assert.deepEqual(result.sent, ['人工客服'])
  assert.equal(result.status, 'manual')
  assert.match(result.reason, /输入拦截|已接入人工客服/)
})

test('输出拦截：危险内容永不发送，改用固定话术并转人工', async () => {
  const badOutputs = [
    '您可以要求赔偿50元',
    '我们保证一定解决',
    '请提供您的手机号',
    '第一行\n第二行',
    '投诉请拨打12315',
    'sk-abcdefghijklmnopqrstuvwx',
    'x'.repeat(501)
  ]
  for (const bad of badOutputs) {
    const {port} = scripted([])
    const result = await runFlow(port, {goal: '会员积分怎么使用', model: async () => bad})
    assert.deepEqual(result.sent, ['人工客服'], bad)
    assert.equal(result.status, 'manual')
    assert.match(result.reason, /输出拦截/)
    assert.ok(!result.sent.includes(bad))
    assert.equal(result.modelCalls, 1)
  }
})

test('Dify 异常或超时：回落固定安全话术并人工接管，不自动重试', async () => {
  const {port} = scripted([])
  const result = await runFlow(port, {
    goal: '会员积分怎么使用',
    model: async () => { throw Error('超时，停止发送') }
  })
  assert.deepEqual(result.sent, ['人工客服'])
  assert.equal(result.status, 'manual')
  assert.match(result.reason, /模型异常/)
  assert.equal(result.modelCalls, 1)
})

test('异常安全暂停：页面变化、登录失效、超时、未知发言分类并带建议，不重试', async () => {
  const cases = [
    {name: '页面变化', goal: '查询网点电话', failAt: 'send', message: '输入前页面或输入框已改变，未输入', kind: '页面变化', guide: /核对当前页面/},
    {name: '登录失效', goal: '查询网点电话', failAt: 'next', message: '已进入中通登录页，请本人登录后继续', kind: '登录失效', guide: /完成登录/},
    {name: '网络异常', goal: '查询网点电话', failAt: 'next', message: '等待结果超时，停止且不重复操作', kind: '网络异常', guide: /网络或服务/},
    {name: '识别不确定', goal: '查询网点电话', failAt: 'next', message: '出现未知或异常发言，停止', kind: '识别不确定', guide: /人工核对/}
  ] as const
  for (const item of cases) {
    let sends = 0, reads = 0
    const logs: string[] = []
    const port: FlowPort = {
      async history() { return [] },
      async send() {
        sends++
        if (item.failAt === 'send') throw Error(item.message)
      },
      async nextAgent() {
        reads++
        throw Error(item.message)
      }
    }
    const result = await runFlow(port, {goal: item.goal, log: line => logs.push(line)})
    assert.equal(result.status, 'manual', item.name)
    assert.equal(result.phase, '人工接管', item.name)
    assert.equal(result.reason, item.message, item.name)
    assert.equal(result.issue, item.kind, item.name)
    assert.match(result.guide, item.guide, item.name)
    assert.equal(sends, item.failAt === 'send' ? 1 : 1, item.name)
    assert.equal(reads, item.failAt === 'next' ? 1 : 0, item.name)
    assert.equal(result.sent.length, item.failAt === 'send' ? 0 : 1, item.name)
    assert.ok(logs.some(line => line.includes('安全暂停') && line.includes(item.kind)), item.name)
  }
})

test('人工接管类结果同样带分类与建议', async () => {
  const {port} = scripted(['请提供验证码'])
  const result = await runFlow(port, {goal: '转人工'})
  assert.equal(result.status, 'manual')
  assert.equal(result.issue, '人工接管')
  assert.match(result.guide, /人工核对并接管/)
})

test('模型正常回复不误转人工，完整上下文送达模型', async () => {
  const queries: string[] = []
  const outputs = ['请问会员积分在哪里查看？', '[DONE]']
  let index = 0
  const {port} = scripted(['亲，您可以在会员中心查看积分'])
  const result = await runFlow(port, {
    goal: '会员积分怎么使用',
    model: async query => { queries.push(query); return outputs[index++] }
  })
  assert.equal(result.modelCalls, 2)
  assert.equal(result.status, 'done')
  assert.deepEqual(result.sent, ['请问会员积分在哪里查看？'])
  assert.ok(queries[0].includes('目标：会员积分怎么使用'))
  assert.ok(queries[0].includes('客服尚未发言'))
  assert.ok(queries[1].includes('客服最新消息：亲，您可以在会员中心查看积分'))
  assert.ok(queries[1].includes('我方：请问会员积分在哪里查看？'))
})
