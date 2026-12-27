import {appendFileSync,existsSync,mkdirSync,readdirSync,readFileSync,renameSync,rmSync,statSync,writeFileSync} from 'node:fs'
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

export type ModelTrace={traceId?:string;taskId?:string;phase?:string}

function cleanTraceId(value:unknown){
  return typeof value==='string'?value.trim().replace(/[^A-Za-z0-9_-]/g,'').slice(0,64):''
}

function normalizeTrace(entry:ModelTrace){
  const trace:ModelTrace={}
  const traceId=cleanTraceId(entry.traceId)
  const taskId=cleanTraceId(entry.taskId)
  const phase=typeof entry.phase==='string'?sanitizeCallText(entry.phase).replace(/\s+/g,' ').trim().slice(0,60):''
  if(traceId) trace.traceId=traceId
  if(taskId) trace.taskId=taskId
  if(phase) trace.phase=phase
  return trace
}

export function sanitizeCallText(text:string){
  return text
    .replace(/data:image\/[a-z0-9.+-]+;base64,[A-Za-z0-9+/=]+/gi,'[图片已省略]')
    .replace(/\b(?:sk|app)-[\w-]{8,}\b/gi,'[密钥]')
    .replace(/Bearer\s+[A-Za-z0-9._~+/=-]+/gi,'Bearer [密钥]')
    .replace(/(api[_-]?key|access[_-]?token|secret|password|密码|口令)\s*[:=：]\s*[^\s,，;；]+/gi,'$1=[已脱敏]')
    .replace(/(快递单号|运单号|订单号|身份证号?|手机号码?|联系电话|联系方式|电话|姓名|地址|单号)\s*[:：]\s*[^\s,，;；]+/g,'$1：[已脱敏]')
    .replace(/(?<!\d)1[3-9]\d{9}(?!\d)/g,'[手机号]')
    .replace(/(?<!\d)\d{17}[\dXx](?!\d)/g,'[证件号]')
    .replace(/(?<!\d)\d{10,20}(?!\d)/g,'[单号]')
    .slice(0,MAX_TEXT)
}

function customPrice(keys:string[],env:NodeJS.ProcessEnv){
  for(const key of keys){
    const custom=env[key]?.trim()
    if(!custom) continue
    const parsed=Number(custom)
    if(Number.isFinite(parsed)&&parsed>=0) return parsed
  }
  return undefined
}

function pricePerMillion(service:string,kind:'INPUT'|'OUTPUT'|'',env:NodeJS.ProcessEnv){
  const upper=service.toUpperCase()
  const keys=kind?[`${upper}_${kind}_PRICE_PER_MILLION`,`${upper}_PRICE_PER_MILLION`]:[`${upper}_PRICE_PER_MILLION`]
  return customPrice(keys,env)??DEFAULT_PRICES[service]??0
}

export function estimateCost(service:string,tokens?:number,env:NodeJS.ProcessEnv=process.env){
  if(typeof tokens!=='number'||!Number.isFinite(tokens)||tokens<=0) return 0
  return Number(((tokens*pricePerMillion(service,'',env))/1_000_000).toFixed(6))
}

export function estimateCallCost(service:string,tokens?:number,inputTokens?:number,outputTokens?:number,env:NodeJS.ProcessEnv=process.env,cachedInputTokens?:number){
  if(typeof inputTokens==='number'&&Number.isFinite(inputTokens)&&inputTokens>=0&&typeof outputTokens==='number'&&Number.isFinite(outputTokens)&&outputTokens>=0){
    const cachedInput=usageCount(cachedInputTokens)
    const cached=cachedInput===undefined?0:Math.min(cachedInput,inputTokens)
    const inputPrice=pricePerMillion(service,'INPUT',env)
    const cachedPrice=customPrice([`${service.toUpperCase()}_CACHED_INPUT_PRICE_PER_MILLION`],env)??inputPrice
    const cost=((inputTokens-cached)*inputPrice+cached*cachedPrice+outputTokens*pricePerMillion(service,'OUTPUT',env))/1_000_000
    return Number(cost.toFixed(6))
  }
  return estimateCost(service,tokens,env)
}

function tokenCount(value:unknown){
  return Number.isSafeInteger(value)&&(value as number)>0?value as number:undefined
}

