import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {load,readText} from '../src/targets.ts'
import {conversation} from '../src/dify.ts'
import {readModelCalls,setModelLog} from '../src/modelLog.ts'
import {run,runFlowTarget,alignHistory,sameHistory,sentBaseline,agentReply,checkLayout,readChecked,messages} from '../src/targets/zhongtong.ts'
test('启动从官网进入客服，只点击一次，已有客服时直接复用',async()=>{
  for(const existing of [true,false]){
    const actions:string[]=[]
    let host=existing?'kf.zto.com':''
    await run({async call(action,args:any){
      actions.push(action)
      if(action==='focus') return existing || (actions.includes('open') && args.target.host==='www.zto.com' && args.path==='/')
      if(action==='open'){assert.equal(args.url,'https://www.zto.com/');host='www.zto.com'}
      if(action==='bind') assert.equal(host,args.target.host)
      if(action==='click'){assert.deepEqual(args.rule,{role:'Text',text:'在线客服'});host='kf.zto.com'}
      return true
    }},'enter',[])
    assert.deepEqual(actions,existing?['focus','bind']:['focus','focus','focus','focus','open','focus','bind','find','click','bind'])
  }
})
test('R17 恢复到官网首页时复用并只点击一次',async()=>{
  const actions:string[]=[]
  await run({async call(action:string,args:any){
    actions.push(action+':'+(args.target?.host??args.rule.text))
    if(action==='focus') return args.target.host==='www.zto.com' && args.path==='/'
    return true
  }},'enter',[])
  assert.deepEqual(actions,['focus:kf.zto.com','focus:www.zto.com','bind:www.zto.com','find:在线客服','click:在线客服','bind:kf.zto.com'])
})
test('W3 新开前复查迟到的客服或首页',async()=>{
  for(const host of ['kf.zto.com','www.zto.com']){
    let checks=0, clicks=0
    await run({async call(action,args:any){
      assert.notEqual(action,'open')
      if(action==='focus') return ++checks>2 && args.target.host===host
      if(action==='click') clicks++
      return true
    }},'enter',[])
    assert.equal(clicks,host==='kf.zto.com'?0:1)
  }
})
test('C53-1 登录等待期间前台切换不中断，回到浏览器后继续',async()=>{
  const actions:string[]=[]
  const logs:string[]=[]
  const original=console.log
  let binds=0
  console.log=(message?:unknown)=>{logs.push(String(message))}
  try {
    await run({async call(action:string,args:any){
      actions.push(action)
      if(action==='focus') return args.target.host==='www.zto.com' && args.path==='/'
      if(action==='bind' && args.target.host==='www.zto.com'){
        if(!binds++){
          assert.equal(args.waiting,true)
          throw Error('前台窗口改变，已停止')
        }
        assert.equal(args.waiting,false)
        return true
      }
      if(action==='click') assert.deepEqual(args.rule,{role:'Text',text:'在线客服'})
      return true
    }},'enter',[])
  } finally {console.log=original}
  assert.equal(binds,2)
  assert.equal(actions.filter(action=>action==='click').length,1)
  assert.ok(logs.some(line=>line.includes('浏览器不在前台')),logs.join('\n'))
})
test('G28 标题变化重新检查，失焦立即停止',async()=>{
  let checks=0
  await assert.rejects(run({async call(action,args:any){
    if(action==='focus') return true
    assert.equal(action,'bind')
    if(!checks++) throw Error('窗口标题改变，已停止')
    assert.equal(args.waiting,true)
    throw Error('前台窗口改变，已停止')
  }},'enter',[]),/前台窗口改变/)
  assert.equal(checks,2)
})
test('L08 本人登录后继续一次，入口不限定坐标',async()=>{
  let checks=0, clicks=0
  await run({async call(action,args:any){
    if(action==='focus') return args.target.host==='www.zto.com'
    if(action==='bind' && checks++===0) throw Error('请本人登录')
    if(action==='click'){assert.equal(checks,2);assert.equal(args.area,undefined);clicks++}
    return true
  }},'enter',[])
  assert.equal(clicks,1)
})
const line={role:'Text',text:'你好',x:.3,y:.4}
test('N15 命令行不输入控制标记',async()=>{
  for(const text of ['[DONE]','[MANUAL]','正文[DONE]']){
    let count=0
    const driver={async call(action:string){
      if(action==='scan') return [{...line,text:count++?'新消息':'旧消息'}]
      assert.equal(action,'bind')
    }}
    const task=run(driver,'auto',['--calibrated','--send'],async()=>text)
    if(text==='[DONE]') await task
    else await assert.rejects(task,/人工/)
  }
})

