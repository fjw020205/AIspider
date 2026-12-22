import test from 'node:test'
import assert from 'node:assert/strict'
import {loop,type NodeRow} from '../src/loop.ts'
import {demo} from '../src/targets/zhongtongMock.ts'

const PHASES=['主动咨询','等待回复','理解回复','继续追问','判断结束','人工接管']
function run(mode:string){
  const port=demo(mode), states=[...loop(port)]
  return {port,states,end:states.at(-1)!}
}

test('S1 主动咨询只开场一次',()=>{
  for(const mode of ['normal','tracking','refusal']){
    const {port,states}=run(mode)
    assert.equal(states[0].status,'已建立基线',mode)
    assert.equal(states[0].phase,'主动咨询',mode)
    assert.deepEqual(states.filter(s=>s.phase==='主动咨询').map(s=>s.status),['已建立基线','模拟回复已生成','模拟草稿已核对'],mode)
    assert.equal(states.find(s=>s.status==='第 1 轮模拟发送已回读')?.phase,'等待回复',mode)
    assert.match(port.calls[0].input,/客服尚未发言/,mode)
    assert.equal(states.filter(s=>s.status==='模拟回复已生成'&&s.phase==='主动咨询').length,1,mode)
  }
  assert.equal(run('tracking').port.sent[0],'请问我的快递到哪里了？')
})

test('S2 等待回复不重复生成，新编号同文消息仍被理解',()=>{
  const rows:NodeRow[]=[{id:'banner',zone:'fixed',side:'未知',text:'你好'}]
  const calls:NodeRow[][]=[], sent:string[]=[]
  let pending='', draft=''
  const port={
    read(){
      const frame=rows.map(r=>({...r}))
      if(pending){const text=pending; pending=''; rows.push({id:`c${rows.length}`,zone:'bubble',side:'客服',text})}
      return frame
    },
    generate(history:NodeRow[]){
      calls.push(history.map(r=>({...r})))
      return calls.length===1?'请问进度？':'好的收到'
    },
    draft(text:string){draft=text; return text},
    submit(){
      sent.push(draft)
      rows.push({id:`s${rows.length}`,zone:'bubble',side:'我方',text:draft})
      if(sent.length===1) pending='你好'
      if(sent.length===2) pending='你好'
    }
  }
  const states=[...loop(port)]
  assert.equal(calls.length,3)
  assert.deepEqual(sent,['请问进度？','好的收到','好的收到'])
  assert.ok(calls[1].some(r=>r.side==='客服'&&r.text==='你好'))
  assert.equal(calls[2].at(-1)?.text,'你好')
  assert.equal(calls[2].at(-1)?.side,'客服')
  assert.notEqual(calls[1].at(-1)?.id,calls[2].at(-1)?.id)
  assert.ok(states.filter(s=>s.status==='等待客服'&&s.phase==='等待回复').length>=5)
  assert.deepEqual(states.filter(s=>s.status==='新消息已核对').map(s=>s.phase),['理解回复','理解回复'])
  assert.equal(states.at(-1)?.status,'人工接管 · 等待超时')
  assert.equal(states.at(-1)?.phase,'人工接管')
})

test('S3 理解回复与继续追问携带完整上下文',()=>{
  const {port,states,end}=run('refusal')
  assert.equal(end.status,'目标完成')
  assert.equal(end.phase,'判断结束')
  assert.deepEqual([...new Set(states.map(s=>s.phase))],['主动咨询','等待回复','理解回复','继续追问','判断结束'])
  assert.ok(states.filter(s=>s.status==='新消息已核对').every(s=>s.phase==='理解回复'))
  assert.deepEqual(states.filter(s=>s.status==='模拟回复已生成').map(s=>s.phase),['主动咨询','继续追问','继续追问','继续追问'])
  assert.deepEqual(states.filter(s=>/^第 \d+ 轮模拟发送已回读$/.test(s.status)).map(s=>s.phase),['等待回复','继续追问','继续追问','继续追问'])
  assert.deepEqual(states.filter(s=>s.phase==='等待回复'&&s.status==='等待再次核对').length>0,true)
  assert.match(port.calls[1].input,/我方：人工客服\n客服：人工客服已接入/)
  assert.match(port.calls[2].input,/我方：人工客服\n客服：人工客服已接入\n我方：MOCK-001\n客服：请问有什么问题？/)
  assert.match(port.calls[3].input,/我方：站点拒收电商件，麻烦协调接收\n客服：是否需要登记投诉？/)
  assert.match(port.calls[4].input,/客服：已登记站点拒收投诉$/)
})

test('S4 三种判断结束出口',()=>{
  const normal=run('normal')
  assert.equal(normal.end.status,'目标完成')
  assert.equal(normal.end.phase,'判断结束')
  assert.equal(normal.states.at(-1),normal.end)

  const tracking=run('tracking')
  assert.equal(tracking.end.status,'已报单号，停止')
  assert.equal(tracking.end.phase,'判断结束')
  assert.equal(tracking.port.sent.at(-1),'700000000016')
  assert.equal(tracking.port.calls.length,2)
  assert.equal(tracking.states.at(-1),tracking.end)

  const limit=run('limit')
  assert.equal(limit.end.status,'已达五轮上限')
  assert.equal(limit.end.phase,'判断结束')
  assert.equal(limit.port.sent.length,5)
  assert.equal(limit.states.at(-1),limit.end)
})

test('S5 人工接管覆盖人工核对、异常与超时',()=>{
  for(const mode of ['manual','bad','failure','timeout','denied','empty','unknown','draft','receipt','changed']){
    const {port,end}=run(mode)
    assert.equal(end.phase,'人工接管',mode)
    assert.match(end.status,/^人工接管 · /,mode)
    assert.equal(port.sent.length,mode==='manual'?2:['receipt','timeout','unknown'].includes(mode)?1:0,mode)
  }
  assert.equal(run('manual').end.status,'人工接管 · 工作流要求人工核对')
  assert.equal(run('timeout').end.status,'人工接管 · 等待超时')
  assert.equal(run('receipt').port.sent.length,1)
})

test('S6 快照阶段完整且草稿暂停不提交',()=>{
  for(const mode of ['normal','tracking','refusal','limit']){
    for(const snapshot of run(mode).states){
      assert.ok(PHASES.includes(snapshot.phase),`${mode} ${snapshot.status} ${snapshot.phase}`)
      assert.ok(Array.isArray(snapshot.rows))
      assert.equal(typeof snapshot.method,'string')
    }
    assert.ok(run(mode).states.every(s=>s.draft===undefined||s.status==='模拟草稿已核对'))
  }
  const p=demo('tracking'), task=loop(p)
  task.next(); task.next()
  const point=task.next().value!
  assert.equal(point.phase,'主动咨询')
  assert.equal(point.draft,'请问我的快递到哪里了？')
  task.return(undefined)
  assert.equal(p.sent.length,0)
  assert.equal(p.calls.length,1)
})
