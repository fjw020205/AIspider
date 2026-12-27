import test from 'node:test'
import assert from 'node:assert/strict'
import {appendFileSync,existsSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {clearModelCalls,exportModelCalls,readModelCalls,sanitizeCallText,setModelLog,writeModelLog} from '../src/modelLog.ts'
import {clearTraceEvents,readObservability,readTraceEvents,sanitizeTraceLogFile,setTraceLog,writeTraceEvent} from '../src/observability.ts'
import {suggestDraft} from '../src/suggest.ts'
import {conversation,workflowModel} from '../src/dify.ts'

function setup(t:any){
  const root=mkdtempSync(join(tmpdir(),'aispider-obs-'))
  const calls=join(root,'model-calls.jsonl')
  const events=join(root,'trace-events.jsonl')
  setModelLog(calls)
  setTraceLog(events)
  t.after(()=>{setModelLog(undefined);setTraceLog(undefined);rmSync(root,{recursive:true,force:true})})
  return {root,calls,events}
}

function saveEnv(keys:string[]){
  const saved=Object.fromEntries(keys.map(key=>[key,process.env[key]]))
  return ()=>{
    for(const key of keys){
      if(saved[key]===undefined) delete process.env[key]
      else process.env[key]=saved[key]
    }
  }
}

test('C113-1 trace 字段写入、读取、CSV 追加列与图片脱敏', t=>{
  const {root,calls}=setup(t)
  writeModelLog({service:'DeepSeek',operation:'workflow',appType:'chat',endpoint:'https://api.deepseek.com/chat/completions',
    input:'上海张江网点电话',output:'建议 [1]',durationMs:120,tokens:100,inputTokens:70,outputTokens:30,status:'ok',
    traceId:'tr-abc_123',taskId:'task-001',phase:'建议草稿'})
  const monitor=readModelCalls()
  assert.equal(monitor.rows.length,1)
  assert.equal(monitor.rows[0].traceId,'tr-abc_123')
  assert.equal(monitor.rows[0].taskId,'task-001')
  assert.equal(monitor.rows[0].phase,'建议草稿')
  const dest=join(root,'out.csv')
  exportModelCalls(calls,dest)
  const csv=readFileSync(dest,'utf8')
  assert.ok(csv.includes('拦截或错误原因,TraceId,TaskId,阶段'))
  assert.ok(csv.includes('tr-abc_123,task-001,建议草稿'))
  const clean=sanitizeCallText('截图 data:image/png;base64,AAAA////++++==== 已省略')
  assert.ok(!clean.includes('base64') && !clean.includes('AAAA'))
  assert.match(clean,/图片已省略/)
})

test('C113-2 观测聚合返回 P95、成功率、分组与调用链', t=>{
  const {root,calls,events}=setup(t)
  writeModelLog({service:'DeepSeek',operation:'workflow',appType:'chat',endpoint:'https://api.deepseek.com/chat/completions',
    input:'建议草稿',durationMs:100,tokens:100,status:'ok',traceId:'tr-obs',taskId:'task-obs',phase:'建议草稿'})
  writeModelLog({service:'Dify',operation:'reply',appType:'workflow',endpoint:'https://api.dify.ai/v1/workflows/run',
    input:'自动回复',durationMs:300,tokens:100,status:'ok',traceId:'tr-obs',taskId:'task-obs',phase:'自动流程'})
  writeModelLog({service:'DeepSeek',operation:'vision',appType:'chat',endpoint:'https://api.deepseek.com/chat/completions',
    input:'聊天区域截图（图片不记录）',durationMs:200,tokens:100,status:'error',error:'视觉结果无效'})
  writeTraceEvent({traceId:'tr-obs',taskId:'task-obs',kind:'task',phase:'启动',status:'ok',durationMs:0,detail:'目标：查询网点电话'})
  writeTraceEvent({traceId:'tr-obs',taskId:'task-obs',kind:'rag',phase:'知识检索',status:'ok',durationMs:12,detail:'命中 1 条：branch-sh-01'})
  writeTraceEvent({traceId:'tr-obs',taskId:'task-obs',kind:'draft',phase:'建议草稿',status:'ok',durationMs:150,detail:'模型生成建议草稿'})
  const view=readObservability({modelFile:calls,traceFile:events})
  assert.equal(view.summary.total,3)
  assert.equal(view.metrics.p95DurationMs,300)
  assert.equal(view.metrics.successRate,0.6667)
  assert.ok(view.groups.some(group=>group.service==='DeepSeek'&&group.operation==='workflow'&&group.total===1))
  const trace=view.traces.find(item=>item.traceId==='tr-obs')
  assert.ok(trace)
  assert.equal(trace!.taskId,'task-obs')
  assert.ok(trace!.events.some(event=>event.kind==='rag'))
  assert.ok(trace!.events.some(event=>event.kind==='model'))
  assert.ok(trace!.events.some(event=>event.kind==='draft'))
  assert.equal(trace!.tokens,200)
  assert.equal(trace!.status,'ok')
  const empty=readObservability({modelFile:join(root,'missing.jsonl'),traceFile:join(root,'missing-events.jsonl')})
  assert.deepEqual(empty.metrics,{p95DurationMs:0,successRate:0})
  assert.deepEqual(empty.groups,[])
  assert.deepEqual(empty.traces,[])
  assert.equal(empty.budget.dailyLimit,0)
})

test('C113-3 预算护栏按单日/单任务拦截且不发起网络请求', async t=>{
  const {calls}=setup(t)
  const restore=saveEnv(['MODEL_BUDGET_DAILY_CNY','MODEL_BUDGET_TASK_CNY'])
  const originalFetch=globalThis.fetch
  let fetches=0
  globalThis.fetch=(async()=>{fetches++; throw Error('不应发起网络请求')}) as typeof fetch
  t.after(()=>{restore();globalThis.fetch=originalFetch})
  writeModelLog({service:'DeepSeek',operation:'workflow',appType:'chat',endpoint:'https://api.deepseek.com/chat/completions',
    input:'已花费',durationMs:50,tokens:100,status:'ok',traceId:'tr-a',taskId:'task-a',phase:'测试'})
  assert.equal(readModelCalls().summary.cost,0.0002)
  process.env.MODEL_BUDGET_DAILY_CNY='0.0001'
  delete process.env.MODEL_BUDGET_TASK_CNY
  await assert.rejects(()=>workflowModel('预算测试','DeepSeek','test-key'),/预算超限/)
  assert.equal(fetches,0)
  let monitor=readModelCalls()
  assert.equal(monitor.rows[0].status,'blocked')
  assert.match(monitor.rows[0].issue??'',/单日预算超限/)
  assert.equal(monitor.rows[0].cost,0)
  assert.equal(monitor.rows[0].tokens,undefined)
  delete process.env.MODEL_BUDGET_DAILY_CNY
  process.env.MODEL_BUDGET_TASK_CNY='0.0001'
  await assert.rejects(()=>workflowModel('预算测试','DeepSeek','test-key',{traceId:'tr-a',taskId:'task-a',phase:'测试'}),/预算超限/)
  assert.equal(fetches,0)
  monitor=readModelCalls()
  assert.equal(monitor.rows[0].status,'blocked')
  assert.match(monitor.rows[0].issue??'',/单任务预算超限/)
  assert.equal(monitor.rows[0].traceId,'tr-a')
  await assert.rejects(()=>conversation({traceId:'tr-a',taskId:'task-a',phase:'自动流程'})('预算回复测试'),/预算超限/)
  assert.equal(fetches,0)
  monitor=readModelCalls()
  assert.equal(monitor.rows[0].status,'blocked')
  assert.equal(monitor.rows[0].service,'Dify')
  assert.equal(monitor.rows[0].operation,'reply')
  assert.equal(monitor.rows[0].traceId,'tr-a')
  const view=readObservability({modelFile:calls})
  assert.equal(view.budget.taskLimit,0.0001)
  assert.equal(view.budget.taskExceeded,true)
})

test('C113-4 Dify 回复透传 trace 且未设置预算时正常调用', async t=>{
  const {calls}=setup(t)
  const restore=saveEnv(['MODEL_BUDGET_DAILY_CNY','MODEL_BUDGET_TASK_CNY','DIFY_BASE_URL','DIFY_API_KEY','DIFY_APP_TYPE'])
  const originalFetch=globalThis.fetch
  delete process.env.MODEL_BUDGET_DAILY_CNY
  delete process.env.MODEL_BUDGET_TASK_CNY
  process.env.DIFY_BASE_URL='https://api.dify.ai/v1'
  process.env.DIFY_API_KEY='test-dify-key'
  process.env.DIFY_APP_TYPE='chat'
  globalThis.fetch=(async()=>new Response(JSON.stringify({answer:'正常回复',usage:{total_tokens:20}}),{status:200,headers:{'Content-Type':'application/json'}})) as typeof fetch
  t.after(()=>{restore();globalThis.fetch=originalFetch})
  const reply=await conversation({traceId:'tr-chat',taskId:'task-chat',phase:'自动流程'})('客户问题')
  assert.equal(reply,'正常回复')
  const row=readModelCalls(calls).rows[0]
  assert.equal(row.traceId,'tr-chat')
  assert.equal(row.taskId,'task-chat')
  assert.equal(row.phase,'自动流程')
})

test('C113-5 建议草稿写入 RAG/草稿事件并串联模型调用 trace', async t=>{
  const {calls,events}=setup(t)
  const restore=saveEnv(['MODEL_BUDGET_DAILY_CNY','MODEL_BUDGET_TASK_CNY'])
  const originalFetch=globalThis.fetch
  delete process.env.MODEL_BUDGET_DAILY_CNY
  delete process.env.MODEL_BUDGET_TASK_CNY
  globalThis.fetch=(async()=>new Response(JSON.stringify({
    choices:[{message:{content:'建议 [1] 上海张江网点电话 021-12345678'}}],
    usage:{total_tokens:12,prompt_tokens:8,completion_tokens:4}
  }),{status:200,headers:{'Content-Type':'application/json'}})) as typeof fetch
  t.after(()=>{restore();globalThis.fetch=originalFetch})
  const result=await suggestDraft('上海张江网点电话',{
    retrieve:()=>({refused:false,hits:[{id:'branch-sh-01',title:'上海张江网点',content:'电话 021-12345678'}],mode:'hybrid'}),
    model:prompt=>workflowModel(prompt,'DeepSeek','test-key',{traceId:'tr-suggest',taskId:'task-suggest',phase:'建议草稿'}),
    traceId:'tr-suggest',taskId:'task-suggest'
  })
  assert.equal(result.ok,true)
  assert.ok(result.draft?.includes('[1]'))
  const trace=readObservability({modelFile:calls,traceFile:events}).traces.find(item=>item.traceId==='tr-suggest')
  assert.ok(trace)
  assert.equal(trace!.taskId,'task-suggest')
  assert.ok(trace!.events.some(event=>event.kind==='rag'&&event.status==='ok'))
  assert.ok(trace!.events.some(event=>event.kind==='model'))
  assert.ok(trace!.events.some(event=>event.kind==='draft'&&event.status==='ok'))
  const refused=await suggestDraft('你们卖手机吗',{
    retrieve:()=>({refused:true,reason:'知识库未覆盖',hits:[],mode:'hybrid'}),
    traceId:'tr-refuse',taskId:'task-refuse'
  })
  assert.equal(refused.ok,false)
  const refusedEvents=readTraceEvents(events).filter(event=>event.traceId==='tr-refuse')
  assert.ok(refusedEvents.some(event=>event.kind==='rag'&&event.status==='blocked'))
  assert.ok(refusedEvents.some(event=>event.kind==='draft'&&event.status==='blocked'))
})

test('C113-6 日志自动裁剪旧行与 trace 事件脱敏/清空', t=>{
  const {calls,events}=setup(t)
  const restore=saveEnv(['OBS_LOG_MAX_BYTES','OBS_LOG_MAX_ROWS'])
  t.after(restore)
  process.env.OBS_LOG_MAX_BYTES='10'
  process.env.OBS_LOG_MAX_ROWS='2'
  for(let i=1;i<=3;i++) writeModelLog({service:'DeepSeek',operation:'check',endpoint:'x',input:`第 ${i} 次`,durationMs:i,status:'ok'})
  const lines=readFileSync(calls,'utf8').trim().split('\n')
  assert.equal(lines.length,2)
  assert.equal(readModelCalls().summary.total,2)
  restore()
  writeTraceEvent({traceId:'tr-sanitize',kind:'rag',phase:'知识检索',status:'ok',durationMs:5,detail:'手机号：13800138000 截图 data:image/png;base64,AAAA'})
  appendFileSync(events,JSON.stringify({at:new Date().toISOString(),traceId:'tr-old',kind:'rag',phase:'知识检索',status:'ok',durationMs:5,detail:'手机号：13800138000 data:image/png;base64,AAAA'})+'\n{broken\n','utf8')
  assert.deepEqual(sanitizeTraceLogFile(events),{rewritten:2,dropped:1,changed:1})
  const raw=readFileSync(events,'utf8')
  assert.ok(!raw.includes('13800138000') && !raw.includes('base64') && !raw.includes('AAAA'))
  assert.ok(raw.includes('[已脱敏]')&&raw.includes('图片已省略'))
  assert.deepEqual(sanitizeTraceLogFile(events),{rewritten:2,dropped:0,changed:0})
  assert.equal(clearTraceEvents(events),true)
  assert.equal(clearTraceEvents(events),false)
  assert.equal(existsSync(events),false)
  assert.equal(clearModelCalls(calls),true)
  assert.equal(clearModelCalls(calls),false)
})