test('无需注册即可加载不同目标',async()=>{
  const other=await load('notepad')
  assert.notEqual(other.run,(await load('zhongtong')).run)
  await assert.rejects(load('../worker'))
})
test('仅无有效文本时触发 OCR',async()=>{
  for(const valid of [true,false]){
    const calls:string[]=[]
    const items=await readText({async call(action){calls.push(action);return valid||action==='ocr'?[line]:[{...line,role:'Button'}]}},[0,0,1,1])
    assert.deepEqual(items,[line]); assert.deepEqual(calls,valid?['scan']:['scan','ocr'])
  }
})
test('默认只读，不允许单独 --send',async()=>{
  const driver={async call(action:string){assert.equal(action,'bind')}}
  await assert.rejects(run(driver,'auto',['--send']),/calibrated/)
})
test('稳定新消息才生成，输入回读后只点击一次，验证失败不重发',async()=>{
  let n=0
  const actions:string[]=[]
  const driver={async call(action:string,args?:any){
    if(action==='click') assert.equal(args.expectedDraft,'回复')
    if(action==='scan'){
      if(n++===5) throw Error('窗口改变')
      return [{...line,text:n===1?'旧消息':'新消息'}]
    }
    actions.push(action)
  }}
  await assert.rejects(run(driver,'auto',['--calibrated','--send'],async text=>{assert.equal(text,'新消息');return '回复'}),/窗口改变/)
  assert.deepEqual(actions,['bind','type','click'])
})
test('发送后回读只接受新增一条我方消息，重复回显不算成功且不重发',async t=>{
  let scans=0, clicks=0, clock=0, fast=false
  t.mock.method(Date,'now',()=>clock+=fast?100000:1)
  const old={...line,y:.1}
  const msg={...line,text:'新消息',y:.2}
  const sent={...line,text:'回复',x:.8,y:.3}
  const frames=[[old],[old,msg],[old,msg],[old,msg],[old,msg],[old,msg,sent,{...sent,y:.4}]]
  const driver={async call(action:string){
    if(action==='bind'||action==='type') return true
    if(action==='click'){clicks++;fast=true;return true}
    assert.equal(action,'scan')
    if(scans>=frames.length) throw Error('窗口改变')
    return frames[scans++]
  }}
  await assert.rejects(run(driver,'auto',['--calibrated','--send'],async()=> '回复'),/超时/)
  assert.equal(clicks,1)
  assert.deepEqual(scans,6)
})
const row=(side:string,text:string,source='Text')=>({side,text,source})
test('真实客服页：顶部虚拟滚动裁掉旧消息仍能对齐，新增消息即算变化',()=>{
  const time=row('unknown','12月22日12:38')
  const old=row('agent','亲亲，您已经很久没有发送消息了')
  const current=[row('self','网点查询'),time,old]
  const trimmed=[time,old]
  assert.deepEqual(alignHistory(current,trimmed),{dropped:1,kept:2})
  assert.equal(sameHistory(current,trimmed),true)
  assert.equal(sameHistory(current,[time,old,row('agent','新回复')]),false)
  assert.equal(alignHistory(current,[time,row('agent','被修改')]),null)
})
test('真实客服页：快速回复与时间戳不误判发送失败，重复回显仍拒绝',()=>{
  const old=row('agent','旧回复')
  const time=row('unknown','12月22日13:01')
  const self=row('self','你好，我想查询网点的联系电话')
  const reply1=row('agent','亲亲，查询网点号码可点击下方蓝色按钮入口输入您需要查询地区的详细地址进行查询哦~')
  const reply2=row('agent','（亲亲可自行点击放大窗口哦）')
  const current=[row('self','网点查询'),old]
  const items=[old,time,self,reply1,reply2]
  const baseline=sentBaseline(current,items,self.text)
  assert.deepEqual(baseline,[old,time,self])
  assert.equal(sentBaseline(current,[old,time,self,self],self.text),null)
  assert.equal(sentBaseline(current,[old,time,{...self,text:'别的话'}],self.text),null)
  assert.equal(sentBaseline(current,[old,time,row('agent','先说话'),self],self.text),null)
  assert.equal(sentBaseline(current,[row('self','网点查询'),row('agent','被改'),time,self],self.text),null)
})
test('真实客服页：同一轮多气泡合并为一条客服回复，异常发言与视觉结果停止',()=>{
  const self=row('self','你好，我想查询网点的联系电话')
  const reply1=row('agent','亲亲，查询网点号码可点击下方蓝色按钮入口')
  const reply2=row('agent','（亲亲可自行点击放大窗口哦）')
  const current=[self]
  const turn=agentReply(current,[self,reply1,reply2])
  assert.equal(turn.reply,'亲亲，查询网点号码可点击下方蓝色按钮入口\n（亲亲可自行点击放大窗口哦）')
  assert.equal(turn.next.length,3)
  assert.equal(agentReply(current,[self]),null)
  assert.equal(agentReply(current,[self,row('unknown','12月22日13:01'),reply1]).reply,reply1.text)
  const reset=agentReply(current,[row('agent','亲亲，为了更好的为您解答，您可以先选择想要咨询的业务哦~'),row('agent','网点电话')])
  assert.equal(reset.reply,'亲亲，为了更好的为您解答，您可以先选择想要咨询的业务哦~\n网点电话')
  assert.throws(()=>agentReply(current,[row('self','别的话')]),/对话已改变/)
  assert.throws(()=>agentReply(current,[self,row('unknown','系统异常')]),/出现未知或异常发言/)
  assert.throws(()=>agentReply(current,[self,row('agent','视觉内容','Vision')]),/出现未知或异常发言/)
  assert.throws(()=>agentReply(current,[self,row('agent','旧'),row('self','我方新增')]),/出现未知或异常发言/)
})
test('真实客服页：会话重排后仍可识别最新人工回复，异常自发言仍拦截',()=>{
  const self=row('self','人工客服')
  const before=[row('agent','旧菜单'),self]
  const after=[row('agent','旧欢迎'),row('unknown','12月22日13:38'),self,row('agent','亲亲，请问有什么可以帮您的呢')]
  assert.equal(agentReply(before,after,'人工客服')?.reply,'亲亲，请问有什么可以帮您的呢')
  assert.throws(()=>agentReply(before,[self,row('self','别的话'),row('agent','异常')],'人工客服'),/对话已改变|异常发言/)
  assert.throws(()=>agentReply(before,after),/对话已改变/)
  const menu=[row('agent','亲亲，为了更好的为您解答，您可以先选择想要咨询的业务哦~'),row('unknown','网点电话')]
  assert.ok(agentReply([row('agent','旧菜单')],menu)?.reply.includes('选择想要咨询的业务'))
})
test('真实客服页：转接状态与坐席信息不误判异常，人工接入文本可识别',()=>{
  const self=row('self','人工客服')
  const current=[self]
  const items=[
    self,
    row('unknown','正在为您转接人工客服，耐心等待哟'),
    row('unknown','中通半安'),
    row('unknown','在线客服'),
    row('unknown','12月22日13:06'),
    row('agent','会话被客服代表半安接起'),
    row('agent','我是人工很高兴为您效劳~')
  ]
  const turn=agentReply(current,items)
  assert.equal(turn.reply,'会话被客服代表半安接起\n我是人工很高兴为您效劳~')
})
test('真实小通快速回复：未知侧猜你想问菜单行跳过并保留机器人正文',()=>{
  const self=row('self','你好')
  const turn=agentReply([self],[
    self,
    row('unknown','12月22日14:19'),
    row('agent','嘻嘻您好呀，我是小通~请问有什么可以帮到您？'),
    row('unknown','猜您可能还想了解:'),
    row('unknown','催快递'),
    row('unknown','快件丢失'),
    row('unknown','快递破损'),
    row('unknown','查快递'),
    row('unknown','签收未收到'),
    row('unknown','需要改地址')
  ])
  assert.equal(turn?.reply,'嘻嘻您好呀，我是小通~请问有什么可以帮到您？')
})
test('真实客服页：开场前快速回复菜单加载不阻断首次发送',async()=>{
  const menu=[
    {role:'Text',x:.3,y:.3,text:'查件'},
    {role:'Text',x:.3,y:.35,text:'费用'},
    {role:'Text',x:.3,y:.4,text:'寄件'},
    {role:'Text',x:.3,y:.45,text:'会员'},
    {role:'Text',x:.3,y:.5,text:'查询网点电话'},
    {role:'Text',x:.3,y:.55,text:'不送货上门'},
    {role:'Text',x:.3,y:.6,text:'网点态度差'},
    {role:'Text',x:.3,y:.65,text:'快递丢失'}
  ]
  const sent={role:'Text',x:.8,y:.6,text:'人工客服'}
  const bot=[
    {role:'Text',x:.3,y:.7,text:'很抱歉，现在是非人工时间，暂时无法帮您接通人工客服'},
    {role:'Text',x:.3,y:.75,text:'（人工服务时间：8:30-21:00），'},
    {role:'Text',x:.3,y:.8,text:'您有什么问题也可以告诉小通，小通乐意为您排忧解难~'}
  ]
  const frames:any[][]=[[],menu,menu,[...menu,sent],[sent,...bot],[sent,...bot]]
  let scans=0,clicks=0
  const driver={async call(action:string,args?:any){
    if(action==='bind'||action==='type') return true
    if(action==='click'){clicks++;assert.equal(args.expectedDraft,'人工客服');return true}
    if(action==='scan'){return (frames[Math.min(scans++,frames.length-1)]).map(item=>({...item}))}
    throw Error('未预期动作：'+action)
  }}
  const result=await runFlowTarget(driver,{goal:'转人工咨询网点电话',method:'uia',timeoutMs:3000,log:()=>{}})
  assert.equal(clicks,1)
  assert.deepEqual(result.sent,['人工客服'])
  assert.equal(result.transferAttempts,1)
  assert.equal(result.status,'manual')
  assert.match(result.reason,/非人工服务时间/)
})
test('真实客服页：初始业务菜单含热点时页面重置为对话仍完成首次发送与人工闭环',async()=>{
  const menu=[
    {role:'Text',x:.3,y:.28,text:'热点'},
    {role:'Text',x:.3,y:.31,text:'查件'},
    {role:'Text',x:.3,y:.34,text:'费用'},
    {role:'Text',x:.3,y:.37,text:'寄件'},
    {role:'Text',x:.3,y:.4,text:'会员'},
    {role:'Text',x:.3,y:.43,text:'查询网点电话'},
    {role:'Text',x:.3,y:.46,text:'1'},
    {role:'Text',x:.3,y:.49,text:'2'},
    {role:'Text',x:.3,y:.52,text:'快递发出了想退回怎么办'},
    {role:'Text',x:.3,y:.55,text:'需要改地址'},
    {role:'Text',x:.3,y:.58,text:'3'},
    {role:'Text',x:.3,y:.61,text:'4'},
    {role:'Text',x:.3,y:.64,text:'快件到哪了'}
  ]
  const time={role:'Text',x:.5,y:.67,text:'12月25日12:01'}
  const sent1={role:'Text',x:.8,y:.7,text:'人工客服'}
  const bot={role:'Text',x:.3,y:.73,text:'亲亲，请问有什么可以帮您的呢，您可以先输入一下运单号，小通为您查询处理'}
  const human=[
    {role:'Text',x:.3,y:.76,text:'会话被客服代表半安接起'},
    {role:'Text',x:.3,y:.79,text:'我是人工很高兴为您效劳~'}
  ]
  const sent2={role:'Text',x:.8,y:.82,text:'你好，我想查询网点的联系电话'}
  const reply={role:'Text',x:.3,y:.85,text:'您咨询哪个网点'}
  const frames:any[][]=[
    menu,
    menu,
    menu,
    [time,sent1,bot],
    [time,sent1,bot,...human],
    [time,sent1,bot,...human],
    [time,sent1,bot,...human],
    [time,sent1,bot,...human],
    [time,sent1,bot,...human,sent2,reply],
    [time,sent1,bot,...human,sent2,reply],
    [time,sent1,bot,...human,sent2,reply]
  ]
  let scans=0,clicks=0
  const driver={async call(action:string,args?:any){
    if(action==='bind'||action==='type') return true
    if(action==='click'){
      clicks++
      assert.equal(args.expectedDraft,clicks===1?'人工客服':'你好，我想查询网点的联系电话')
      return true
    }
    if(action==='scan') return frames[Math.min(scans++,frames.length-1)].map(item=>({...item}))
    throw Error('未预期动作：'+action)
  }}
  const result=await runFlowTarget(driver,{goal:'转人工咨询网点电话',method:'uia',timeoutMs:3000,log:()=>{}})
  assert.equal(clicks,2)
  assert.equal(result.status,'done')
  assert.equal(result.reason,'已收到客服回复')
  assert.equal(result.transferAttempts,1)
  assert.equal(result.transferConfirmed,true)
  assert.equal(result.modelCalls,0)
  assert.deepEqual(result.sent,['人工客服','你好，我想查询网点的联系电话'])
})
test('真实客服页：页面级转接提示与坐席接起信号参与人工判定，坐席卡片不误判异常',()=>{
  const self=row('self','人工客服')
  const pending=agentReply([self],[self,row('unknown','正在为您转接人工客服，耐心等待哟')])
  assert.equal(pending?.reply,'正在为您转接人工客服，耐心等待哟')
  const human=agentReply([self],[self,row('unknown','客服代表川柏接起')])
  assert.equal(human?.reply,'客服代表川柏接起')
  const card=agentReply([self],[self,row('unknown','中通川柏 在线客服'),row('agent','会话被客服代表川柏接起')])
  assert.equal(card?.reply,'会话被客服代表川柏接起')
})
test('任务配置中心：流程识别策略与回复超时按配置生效',async()=>{
  for(const method of ['uia','ocr'] as const){
    let scans=0, ocrs=0
    const items:[{role:string,text:string,x:number,y:number}]=[{role:'Text',text:'历史消息',x:.3,y:.3}]
    const driver={async call(action:string,args?:any){
      if(action==='bind'||action==='type') return true
      if(action==='layout') return {column:[.2,.97],history:[.2,.22,.97,.74],actions:[.2,.74,.98,1]}
      if(action==='scan'){scans++;return items.map(item=>({...item}))}
      if(action==='ocr'){ocrs++;return items.map(item=>({...item}))}
      if(action==='click'){assert.equal(args.expectedDraft,'你好，我想查询网点的联系电话');items.push({role:'Text',text:args.expectedDraft,x:.8,y:.4});return true}
      throw Error('未预期动作：'+action)
    }}
    const started=Date.now()
    const result=await runFlowTarget(driver,{goal:'查询网点电话',method,timeoutMs:50,log:()=>{}})
    assert.equal(result.status,'manual')
    assert.match(result.reason,/等待结果超时/)
    assert.ok(Date.now()-started<3000)
    assert.equal(method==='uia'?ocrs:scans,0)
    assert.equal(method==='ocr'?ocrs>0:scans>0,true)
  }
})
test('实时执行监控：推送阶段、识别区域与对话记录',async()=>{
  const items:[{role:string,text:string,x:number,y:number}]=[{role:'Text',text:'历史消息',x:.3,y:.3}]
  const progress:{phase?:string,rows?:{side:string,text:string}[]}[]=[]
  const driver={async call(action:string,args?:any){
    if(action==='bind'||action==='type') return true
    if(action==='scan') return items.map(item=>({...item}))
    if(action==='click'){items.push({role:'Text',text:args.expectedDraft,x:.8,y:.4});return true}
    throw Error('未预期动作：'+action)
  }}
  const result=await runFlowTarget(driver,{goal:'转人工咨询网点电话',method:'uia',timeoutMs:50,log:()=>{},onProgress:update=>progress.push(update)})
  assert.equal(result.status,'manual')
  const phases=progress.map(item=>item.phase).filter((phase):phase is string=>!!phase)
  assert.ok(phases.includes('主动咨询'),'缺少主动咨询阶段')
  assert.ok(phases.includes('等待回复'),'缺少等待回复阶段')
  assert.ok(phases.includes('人工接管'),'缺少人工接管阶段')
  const rows=progress.filter(item=>item.rows?.length).at(-1)?.rows??[]
  assert.ok(rows.some(row=>row.side==='self'&&row.text.trim()),'缺少已发送对话记录')
})
test('Dify 模拟：保留会话，拒绝包含完整或未闭合思考标签的整条回复',async t=>{
  process.env.DIFY_BASE_URL='http://localhost/v1'; process.env.DIFY_API_KEY='test'; process.env.DIFY_APP_TYPE='chat'
  let n=0
  t.mock.method(globalThis,'fetch',async(url,opts)=>{
    assert.equal(String(url),'http://localhost/v1/chat-messages')
    if(n) assert.equal(JSON.parse(opts.body).conversation_id,'session')
    return Response.json({answer:['公开','<think>hidden</think>公开','<think>unfinished'][n++],conversation_id:'session'})
  })
  const reply=conversation()
  assert.equal(await reply('你好'),'公开')
  await assert.rejects(reply('你好'),/停止发送/)
  await assert.rejects(reply('你好'),/停止发送/)
})
test('C52-1/C52-3 手动扫码登录等待窗口至少五分钟且超时提示先不要关闭浏览器',async()=>{
  const mod=await import('../src/targets/zhongtong.ts') as typeof import('../src/targets/zhongtong.ts')&Record<string,unknown>
  assert.equal(typeof mod.LOGIN_WAIT_MS,'number')
  assert.ok((mod.LOGIN_WAIT_MS as number)>=300000,`等待窗口 ${String(mod.LOGIN_WAIT_MS)}ms 少于 5 分钟`)
  assert.equal(typeof mod.loginWaitTimeoutHint,'function')
  const hint=(mod.loginWaitTimeoutHint as (e:unknown)=>string)(new Error('等待结果超时，停止且不重复操作'))
  assert.match(hint,/登录等待超时/)
  assert.match(hint,/不要先关闭浏览器/)
  assert.equal((mod.loginWaitTimeoutHint as (e:unknown)=>string)(new Error('其他错误')),'')
})
test('R22 首次读取页面变化安全暂停为人工接管且不发送',async()=>{
  const actions:string[]=[],logs:string[]=[]
  const driver={async call(action:string){
    actions.push(action)
    if(action==='scan') throw Error('前台窗口改变，已停止')
    return true
  }}
  const result=await runFlowTarget(driver,{
    goal:'咨询寄件包装要求',method:'uia',maxTurns:1,timeoutMs:50,
    reply:async()=>{throw Error('不应调用模型')},log:m=>logs.push(m)
  })
  assert.equal(result.status,'manual')
  assert.equal(result.reason,'前台窗口改变，已停止')
  assert.equal(result.issue,'页面变化')
  assert.equal(result.guide,'页面或对话已变化，请核对当前页面与草稿，确认后再继续')
  assert.deepEqual(result.sent,[])
  assert.equal(result.modelCalls,0)
  assert.equal(result.transferAttempts,0)
  assert.deepEqual(actions,['scan'])
  assert.ok(logs.some(l=>l.includes('异常安全暂停（页面变化）：前台窗口改变，已停止；未自动重试')),logs.join('\n'))
})
test('R22 断点首次读取登录失效保留已发送与计数且不重试',async()=>{
  let scans=0
  const actions:string[]=[],logs:string[]=[]
  const driver={async call(action:string){
    actions.push(action)
    if(action==='scan'){scans++;throw Error('已进入中通登录页，请本人登录后继续')}
    return true
  }}
  const resume={sent:['人工客服','人工客服'],transferAttempts:2,transferConfirmed:false,modelCalls:1,transferMode:true,transferReason:'目标为转人工',branchSent:false,orderSent:false,consultationSent:false,turns:1}
  const result=await runFlowTarget(driver,{
    goal:'咨询寄件包装要求',method:'uia',maxTurns:2,timeoutMs:50,
    reply:async()=>{throw Error('不应调用模型')},resume,log:m=>logs.push(m)
  })
  assert.equal(result.status,'manual')
  assert.equal(result.reason,'已进入中通登录页，请本人登录后继续')
  assert.equal(result.issue,'登录失效')
  assert.equal(result.guide,'请在专用浏览器完成登录，核对客服页面后从历史任务继续')
  assert.deepEqual(result.sent,['人工客服','人工客服'])
  assert.equal(result.transferAttempts,2)
  assert.equal(result.transferConfirmed,false)
  assert.equal(result.modelCalls,1)
  assert.equal(scans,1)
  assert.deepEqual(actions,['scan'])
  assert.ok(logs.some(l=>l.includes('异常安全暂停（登录失效）：已进入中通登录页，请本人登录后继续；未自动重试')),logs.join('\n'))
})
test('D33-1 布局守卫：气泡截断或方向冲突时明确停止并提示校准缩放',async()=>{
  const good:any[]=[
    {role:'Text',x:.3,y:.3,text:'你好',hint:'客服'},
    {role:'Text',x:.8,y:.5,text:'我方消息',hint:'我方'},
    {role:'Text',x:.5,y:.2,text:'12月25日 00:10'}
  ]
  assert.equal(checkLayout(good),good)
  assert.throws(()=>checkLayout([{role:'Text',x:.8,y:.5,text:'我方消息',hint:'客服'}]),/页面布局或缩放与校准不一致/)
  assert.throws(()=>checkLayout([{role:'Text',x:.3,y:.5,text:'长消息',hint:'客服',clipped:true}]),/页面布局或缩放与校准不一致/)
  assert.throws(()=>checkLayout([{role:'Text',x:.3,y:.5,text:'客服消息',hint:'我方'}]),/页面布局或缩放与校准不一致/)
  const scanArgs:any[]=[]
  const driver={async call(action:string,args?:any){
    if(action==='bind'||action==='type') return true
    if(action==='scan'){scanArgs.push(args);return [{role:'Text',x:.3,y:.3,text:'你好',hint:'客服',clipped:true}]}
    if(action==='click') return true
    throw Error('未预期动作：'+action)
  }}
  const result=await runFlowTarget(driver,{goal:'查询网点电话',method:'uia',timeoutMs:50,log:()=>{}})
  assert.equal(result.status,'manual')
  assert.match(result.reason,/页面布局或缩放与校准不一致/)
  assert.equal(result.issue,'页面变化')
  assert.deepEqual(result.sent,[])
  await assert.rejects(()=>run(driver,'read',[]),/页面布局或缩放与校准不一致/)
  assert.ok(scanArgs.length>=2&&scanArgs.every(args=>args.bubbles===true),JSON.stringify(scanArgs))
})
test('D33-1 布局守卫：转接过渡瞬态截断恢复后继续读取',async()=>{
  const clipped={role:'Text',x:.3,y:.3,text:'长消息',hint:'客服',clipped:true}
  const clean={role:'Text',x:.3,y:.3,text:'客服消息',hint:'客服'}
  let scans=0
  const driver={async call(action:string){
    if(action==='bind') return true
    if(action==='scan'){scans++;return [scans<=2?{...clipped}:{...clean}]}
    throw Error('未预期动作：'+action)
  }}
  const rows=await readChecked(async()=>driver.call('scan',{area:[.2,.22,.97,.74],bubbles:true}))
  assert.equal(scans,3)
  assert.equal(rows.length,1)
  assert.equal(rows[0].text,'客服消息')
})
test('D33-1 布局守卫：持续截断重试上限后仍停止',async()=>{
  let scans=0
  const driver={async call(action:string){
    if(action==='bind') return true
    if(action==='scan'){scans++;return [{role:'Text',x:.3,y:.3,text:'长消息',hint:'客服',clipped:true}]}
    throw Error('未预期动作：'+action)
  }}
  await assert.rejects(()=>readChecked(async()=>driver.call('scan',{area:[.2,.22,.97,.74],bubbles:true})),/页面布局或缩放与校准不一致/)
  assert.equal(scans,3)
})
test('D33-1 布局守卫：方向提示冲突立即停止不重试',async()=>{
  let scans=0
  const driver={async call(action:string){
    if(action==='bind') return true
    if(action==='scan'){scans++;return [{role:'Text',x:.8,y:.5,text:'我方消息',hint:'客服'}]}
    throw Error('未预期动作：'+action)
  }}
  await assert.rejects(()=>readChecked(async()=>driver.call('scan',{area:[.2,.22,.97,.74],bubbles:true})),/页面布局或缩放与校准不一致/)
  assert.equal(scans,1)
})
test('D33-1 自适应列定位：气泡与文本按列内坐标判方向并校验冲突',()=>{
  const rows=messages([
    {role:'Text',x:.9,y:.3,text:'客服消息',col:.2,hint:'客服'},
    {role:'Text',x:.1,y:.5,text:'我方消息',col:.85,hint:'我方'},
    {role:'Text',x:.5,y:.2,text:'12月26日 14:00',col:.5}
  ])
  assert.deepEqual(rows.map(row=>[row.side,row.text]),[['unknown','12月26日 14:00'],['agent','客服消息'],['self','我方消息']])
  const good=[{role:'Text',x:.9,y:.3,text:'客服消息',col:.2,hint:'客服'},{role:'Text',x:.1,y:.5,text:'我方消息',col:.85,hint:'我方'}]
  assert.equal(checkLayout(good),good)
  assert.throws(()=>checkLayout([{role:'Text',x:.2,y:.3,text:'错位',col:.8,hint:'客服'}]),/页面布局或缩放与校准不一致/)
  assert.throws(()=>checkLayout([{role:'Text',x:.9,y:.3,text:'错位',col:.3,hint:'我方'}]),/页面布局或缩放与校准不一致/)
})
test('D33-1 自适应读取：read 向 scan 传 adaptive 并按列坐标接受气泡',async t=>{
  const calls:any[]=[]
  let logged:any[]=[]
  t.mock.method(console,'log',(rows:any[])=>{logged=rows})
  const driver={async call(action:string,args?:any){
    calls.push([action,args])
    if(action==='bind') return true
    if(action==='scan') return [{role:'Text',x:.75,y:.3,text:'你好',col:.2,hint:'客服'}]
    throw Error('未预期动作：'+action)
  }}
  await run(driver,'read',[])
  assert.equal(logged[0].side,'agent')
  const scan=calls.find(call=>call[0]==='scan')
  assert.equal(scan[1].adaptive,true)
  assert.equal(scan[1].bubbles,true)
})
test('D33-1 自适应读取：readText 透传额外扫描参数',async()=>{
  let args:any
  const items=await readText({async call(_action,a){args=a;return [line]}},[0,0,1,1],false,true,{adaptive:true})
  assert.deepEqual(items,[line])
  assert.equal(args.adaptive,true)
  assert.equal(args.bubbles,true)
})
test('发送回读：旧可见行整段滚出且无重叠时按新基线确认',()=>{
  const current=[{side:'agent' as const,text:'嗨~我是小通，很高兴为您服务'}]
  const items=[{side:'self' as const,text:'你好，我想查询网点的联系电话'},{side:'agent' as const,text:'亲亲，查询网点号码可点击下方蓝色按钮入口'}]
  assert.deepEqual(sentBaseline(current,items,'你好，我想查询网点的联系电话'),items.slice(0,1))
  assert.equal(sameHistory(current,items),false)
  const overlap=[{side:'self' as const,text:'你好'}]
  assert.equal(sentBaseline(overlap,[{side:'agent' as const,text:'页面已变化'},{side:'self' as const,text:'你好'}],'你好'),null)
})
test('发送回读：发送期间插入人工问候时仍确认我方新消息',()=>{
  const current=[
    {side:'self' as const,text:'人工客服'},
    {side:'agent' as const,text:'正在为您转接人工客服，耐心等待哟'}
  ]
  const items=[
    ...current,
    {side:'agent' as const,text:'Hi，风里雨里，终于等到您，我是人工很高兴为您效劳'},
    {side:'unknown' as const,text:'12月28日 14:23'},
    {side:'self' as const,text:'你好，我想查询网点的联系电话'}
  ]
  assert.deepEqual(sentBaseline(current,items,'你好，我想查询网点的联系电话'),items)
  assert.equal(sentBaseline(current,[...current,{side:'self' as const,text:'重复消息'},{side:'self' as const,text:'你好，我想查询网点的联系电话'}],'你好，我想查询网点的联系电话'),null)
})
test('D33-1 自适应 OCR：扫描无文本时按 layout 历史区域识别并保留列坐标',async()=>{
  const calls:any[]=[]
  const driver={async call(action:string,args?:any){
    calls.push([action,args])
    if(action==='scan') return [{role:'Button',text:'菜单',x:.1,y:.1}]
    if(action==='layout') return {column:[.3,.93],history:[.3,.1,.93,.75],actions:[.28,.73,.95,.96]}
    if(action==='ocr') return [{role:'OCR',text:'客服消息',x:.4,y:.3,col:.1587}]
    throw Error('未预期动作：'+action)
  }}
  const rows=await readText(driver,[.2,.22,.97,.74],false,true,{adaptive:true})
  assert.deepEqual(rows,[{role:'OCR',text:'客服消息',x:.4,y:.3,col:.1587}])
  assert.deepEqual(calls.map(call=>call[0]),['scan','layout','ocr'])
  assert.deepEqual(calls[2][1],{area:[.3,.1,.93,.75],adaptive:true,excludeSuggestions:true,dialogueOnly:true})
})
test('D33-1 自适应 OCR：layout 区域无效时停止且不调用 OCR',async()=>{
  const calls:string[]=[]
  const driver={async call(action:string){
    calls.push(action)
    if(action==='scan') return []
    if(action==='layout') return {history:[.3,.1]}
    throw Error('未预期动作：'+action)
  }}
  await assert.rejects(()=>readText(driver,[.2,.22,.97,.74],false,true,{adaptive:true}),/页面布局或缩放不一致/)
  assert.deepEqual(calls,['scan','layout'])
})
test('D33-1 自适应视觉：按自适应区域裁图、映射坐标并附加列坐标',async()=>{
  const calls:any[]=[]
  const env={base:process.env.VISION_BASE_URL,key:process.env.VISION_API_KEY}
  const originalFetch=globalThis.fetch
  process.env.VISION_BASE_URL='http://localhost:9'
  process.env.VISION_API_KEY='test-key'
  globalThis.fetch=(async()=>({ok:true,json:async()=>({choices:[{message:{content:JSON.stringify([{text:'视觉消息',x:.2,y:.5}])}}]})})) as any
  try{
    const driver={async call(action:string,args?:any){
      calls.push([action,args])
      if(action==='scan') return []
      if(action==='layout') return {column:[.3,.93],history:[.3,.1,.93,.75],actions:[.28,.73,.95,.96]}
      if(action==='ocr') return []
      if(action==='crop') return 'png'
      throw Error('未预期动作：'+action)
    }}
    const rows=await readText(driver,[.2,.22,.97,.74],true,false,{adaptive:true})
    assert.deepEqual(calls.map(call=>call[0]),['scan','layout','ocr','crop'])
    assert.deepEqual(calls[3][1],{area:[.3,.1,.93,.75]})
    assert.equal(rows.length,1)
    assert.equal(rows[0].text,'视觉消息')
    assert.ok(Math.abs(rows[0].x-.426)<1e-9)
    assert.ok(Math.abs(rows[0].y-.425)<1e-9)
    assert.equal(rows[0].col,.2)
  } finally {
    globalThis.fetch=originalFetch
    if(env.base===undefined) delete process.env.VISION_BASE_URL; else process.env.VISION_BASE_URL=env.base
    if(env.key===undefined) delete process.env.VISION_API_KEY; else process.env.VISION_API_KEY=env.key
  }
})
function visionEnv(){
  const env={base:process.env.VISION_BASE_URL,key:process.env.VISION_API_KEY,model:process.env.VISION_MODEL}
  return ()=>{
    if(env.base===undefined) delete process.env.VISION_BASE_URL; else process.env.VISION_BASE_URL=env.base
    if(env.key===undefined) delete process.env.VISION_API_KEY; else process.env.VISION_API_KEY=env.key
    if(env.model===undefined) delete process.env.VISION_MODEL; else process.env.VISION_MODEL=env.model
  }
}
function visionDriver(calls:any[]=[]){
  return {async call(action:string,args?:any){
    calls.push([action,args])
    if(action==='scan') return []
    if(action==='layout') return {column:[.3,.93],history:[.3,.1,.93,.75],actions:[.28,.73,.95,.96]}
    if(action==='ocr') return []
    if(action==='crop') return 'png'
    throw Error('未预期动作：'+action)
  }}
}
test('D47-1 远程视觉默认 deepseek-flash、关闭思考并解析围栏 items 对象',async()=>{
  const restore=visionEnv(),originalFetch=globalThis.fetch
  let body:any
  process.env.VISION_BASE_URL='http://localhost:9'
  process.env.VISION_API_KEY='test-key'
  delete process.env.VISION_MODEL
  globalThis.fetch=(async(_url:any,init:any)=>{
    body=JSON.parse(init.body)
    return {ok:true,json:async()=>({choices:[{message:{content:'```json\n{"items":[{"text":"视觉消息","x":0.2,"y":0.5}]}\n```'}}]})}
  }) as any
  try{
    const rows=await readText(visionDriver(),[.2,.22,.97,.74],true,false,{adaptive:true})
    assert.equal(body.model,'deepseek-flash')
    assert.equal(body.stream,false)
    assert.deepEqual(body.thinking,{type:'disabled'})
    assert.equal(body.messages[0].content[1].image_url.url,'data:image/png;base64,png')
    assert.equal(rows.length,1)
    assert.equal(rows[0].text,'视觉消息')
    assert.ok(Math.abs(rows[0].x-.426)<1e-9)
    assert.ok(Math.abs(rows[0].y-.425)<1e-9)
    assert.equal(rows[0].col,.2)
  } finally {globalThis.fetch=originalFetch; restore()}
})
test('D47-1 远程视觉兼容数组、单对象与 VISION_MODEL 覆盖',async()=>{
  const restore=visionEnv(),originalFetch=globalThis.fetch
  const variants=[
    {content:'```json\n[{"text":"数组","x":0,"y":1}]\n```',text:'数组'},
    {content:'{"items":[{"text":"对象数组","x":0.5,"y":0.5}]}',text:'对象数组'},
    {content:'```\n{"text":"单对象","x":0.1,"y":0.2}\n```',text:'单对象'}
  ]
  try{
    process.env.VISION_BASE_URL='http://localhost:9'
    process.env.VISION_API_KEY='test-key'
    process.env.VISION_MODEL='custom-vision'
    for(const variant of variants){
      let body:any
      globalThis.fetch=(async(_url:any,init:any)=>{
        body=JSON.parse(init.body)
        return {ok:true,json:async()=>({choices:[{message:{content:variant.content}}]})}
      }) as any
      const rows=await readText(visionDriver(),[.2,.22,.97,.74],true,false,{adaptive:true})
      assert.equal(body.model,'custom-vision')
      assert.equal(body.thinking,undefined)
      assert.equal(rows.length,1)
      assert.equal(rows[0].text,variant.text)
    }
  } finally {globalThis.fetch=originalFetch; restore()}
})
test('D47-1 远程视觉异常响应统一报视觉结果无效',async()=>{
  const restore=visionEnv(),originalFetch=globalThis.fetch
  try{
    process.env.VISION_BASE_URL='http://localhost:9'
    process.env.VISION_API_KEY='test-key'
    delete process.env.VISION_MODEL
    const responses=[
      {choices:[{message:{content:'not json'}}]},
      {choices:[{message:{content:JSON.stringify({items:Array.from({length:101},()=>({text:'x',x:0,y:0}))})}}]},
      {choices:[{message:{content:JSON.stringify([{text:'x',x:2,y:.5}])}}]},
      {choices:[{message:{content:JSON.stringify([{text:123,x:.5,y:.5}])}}]},
      {}
    ]
    for(const data of responses){
      globalThis.fetch=(async()=>({ok:true,json:async()=>data})) as any
      await assert.rejects(()=>readText(visionDriver(),[.2,.22,.97,.74],true,false,{adaptive:true}),/视觉结果无效/)
    }
  } finally {globalThis.fetch=originalFetch; restore()}
})
test('D47-1 远程视觉仅在显式开启且无文字时调用',async()=>{
  const restore=visionEnv(),originalFetch=globalThis.fetch
  let calls=0
  globalThis.fetch=(async()=>{calls++;throw Error('不应调用远程视觉')}) as any
  try{
    process.env.VISION_BASE_URL='http://localhost:9'
    process.env.VISION_API_KEY='test-key'
    const withText={async call(action:string){
      if(action==='scan') return [{role:'Text',text:'已有文字',x:.5,y:.5}]
      throw Error('未预期动作：'+action)
    }}
    const rows=await readText(withText,[.2,.22,.97,.74],true,false,{adaptive:true})
    assert.equal(rows[0].text,'已有文字')
    const empty={async call(action:string){
      if(action==='scan') return []
      if(action==='layout') return {column:[.3,.93],history:[.3,.1,.93,.75],actions:[.28,.73,.95,.96]}
      if(action==='ocr') return []
      throw Error('未预期动作：'+action)
    }}
    assert.deepEqual(await readText(empty,[.2,.22,.97,.74],false,false,{adaptive:true}),[])
    assert.equal(calls,0)
  } finally {globalThis.fetch=originalFetch; restore()}
})
test('D47-1 远程视觉调用写入模型记录且不记录图片',async t=>{
  const root=mkdtempSync(join(tmpdir(),'aispider-vision-'))
  const target=join(root,'calls.jsonl')
  const restore=visionEnv(),originalFetch=globalThis.fetch
  t.after(()=>{setModelLog(undefined);globalThis.fetch=originalFetch;restore();rmSync(root,{recursive:true,force:true})})
  setModelLog(target)
  process.env.VISION_BASE_URL='http://localhost:9'
  process.env.VISION_API_KEY='test-key'
  delete process.env.VISION_MODEL
  let content='{"items":[{"text":"日志消息","x":0.2,"y":0.5}]}'
  globalThis.fetch=(async()=>({ok:true,json:async()=>({
    choices:[{message:{content}}],
    usage:{total_tokens:274,prompt_tokens:249,completion_tokens:25,prompt_cache_hit_tokens:0,completion_tokens_details:{reasoning_tokens:0}}
  })})) as any
  await readText(visionDriver(),[.2,.22,.97,.74],true,false,{adaptive:true})
  let monitor=readModelCalls()
  assert.equal(monitor.rows.length,1)
  const ok=monitor.rows[0]
  assert.equal(ok.service,'DeepSeek')
  assert.equal(ok.operation,'vision')
  assert.equal(ok.status,'ok')
  assert.equal(ok.tokens,274)
  assert.equal(ok.inputTokens,249)
  assert.equal(ok.outputTokens,25)
  assert.match(ok.input,/图片不记录/)
  assert.ok(!ok.input.includes('png'))
  assert.match(ok.output??'',/日志消息/)
  content='not json'
  await assert.rejects(()=>readText(visionDriver(),[.2,.22,.97,.74],true,false,{adaptive:true}),/视觉结果无效/)
  monitor=readModelCalls()
  assert.equal(monitor.rows[0].status,'error')
  assert.match(monitor.rows[0].error??'',/视觉结果无效/)
})
test('D33-1 列坐标阈值：气泡方向与冲突按列内坐标统一（≤.45 客服、≥.55 我方）',()=>{
  const rows=messages([
    {role:'Text',x:.9,y:.2,text:'客服消息',col:.45},
    {role:'Text',x:.1,y:.3,text:'我方消息',col:.55},
    {role:'Text',x:.5,y:.4,text:'居中提示',col:.5},
    {role:'Text',x:.5,y:.5,text:'旧版居中'}
  ])
  assert.deepEqual(rows.map(row=>row.side),['agent','self','unknown','unknown'])
  assert.equal(checkLayout([{role:'Text',x:.9,y:.2,text:'客服消息',col:.45,hint:'客服'},{role:'Text',x:.1,y:.3,text:'我方消息',col:.55,hint:'我方'}]).length,2)
  assert.throws(()=>checkLayout([{role:'Text',x:.9,y:.2,text:'错位',col:.6,hint:'客服'}]),/页面布局或缩放与校准不一致/)
  assert.throws(()=>checkLayout([{role:'Text',x:.1,y:.3,text:'错位',col:.4,hint:'我方'}]),/页面布局或缩放与校准不一致/)
})
test('D33-1 自适应写入：自动发送向 type 与 click 传 adaptive',async()=>{
  let n=0
  const seen:any={}
  const driver={async call(action:string,args?:any){
    if(action==='type'||action==='click'){seen[action]=args;return true}
    if(action==='bind') return true
    if(action==='scan'){
      if(n++===5) throw Error('窗口改变')
      return [{...line,text:n===1?'旧消息':'新消息'}]
    }
    throw Error('未预期动作：'+action)
  }}
  await assert.rejects(run(driver,'auto',['--calibrated','--send'],async()=>'回复'),/窗口改变/)
  assert.equal(seen.type.adaptive,true)
  assert.equal(seen.click.adaptive,true)
})
