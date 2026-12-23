import {appendFileSync,mkdirSync,readFileSync} from 'node:fs'
import {homedir} from 'node:os'
import {dirname,join} from 'node:path'

let target:string|undefined

const MAX_TEXT=1000
const DEFAULT_PRICES:Record<string,number>={Dify:1,DeepSeek:2}

export function defaultModelLog(env:NodeJS.ProcessEnv=process.env){
  const custom=env.MODEL_CALL_LOG?.trim()
  if(custom) return custom
  const local=env.LOCALAPPDATA?.trim() || join(homedir(),'.local','share')
  return join(local,'AIspider','zhongtong','model-calls.jsonl')
}

export function setModelLog(file:string|undefined){
  target=file
}

export function sanitizeCallText(text:string){
  return text
    .replace(/\b(?:sk|app)-[\w-]{8,}\b/gi,'[密钥]')
    .replace(/Bearer\s+[A-Za-z0-9._~+/=-]+/gi,'Bearer [密钥]')
    .replace(/(api[_-]?key|access[_-]?token|secret|password|密码|口令)\s*[:=：]\s*[^\s,，;；]+/gi,'$1=[已脱敏]')
    .replace(/(快递单号|运单号|订单号|身份证号?|手机号码?|联系电话|联系方式|电话|姓名|地址|单号)\s*[:：]\s*[^\s,，;；]+/g,'$1：[已脱敏]')
    .replace(/(?<!\d)1[3-9]\d{9}(?!\d)/g,'[手机号]')
    .replace(/(?<!\d)\d{17}[\dXx](?!\d)/g,'[证件号]')
    .replace(/(?<!\d)\d{10,20}(?!\d)/g,'[单号]')
    .slice(0,MAX_TEXT)
}

export function estimateCost(service:string,tokens?:number,env:NodeJS.ProcessEnv=process.env){
  if(typeof tokens!=='number'||!Number.isFinite(tokens)||tokens<=0) return 0
  const custom=env[`${service.toUpperCase()}_PRICE_PER_MILLION`]?.trim()
  const parsed=custom?Number(custom):NaN
  const rate=Number.isFinite(parsed)&&parsed>=0?parsed:DEFAULT_PRICES[service]??0
  return Number(((tokens*rate)/1_000_000).toFixed(6))
}

export function writeModelLog(entry:{
  service:string
  operation:'check'|'reply'|'transfer'|'workflow'
  appType?:string
  endpoint:string
  input:string
  output?:string
  durationMs:number
  tokens?:number
  status:'ok'|'blocked'|'error'
  issue?:string
  error?:string
}){
  if(!target) return
  try {
    mkdirSync(dirname(target),{recursive:true})
    const row={
      at:new Date().toISOString(),
      ...entry,
      input:sanitizeCallText(entry.input),
      output:entry.output===undefined?undefined:sanitizeCallText(entry.output),
      error:entry.error===undefined?undefined:sanitizeCallText(entry.error),
      cost:estimateCost(entry.service,entry.tokens),
      currency:'CNY'
    }
    appendFileSync(target,JSON.stringify(row)+'\n','utf8')
  } catch(e) {
    console.warn(`调用记录写入失败：${e instanceof Error?e.message:String(e)}`)
  }
}

export type ModelCallRow={
  at:string
  service:string
  operation:string
  appType?:string
  endpoint:string
  input:string
  output?:string
  durationMs:number
  tokens?:number
  cost:number
  currency:string
  status:string
  issue?:string
  error?:string
}

export type ModelCallSummary={
  total:number
  ok:number
  blocked:number
  error:number
  tokens:number
  cost:number
  avgDurationMs:number
}

export function readModelCalls(file?:string,limit=20):{rows:ModelCallRow[],summary:ModelCallSummary}{
  const path=file??target
  const empty:ModelCallSummary={total:0,ok:0,blocked:0,error:0,tokens:0,cost:0,avgDurationMs:0}
  if(!path) return {rows:[],summary:empty}
  let content:string
  try { content=readFileSync(path,'utf8') } catch { return {rows:[],summary:empty} }
  const all:(ModelCallRow & {seq:number})[]=[]
  let seq=0
  for(const line of content.split(/\r?\n/)){
    if(!line.trim()) continue
    let raw:any
    try { raw=JSON.parse(line) } catch { continue }
    if(!raw||typeof raw!=='object'||Array.isArray(raw)||typeof raw.service!=='string'||typeof raw.status!=='string') continue
    const tokens=Number.isSafeInteger(raw.tokens)&&raw.tokens>0?raw.tokens:undefined
    const cost=typeof raw.cost==='number'&&Number.isFinite(raw.cost)&&raw.cost>=0?raw.cost:estimateCost(raw.service,tokens)
    const row:ModelCallRow & {seq:number}={
      at:typeof raw.at==='string'?raw.at:'',
      service:raw.service,
      operation:typeof raw.operation==='string'?raw.operation:'',
      endpoint:typeof raw.endpoint==='string'?raw.endpoint:'',
      input:sanitizeCallText(typeof raw.input==='string'?raw.input:''),
      durationMs:typeof raw.durationMs==='number'&&Number.isFinite(raw.durationMs)&&raw.durationMs>=0?raw.durationMs:0,
      cost,
      currency:typeof raw.currency==='string'&&raw.currency.trim()?raw.currency:'CNY',
      status:raw.status,
      seq:seq++
    }
    if(typeof raw.appType==='string') row.appType=raw.appType
    if(typeof raw.output==='string') row.output=sanitizeCallText(raw.output)
    if(tokens!==undefined) row.tokens=tokens
    if(typeof raw.issue==='string') row.issue=raw.issue
    if(typeof raw.error==='string') row.error=sanitizeCallText(raw.error)
    all.push(row)
  }
  const summary:ModelCallSummary={total:all.length,ok:0,blocked:0,error:0,tokens:0,cost:0,avgDurationMs:0}
  let duration=0
  for(const row of all){
    if(row.status==='ok') summary.ok++
    else if(row.status==='blocked') summary.blocked++
    else if(row.status==='error') summary.error++
    summary.tokens+=row.tokens??0
    summary.cost+=row.cost
    duration+=row.durationMs
  }
  summary.cost=Number(summary.cost.toFixed(6))
  summary.avgDurationMs=all.length?Math.round(duration/all.length):0
  const max=Math.min(100,Math.max(1,Number.isFinite(limit)?Math.trunc(limit):20))
  const sorted=[...all].sort((a,b)=>{
    const at=Date.parse(a.at), bt=Date.parse(b.at)
    const av=Number.isNaN(at)?0:at, bv=Number.isNaN(bt)?0:bt
    return bv-av||b.seq-a.seq
  })
  return {rows:sorted.slice(0,max).map(({seq:_,...row})=>row),summary}
}
