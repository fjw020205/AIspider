import {readText,until,type Driver,type Item} from '../targets.ts'
import {conversation,messageBody} from '../dify.ts'
import {runFlow,type FlowPhase,type FlowPort,type FlowRow,type FlowState} from '../flow.ts'
import {createControl} from '../control.ts'
import {createEngine} from '../engine.ts'
import {classifyAgent,draftIssue} from '../safety.ts'

export const launchMode='enter'
export const defaultMode=launchMode
export const LOGIN_WAIT_MS=300000
const READY_WAIT_MS=90000
export function loginWaitTimeoutHint(error:unknown){
  return error instanceof Error && /等待结果超时/.test(error.message)
    ? '登录等待超时：请完成扫码登录后保持浏览器打开并再次点击开始采集，不要先关闭浏览器'
    : ''
}
const browser={title:'中通|Chrome|Edge',className:'Chrome_WidgetWin_1'}
const target={...browser,host:'kf.zto.com'}
const history=[.2,.22,.97,.74]
const input={area:[.2,.74,.98,1],rule:{role:'Edit'},adaptive:true}
const send={area:[.2,.74,.98,1],rule:{text:'发送'},adaptive:true}
const isAgentSide=(i:{x:number,col?:number})=>i.col!==undefined?i.col<=.45:i.x<.48
const isSelfSide=(i:{x:number,col?:number})=>i.col!==undefined?i.col>=.55:i.x>.69
const layoutConflict=(i:{x:number,col?:number,hint?:'我方'|'客服'})=>(i.hint==='客服'&&isSelfSide(i))||(i.hint==='我方'&&isAgentSide(i))

