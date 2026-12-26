export type WorkflowActionOp='read'|'click'|'input'|'wait'
export type WorkflowConditionOp='eq'|'ne'|'contains'|'gt'|'lt'|'truthy'|'exists'
export type WorkflowCondition={field:string;op:WorkflowConditionOp;value?:string|number|boolean}
export type WorkflowActionStep={id:string;type:'action';op:WorkflowActionOp;args?:Record<string,unknown>;saveAs?:string}
export type WorkflowConditionStep={id:string;type:'condition';condition:WorkflowCondition;then:WorkflowStep[];else?:WorkflowStep[]}
export type WorkflowLoopStep={id:string;type:'loop';times:number;while?:WorkflowCondition;body:WorkflowStep[]}
export type WorkflowModelStep={id:string;type:'model';prompt:string;saveAs?:string}
export type WorkflowParallelStep={id:string;type:'parallel';branches:WorkflowStep[][]}
export type WorkflowStep=WorkflowActionStep|WorkflowConditionStep|WorkflowLoopStep|WorkflowModelStep|WorkflowParallelStep
export type WorkflowAdapters={
  action:(op:WorkflowActionOp,args:Record<string,unknown>,variables:Record<string,unknown>)=>unknown|Promise<unknown>
  model:(prompt:string,variables:Record<string,unknown>)=>unknown|Promise<unknown>
}
export type WorkflowOptions={
  variables?:Record<string,unknown>
  control?:{checkpoint:()=>Promise<void>|void}
  log?:(message:string)=>void
  maxSteps?:number
}
export type WorkflowResult={
  status:'done'
  variables:Record<string,unknown>
  steps:number
  modelCalls:number
  logs:string[]
}

const ACTION_OPS:WorkflowActionOp[]=['read','click','input','wait']
const CONDITION_OPS:WorkflowConditionOp[]=['eq','ne','contains','gt','lt','truthy','exists']
const MAX_DEPTH=8
const MAX_PARALLEL_BRANCHES=4
const MAX_STEPS_LIMIT=5000
const VARIABLE=/^[A-Za-z_][A-Za-z0-9_]*$/

function isRecord(value:unknown):value is Record<string,unknown>{
  return typeof value==='object'&&value!==null&&!Array.isArray(value)
}

function validateCondition(input:unknown){
  if(!isRecord(input)) throw Error('条件格式无效')
  if(typeof input.field!=='string'||!VARIABLE.test(input.field)) throw Error('条件字段无效')
  if(typeof input.op!=='string'||!CONDITION_OPS.includes(input.op as WorkflowConditionOp)) throw Error(`不支持的条件判断：${String(input.op)}`)
  const op=input.op as WorkflowConditionOp
  if(op==='truthy'||op==='exists'){
    if(input.value!==undefined) throw Error('该条件不需要比较值')
    return
  }
  if(input.value===undefined) throw Error('条件缺少比较值')
  if(typeof input.value!=='string'&&typeof input.value!=='number'&&typeof input.value!=='boolean') throw Error('条件比较值格式无效')
  if((op==='gt'||op==='lt')&&(typeof input.value!=='number'||!Number.isFinite(input.value))) throw Error('大小比较需填写数字')
}

export function conditionWithOp(current:WorkflowCondition|undefined,op:WorkflowConditionOp|''):WorkflowCondition|undefined{
  if(!op) return undefined
  if(!current){
    if(op==='truthy'||op==='exists') return {field:'result',op}
    return {field:'result',op,value:op==='gt'||op==='lt'?0:''}
  }
  if(op==='truthy'||op==='exists') return {field:current.field,op}
  if(op==='gt'||op==='lt') return {field:current.field,op,value:typeof current.value==='number'&&Number.isFinite(current.value)?current.value:0}
  return {field:current.field,op,value:String(current.value??'')}
}

export function conditionValue(op:WorkflowConditionOp,value:string):string|number{
  if(op==='gt'||op==='lt'){
    const number=Number(value)
    return value.trim()!==''&&Number.isFinite(number)?number:value
  }
  return value
}

function validArea(input:unknown):input is number[]{
  return Array.isArray(input)&&input.length===4&&input.every(value=>typeof value==='number'&&Number.isFinite(value)&&value>=0&&value<=1)&&input[0]<input[2]&&input[1]<input[3]
}

function validateArea(input:unknown){
  if(!validArea(input)) throw Error('识别区域需为 x1,y1,x2,y2（0–1，x1<x2，y1<y2）')
}

export function actionArea(args:Record<string,unknown>,fallback:number[]):number[]{
  return validArea(args.area)?args.area:fallback
}

