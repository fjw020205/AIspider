import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync, readFileSync, rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import * as api from '../src/dify.ts'
import {setModelLog} from '../src/modelLog.ts'

function setup(t: test.TestContext){
  const root=mkdtempSync(join(tmpdir(),'aispider-wf-model-'))
  const target=join(root,'model-calls.jsonl')
  setModelLog(target)
  t.after(()=>{setModelLog(undefined); rmSync(root,{recursive:true,force:true})})
  return target
}

test('流程编排模型调用真实 Dify 接口并记录 workflow 日志', async(t)=>{
  const target=setup(t)
  const payloads:any[]=[]
  t.mock.method(globalThis,'fetch',async(_url:any,init:any)=>{
    payloads.push(JSON.parse(String(init.body)))
    return Response.json({data:{status:'succeeded',outputs:{output:'第一行总结\n第二行总结'},total_tokens:50}})
  })
  const text=await api.workflowModel('请总结：记事本内容','Dify','app-secret-workflow-key')
  assert.equal(text,'第一行总结\n第二行总结')
  assert.equal(payloads[0].inputs.kefuinput,'请总结：记事本内容')
  const raw=readFileSync(target,'utf8')
  assert.ok(!raw.includes('app-secret-workflow-key')&&!raw.includes('Bearer'))
  const [row]=raw.trim().split('\n').map(line=>JSON.parse(line))
  assert.equal(row.service,'Dify')
  assert.equal(row.operation,'workflow')
  assert.equal(row.appType,'workflow')
  assert.match(row.endpoint,/\/workflows\/run$/)
  assert.equal(row.input,'请总结：记事本内容')
  assert.equal(row.output,'第一行总结\n第二行总结')
  assert.equal(row.tokens,50)
  assert.equal(row.status,'ok')
})

test('流程编排模型调用支持 DeepSeek 并关闭思考输出', async(t)=>{
  const target=setup(t)
  const payloads:any[]=[]
  t.mock.method(globalThis,'fetch',async(_url:any,init:any)=>{
    payloads.push(JSON.parse(String(init.body)))
    return Response.json({choices:[{message:{content:'已整理'}}],usage:{total_tokens:12}})
  })
  assert.equal(await api.workflowModel('整理文本','DeepSeek','sk-secret'),'已整理')
  assert.equal(payloads[0].model,'deepseek-flash')
  assert.equal(payloads[0].thinking.type,'disabled')
  const [row]=readFileSync(target,'utf8').trim().split('\n').map(line=>JSON.parse(line))
  assert.equal(row.service,'DeepSeek')
  assert.equal(row.operation,'workflow')
  assert.equal(row.appType,'chat')
  assert.equal(row.tokens,12)
  assert.equal(row.status,'ok')
})

test('模型输出含思考标记会被拦截并只记录一次 blocked', async(t)=>{
  const target=setup(t)
  t.mock.method(globalThis,'fetch',async()=>Response.json({data:{status:'succeeded',outputs:{output:'<think>内部推理</think>答案'}}}))
  await assert.rejects(()=>api.workflowModel('总结','Dify','app-key'),/模型调用失败：思考标记/)
  const rows=readFileSync(target,'utf8').trim().split('\n').map(line=>JSON.parse(line))
  assert.equal(rows.length,1)
  assert.equal(rows[0].status,'blocked')
  assert.equal(rows[0].issue,'思考标记')
})

test('缺密钥、空提示词、超长提示词与 HTTP 错误分别处理并记录', async(t)=>{
  const target=setup(t)
  await assert.rejects(()=>api.workflowModel('总结','Dify',''),/未配置 Dify 密钥/)
  await assert.rejects(()=>api.workflowModel('  ','Dify','app-key'),/模型提示词为空/)
  await assert.rejects(()=>api.workflowModel('x'.repeat(4001),'Dify','app-key'),/模型提示词过长/)
  t.mock.method(globalThis,'fetch',async()=>new Response('private',{status:500}))
  await assert.rejects(()=>api.workflowModel('总结','DeepSeek','sk-key'),/模型调用失败：HTTP 500/)
  const rows=readFileSync(target,'utf8').trim().split('\n').map(line=>JSON.parse(line))
  assert.equal(rows.length,1)
  assert.equal(rows[0].status,'error')
  assert.equal(rows[0].error,'HTTP 500')
})
