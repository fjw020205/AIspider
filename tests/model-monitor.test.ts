import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import * as api from '../src/dify.ts'
import {estimateCost,readModelCalls,sanitizeCallText,setModelLog} from '../src/modelLog.ts'

test('调用文本脱敏密钥、单号、手机号与证件号并保留正常文本', () => {
  const input='订单号：SF1234567890 手机号：13800138000 身份证：11010519491231002X 密钥：sk-abcdefghijklmnop Bearer abc.def 客服：请提供快递单号'
  const clean=sanitizeCallText(input)
  assert.ok(!clean.includes('SF1234567890'))
  assert.ok(!clean.includes('13800138000'))
  assert.ok(!clean.includes('11010519491231002X'))
  assert.ok(!clean.includes('sk-abcdefghijklmnop'))
  assert.ok(!clean.includes('abc.def'))
  assert.match(clean,/订单号：\[已脱敏\]/)
  assert.match(clean,/手机号：\[已脱敏\]/)
  assert.match(clean,/身份证：\[已脱敏\]/)
  assert.match(clean,/\[密钥\]/)
  assert.match(clean,/请提供快递单号/)
  const output=sanitizeCallText('快件 SF1234567890123 请联系 13800138000，密码=abc123')
  assert.ok(!output.includes('SF1234567890123') && !output.includes('13800138000') && !output.includes('abc123'))
  assert.match(output,/\[单号\]/)
  assert.match(output,/\[手机号\]/)
  assert.equal(sanitizeCallText('a'.repeat(1200)).length,1000)
})

test('估算费用按服务单价计算并可由环境变量覆盖', () => {
  assert.equal(estimateCost('Dify',1_000_000),1)
  assert.equal(estimateCost('DeepSeek',1_000_000),2)
  assert.equal(estimateCost('Dify',1_000_000,{DIFY_PRICE_PER_MILLION:'4'} as NodeJS.ProcessEnv),4)
  assert.equal(estimateCost('DeepSeek',1_000_000,{DEEPSEEK_PRICE_PER_MILLION:'0'}),0)
  assert.equal(estimateCost('Dify',500_000,{DIFY_PRICE_PER_MILLION:'bad'} as NodeJS.ProcessEnv),0.5)
  assert.equal(estimateCost('Dify',undefined),0)
})

test('读取调用记录容错、倒序限量、旧记录补齐费用并脱敏', t => {
  const root=mkdtempSync(join(tmpdir(),'aispider-monitor-'))
  const target=join(root,'calls.jsonl')
  const rows=[
    {at:'2026-12-22T10:00:00.000Z',service:'Dify',operation:'reply',appType:'workflow',endpoint:'https://api.dify.ai/v1/workflows/run',
      input:'手机号：13800138000 订单号：SF1234567890',output:'请联系 13800138000',durationMs:120,tokens:200,status:'ok'},
    {at:'2026-12-22T10:00:01.000Z',service:'Dify',operation:'reply',endpoint:'https://api.dify.ai/v1/workflows/run',
      input:'样本',durationMs:100,tokens:100,cost:0.0001,currency:'CNY',status:'blocked',issue:'思考标记'},
    {at:'2026-12-22T10:00:02.000Z',service:'DeepSeek',operation:'check',endpoint:'https://api.deepseek.com/chat/completions',
      input:'连接测试',durationMs:300,status:'error',error:'超时'},
  ]
  writeFileSync(target,[JSON.stringify(rows[0]),'{broken','42',JSON.stringify(rows[1]),JSON.stringify(rows[2])].join('\n')+'\n','utf8')
  setModelLog(target)
  t.after(()=>{setModelLog(undefined);rmSync(root,{recursive:true,force:true})})
  const monitor=readModelCalls()
  assert.deepEqual(monitor.summary,{total:3,ok:1,blocked:1,error:1,tokens:300,inputTokens:0,outputTokens:0,cachedInputTokens:0,reasoningOutputTokens:0,cost:0.0003,avgDurationMs:173})
  assert.equal(monitor.rows.length,3)
  assert.equal(monitor.rows[0].status,'error')
  assert.equal(monitor.rows[0].error,'超时')
  assert.equal(monitor.rows[0].cost,0)
  assert.equal(monitor.rows[2].status,'ok')
  assert.equal(monitor.rows[2].cost,0.0002)
  assert.equal(monitor.rows[2].currency,'CNY')
  assert.ok(!monitor.rows[2].input.includes('13800138000') && !monitor.rows[2].input.includes('SF1234567890'))
  assert.match(monitor.rows[2].input,/手机号：\[已脱敏\]/)
  assert.ok(!monitor.rows[2].output?.includes('13800138000'))
  assert.equal(readModelCalls(undefined,2).rows.length,2)
  setModelLog(join(root,'missing.jsonl'))
  assert.deepEqual(readModelCalls(),{rows:[],summary:{total:0,ok:0,blocked:0,error:0,tokens:0,inputTokens:0,outputTokens:0,cachedInputTokens:0,reasoningOutputTokens:0,cost:0,avgDurationMs:0}})
})

test('配置缺失的错误原因写入调用记录', async t => {
  const root=mkdtempSync(join(tmpdir(),'aispider-monitor-'))
  const target=join(root,'calls.jsonl')
  setModelLog(target)
  const saved={base:process.env.DIFY_BASE_URL,type:process.env.DIFY_APP_TYPE,key:process.env.DIFY_API_KEY}
  delete process.env.DIFY_BASE_URL
  t.after(()=>{
    setModelLog(undefined)
    if(saved.base===undefined) delete process.env.DIFY_BASE_URL; else process.env.DIFY_BASE_URL=saved.base
    if(saved.type===undefined) delete process.env.DIFY_APP_TYPE; else process.env.DIFY_APP_TYPE=saved.type
    if(saved.key===undefined) delete process.env.DIFY_API_KEY; else process.env.DIFY_API_KEY=saved.key
    rmSync(root,{recursive:true,force:true})
  })
  await assert.rejects(api.conversation()('样本'),/DIFY_BASE_URL/)
  const monitor=readModelCalls()
  assert.equal(monitor.rows[0].status,'error')
  assert.equal(monitor.rows[0].error,'检查 DIFY_BASE_URL 和 DIFY_APP_TYPE')
})