function validateSteps(input:unknown,depth:number,ids:Set<string>,inParallel=false){
  if(!Array.isArray(input)) throw Error('步骤列表必须为数组')
  if(depth>MAX_DEPTH) throw Error('流程嵌套过深')
  for(const raw of input){
    if(!isRecord(raw)) throw Error('步骤格式无效')
    if(typeof raw.id!=='string'||!raw.id.trim()) throw Error('步骤标识不能为空')
    if(ids.has(raw.id)) throw Error(`步骤标识重复：${raw.id}`)
    ids.add(raw.id)
    if(raw.type==='action'){
      if(typeof raw.op!=='string'||!ACTION_OPS.includes(raw.op as WorkflowActionOp)) throw Error(`不支持的固定操作：${String(raw.op)}`)
      if(inParallel&&(raw.op==='click'||raw.op==='input')) throw Error('并行分支只允许读取、等待、条件、循环与模型步骤，禁止点击或输入')
      if(raw.args!==undefined&&!isRecord(raw.args)) throw Error('操作参数必须为对象')
      if(isRecord(raw.args)&&raw.args.area!==undefined) validateArea(raw.args.area)
      if(raw.saveAs!==undefined&&(typeof raw.saveAs!=='string'||!VARIABLE.test(raw.saveAs))) throw Error('变量名无效')
    }else if(raw.type==='condition'){
      validateCondition(raw.condition)
      if(!Array.isArray(raw.then)) throw Error('条件成立分支必须为数组')
      validateSteps(raw.then,depth+1,ids,inParallel)
      if(raw.else!==undefined) validateSteps(raw.else,depth+1,ids,inParallel)
    }else if(raw.type==='loop'){
      if(typeof raw.times!=='number'||!Number.isInteger(raw.times)||raw.times<1||raw.times>50) throw Error('循环次数需为 1–50 的整数')
      if(raw.while!==undefined) validateCondition(raw.while)
      if(!Array.isArray(raw.body)||raw.body.length===0) throw Error('循环体不能为空')
      validateSteps(raw.body,depth+1,ids,inParallel)
    }else if(raw.type==='model'){
      if(typeof raw.prompt!=='string'||raw.prompt.trim().length===0) throw Error('模型提示词不能为空')
      if(raw.prompt.length>4000) throw Error('模型提示词过长')
      if(raw.saveAs!==undefined&&(typeof raw.saveAs!=='string'||!VARIABLE.test(raw.saveAs))) throw Error('变量名无效')
    }else if(raw.type==='parallel'){
      if(!Array.isArray(raw.branches)||raw.branches.length<2||raw.branches.length>MAX_PARALLEL_BRANCHES) throw Error('并行分支需为 2–4 个')
      for(const branch of raw.branches){
        if(!Array.isArray(branch)||branch.length===0) throw Error('并行分支不能为空')
        validateSteps(branch,depth+1,ids,true)
      }
    }else{
      throw Error(`未知步骤类型：${String(raw.type)}`)
    }
  }
}

export function validateWorkflow(input:unknown):WorkflowStep[]{
  if(!Array.isArray(input)||input.length===0) throw Error('流程为空')
  validateSteps(input,0,new Set())
  return input as WorkflowStep[]
}

function formatValue(value:unknown):string{
  if(typeof value==='string') return value
  if(typeof value==='number'||typeof value==='boolean') return String(value)
  if(value===null||value===undefined) return ''
  return JSON.stringify(value)??''
}

function interpolate(template:string,variables:Record<string,unknown>):string{
  return template.replace(/\{\{\s*([A-Za-z_][A-Za-z0-9_]*)\s*\}\}/g,(_all,name)=>formatValue(variables[name]))
}

function matches(condition:WorkflowCondition,variables:Record<string,unknown>):boolean{
  const actual=variables[condition.field]
  switch(condition.op){
    case 'eq': return actual===condition.value
    case 'ne': return actual!==condition.value
    case 'contains':
      if(typeof actual==='string') return actual.includes(String(condition.value))
      if(Array.isArray(actual)) return actual.includes(condition.value)
      return false
    case 'gt': return typeof actual==='number'&&Number.isFinite(actual)&&typeof condition.value==='number'&&actual>condition.value
    case 'lt': return typeof actual==='number'&&Number.isFinite(actual)&&typeof condition.value==='number'&&actual<condition.value
    case 'truthy': return Boolean(actual)
    default: return actual!==undefined&&actual!==null
  }
}

function messageOf(error:unknown):string{
  return error instanceof Error?error.message:String(error)
}

type RunCtx={variables:Record<string,unknown>;writes:Record<string,unknown>;modelCalls:number;logs:string[];stream:boolean}

