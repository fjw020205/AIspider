import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {createTaskStore,MAX_TASKS,type TaskRecord} from '../src/taskStore.ts'
import {runFlow,type FlowPort,type FlowRow,type FlowState} from '../src/flow.ts'

const BOT = '亲亲，请问有什么可以帮您的呢，您可以先输入一下运单号，小通为您查询处理'

function tempFile() {
  const dir = mkdtempSync(join(tmpdir(), 'aispider-task-'))
  return {file: join(dir, 'tasks.json'), dir}
}

function makeRecord(id: string, overrides: Partial<TaskRecord> = {}): TaskRecord {
  const suffix = id.slice(-2)
  const time = `2026-12-22T10:00:${suffix}.000Z`
  return {
    id, startedAt: time, updatedAt: time,
    config: {goal: '查询网点电话', order: '', method: 'auto', maxTurns: 8, timeoutMs: 60000},
    status: 'done', steps: [], rows: [], ...overrides
  }
}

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

function flowState(overrides: Partial<FlowState> = {}): FlowState {
  return {
    sent: [], transferAttempts: 0, transferConfirmed: false, modelCalls: 0,
    transferMode: false, transferReason: '', branchSent: false, orderSent: false,
    consultationSent: false, turns: 0, ...overrides
  }
}

test('任务历史：保存倒序读取、最多保留 20 条、更新去重、坏文件返回空', () => {
  const {file, dir} = tempFile()
  try {
    assert.deepEqual(createTaskStore(file).list(), [])
    const store = createTaskStore(file)
    for (let i = 1; i <= MAX_TASKS + 5; i++) {
      const id = 'task-' + String(i).padStart(2, '0')
      assert.equal(store.save(makeRecord(id)), true)
    }
    const list = createTaskStore(file).list()
    assert.equal(list.length, MAX_TASKS)
    assert.equal(list[0].id, 'task-' + (MAX_TASKS + 5))
    assert.equal(list.at(-1)!.id, 'task-06')
    assert.equal(store.save(makeRecord('task-06', {status: 'running'})), true)
    const updated = createTaskStore(file).list()
    assert.equal(updated.length, MAX_TASKS)
    assert.equal(updated.find(item => item.id === 'task-06')?.status, 'running')
    writeFileSync(file, '{broken', 'utf8')
    assert.deepEqual(createTaskStore(file).list(), [])
  } finally {
    rmSync(dir, {recursive: true, force: true})
  }
})

test('异常退出：重启后将运行中任务标记为异常退出并写回文件，保留最后进度', () => {
  const {file, dir} = tempFile()
  try {
    const store = createTaskStore(file)
    store.save(makeRecord('task-01', {status: 'done'}))
    store.save(makeRecord('task-02', {status: 'running', phase: '等待回复', steps: ['主动咨询', '等待回复']}))
    const recovered = createTaskStore(file).recoverInterrupted()
    const task = recovered.find(item => item.id === 'task-02')!
    assert.equal(task.status, 'interrupted')
    assert.equal(task.phase, '等待回复')
    assert.deepEqual(task.steps, ['主动咨询', '等待回复'])
    assert.equal(recovered.find(item => item.id === 'task-01')?.status, 'done')
    const persisted = JSON.parse(readFileSync(file, 'utf8')) as TaskRecord[]
    assert.equal(persisted.find(item => item.id === 'task-02')?.status, 'interrupted')
  } finally {
    rmSync(dir, {recursive: true, force: true})
  }
})

test('历史任务清空：删除全部记录并保持可继续写入，空或坏文件返回 false', () => {
  const {file, dir} = tempFile()
  try {
    const store = createTaskStore(file)
    assert.equal(store.clear(), false)
    assert.equal(store.save(makeRecord('task-01')), true)
    assert.equal(store.save(makeRecord('task-02')), true)
    assert.equal(store.list().length, 2)
    assert.equal(store.clear(), true)
    assert.deepEqual(createTaskStore(file).list(), [])
    assert.deepEqual(JSON.parse(readFileSync(file, 'utf8')), [])
    assert.equal(store.clear(), false)
    assert.equal(store.save(makeRecord('task-03')), true)
    assert.equal(createTaskStore(file).list()[0].id, 'task-03')
    writeFileSync(file, '{broken', 'utf8')
    assert.equal(store.clear(), false)
  } finally {
    rmSync(dir, {recursive: true, force: true})
  }
})

test('断点恢复：不重复开场、延续已发送与轮次，继续等待客服回复并输出断点快照', async () => {
  const {port} = scripted(['查询网点号码可点击下方蓝色按钮入口输入您需要查询地区的详细地址进行查询哦~ 【查询网点入口】'])
  const snapshots: FlowState[] = []
  const result = await runFlow(port, {
    goal: '查询网点电话',
    model: async () => { throw Error('恢复任务不应重复调用模型') },
    resume: flowState({sent: ['你好，我想查询网点的联系电话'], turns: 1}),
    onState: state => snapshots.push(state)
  })
  assert.deepEqual(result.sent, ['你好，我想查询网点的联系电话'])
  assert.equal(result.status, 'done')
  assert.equal(result.modelCalls, 0)
  assert.ok(snapshots.length > 0)
  assert.deepEqual(snapshots.at(-1)!.sent, ['你好，我想查询网点的联系电话'])
  assert.equal(snapshots.at(-1)!.turns, 2)
})

test('断点恢复：已请求转人工 2 次时最多再请求至 3 次，之后停止并转人工接管', async () => {
  const {port} = scripted([BOT, BOT])
  const result = await runFlow(port, {
    goal: '转人工',
    model: async () => { throw Error('规则命中时不应调用模型') },
    resume: flowState({
      sent: ['人工客服', '人工客服'], transferAttempts: 2, transferMode: true,
      transferReason: '目标为转人工', turns: 2
    })
  })
  assert.deepEqual(result.sent, ['人工客服', '人工客服', '人工客服'])
  assert.equal(result.transferAttempts, 3)
  assert.equal(result.transferConfirmed, false)
  assert.equal(result.status, 'manual')
  assert.match(result.reason, /未确认转接人工/)
})
