import test from 'node:test'
import assert from 'node:assert/strict'
import {existsSync,mkdirSync,mkdtempSync,readdirSync,readFileSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {dirname,join} from 'node:path'
import * as api from '../src/dify.ts'
import {clearModelCalls,estimateCallCost,exportModelCalls,readModelCalls,sanitizeModelLogFile,setModelLog} from '../src/modelLog.ts'

function setup(t:test.TestContext,lines?:string[]){
  const root=mkdtempSync(join(tmpdir(),'aispider-maint-'))
  const target=join(root,'model-calls.jsonl')
  setModelLog(target)
  if(lines) writeFileSync(target,lines.join('\n')+'\n','utf8')
  t.after(()=>{setModelLog(undefined);rmSync(root,{recursive:true,force:true})})
  return {root,target}
}

test('C69-1 输入输出 Token 拆分计价并随调用写入与汇总', async t=>{
  assert.equal(estimateCallCost('DeepSeek',150,100,50,{} as NodeJS.ProcessEnv),0.0003)
  assert.equal(estimateCallCost('DeepSeek',250,200,50,{DEEPSEEK_INPUT_PRICE_PER_MILLION:'1',DEEPSEEK_OUTPUT_PRICE_PER_MILLION:'4'} as NodeJS.ProcessEnv),0.0004)
  assert.equal(estimateCallCost('Dify',500,undefined,undefined,{DIFY_PRICE_PER_MILLION:'4'} as NodeJS.ProcessEnv),0.002)
  const {target}=setup(t)
  const saved={ds:process.env.DEEPSEEK_API_KEY,key:process.env.DIFY_API_KEY,type:process.env.DIFY_APP_TYPE,base:process.env.DIFY_BASE_URL}
  Object.assign(process.env,{DEEPSEEK_API_KEY:'test',DIFY_API_KEY:'test',DIFY_APP_TYPE:'chat',DIFY_BASE_URL:'https://api.dify.ai/v1'})
  t.after(()=>{
    if(saved.ds===undefined) delete process.env.DEEPSEEK_API_KEY; else process.env.DEEPSEEK_API_KEY=saved.ds
    if(saved.key===undefined) delete process.env.DIFY_API_KEY; else process.env.DIFY_API_KEY=saved.key
    if(saved.type===undefined) delete process.env.DIFY_APP_TYPE; else process.env.DIFY_APP_TYPE=saved.type
    if(saved.base===undefined) delete process.env.DIFY_BASE_URL; else process.env.DIFY_BASE_URL=saved.base
  })
  t.mock.method(globalThis,'fetch',async(input:any)=>{
    if(String(input).includes('deepseek')) return Response.json({choices:[{message:{content:'OK'}}],usage:{prompt_tokens:120,completion_tokens:30,total_tokens:150}})
    return Response.json({answer:'正常回复',conversation_id:'c1',metadata:{usage:{prompt_tokens:40,completion_tokens:10,total_tokens:50}}})
  })
  assert.match(await api.checkModel('DeepSeek'),/^成功/)
  assert.equal(await api.conversation()('样本'),'正常回复')
  const rows=readFileSync(target,'utf8').trim().split('\n').map(line=>JSON.parse(line))
  assert.equal(rows.length,2)
  assert.equal(rows[0].service,'DeepSeek')
  assert.equal(rows[0].tokens,150)
  assert.equal(rows[0].inputTokens,120)
  assert.equal(rows[0].outputTokens,30)
  assert.equal(rows[0].cost,0.0003)
  assert.equal(rows[1].service,'Dify')
  assert.equal(rows[1].tokens,50)
  assert.equal(rows[1].inputTokens,40)
  assert.equal(rows[1].outputTokens,10)
  assert.equal(rows[1].cost,0.00005)
  const monitor=readModelCalls()
  assert.equal(monitor.summary.tokens,200)
  assert.equal(monitor.summary.inputTokens,160)
  assert.equal(monitor.summary.outputTokens,40)
  assert.equal(monitor.summary.cost,0.00035)
})

test('C69-2 导出 CSV 含表头、转义与脱敏且默认落在 exports 目录', t=>{
  const {root,target}=setup(t,[
    JSON.stringify({at:'2026-12-22T10:00:00.000Z',service:'Dify',operation:'reply',appType:'chat',endpoint:'https://api.dify.ai/v1/chat-messages',
      input:'你好，"客服"，单号：SF1234567890',output:'第一行\n第二行',durationMs:120,tokens:150,inputTokens:100,outputTokens:50,status:'ok'}),
    JSON.stringify({at:'2026-12-22T10:00:01.000Z',service:'DeepSeek',operation:'check',endpoint:'https://api.deepseek.com/chat/completions',
      input:'连接测试 13800138000',durationMs:300,status:'error',error:'超时'}),
    '{broken'
  ])
  const dest=join(root,'out.csv')
  const result=exportModelCalls(target,dest)
  assert.equal(result.path,dest)
  assert.equal(result.rows,2)
  const csv=readFileSync(dest,'utf8')
  assert.equal(csv.charCodeAt(0),0xFEFF)
  assert.ok(csv.includes('时间,服务,操作,应用类型,端点,状态,耗时ms,Token,输入Token,输出Token,输入缓存Token,输出推理Token,费用,币种,计费口径,输入,输出,拦截或错误原因'))
  assert.ok(csv.includes('"你好，""客服""，单号：[已脱敏]"'))
  assert.ok(csv.includes('"第一行\n第二行"'))
  assert.ok(csv.includes('连接测试 [手机号]'))
  assert.ok(!csv.includes('SF1234567890') && !csv.includes('13800138000'))
  const auto=exportModelCalls(target)
  assert.equal(auto.rows,2)
  assert.ok(auto.path.startsWith(join(root,'exports')))
  assert.ok(auto.path.endsWith('.csv'))
  assert.equal(existsSync(auto.path),true)
  const empty=exportModelCalls(join(root,'none.jsonl'),join(root,'empty.csv'))
  assert.equal(empty.rows,0)
  assert.ok(readFileSync(empty.path,'utf8').includes('时间,服务,操作'))
  setModelLog(undefined)
  assert.throws(()=>exportModelCalls(),/调用记录/)
})

test('C69-3 历史记录脱敏重写保留有效行并丢弃坏行', t=>{
  const {target}=setup(t,[
    JSON.stringify({at:'2026-12-22T10:00:00.000Z',service:'Dify',operation:'reply',endpoint:'https://api.dify.ai/v1/chat-messages',
      input:'订单号：SF1234567890 手机号：13800138000',output:'请联系 13800138000',durationMs:120,tokens:200,cost:0.0002,currency:'CNY',status:'ok'}),
    JSON.stringify({at:'2026-12-22T10:00:01.000Z',service:'DeepSeek',operation:'check',endpoint:'https://api.deepseek.com/chat/completions',
      input:'连接测试',durationMs:300,status:'error',error:'超时 13800138000'}),
    '{broken',
    '42'
  ])
  assert.deepEqual(sanitizeModelLogFile(target),{rewritten:2,dropped:2,changed:2})
  const raw=readFileSync(target,'utf8')
  assert.ok(!raw.includes('SF1234567890') && !raw.includes('13800138000'))
  const rows=raw.trim().split('\n').map(line=>JSON.parse(line))
  assert.equal(rows.length,2)
  assert.equal(rows[0].input,'订单号：[已脱敏] 手机号：[已脱敏]')
  assert.equal(rows[0].output,'请联系 [手机号]')
  assert.equal(rows[0].cost,0.0002)
  assert.equal(rows[1].error,'超时 [手机号]')
  assert.deepEqual(sanitizeModelLogFile(target),{rewritten:2,dropped:0,changed:0})
  assert.deepEqual(sanitizeModelLogFile(join(dirname(target),'missing.jsonl')),{rewritten:0,dropped:0,changed:0})
})

test('C69-4 清空调用记录并兼容旧记录拆分补算', t=>{
  const {target}=setup(t,[
    JSON.stringify({at:'2026-12-22T10:00:00.000Z',service:'DeepSeek',operation:'reply',endpoint:'x',input:'样本',durationMs:10,tokens:150,inputTokens:100,outputTokens:50,status:'ok'}),
    JSON.stringify({at:'2026-12-22T10:00:01.000Z',service:'Dify',operation:'reply',endpoint:'x',input:'样本',durationMs:20,tokens:300,status:'ok'})
  ])
  const monitor=readModelCalls()
  assert.equal(monitor.summary.total,2)
  assert.equal(monitor.summary.tokens,450)
  assert.equal(monitor.summary.inputTokens,100)
  assert.equal(monitor.summary.outputTokens,50)
  assert.equal(monitor.summary.cost,0.0006)
  const split=monitor.rows.find(row=>row.service==='DeepSeek')!
  assert.equal(split.cost,0.0003)
  assert.equal(split.inputTokens,100)
  assert.equal(split.outputTokens,50)
  const totalOnly=monitor.rows.find(row=>row.service==='Dify')!
  assert.equal(totalOnly.cost,0.0003)
  assert.equal(totalOnly.inputTokens,undefined)
  assert.equal(clearModelCalls(target),true)
  assert.equal(existsSync(target),false)
  assert.equal(clearModelCalls(target),false)
  setModelLog(undefined)
  assert.equal(clearModelCalls(),false)
})

test('C101-1 自动导出只保留最近 10 个 CSV 并清理更早导出', t=>{
  const {root,target}=setup(t,[
    JSON.stringify({at:'2026-12-22T10:00:00.000Z',service:'Dify',operation:'reply',endpoint:'https://api.dify.ai/v1/chat-messages',
      input:'样本',durationMs:120,status:'ok'})
  ])
  const exportsDir=join(root,'exports')
  mkdirSync(exportsDir,{recursive:true})
  for(let i=1;i<=12;i++) writeFileSync(join(exportsDir,`model-calls-20000101-0000${String(i).padStart(2,'0')}.csv`),'old')
  writeFileSync(join(exportsDir,'keep.txt'),'keep')
  mkdirSync(join(exportsDir,'model-calls-20000101-000099.csv'))
  const result=exportModelCalls(target)
  assert.equal(result.rows,1)
  assert.equal(result.removed,3)
  assert.ok(existsSync(result.path))
  const names=readdirSync(exportsDir,{withFileTypes:true}).filter(e=>e.isFile()&&/^model-calls-\d{8}-\d{6}\.csv$/.test(e.name))
  assert.equal(names.length,10)
  assert.ok(!existsSync(join(exportsDir,'model-calls-20000101-000001.csv')))
  assert.ok(!existsSync(join(exportsDir,'model-calls-20000101-000002.csv')))
  assert.ok(!existsSync(join(exportsDir,'model-calls-20000101-000003.csv')))
  assert.ok(existsSync(join(exportsDir,'model-calls-20000101-000004.csv')))
  assert.ok(existsSync(join(exportsDir,'keep.txt')))
  assert.ok(existsSync(join(exportsDir,'model-calls-20000101-000099.csv')))
  const other=join(root,'custom')
  mkdirSync(other)
  for(let i=1;i<=12;i++) writeFileSync(join(other,`model-calls-20000101-0000${String(i).padStart(2,'0')}.csv`),'old')
  const explicit=exportModelCalls(target,join(other,'model-calls-20990101-000000.csv'))
  assert.equal(explicit.removed,0)
  assert.equal(readdirSync(other).filter(n=>n.endsWith('.csv')).length,13)
})