export function messages(rows:Item[]){
  return rows.slice().sort((a,b)=>a.y-b.y).map(i=>({
    side:isAgentSide(i)?'agent':isSelfSide(i)?'self':'unknown',text:i.text.trim(),source:i.role
  }))
}
const LAYOUT_ERROR='页面布局或缩放与校准不一致，已停止（请恢复浏览器默认缩放并最大化窗口后重试）'
export function checkLayout<T extends Pick<Item,'clipped'|'hint'|'x'|'col'>>(rows:T[]){
  for(const row of rows){
    if(row.clipped) throw Error(LAYOUT_ERROR)
    if(layoutConflict(row)) throw Error(LAYOUT_ERROR)
  }
  return rows
}
const LAYOUT_RETRY_LIMIT=3
const LAYOUT_RETRY_MS=400
export async function readChecked<T extends Item>(readItems:()=>Promise<T[]>){
  for(let attempt=0;;attempt++){
    const rows=await readItems()
    try{return checkLayout(rows)}
    catch(error){
      const conflict=rows.some(layoutConflict)
      if(attempt>=LAYOUT_RETRY_LIMIT-1||conflict||!rows.some(row=>row.clipped)) throw error
      await new Promise(resolve=>setTimeout(resolve,LAYOUT_RETRY_MS))
    }
  }
}
type Row=ReturnType<typeof messages>[number]
const TIME_LINE=/^\d{1,2}月\d{1,2}日(?:\s*\d{1,2}:\d{2})?$/u
const STATUS_LINE=/^(?:中通\S{1,8}(?:\s+(?:在线客服|人工客服))?|在线客服|人工客服)$/u
const HUMAN_LINE=/^(?:(?:会话被)?客服代表\S{0,8}接起|人工客服(?:已)?接入|已接入人工|已为您转接(?:到)?人工|转接(?:人工)?成功|人工客服为您服务)$/u
const PENDING_LINE=/^(?:正在(?:为您)?转接[^\n]{0,30}|转接中|排队中)$/u
const MENU_LINE=/^(?:改地址\/号码|退回快递|签收未收到|售后问题|投诉快件|快件破损|快递破损|快件丢失|寄件咨询|我要寄件|运费查询|网点电话|热点|查件|费用|寄件|会员|不送货上门|网点态度差|快递丢失|快递发出了想退回怎么办|需要改地址|快件到哪了|查询网点电话|催快递|查快递|猜您可能还想了解[：:]?|[1-4])$/u
const sameRow=(a:Row,b:Row)=>a.side===b.side&&a.text===b.text&&a.source===b.source
export function alignHistory(current:Row[],items:Row[]){
  for(let dropped=0;dropped<=current.length;dropped++){
    const kept=current.length-dropped
    if(kept===0&&current.length) continue
    if(items.length<kept) continue
    let ok=true
    for(let i=0;i<kept;i++) if(!sameRow(current[dropped+i],items[i])){ok=false;break}
    if(ok) return {dropped,kept}
  }
  return null
}
export function sameHistory(current:Row[],items:Row[]){
  const aligned=alignHistory(current,items)
  return !!aligned && items.length===aligned.kept
}
export function sentBaseline(current:Row[],items:Row[],text:string){
  let aligned=alignHistory(current,items)
  if(!aligned && current.length && items.length && !current.some(row=>items.some(item=>sameRow(row,item)))) aligned={dropped:current.length,kept:0}
  if(!aligned) return null
  const added=items.slice(aligned.kept)
  let selfIndex=-1
  for(let i=0;i<added.length;i++){
    const row=added[i]
    if(row.side!=='self') continue
    if(selfIndex!==-1||row.text!==text) return null
    selfIndex=i
  }
  if(selfIndex<0) return null
  for(let i=0;i<selfIndex;i++){
    const row=added[i]
    if(row.side==='self') return null
    if(row.side==='agent'){
      if(classifyAgent(row.text)!=='human') return null
      continue
    }
    if(row.side==='unknown'&&!TIME_LINE.test(row.text)) return null
  }
  return items.slice(0,aligned.kept+selfIndex+1)
}
export function agentReply(current:Row[],items:Row[],sentSelf?:string){
  const aligned=alignHistory(current,items)
  let added
  if(aligned){
    added=items.slice(aligned.kept)
  }else if(sentSelf&&items.length&&items.some(row=>row.side==='self'&&row.text===sentSelf)){
    const lastSelf=items.map(row=>row.side).lastIndexOf('self')
    if(items.filter(row=>row.side==='self').some(row=>row.text!==sentSelf)) throw Error('对话已改变，停止')
    added=items.slice(lastSelf+1)
  }else{
    if(!items.length||items.some(row=>row.side==='self')) throw Error('对话已改变，停止')
    added=items
  }
  if(!added.length) return null
  const texts:string[]=[]
  const humanSignals:string[]=[]
  const pendingSignals:string[]=[]
  for(const row of added){
    if(row.side==='agent'){
      if(row.source==='Vision') throw Error('出现未知或异常发言，停止')
      if(row.text.trim()) texts.push(row.text.trim())
    } else if(row.side==='unknown') {
      const text=row.text.trim()
      if(TIME_LINE.test(text)||STATUS_LINE.test(text)||MENU_LINE.test(text)) continue
      if(HUMAN_LINE.test(text)) humanSignals.push(text)
      else if(PENDING_LINE.test(text)) pendingSignals.push(text)
      else throw Error('出现未知或异常发言，停止')
    } else {
      throw Error('出现未知或异常发言，停止')
    }
  }
  if(humanSignals.length) return {reply:[...humanSignals,...texts].join('\n'),next:items}
  if(!texts.length) return pendingSignals.length?{reply:pendingSignals.join('\n'),next:items}:null
  return {reply:texts.join('\n'),next:items}
}
export async function enter(driver:Driver,log:(message:string)=>void=console.log,policy:'reuse-only'|'start'='reuse-only'){
    log('正在查找中通专用浏览器并核验当前状态')
    const entry={rule:{role:'Text',text:'在线客服'}}
    async function waitReady(page:typeof target,timeout=READY_WAIT_MS,recoverForeground=false){
      let notice=''
      let fresh=false
      await until(async()=>{
        try {
          await driver.call('bind',{target:page,waiting:policy==='start'&&!fresh})
          fresh=false
          if(page===target) return true
          if(notice!=='entry') log('官网已显示登录标志，正在确认在线客服入口')
          notice='entry'
          return await driver.call('find',entry)
        } catch(e){
          if(policy!=='start' || !(e instanceof Error)) throw e
          const message=e.message
          if(recoverForeground && /前台窗口改变，已停止|窗口位置或大小改变，已停止|窗口进程或线程改变，已停止/.test(message)){
            fresh=true
            const hint='浏览器不在前台，已暂停等待，期间不操作，请切回浏览器继续登录'
            if(notice!==hint) log(hint)
            notice=hint
            return false
          }
          if(/本人登录|状态未知|窗口标题改变/.test(message)){
            if(notice!==message) log(message+'，等待重新核验，期间不操作')
            notice=message
            return false
          }
          if(/目标缺失或不唯一|目标域名不符|未能确认浏览器地址栏|标题不匹配|窗口类型不符/.test(message)) return false
          throw e
        }
      },Boolean,timeout)
    }
    const home={...browser,host:'www.zto.com'}
    for(let attempt=0;attempt<2;attempt++){
      if(await driver.call('focus',{target})){
        await waitReady(target)
        return log('已复用中通客服窗口，输入控件已就绪')
      }
      if(policy==='start' && await driver.call('focus',{target:home,path:'/'})) break
      if(attempt===0){
        await new Promise(resolve=>setTimeout(resolve,300))
        continue
      }
      if(policy!=='start') throw Error('未定位到已有客服，独立复验不会打开新页面')
      log('准备启动中通专用浏览器，首次使用请本人登录，登录环境由浏览器保留')
      await driver.call('open',{url:'https://www.zto.com/'})
      await until(()=>driver.call('focus',{target:home,path:'/'}),Boolean,15000)
    }
    log('正在核验中通登录状态（最长等待 5 分钟），请保持浏览器在前台并完成扫码登录')
    try {
      await waitReady(home,LOGIN_WAIT_MS,true)
    } catch(e) {
      const hint=loginWaitTimeoutHint(e)
      if(hint) throw Error(hint)
      throw e
    }
    await driver.call('click',entry)
    log('已点击在线客服，等待客服页。若需登录，请在浏览器完成；不会重复点击。')
    await waitReady(target)
    log('已进入中通客服，输入控件已就绪')
}
export async function run(driver:Driver,mode:string,flags:string[],reply=conversation()){
  if(mode===launchMode) return enter(driver,console.log,'start')
  await driver.call('bind',{target})
  if(mode==='probe') return console.table((await driver.call('scan')).map(({text,...i}:Item)=>({...i,length:text.length})))
  const read=async()=>messages(await readChecked(()=>readText(driver,history,flags.includes('--vision'),true,{adaptive:true})))
  if(mode==='read') return console.log(await read())
  if(mode!=='auto'||!flags.includes('--send')||!flags.includes('--calibrated')) throw Error('自动发送需要先核对消息区域、左右方向和输入框，再显式指定 --calibrated --send')
  if(flags.includes('--flow')) return runBusiness(driver,flags,reply)
  let previous=JSON.stringify(await read())
  const seen=new Set<string>()
  for(let round=0;round<5;round++){
    let candidate=''
    const rows=await until(read,items=>{
      const key=JSON.stringify(items), last=items.at(-1)
      const stable=key===candidate && key!==previous
      candidate=key
      return stable && last?.side==='agent' && !seen.has(last.text)
    },60000)
    const last=rows.at(-1)!
    if(last.source==='Vision') throw Error('模型识别结果需要人工核对')
    seen.add(last.text)
    const answer=messageBody(await reply(last.text))
    if(answer===null) return
    if(JSON.stringify(await read())!==candidate) throw Error('对话已改变，未输入')
    await driver.call('type',{...input,text:answer})
    if(JSON.stringify(await read())!==candidate) throw Error('对话已改变，未提交')
    await driver.call('click',{...send,expectedDraft:answer})
    const verified=await until(read,items=>
      items.length===rows.length+1 &&
      JSON.stringify(items.slice(0,-1))===candidate &&
      items.at(-1)?.side==='self' && items.at(-1)?.text===answer)
    previous=JSON.stringify(verified)
    console.log(`第 ${round+1} 轮已回读我方消息`)
  }
}