function usageCount(value:unknown){
  return Number.isSafeInteger(value)&&(value as number)>=0?value as number:undefined
}

export function writeModelLog(entry:{
  service:string
  operation:'check'|'reply'|'transfer'|'workflow'|'vision'
  appType?:string
  endpoint:string
  input:string
  output?:string
  durationMs:number
  tokens?:number
  inputTokens?:number
  outputTokens?:number
  cachedInputTokens?:number
  reasoningOutputTokens?:number
  status:'ok'|'blocked'|'error'
  issue?:string
  error?:string
} & ModelTrace){
  if(!target) return
  try {
    mkdirSync(dirname(target),{recursive:true})
    const inputTokens=tokenCount(entry.inputTokens), outputTokens=tokenCount(entry.outputTokens)
    const cachedRaw=usageCount(entry.cachedInputTokens), reasoningRaw=usageCount(entry.reasoningOutputTokens)
    const cachedInputTokens=cachedRaw!==undefined&&(inputTokens===undefined||cachedRaw<=inputTokens)?cachedRaw:undefined
    const reasoningOutputTokens=reasoningRaw!==undefined&&(outputTokens===undefined||reasoningRaw<=outputTokens)?reasoningRaw:undefined
    const {traceId:_traceId,taskId:_taskId,phase:_phase,...rest}=entry
    const trace=normalizeTrace(entry)
    const row={
      at:new Date().toISOString(),
      ...rest,
      ...trace,
      ...(inputTokens!==undefined?{inputTokens}:{}),
      ...(outputTokens!==undefined?{outputTokens}:{}),
      ...(cachedInputTokens!==undefined?{cachedInputTokens}:{}),
      ...(reasoningOutputTokens!==undefined?{reasoningOutputTokens}:{}),
      input:sanitizeCallText(entry.input),
      output:entry.output===undefined?undefined:sanitizeCallText(entry.output),
      error:entry.error===undefined?undefined:sanitizeCallText(entry.error),
      cost:estimateCallCost(entry.service,entry.tokens,inputTokens,outputTokens,process.env,cachedInputTokens),
      currency:'CNY'
    }
    appendFileSync(target,JSON.stringify(row)+'\n','utf8')
    trimJsonlFile(target,logMaxRows(),logMaxBytes())
  } catch(e) {
    console.warn(`调用记录写入失败：${e instanceof Error?e.message:String(e)}`)
  }
}

function logMaxRows(){
  const value=Number(process.env.OBS_LOG_MAX_ROWS)
  return Number.isFinite(value)&&value>=1?Math.trunc(value):3000
}

function logMaxBytes(){
  const value=Number(process.env.OBS_LOG_MAX_BYTES)
  return Number.isFinite(value)&&value>=1?Math.trunc(value):2_000_000
}

