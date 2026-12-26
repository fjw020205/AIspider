import {runWorkflow,validateWorkflow} from './workflow.ts'
import type {WorkflowActionOp,WorkflowActionStep,WorkflowResult,WorkflowStep} from './workflow.ts'

export type WorkflowRunMode='read'|'operate'
export type WorkflowRunConfig={steps:WorkflowStep[];mode:WorkflowRunMode;confirmed:boolean}
export type WorkflowRunDeps={
  read:(args:Record<string,unknown>)=>unknown|Promise<unknown>
  model:(prompt:string)=>unknown|Promise<unknown>
  act:(op:'click'|'input',args:Record<string,unknown>)=>unknown|Promise<unknown>
  beforeAct?:()=>void|Promise<void>
  sleep?:(ms:number)=>void|Promise<void>
  control?:{checkpoint:()=>void|Promise<void>}
  log?:(message:string)=>void
  maxSteps?:number
}

const CLICK_ROLES=['Text','Button','Edit','Hyperlink','ListItem','MenuItem','TabItem']
const CONTROL_CHARS=/[\x00-\x1f\x7f]/
const MAX_CLICK_TEXT=100
const MAX_INPUT_TEXT=500
const MAX_FIELD_TEXT=50
const MAX_WAIT_MS=60000
const WAIT_CHUNK_MS=250

function isRecord(value:unknown):value is Record<string,unknown>{
  return typeof value==='object'&&value!==null&&!Array.isArray(value)
}

function rejectExtraKeys(op:string,args:Record<string,unknown>,allowed:string[]){
  for(const key of Object.keys(args)){
    if(!allowed.includes(key)) throw Error(`${op}参数包含未支持字段：${key}`)
  }
}

function validateActionArgs(op:WorkflowActionOp,args:Record<string,unknown>){
  if(op==='read'){
    rejectExtraKeys('读取',args,['area'])
    if(args.area!==undefined){
      const area=args.area
      if(!Array.isArray(area)||area.length!==4||area.some(n=>typeof n!=='number'||!Number.isFinite(n)||n<0||n>1)){
        throw Error('读取 args.area 需为 4 个 0–1 之间的数字')
      }
    }
    return
  }
  if(op==='wait'){
    rejectExtraKeys('等待',args,['timeoutMs'])
    if(args.timeoutMs!==undefined){
      const ms=args.timeoutMs
      if(typeof ms!=='number'||!Number.isInteger(ms)||ms<0||ms>MAX_WAIT_MS){
        throw Error(`等待 args.timeoutMs 需为 0–${MAX_WAIT_MS} 的整数`)
      }
    }
    return
  }
  if(op==='click'){
    rejectExtraKeys('点击',args,['text','role','area'])
    const text=args.text
    if(typeof text!=='string'||!text.trim()) throw Error('点击 args.text 不能为空')
    if(CONTROL_CHARS.test(text)) throw Error('点击 args.text 不能包含控制字符')
    if(text.trim().length>MAX_CLICK_TEXT) throw Error('点击 args.text 过长')
    const role=args.role??'Text'
    if(typeof role!=='string'||!CLICK_ROLES.includes(role)) throw Error('点击 args.role 无效')
    return
  }
  if(op==='input'){
    rejectExtraKeys('输入',args,['text','field','area'])
    const text=args.text
    if(typeof text!=='string'||!text.trim()) throw Error('输入 args.text 不能为空')
    if(CONTROL_CHARS.test(text)) throw Error('输入 args.text 不能包含换行或控制字符')
    if(text.length>MAX_INPUT_TEXT) throw Error('输入 args.text 过长')
    if(args.field!==undefined){
      const field=args.field
      if(typeof field!=='string'||!field.trim()) throw Error('输入 args.field 不能为空')
      if(CONTROL_CHARS.test(field)) throw Error('输入 args.field 不能包含控制字符')
      if(field.trim().length>MAX_FIELD_TEXT) throw Error('输入 args.field 过长')
    }
    return
  }
  throw Error(`不支持的固定操作：${String(op)}`)
}

function walkActions(steps:WorkflowStep[],visit:(step:WorkflowActionStep)=>void){
  for(const step of steps){
    if(step.type==='action') visit(step)
    else if(step.type==='condition'){
      walkActions(step.then,visit)
      if(step.else) walkActions(step.else,visit)
    }else if(step.type==='loop'){
      walkActions(step.body,visit)
    }else if(step.type==='parallel'){
      for(const branch of step.branches) walkActions(branch,visit)
    }
  }
}

export function validateWorkflowRun(input:unknown):WorkflowRunConfig{
  if(!isRecord(input)) throw Error('流程运行配置无效')
  const mode=input.mode===undefined?'read':input.mode
  if(mode!=='read'&&mode!=='operate') throw Error(`未知运行模式：${String(mode)}`)
  if(mode==='operate'&&input.confirmed!==true) throw Error('操作模式需人工确认当前窗口与步骤')
  const steps=validateWorkflow(input.steps)
  walkActions(steps,step=>{
    if(mode==='read'&&(step.op==='click'||step.op==='input')) throw Error('只读模式禁止点击或输入操作')
    validateActionArgs(step.op,step.args??{})
  })
  return {steps,mode,confirmed:input.confirmed===true}
}

function normalizeActArgs(op:'click'|'input',args:Record<string,unknown>):Record<string,unknown>{
  const area=Array.isArray(args.area)?{area:[...(args.area as number[])]}:{}
  if(op==='click'){
    const role=typeof args.role==='string'?args.role:'Text'
    return {text:(args.text as string).trim(),role,...area}
  }
  return typeof args.field==='string'?{text:args.text as string,field:args.field,...area}:{text:args.text as string,...area}
}

export async function runWorkflowSession(input:unknown,deps:WorkflowRunDeps):Promise<WorkflowResult>{
  const config=validateWorkflowRun(input)
  let prepared=false
  const sleep=deps.sleep??((ms:number)=>new Promise<void>(resolve=>setTimeout(resolve,ms)))
  const wait=async(args:Record<string,unknown>)=>{
    let remaining=typeof args.timeoutMs==='number'?args.timeoutMs:1000
    while(remaining>0){
      const chunk=Math.min(WAIT_CHUNK_MS,remaining)
      await sleep(chunk)
      remaining-=chunk
      await deps.control?.checkpoint()
    }
    return true
  }
  return runWorkflow(config.steps,{
    action:async(op,args)=>{
      if(op==='read') return deps.read(args)
      if(op==='wait') return wait(args)
      if(op==='click'||op==='input'){
        if(config.mode!=='operate') throw Error('只读模式禁止点击或输入操作')
        if(config.confirmed!==true) throw Error('操作模式需人工确认当前窗口与步骤')
        if(!prepared){
          await deps.beforeAct?.()
          prepared=true
        }
        return deps.act(op,normalizeActArgs(op,args))
      }
      throw Error(`不支持的固定操作：${String(op)}`)
    },
    model:(prompt)=>deps.model(prompt)
  },{control:deps.control,log:deps.log,maxSteps:deps.maxSteps})
}