function flagValue(flags:string[],name:string){
  const prefix=name+'='
  return flags.find(flag=>flag.startsWith(prefix))?.slice(prefix.length).trim()
}

export type FlowMethod='auto'|'uia'|'ocr'
export type FlowRunOptions={
  goal:string
  order?:string
  method?:FlowMethod
  maxTurns?:number
  timeoutMs?:number
  reply?:(query:string)=>Promise<string>
  control?:ReturnType<typeof createControl>
  log?:(message:string)=>void
  onProgress?:(update:{phase?:FlowPhase;rows?:FlowRow[]})=>void
  resume?:FlowState
  onState?:(state:FlowState)=>void
}

export async function runFlowTarget(driver:Driver,options:FlowRunOptions){
  const goal=options.goal.trim()
  if(!goal) throw Error('咨询目标不能为空')
  const log=options.log??console.log
  const method=options.method??'auto'
  const control=options.control??createControl(log)
  const reply=options.reply??conversation()
  const engine=createEngine(driver,{control})
  const readItems=async():Promise<Item[]>=>engine.recognize<Item>({
    area:history,
    method,
    extra:{bubbles:true,adaptive:true},
    accept:item=>(item.role==='Text'||item.role==='OCR')&&!!item.text.trim()
  })
  let monitored=''
  const read=async()=>{
    const rows=messages(await readChecked(readItems)).filter(row=>!MENU_LINE.test(row.text))
    const key=JSON.stringify(rows)
    if(key!==monitored){
      monitored=key
      options.onProgress?.({rows:rows.map(({side,text})=>({side:side==='agent'?'agent':side==='self'?'self':'unknown',text}))})
    }
    return rows
  }
  let current:Row[]=[]
  const port:FlowPort={
    async history(){
      current=await read()
      return current.map(row=>({
        side:row.side==='agent'?'agent':row.side==='self'?'self':'unknown',text:row.text
      }))
    },
    checkpoint:async()=>{await control.checkpoint()},
    log,
    async send(text){
      const issue=draftIssue(text)
      if(issue) throw Error(`发送前拦截：${issue}`)
      await engine.verify(sameHistory(current,await read()),ok=>ok,'对话已改变，未输入')
      await engine.input({
        ...input,
        text,
        verify:async()=>sameHistory(current,await read()),
        verifyFailure:'对话已改变，未提交'
      })
      await engine.click({
        ...send,
        expectedDraft:text,
        verify:async()=>{
          const verified=await engine.waitFor(async()=>{
            const items=await read()
            const base=sentBaseline(current,items,text)
            return {items,base,ok:!!base}
          },value=>value.ok,{timeoutMs:15000,timeoutMessage:'发送回读校验失败，停止且不重发'})
          current=verified.base!
          return true
        },
        verifyFailure:'发送回读校验失败，停止且不重发'
      })
    },
    async nextAgent(){
      let candidate=''
      const turn=await engine.waitFor(async()=>{
        const items=await read()
        const result=agentReply(current,items,current.filter(row=>row.side==='self').at(-1)?.text)
        const key=JSON.stringify(items)
        const stable=!!result && key===candidate
        candidate=key
        return {items,result,stable}
      },value=>value.stable,{timeoutMs:options.timeoutMs??60000})
      current=turn.items
      return turn.result!.reply
    }
  }
  return runFlow(port,{goal,order:(options.order??'').trim()||undefined,model:reply,maxTurns:options.maxTurns,log,onProgress:phase=>options.onProgress?.({phase}),resume:options.resume,onState:options.onState})
}

async function runBusiness(driver:Driver,flags:string[],reply:(query:string)=>Promise<string>){
  const goal=flagValue(flags,'--goal')
  if(!goal) throw Error('流程模式需要 --goal=...')
  if(flags.includes('--vision')) throw Error('流程模式不接受视觉识别结果，请使用控件识别')
  const order=flagValue(flags,'--order')??''
  const control=createControl(console.log)
  const interactive=flags.includes('--control') && process.stdin.isTTY
  if(interactive) control.attach(process.stdin)
  try {
    const result=await runFlowTarget(driver,{goal,order,reply,control,log:console.log})
    console.log(`流程结束：${result.status} · ${result.reason}（转人工请求 ${result.transferAttempts} 次${result.transferConfirmed?'，已确认接入':'，未确认接入'}，模型调用 ${result.modelCalls} 次）`)
    if(result.status==='manual') throw Error(`人工接管：${result.reason}`)
    return result
  } finally {
    if(interactive) control.detach()
  }
}
