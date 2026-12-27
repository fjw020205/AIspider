import {appendFileSync,existsSync,mkdirSync,readFileSync,renameSync,rmSync,writeFileSync} from 'node:fs'
import {dirname,join} from 'node:path'
import {budgetStatus,defaultModelLog,readModelCalls,readModelMetrics,sanitizeCallText,trimJsonlFile,type BudgetStatus,type ModelCallRow,type ModelCallSummary,type ModelGroup} from './modelLog.ts'

export type TraceStatus='ok'|'blocked'|'error'
export type TraceKind='task'|'rag'|'model'|'draft'|'vision'
export type TraceEvent={
  at:string
  traceId:string
  taskId?:string
  kind:TraceKind
  phase:string
  status:TraceStatus
  durationMs:number
  detail?:string
}
export type TraceEventInput={
  traceId:string
  taskId?:string
  kind:TraceKind
  phase:string
  status:TraceStatus
  durationMs:number
  detail?:string
}

export type ObservabilityEvent={
  at:string
  kind:TraceKind
  phase:string
  status:TraceStatus
  durationMs:number
  detail?:string
}

export type TraceView={
  traceId:string
  taskId?:string
  status:TraceStatus
  events:ObservabilityEvent[]
  tokens:number
  cost:number
  lastAt:string
}

export type ObservabilityView={
  rows:ModelCallRow[]
  summary:ModelCallSummary
  metrics:{p95DurationMs:number;successRate:number}
  groups:ModelGroup[]
  traces:TraceView[]
  events:TraceEvent[]
  budget:BudgetStatus
}

let traceTarget:string|undefined

export function defaultTraceLog(env:NodeJS.ProcessEnv=process.env){
  const custom=env.TRACE_EVENT_LOG?.trim()
  if(custom) return custom
  return join(dirname(defaultModelLog(env)),'trace-events.jsonl')
}

export function setTraceLog(file:string|undefined){
  traceTarget=file
}

function cleanId(value:unknown){
  return typeof value==='string'?value.trim().replace(/[^A-Za-z0-9_-]/g,'').slice(0,64):''
}

function cleanText(value:unknown,max=200){
  return typeof value==='string'?sanitizeCallText(value).replace(/\s+/g,' ').trim().slice(0,max):''
}

const KINDS:TraceKind[]=['task','rag','model','draft','vision']
const STATUSES:TraceStatus[]=['ok','blocked','error']
const KIND_ORDER:Record<TraceKind,number>={task:0,rag:1,model:2,vision:2,draft:3}

function parseTraceEvent(raw:any):TraceEvent|undefined{
  if(!raw||typeof raw!=='object'||Array.isArray(raw)) return undefined
  const traceId=cleanId(raw.traceId)
  if(!traceId||!KINDS.includes(raw.kind)||!STATUSES.includes(raw.status)) return undefined
  const event:TraceEvent={
    at:typeof raw.at==='string'?raw.at:'',
    traceId,
    kind:raw.kind,
    phase:cleanText(raw.phase,60)||'事件',
    status:raw.status,
    durationMs:typeof raw.durationMs==='number'&&Number.isFinite(raw.durationMs)&&raw.durationMs>=0?raw.durationMs:0
  }
  const taskId=cleanId(raw.taskId)
  if(taskId) event.taskId=taskId
  const detail=cleanText(raw.detail,300)
  if(detail) event.detail=detail
  return event
}

function maxRows(){
  const value=Number(process.env.OBS_LOG_MAX_ROWS)
  return Number.isFinite(value)&&value>=1?Math.trunc(value):3000
}

function maxBytes(){
  const value=Number(process.env.OBS_LOG_MAX_BYTES)
  return Number.isFinite(value)&&value>=1?Math.trunc(value):2_000_000
}

export function writeTraceEvent(entry:TraceEventInput){
  if(!traceTarget) return
  try {
    mkdirSync(dirname(traceTarget),{recursive:true})
    const traceId=cleanId(entry.traceId)
    if(!traceId||!KINDS.includes(entry.kind)||!STATUSES.includes(entry.status)) return
    const row:TraceEvent={
      at:new Date().toISOString(),
      traceId,
      kind:entry.kind,
      phase:cleanText(entry.phase,60)||'事件',
      status:entry.status,
      durationMs:typeof entry.durationMs==='number'&&Number.isFinite(entry.durationMs)&&entry.durationMs>=0?entry.durationMs:0
    }
    const taskId=cleanId(entry.taskId)
    if(taskId) row.taskId=taskId
    const detail=cleanText(entry.detail,300)
    if(detail) row.detail=detail
    appendFileSync(traceTarget,JSON.stringify(row)+'\n','utf8')
    trimJsonlFile(traceTarget,maxRows(),maxBytes())
  } catch(e) {
    console.warn(`链路事件写入失败：${e instanceof Error?e.message:String(e)}`)
  }
}

