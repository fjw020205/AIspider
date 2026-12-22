import test from 'node:test'
import assert from 'node:assert/strict'
import * as api from '../src/dify.ts'
import {mkdtempSync,readFileSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'

test('仅成功后保存密文，重启复用，失败和加密不可用时保留旧值',async t=>{
  const {modelKeys}=await import('../desktop/modelKeys.ts')
  const root=mkdtempSync(join(tmpdir(),'aispider-keys-'))
  t.after(()=>rmSync(root,{recursive:true,force:true}))
  let enabled=true,ok=true
  const crypto={isEncryptionAvailable:()=>enabled,encryptString:(s:string)=>Buffer.from(s.split('').reverse().join('')),decryptString:(b:Buffer)=>b.toString().split('').reverse().join('')}
  const start=(env:NodeJS.ProcessEnv={})=>modelKeys(root,crypto,env)
  let auth=''
  t.mock.method(globalThis,'fetch',async(_,opts)=>{
    auth=opts.headers.Authorization
    return ok?Response.json({data:{status:'succeeded',outputs:{output:'OK'}}}):new Response('',{status:401})
  })
  const app=start({DIFY_API_KEY:'sample-one'})
  assert.equal(start().status().Dify,false)
  assert.match(await app.check('Dify'),/已加密保存/)
  assert.ok(!readFileSync(join(root,'Dify.bin')).includes('sample-one'))
  assert.deepEqual(start().status(),{Dify:true,DeepSeek:false})
  ok=false
  assert.match(await start({DIFY_API_KEY:'sample-two'}).check('Dify'),/401/)
  assert.equal(auth,'Bearer sample-two')
  ok=true; enabled=false
  assert.match(await start({DIFY_API_KEY:'sample-three'}).check('Dify'),/未保存/)
  enabled=true
  await start().check('Dify')
  assert.equal(auth,'Bearer sample-one')
})

test('工作流只用 kefuinput 和 output',async t=>{
  Object.assign(process.env,{DIFY_API_KEY:'test',DIFY_APP_TYPE:'workflow',DIFY_BASE_URL:'https://api.dify.ai/v1'})
  t.mock.method(globalThis,'fetch',async(url,opts)=>{
    assert.equal(String(url),'https://api.dify.ai/v1/workflows/run')
    assert.deepEqual(JSON.parse(opts.body).inputs,{kefuinput:'样本'})
    return Response.json({data:{status:'succeeded',outputs:{text:'错误',output:'正确'}}})
  })
  assert.equal(await api.conversation()('样本'),'正确')
})
test('独立检测只发固定样本，异常不泄露且不重试',async t=>{
  delete process.env.DEEPSEEK_API_KEY
  let count=0
  t.mock.method(globalThis,'fetch',async(url,opts)=>{
    count++
    const body=JSON.parse(opts.body)
    if(String(url).includes('api.dify.ai')){
      assert.deepEqual(body.inputs,{kefuinput:'连接测试，请只回复 OK'})
      return Response.json({data:{status:'succeeded',outputs:{output:'OK'},total_tokens:4}})
    }
    assert.equal(String(url),'https://api.deepseek.com/chat/completions')
    assert.equal(body.model,'deepseek-flash')
    assert.equal(body.messages[0].content,'连接测试，请只回复 OK')
    if(count===3) return new Response('private',{status:401})
    if(count===4) throw new DOMException('private','TimeoutError')
    if(count===5) return Response.json({choices:[{message:{content:'<think>private'}}]})
    return Response.json({choices:[{message:{content:'OK'}}],usage:{total_tokens:5}})
  })
  assert.match(await api.checkModel('DeepSeek'),/未配置/)
  process.env.DEEPSEEK_API_KEY='test'; process.env.DIFY_API_KEY='test'
  assert.match(await api.checkModel('Dify'),/成功.*4 token/)
  assert.match(await api.checkModel('DeepSeek'),/成功.*5 token/)
  assert.match(await api.checkModel('DeepSeek'),/401/)
  assert.match(await api.checkModel('DeepSeek'),/超时/)
  assert.match(await api.checkModel('DeepSeek'),/成功.*拦截.*思考/)
  assert.equal(count,5)
})

test('连接成功与内容拦截独立，检测不暴露正文，业务整条拒绝',async t=>{
  Object.assign(process.env,{DIFY_API_KEY:'test',DIFY_APP_TYPE:'workflow',DIFY_BASE_URL:'https://api.dify.ai/v1'})
  let output:unknown
  t.mock.method(globalThis,'fetch',async()=>Response.json({data:{status:'succeeded',outputs:{output}}}))
  for(const [value,reason] of [
    ['<THINK>private</THINK>公开',/思考/],['<reasoning>private',/思考/],
    ['思考过程：private',/思考/],['&lt;think&gt;private',/思考/],
    ['private\u0000',/控制字符/],['private\u202e',/控制字符/],
    ['sk-'+ 'private'.repeat(4),/密钥/],['Bearer private',/密钥/],
    [undefined,/缺少 output/],[{},/非文本/],[' ',/为空/]
  ] as const){
    output=value
    let saves=0
    const status=await api.checkModel('Dify','test',()=>{saves++;return '已加密保存'})
    assert.equal(saves,1)
    assert.match(status,/成功.*已加密保存.*拦截/)
    assert.match(status,reason)
    assert.doesNotMatch(status,/private|公开/)
    await assert.rejects(api.conversation()('样本'),e=>e instanceof Error && /停止发送/.test(e.message) && !/private|公开/.test(e.message))
  }
  output='请稍等，我正在思考您的问题。'
  assert.equal(await api.conversation()('样本'),output)
})

test('服务错误或结构无效不保存，不回显错误正文',async t=>{
  let body:unknown
  t.mock.method(globalThis,'fetch',async()=>Response.json(body))
  for(const name of ['Dify','DeepSeek']){
    body=name==='Dify'?{data:{status:'failed',error:'private'}}:{error:{message:'private'}}
    let saves=0
    const result=await api.checkModel(name,'test',()=>{saves++;return '已保存'})
    assert.match(result,/^失败/)
    assert.doesNotMatch(result,/private/)
    assert.equal(saves,0)
  }
})

for(const service of ['Dify','DeepSeek']) test(`${service} 长输出检测成功并触发保存，不展示正文`,async t=>{
  const output='私'.repeat(501)
  let saved=0
  t.mock.method(globalThis,'fetch',async()=>Response.json(service==='Dify'
    ? {data:{status:'succeeded',outputs:{output},total_tokens:19}}
    : {choices:[{message:{content:output}}],usage:{total_tokens:19}}))
  const status=await api.checkModel(service,'test',()=>{saved++;return '已加密保存'})
  assert.match(status,/^成功.*已加密保存.*\d+ ms.*19 token/)
  assert.match(status,/501 字符/)
  assert.doesNotMatch(status,/私/)
  assert.equal(saved,1)
})

test('业务回复允许 500 字符，501 字符拒绝发送而非截断',async t=>{
  Object.assign(process.env,{DIFY_API_KEY:'test',DIFY_APP_TYPE:'workflow',DIFY_BASE_URL:'https://api.dify.ai/v1'})
  let output='文'.repeat(500)
  t.mock.method(globalThis,'fetch',async()=>Response.json({data:{status:'succeeded',outputs:{output}}}))
  const reply=api.conversation()
  assert.equal(await reply('样本'),output)
  output+='字'
  await assert.rejects(reply('样本'),/停止发送/)
})

test('Dify 检测接受多行文本，区分失败阶段，不回显正文，实际发送仍拒绝多行',async t=>{
  Object.assign(process.env,{DIFY_API_KEY:'test',DIFY_APP_TYPE:'workflow',DIFY_BASE_URL:'https://api.dify.ai/v1'})
  let reply:any={status:'succeeded',outputs:{output:'第一行\r\nprivate'}}
  t.mock.method(globalThis,'fetch',async()=>{
    if(reply instanceof Error) throw reply
    if(reply===null) return new Response('private')
    return Response.json({data:reply})
  })
  assert.match(await api.checkModel('Dify'),/^成功/)
  await assert.rejects(api.conversation()('样本'),/停止发送/)
  for(const [body,expected] of [
    [{status:'failed',error:'private'},/工作流执行失败/],
    [{status:'succeeded',outputs:{answer:'private'}},/缺少 output/],
    [{status:'succeeded',outputs:{output:['private']}},/非文本/],
    [{status:'succeeded',outputs:{output:' '}},/为空/],
    [{status:'succeeded',outputs:{output:'<think>private'}},/成功.*拦截.*思考/],
    [{status:'succeeded',outputs:{output:'x'.repeat(501)+'<think>private'}},/成功.*拦截.*思考/],
    [null,/非 JSON/], [new TypeError('private'),/网络连接失败/]
  ] as const){
    reply=body
    const result=await api.checkModel('Dify')
    assert.doesNotMatch(result,/private/)
    assert.match(result,expected)
  }
})