export function trimJsonlFile(file:string,maxRows=3000,maxBytes=2_000_000){
  try {
    if(!existsSync(file)) return 0
    if(statSync(file).size<=maxBytes) return 0
    const lines=readFileSync(file,'utf8').split(/\r?\n/).filter(line=>line.trim())
    const keep=Math.max(1,Math.trunc(maxRows))
    if(lines.length<=keep) return 0
    const kept=lines.slice(-keep)
    const tmp=`${file}.tmp-${process.pid}`
    writeFileSync(tmp,kept.join('\n')+'\n','utf8')
    renameSync(tmp,file)
    return lines.length-kept.length
  } catch {
    return 0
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
  inputTokens?:number
  outputTokens?:number
  cachedInputTokens?:number
  reasoningOutputTokens?:number
  cost:number
  currency:string
  status:string
  issue?:string
  error?:string
  traceId?:string
  taskId?:string
  phase?:string
}

export type ModelCallSummary={
  total:number
  ok:number
  blocked:number
  error:number
  tokens:number
  inputTokens:number
  outputTokens:number
  cachedInputTokens:number
  reasoningOutputTokens:number
  cost:number
  avgDurationMs:number
}

const emptySummary=():ModelCallSummary=>({total:0,ok:0,blocked:0,error:0,tokens:0,inputTokens:0,outputTokens:0,cachedInputTokens:0,reasoningOutputTokens:0,cost:0,avgDurationMs:0})

function parseRow(raw:any,seq:number){
  if(!raw||typeof raw!=='object'||Array.isArray(raw)||typeof raw.service!=='string'||typeof raw.status!=='string') return undefined
  const tokens=tokenCount(raw.tokens)
  const inputTokens=tokenCount(raw.inputTokens)
  const outputTokens=tokenCount(raw.outputTokens)
  const cachedRaw=usageCount(raw.cachedInputTokens)
  const reasoningRaw=usageCount(raw.reasoningOutputTokens)
  const cachedInputTokens=cachedRaw!==undefined&&(inputTokens===undefined||cachedRaw<=inputTokens)?cachedRaw:undefined
  const reasoningOutputTokens=reasoningRaw!==undefined&&(outputTokens===undefined||reasoningRaw<=outputTokens)?reasoningRaw:undefined
  const cost=typeof raw.cost==='number'&&Number.isFinite(raw.cost)&&raw.cost>=0?raw.cost:estimateCallCost(raw.service,tokens,inputTokens,outputTokens,process.env,cachedInputTokens)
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
  if(inputTokens!==undefined) row.inputTokens=inputTokens
  if(outputTokens!==undefined) row.outputTokens=outputTokens
  if(cachedInputTokens!==undefined) row.cachedInputTokens=cachedInputTokens
  if(reasoningOutputTokens!==undefined) row.reasoningOutputTokens=reasoningOutputTokens
  if(typeof raw.issue==='string') row.issue=raw.issue
  if(typeof raw.error==='string') row.error=sanitizeCallText(raw.error)
  const trace=normalizeTrace(raw)
  if(trace.traceId) row.traceId=trace.traceId
  if(trace.taskId) row.taskId=trace.taskId
  if(trace.phase) row.phase=trace.phase
  return row
}

function collect(path:string){
  const empty:ModelCallSummary=emptySummary()
  let content:string
  try { content=readFileSync(path,'utf8') } catch { return {rows:[],summary:empty} }
  const all:(ModelCallRow & {seq:number})[]=[]
  let seq=0
  for(const line of content.split(/\r?\n/)){
    if(!line.trim()) continue
    let raw:any
    try { raw=JSON.parse(line) } catch { continue }
    const row=parseRow(raw,seq)
    if(row){ all.push(row); seq++ }
  }
  const summary:ModelCallSummary=emptySummary()
  summary.total=all.length
  let duration=0
  for(const row of all){
    if(row.status==='ok') summary.ok++
    else if(row.status==='blocked') summary.blocked++
    else if(row.status==='error') summary.error++
    summary.tokens+=row.tokens??0
    summary.inputTokens+=row.inputTokens??0
    summary.outputTokens+=row.outputTokens??0
    summary.cachedInputTokens+=row.cachedInputTokens??0
    summary.reasoningOutputTokens+=row.reasoningOutputTokens??0
    summary.cost+=row.cost
    duration+=row.durationMs
  }
  summary.cost=Number(summary.cost.toFixed(6))
  summary.avgDurationMs=all.length?Math.round(duration/all.length):0
  return {rows:all,summary}
}

export function readModelCalls(file?:string,limit=20):{rows:ModelCallRow[],summary:ModelCallSummary}{
  const path=file??target
  if(!path) return {rows:[],summary:emptySummary()}
  const {rows:all,summary}=collect(path)
  const max=Math.min(100,Math.max(1,Number.isFinite(limit)?Math.trunc(limit):20))
  const sorted=[...all].sort((a,b)=>{
    const at=Date.parse(a.at), bt=Date.parse(b.at)
    const av=Number.isNaN(at)?0:at, bv=Number.isNaN(bt)?0:bt
    return bv-av||b.seq-a.seq
  })
  return {rows:sorted.slice(0,max).map(({seq:_,...row})=>row),summary}
}

function csvCell(value:string){
  return /[",\r\n]/.test(value)?'"'+value.replace(/"/g,'""')+'"':value
}

const MAX_EXPORTS=10
const EXPORT_NAME=/^model-calls-\d{8}-\d{6}\.csv$/

function pruneExports(dir:string,keep:string){
  let removed=0
  try {
    const names=readdirSync(dir).filter(name=>{
      if(!EXPORT_NAME.test(name)) return false
      try { return statSync(join(dir,name)).isFile() } catch { return false }
    }).sort().reverse()
    for(const name of names.slice(MAX_EXPORTS)){
      const path=join(dir,name)
      if(path===keep) continue
      try {
        rmSync(path,{force:true})
        removed++
      } catch { /* 单个旧导出删除失败不影响本次导出 */ }
    }
  } catch { /* 目录不可读时跳过清理 */ }
  return removed
}

export function exportModelCalls(file?:string,dest?:string){
  const path=file??target
  if(!path) throw Error('调用记录路径不可用，无法导出')
  const {rows}=collect(path)
  const now=new Date(), pad=(n:number)=>String(n).padStart(2,'0')
  const stamp=`${now.getFullYear()}${pad(now.getMonth()+1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`
  const out=dest??join(dirname(path),'exports',`model-calls-${stamp}.csv`)
  mkdirSync(dirname(out),{recursive:true})
  const lines=[['时间','服务','操作','应用类型','端点','状态','耗时ms','Token','输入Token','输出Token','输入缓存Token','输出推理Token','费用','币种','计费口径','输入','输出','拦截或错误原因','TraceId','TaskId','阶段'].map(csvCell).join(',')]
  for(const row of rows){
    lines.push([
      row.at,row.service,row.operation,row.appType??'',row.endpoint,row.status,String(row.durationMs),
      row.tokens===undefined?'':String(row.tokens),
      row.inputTokens===undefined?'':String(row.inputTokens),
      row.outputTokens===undefined?'':String(row.outputTokens),
      row.cachedInputTokens===undefined?'':String(row.cachedInputTokens),
      row.reasoningOutputTokens===undefined?'':String(row.reasoningOutputTokens),
      String(row.cost),row.currency,'估算（非账单）',row.input,row.output??'',row.issue??row.error??'',
      row.traceId??'',row.taskId??'',row.phase??''
    ].map(csvCell).join(','))
  }
  writeFileSync(out,'\uFEFF'+lines.join('\r\n')+'\r\n','utf8')
  const removed=dest===undefined?pruneExports(dirname(out),out):0
  return {path:out,rows:rows.length,removed}
}

export function sanitizeModelLogFile(file?:string){
  const path=file??target
  const result={rewritten:0,dropped:0,changed:0}
  if(!path) return result
  let content:string
  try { content=readFileSync(path,'utf8') } catch { return result }
  const out:string[]=[]
  for(const line of content.split(/\r?\n/)){
    if(!line.trim()) continue
    let raw:any
    try { raw=JSON.parse(line) } catch { result.dropped++; continue }
    if(!raw||typeof raw!=='object'||Array.isArray(raw)||typeof raw.service!=='string'||typeof raw.status!=='string'){ result.dropped++; continue }
    const next={...raw}
    let dirty=false
    for(const key of ['input','output','error','phase']){
      if(typeof next[key]==='string'){
        const clean=sanitizeCallText(next[key])
        if(clean!==next[key]){ next[key]=clean; dirty=true }
      }
    }
    if(dirty) result.changed++
    out.push(JSON.stringify(next))
    result.rewritten++
  }
  if(result.changed||result.dropped){
    const tmp=`${path}.tmp-${process.pid}`
    writeFileSync(tmp,out.length?out.join('\n')+'\n':'','utf8')
    renameSync(tmp,path)
  }
  return result
}

export function clearModelCalls(file?:string){
  const path=file??target
  if(!path||!existsSync(path)) return false
  rmSync(path,{force:true})
  return true
}

export type ModelGroup={
  key:string
  service:string
  operation:string
  total:number
  ok:number
  blocked:number
  error:number
  tokens:number
  cost:number
}

export type ModelMetrics={
  p95DurationMs:number
  successRate:number
  groups:ModelGroup[]
}

export type BudgetStatus={
  dailyLimit:number
  taskLimit:number
  spentDay:number
  spentTask:number
  dailyPercent:number
  taskPercent:number
  dailyExceeded:boolean
  taskExceeded:boolean
}

export function readModelMetrics(file?:string):ModelMetrics{
  const path=file??target
  if(!path) return {p95DurationMs:0,successRate:0,groups:[]}
  const {rows}=collect(path)
  if(!rows.length) return {p95DurationMs:0,successRate:0,groups:[]}
  const durations=rows.map(row=>row.durationMs).sort((a,b)=>a-b)
  const p95=durations[Math.min(durations.length-1,Math.ceil(durations.length*0.95)-1)]
  const ok=rows.filter(row=>row.status==='ok').length
  const groups=new Map<string,ModelGroup>()
  for(const row of rows){
    const key=`${row.service}/${row.operation}`
    const group=groups.get(key)??{key,service:row.service,operation:row.operation,total:0,ok:0,blocked:0,error:0,tokens:0,cost:0}
    group.total++
    if(row.status==='ok') group.ok++
    else if(row.status==='blocked') group.blocked++
    else if(row.status==='error') group.error++
    group.tokens+=row.tokens??0
    group.cost=Number((group.cost+row.cost).toFixed(6))
    groups.set(key,group)
  }
  return {
    p95DurationMs:Math.round(p95),
    successRate:Number((ok/rows.length).toFixed(4)),
    groups:[...groups.values()].sort((a,b)=>b.total-a.total||b.cost-a.cost).slice(0,5)
  }
}

function budgetLimit(env:NodeJS.ProcessEnv,key:string){
  const value=Number(env[key]?.trim())
  return Number.isFinite(value)&&value>0?value:0
}

function localDayKey(value:Date|string){
  const date=typeof value==='string'?new Date(value):value
  if(Number.isNaN(date.getTime())) return ''
  return `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`
}

export function budgetStatus(env:NodeJS.ProcessEnv=process.env,file?:string,trace:ModelTrace={}):BudgetStatus{
  const dailyLimit=budgetLimit(env,'MODEL_BUDGET_DAILY_CNY')
  const taskLimit=budgetLimit(env,'MODEL_BUDGET_TASK_CNY')
  const empty:BudgetStatus={dailyLimit,taskLimit,spentDay:0,spentTask:0,dailyPercent:0,taskPercent:0,dailyExceeded:false,taskExceeded:false}
  if(!dailyLimit&&!taskLimit) return empty
  const path=file??target
  if(!path) return empty
  const {rows}=collect(path)
  const today=localDayKey(new Date())
  const traceId=cleanTraceId(trace.traceId), taskId=cleanTraceId(trace.taskId)
  let spentDay=0, spentTask=0
  const byTrace=new Map<string,number>()
  for(const row of rows){
    if(localDayKey(row.at)!==today) continue
    spentDay+=row.cost
    const key=row.traceId||row.taskId
    if(key) byTrace.set(key,Number(((byTrace.get(key)??0)+row.cost).toFixed(6)))
    if((traceId&&row.traceId===traceId)||(taskId&&(row.taskId===taskId||row.traceId===taskId))) spentTask+=row.cost
  }
  if(!traceId&&!taskId) spentTask=Math.max(0,...byTrace.values())
  spentDay=Number(spentDay.toFixed(6))
  spentTask=Number(spentTask.toFixed(6))
  return {
    dailyLimit,
    taskLimit,
    spentDay,
    spentTask,
    dailyPercent:dailyLimit?Number(((spentDay/dailyLimit)*100).toFixed(1)):0,
    taskPercent:taskLimit?Number(((spentTask/taskLimit)*100).toFixed(1)):0,
    dailyExceeded:!!dailyLimit&&spentDay>=dailyLimit,
    taskExceeded:!!taskLimit&&spentTask>=taskLimit
  }
}

export function checkBudget(trace:ModelTrace={},env:NodeJS.ProcessEnv=process.env,file?:string){
  const status=budgetStatus(env,file,trace)
  if(status.dailyExceeded) return {ok:false,reason:`单日预算超限（已用 ¥${status.spentDay.toFixed(4)} / ¥${status.dailyLimit.toFixed(4)}）`,status}
  if(status.taskExceeded) return {ok:false,reason:`单任务预算超限（已用 ¥${status.spentTask.toFixed(4)} / ¥${status.taskLimit.toFixed(4)}）`,status}
  return {ok:true,status}
}
