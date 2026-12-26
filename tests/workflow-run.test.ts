import test from 'node:test'
import assert from 'node:assert/strict'
import {runWorkflowSession,validateWorkflowRun} from '../src/workflowRun.ts'

const readStep={id:'r1',type:'action',op:'read',args:{},saveAs:'text'}
const waitStep={id:'w1',type:'action',op:'wait',args:{timeoutMs:40}}
const clickStep={id:'c1',type:'action',op:'click',args:{text:'发送',role:'Button'}}
const inputStep={id:'i1',type:'action',op:'input',args:{text:'你好',field:'消息'}}
const modelStep={id:'m1',type:'model',prompt:'总结：{{text}}',saveAs:'summary'}

function deps(overrides:Partial<Parameters<typeof runWorkflowSession>[1]>={}){
  const calls:string[]=[]
  const base:Parameters<typeof runWorkflowSession>[1]={
    read:async()=>{calls.push('read'); return '记事本第一行\n第二行'},
    model:async(prompt)=>{calls.push('model:'+prompt); return '已总结'},
    act:async(op,args)=>{calls.push('act:'+op+':'+JSON.stringify(args)); return true},
    sleep:async(ms)=>{calls.push('sleep:'+ms)},
    log:(message)=>calls.push('log:'+message)
  }
  return {calls,deps:{...base,...overrides}}
}

test('只读模式通过注入适配器执行真实 read/wait/model', async()=>{
  const {calls,deps:d}=deps()
  const result=await runWorkflowSession({steps:[readStep,waitStep,modelStep],mode:'read'},d)
  assert.equal(result.steps,3)
  assert.equal(result.modelCalls,1)
  assert.equal(result.variables.text,'记事本第一行\n第二行')
  assert.equal(result.variables.summary,'已总结')
  assert.deepEqual(calls.filter(x=>x.startsWith('act:')),[])
  assert.ok(calls.includes('read'))
  assert.ok(calls.includes('sleep:40'))
  assert.ok(calls.some(x=>x==='model:总结：记事本第一行\n第二行'))
})

test('只读模式在启动前拒绝 click 与 input，包括嵌套步骤', ()=>{
  for(const steps of [
    [clickStep],
    [inputStep],
    [{id:'loop1',type:'loop',times:1,body:[clickStep]}],
    [{id:'cond1',type:'condition',condition:{field:'text',op:'contains',value:'x'},then:[],else:[inputStep]}]
  ]){
    assert.throws(()=>validateWorkflowRun({steps,mode:'read'}),/只读模式禁止点击或输入操作/)
  }
})

test('操作模式必须显式 confirmed===true，否则启动前拒绝', ()=>{
  for(const confirmed of [undefined,false,'true',1]){
    assert.throws(()=>validateWorkflowRun({steps:[clickStep],mode:'operate',confirmed}),/操作模式需人工确认当前窗口与步骤/)
  }
  assert.equal(validateWorkflowRun({steps:[clickStep],mode:'operate',confirmed:true}).mode,'operate')
})

test('操作模式仅在单次确认后执行 click 与 input，并传递规范化参数', async()=>{
  const {calls,deps:d}=deps()
  const result=await runWorkflowSession({steps:[clickStep,inputStep],mode:'operate',confirmed:true},d)
  assert.equal(result.steps,2)
  assert.deepEqual(calls.filter(x=>x.startsWith('act:')),[
    'act:click:{"text":"发送","role":"Button"}',
    'act:input:{"text":"你好","field":"消息"}'
  ])
})

test('操作参数白名单校验：空目标、未知角色、控制字符、超长与多余字段均拒绝', ()=>{
  const bad=[
    {id:'a1',type:'action',op:'click',args:{text:'   ',role:'Button'}},
    {id:'a2',type:'action',op:'click',args:{text:'发送',role:'Script'}},
    {id:'a3',type:'action',op:'click',args:{text:'发送',extra:1}},
    {id:'a4',type:'action',op:'input',args:{text:'你好\n世界'}},
    {id:'a5',type:'action',op:'input',args:{text:'x'.repeat(501)}},
    {id:'a6',type:'action',op:'input',args:{text:'你好',field:''}},
    {id:'a7',type:'action',op:'input',args:{text:'你好',where:'x'}},
    {id:'a8',type:'action',op:'wait',args:{timeoutMs:60001}},
    {id:'a9',type:'action',op:'wait',args:{timeoutMs:1.5}},
    {id:'a10',type:'action',op:'read',args:{area:[0,0,1]}}
  ]
  for(const step of bad){
    assert.throws(()=>validateWorkflowRun({steps:[step],mode:'operate',confirmed:true}))
  }
})

