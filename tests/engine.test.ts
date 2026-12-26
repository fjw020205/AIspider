import assert from 'node:assert/strict'
import {test} from 'node:test'
import {createEngine} from '../src/engine.ts'
import {run as runNotepad} from '../src/targets/notepad.ts'

const target={title:'记事本',className:'Notepad'}

test('C23-1 通用引擎：绑定单次调用并传入等待标记',async()=>{
  const calls:any[]=[]
  const engine=createEngine({async call(action,args){calls.push([action,args]);return true}})
  const result=await engine.locate(target,{waiting:true})
  assert.deepEqual(result,{mode:'bind',attempts:1})
  assert.deepEqual(calls,[['bind',{target,waiting:true}]])
})

test('C23-1 通用引擎：聚焦等待就绪、超时停止、不可重试立即失败与可重试续等',async()=>{
  let now=0
  const sleep=async(ms:number)=>{now+=ms}
  const focusCalls:any[]=[]
  const engine=createEngine({
    async call(action,args){focusCalls.push([action,args]);return focusCalls.length===2}
  },{now:()=>now,sleep})
  const result=await engine.locate(target,{mode:'focus',timeoutMs:1000,pollMs:100})
  assert.deepEqual(result,{mode:'focus',attempts:2})
  assert.equal(focusCalls.length,2)

  let timeoutNow=0
  let timeoutCalls=0
  const timeoutEngine=createEngine({
    async call(){timeoutCalls++;return false}
  },{now:()=>timeoutNow,sleep:async(ms)=>{timeoutNow+=ms}})
  await assert.rejects(timeoutEngine.locate(target,{mode:'focus',timeoutMs:50,pollMs:100}),/等待目标窗口超时/)
  assert.equal(timeoutCalls,1)

  let fatalCalls=0
  const fatalEngine=createEngine({async call(){fatalCalls++;throw Error('窗口被遮挡，已停止')}})
  await assert.rejects(fatalEngine.locate(target,{retry:()=>true}),/窗口被遮挡/)
  assert.equal(fatalCalls,1)

  let retryNow=0
  let retryCalls=0
  const retryEngine=createEngine({
    async call(){retryCalls++;if(retryCalls===1) throw Error('窗口尚未就绪');return true}
  },{now:()=>retryNow,sleep:async(ms)=>{retryNow+=ms}})
  const retryResult=await retryEngine.locate(target,{mode:'focus',waiting:true,timeoutMs:500,pollMs:100,retry:()=>true})
  assert.deepEqual(retryResult,{mode:'focus',attempts:2})
  assert.equal(retryCalls,2)
})

test('C23-2 通用引擎：自动识别优先 UIA，无有效文本回退 OCR，指定策略不串用',async()=>{
  const actions:string[]=[]
  const engine=createEngine({async call(action){
    actions.push(action)
    if(action==='scan') return [{role:'Text',text:'   ',x:0,y:0},{role:'Text',text:'你好',x:.2,y:.3},{role:'Button',text:'发送',x:.2,y:.4}]
    return [{role:'OCR',text:'不应使用',x:0,y:0}]
  }})
  const items=await engine.recognize({area:[.2,.2,.9,.7],accept:item=>item.role==='Text'&&!!item.text.trim()})
  assert.deepEqual(items,[{role:'Text',text:'你好',x:.2,y:.3}])
  assert.deepEqual(actions,['scan'])

  const fallbackActions:string[]=[]
  const fallback=createEngine({async call(action){
    fallbackActions.push(action)
    if(action==='scan') return [{role:'Text',text:' ',x:0,y:0}]
    return [{role:'OCR',text:'回退文本',x:.1,y:.2},{role:'OCR',text:'  ',x:0,y:0}]
  }})
  const fallbackItems=await fallback.recognize({area:[0,0,1,1],method:'auto'})
  assert.deepEqual(fallbackItems,[{role:'OCR',text:'回退文本',x:.1,y:.2}])
  assert.deepEqual(fallbackActions,['scan','ocr'])

  const uiaActions:string[]=[]
  const uia=createEngine({async call(action){uiaActions.push(action);return []}})
  assert.deepEqual(await uia.recognize({area:[0,0,1,1],method:'uia'}),[])
  assert.deepEqual(uiaActions,['scan'])

  const ocrActions:string[]=[]
  const ocr=createEngine({async call(action){ocrActions.push(action);return [{role:'OCR',text:'文字',x:0,y:0}]}})
  assert.deepEqual(await ocr.recognize({area:[0,0,1,1],method:'ocr'}),[{role:'OCR',text:'文字',x:0,y:0}])
  assert.deepEqual(ocrActions,['ocr'])
})

