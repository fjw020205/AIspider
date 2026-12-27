import {createApp,h,ref,shallowRef,watch} from 'vue'
import type {Frame,Target,Method} from './capture.ts'
import {preview,reviewed} from './review.ts'
import type {Snapshot} from '../src/loop.ts'
import {latestMonitor} from '../src/monitorSnapshot.ts'
import type {TaskRecord} from '../src/taskStore.ts'
import {TASK_CONFIG_KEY,parseTaskConfig} from '../src/taskConfig.ts'
import {LAST_FRAME_KEY,RUN_LOGS_KEY,parseFrame,parseLogs,serializeFrame,serializeLogs} from '../src/viewSnapshot.ts'
import type {ObservabilityView} from '../src/observability.ts'
import type {SuggestResult} from '../src/suggest.ts'
import {conditionValue,conditionWithOp,demoWorkflow,runWorkflow,validateWorkflow,type WorkflowActionOp,type WorkflowConditionOp,type WorkflowResult,type WorkflowStep} from '../src/workflow.ts'
const api=window.desk
const simulation=shallowRef<Snapshot>(), scenario=ref('normal')
const advancing=ref(false)
async function simulate(){
  const resume=state.value==='已暂停'
  const id=++generation
  frame.value=undefined
  flowResult.value=undefined
  state.value='模拟中'
  advancing.value=true
  try {
    if(!resume){
      simulation.value=undefined
      await api.simulate(target.value,scenario.value)
    }
    while(id===generation){
      advancing.value=true
      const snapshot=await api.step()
      if(id!==generation) return
      advancing.value=false
      if(!snapshot){
        state.value=simulation.value?.status.startsWith('人工')?'待人工接管':'模拟结束'
        return
      }
      simulation.value=snapshot
      log(`模拟 · ${snapshot.method} · ${snapshot.status} · 工作流 ${snapshot.calls} 次 · 0 token`)
      await delay(snapshot.draft?1500:420)
    }
  } catch {
    if(id===generation){halt('待人工接管'); log('模拟不可用')}
  }
}
const catalog=shallowRef<Awaited<ReturnType<typeof api.businesses>>>([])
const target=ref<Target>(''), strategy=ref<Method>('auto'), period=ref('0')
const flowGoal=ref(''), flowOrder=ref(''), flowTurns=ref('8'), flowTimeout=ref('60')
const flowActive=ref(false), flowPaused=ref(false)
const flowPhase=ref(''), flowSteps=ref<string[]>([]), flowRows=shallowRef<{side:string,text:string}[]>([])
const flowResult=shallowRef<{status:string,reason:string,transferAttempts:number,transferConfirmed:boolean,modelCalls:number,sent?:string[],issue?:string,guide?:string,outcome?:string,evidence?:{lastAgentReply:string,fields:{phone?:string,status?:string,branchEntry?:boolean},turns:number,sentCount:number}}|undefined>()
const outcomeLabel:Record<string,string>={completed:'已完成',partial:'部分完成',manual:'需人工',unfinished:'未完成'}
const suggestQuery=ref(''), suggestResult=shallowRef<SuggestResult|undefined>(), suggestLoading=ref(false)
async function runSuggest(){
  const query=suggestQuery.value.trim()
  if(!query){suggestResult.value={ok:false,reason:'请先输入要咨询的问题',promptVersion:'',modelUsed:false}; return}
  suggestLoading.value=true
  try{suggestResult.value=await api.suggest(query)}
  catch(error){suggestResult.value={ok:false,reason:(error instanceof Error?error.message:String(error)).split('Error: ').at(-1)!.replace(/^Error invoking remote method '[^']+':\s*/,''),promptVersion:'',modelUsed:false}}
  finally{suggestLoading.value=false}
}
const history=shallowRef<TaskRecord[]>([]), historyId=ref(''), flowChecked=ref(false), historyConfirm=ref(false)
const historyLabel:Record<string,string>={running:'运行中',done:'已完成',manual:'待人工接管',stopped:'已停止',error:'异常中断',interrupted:'异常退出 · 待核对'}
const canResume=(item?:TaskRecord)=>!!item?.checkpoint&&['interrupted','manual','stopped','error'].includes(item.status)
const selectedHistory=()=>history.value.find(item=>item.id===historyId.value)
const historyTime=(iso:string)=>new Date(iso).toLocaleString('zh-CN',{month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false})
async function refreshHistory(){
  try {
    const list=await api.history()
    history.value=list
    if(!list.some(item=>item.id===historyId.value)) historyId.value=(list.find(item=>canResume(item))??list[0])?.id??''
  } catch {/* 历史暂不可用，不阻断主流程 */}
}
const emptyObservability:ObservabilityView={
  rows:[],
  summary:{total:0,ok:0,blocked:0,error:0,tokens:0,inputTokens:0,outputTokens:0,cachedInputTokens:0,reasoningOutputTokens:0,cost:0,avgDurationMs:0},
  metrics:{p95DurationMs:0,successRate:0},
  groups:[],
  traces:[],
  events:[],
  budget:{dailyLimit:0,taskLimit:0,spentDay:0,spentTask:0,dailyPercent:0,taskPercent:0,dailyExceeded:false,taskExceeded:false}
}
const modelCalls=shallowRef<ObservabilityView>(emptyObservability)
async function refreshModelCalls(){
  try {modelCalls.value=await api.modelCalls()} catch {/* 监控暂不可用，不阻断主流程 */}
}
async function clearHistory(){
  if(!historyConfirm.value){historyConfirm.value=true; return}
  historyConfirm.value=false
  try{
    const removed=await api.historyClear()
    if(removed){
      flowResult.value=undefined
      frame.value=undefined
      logs.value=[]
      writeLocal(RUN_LOGS_KEY,null)
      writeLocal(LAST_FRAME_KEY,null)
      resetMonitor()
      if(!flowActive.value) state.value='待命'
    }
    log(removed?'历史任务已清空':'没有可清空的历史任务')
  }catch{log('清空历史任务失败')}
  flowChecked.value=false
  await refreshHistory()
}
const modelConfirm=ref<''|'sanitize'|'clear'>('')
async function exportModelLog(){
  try{
    const result=await api.modelExport()
    log(`模型调用记录已导出：${result.path}（${result.rows} 条）`)
  }catch{log('导出模型调用记录失败，请检查本机文件权限')}
}
async function sanitizeModelLog(){
  if(modelConfirm.value!=='sanitize'){modelConfirm.value='sanitize'; return}
  modelConfirm.value=''
  try{
    const result=await api.modelSanitize()
    log(`历史调用记录已脱敏清理：重写 ${result.rewritten} 条，丢弃无效 ${result.dropped} 条，变更 ${result.changed} 条`)
  }catch{log('脱敏清理历史调用记录失败')}
  void refreshModelCalls()
}
async function clearModelLog(){
  if(modelConfirm.value!=='clear'){modelConfirm.value='clear'; return}
  modelConfirm.value=''
  try{
    const removed=await api.modelClear()
    log(removed?'模型调用记录已清空':'没有可清空的调用记录')
  }catch{log('清空模型调用记录失败')}
  void refreshModelCalls()
}
const modelStatus:Record<string,string>={ok:'成功',blocked:'拦截',error:'错误'}
const modelTime=(iso:string)=>{const t=new Date(iso);return Number.isNaN(t.getTime())?'-':t.toLocaleTimeString('zh-CN',{hour12:false})}
const callSummary=(text:string,max=64)=>{const flat=String(text??'').replace(/\s+/g,' ').trim();return flat?(flat.length>max?`${flat.slice(0,max)}…`:flat):'（无输入记录）'}
function selectHistory(id:string){
  historyId.value=id
  flowChecked.value=false
}
function trackPhase(phase?:string){
  if(!phase) return
  flowPhase.value=phase
  if(flowSteps.value.at(-1)!==phase) flowSteps.value=[...flowSteps.value,phase]
}
function resetMonitor(){
  flowPhase.value=''
  flowSteps.value=[]
  flowRows.value=[]
}
function current(){return catalog.value.find(entry=>entry.id===target.value)!}
function choose(id:string){
  target.value=id
  frame.value=undefined
  simulation.value=undefined
  logs.value=[]
  strategy.value='auto'
  period.value='0'
  flowGoal.value=''
  flowOrder.value=''
  flowTurns.value='8'
  flowTimeout.value='60'
  flowActive.value=false
  flowPaused.value=false
  flowResult.value=undefined
  flowChecked.value=false
  historyConfirm.value=false
  modelConfirm.value=''
  resetMonitor()
  const entry=current()
  scenario.value='simulation' in entry&&entry.simulation?Object.keys(entry.simulation.scenarios)[0]:''
  state.value='待命'
  log(`${entry.label} · 采集画面与文字仅留在本机（不上传）`)
}
function readLocal(key:string){try{return localStorage.getItem(key)}catch{return null}}
let flushTimer:ReturnType<typeof setTimeout>|undefined
function scheduleStorageFlush(){
  if(flushTimer) return
  flushTimer=setTimeout(()=>{flushTimer=undefined; void api.flushStorage().catch(()=>{})},300)
}
function writeLocal(key:string,value:string|null){
  try{ if(value===null) localStorage.removeItem(key); else localStorage.setItem(key,value)}catch{return}
  scheduleStorageFlush()
}
function saveTaskConfig(){
  writeLocal(TASK_CONFIG_KEY,JSON.stringify({
    target:target.value,strategy:strategy.value,goal:flowGoal.value,order:flowOrder.value,turns:flowTurns.value,timeout:flowTimeout.value
  }))
}
function restoreTaskConfig(list:Awaited<ReturnType<typeof api.businesses>>){
  let raw:string|null=null
  try{raw=localStorage.getItem(TASK_CONFIG_KEY)}catch{}
  const savedLogs=readLocal(RUN_LOGS_KEY), savedFrame=readLocal(LAST_FRAME_KEY)
  const saved=parseTaskConfig(raw,list.map(entry=>entry.id))
  choose(saved.target??(list.find(entry=>entry.id==='zhongtong')??list[0]).id)
  if(saved.strategy) strategy.value=saved.strategy
  if(saved.goal!==undefined) flowGoal.value=saved.goal
  if(saved.order!==undefined) flowOrder.value=saved.order
  if(saved.turns!==undefined) flowTurns.value=saved.turns
  if(saved.timeout!==undefined) flowTimeout.value=saved.timeout
  restoreView(savedLogs,savedFrame)
  void restoreMonitor()
}
function restoreView(rawLogs:string|null,rawFrame:string|null){
  const restoredLogs=parseLogs(rawLogs,target.value)
  if(restoredLogs.length) logs.value=restoredLogs
  const restoredFrame=parseFrame(rawFrame,target.value)
  if(restoredFrame) frame.value=restoredFrame as Frame
}
watch([target,strategy,flowGoal,flowOrder,flowTurns,flowTimeout],saveTaskConfig)
async function restoreMonitor(){
  try{
    const snapshot=latestMonitor(await api.history(),target.value)
    if(!snapshot) return
    flowPhase.value=snapshot.phase
    flowSteps.value=snapshot.steps
    flowRows.value=snapshot.rows
    flowResult.value=snapshot.result
    if(snapshot.result) state.value=snapshot.state
    log('已从本机历史恢复上次监控与结果')
  }catch{/* 历史不可用时不恢复监控，不阻断主流程 */}
}
const state=ref('待命'), frame=shallowRef<Frame>(), models=ref<Record<string,boolean>>({})
const checking=ref(''), checks=ref<Record<string,string>>({})
async function check(name:string){
  checking.value=name
  try {checks.value[name]=await api.check(name)}
  catch {checks.value[name]='检测不可用'}
  finally {checking.value=''}
  log(`${name} · ${checks.value[name]}`)
  void refreshModelCalls()
}
const logs=ref<string[]>([]), markers=ref(true), speed=ref('2'), curve=ref('ease-in-out')
const clock=(n:number)=>new Date(n).toLocaleTimeString('zh-CN',{hour12:false})
function log(text:string){logs.value=[clock(Date.now())+'   '+text,...logs.value].slice(0,80)}
watch([target,logs],()=>writeLocal(RUN_LOGS_KEY,serializeLogs(target.value,logs.value)))
watch([target,frame],()=>writeLocal(LAST_FRAME_KEY,serializeFrame(target.value,frame.value)))
let generation=0
function halt(reason:string){
  generation++
  state.value=reason
  const offline=advancing.value||!!simulation.value
  advancing.value=false
  if(!offline){
    const id=generation, name=target.value
    void api.stop(name).catch(()=>false).then(ok=>{
      if(!ok && generation===id && target.value===name) log('系统未允许自动回台，请从任务栏切回工作台')
    })
  }
  else if(reason!=='已暂停') void api.cancelSimulation()
  if(simulation.value && reason!=='已暂停') simulation.value={...simulation.value,status:reason,draft:undefined}
  log(reason)
}
const delay=(ms:number)=>new Promise(resolve=>setTimeout(resolve,ms))
async function clearLogin(){
  try {const removed=await api.clearLogin(target.value); log(removed?'本地登录态快照已清除，下次冷启动需重新登录':'本地登录态快照不存在，无需清除')}
  catch {log('清除登录态快照失败，请检查本机文件权限')}
}
function inputField(label:string,value:{value:string},placeholder:string,disabled=false){
  return h('label',[label,h('input',{type:'text',value:value.value,placeholder,disabled,onInput:(e:Event)=>{value.value=(e.target as HTMLInputElement).value}})])
}
type WorkflowStepType=WorkflowStep['type']
const workflowOpen=ref(false), workflowTemplate=ref('demo'), workflowType=ref<WorkflowStepType>('action')
const workflowSteps=shallowRef<WorkflowStep[]>(demoWorkflow())
const workflowResult=shallowRef<WorkflowResult|undefined>(), workflowError=ref(''), workflowRunning=ref(false)
const workflowMode=ref<'read'|'operate'>('read'), workflowConfirmed=ref(false)
const workflowLiveLogs=shallowRef<string[]>([]), workflowLiveResult=shallowRef<WorkflowResult|undefined>(), workflowLiveError=ref('')
const workflowSaved=shallowRef<{name:string,updatedAt:string}[]>([]), workflowName=ref(''), workflowSelected=ref('')
let workflowSeq=0, workflowRunSeq=0
const workflowTypeLabel:Record<WorkflowStepType,string>={action:'固定操作',condition:'条件判断',loop:'循环',model:'模型调用',parallel:'并行执行'}
function nextWorkflowId(type:WorkflowStepType){workflowSeq++;return `wf-${type}-${workflowSeq}`}
function newWorkflowStep(type:WorkflowStepType):WorkflowStep{
  const id=nextWorkflowId(type)
  if(type==='action') return {id,type,op:'read',args:{},saveAs:'result'}
  if(type==='condition') return {id,type,condition:{field:'text',op:'contains',value:'快递'},then:[],else:[]}
  if(type==='loop') return {id,type,times:2,body:[{id:nextWorkflowId('action'),type:'action',op:'wait',args:{timeoutMs:1000}}]}
  if(type==='parallel') return {id,type,branches:[
    [{id:nextWorkflowId('action'),type:'action',op:'wait',args:{timeoutMs:1000}}],
    [{id:nextWorkflowId('action'),type:'action',op:'wait',args:{timeoutMs:1000}}]
  ]}
  return {id,type,prompt:'请总结当前进展',saveAs:'summary'}
}
function workflowChildren(step:WorkflowStep):WorkflowStep[][]{
  if(step.type==='condition') return step.else?[step.then,step.else]:[step.then]
  if(step.type==='loop') return [step.body]
  if(step.type==='parallel') return step.branches
  return []
}
function findWorkflowStep(list:WorkflowStep[],id:string):WorkflowStep|undefined{
  for(const step of list){
    if(step.id===id) return step
    for(const children of workflowChildren(step)){const found=findWorkflowStep(children,id);if(found) return found}
  }
}
function editWorkflow(mutator:(steps:WorkflowStep[])=>void){
  const draft=structuredClone(workflowSteps.value) as WorkflowStep[]
  mutator(draft)
  workflowSteps.value=draft
  workflowResult.value=undefined
  workflowError.value=''
}
function patchWorkflowStep(id:string,mutator:(step:WorkflowStep)=>void){
  editWorkflow(steps=>{const step=findWorkflowStep(steps,id);if(step) mutator(step)})
}
function removeWorkflowStep(list:WorkflowStep[],id:string):boolean{
  const index=list.findIndex(step=>step.id===id)
  if(index>=0){list.splice(index,1);return true}
  for(const step of list){for(const children of workflowChildren(step)){if(removeWorkflowStep(children,id)) return true}}
  return false
}
function moveWorkflowStep(list:WorkflowStep[],id:string,delta:number):boolean{
  const index=list.findIndex(step=>step.id===id)
  if(index>=0){
    const target=index+delta
    if(target>=0&&target<list.length){const [item]=list.splice(index,1);list.splice(target,0,item)}
    return true
  }
  for(const step of list){for(const children of workflowChildren(step)){if(moveWorkflowStep(children,id,delta)) return true}}
  return false
}
function appendWorkflowStep(list:WorkflowStep[],containerId:string,slot:string,created:WorkflowStep):boolean{
  for(const step of list){
    if(step.id===containerId){
      if(step.type==='condition'&&(slot==='then'||slot==='else')){
        if(slot==='then') step.then.push(created)
        else{if(!step.else) step.else=[];step.else.push(created)}
        return true
      }
      if(step.type==='loop'&&slot==='body'){step.body.push(created);return true}
      if(step.type==='parallel'&&slot.startsWith('branch-')){
        const index=Number(slot.slice(7))
        if(Number.isInteger(index)&&index>=0&&index<step.branches.length){step.branches[index].push(created);return true}
      }
    }
    for(const children of workflowChildren(step)){if(appendWorkflowStep(children,containerId,slot,created)) return true}
  }
  return false
}
function addWorkflowStep(containerId?:string,slot?:string){
  const created=newWorkflowStep(workflowType.value)
  editWorkflow(steps=>{if(containerId&&slot) appendWorkflowStep(steps,containerId,slot,created);else steps.push(created)})
}
function chooseWorkflowTemplate(name:string){
  workflowTemplate.value=name
  workflowSteps.value=name==='demo'?demoWorkflow():[]
  workflowResult.value=undefined
  workflowError.value=''
}
async function runOfflineWorkflow(){
  if(workflowRunning.value) return
  workflowRunning.value=true
  workflowResult.value=undefined
  workflowError.value=''
  try {
    validateWorkflow(workflowSteps.value)
    const result=await runWorkflow(workflowSteps.value,{
      action:async(op)=>op==='read'?'客服：请问我的快递到哪里了？':true,
      model:async(prompt)=>prompt.includes('提炼')?'建议核对单号并回复':'已总结'
    })
    workflowResult.value=result
  } catch(e){
    workflowError.value=String(e).split('Error: ').at(-1)!.slice(0,180)
  } finally {
    workflowRunning.value=false
  }
}
function workflowErrorText(e:unknown){
  const text=typeof e==='string'?e:e instanceof Error?e.message:String(e)
  return text.split('Error: ').at(-1)!.trim().slice(0,180)
}
function workflowLog(text:string){
  workflowLiveLogs.value=[...workflowLiveLogs.value,`${clock(Date.now())}   ${text}`].slice(-80)
}
async function refreshWorkflows(){
  try {
    const list=await api.workflowList()
    workflowSaved.value=list
    if(!list.some(item=>item.name===workflowSelected.value)) workflowSelected.value=list[0]?.name??''
  } catch(e){workflowLiveError.value=workflowErrorText(e)}
}
async function saveWorkflow(){
  if(workflowRunning.value) return
  const name=workflowName.value.trim()
  if(!name){workflowLiveError.value='流程名称需为 1–40 个字符'; return}
  try {
    const result=await api.workflowSave(name,structuredClone(workflowSteps.value) as WorkflowStep[])
    workflowSaved.value=result.list
    workflowSelected.value=result.saved.name
    workflowName.value=result.saved.name
    workflowLiveError.value=''
    workflowLog(`已保存流程 · ${result.saved.name}`)
  } catch(e){workflowLiveError.value=workflowErrorText(e)}
}
async function loadWorkflow(){
  if(workflowRunning.value||!workflowSelected.value) return
  try {
    const saved=await api.workflowLoad(workflowSelected.value)
    workflowSteps.value=structuredClone(saved.steps) as WorkflowStep[]
    workflowName.value=saved.name
    workflowResult.value=undefined
    workflowError.value=''
    workflowLiveResult.value=undefined
    workflowLiveError.value=''
    workflowLog(`已加载流程 · ${saved.name} · ${saved.steps.length} 步`)
  } catch(e){workflowLiveError.value=workflowErrorText(e)}
}
async function deleteWorkflow(){
  if(workflowRunning.value||!workflowSelected.value) return
  const name=workflowSelected.value
  try {
    workflowSaved.value=await api.workflowDelete(name)
    workflowSelected.value=workflowSaved.value[0]?.name??''
    workflowLog(`已删除流程 · ${name}`)
  } catch(e){workflowLiveError.value=workflowErrorText(e)}
}
async function runRealWorkflow(){
  if(workflowRunning.value) return
  workflowLiveResult.value=undefined
  workflowLiveError.value=''
  try {validateWorkflow(workflowSteps.value)} catch(e){workflowLiveError.value=workflowErrorText(e); return}
  const mode=workflowMode.value
  const confirmed=mode==='operate'&&workflowConfirmed.value
  if(mode==='operate'&&!confirmed){workflowLiveError.value='操作模式需人工确认当前窗口与步骤'; return}
  const seq=++workflowRunSeq
  workflowRunning.value=true
  workflowLiveLogs.value=[]
  workflowLog(`启动${mode==='read'?'只读':'操作'}流程 · ${target.value} · ${strategy.value}`)
  for(let i=current().countdown??0;i;i--){
    workflowLog(`${i} 秒后真实运行 · 请切至目标窗口`)
    await delay(1000)
    if(seq!==workflowRunSeq) return
  }
  try {
    const started=await api.workflowRun(target.value,strategy.value,{steps:structuredClone(workflowSteps.value) as WorkflowStep[],mode,confirmed})
    if(!started){workflowRunning.value=false; workflowLiveError.value='流程编排未启动'}
  } catch(e){
    workflowRunning.value=false
    workflowLiveError.value=workflowErrorText(e)
    workflowLog(`启动失败：${workflowLiveError.value}`)
  }
}
async function stopWorkflow(){
  workflowRunSeq++
  try {await api.stop(target.value)}
  catch(e){workflowLiveError.value=workflowErrorText(e)}
  workflowRunning.value=false
}
function workflowField(label:string,value:string,update:(value:string)=>void,type='text',disabled=workflowRunning.value){
  return h('label',{class:'wf-field'},[label,h('input',{type,value,disabled,onInput:(e:Event)=>update((e.target as HTMLInputElement).value)})])
}
function workflowAreaField(args:Record<string,unknown>,setArg:(key:string,value:unknown)=>void){
  const area=args.area
  const areaText=Array.isArray(area)&&area.length===4?area.join(','):typeof area==='string'?area:''
  return workflowField('识别区域（x1,y1,x2,y2，可选，留空用默认）',areaText,value=>{
    const trimmed=value.trim()
    if(!trimmed){setArg('area',undefined);return}
    const parts=trimmed.split(/[,，\s]+/).filter(Boolean).map(Number)
    if(parts.length===4&&parts.every(n=>Number.isFinite(n)&&n>=0&&n<=1)&&parts[0]<parts[2]&&parts[1]<parts[3]) setArg('area',parts)
    else setArg('area',value)
  })
}
function renderWorkflowStep(step:WorkflowStep):any{
  const controls=h('div',{class:'wf-actions'},[
    button('上移',()=>editWorkflow(steps=>{moveWorkflowStep(steps,step.id,-1)}),false),
    button('下移',()=>editWorkflow(steps=>{moveWorkflowStep(steps,step.id,1)}),false),
    button('删除',()=>editWorkflow(steps=>{removeWorkflowStep(steps,step.id)}),false)
  ])
  const children:any[]=[]
  if(step.type==='action'){
    const args=step.args??{}
    const defaults:Record<WorkflowActionOp,Record<string,unknown>>={read:{},click:{text:'',role:'Text'},input:{text:''},wait:{timeoutMs:1000}}
    const setArg=(key:string,value:unknown)=>patchWorkflowStep(step.id,item=>{
      if(item.type!=='action') return
      const next={...(item.args??{})}
      if(value===undefined) delete next[key]
      else next[key]=value
      item.args=next
    })
    children.push(select('操作',step.op,{read:'读取',click:'点击',input:'输入',wait:'等待'},v=>patchWorkflowStep(step.id,item=>{
      if(item.type!=='action') return
      item.op=v as WorkflowActionOp
      item.args=structuredClone(defaults[item.op])
    }),workflowRunning.value))
    children.push(workflowField('保存变量',step.saveAs??'',value=>patchWorkflowStep(step.id,item=>{if(item.type==='action') item.saveAs=value.trim()||undefined})))
    if(step.op==='read') children.push(workflowAreaField(args,setArg))
    if(step.op==='click'){
      children.push(h('div',{class:'wf-row'},[
        workflowField('目标文字',typeof args.text==='string'?args.text:'',value=>setArg('text',value)),
        select('控件角色',typeof args.role==='string'?args.role:'Text',{Text:'文本',Button:'按钮',Edit:'输入框',Hyperlink:'链接',ListItem:'列表项',MenuItem:'菜单项',TabItem:'标签页'},value=>setArg('role',value),workflowRunning.value)
      ]))
      children.push(workflowAreaField(args,setArg))
    }else if(step.op==='input'){
      children.push(h('div',{class:'wf-row'},[
        workflowField('输入内容',typeof args.text==='string'?args.text:'',value=>setArg('text',value)),
        workflowField('输入框标识文字（可选）',typeof args.field==='string'?args.field:'',value=>setArg('field',value.trim()?value:undefined))
      ]))
      children.push(workflowAreaField(args,setArg))
    }else if(step.op==='wait'){
      children.push(workflowField('等待毫秒（0–60000）',String(typeof args.timeoutMs==='number'?args.timeoutMs:1000),value=>{
        const number=Number(value)
        setArg('timeoutMs',value.trim()!==''&&Number.isFinite(number)?number:value)
      },'number'))
    }
  }else if(step.type==='model'){
    children.push(workflowField('提示词',step.prompt,value=>patchWorkflowStep(step.id,item=>{if(item.type==='model') item.prompt=value})))
    children.push(workflowField('保存变量',step.saveAs??'',value=>patchWorkflowStep(step.id,item=>{if(item.type==='model') item.saveAs=value.trim()||undefined})))
  }else if(step.type==='condition'){
    const cond=step.condition, needsValue=cond.op!=='truthy'&&cond.op!=='exists'
    children.push(h('div',{class:'wf-row'},[
      workflowField('字段',cond.field,value=>patchWorkflowStep(step.id,item=>{if(item.type==='condition') item.condition.field=value})),
      select('判断',cond.op,{eq:'等于',ne:'不等于',contains:'包含',gt:'大于',lt:'小于',truthy:'为真',exists:'存在'},value=>patchWorkflowStep(step.id,item=>{
        if(item.type!=='condition') return
        item.condition=conditionWithOp(item.condition,value as WorkflowConditionOp)!
      })),
      ...(needsValue?[workflowField('比较值',String(cond.value??''),value=>patchWorkflowStep(step.id,item=>{
        if(item.type!=='condition') return
        item.condition.value=conditionValue(item.condition.op,value)
      }))]:[])
    ]))
    children.push(h('div',{class:'wf-branch'},[
      h('div',{class:'wf-branch-title'},[h('small','成立分支'),button('+ 添加成立步骤',()=>addWorkflowStep(step.id,'then'),workflowRunning.value)]),
      ...(step.then.length?step.then.map(item=>renderWorkflowStep(item)):[h('small','暂无步骤')])
    ]))
    children.push(h('div',{class:'wf-branch'},[
      h('div',{class:'wf-branch-title'},[h('small','否则分支'),button('+ 添加否则步骤',()=>addWorkflowStep(step.id,'else'),workflowRunning.value)]),
      ...((step.else??[]).length?(step.else??[]).map(item=>renderWorkflowStep(item)):[h('small','暂无步骤')])
    ]))
  }else if(step.type==='parallel'){
    children.push(h('div',{class:'wf-row'},[
      h('small','并行分支（仅允许读取/等待/模型/条件/循环，禁止点击/输入；变量按分支顺序合并）')
    ]))
    step.branches.forEach((branch,index)=>{
      children.push(h('div',{class:'wf-branch'},[
        h('div',{class:'wf-branch-title'},[
          h('small',`并行分支 ${index+1}`),
          button(`+ 添加分支${index+1}步骤`,()=>addWorkflowStep(step.id,`branch-${index}`),workflowRunning.value),
          ...(index===0?[button('+ 添加并行分支',()=>patchWorkflowStep(step.id,item=>{if(item.type==='parallel'&&item.branches.length<4) item.branches.push([])}),workflowRunning.value||step.branches.length>=4)]:[]),
          ...(step.branches.length>2?[button('删除分支',()=>patchWorkflowStep(step.id,item=>{if(item.type==='parallel'&&item.branches.length>2) item.branches.splice(index,1)}),workflowRunning.value)]:[])
        ]),
        ...(branch.length?branch.map(item=>renderWorkflowStep(item)):[h('small','暂无步骤')])
      ]))
    })
  }else{
    const whileCond=step.while, needsValue=!!whileCond&&whileCond.op!=='truthy'&&whileCond.op!=='exists'
    children.push(h('div',{class:'wf-row'},[
      workflowField('循环次数（1–50）',String(step.times),value=>patchWorkflowStep(step.id,item=>{if(item.type==='loop') item.times=Number(value)}),'number'),
      select('循环条件（可选）',whileCond?.op??'',{'':'不设置（仅按次数）',eq:'等于',ne:'不等于',contains:'包含',gt:'大于',lt:'小于',truthy:'为真',exists:'存在'},value=>patchWorkflowStep(step.id,item=>{
        if(item.type!=='loop') return
        const next=conditionWithOp(item.while,value as WorkflowConditionOp|'')
        if(next) item.while=next
        else delete item.while
      }),workflowRunning.value)
    ]))
    if(whileCond) children.push(h('div',{class:'wf-row'},[
      workflowField('条件字段',whileCond.field,value=>patchWorkflowStep(step.id,item=>{if(item.type==='loop'&&item.while) item.while.field=value})),
      ...(needsValue?[workflowField('比较值',String(whileCond.value??''),value=>patchWorkflowStep(step.id,item=>{if(item.type==='loop'&&item.while) item.while.value=conditionValue(item.while.op,value)}))]:[])
    ]))
    children.push(h('div',{class:'wf-branch'},[
      h('div',{class:'wf-branch-title'},[h('small','循环体'),button('+ 添加循环步骤',()=>addWorkflowStep(step.id,'body'),workflowRunning.value)]),
      ...(step.body.length?step.body.map(item=>renderWorkflowStep(item)):[h('small','暂无步骤')])
    ]))
  }
  return h('div',{key:step.id,class:'wf-step'},[
    h('div',{class:'wf-head'},[h('b',workflowTypeLabel[step.type]),h('small',step.id),controls]),
    ...children
  ])
}
async function launchFlow(resume?:TaskRecord){
  const goal=flowGoal.value.trim(), profile=current().flow
  const maxTurns=Number(flowTurns.value), seconds=Number(flowTimeout.value)
  if(!goal){log(`请先填写${profile?.goalLabel??'任务目标'}`); return}
  if(!Number.isInteger(maxTurns)||maxTurns<1||maxTurns>50){log('最大轮次需为 1–50'); return}
  if(!Number.isFinite(seconds)||seconds<5||seconds>300){log('回复超时需为 5–300 秒'); return}
  if(resume&&!flowChecked.value){log(profile?.confirmError??'请先核对当前页面与对话，再继续历史任务'); return}
  flowChecked.value=false
  const id=++generation
  frame.value=undefined
  simulation.value=undefined
  flowResult.value=undefined
  logs.value=[]
  flowActive.value=true
  flowPaused.value=false
  resetMonitor()
  trackPhase('启动')
  state.value='流程启动中'
  log(`${resume?'继续历史任务':'启动自动流程'} · 目标：${goal}`)
  try {
    await api.flowStart(target.value,{goal,order:flowOrder.value.trim(),method:strategy.value,maxTurns,timeoutMs:Math.round(seconds*1000),resumeFrom:resume?.id,confirmed:!!resume})
    if(id===generation && flowActive.value && state.value==='流程启动中') state.value='流程运行中'
  } catch(e){
    if(id!==generation) return
    flowActive.value=false
    flowPaused.value=false
    state.value='流程失败'
    log(String(e).split('Error: ').at(-1)!.slice(0,150))
    void refreshHistory()
  }
}
async function startFlow(){await launchFlow()}
async function resumeFlow(){
  const record=selectedHistory()
  if(!record) return
  if(!canResume(record)){log('该历史任务无可用断点，无法继续'); return}
  flowGoal.value=record.config.goal
  flowOrder.value=record.config.order??''
  flowTurns.value=String(record.config.maxTurns)
  flowTimeout.value=String(Math.round(record.config.timeoutMs/1000))
  strategy.value=record.config.method
  await launchFlow(record)
}
async function toggleFlow(){
  if(!flowActive.value) return
  const pause=!flowPaused.value
  try {
    await api.flowControl(target.value,pause?'pause':'resume')
    flowPaused.value=pause
    state.value=pause?'流程已暂停':'流程运行中'
    log(pause?'流程已暂停':'流程已继续')
  } catch(e){
    log(String(e).split('Error: ').at(-1)!.slice(0,150))
  }
}
async function stopFlow(){
  try {
    await api.flowControl(target.value,'stop')
    flowPaused.value=false
    if(flowActive.value) state.value='停止中'
  } catch(e){
    flowActive.value=false
    flowPaused.value=false
    state.value='已停止'
    log(String(e).split('Error: ').at(-1)!.slice(0,150))
  }
}
async function takeoverFlow(){
  try {
    await api.flowControl(target.value,'takeover')
    flowPaused.value=false
    state.value='待人工接管'
    log('已切换人工接管，自动流程将停止发送')
  } catch(e){
    log(String(e).split('Error: ').at(-1)!.slice(0,150))
  }
}
async function start(){
  simulation.value=undefined
  flowResult.value=undefined
  const id=++generation
  frame.value=undefined
  const entry=current()
  log(entry.hint)
  for(let i=entry.countdown??0;i;i--){
    state.value=`${i} 秒后读取 · 请切至目标`
    await delay(1000)
    if(id!==generation) return
  }
  try {
    let first=true
    do {
      state.value='读取中'
      const result=await (first?api.start(target.value,strategy.value):api.next())
      if(id!==generation) return
      first=false
      frame.value=result
      log(`${result.method} · ${result.rows.length} 条结果`)
      if(period.value==='0') return halt('已完成')
      state.value='定时采集中'
      await delay(Number(period.value)*1000)
    } while(id===generation)
  } catch(e){
    if(id!==generation) return
    halt('采集失败')
    log(String(e).split('Error: ').at(-1)!.slice(0,150))
  }
}
function button(text:string,onClick:()=>void,disabled=false,cls=''){
  return h('button',{onClick,disabled,class:cls},text)
}
function select(label:string,value:string,choices:Record<string,string>,update:(v:any)=>void,disabled=false){
  return h('label',[label,h('select',{value,disabled,onChange:(e:Event)=>update((e.target as HTMLSelectElement).value)},Object.entries(choices).map(([key,text])=>h('option',{value:key},text)))])
}
createApp({setup(){
  api.onStage(message=>{if(state.value==='读取中') log(message)})
  api.onFlow(event=>{
    if(event.kind==='log'){log(event.message); return}
    if(event.kind==='progress'){
      trackPhase(event.phase)
      if(event.rows) flowRows.value=event.rows
      return
    }
    flowActive.value=false
    flowPaused.value=false
    if(event.kind==='result'){
      trackPhase(event.phase)
      flowResult.value=event
      state.value=event.control==='stopped'?'已停止':event.control==='manual'||event.status==='manual'?'待人工接管':'流程完成'
      log(`流程结束：${event.status} · ${event.reason}（转人工请求 ${event.transferAttempts} 次${event.transferConfirmed?'，已确认接入':'，未确认接入'}，模型调用 ${event.modelCalls} 次）`)
    } else {
      const takeover=event.control==='stopped'?false:event.control==='manual'||event.status==='manual'||!!event.issue
      flowResult.value={status:event.control==='stopped'?'stopped':takeover?'manual':'error',reason:event.message,transferAttempts:0,transferConfirmed:false,modelCalls:0,issue:event.issue,guide:event.guide}
      state.value=event.control==='stopped'?'已停止':takeover?'待人工接管':'流程失败'
      log(event.issue?`异常安全暂停：${event.issue} · ${event.message}${event.guide?` · 建议：${event.guide}`:''}`:`流程中断：${event.message}`)
    }
    void refreshHistory()
    void refreshModelCalls()
  })
  api.onWorkflow(event=>{
    if(event.kind==='log'){workflowLog(event.message); return}
    workflowRunning.value=false
    workflowConfirmed.value=false
    if(event.kind==='result'){
      workflowLiveResult.value=event.result
      workflowLog(`完成 · 步骤 ${event.result.steps} · 模型调用 ${event.result.modelCalls} 次`)
    }else if(event.control==='stopped'){
      workflowLog('流程已停止')
    }else{
      workflowLiveError.value=event.message
      workflowLog(`失败：${event.message}`)
    }
    void refreshModelCalls()
  })
  api.status().then(v=>models.value=v)
  void refreshHistory()
  void refreshModelCalls()
  void refreshWorkflows()
  api.businesses().then(list=>{
    catalog.value=list
    if(list.length) restoreTaskConfig(list)
    else state.value='暂无可用业务'
  }).catch(()=>state.value='业务加载失败')
  return ()=>{
    if(!target.value) return h('main',state.value==='待命'?'正在加载业务':state.value)
    const entry=current(), offline='simulation' in entry?entry.simulation:null
    const [left,top,right,bottom]=entry.area.map(n=>Math.round(n*100))
    const f=frame.value, paused=state.value==='已暂停'
    const sim=simulation.value
    const active=!['待命','已完成','已停止','采集失败','模拟结束','流程完成','流程失败','流程异常','待人工接管'].includes(state.value)
    const flowRunning=flowActive.value
    const showMonitor=entry.flow&&!sim&&(flowRunning||!!flowResult.value||!f)
    const methodLabel={auto:'自动 · UIA 优先 OCR 兜底',uia:'UIA 控件识别',ocr:'本地 OCR'}[strategy.value]
    const busy=active||flowRunning
    const canPauseFlow=flowRunning&&(state.value==='流程启动中'||state.value==='流程运行中'||state.value==='流程已暂停')
    const histList=history.value, hist=selectedHistory()
    const mc=modelCalls.value, mcSummary=mc.summary, metrics=mc.metrics, budget=mc.budget
    const shortId=(id:string)=>id.length>12?`…${id.slice(-10)}`:id
    const budgetOver=budget.dailyExceeded||budget.taskExceeded
    return [h('aside',[
      h('div',{class:'brand'},[h('strong','AIspider'),h('small','本地采集工作台')]),
      h('h4','业务配置'),
      h('div',{class:'side-fields'},[
        select('选择业务',target.value,Object.fromEntries(catalog.value.map(({id,label})=>[id,label])),choose,busy||!!checking.value),
        offline?select('离线模拟场景',scenario.value,offline.scenarios,v=>scenario.value=v,busy):null,
        select('识别策略',strategy.value,{auto:'UIA 优先 · OCR 兜底',uia:'仅 UIA',ocr:'仅本地 OCR'},v=>strategy.value=v,busy),
        select('读取频率',period.value,{'0':'单次读取','3':'每轮后等待 3 秒','10':'每轮后等待 10 秒','30':'每轮后等待 30 秒'},v=>period.value=v,busy)
      ]),
      ...(entry.flow?[
        h('h4','自动流程'),
        h('div',{class:'side-fields'},[
          inputField(entry.flow.goalLabel??'任务目标',flowGoal,entry.flow.goalPlaceholder??'请输入任务目标',busy||!!checking.value),
          ...(entry.flow.order===true?[inputField(entry.flow.orderLabel??'单号（可选）',flowOrder,entry.flow.orderPlaceholder??'按需填写',busy||!!checking.value)]:[]),
          inputField('最大轮次',flowTurns,'1–50',busy||!!checking.value),
          inputField('回复超时（秒）',flowTimeout,'5–300',busy||!!checking.value)
        ]),
        button('开始流程',startFlow,busy||!!checking.value,'primary'),
        h('h4','历史任务与断点恢复'),
        histList.length?select('历史任务',historyId.value,Object.fromEntries(histList.map(item=>[item.id,`${historyTime(item.startedAt)} · ${historyLabel[item.status]??item.status} · ${item.config.goal.slice(0,14)}`])),selectHistory,busy||!!checking.value):h('small','暂无历史任务'),
        h('div',{class:'history-actions'},[
          button(historyConfirm.value?'再点确认清空历史':'清空历史',clearHistory,busy||!!checking.value||!histList.length)
        ]),
        ...(hist?[
          h('div',{class:`history ${hist.status}`},[
            h('div',{class:'hist-status'},`状态：${historyLabel[hist.status]??hist.status}${hist.phase?' · '+hist.phase:''}`),
            h('div',{class:'hist-goal'},`目标：${hist.config.goal}${hist.config.order?' · 单号 '+hist.config.order:''} · ${hist.config.method.toUpperCase()} · ${hist.config.maxTurns} 轮 · ${Math.round(hist.config.timeoutMs/1000)} 秒`),
            hist.steps.length?h('div',{class:'hist-steps'},`步骤：${hist.steps.join(' → ')}`):null,
            hist.rows.length?h('div',{class:'hist-chat'},[
              h('div',{class:'hist-chat-title'},`对话（${hist.rows.length}）`),
              h('div',{class:'hist-chat-list'},hist.rows.slice(-6).map((row,index)=>h('div',{key:index,class:`chat-bubble ${row.side}`},[
                h('div',{class:'chat-role'},row.side==='agent'?'客服':row.side==='self'?'我方':'未知'),
                h('div',{class:'chat-text'},row.text)
              ])))
            ]):null,
            hist.checkpoint?.sent.length?h('div',{class:'hist-line'},`已发送：${hist.checkpoint.sent.join(' / ')}`):hist.result?.sent?.length?h('div',{class:'hist-line'},`已发送：${hist.result.sent.join(' / ')}`):null,
            hist.issue?h('div',{class:'hist-alert'},`异常类型：${hist.issue}`):null,
            hist.guide?h('div',{class:'hist-guide'},`人工接管建议：${hist.guide}`):null,
            hist.result?h('div',{class:'hist-result'},`结果：${hist.result.status==='done'?'完成':hist.result.status==='manual'?'需人工接管':hist.result.status==='stopped'?'已停止':'其他'} · ${hist.result.reason}（转人工 ${hist.result.transferAttempts} 次，模型 ${hist.result.modelCalls} 次）`):null,
            hist.error&&!hist.issue?h('div',{class:'hist-error'},`错误：${hist.error}`):null,
            hist.resumedFrom?h('div',{class:'hist-line'},'由历史任务继续'):null
          ]),
          canResume(hist)?h('div',{class:'resume-box'},[
            h('label',{class:'check'},[
              h('input',{type:'checkbox',checked:flowChecked.value,disabled:busy||!!checking.value,onChange:(e:Event)=>{flowChecked.value=(e.target as HTMLInputElement).checked}}),
              entry.flow?.confirmLabel??'我已核对当前页面与对话'
            ]),
            button('继续上次任务',resumeFlow,busy||!!checking.value||!flowChecked.value,'primary')
          ]):h('div',{class:'side-hint'},hist.status==='done'?'该任务已完成':'该任务无可用断点')
        ]:[])
      ]:[]),
      h('h4','服务检测 · 采集不调用'),
      h('div',{class:'service-list'},Object.entries(models.value).map(([name,on])=>{
        const status=checking.value===name?'检测中…':checks.value[name]??(on?'已配置 · 未验证':'未配置')
        return h('div',{class:`service-card ${checking.value===name?'checking':on?'configured':'empty'}`},[
          h('div',{class:'service-head'},[
            h('strong',{class:'service-name'},name==='DeepSeek'?'DeepSeek V4.1-Flash':name+' 工作流'),
            h('small',{class:'service-status'},status)
          ]),
          button('测试连接',()=>check(name),busy||!!checking.value||!on,'primary')
        ])
      })),
      h('h4','成本与可观测性'),
      h('div',{class:'monitor-card obs-card'},[
        h('div',{class:'obs-head'},[
          h('div',{class:'obs-title'},[h('strong','模型调用监控'),h('small','本地 · 仅估算')]),
          h('span',{class:`obs-pill ${budgetOver?'over':'live'}`},budgetOver?'预算超限':'实时观测')
        ]),
        h('div',{class:'monitor-metrics obs-metrics'},[
          h('div',{class:'metric total'},`调用 ${mcSummary.total} 次`),
          h('div',{class:'metric ok'},`成功 ${mcSummary.ok}`),
          h('div',{class:'metric blocked'},`拦截 ${mcSummary.blocked}`),
          h('div',{class:'metric error'},`错误 ${mcSummary.error}`),
          h('div',{class:'metric tokens'},`Token ${mcSummary.tokens} · 输入 ${mcSummary.inputTokens} / 输出 ${mcSummary.outputTokens}${mcSummary.cachedInputTokens||mcSummary.reasoningOutputTokens?` · 缓存命中 ${mcSummary.cachedInputTokens} / 推理 ${mcSummary.reasoningOutputTokens}`:''}`),
          h('div',{class:'metric cost'},`估算费用 ¥${mcSummary.cost.toFixed(4)}`),
          h('div',{class:'metric duration'},`平均耗时 ${mcSummary.avgDurationMs} ms`),
          h('div',{class:'metric p95'},`P95 ${metrics.p95DurationMs} ms`),
          h('div',{class:'metric rate'},`成功率 ${(metrics.successRate*100).toFixed(1)}%`)
        ]),
        budget.dailyLimit||budget.taskLimit?h('div',{class:'obs-budget'},[
          h('div',{class:'obs-budget-head'},[
            h('span','预算护栏'),
            h('em',{class:budgetOver?'over':''},budgetOver?'已超限':'监控中')
          ]),
          budget.dailyLimit?h('div',{class:'obs-budget-row'},[
            h('span','单日'),
            h('div',{class:'obs-bar'},[h('i',{class:budget.dailyExceeded?'over':'',style:{width:`${Math.min(100,budget.dailyPercent)}%`}})]),
            h('small',`¥${budget.spentDay.toFixed(4)} / ¥${budget.dailyLimit.toFixed(4)}`)
          ]):null,
          budget.taskLimit?h('div',{class:'obs-budget-row'},[
            h('span','单任务'),
            h('div',{class:'obs-bar'},[h('i',{class:budget.taskExceeded?'over':'',style:{width:`${Math.min(100,budget.taskPercent)}%`}})]),
            h('small',`峰值 ¥${budget.spentTask.toFixed(4)} / ¥${budget.taskLimit.toFixed(4)}`)
          ]):null
        ]):h('div',{class:'obs-budget none'},[h('span','预算护栏'),h('small','未设置预算上限')]),
        h('div',{class:'monitor-actions'},[
          button('导出 CSV',exportModelLog,busy||!!checking.value),
          button(modelConfirm.value==='sanitize'?'再点确认脱敏':'脱敏历史',sanitizeModelLog,busy||!!checking.value),
          button(modelConfirm.value==='clear'?'再点确认清空':'清空记录',clearModelLog,busy||!!checking.value)
        ]),
        h('div',{class:'obs-scroll'},[
          mc.groups.length?h('div',{class:'obs-section'},[
            h('div',{class:'obs-section-title'},'按操作'),
            h('div',{class:'obs-groups'},mc.groups.slice(0,4).map(group=>h('div',{class:'obs-group'},[
              h('span',{class:'obs-group-name'},`${group.service} · ${group.operation}`),
              h('span',{class:'obs-group-val'},`${group.total} 次 · ¥${group.cost.toFixed(4)}`)
            ])))
          ]):null,
          mc.traces.length?h('div',{class:'obs-section'},[
            h('div',{class:'obs-section-title'},'调用链'),
            mc.traces.slice(0,4).map(trace=>h('details',{class:'obs-trace'},[
              h('summary',[
                h('span',{class:`obs-dot ${trace.status}`}),
                h('span',{class:'obs-trace-id',title:trace.traceId},shortId(trace.traceId)),
                h('span',{class:'obs-trace-meta'},`${trace.events.length} 步 · ¥${trace.cost.toFixed(4)}`)
              ]),
              h('div',{class:'obs-trace-body'},trace.events.map((event,index)=>h('div',{key:index,class:'obs-event'},[
                h('i',{class:`obs-event-dot ${event.status}`}),
                h('div',{class:'obs-event-main'},[
                  h('div',{class:'obs-event-head'},[h('b',event.phase),h('small',`${event.durationMs} ms`)]),
                  event.detail?h('p',event.detail):null
                ])
              ])))
            ]))
          ]):null,
          h('div',{class:'obs-section'},[
            h('div',{class:'obs-section-title'},'最近调用'),
            mc.rows.length?h('div',{class:'monitor-list obs-recent'},mc.rows.slice(0,5).map(row=>h('div',{class:`monitor-row ${row.status}`},[
              h('div',{class:'monitor-row-top'},[
                h('div',{class:'monitor-kind'},`${modelTime(row.at)} · ${row.service} · ${row.operation}`),
                h('div',{class:`monitor-badge ${row.status}`},modelStatus[row.status]??row.status)
              ]),
              h('div',{class:'monitor-meta'},`${row.durationMs} ms${row.inputTokens!==undefined&&row.outputTokens!==undefined?` · 输入 ${row.inputTokens} / 输出 ${row.outputTokens} Token`:row.tokens!==undefined?' · '+row.tokens+' Token':''}${row.cachedInputTokens||row.reasoningOutputTokens?` · 缓存命中 ${row.cachedInputTokens??0} / 推理 ${row.reasoningOutputTokens??0}`:''} · ¥${row.cost.toFixed(4)}`),
              h('details',{class:'obs-recent-detail'},[
                h('summary',{class:'obs-recent-summary'},[
                  h('span',{class:'obs-recent-preview'},callSummary(row.input))
                ]),
                h('div',{class:'obs-recent-body'},[
                  h('div',{class:'obs-recent-label'},'完整输入'),
                  h('div',{class:'obs-recent-full'},row.input||'（无）'),
                  row.output?h('div',{class:'obs-recent-block'},[
                    h('div',{class:'obs-recent-label'},'输出'),
                    h('div',{class:'obs-recent-output'},row.output)
                  ]):null,
                  row.traceId||row.taskId||row.phase?h('div',{class:'obs-recent-trace'},[
                    row.phase?`阶段：${row.phase}`:'',
                    row.traceId?`trace：${shortId(row.traceId)}`:'',
                    row.taskId?`任务：${row.taskId}`:''
                  ].filter(Boolean).join(' · ')):null
                ])
              ]),
              row.issue||row.error?h('div',{class:'monitor-issue'},row.issue??row.error):null
            ]))):h('div',{class:'monitor-empty'},'暂无调用记录')
          ])
        ])
      ]),
      h('details',[h('summary','鼠标轨迹 · 仅预览'),
        select('速度',speed.value,{'1':'快','2':'标准','4':'慢'},v=>speed.value=v),
        select('曲线',curve.value,{'ease-in-out':'缓入缓出',linear:'匀速'},v=>curve.value=v),
        h('div',{class:'track'},[h('i',{style:{animation:`slide ${speed.value}s ${curve.value} infinite alternate`}})]),
        h('small','只读模式不移动鼠标')]),
      h('p',{class:'safe'},'人工接管 · 强制开启')]),
      h('main',[
        h('header',[h('h2',entry.label),h('b',state.value),h('small','本地只读 / 不上传'),...(entry.loginReset?[button('清除登录态',clearLogin,busy||!!checking.value)]:[]),button(workflowOpen.value?'返回工作台':'流程编排',()=>{workflowOpen.value=!workflowOpen.value})]),
        ...(workflowOpen.value?[h('section',{class:'workflow'},[
          h('h3',`可视化流程编排 · 离线试运行 · ${workflowMode.value==='read'?'真实运行（只读）':'真实运行（操作）'}`),
          h('div',{class:'wf-toolbar'},[
            select('示例模板',workflowTemplate.value,{demo:'示例：查件流程',empty:'空白流程'},chooseWorkflowTemplate,workflowRunning.value),
            select('新增步骤类型',workflowType.value,{action:'固定操作',condition:'条件判断',loop:'循环',model:'模型调用',parallel:'并行执行'},v=>workflowType.value=v as WorkflowStepType,workflowRunning.value),
            button('+ 添加到根',()=>addWorkflowStep(),workflowRunning.value),
            button('清空',()=>editWorkflow(steps=>{steps.splice(0,steps.length)}),workflowRunning.value),
            button(workflowRunning.value?'试运行中…':'离线试运行',runOfflineWorkflow,workflowRunning.value,'primary')
          ]),
          h('div',{class:'wf-toolbar'},[
            select('运行模式',workflowMode.value,{read:'只读模式',operate:'操作模式'},v=>{
              workflowMode.value=v as 'read'|'operate'
              workflowConfirmed.value=false
              workflowLiveError.value=''
            },workflowRunning.value),
            button(workflowRunning.value?'运行中…':(workflowMode.value==='read'?'真实运行（只读）':'真实运行（操作）'),runRealWorkflow,workflowRunning.value||(workflowMode.value==='operate'&&!workflowConfirmed.value),'primary'),
            workflowRunning.value?button('停止编排',stopWorkflow,false):null,
            ...(workflowMode.value==='operate'?[
              h('label',{class:'check'},[
                h('input',{type:'checkbox',checked:workflowConfirmed.value,disabled:workflowRunning.value,onChange:(e:Event)=>{workflowConfirmed.value=(e.target as HTMLInputElement).checked}}),
                '已确认当前目标窗口与将执行的点击/输入步骤'
              ])
            ]:[])
          ]),
          h('div',{class:'wf-toolbar'},[
            h('label',['流程名称',h('input',{type:'text',value:workflowName.value,placeholder:'1–40 个字符',disabled:workflowRunning.value,onInput:(e:Event)=>{workflowName.value=(e.target as HTMLInputElement).value}})]),
            button('保存流程',saveWorkflow,workflowRunning.value),
            h('label',['已保存流程',h('select',{value:workflowSelected.value,disabled:workflowRunning.value||!workflowSaved.value.length,onChange:(e:Event)=>{workflowSelected.value=(e.target as HTMLSelectElement).value}},workflowSaved.value.length?workflowSaved.value.map(item=>h('option',{value:item.name},`${item.name} · ${item.updatedAt.slice(0,16).replace('T',' ')}`)):[h('option',{value:''},'暂无已保存流程')])]),
            button('加载流程',loadWorkflow,workflowRunning.value||!workflowSelected.value),
            button('删除已保存',deleteWorkflow,workflowRunning.value||!workflowSelected.value)
          ]),
          h('div',{class:'wf-body'},[
            h('div',{class:'wf-tree'},workflowSteps.value.length?workflowSteps.value.map(step=>renderWorkflowStep(step)):[h('small','空白流程，选择步骤类型后点击“+ 添加到根”')]),
            h('div',{class:'wf-side'},[
              h('div',{class:'wf-result'},[
                h('h4','离线试运行结果'),
                h('small','示例操作与示例模型在本地返回，不访问真实设备、不调用真实模型'),
                workflowError.value?h('article','试运行失败：'+workflowError.value):null,
                workflowResult.value?[
                  h('div',`完成 · 步骤 ${workflowResult.value.steps} · 模型调用 ${workflowResult.value.modelCalls} 次 · 不调用真实模型`),
                  h('div',{class:'history'},Object.entries(workflowResult.value.variables).map(([key,value])=>h('div',`${key} = ${typeof value==='string'?value:JSON.stringify(value)}`))),
                  h('div',{class:'history'},workflowResult.value.logs.map((line,index)=>h('div',{key:index},line)))
                ]:[h('small','点击“离线试运行”仅执行本地示例')]
              ]),
              h('div',{class:'wf-live'},[
                h('h4','真实运行结果'),
                h('small','只读模式仅绑定目标窗口并读取；操作模式需确认当前窗口与步骤后再执行'),
                workflowLiveError.value?h('article','真实运行失败：'+workflowLiveError.value):null,
                workflowLiveResult.value?[
                  h('div',`完成 · 步骤 ${workflowLiveResult.value.steps} · 模型调用 ${workflowLiveResult.value.modelCalls} 次`),
                  h('div',{class:'history'},Object.entries(workflowLiveResult.value.variables).map(([key,value])=>h('div',{key},`${key} = ${typeof value==='string'?value:JSON.stringify(value)}`))),
                  h('div',{class:'history'},workflowLiveResult.value.logs.map((line,index)=>h('div',{key:index},line)))
                ]:h('small',workflowRunning.value?'真实流程运行中…':'尚未执行真实流程'),
                workflowLiveLogs.value.length?h('div',{class:'history'},workflowLiveLogs.value.map((line,index)=>h('div',{key:index},line))):null
              ])
            ])
          ])
        ])]:[
          h('nav',[
            button('开始采集',start,busy||!!checking.value,'primary'),
            offline?button('模拟对话',simulate,busy||!!checking.value):null,
            button(flowRunning?(flowPaused?'继续流程':'暂停流程'):(paused?'继续':'暂停'),
              flowRunning?toggleFlow:(paused?(sim?simulate:start):()=>halt('已暂停')),
              flowRunning?!canPauseFlow:!active||advancing.value),
            button('停止',flowRunning?stopFlow:()=>halt('已停止'),!busy),
            flowRunning?button('人工接管',takeoverFlow,state.value==='停止中'):null,
            h('small',sim?'逐步模拟 · 不访问真实窗口':flowRunning?'自动流程 · 页面保持前台':entry.hint)
          ]),
          h('div',{class:'grid'},sim?[
            h('section',[h('h3','离线模拟 · 不会真实发送'),h('article',offline?.note),h('footer',sim.method),h('h3',sim.status),sim.draft?h('div',{class:'row draft'},[h('small','待模拟提交 · 可暂停核对'),h('div',sim.draft)]):null]),
            h('section',{class:'results'},[h('h3',`模拟对话 · ${sim.rows.length}`),h('div',{class:'scroll'},sim.rows.map(row=>h('div',{key:row.id,class:'row'},[h('small',row.side),h('div',row.text)])))]),
            h('section',{class:'logs'},[h('h3','运行日志'),h('div',{class:'scroll'},logs.value.map(s=>h('div',s)))])
          ]:[
            h('section',[h('h3',['实时画面',button(markers.value?'隐藏标记':'显示标记',()=>markers.value=!markers.value)]),
              h('div',{class:'screen'},f?h('div',{class:'shot'},[
                h('img',{src:'data:image/png;base64,'+f.image}),
                ...(markers.value?(f.candidates??f.marks).map((m,i)=>h('i',{class:{numbered:!!f.candidates},style:{left:m.x*100+'%',top:m.y*100+'%'}},f.candidates?String(i+1):'')):[])
              ]):'等待读取目标区域'),
              h('footer',`识别区域 · X ${left}–${right}% / Y ${top}–${bottom}% · ${f?.candidates?.length??f?.marks.length??0} 个标记`)]),
            showMonitor?h('section',{class:'results'},[
              h('h3',`实时执行监控 · ${state.value}`),
              h('div',{class:'scroll'},[
                h('div',{class:'row'},[h('small','当前状态'),h('div',`${state.value}${flowPhase.value?' · '+flowPhase.value:''}`)]),
                h('div',{class:'row'},[h('small','执行步骤'),h('div',flowSteps.value.length?flowSteps.value.join(' → '):'等待开始流程')]),
                h('div',{class:'row'},[h('small','识别区域'),h('div',`X ${left}–${right}% / Y ${top}–${bottom}% · ${methodLabel}`)]),
                h('div',{class:'row'},[h('small','对话记录'),h('div',flowRows.value.length?flowRows.value.map((row,i)=>h('div',{key:i},`${row.side==='agent'?'客服':row.side==='self'?'我方':'未知'}：${row.text}`)):'尚无对话记录')]),
                flowResult.value?h('div',{class:'row'},[h('small','结果'),h('div',`${flowResult.value.status==='done'?'完成':flowResult.value.status==='manual'?'需人工接管':flowResult.value.status==='stopped'?'已停止':'异常'} · ${flowResult.value.reason}`)]):null,
                flowResult.value?.outcome?h('div',{class:'row'},[h('small','结构化结果'),h('div',`${outcomeLabel[flowResult.value.outcome]??flowResult.value.outcome}（${flowResult.value.outcome}）`)]):null,
                flowResult.value?.evidence?h('div',{class:'row'},[h('small','结果证据'),h('div',`轮次 ${flowResult.value.evidence.turns} · 已发送 ${flowResult.value.evidence.sentCount} 条 · 字段 ${JSON.stringify(flowResult.value.evidence.fields)}${flowResult.value.evidence.lastAgentReply?` · 末条客服回复：${flowResult.value.evidence.lastAgentReply.slice(0,120)}`:''}`)]):null,
                flowResult.value?.issue?h('div',{class:'row'},[h('small','异常类型'),h('div',flowResult.value.issue)]):null,
                flowResult.value?.guide?h('div',{class:'row'},[h('small','人工接管建议'),h('div',flowResult.value.guide)]):null,
                flowResult.value?h('div',{class:'row'},[h('small','转人工'),h('div',`请求 ${flowResult.value.transferAttempts} 次 · ${flowResult.value.transferConfirmed?'已确认接入':'未确认接入'}`)]):null,
                flowResult.value?h('div',{class:'row'},[h('small','模型调用'),h('div',`${flowResult.value.modelCalls} 次`)]):null,
                flowResult.value?.sent?.length?h('div',{class:'row'},[h('small','已发送'),h('div',flowResult.value.sent.join('\n'))]):null
              ])
            ]):h('section',{class:'results'},[h('h3',f?.candidates?`候选 ${f.rows.length} · 已核对对话 ${reviewed(f).length}`:`识别结果 · ${f?.rows.length??0}`),
              entry.notice?h('article',entry.notice):null,
              f && entry.flow?.preview && (!active||paused)?h('details',{key:f.time},[
                h('summary','本地查件预演 · 示例单号 · 不上传、不发送'),
                h('div',{style:{whiteSpace:'pre-wrap',overflowWrap:'anywhere',maxHeight:'20vh',overflow:'auto'}},preview(f))
              ]):null,
              h('div',{class:'scroll'},f?.rows.length?f.rows.map((row,i)=>h('div',{class:'row'},[
                h('small',`${f.candidates?'#'+(i+1)+(row.sender==='未知'?'':' · 疑似'+row.sender)+(row.fresh?' · 新增':''):row.sender}   ·   ${clock(f.time)}   ·   ${f.method}`),h('div',row.text),
                f.candidates?select('人工核对',f.candidates[i].side,{'':'未确认','非对话':'非对话','客服':'客服','我方':'我方'},side=>{
                  f.candidates![i].side=side
                  frame.value={...f}
                },active&&!paused):null])):h('footer',f?'未识别到文字，可切换至本地 OCR':'尚无结果'))]),
            h('section',{class:'logs'},[h('h3','运行日志'),h('div',{class:'scroll'},logs.value.map(s=>h('div',s)))])
          ])
        ]),
        h('section',{class:'suggest'},[
          h('h3','知识库建议草稿 · 仅供参考，不自动发送'),
          h('div',{class:'suggest-bar'},[
            h('input',{type:'text',value:suggestQuery.value,placeholder:'输入客户问题，例如：上海网点电话是多少',disabled:suggestLoading.value,onInput:(e:Event)=>{suggestQuery.value=(e.target as HTMLInputElement).value},onKeydown:(e:KeyboardEvent)=>{if(e.key==='Enter') void runSuggest()}}),
            button(suggestLoading.value?'生成中…':'生成建议草稿',()=>void runSuggest(),suggestLoading.value,'primary')
          ]),
          suggestResult.value?h('div',{class:'scroll'},[
            h('div',{class:'row'},[h('small','状态'),h('div',suggestResult.value.ok?'已生成建议草稿（未发送）':'未生成：'+(suggestResult.value.reason??'知识库未覆盖，请人工处理'))]),
            suggestResult.value.draft?h('div',{class:'row'},[h('small','建议草稿（仅供参考，不自动发送）'),h('div',suggestResult.value.draft)]):null,
            suggestResult.value.citations?.length?h('div',{class:'row'},[h('small','引用条目'),h('div',suggestResult.value.citations.map(item=>`[${item.id}] ${item.title}${item.phone?`（电话：${item.phone}）`:''}`).join('\n'))]):null,
            suggestResult.value.warning?h('div',{class:'row'},[h('small','提示'),h('div',suggestResult.value.warning)]):null,
            h('div',{class:'row'},[h('small','版本'),h('div',`提示词 ${suggestResult.value.promptVersion||'-'} · 模式 ${suggestResult.value.mode??'-'} · ${suggestResult.value.modelUsed?'模型生成':'本地模板'}`)])
          ]):null
        ])
      ])]
  }
}}).mount('#app')
