export const RUN_LOGS_KEY='aispider.runLogs.v1'
export const LAST_FRAME_KEY='aispider.lastFrame.v1'
export const MAX_VIEW_LOGS=80
export const MAX_FRAME_IMAGE_CHARS=1_500_000
export const MAX_VIEW_ITEMS=500

export type ViewMark={role:string,x:number,y:number}
export type ViewRow={text:string,sender:string,fresh?:boolean}
export type ViewSide=''|'我方'|'客服'|'非对话'
export type ViewCandidate={x:number,y:number,side:ViewSide}
export type ViewFrame={
  time:number
  image:string
  marks:ViewMark[]
  rows:ViewRow[]
  candidates?:ViewCandidate[]
  method:string
}

const SIDES:ViewSide[]=['','我方','客服','非对话']
const isRecord=(value:unknown):value is Record<string,unknown>=>!!value&&typeof value==='object'&&!Array.isArray(value)
const finite=(value:unknown):value is number=>typeof value==='number'&&Number.isFinite(value)

function sanitizeMarks(value:unknown):ViewMark[]|undefined{
  if(!Array.isArray(value)) return undefined
  const marks:ViewMark[]=[]
  for(const item of value.slice(0,MAX_VIEW_ITEMS)){
    if(!isRecord(item)||typeof item.role!=='string'||!finite(item.x)||!finite(item.y)) return undefined
    marks.push({role:item.role,x:item.x,y:item.y})
  }
  return marks
}

function sanitizeRows(value:unknown):ViewRow[]|undefined{
  if(!Array.isArray(value)) return undefined
  const rows:ViewRow[]=[]
  for(const item of value.slice(0,MAX_VIEW_ITEMS)){
    if(!isRecord(item)||typeof item.text!=='string'||typeof item.sender!=='string') return undefined
    if(item.fresh!==undefined&&typeof item.fresh!=='boolean') return undefined
    rows.push({text:item.text,sender:item.sender,...(typeof item.fresh==='boolean'?{fresh:item.fresh}:{})})
  }
  return rows
}

function sanitizeCandidates(value:unknown):ViewCandidate[]|undefined{
  if(!Array.isArray(value)) return undefined
  const candidates:ViewCandidate[]=[]
  for(const item of value.slice(0,MAX_VIEW_ITEMS)){
    if(!isRecord(item)||!finite(item.x)||!finite(item.y)||typeof item.side!=='string'||!SIDES.includes(item.side as ViewSide)) return undefined
    candidates.push({x:item.x,y:item.y,side:item.side as ViewSide})
  }
  return candidates
}

function sanitizeFrame(target:string,value:unknown):ViewFrame|null{
  if(!target||!isRecord(value)) return null
  if(typeof value.time!=='number'||!Number.isFinite(value.time)) return null
  if(typeof value.image!=='string'||!value.image||value.image.length>MAX_FRAME_IMAGE_CHARS) return null
  if(typeof value.method!=='string') return null
  const marks=sanitizeMarks(value.marks)
  const rows=sanitizeRows(value.rows)
  if(!marks||!rows) return null
  let candidates:ViewCandidate[]|undefined
  if(value.candidates!==undefined){
    candidates=sanitizeCandidates(value.candidates)
    if(!candidates) return null
  }
  return {time:value.time,image:value.image,marks,rows,...(candidates?{candidates}:{}),method:value.method}
}

export function serializeLogs(target:string,logs:string[]):string{
  return JSON.stringify({target,logs:logs.filter(line=>typeof line==='string').slice(0,MAX_VIEW_LOGS)})
}

export function parseLogs(raw:string|null|undefined,target:string):string[]{
  if(!raw||!target) return []
  let data:unknown
  try{data=JSON.parse(raw)}catch{return []}
  if(!isRecord(data)||data.target!==target||!Array.isArray(data.logs)) return []
  return data.logs.filter((line):line is string=>typeof line==='string').slice(0,MAX_VIEW_LOGS)
}

export function serializeFrame(target:string,frame:ViewFrame|null|undefined):string|null{
  const clean=sanitizeFrame(target,frame)
  return clean?JSON.stringify({target,...clean}):null
}

export function parseFrame(raw:string|null|undefined,target:string):ViewFrame|undefined{
  if(!raw||!target) return undefined
  let data:unknown
  try{data=JSON.parse(raw)}catch{return undefined}
  if(!isRecord(data)||data.target!==target) return undefined
  return sanitizeFrame(target,data)??undefined
}
