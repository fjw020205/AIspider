export const TASK_CONFIG_KEY='aispider.taskConfig.v1'

export type TaskConfig={
  target?:string
  strategy?:'auto'|'uia'|'ocr'
  goal?:string
  order?:string
  turns?:string
  timeout?:string
}

export function parseTaskConfig(raw:string|null|undefined,targets:string[]):TaskConfig{
  if(!raw) return {}
  let data:unknown
  try{data=JSON.parse(raw)}catch{return {}}
  if(!data||typeof data!=='object'||Array.isArray(data)) return {}
  const obj=data as Record<string,unknown>
  const out:TaskConfig={}
  if(typeof obj.target==='string'&&targets.includes(obj.target)) out.target=obj.target
  if(obj.strategy==='auto'||obj.strategy==='uia'||obj.strategy==='ocr') out.strategy=obj.strategy
  if(typeof obj.goal==='string') out.goal=obj.goal
  if(typeof obj.order==='string') out.order=obj.order
  if(typeof obj.turns==='string'&&/^\d+$/.test(obj.turns.trim())){
    const n=Number(obj.turns.trim())
    if(Number.isInteger(n)&&n>=1&&n<=50) out.turns=String(n)
  }
  if(typeof obj.timeout==='string'&&/^\d+$/.test(obj.timeout.trim())){
    const n=Number(obj.timeout.trim())
    if(Number.isInteger(n)&&n>=5&&n<=300) out.timeout=String(n)
  }
  return out
}
