import test from 'node:test'
import assert from 'node:assert/strict'
import {runFlow, type FlowPort, type FlowRow} from '../src/flow.ts'
import {extractGoalFields, goalSatisfied, isEndSignal} from '../src/safety.ts'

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

test('结束信号与目标字段：显式结束语、电话/物流状态识别', () => {
  assert.equal(isEndSignal('感谢您的咨询，祝您生活愉快'), true)
  assert.equal(isEndSignal('请对本次服务进行评价'), true)
  assert.equal(isEndSignal('您的快件正在派送中'), false)
  const branch = extractGoalFields('查询网点电话', '示例网点电话：021-5550-0101')
  assert.equal(branch.phone, '021-5550-0101')
  assert.equal(goalSatisfied('查询网点电话', '示例网点电话：021-5550-0101', branch), true)
  const tracking = extractGoalFields('查询物流进度', '您的快件正在派送中，请留意电话')
  assert.equal(tracking.status, '派送中')
  assert.equal(goalSatisfied('查询物流进度', '您的快件正在派送中', tracking), true)
})

test('循环补强：客服连续重复相同回复时提前停止，不空耗轮次', async () => {
  const {port} = scripted(['好的', '好的'])
  const result = await runFlow(port, {
    goal: '会员积分怎么使用',
    model: async () => '请问您想咨询会员积分的什么问题？'
  })
  assert.equal(result.status, 'manual')
  assert.match(result.reason, /重复相同回复/)
  assert.equal(result.evidence.turns, 2)
  assert.equal(result.sent.length, 2)
  assert.equal(result.outcome, 'unfinished')
  assert.equal(result.evidence.lastAgentReply, '好的')
})

test('循环补强：连续排队等待达到上限时提前转人工', async () => {
  const pending = '正在为您转接人工客服，请耐心等待'
  const {port} = scripted([pending, pending, pending])
  const result = await runFlow(port, {
    goal: '转人工咨询会员积分',
    model: async () => { throw Error('不应调用模型') }
  })
  assert.equal(result.status, 'manual')
  assert.match(result.reason, /连续等待转接 3 次无进展/)
  assert.deepEqual(result.sent, ['人工客服'])
  assert.equal(result.outcome, 'unfinished')
  assert.equal(result.evidence.turns, 3)
})

test('循环补强：客服结束语在目标未验证时保守停止，在人工咨询后正常完成', async () => {
  const unfinished = scripted(['会员积分可以在会员中心查看，祝您生活愉快'])
  const r1 = await runFlow(unfinished.port, {
    goal: '会员积分怎么使用',
    model: async () => '请问您想咨询会员积分的什么问题？'
  })
  assert.equal(r1.status, 'manual')
  assert.match(r1.reason, /已结束会话但目标未完成/)
  assert.equal(r1.outcome, 'unfinished')

  const finished = scripted(['人工客服已接入', '会员积分在会员中心查看，祝您生活愉快'])
  const r2 = await runFlow(finished.port, {
    goal: '转人工咨询会员积分',
    model: async () => { throw Error('不应调用模型') }
  })
  assert.equal(r2.status, 'done')
  assert.match(r2.reason, /客服已结束会话/)
  assert.equal(r2.outcome, 'completed')
  assert.equal(r2.transferConfirmed, true)
  assert.equal(r2.evidence.lastAgentReply, '会员积分在会员中心查看，祝您生活愉快')
})

test('结构化结果：物流状态目标给出 completed 与字段证据', async () => {
  const {port} = scripted(['您的快件正在派送中，请留意电话'])
  const result = await runFlow(port, {
    goal: '查询物流进度',
    model: async () => { throw Error('不应调用模型') }
  })
  assert.equal(result.status, 'done')
  assert.equal(result.outcome, 'completed')
  assert.equal(result.evidence.fields.status, '派送中')
  assert.equal(result.evidence.lastAgentReply, '您的快件正在派送中，请留意电话')
  assert.equal(result.evidence.turns, 1)
  assert.equal(result.evidence.sentCount, 1)
})

test('结构化结果：模型判断结束但目标字段未验证时标记 partial', async () => {
  let calls = 0
  const {port} = scripted(['您好，会员积分可以在会员中心查看'])
  const result = await runFlow(port, {
    goal: '会员积分怎么使用',
    model: async () => {
      calls++
      return calls === 1 ? '请问您想咨询会员积分的什么问题？' : '[DONE]'
    }
  })
  assert.equal(result.status, 'done')
  assert.equal(result.reason, '模型判断结束')
  assert.equal(result.outcome, 'partial')
  assert.equal(result.modelCalls, 2)
  assert.equal(result.evidence.fields.phone, undefined)
})