export function readTraceEvents(file?:string,limit=200){
  const path=file??traceTarget
  if(!path) return []
  let content:string
  try { content=readFileSync(path,'utf8') } catch { return [] }
  const events:TraceEvent[]=[]
  for(const line of content.split(/\r?\n/)){
    if(!line.trim()) continue
    let raw:any
    try { raw=JSON.parse(line) } catch { continue }
    const event=parseTraceEvent(raw)
    if(event) events.push(event)
  }
  const max=Math.min(500,Math.max(1,Number.isFinite(limit)?Math.trunc(limit):200))
  return events.sort((a,b)=>{
    const at=Date.parse(a.at), bt=Date.parse(b.at)
    const av=Number.isNaN(at)?0:at, bv=Number.isNaN(bt)?0:bt
    return bv-av||KIND_ORDER[b.kind]-KIND_ORDER[a.kind]
  }).slice(0,max)
}

export function sanitizeTraceLogFile(file?:string){
  const path=file??traceTarget
  const result={rewritten:0,dropped:0,changed:0}
  if(!path) return result
  let content:string
  try { content=readFileSync(path,'utf8') } catch { return result }
  const out:string[]=[]
  for(const line of content.split(/\r?\n/)){
    if(!line.trim()) continue
    let raw:any
    try { raw=JSON.parse(line) } catch { result.dropped++; continue }
    const event=parseTraceEvent(raw)
    if(!event){ result.dropped++; continue }
    const next=JSON.stringify(event)
    if(next!==JSON.stringify(raw)) result.changed++
    out.push(next)
    result.rewritten++
  }
  if(result.changed||result.dropped){
    const tmp=`${path}.tmp-${process.pid}`
    writeFileSync(tmp,out.length?out.join('\n')+'\n':'','utf8')
    renameSync(tmp,path)
  }
  return result
}

export function clearTraceEvents(file?:string){
  const path=file??traceTarget
  if(!path||!existsSync(path)) return false
  rmSync(path,{force:true})
  return true
}

function traceStatus(value:string):TraceStatus{
  return value==='ok'||value==='blocked'||value==='error'?value:'error'
}

export function readObservability(opts:{modelFile?:string;traceFile?:string;limit?:number}={}):ObservabilityView{
  const modelFile=opts.modelFile
  const traceFile=opts.traceFile
  const {rows,summary}=readModelCalls(modelFile,opts.limit??20)
  const metrics=readModelMetrics(modelFile)
  const events=readTraceEvents(traceFile,200)
  const allRows=readModelCalls(modelFile,100).rows
  const traceMap=new Map<string,TraceView>()
  const ensure=(traceId:string)=>{
    let trace=traceMap.get(traceId)
    if(!trace){
      trace={traceId,status:'ok',events:[],tokens:0,cost:0,lastAt:''}
      traceMap.set(traceId,trace)
    }
    return trace
  }
  for(const event of events){
    const trace=ensure(event.traceId)
    if(event.taskId&&!trace.taskId) trace.taskId=event.taskId
    trace.events.push({at:event.at,kind:event.kind,phase:event.phase,status:event.status,durationMs:event.durationMs,detail:event.detail})
  }
  for(const row of allRows){
    const traceId=row.traceId||row.taskId
    if(!traceId) continue
    const trace=ensure(traceId)
    if(row.taskId&&!trace.taskId) trace.taskId=row.taskId
    trace.events.push({
      at:row.at,
      kind:row.operation==='vision'?'vision':'model',
      phase:row.phase||`${row.service} · ${row.operation}`,
      status:traceStatus(row.status),
      durationMs:row.durationMs,
      detail:`${row.service} · ${row.operation} · ${row.tokens??0} Token · ¥${row.cost.toFixed(4)}`
    })
    trace.tokens+=row.tokens??0
    trace.cost=Number((trace.cost+row.cost).toFixed(6))
  }
  const traces=[...traceMap.values()].map(trace=>{
    trace.events.sort((a,b)=>{
      const at=Date.parse(a.at), bt=Date.parse(b.at)
      const av=Number.isNaN(at)?0:at, bv=Number.isNaN(bt)?0:bt
      return av-bv||KIND_ORDER[a.kind]-KIND_ORDER[b.kind]
    })
    const last=trace.events.at(-1)
    trace.lastAt=last?.at??''
    trace.status=trace.events.some(event=>event.status==='error')?'error'
      :trace.events.some(event=>event.status==='blocked')?'blocked':'ok'
    return trace
  }).sort((a,b)=>{
    const at=Date.parse(a.lastAt), bt=Date.parse(b.lastAt)
    const av=Number.isNaN(at)?0:at, bv=Number.isNaN(bt)?0:bt
    return bv-av
  }).slice(0,6)
  return {
    rows,
    summary,
    metrics:{p95DurationMs:metrics.p95DurationMs,successRate:metrics.successRate},
    groups:metrics.groups,
    traces,
    events:events.slice(0,30),
    budget:budgetStatus(process.env,modelFile)
  }
}