test('C23-2 通用引擎：识别区域或结果格式无效立即报错',async()=>{
  let calls=0
  const engine=createEngine({async call(){calls++;return []}})
  await assert.rejects(engine.recognize({area:[0,0,1]}),/识别区域无效/)
  assert.equal(calls,0)
  const bad=createEngine({async call(){return {not:'array'}}})
  await assert.rejects(bad.recognize({area:[0,0,1,1]}),/识别结果格式无效/)
})

test('C23-3 通用引擎：点击缺校验不执行，校验失败或抛错不重复点击',async()=>{
  let calls=0
  const engine=createEngine({async call(action,args){
    calls++
    assert.equal(action,'click')
    assert.deepEqual(args,{area:[.2,.7,.9,1],rule:{text:'发送'},expectedDraft:'你好'})
    return {clicked:true}
  }})
  await assert.rejects(engine.click({rule:{text:'发送'}} as any),/点击操作缺少校验/)
  assert.equal(calls,0)
  await assert.rejects(engine.click({
    area:[.2,.7,.9,1],rule:{text:'发送'},expectedDraft:'你好',
    verify:async()=>false,verifyFailure:'发送后未确认'
  }),/发送后未确认/)
  await assert.rejects(engine.click({
    area:[.2,.7,.9,1],rule:{text:'发送'},expectedDraft:'你好',
    verify:async()=>{throw Error('页面变化')}
  }),/页面变化/)
  assert.equal(calls,2)
})

test('C23-3 通用引擎：adaptive 标记透传给点击与输入',async()=>{
  const calls:any[]=[]
  const engine=createEngine({async call(action,args){calls.push([action,args]);return true}})
  await engine.click({area:[.2,.74,.98,1],rule:{text:'发送'},expectedDraft:'你好',adaptive:true,verify:()=>true})
  await engine.input({area:[.2,.74,.98,1],rule:{role:'Edit'},text:'你好',adaptive:true,verify:()=>true})
  assert.equal(calls[0][0],'click')
  assert.equal(calls[0][1].adaptive,true)
  assert.equal(calls[1][0],'type')
  assert.equal(calls[1][1].adaptive,true)
})

test('C23-3 通用引擎：自适应 OCR 先取布局并按历史区域识别',async()=>{
  for(const method of ['ocr','auto'] as const){
    const actions:any[]=[]
    const engine=createEngine({async call(action:string,args?:any){
      actions.push([action,args])
      if(action==='layout') return {column:[.3,.93],history:[.3,.1,.93,.75],actions:[.28,.73,.95,.96]}
      if(action==='scan') return []
      if(action==='ocr') return [{role:'OCR',text:'文字',x:.4,y:.3,col:.15}]
      throw Error('未预期动作：'+action)
    }})
    const rows=await engine.recognize({area:[.2,.22,.97,.74],method,extra:{adaptive:true}})
    assert.deepEqual(rows,[{role:'OCR',text:'文字',x:.4,y:.3,col:.15}])
    assert.deepEqual(actions.map(call=>call[0]),method==='ocr'?['layout','ocr']:['scan','layout','ocr'])
    const ocrCall=actions.find(call=>call[0]==='ocr')
    assert.deepEqual(ocrCall[1],{area:[.3,.1,.93,.75],adaptive:true,excludeSuggestions:true,dialogueOnly:true})
  }
  const invalid=createEngine({async call(action:string){
    if(action==='layout') return {history:[.3,.1]}
    throw Error('未预期动作：'+action)
  }})
  await assert.rejects(()=>invalid.recognize({area:[.2,.22,.97,.74],method:'ocr',extra:{adaptive:true}}),/页面布局或缩放不一致/)
})
test('C23-3 通用引擎：输入拒绝空文本，缺校验不执行，校验失败只执行一次',async()=>{
  let calls=0
  const engine=createEngine({async call(action,args){
    calls++
    assert.equal(action,'type')
    assert.deepEqual(args,{area:[.2,.7,.9,1],rule:{role:'Edit'},text:'正常咨询'})
    return {typed:true}
  }})
  await assert.rejects(engine.input({rule:{role:'Edit'},text:'  ',verify:()=>true} as any),/输入文本不能为空/)
  await assert.rejects(engine.input({rule:{role:'Edit'},text:'正常咨询'} as any),/输入操作缺少校验/)
  assert.equal(calls,0)
  await assert.rejects(engine.input({area:[.2,.7,.9,1],rule:{role:'Edit'},text:'正常咨询',verify:()=>false}),/输入后校验失败/)
  assert.equal(calls,1)
  const result=await engine.input({area:[.2,.7,.9,1],rule:{role:'Edit'},text:'正常咨询',verify:async()=>true})
  assert.deepEqual(result,{typed:true})
  assert.equal(calls,2)
})