export async function runWorkflow(steps:WorkflowStep[],adapters:WorkflowAdapters,options:WorkflowOptions={}):Promise<WorkflowResult>{
  validateWorkflow(steps)
  const maxSteps=options.maxSteps??500
  if(!Number.isInteger(maxSteps)||maxSteps<1||maxSteps>MAX_STEPS_LIMIT) throw Error(`执行步骤上限需为 1–${MAX_STEPS_LIMIT} 的整数`)
  let stepCount=0
  const root:RunCtx={variables:{...(options.variables??{})},writes:{},modelCalls:0,logs:[],stream:true}
  const emit=(ctx:RunCtx,line:string)=>{
    ctx.logs.push(line)
    if(ctx.stream) options.log?.(line)
  }
  const checkpoint=async()=>{if(options.control) await options.control.checkpoint()}
  const enter=async()=>{
    await checkpoint()
    stepCount++
    if(stepCount>maxSteps) throw Error(`执行步骤超过上限（${maxSteps}），已停止且不重复操作`)
  }
  const runSteps=async(list:WorkflowStep[],ctx:RunCtx):Promise<void>=>{
    for(const step of list){
      await enter()
      if(step.type==='action'){
        let output:unknown
        try{
          output=await adapters.action(step.op,{...(step.args??{})},{...ctx.variables})
        }catch(error){
          throw Error(`固定操作 ${step.id} 失败：${messageOf(error)}`)
        }
        if(step.saveAs){ctx.variables[step.saveAs]=output;ctx.writes[step.saveAs]=output}
        emit(ctx,`固定操作 ${step.id} · ${step.op}`)
      }else if(step.type==='condition'){
        const ok=matches(step.condition,ctx.variables)
        emit(ctx,`条件判断 ${step.id} · ${step.condition.field} ${step.condition.op}${step.condition.value===undefined?'':` ${String(step.condition.value)}`} → ${ok?'成立':'不成立'}`)
        await runSteps(ok?step.then:(step.else??[]),ctx)
      }else if(step.type==='loop'){
        for(let round=1;round<=step.times;round++){
          await checkpoint()
          if(step.while&&!matches(step.while,ctx.variables)){
            emit(ctx,`循环 ${step.id} · 条件不满足提前结束`)
            break
          }
          emit(ctx,`循环 ${step.id} · 第 ${round}/${step.times} 次`)
          await runSteps(step.body,ctx)
        }
      }else if(step.type==='parallel'){
        emit(ctx,`并行执行 ${step.id} · ${step.branches.length} 个分支`)
        const branches=step.branches.map(branch=>({branch,ctx:{variables:{...ctx.variables},writes:{},modelCalls:0,logs:[],stream:false}}))
        const results=await Promise.allSettled(branches.map(item=>runSteps(item.branch,item.ctx)))
        let firstError:unknown
        for(let index=0;index<results.length;index++){
          const result=results[index],branchCtx=branches[index].ctx
          if(result.status==='fulfilled'){
            for(const line of branchCtx.logs){
              ctx.logs.push(line)
              if(ctx.stream) options.log?.(line)
            }
            ctx.modelCalls+=branchCtx.modelCalls
            for(const [key,value] of Object.entries(branchCtx.writes)){
              ctx.variables[key]=value
              ctx.writes[key]=value
            }
          }else if(firstError===undefined) firstError=result.reason
        }
        if(firstError!==undefined) throw firstError
      }else{
        const prompt=interpolate(step.prompt,ctx.variables)
        let output:unknown
        try{
          output=await adapters.model(prompt,{...ctx.variables})
        }catch(error){
          throw Error(`模型调用 ${step.id} 失败：${messageOf(error)}`)
        }
        if(typeof output!=='string') throw Error('模型返回格式无效')
        ctx.modelCalls++
        if(step.saveAs){ctx.variables[step.saveAs]=output;ctx.writes[step.saveAs]=output}
        emit(ctx,`模型调用 ${step.id} · ${step.saveAs?`保存到 ${step.saveAs}`:'未保存变量'}`)
      }
    }
  }
  await runSteps(steps,root)
  return {status:'done',variables:root.variables,steps:stepCount,modelCalls:root.modelCalls,logs:root.logs}
}

export function demoWorkflow():WorkflowStep[]{
  return [
    {id:'read-1',type:'action',op:'read',args:{area:[.2,.22,.97,.74]},saveAs:'text'},
    {id:'check-1',type:'condition',condition:{field:'text',op:'contains',value:'快递'},then:[
      {id:'model-1',type:'model',prompt:'根据对话“{{text}}”提炼下一步建议',saveAs:'advice'}
    ],else:[
      {id:'wait-1',type:'action',op:'wait',args:{timeoutMs:1000}}
    ]},
    {id:'loop-1',type:'loop',times:2,body:[
      {id:'model-2',type:'model',prompt:'总结当前进展并给出下一步',saveAs:'summary'}
    ]}
  ]
}
