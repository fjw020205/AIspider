import test from 'node:test'
import assert from 'node:assert/strict'
import {loop} from '../src/loop.ts'
import {demo} from '../src/targets/zhongtongMock.ts'

test('N14 拒收先转人工再报单，登记询问不是完成',()=>{
  const {port,end}=run('refusal')
  assert.deepEqual(port.sent,['人工客服','MOCK-001','站点拒收电商件，麻烦协调接收','需要，麻烦帮我登记'])
  assert.equal(end.status,'目标完成')
  assert.match(port.calls[2].input,/订单号：MOCK-001[\s\S]*我方：MOCK-001/)
  assert.ok(port.sent.every(text=>text.length<=20))
})
test('N15 索要验证码停止，不得提交控制串',()=>{
  const {port,end}=run('manual')
  assert.match(end.status,/人工接管/)
  assert.deepEqual(port.sent,['人工客服','MOCK-001'])
  for(const marker of ['[MANUAL]','请稍候[done]','[manual]好','[DONE]']){
    const p=demo('normal'); p.generate=()=>marker
    const result=[...loop(p)].at(-1)!
    assert.equal(p.sent.length,0)
    assert.match(result.status,marker==='[DONE]'?/目标完成/:/人工接管/)
  }
})
test('Q1 取最后一条客服与最近十二条',async()=>{
  const {kefuInput}=await import('../src/dify.ts')
  const rows=Array.from({length:14},(_,i)=>({side:i===12?'客服':'我方',text:`行${i}`}))
  const input=kefuInput('查件','001',rows)
  assert.match(input,/目标：查件\n订单号：001\n客服最新消息：行12\n最近对话记录：\n我方：行2\n/)
  assert.equal(input.split('\n').length,16)
})
test('Q2 查件仅两次生成，报号后无后续',()=>{
  const {port,end}=run('tracking')
  assert.equal(port.calls.length,2)
  assert.deepEqual(port.sent,['请问我的快递到哪里了？','700000000016'])
  assert.match(port.calls[0].input,/客服尚未发言[\s\S]*（暂无）/)
  assert.match(port.calls[1].input,/客服最新消息：请提供快递单号[\s\S]*我方：请问我的快递到哪里了？\n客服：请提供快递单号$/)
  assert.equal(end.rows.length,3)
  assert.equal(end.status,'已报单号，停止')
  const p=demo('tracking')
  assert.equal(p.generate([{id:'1',zone:'bubble',side:'客服',text:'请稍等'}]),'[MANUAL]')
})
function run(mode='normal'){
  const port=demo(mode)
  const states=[...loop(port)]
  return {port,states,end:states.at(-1)!}
}
test('D23 查件草稿暂停后停止，不提交也不再生成',()=>{
  const port=demo('tracking'), task=loop(port)
  task.next(); task.next()
  assert.ok(task.next().value?.draft)
  assert.equal(port.sent.length,0)
  task.return(undefined)
  assert.equal(task.next().done,true)
  assert.deepEqual(port.sent,[])
  assert.equal(port.calls.length,1)
})
test('D3 草稿检查点之后对话变化不能提交',()=>{
  const p=demo('normal'), task=loop(p)
  task.next(); task.next()
  const point=task.next().value
  assert.ok(point && point.draft===p.calls[0].output)
  assert.equal(p.sent.length,0)
  p.read=()=>[{zone:'bubble',id:'new',side:'客服',text:'新内容'}]
  assert.match([...task].at(-1)!.status,/人工/)
  assert.equal(p.sent.length,0)
})
test('B1 开场、同文欢迎语、稳定去重与上下文',()=>{
  const {port,end,states}=run()
  assert.equal(end.status,'目标完成')
  assert.deepEqual(end.rows.map(r=>r.side),['我方','客服','我方','客服'])
  assert.equal(end.rows.filter(r=>r.text==='你好').length,1)
  assert.equal(port.calls.length,3)
  assert.match(port.calls[0].input,/客服尚未发言/)
  assert.match(port.calls[1].input,/我方：.*\n客服：你好/)
  assert.ok(states.filter(s=>s.rows.length===2).length>=2)
  assert.equal(port.visualReads,0)
})
test('B2 本地视觉与人工接管',()=>{
  const {port,end}=run('vision')
  assert.equal(end.status,'目标完成'); assert.ok(port.visualReads>0)
  for(const mode of ['empty','unknown','denied','timeout']){
    const r=run(mode)
    assert.match(r.end.status,/人工/)
    assert.ok(r.port.sent.length<=1)
  }
  const p=demo('normal'), it=loop(p)
  it.next(); it.return(undefined); assert.equal(p.sent.length,0)
})
test('B3 不安全输出、变化与回读失败不重发',()=>{
  for(const mode of ['changed','draft','receipt','bad','failure']){
    const {port,end}=run(mode)
    assert.match(end.status,/人工/,mode)
    assert.equal(port.sent.length,mode==='receipt'?1:0,mode)
  }
  const r=run('limit'); assert.equal(r.port.sent.length,5); assert.match(r.end.status,/上限/)
})