test('C23-4 通用引擎：等待轮询检查点、满足返回、超时按自定义提示报错',async()=>{
  let now=0
  const checks:number[]=[]
  let reads=0
  const engine=createEngine({async call(){return null}},{
    now:()=>now,sleep:async(ms)=>{now+=ms},
    control:{async checkpoint(){checks.push(now)}}
  })
  const value=await engine.waitFor(
    async()=>++reads<3?'wait':'ready',
    item=>item==='ready',
    {timeoutMs:1000,pollMs:100}
  )
  assert.equal(value,'ready')
  assert.equal(reads,3)
  assert.deepEqual(checks,[0,100,200])
  assert.equal(now,200)

  let timeoutNow=0
  let timeoutReads=0
  const timeoutEngine=createEngine({async call(){return null}},{
    now:()=>timeoutNow,sleep:async(ms)=>{timeoutNow+=ms}
  })
  await assert.rejects(timeoutEngine.waitFor(
    async()=>++timeoutReads,
    ()=>false,
    {timeoutMs:250,pollMs:100,timeoutMessage:'仍然没有回复'}
  ),/仍然没有回复/)
  assert.equal(timeoutReads,3)
  assert.equal(timeoutNow,300)
})

test('C23-4 通用引擎：独立校验返回原值或直接抛错',async()=>{
  const engine=createEngine({async call(){return null}})
  assert.equal(await engine.verify(3,v=>v===3,'校验通过'),3)
  await assert.rejects(engine.verify(3,v=>v===4,'数量不符'),/数量不符/)
})

test('C23-5 通用引擎：记事本只读经定位与识别执行',async()=>{
  const actions:any[]=[]
  const logs:any[]=[]
  const original=console.log
  console.log=(...args:any[])=>{logs.push(args)}
  try{
    await runNotepad({async call(action,args){
      actions.push([action,args])
      if(action==='scan') return [{role:'Text',text:'记事本正文',x:.1,y:.2},{role:'Button',text:'按钮',x:.1,y:.3}]
      return []
    }},'read')
  } finally {
    console.log=original
  }
  assert.deepEqual(actions.map(call=>call[0]),['bind','scan'])
  assert.deepEqual(actions[0][1],{target:{title:'记事本|Notepad',className:'Notepad'}})
  assert.deepEqual(logs,[[[{role:'Text',text:'记事本正文',x:.1,y:.2}]]])
})

test('C23-5 通用引擎：记事本识别无有效文本时回退 OCR',async()=>{
  const actions:string[]=[]
  const original=console.log
  console.log=()=>{}
  try{
    await runNotepad({async call(action){
      actions.push(action)
      if(action==='scan') return [{role:'Button',text:'按钮',x:.1,y:.3}]
      if(action==='ocr') return [{role:'OCR',text:'OCR 文本',x:.2,y:.2}]
      return true
    }},'read')
  } finally {
    console.log=original
  }
  assert.deepEqual(actions,['bind','scan','ocr'])
})