test('C94-1 点击/输入动作识别区域运行透传且非法区域拒绝', async()=>{
  const clickArea={...clickStep,args:{...clickStep.args,area:[.1,.2,.9,.8]}}
  const inputArea={...inputStep,args:{...inputStep.args,area:[.2,.3,.8,.7]}}
  const {calls,deps:d}=deps()
  const result=await runWorkflowSession({steps:[clickArea,inputArea],mode:'operate',confirmed:true},d)
  assert.equal(result.steps,2)
  assert.deepEqual(calls.filter(x=>x.startsWith('act:')),[
    'act:click:{"text":"发送","role":"Button","area":[0.1,0.2,0.9,0.8]}',
    'act:input:{"text":"你好","field":"消息","area":[0.2,0.3,0.8,0.7]}'
  ])
  for(const area of ['0.1,0.2','bad',[-0.1,.2,.9,.8],[.5,.2,.4,.8],[.2,.8,.9,.8],[.1,.2,.9]]){
    assert.throws(()=>validateWorkflowRun({steps:[{...clickStep,args:{...clickStep.args,area}}],mode:'operate',confirmed:true}),/识别区域需为/)
    assert.throws(()=>validateWorkflowRun({steps:[{...inputStep,args:{...inputStep.args,area}}],mode:'operate',confirmed:true}),/识别区域需为/)
  }
})

test('操作前逐次检查控制状态，停止后不执行动作', async()=>{
  let checks=0
  const {calls,deps:d}=deps({
    control:{checkpoint:async()=>{checks++; if(checks>1) throw Error('用户已停止自动发送')}}
  })
  await assert.rejects(()=>runWorkflowSession({steps:[clickStep,inputStep],mode:'operate',confirmed:true},d),/用户已停止自动发送/)
  assert.equal(calls.filter(x=>x.startsWith('act:')).length,1)
})

test('C98-1 首次点击/输入前仅调用一次 beforeAct，失败时不执行动作', async()=>{
  const {calls,deps:d}=deps({
    beforeAct:async()=>{calls.push('bind')},
    act:async(op)=>{calls.push('act:'+op); return true}
  })
  const result=await runWorkflowSession({steps:[clickStep,inputStep],mode:'operate',confirmed:true},d)
  assert.equal(result.steps,2)
  assert.deepEqual(calls.filter(x=>x==='bind'||x.startsWith('act:')),['bind','act:click','act:input'])
  let acted=0
  const failed=deps({
    beforeAct:async()=>{throw Error('绑定目标窗口失败')},
    act:async()=>{acted++; return true}
  })
  await assert.rejects(()=>runWorkflowSession({steps:[clickStep],mode:'operate',confirmed:true},failed.deps),/绑定目标窗口失败/)
  assert.equal(acted,0)
  const readonly=deps({beforeAct:async()=>{readonly.calls.push('bind')}})
  await runWorkflowSession({steps:[readStep,waitStep],mode:'read'},readonly.deps)
  assert.ok(!readonly.calls.includes('bind'))
})

test('wait 分段等待并响应控制状态，不阻塞停止', async()=>{
  const events:string[]=[]
  let check=0
  const {deps:d}=deps({
    sleep:async(ms)=>{events.push('sleep:'+ms)},
    control:{checkpoint:async()=>{check++; events.push('check'); if(check>=3) throw Error('用户已停止自动发送')}}
  })
  await assert.rejects(()=>runWorkflowSession({steps:[{id:'w9',type:'action',op:'wait',args:{timeoutMs:900}}],mode:'read'},d),/用户已停止自动发送/)
  assert.ok(events.includes('sleep:250'))
  assert.ok(events.lastIndexOf('check')>events.indexOf('sleep:250'))
})

test('读取和模型失败直接抛错且不自动重试', async()=>{
  let reads=0, models=0
  const {deps:d}=deps({
    read:async()=>{reads++; throw Error('前台窗口不是记事本')},
    model:async()=>{models++; throw Error('模型调用失败：HTTP 500')}
  })
  await assert.rejects(()=>runWorkflowSession({steps:[readStep],mode:'read'},d),/前台窗口不是记事本/)
  assert.equal(reads,1)
  await assert.rejects(()=>runWorkflowSession({steps:[modelStep],mode:'read'},d),/HTTP 500/)
  assert.equal(models,1)
})

test('只读模式默认拒绝未知模式', ()=>{
  assert.throws(()=>validateWorkflowRun({steps:[readStep],mode:'auto' as any}),/未知运行模式/)
})
