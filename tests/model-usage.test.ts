import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import * as api from '../src/dify.ts'
import {estimateCallCost, exportModelCalls, readModelCalls, setModelLog} from '../src/modelLog.ts'

function setup(t:test.TestContext, lines?:string[]){
  const root=mkdtempSync(join(tmpdir(),'aispider-usage-'))
  const target=join(root,'model-calls.jsonl')
  setModelLog(target)
  if(lines) writeFileSync(target,lines.join('\n')+'\n','utf8')
  t.after(()=>{setModelLog(undefined);rmSync(root,{recursive:true,force:true})})
  return {root,target}
}

test('C91-1 缓存输入与推理输出分项解析、非法分项忽略且兼容旧记录', async t=>{
  const {target}=setup(t)
  const saved={key:process.env.DIFY_API_KEY,base:process.env.DIFY_BASE_URL,type:process.env.DIFY_APP_TYPE}
  t.after(()=>{
    for(const [name,value] of Object.entries({DIFY_API_KEY:saved.key,DIFY_BASE_URL:saved.base,DIFY_APP_TYPE:saved.type})){
      if(value===undefined) delete process.env[name]; else process.env[name]=value
    }
  })
  Object.assign(process.env,{DIFY_API_KEY:'test',DIFY_BASE_URL:'https://api.dify.ai/v1',DIFY_APP_TYPE:'chat'})
  let deep=0
  t.mock.method(globalThis,'fetch',async(input:any)=>{
    if(String(input).includes('deepseek')){
      deep++
      if(deep===1) return Response.json({choices:[{message:{content:'OK'}}],usage:{prompt_tokens:120,completion_tokens:30,total_tokens:150,prompt_tokens_details:{cached_tokens:40},completion_tokens_details:{reasoning_tokens:8}}})
      return Response.json({choices:[{message:{content:'OK'}}],usage:{prompt_tokens:10,completion_tokens:5,total_tokens:15,prompt_cache_hit_tokens:50,reasoning_tokens:9}})
    }
    return Response.json({answer:'正常回复',conversation_id:'c1',metadata:{usage:{prompt_tokens:50,completion_tokens:20,total_tokens:70,prompt_cache_hit_tokens:12,reasoning_tokens:5}}})
  })
  assert.match(await api.checkModel('DeepSeek','sk-test'),/^成功/)
  assert.match(await api.checkModel('DeepSeek','sk-test'),/^成功/)
  assert.equal(await api.conversation()('样本'),'正常回复')
  const rows=readFileSync(target,'utf8').trim().split('\n').map(line=>JSON.parse(line))
  assert.equal(rows.length,3)
  assert.equal(rows[0].cachedInputTokens,40)
  assert.equal(rows[0].reasoningOutputTokens,8)
  assert.equal(rows[1].cachedInputTokens,undefined)
  assert.equal(rows[1].reasoningOutputTokens,undefined)
  assert.equal(rows[2].cachedInputTokens,12)
  assert.equal(rows[2].reasoningOutputTokens,5)
  const {summary}=readModelCalls()
  assert.equal(summary.cachedInputTokens,52)
  assert.equal(summary.reasoningOutputTokens,13)
  assert.equal(summary.inputTokens,180)
  assert.equal(summary.outputTokens,55)
})

test('C91-2 缓存输入单价可配置、默认回退输入单价且不重复计推理输出', () => {
  const base={DEEPSEEK_INPUT_PRICE_PER_MILLION:'2',DEEPSEEK_OUTPUT_PRICE_PER_MILLION:'4'} as NodeJS.ProcessEnv
  assert.equal(estimateCallCost('DeepSeek',130,100,30,base,40),0.00032)
  assert.equal(estimateCallCost('DeepSeek',130,100,30,{...base,DEEPSEEK_CACHED_INPUT_PRICE_PER_MILLION:'1'},40),0.00028)
  assert.equal(estimateCallCost('DeepSeek',130,100,30,{...base,DEEPSEEK_CACHED_INPUT_PRICE_PER_MILLION:'0'},40),0.00024)
  assert.equal(estimateCallCost('DeepSeek',130,100,30,{...base,DEEPSEEK_CACHED_INPUT_PRICE_PER_MILLION:'-1'},40),0.00032)
  assert.equal(estimateCallCost('DeepSeek',130,100,30,{...base,DEEPSEEK_CACHED_INPUT_PRICE_PER_MILLION:'0'},200),0.00012)
  assert.equal(estimateCallCost('DeepSeek',150,undefined,undefined,{} as NodeJS.ProcessEnv,40),0.0003)
  assert.equal(estimateCallCost('Dify',50,40,10,{DIFY_INPUT_PRICE_PER_MILLION:'2',DIFY_OUTPUT_PRICE_PER_MILLION:'4',DIFY_CACHED_INPUT_PRICE_PER_MILLION:'1'} as NodeJS.ProcessEnv,10),0.00011)
})

test('C91-3 汇总兼容旧记录且 CSV 输出缓存/推理列与计费口径', t => {
  const {root,target}=setup(t,[
    JSON.stringify({at:'2026-12-22T10:00:00.000Z',service:'Dify',operation:'reply',endpoint:'https://api.dify.ai/v1/chat-messages',
      input:'旧记录',durationMs:100,tokens:150,inputTokens:100,outputTokens:50,status:'ok'}),
    JSON.stringify({at:'2026-12-22T10:00:01.000Z',service:'DeepSeek',operation:'reply',endpoint:'https://api.deepseek.com/chat/completions',
      input:'新记录',durationMs:200,tokens:150,inputTokens:100,outputTokens:50,cachedInputTokens:30,reasoningOutputTokens:6,status:'ok'}),
    JSON.stringify({at:'2026-12-22T10:00:02.000Z',service:'DeepSeek',operation:'reply',endpoint:'https://api.deepseek.com/chat/completions',
      input:'坏分项',durationMs:200,status:'ok',cachedInputTokens:-3,reasoningOutputTokens:'x'})
  ])
  const {summary}=readModelCalls()
  assert.equal(summary.cachedInputTokens,30)
  assert.equal(summary.reasoningOutputTokens,6)
  const dest=join(root,'usage.csv')
  assert.equal(exportModelCalls(target,dest).rows,3)
  const csv=readFileSync(dest,'utf8')
  assert.ok(csv.includes('时间,服务,操作,应用类型,端点,状态,耗时ms,Token,输入Token,输出Token,输入缓存Token,输出推理Token,费用,币种,计费口径,输入,输出,拦截或错误原因'))
  assert.ok(csv.includes(',30,6,'))
  assert.ok(csv.includes('估算（非账单）'))
  assert.equal((csv.match(/估算（非账单）/g)??[]).length,3)
})
