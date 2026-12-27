import {apps as production,builtins,registry,runBusinessFlow} from './apps.ts'
import {spawn,execFile} from 'node:child_process'
import {once} from 'node:events'
import {readFileSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {loop} from '../src/loop.ts'
import {modelKeys} from './modelKeys.ts'
import {defaultModelLog,setModelLog} from '../src/modelLog.ts'
import {createTaskStore,defaultTaskStore,MAX_ROWS,type TaskRecord} from '../src/taskStore.ts'
import {clearModelCalls,exportModelCalls,sanitizeModelLogFile} from '../src/modelLog.ts'
import {clearTraceEvents,defaultTraceLog,readObservability,sanitizeTraceLogFile,setTraceLog,writeTraceEvent} from '../src/observability.ts'
import {app,BrowserWindow,ipcMain,dialog,safeStorage} from 'electron'
import {fileURLToPath} from 'node:url'
import {worker} from '../src/worker.ts'
import {conversation,workflowModel} from '../src/dify.ts'
import {createControl} from '../src/control.ts'
import {classifyIssue,issueGuide} from '../src/safety.ts'
import {reader,type Target,type Method} from './capture.ts'
import {runWorkflowSession,validateWorkflowRun} from '../src/workflowRun.ts'
import {actionArea} from '../src/workflow.ts'
import {createWorkflowStore,defaultWorkflowFile} from '../src/workflowStore.ts'
import {LAST_FRAME_KEY,RUN_LOGS_KEY} from '../src/viewSnapshot.ts'
import {suggestDraft} from '../src/suggest.ts'

const smoke=process.argv.includes('--smoke')
const smokeUserData=join(tmpdir(),'aispider-smoke-userdata')
if(smoke){
  rmSync(smokeUserData,{recursive:true,force:true})
  app.setPath('userData',smokeUserData)
}
const apps=smoke?registry([...builtins,{
  id:'sample',label:'样例单据',hint:'选择单据',area:[.1,.2,.9,.8],
  async bind(){throw Error('测试窗口禁止设备操作')},sender:()=> '单据'
}]):production
const page=new URL('../desktop/index.html',import.meta.url).href
const isPage=(url:string)=>process.platform==='win32'?url.toLowerCase()===page.toLowerCase():url===page
let driver:ReturnType<typeof worker>|undefined
let read:ReturnType<typeof reader>|undefined
let task:{steps:ReturnType<typeof loop>,calls:unknown[]}|undefined
let flow:{control:ReturnType<typeof createControl>}|undefined
let wf:{control:ReturnType<typeof createControl>}|undefined
function stop(){flow?.control.stop(); flow=undefined; wf?.control.stop(); wf=undefined; task?.steps.return(undefined); task=undefined; driver?.close(); driver=undefined; read=undefined}
app.on('before-quit',stop)
app.on('window-all-closed',()=>app.quit())
let workbench:BrowserWindow|undefined
function showWorkbench(win:BrowserWindow|undefined){
  if(!win || win.isDestroyed()) return
  if(win.isMinimized()) win.restore()
  win.show()
  win.focus()
}
async function returnToWorkbench(win:BrowserWindow){
  showWorkbench(win)
  await new Promise(r=>setTimeout(r,120))
  if(win.isDestroyed()||driver||task) return false
  if(!win.isFocused() && process.platform==='win32'){
    const handle=win.getNativeWindowHandle().readUInt32LE()
    await new Promise<void>(resolve=>execFile(fileURLToPath(new URL('../.venv/Scripts/python.exe',import.meta.url)),[
      fileURLToPath(new URL('../python/foreground.py',import.meta.url)),String(handle),String(process.pid)
    ],{windowsHide:true,timeout:1500},(error,_,stderr)=>{
      if(smoke && error) console.error('activation',error.code,stderr)
      resolve()
    }))
  }
  if(win.isDestroyed()||!win.isFocused()) return false
  win.flashFrame(false)
  win.webContents.focus()
  return true
}
const smokeTasks=join(tmpdir(),'aispider-smoke-tasks.json')
const smokeCalls=join(tmpdir(),'aispider-smoke-model-calls.jsonl')
const smokeTrace=join(tmpdir(),'aispider-smoke-trace-events.jsonl')
const smokeWorkflows=join(tmpdir(),'aispider-smoke-workflows.json')
if(smoke){
  rmSync(smokeTasks,{force:true})
  rmSync(smokeCalls,{force:true})
  rmSync(smokeTrace,{force:true})
  rmSync(smokeWorkflows,{force:true})
  setModelLog(smokeCalls)
  setTraceLog(smokeTrace)
  writeFileSync(smokeCalls,[
    {at:'2026-12-22T11:00:00.000Z',service:'Dify',operation:'check',appType:'workflow',endpoint:'https://api.dify.ai/v1/workflows/run',
      input:'订单号：SF1234567890 手机号：13800138000 '+'很长的提示词'.repeat(30),output:'OK',durationMs:120,tokens:1000,inputTokens:700,outputTokens:300,cachedInputTokens:200,reasoningOutputTokens:50,status:'ok',traceId:'smoke-trace',taskId:'smoke-task',phase:'连接测试'},
    {at:'2026-12-22T11:00:01.000Z',service:'DeepSeek',operation:'check',appType:'chat',endpoint:'https://api.deepseek.com/chat/completions',
      input:'连接测试',durationMs:80,status:'error',error:'超时'}
  ].map(row=>JSON.stringify(row)).join('\n')+'\n','utf8')
} else {
  setModelLog(defaultModelLog())
  setTraceLog(defaultTraceLog())
}
const tasks=createTaskStore(smoke?smokeTasks:defaultTaskStore())
const workflows=createWorkflowStore(smoke?smokeWorkflows:defaultWorkflowFile())
if(smoke){
  tasks.save({
  id:'smoke-task',startedAt:'2026-12-22T10:00:00.000Z',updatedAt:'2026-12-22T10:00:10.000Z',
  config:{goal:'查询网点电话',order:'',method:'auto',maxTurns:8,timeoutMs:60000},
  status:'interrupted',phase:'等待回复',steps:['主动咨询','等待回复'],
  rows:[{side:'self',text:'你好，我想查询网点的联系电话'},{side:'agent',text:'请问您咨询哪个网点'}],
  checkpoint:{sent:['你好，我想查询网点的联系电话'],transferAttempts:0,transferConfirmed:false,modelCalls:0,
    transferMode:false,transferReason:'',branchSent:false,orderSent:false,consultationSent:false,turns:1}
})
  tasks.save({
    id:'smoke-fault-task',startedAt:'2026-12-22T09:00:00.000Z',updatedAt:'2026-12-22T09:00:12.000Z',endedAt:'2026-12-22T09:00:12.000Z',
    config:{goal:'查询网点电话',order:'',method:'auto',maxTurns:8,timeoutMs:60000},
    status:'manual',phase:'人工接管',steps:['主动咨询','等待回复','人工接管'],
    rows:[{side:'self',text:'你好，我想查询网点的联系电话'}],
    checkpoint:{sent:['你好，我想查询网点的联系电话'],transferAttempts:2,transferConfirmed:false,modelCalls:1,
      transferMode:true,transferReason:'目标为转人工',branchSent:false,orderSent:false,consultationSent:false,turns:1},
    result:{status:'manual',reason:'前台窗口改变，已停止',transferAttempts:2,transferConfirmed:false,modelCalls:1,
      sent:['你好，我想查询网点的联系电话'],issue:'页面变化',guide:'页面或对话已变化，请核对当前页面与草稿，确认后再继续'},
    issue:'页面变化',guide:'页面或对话已变化，请核对当前页面与草稿，确认后再继续',error:'前台窗口改变，已停止'
  })
  tasks.save({
    id:'smoke-done-task',startedAt:'2026-12-22T11:00:00.000Z',updatedAt:'2026-12-22T11:00:10.000Z',endedAt:'2026-12-22T11:00:10.000Z',
    target:'zhongtong',
    config:{goal:'查询网点电话',order:'',method:'auto',maxTurns:8,timeoutMs:60000},
    status:'done',phase:'判断结束',steps:['主动咨询','等待回复','判断结束'],
    rows:[{side:'self',text:'已恢复对话：查询网点电话'},{side:'agent',text:'已恢复回复：请提供城市'}],
    result:{status:'done',reason:'已恢复结果',transferAttempts:1,transferConfirmed:true,modelCalls:0,sent:['已恢复对话：查询网点电话']}
  })
}
else tasks.recoverInterrupted()
if(!smoke) app.on('second-instance',()=>showWorkbench(workbench))
if(!smoke && !app.requestSingleInstanceLock()) app.quit()
else app.whenReady().then(async()=>{
  const win=new BrowserWindow({width:1300,height:860,minWidth:1000,minHeight:690,show:false,autoHideMenuBar:true,
    webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false,devTools:false,backgroundThrottling:false,
      preload:fileURLToPath(new URL('./preload.cjs',import.meta.url))}})
  win.removeMenu()
  const wc=win.webContents
  let storageFlushes=0
  wc.setWindowOpenHandler(()=>({action:'deny'}))
  wc.on('will-navigate',e=>e.preventDefault())
  wc.on('render-process-gone',stop)
  win.on('closed',stop)
  wc.session.setPermissionRequestHandler((_w,_p,done)=>done(false))
  wc.session.webRequest.onBeforeRequest({urls:['http://*/*','https://*/*','ws://*/*','wss://*/*']},(_,done)=>done({cancel:true}))
  const keys=smoke?null:modelKeys(fileURLToPath(new URL('../.local-keys/',import.meta.url)),safeStorage,process.env)
  let checking=false
  async function probeModel(name:string){
    if(task||smoke||driver||checking||wf||!['Dify','DeepSeek'].includes(name)) throw Error('检测不可用')
    checking=true
    try {
      const {response}=await dialog.showMessageBox(win,{type:'question',buttons:['取消','确认检测'],defaultId:0,cancelId:0,
        message:`是否调用 ${name} 官方服务一次？`,detail:'服务连接成功后会替换本项目该服务的本机加密密钥，即使输出被拦截。仅发送“连接测试，请只回复 OK”，可能计费。Dify 会执行已发布工作流，请先确认无外部写入。'})
      return response===1 && keys?await keys.check(name):'已取消'
    } finally {checking=false}
  }
  ipcMain.handle('desk',(event,op:string,name:Target,method:any,payload?:any)=>{
    if(event.sender!==wc || event.senderFrame!==wc.mainFrame || !isPage(wc.getURL())) throw Error('来源无效')
    switch(op){
      case 'flushStorage': storageFlushes++; wc.session.flushStorageData(); return
      case 'businesses': return apps.list()
      case 'simulate': {
        const sim=apps.get(name).simulation
        if(task||driver||checking||wf||!sim||typeof method!=='string'||!Object.hasOwn(sim.scenarios,method)) throw Error('模拟不可用')
        const port=sim.create(method)
        task={steps:loop(port),calls:port.calls}
        return
      }
      case 'step': {
        if(!task) throw Error('模拟已停止')
        const next=task.steps.next()
        if(next.done){task=undefined; return null}
        return {...next.value,calls:task.calls.length}
      }
      case 'status': return keys?.status()??{Dify:false,DeepSeek:false}
      case 'check': return probeModel(name)
      case 'suggest': {
        const query=typeof payload?.query==='string'?payload.query.trim():''
        if(!query||query.length>1000) throw Error('请输入 1–1000 字的问题')
        if(task||driver||flow||wf||checking) throw Error('任务运行中，暂不可生成建议草稿')
        const service=(['DeepSeek','Dify'] as const).find(item=>!!keys?.key(item))
        const traceId=`tr-${Date.now().toString(36)}-${Math.random().toString(36).slice(2,6)}`
        const trace={traceId,taskId:traceId,phase:'建议草稿'}
        const model=service&&keys?async(prompt:string)=>workflowModel(prompt,service,keys.key(service),trace):undefined
        return suggestDraft(query,{model,traceId,taskId:traceId})
      }
      case 'cancelSimulation':
        task?.steps.return(undefined)
        task=undefined
        return
      case 'history': return tasks.list()
      case 'historyClear': {
        if(flow||wf||driver||checking) throw Error('任务运行中，暂不可清空历史任务')
        return tasks.clear()
      }
      case 'modelCalls': return readObservability()
      case 'modelExport': return exportModelCalls()
      case 'modelSanitize':
      case 'modelClear': {
        if(flow||wf||driver||checking) throw Error('任务运行中，暂不可清理调用记录')
        if(op==='modelSanitize'){
          const model=sanitizeModelLogFile()
          const trace=sanitizeTraceLogFile()
          return {rewritten:model.rewritten+trace.rewritten,dropped:model.dropped+trace.dropped,changed:model.changed+trace.changed}
        }
        const clearedModel=clearModelCalls()
        const clearedTrace=clearTraceEvents()
        return clearedModel||clearedTrace
      }
      case 'flowStart': {
        const plugin=apps.get(name)
        const profile=plugin.flow
        if(!profile) throw Error('该业务不支持自动流程')
        const config=payload as {goal?:unknown,order?:unknown,method?:unknown,maxTurns?:unknown,timeoutMs?:unknown,resumeFrom?:unknown,confirmed?:unknown}|undefined
        const goal=typeof config?.goal==='string'?config.goal.trim():''
        if(!goal) throw Error(`请填写${profile.goalLabel??'任务目标'}`)
        const order=typeof config?.order==='string'?config.order.trim():''
        const readMethod=config?.method
        if(readMethod!=='auto'&&readMethod!=='uia'&&readMethod!=='ocr') throw Error('未知识别策略')
        const maxTurns=Number(config?.maxTurns)
        if(!Number.isInteger(maxTurns)||maxTurns<1||maxTurns>50) throw Error('最大轮次需为 1–50')
        const timeoutMs=Number(config?.timeoutMs)
        if(!Number.isFinite(timeoutMs)||timeoutMs<5000||timeoutMs>300000) throw Error('回复超时需为 5–300 秒')
        const resumeFrom=typeof config?.resumeFrom==='string'?config.resumeFrom.trim():''
        let previous:TaskRecord|undefined
        if(resumeFrom){
          if(config?.confirmed!==true) throw Error(profile.confirmError??'请先核对当前页面与对话，再继续历史任务')
          previous=tasks.get(resumeFrom)
          if(!previous) throw Error('历史任务不存在')
          if(!previous.checkpoint) throw Error('历史任务缺少断点信息，无法继续')
          if(!['interrupted','manual','stopped','error'].includes(previous.status)) throw Error('该历史任务无需继续')
        }
        if(smoke||task||driver||flow||wf||checking) throw Error('流程不可用')
        const emit=(event:unknown)=>{if(!wc.isDestroyed()) wc.send('flow',event)}
        const log=(message:string)=>emit({kind:'log',message:message.replace('已暂停，按 p 继续，s 停止，m 人工接管','已暂停，可用工作台按钮继续、停止或人工接管')})
        const control=createControl(log)
        flow={control}
        const startedAt=new Date().toISOString()
        const traceId=`tr-${Date.now().toString(36)}-${Math.random().toString(36).slice(2,6)}`
        const record:TaskRecord={
          id:`task-${Date.now().toString(36)}-${Math.random().toString(36).slice(2,6)}`,
          startedAt,updatedAt:startedAt,
          target:name,
          traceId,
          config:{goal,order,method:readMethod,maxTurns,timeoutMs},
          status:'running',phase:'启动',steps:[],rows:[],resumedFrom:previous?.id,
          checkpoint:previous?.checkpoint?{...previous.checkpoint,sent:previous.checkpoint.sent.slice()}:undefined
        }
        tasks.save(record)
        const started=Date.now()
        writeTraceEvent({traceId,taskId:record.id,kind:'task',phase:'启动',status:'ok',durationMs:0,detail:`目标：${goal}`})
        const persist=()=>{
          record.updatedAt=new Date().toISOString()
          tasks.save(record)
        }
        let monitor:{phase?:string,rows?:{side:string,text:string}[]}={}
        const progress=(update:{phase?:string,rows?:{side:string,text:string}[]})=>{
          monitor={...monitor,...update}
          if(update.phase){
            record.phase=update.phase
            if(record.steps.at(-1)!==update.phase) record.steps=[...record.steps,update.phase]
          }
          if(update.rows) record.rows=update.rows.slice(-MAX_ROWS).map(row=>({...row}))
          persist()
          emit({kind:'progress',...monitor})
        }
        const local=worker()
        driver=local
        void (async()=>{
          let handoff=false
          try {
            await plugin.bind(local,log,'start')
            if(control.state()==='stopped'||control.state()==='manual'){
              handoff=control.state()==='manual'
              const reason=handoff?'已切换人工接管，停止自动发送':'用户已停止自动发送'
              record.status=handoff?'manual':'stopped'
              record.phase='人工接管'
              record.endedAt=new Date().toISOString()
              const kind=handoff?classifyIssue(reason):undefined, guide=kind?issueGuide(kind):undefined
              record.issue=kind; record.guide=guide
              record.result={status:'manual',reason,transferAttempts:0,transferConfirmed:false,modelCalls:0,sent:[],issue:kind,guide}
              persist()
              emit({kind:'result',status:'manual',reason,phase:'人工接管',sent:[],transferAttempts:0,transferConfirmed:false,modelCalls:0,control:control.state(),issue:kind,guide})
              return
            }
            const difyKey=keys?.key('Dify')??''
            if(difyKey){
              process.env.DIFY_API_KEY=difyKey
              process.env.DIFY_BASE_URL??='https://api.dify.ai/v1'
              process.env.DIFY_APP_TYPE??='workflow'
            }
            const result=await runBusinessFlow(local,name,{goal,order,method:readMethod,maxTurns,timeoutMs,reply:conversation({traceId,taskId:record.id,phase:'自动流程'}),control,log,onProgress:progress,resume:previous?.checkpoint,onState:state=>{record.checkpoint=state;persist()}},apps)
            handoff=result.status==='manual'&&control.state()!=='stopped'
            record.status=control.state()==='stopped'?'stopped':result.status==='manual'?'manual':'done'
            record.phase=result.phase
            record.endedAt=new Date().toISOString()
            const issue=handoff&&result.status==='manual'?result.issue:undefined
            const guide=issue?result.guide:undefined
            record.issue=issue; record.guide=guide
            record.result={status:result.status,reason:result.reason,transferAttempts:result.transferAttempts,transferConfirmed:result.transferConfirmed,modelCalls:result.modelCalls,sent:result.sent.slice(),issue,guide,outcome:result.outcome,evidence:result.evidence}
            persist()
            emit({kind:'result',...result,issue,guide,control:control.state()})
          } catch(error) {
            const message=error instanceof Error?error.message:String(error)
            const stopped=control.state()==='stopped'
            handoff=!stopped
            const issue=stopped?undefined:classifyIssue(message)
            const guide=issue?issueGuide(issue):undefined
            record.status=stopped?'stopped':'manual'
            record.phase=stopped?'已停止':'人工接管'
            record.error=message
            record.issue=issue; record.guide=guide
            record.endedAt=new Date().toISOString()
            const cp=record.checkpoint
            record.result={status:stopped?'stopped':'manual',reason:message,transferAttempts:cp?.transferAttempts??0,transferConfirmed:cp?.transferConfirmed??false,modelCalls:cp?.modelCalls??0,sent:cp?.sent?.slice()??[],issue,guide}
            persist()
            emit({kind:'error',message,control:control.state(),status:record.status,issue,guide})
          } finally {
            if(driver===local){local.close();driver=undefined}
            if(flow?.control===control) flow=undefined
            writeTraceEvent({traceId,taskId:record.id,kind:'task',phase:'结束',
              status:record.status==='done'?'ok':record.status==='error'?'error':'blocked',
              durationMs:Date.now()-started,
              detail:record.result?.reason??record.error??record.status})
            if(!handoff) await returnToWorkbench(win)
          }
        })()
        return true
      }
      case 'flowControl': {
        if(!flow) throw Error('流程未运行')
        if(method==='pause') flow.control.pause()
        else if(method==='resume') flow.control.resume()
        else if(method==='stop') flow.control.stop()
        else if(method==='takeover') flow.control.takeover()
        else throw Error('未知流程控制')
        return flow.control.state()
      }
      case 'workflowList':
        return workflows.list().map(({name,updatedAt})=>({name,updatedAt}))
      case 'workflowLoad':
        return workflows.get(typeof payload?.name==='string'?payload.name.trim():'')
      case 'workflowSave': {
        const saved=workflows.save(typeof payload?.name==='string'?payload.name.trim():'',payload?.steps)
        return {saved:{name:saved.name,updatedAt:saved.updatedAt},list:workflows.list().map(({name,updatedAt})=>({name,updatedAt}))}
      }
      case 'workflowDelete': {
        workflows.remove(typeof payload?.name==='string'?payload.name.trim():'')
        return workflows.list().map(({name,updatedAt})=>({name,updatedAt}))
      }
      case 'workflowRun': {
        if(method!=='auto'&&method!=='uia'&&method!=='ocr') throw Error('未知识别策略')
        const config=validateWorkflowRun(payload)
        if(smoke||task||driver||flow||wf||checking) throw Error('流程编排不可用')
        const emit=(event:any)=>{if(!wc.isDestroyed()) wc.send('workflow',event)}
        const log=(message:string)=>emit({kind:'log',message})
        const control=createControl(log)
        const local=worker()
        wf={control}; driver=local
        void (async()=>{
          let bound=false
          try {
            const plugin=apps.get(name)
            const read=async(args:Record<string,unknown>)=>{
              let catalog:any=apps
              if(Array.isArray(args.area)&&args.area.length===4){
                catalog={get:(id:string)=>id===name?{...plugin,area:args.area}:apps.get(id)}
              }
              const frame=await reader(local,name,method as Method,log,catalog,'reuse-only')()
              bound=true
              log(`真实读取完成 · ${frame.method} · ${frame.rows.length} 条`)
              return frame.rows.map(row=>row.text).join('\n')
            }
            const model=async(prompt:string)=>{
              const service=(['Dify','DeepSeek'] as const).find(item=>!!keys?.key(item))
              if(!service) throw Error('未配置 Dify 或 DeepSeek 密钥，无法调用真实模型')
              log(`调用真实模型 · ${service}`)
              return await workflowModel(prompt,service,keys?.key(service))
            }
            const act=async(op:'click'|'input',args:Record<string,unknown>)=>{
              const area=actionArea(args,plugin.actArea??plugin.area)
              await control.checkpoint()
              if(op==='click'){
                const rule={role:String(args.role??'Text'),text:String(args.text)}
                log(`核对点击目标 · ${rule.role} · ${rule.text}`)
                const found=await local.call('find',{rule,area}) as {role?:unknown,text?:unknown}
                if(!found||found.text!==rule.text||(found.role!=='OCR'&&found.role!==rule.role)) throw Error('目标控件已变化，请重新核对')
                await control.checkpoint()
                await local.call('click',{rule,area})
                log(`已点击 · ${rule.text}`)
                return true
              }
              if(typeof args.field==='string'){
                const controls=await local.call('scan',{area}) as {text?:unknown}[]
                if(!Array.isArray(controls)||!controls.some(item=>typeof item?.text==='string'&&item.text.includes(args.field as string))) throw Error(`未找到输入框标识：${args.field}`)
              }
              const rule={role:'Edit'}
              const found=await local.call('find',{rule,area}) as {role?:unknown}
              if(!found||found.role!=='Edit') throw Error('目标输入框已变化，请重新核对')
              await control.checkpoint()
              await local.call('type',{rule,text:String(args.text),area})
              log(`已输入 · ${String(args.text).length} 字`)
              return true
            }
            const beforeAct=async()=>{
              if(bound) return
              await plugin.bind(local,log,'reuse-only')
              bound=true
            }
            const result=await runWorkflowSession(config,{read,model,act,beforeAct,control,log})
            emit({kind:'result',result,control:control.state()})
          } catch(error) {
            const message=error instanceof Error?error.message:String(error)
            emit({kind:'error',message,control:control.state()})
          } finally {
            if(driver===local){local.close();driver=undefined}
            if(wf?.control===control) wf=undefined
            await returnToWorkbench(win)
          }
        })()
        return true
      }
      case 'stop':
        stop()
        return apps.get(name).returnFocus?returnToWorkbench(win):true
      case 'clearLogin': {
        const clear=apps.get(name).clearLogin
        if(!clear) throw Error('该业务无需清除登录态')
        return clear(driver)
      }
      case 'start': {
        if(smoke && name==='zhongtong' && !task) return reader({async call(op){
          if(op==='focus'||op==='bind') return true
          if(op==='crop') return 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII='
          if(op==='scan') return [.3,.6].map(y=>({role:'Text',x:.3,y,text:'你好'}))
          throw Error('禁止设备操作')
        }},name,method)()
        if(task||driver||smoke||checking||wf) throw Error('采集不可用')
        apps.get(name)
        const local=worker()
        try { read=reader(local,name,method,message=>{if(driver===local && !wc.isDestroyed()) wc.send('stage',message)},apps,'start'); driver=local }
        catch(error){local.close(); throw error}
        return read()
      }
      case 'next': if(read) return read(); break
    }
    throw Error('不支持该操作')
  })
  await win.loadURL(page)
  if(!smoke){
    workbench=win
    win.show()
    return
  }
  const navigation=await wc.executeJavaScript(`(async()=>{
    for(let i=0;i<100 && (!document.querySelector('select') || !document.body.innerText.includes('历史任务与断点恢复') || !document.body.innerText.includes('调用 2 次') || !document.body.innerText.includes('已恢复结果'));i++) await new Promise(r=>setTimeout(r,20))
    const target=document.querySelector('select')
    if(target.value!=='zhongtong') return false
    const beforeText=document.body.innerText
    const monitorBefore=[...document.querySelectorAll('main section')].find(s=>s.querySelector('h3')?.textContent?.startsWith('实时执行监控'))
    const monitorBeforeText=monitorBefore?.innerText??''
    const headerBefore=document.querySelector('header b')?.textContent
    const restored=beforeText.includes('已从本机历史恢复上次监控与结果') && headerBefore==='流程完成' &&
      monitorBeforeText.includes('实时执行监控 · 流程完成') && monitorBeforeText.includes('流程完成 · 判断结束') &&
      monitorBeforeText.includes('主动咨询 → 等待回复 → 判断结束') && monitorBeforeText.includes('已恢复对话：查询网点电话') &&
      monitorBeforeText.includes('已恢复回复：请提供城市') && monitorBeforeText.includes('完成 · 已恢复结果') &&
      monitorBeforeText.includes('请求 1 次 · 已确认接入')
    target.value='zhongtong'; target.dispatchEvent(new Event('change'))
    await Promise.resolve()
    const text=document.body.innerText
    return {ok:restored && text.includes('自动进入官网客服') && !text.includes('5 秒内切换前台') && document.querySelectorAll('aside button').length===8 &&
      ['自动流程','咨询目标','快递单号（可选）','最大轮次','回复超时（秒）','实时执行监控','当前状态','执行步骤','识别区域','对话记录','历史任务与断点恢复','清空历史','模型调用监控','导出 CSV','脱敏历史','清空记录'].every(label=>text.includes(label)) &&
      text.includes('调用 2 次') && text.includes('成功 1') && text.includes('拦截 0') && text.includes('错误 1') &&
      text.includes('Token 1000') && text.includes('输入 700 / 输出 300') && text.includes('估算费用 ¥0.0010') && text.includes('平均耗时 100 ms') && text.includes('输入 700 / 输出 300 Token · 缓存命中 200 / 推理 50 · ¥0.0010') && text.includes('超时') &&
      text.includes('订单号：[已脱敏]') && !text.includes('SF1234567890') && !text.includes('13800138000') &&
      text.includes('X 20–97% / Y 22–74%') &&
      document.querySelectorAll('aside input').length===5 &&
      [...document.querySelectorAll('header button')].some(b=>b.textContent==='清除登录态'),restored,header:headerBefore,monitor:monitorBeforeText.slice(0,200)}
  })()`)
  if(!navigation.ok) throw Error('默认业务不是中通客服或导航提示/独立检测按钮缺失 '+JSON.stringify(navigation))
  console.log('PASS navigation UI + two service controls + flow config')
  const flowUi=await wc.executeJavaScript(`(async()=>{
    const bad=config=>window.desk.flowStart('zhongtong',config).then(()=>false,()=>true)
    if(!await bad({goal:'',order:'',method:'auto',maxTurns:8,timeoutMs:60000})) return false
    if(!await bad({goal:'查询网点电话',order:'',method:'auto',maxTurns:0,timeoutMs:60000})) return false
    if(!await bad({goal:'查询网点电话',order:'',method:'auto',maxTurns:8,timeoutMs:1000})) return false
    if(!await bad({goal:'查询网点电话',order:'',method:'ocr',maxTurns:8,timeoutMs:60000})) return false
    const start=[...document.querySelectorAll('aside button')].find(b=>b.textContent==='开始流程')
    const goal=[...document.querySelectorAll('aside label')].find(l=>l.textContent.includes('咨询目标'))?.querySelector('input')
    if(!start||!goal) return false
    goal.value='查询网点电话'; goal.dispatchEvent(new Event('input')); await Promise.resolve()
    start.click()
    for(let i=0;i<40&&!document.body.innerText.includes('流程不可用');i++) await new Promise(r=>setTimeout(r,50))
    return document.body.innerText.includes('流程不可用') && document.querySelector('header b').textContent==='流程失败'
  })()`)
  if(!flowUi) throw Error('流程配置或启动校验失败')
  console.log('PASS flow config validation')
  const taskHistory=await wc.executeJavaScript(`(async()=>{
    const wait=ms=>new Promise(r=>setTimeout(r,ms))
    const text=()=>document.body.innerText
    const list=await window.desk.history()
    if(!Array.isArray(list)||!list.some(item=>item.id==='smoke-task'&&item.status==='interrupted')) return {ok:false,step:'list'}
    if(!text().includes('查询网点电话')||!text().includes('异常退出')||!text().includes('你好，我想查询网点的联系电话')||!text().includes('请问您咨询哪个网点')) return {ok:false,step:'detail'}
    const box=[...document.querySelectorAll('aside label')].find(l=>l.textContent.includes('我已核对当前客服页面与对话'))?.querySelector('input')
    const resume=[...document.querySelectorAll('aside button')].find(b=>b.textContent==='继续上次任务')
    if(!box||!resume||box.checked||!resume.disabled) return {ok:false,step:'controls'}
    const unconfirmed=await window.desk.flowStart('zhongtong',{goal:'查询网点电话',order:'',method:'auto',maxTurns:8,timeoutMs:60000,resumeFrom:'smoke-task'}).then(()=>false,e=>String(e).includes('请先核对当前客服页面'))
    if(!unconfirmed) return {ok:false,step:'unconfirmed'}
    box.click(); await Promise.resolve()
    if(resume.disabled) return {ok:false,step:'enable'}
    resume.click()
    for(let i=0;i<40&&!text().includes('流程不可用');i++) await wait(50)
    const goal=[...document.querySelectorAll('aside label')].find(l=>l.textContent.includes('咨询目标'))?.querySelector('input')
    const timeout=[...document.querySelectorAll('aside label')].find(l=>l.textContent.includes('回复超时'))?.querySelector('input')
    if(!text().includes('流程不可用')||goal?.value!=='查询网点电话'||timeout?.value!=='60'||document.querySelector('header b').textContent!=='流程失败') return {ok:false,step:'resume',goal:goal?.value,timeout:timeout?.value}
    return {ok:true}
  })()`)
  if(!taskHistory.ok) throw Error('历史任务与断点恢复检查失败 '+taskHistory.step)
  console.log('PASS task history and resume')
  const faultHistory=await wc.executeJavaScript(`(async()=>{
    const wait=ms=>new Promise(r=>setTimeout(r,ms))
    const sel=[...document.querySelectorAll('aside label')].find(l=>l.textContent.includes('历史任务'))?.querySelector('select')
    if(!sel) return {ok:false,step:'select'}
    sel.value='smoke-fault-task'; sel.dispatchEvent(new Event('change')); await wait(80)
    const box=document.querySelector('aside .history')?.innerText??''
    if(!box.includes('目标：查询网点电话')) return {ok:false,step:'select-detail',box}
    if(!box.includes('异常类型：页面变化')) return {ok:false,step:'issue',box}
    if(!box.includes('人工接管建议：页面或对话已变化，请核对当前页面与草稿，确认后再继续')) return {ok:false,step:'guide',box}
    if(!box.includes('结果：需人工接管 · 前台窗口改变，已停止（转人工 2 次，模型 1 次）')) return {ok:false,step:'result',box}
    if(box.includes('错误：')) return {ok:false,step:'duplicate-error',box}
    if(document.querySelectorAll('aside button').length!==8||document.querySelectorAll('aside input').length!==5) return {ok:false,step:'controls'}
    sel.value='smoke-task'; sel.dispatchEvent(new Event('change')); await wait(80)
    return {ok:true}
  })()`)
  if(!faultHistory.ok) throw Error('历史异常详情检查失败 '+faultHistory.step)
  console.log('PASS history fault details')
  const modelMonitor=await wc.executeJavaScript(`(async()=>{
    const wait=ms=>new Promise(r=>setTimeout(r,ms))
    const data=await window.desk.modelCalls()
    if(!data||data.rows.length!==2) return {ok:false,step:'rows'}
    const s=data.summary
    if(s.total!==2||s.ok!==1||s.blocked!==0||s.error!==1||s.tokens!==1000||s.inputTokens!==700||s.outputTokens!==300||s.cachedInputTokens!==200||s.reasoningOutputTokens!==50||Math.abs(s.cost-0.001)>1e-9||s.avgDurationMs!==100) return {ok:false,step:'summary',summary:s}
    const raw=JSON.stringify(data)
    if(raw.includes('SF1234567890')||raw.includes('13800138000')) return {ok:false,step:'sanitize'}
    if(!raw.includes('订单号：[已脱敏]')||!raw.includes('手机号：[已脱敏]')) return {ok:false,step:'mask'}
    if(data.metrics?.p95DurationMs!==120||data.metrics?.successRate!==0.5) return {ok:false,step:'metrics',metrics:data.metrics}
    if(!Array.isArray(data.groups)||data.groups.length<2) return {ok:false,step:'groups'}
    if(!Array.isArray(data.traces)||!data.traces.some(t=>t.traceId==='smoke-trace'&&t.events.some(e=>e.kind==='model'))) return {ok:false,step:'traces'}
    if(!data.budget||data.budget.dailyLimit!==0||data.budget.taskLimit!==0) return {ok:false,step:'budget'}
    const text=document.body.innerText
    if(!text.includes('模型调用监控')||!text.includes('调用 2 次')||!text.includes('估算费用 ¥0.0010')||!text.includes('输入 700 / 输出 300')||text.split('缓存命中 200 / 推理 50').length<3||text.includes('SF1234567890')||text.includes('13800138000')) return {ok:false,step:'text',snapshot:text.slice(0,300)}
    if(!text.includes('成本与可观测性')||!text.includes('P95 120 ms')||!text.includes('成功率 50.0%')||!text.includes('调用链')||!text.includes('按操作')) return {ok:false,step:'obs-text',snapshot:text.slice(0,300)}
    const scroll=document.querySelector('.obs-scroll')
    if(!scroll||scroll.scrollWidth>scroll.clientWidth+1) return {ok:false,step:'obs-overflow',scrollWidth:scroll?.scrollWidth,clientWidth:scroll?.clientWidth}
    const details=[...document.querySelectorAll('.obs-recent-detail')]
    if(details.length!==2) return {ok:false,step:'recent-details',count:details.length}
    if(details.some(d=>d.open)) return {ok:false,step:'recent-default-open'}
    const longDetail=details.find(d=>d.textContent.includes('很长的提示词'))
    if(!longDetail) return {ok:false,step:'recent-long-missing'}
    const preview=longDetail.querySelector('.obs-recent-preview')?.textContent??''
    if(!preview||preview.length>66||!preview.endsWith('…')) return {ok:false,step:'recent-summary',preview}
    if(!longDetail.querySelector('.obs-recent-full')?.textContent?.includes('很长的提示词'.repeat(30))) return {ok:false,step:'recent-full'}
    longDetail.open=true; await wait(20)
    const body=longDetail.querySelector('.obs-recent-body')?.textContent??''
    if(!longDetail.open||!body.includes('订单号：[已脱敏]')||!body.includes('OK')||!body.includes('阶段：连接测试')) return {ok:false,step:'recent-expand'}
    if(body.includes('SF1234567890')||body.includes('13800138000')) return {ok:false,step:'recent-raw'}
    if(scroll.scrollWidth>scroll.clientWidth+1) return {ok:false,step:'obs-overflow-open',scrollWidth:scroll.scrollWidth,clientWidth:scroll.clientWidth}
    const exportBtn=[...document.querySelectorAll('aside button')].find(b=>b.textContent==='导出 CSV')
    if(!exportBtn) return {ok:false,step:'export-button'}
    exportBtn.click()
    for(let i=0;i<60&&!document.body.innerText.includes('模型调用记录已导出：');i++) await wait(20)
    if(!document.body.innerText.includes('模型调用记录已导出：')||!document.body.innerText.includes('（2 条）')) return {ok:false,step:'export-log'}
    const sanitize=()=>[...document.querySelectorAll('aside button')].find(b=>b.textContent==='脱敏历史'||b.textContent==='再点确认脱敏')
    sanitize().click(); await wait(40)
    if(!document.body.innerText.includes('再点确认脱敏')||document.body.innerText.includes('历史调用记录已脱敏清理')) return {ok:false,step:'sanitize-armed'}
    sanitize().click()
    for(let i=0;i<60&&!document.body.innerText.includes('历史调用记录已脱敏清理：');i++) await wait(20)
    if(!document.body.innerText.includes('重写 2 条，丢弃无效 0 条，变更 1 条')) return {ok:false,step:'sanitize-log'}
    return {ok:true}
  })()`)
  if(!modelMonitor.ok) throw Error('模型调用监控检查失败 '+modelMonitor.step)
  const rawCalls=readFileSync(smokeCalls,'utf8')
  if(rawCalls.includes('SF1234567890')||rawCalls.includes('13800138000')||!rawCalls.includes('订单号：[已脱敏] 手机号：[已脱敏]')) throw Error('模型调用监控检查失败 sanitize-raw')
  const modelClear=await wc.executeJavaScript(`(async()=>{
    const wait=ms=>new Promise(r=>setTimeout(r,ms))
    const clear=()=>[...document.querySelectorAll('aside button')].find(b=>b.textContent==='清空记录'||b.textContent==='再点确认清空')
    clear().click(); await wait(40)
    if(!document.body.innerText.includes('再点确认清空')) return {ok:false,step:'armed'}
    const still=await window.desk.modelCalls()
    if(!still||still.rows.length!==2) return {ok:false,step:'first-click'}
    clear().click()
    for(let i=0;i<60&&!document.body.innerText.includes('暂无调用记录');i++) await wait(20)
    if(!document.body.innerText.includes('暂无调用记录')||!document.body.innerText.includes('模型调用记录已清空')) return {ok:false,step:'cleared'}
    if(document.querySelectorAll('aside button').length!==8||document.querySelectorAll('aside input').length!==5) return {ok:false,step:'controls'}
    return {ok:true}
  })()`)
  if(!modelClear.ok) throw Error('模型调用监控检查失败 clear-'+modelClear.step)
  console.log('PASS model call monitor')
  wc.send('flow',{kind:'error',message:'已进入中通登录页，请本人登录后继续',control:'running',status:'manual',issue:'登录失效',guide:'请在专用浏览器完成登录，核对客服页面后从历史任务继续'})
  const abnormalUi=await wc.executeJavaScript(`(async()=>{
    const wait=ms=>new Promise(r=>setTimeout(r,ms))
    for(let i=0;i<40&&document.querySelector('header b')?.textContent!=='待人工接管';i++) await wait(50)
    const text=document.body.innerText
    if(document.querySelector('header b')?.textContent!=='待人工接管') return {ok:false,step:'state'}
    if(!text.includes('异常安全暂停：登录失效')||!text.includes('异常类型')||!text.includes('人工接管建议')||!text.includes('请在专用浏览器完成登录')) return {ok:false,step:'text'}
    if(document.querySelectorAll('aside button').length!==8||document.querySelectorAll('aside input').length!==5) return {ok:false,step:'controls'}
    return {ok:true}
  })()`)
  if(!abnormalUi.ok) throw Error('异常人工接管展示检查失败 '+abnormalUi.step)
  console.log('PASS abnormal manual takeover ui')
  const paused=await wc.executeJavaScript(`(async()=>{
    const btn=t=>[...document.querySelectorAll('nav button')].find(b=>b.textContent===t)
    const wait=ms=>new Promise(r=>setTimeout(r,ms))
    btn('模拟对话').click()
    for(let i=0;i<60&&!document.querySelector('.draft');i++) await wait(50)
    if(btn('暂停').disabled||!document.querySelector('.draft')) return false
    btn('暂停').click(); await wait(600)
    if(!btn('继续')||document.querySelectorAll('.results .row').length) return false
    btn('继续').click(); await wait(200)
    if(document.querySelectorAll('.results .row').length!==1) return false
    btn('停止').click(); await wait(550)
    return document.querySelector('header b').textContent==='已停止' && document.querySelectorAll('.results .row').length===1 && await window.desk.step().then(()=>false,()=>true)
  })()`)
  if(!paused) throw Error('暂停、继续或停止检查失败')
  console.log('PASS draft pause resume stop')
  const simulated=await wc.executeJavaScript(`(async()=>{
    const start=[...document.querySelectorAll('button')].find(b=>b.textContent==='模拟对话')
    if(!start) return false
    start.click()
    for(let i=0;i<100;i++){
      await new Promise(r=>setTimeout(r,100))
      if(document.body.innerText.includes('模拟结束')) return document.body.innerText.includes('目标完成') && document.body.innerText.includes('3 次') && document.querySelectorAll('.results .row').length===4
    }
    return false
  })()`)
  if(!simulated) throw Error('模拟对话未完成四条回读')
  console.log('PASS offline conversation')
  const tracking=await wc.executeJavaScript(`(async()=>{
    const select=document.querySelector('option[value="tracking"]')?.parentElement
    if(!select) return false
    select.value='tracking'; select.dispatchEvent(new Event('change'))
    await Promise.resolve()
    ;[...document.querySelectorAll('button')].find(b=>b.textContent==='模拟对话').click()
    for(let i=0;i<150;i++){
      await new Promise(r=>setTimeout(r,100))
      if(document.body.innerText.includes('模拟结束')){
        const rows=[...document.querySelectorAll('.results .row')]
        return rows.length===3 && ['请问我的快递到哪里了？','请提供快递单号','700000000016'].every((s,i)=>rows[i].innerText.includes(s)) && document.body.innerText.includes('已报单号，停止')
      }
    }
    return false
  })()`)
  if(!tracking) throw Error('查件报号即停未通过')
  console.log('PASS tracking stop')
  const historyClear=await wc.executeJavaScript(`(async()=>{
    const wait=ms=>new Promise(r=>setTimeout(r,ms))
    const find=()=>[...document.querySelectorAll('aside button')].find(b=>b.textContent==='清空历史'||b.textContent==='再点确认清空历史')
    if(!find()) return {ok:false,step:'button'}
    find().click(); await wait(50)
    if(!document.body.innerText.includes('再点确认清空历史')||document.body.innerText.includes('历史任务已清空')) return {ok:false,step:'armed'}
    const still=await window.desk.history()
    if(!Array.isArray(still)||still.length<2) return {ok:false,step:'first-click'}
    find().click()
    for(let i=0;i<60&&!document.body.innerText.includes('历史任务已清空');i++) await wait(20)
    if(!document.body.innerText.includes('历史任务已清空')||!document.body.innerText.includes('暂无历史任务')) return {ok:false,step:'cleared'}
    await wait(100)
    const savedLogs=localStorage.getItem('${RUN_LOGS_KEY}')??''
    const savedFrame=localStorage.getItem('${LAST_FRAME_KEY}')
    if(savedLogs.includes('已从本机历史恢复上次监控与结果')||savedFrame!==null) return {ok:false,step:'view-cleared',savedLogs,savedFrame}
    const after=await window.desk.history()
    if(!Array.isArray(after)||after.length!==0) return {ok:false,step:'history'}
    if(!find()||!find().disabled) return {ok:false,step:'disabled'}
    if(document.querySelector('header b')?.textContent!=='待命'||document.body.innerText.includes('已恢复结果')||document.body.innerText.includes('已恢复对话')) return {ok:false,step:'monitor-reset',header:document.querySelector('header b')?.textContent}
    if(document.querySelectorAll('aside button').length!==7||document.querySelectorAll('aside input').length!==4) return {ok:false,step:'controls',buttons:document.querySelectorAll('aside button').length,inputs:document.querySelectorAll('aside input').length}
    return {ok:true}
  })()`)
  if(!historyClear.ok) throw Error('历史任务清理检查失败 '+historyClear.step+' '+JSON.stringify(historyClear))
  if((JSON.parse(readFileSync(smokeTasks,'utf8')) as unknown[]).length!==0) throw Error('历史任务清理检查失败 file')
  console.log('PASS task history clear')
  const isolated=await wc.executeJavaScript(`(async()=>{
    const el=document.querySelector('select')
    el.value='notepad'; el.dispatchEvent(new Event('change')); await Promise.resolve()
    const text=document.body.innerText
    return text.includes('选择业务') && text.includes('5 秒内切换前台') && !text.includes('自动流程') &&
      ![...document.querySelectorAll('header button')].some(b=>b.textContent==='清除登录态') &&
      !/模拟对话|模拟 Dify|目标完成|MOCK-001|固定欢迎栏/.test(text)
  })()`)
  if(!isolated) throw Error('业务切换未隔离')
  console.log('PASS business isolation')
  const extension=await wc.executeJavaScript(`(async()=>{
    const el=document.querySelector('select')
    el.value='sample'; el.dispatchEvent(new Event('change')); await Promise.resolve()
    const text=document.body.innerText
    const refused=await window.desk.simulate('sample','normal').then(()=>false,()=>true)
    return refused && text.includes('样例单据') && text.includes('选择单据') && text.includes('X 10–90% / Y 20–80%') && !text.includes('模拟对话') &&
      !text.includes('自动流程') && ![...document.querySelectorAll('header button')].some(b=>b.textContent==='清除登录态')
  })()`)
  if(!extension) throw Error('第三方样例业务展示失败')
  console.log('PASS sample business')
  const workflowUi=await wc.executeJavaScript(`(async()=>{
    const wait=ms=>new Promise(r=>setTimeout(r,ms))
    const text=()=>document.body.innerText
    const open=[...document.querySelectorAll('header button')].find(b=>b.textContent==='流程编排')
    if(!open) return {ok:false,step:'open'}
    open.click(); await wait(80)
    if(!text().includes('可视化流程编排')||!text().includes('离线试运行')) return {ok:false,step:'title'}
    if(document.querySelectorAll('.wf-step').length!==6) return {ok:false,step:'blocks',count:document.querySelectorAll('.wf-step').length}
    const types=[...document.querySelectorAll('.wf-head b')].map(b=>b.textContent)
    if(!['固定操作','条件判断','循环','模型调用'].every(t=>types.includes(t))) return {ok:false,step:'types',types}
    if(![...document.querySelectorAll('.wf-toolbar select')].some(s=>s.querySelector('option[value="demo"]'))||!text().includes('示例：查件流程')) return {ok:false,step:'template'}
    if(![...document.querySelectorAll('.wf-head button')].some(b=>b.textContent==='删除')||![...document.querySelectorAll('.wf-head button')].some(b=>b.textContent==='上移')||![...document.querySelectorAll('.wf-head button')].some(b=>b.textContent==='下移')) return {ok:false,step:'controls'}
    const areaInput=()=>[...document.querySelectorAll('.wf-field')].find(l=>l.textContent.includes('识别区域'))?.querySelector('input')
    if(!areaInput()||areaInput().value!=='0.2,0.22,0.97,0.74') return {ok:false,step:'area-init',value:areaInput()?.value}
    areaInput().value='0.2,0.22'; areaInput().dispatchEvent(new Event('input')); await wait(60)
    ;[...document.querySelectorAll('button')].find(b=>b.textContent==='离线试运行').click()
    for(let i=0;i<40&&!text().includes('识别区域需为');i++) await wait(30)
    if(!text().includes('识别区域需为 x1,y1,x2,y2')) return {ok:false,step:'area-invalid',result:text().slice(-240)}
    const validArea=areaInput()
    if(!validArea) return {ok:false,step:'area-missing'}
    validArea.value='0.1,0.2,0.9,0.8'; validArea.dispatchEvent(new Event('input')); await wait(60)
    if(areaInput()?.value!=='0.1,0.2,0.9,0.8') return {ok:false,step:'area-valid',value:areaInput()?.value}
    const typeSel=[...document.querySelectorAll('.wf-toolbar label')].find(l=>l.textContent.includes('新增步骤类型'))?.querySelector('select')
    if(!typeSel) return {ok:false,step:'typesel'}
    const before=document.querySelectorAll('.wf-step').length
    typeSel.value='action'; typeSel.dispatchEvent(new Event('change')); await wait(40)
    ;[...document.querySelectorAll('button')].find(b=>b.textContent==='+ 添加到根').click(); await wait(60)
    if(document.querySelectorAll('.wf-step').length!==before+1) return {ok:false,step:'add',count:document.querySelectorAll('.wf-step').length}
    const added=[...document.querySelectorAll('.wf-step')].at(-1)
    const opField=[...added.querySelectorAll('label')].find(l=>l.textContent.startsWith('操作'))?.querySelector('select')
    if(!opField) return {ok:false,step:'opsel'}
    opField.value='click'; opField.dispatchEvent(new Event('change')); await wait(60)
    const clickStep=[...document.querySelectorAll('.wf-step')].at(-1)
    const clickArea=[...clickStep.querySelectorAll('.wf-field')].find(l=>l.textContent.includes('识别区域'))?.querySelector('input')
    if(!clickArea||clickArea.value!=='') return {ok:false,step:'click-area-init',value:clickArea?.value}
    clickArea.value='0.3'; clickArea.dispatchEvent(new Event('input')); await wait(60)
    ;[...document.querySelectorAll('button')].find(b=>b.textContent==='离线试运行').click()
    for(let i=0;i<40&&!text().includes('识别区域需为');i++) await wait(30)
    if(!text().includes('识别区域需为 x1,y1,x2,y2')) return {ok:false,step:'click-area-invalid',result:text().slice(-240)}
    ;[...document.querySelectorAll('.wf-head button')].filter(b=>b.textContent==='删除').at(-1).click(); await wait(60)
    if(document.querySelectorAll('.wf-step').length!==before) return {ok:false,step:'remove',count:document.querySelectorAll('.wf-step').length}
    typeSel.value='loop'; typeSel.dispatchEvent(new Event('change')); await wait(40)
    ;[...document.querySelectorAll('button')].find(b=>b.textContent==='+ 添加到根').click(); await wait(60)
    const isLoopRoot=s=>[...s.children].some(c=>c.classList.contains('wf-head')&&c.querySelector('b')?.textContent==='循环')
    const loopRoot=()=>[...document.querySelectorAll('.wf-step')].filter(isLoopRoot).at(-1)
    if(!loopRoot()||document.querySelectorAll('.wf-step').length!==before+2) return {ok:false,step:'loop-add',count:document.querySelectorAll('.wf-step').length}
    const whileSel=[...loopRoot().querySelectorAll(':scope > label, :scope > .wf-row label')].find(l=>l.textContent.startsWith('循环条件'))?.querySelector('select')
    if(!whileSel||whileSel.value!=='') return {ok:false,step:'while-init',value:whileSel?.value}
    whileSel.value='contains'; whileSel.dispatchEvent(new Event('change')); await wait(60)
    const whileField=[...loopRoot().querySelectorAll(':scope > label, :scope > .wf-row label')].find(l=>l.textContent.startsWith('条件字段'))?.querySelector('input')
    const whileValue=[...loopRoot().querySelectorAll(':scope > label, :scope > .wf-row label')].find(l=>l.textContent.startsWith('比较值'))?.querySelector('input')
    if(!whileField||whileField.value!=='result'||!whileValue||whileValue.value!=='') return {ok:false,step:'while-fields',field:whileField?.value,value:whileValue?.value}
    whileField.value='summary'; whileField.dispatchEvent(new Event('input')); whileValue.value='完成'; whileValue.dispatchEvent(new Event('input')); await wait(60)
    if([...loopRoot().querySelectorAll(':scope > label, :scope > .wf-row label')].find(l=>l.textContent.startsWith('条件字段'))?.querySelector('input')?.value!=='summary') return {ok:false,step:'while-edit'}
    ;[...loopRoot().querySelectorAll(':scope > .wf-head .wf-actions button')].find(b=>b.textContent==='删除').click(); await wait(60)
    if(document.querySelectorAll('.wf-step').length!==before) return {ok:false,step:'loop-remove',count:document.querySelectorAll('.wf-step').length}
    typeSel.value='parallel'; typeSel.dispatchEvent(new Event('change')); await wait(40)
    ;[...document.querySelectorAll('button')].find(b=>b.textContent==='+ 添加到根').click(); await wait(60)
    const isParallelRoot=s=>[...s.children].some(c=>c.classList.contains('wf-head')&&c.querySelector('b')?.textContent==='并行执行')
    const parallelRoot=()=>[...document.querySelectorAll('.wf-step')].filter(isParallelRoot).at(-1)
    if(!parallelRoot()||document.querySelectorAll('.wf-step').length!==before+3) return {ok:false,step:'parallel-add',count:document.querySelectorAll('.wf-step').length}
    if(!parallelRoot().textContent.includes('并行分支 1')||!parallelRoot().textContent.includes('并行分支 2')) return {ok:false,step:'parallel-branches'}
    ;[...parallelRoot().querySelectorAll(':scope > .wf-branch button')].find(b=>b.textContent==='+ 添加并行分支').click(); await wait(60)
    if(!parallelRoot().textContent.includes('并行分支 3')) return {ok:false,step:'parallel-add-branch'}
    ;[...parallelRoot().querySelectorAll(':scope > .wf-head .wf-actions button')].find(b=>b.textContent==='删除').click(); await wait(60)
    if(document.querySelectorAll('.wf-step').length!==before) return {ok:false,step:'parallel-remove',count:document.querySelectorAll('.wf-step').length}
    ;[...document.querySelectorAll('button')].find(b=>b.textContent==='离线试运行').click()
    for(let i=0;i<60&&!text().includes('完成 · 步骤')&&!text().includes('试运行失败');i++) await wait(50)
    if(!text().includes('完成 · 步骤 6 · 模型调用 3 次 · 不调用真实模型')) return {ok:false,step:'run',result:document.querySelector('.wf-result')?.innerText}
    if(!text().includes('advice = 建议核对单号并回复')||!text().includes('summary = 已总结')||!text().includes('模型调用 model-1')) return {ok:false,step:'result',result:document.querySelector('.wf-result')?.innerText}
    if(!text().includes('条件判断 check-1')||!text().includes('循环 loop-1 · 第 2/2 次')) return {ok:false,step:'logs'}
    const back=[...document.querySelectorAll('header button')].find(b=>b.textContent==='返回工作台')
    if(!back) return {ok:false,step:'back'}
    back.click(); await wait(80)
    if(document.querySelector('.workflow')||!text().includes('选择业务')||![...document.querySelectorAll('button')].some(b=>b.textContent==='开始采集')) return {ok:false,step:'close'}
    return {ok:true}
  })()`)
  if(!workflowUi.ok) throw Error('流程编排检查失败 '+workflowUi.step+' '+JSON.stringify(workflowUi))
  console.log('PASS workflow visual editor and offline run')
  const workflowLive=await wc.executeJavaScript(`(async()=>{
    const wait=ms=>new Promise(r=>setTimeout(r,ms))
    const text=()=>document.body.innerText
    const open=[...document.querySelectorAll('header button')].find(b=>b.textContent==='流程编排')
    if(!open) return {ok:false,step:'open'}
    open.click(); await wait(80)
    if(!text().includes('可视化流程编排')||!text().includes('真实运行（只读）')) return {ok:false,step:'title'}
    if(!text().includes('保存流程')||!text().includes('运行模式')) return {ok:false,step:'tools'}
    const steps=[{id:'r1',type:'action',op:'read',args:{},saveAs:'text'}]
    const saved=await window.desk.workflowSave('冒烟流程',steps)
    if(saved.saved.name!=='冒烟流程'||saved.list.length!==1||saved.list[0].name!=='冒烟流程') return {ok:false,step:'save',saved}
    const list=await window.desk.workflowList()
    if(list.length!==1||list[0].name!=='冒烟流程') return {ok:false,step:'list',list}
    const loaded=await window.desk.workflowLoad('冒烟流程')
    if(loaded.name!=='冒烟流程'||loaded.steps.length!==1||loaded.steps[0].id!=='r1') return {ok:false,step:'load',loaded}
    const clickStep=[{id:'c1',type:'action',op:'click',args:{text:'按钮'},saveAs:'x'}]
    const readDenied=await window.desk.workflowRun('notepad','auto',{steps:clickStep,mode:'read',confirmed:false}).then(()=>'',e=>String(e.message||e))
    if(!readDenied.includes('只读模式禁止点击或输入操作')) return {ok:false,step:'readGuard',readDenied}
    const confirmDenied=await window.desk.workflowRun('notepad','auto',{steps:clickStep,mode:'operate',confirmed:false}).then(()=>'',e=>String(e.message||e))
    if(!confirmDenied.includes('操作模式需人工确认当前窗口与步骤')) return {ok:false,step:'confirmGuard',confirmDenied}
    const busyDenied=await window.desk.workflowRun('notepad','auto',{steps,mode:'operate',confirmed:true}).then(()=>'',e=>String(e.message||e))
    if(!busyDenied.includes('流程编排不可用')) return {ok:false,step:'smokeGuard',busyDenied}
    const remaining=await window.desk.workflowDelete('冒烟流程')
    if(remaining.length!==0) return {ok:false,step:'delete',remaining}
    const nameInput=document.querySelector('.wf-toolbar input[type=text]')
    if(!nameInput) return {ok:false,step:'nameInput'}
    nameInput.value='界面流程'; nameInput.dispatchEvent(new Event('input')); await wait(30)
    ;[...document.querySelectorAll('button')].find(b=>b.textContent==='保存流程').click()
    for(let i=0;i<40&&!text().includes('已保存流程 · 界面流程');i++) await wait(50)
    const savedSelect=[...document.querySelectorAll('.wf-toolbar label')].find(l=>l.textContent.includes('已保存流程'))?.querySelector('select')
    if(!savedSelect||savedSelect.value!=='界面流程') return {ok:false,step:'uiSave',value:savedSelect?.value,text:text().slice(-300)}
    ;[...document.querySelectorAll('button')].find(b=>b.textContent==='加载流程').click()
    for(let i=0;i<40&&!text().includes('已加载流程 · 界面流程');i++) await wait(50)
    if(!text().includes('已加载流程 · 界面流程')) return {ok:false,step:'uiLoad',text:text().slice(-300)}
    ;[...document.querySelectorAll('button')].find(b=>b.textContent==='真实运行（只读）').click()
    for(let i=0;i<40&&!text().includes('流程编排不可用');i++) await wait(50)
    if(!text().includes('流程编排不可用')) return {ok:false,step:'uiRun',text:text().slice(-300)}
    const back=[...document.querySelectorAll('header button')].find(b=>b.textContent==='返回工作台')
    back.click(); await wait(80)
    if(document.querySelector('.workflow')) return {ok:false,step:'uiClose'}
    return {ok:true}
  })()`)
  if(!workflowLive.ok) throw Error('流程真实运行接线检查失败 '+workflowLive.step+' '+JSON.stringify(workflowLive))
  console.log('PASS workflow persistence and live guards')
  const ok=await wc.executeJavaScript(`(async()=>document.querySelector('button') && document.body.innerText.includes('开始采集') && typeof require==='undefined' && typeof (await window.desk.status()).Dify==='boolean')()`)
  if(!ok) throw Error('界面或隔离验证失败')
  await wc.executeJavaScript(`window.desk.stop('notepad')`)
  if(win.isVisible()) throw Error('记事本不应自动回台')
  await wc.executeJavaScript(`window.desk.stop('zhongtong')`)
  if(!win.isVisible() || !win.isFocused()) throw Error('中通结束后工作台未回到前台')
  console.log('PASS return focus')
  const suggestUi=await wc.executeJavaScript(`(async()=>{
    const wait=ms=>new Promise(r=>setTimeout(r,ms))
    const text=()=>document.body.innerText
    const parts=()=>{
      const section=[...document.querySelectorAll('main section')].find(s=>s.querySelector('h3')?.textContent?.includes('知识库建议草稿'))
      return {section,input:section?.querySelector('input'),btn:section?[...section.querySelectorAll('button')].find(b=>b.textContent?.includes('生成建议草稿')):undefined}
    }
    const ask=async(query,until)=>{
      const {input,btn}=parts()
      if(!input||!btn) return false
      input.value=query; input.dispatchEvent(new Event('input')); await Promise.resolve()
      btn.click()
      for(let i=0;i<400&&!until(text());i++) await wait(50)
      return until(text())
    }
    const first=await ask('上海张江网点电话',t=>t.includes('已生成建议草稿（未发送）'))
    const t=text()
    const draftOk=first&&t.includes('branch-sh-01')&&t.includes('仅供参考，不自动发送')&&t.includes('本地模板')&&!t.includes('待模拟提交')
    const second=await ask('可以帮我预约体检吗',t=>t.includes('未生成：知识库未覆盖，请人工处理'))
    return {ok:draftOk&&second,draftOk,second,citation:t.includes('branch-sh-01')}
  })()`)
  if(!suggestUi.ok) throw Error('知识库建议草稿检查失败 '+JSON.stringify(suggestUi))
  console.log('PASS knowledge suggest draft')
  if(process.platform==='win32') for(const minimized of [false,true]){
    if(minimized) win.minimize()
    const other=spawn(fileURLToPath(new URL('../.venv/Scripts/python.exe',import.meta.url)),['-u','-c',`
import tkinter as tk, win32gui as gui, win32api, win32process
from pywinauto import Desktop
root=tk.Tk()
root.title('AIspider focus test')
root.update()
h=gui.GetAncestor(root.winfo_id(),2)
front=gui.GetForegroundWindow()
cur=win32api.GetCurrentThreadId()
active=win32process.GetWindowThreadProcessId(front)[0]
attached=False
if active and active!=cur:
  gui.PeekMessage(0,0,0,0)
  try:
    win32process.AttachThreadInput(cur,active,True)
    attached=True
  except Exception:
    pass
try:
  Desktop(backend='win32').window(handle=h).set_focus()
finally:
  if attached:
    win32process.AttachThreadInput(cur,active,False)
root.after(200,lambda:print(int(gui.GetForegroundWindow()==h)))
root.after(8000,root.destroy)
root.mainloop()`],{windowsHide:true,stdio:['ignore','pipe','inherit']})
    try {
      const [ready]=await Promise.race([once(other.stdout,'data'),once(other,'exit')])
      if(String(ready).trim()!=='1'||win.isFocused()) throw Error('外部窗口未获得前台')
      const originalFocus=win.focus, originalShow=win.show
      if(!minimized){win.focus=()=>{}; win.show=()=>{}}
      try {await wc.executeJavaScript(`window.desk.stop('zhongtong')`)}
      finally {win.focus=originalFocus; win.show=originalShow}
      await new Promise(r=>setTimeout(r,300))
      if(win.isMinimized()||!win.isFocused()||!await wc.executeJavaScript('document.hasFocus()')) throw Error('跨进程回台失败')
      console.log('PASS external focus minimized='+minimized)
    } finally {other.kill()}
  }
  const review=await wc.executeJavaScript(`(async()=>{
    const el=document.querySelector('select')
    el.value='zhongtong'; el.dispatchEvent(new Event('change')); await Promise.resolve()
    document.querySelector('nav button').click()
    for(let i=0;i<50&&!document.querySelector('.row select');i++) await new Promise(r=>setTimeout(r,30))
    const rows=document.querySelectorAll('.row select')
    if(rows.length!==2||document.querySelectorAll('.numbered').length!==2||!document.body.innerText.includes('已核对对话 0')) return false
    rows[1].value='客服';rows[1].dispatchEvent(new Event('change')); await Promise.resolve()
    return rows[0].value==='' && document.body.innerText.includes('已核对对话 1') && document.body.scrollWidth<=innerWidth
  })()`)
  if(!review) throw Error('同文候选核对失败')
  console.log('PASS candidate review')
  const savedView=await wc.executeJavaScript(`(async()=>{
    await new Promise(r=>setTimeout(r,120))
    const logs=localStorage.getItem('${RUN_LOGS_KEY}')
    const frame=localStorage.getItem('${LAST_FRAME_KEY}')
    if(!logs||!frame) return {ok:false,step:'stored',logs:!!logs,frame:!!frame}
    const parsedLogs=JSON.parse(logs), parsedFrame=JSON.parse(frame)
    if(parsedLogs.target!=='zhongtong'||parsedFrame.target!=='zhongtong') return {ok:false,step:'target',logTarget:parsedLogs.target,frameTarget:parsedFrame.target}
    if(!parsedLogs.logs.some(line=>String(line).includes('UIA · 2 条结果'))) return {ok:false,step:'logs-content',sample:parsedLogs.logs.slice(0,3)}
    if(!String(parsedFrame.image??'').startsWith('iVBORw0KGgo')||parsedFrame.rows?.length!==2||parsedFrame.marks?.length!==2||parsedFrame.candidates?.[1]?.side!=='客服') return {ok:false,step:'frame-content',image:!!parsedFrame.image,rows:parsedFrame.rows?.length,marks:parsedFrame.marks?.length,side:parsedFrame.candidates?.[1]?.side}
    return {ok:true}
  })()`)
  if(!savedView.ok) throw Error('日志与画面保存检查失败 '+JSON.stringify(savedView))
  await new Promise(r=>setTimeout(r,400))
  if(storageFlushes<1) throw Error('本地存储落盘刷新检查失败 '+JSON.stringify({storageFlushes}))
  console.log('PASS storage flush')
  await new Promise<void>((resolve,reject)=>{
    const timer=setTimeout(()=>reject(new Error('页面重启超时')),5000)
    wc.once('did-finish-load',()=>{clearTimeout(timer);resolve()})
    wc.reload()
  })
  const restoredView=await wc.executeJavaScript(`(async()=>{
    const wait=ms=>new Promise(r=>setTimeout(r,ms))
    for(let i=0;i<100&&(!document.querySelector('select')||!document.body.innerText.includes('UIA · 2 条结果'));i++) await wait(20)
    const logs=[...document.querySelectorAll('section.logs .scroll div')].map(el=>el.textContent??'')
    const image=document.querySelector('.screen img')
    const markers=document.querySelectorAll('.screen .shot i')
    const text=document.body.innerText
    if(!logs.some(line=>line.includes('UIA · 2 条结果'))||!image||!String(image.getAttribute('src')).startsWith('data:image/png;base64,iVBORw0KGgo')||markers.length!==2) return {ok:false,step:'restore',logs:logs.slice(0,3),image:!!image,markers:markers.length}
    if(!text.includes('候选 2 · 已核对对话 1')) return {ok:false,step:'candidate',snapshot:text.slice(0,300)}
    if(!text.includes('采集画面与文字仅留在本机（不上传）')) return {ok:false,step:'wording',snapshot:text.slice(0,200)}
    const select=document.querySelector('select')
    select.value='notepad'; select.dispatchEvent(new Event('change')); await Promise.resolve(); await wait(150)
    const nextLogs=JSON.parse(localStorage.getItem('${RUN_LOGS_KEY}')??'{}')
    const nextFrame=localStorage.getItem('${LAST_FRAME_KEY}')
    if(nextLogs.target!=='notepad'||(nextLogs.logs??[]).some(line=>String(line).includes('UIA · 2 条结果'))||nextFrame!==null) return {ok:false,step:'switch', target:nextLogs.target, frame:nextFrame}
    return {ok:true}
  })()`)
  if(!restoredView.ok) throw Error('重启日志与画面恢复检查失败 '+JSON.stringify(restoredView))
  console.log('PASS restored logs and frame')
  const probe=worker()
  try {if(await probe.call('ping')!=='就绪') throw Error('worker 未就绪')} finally {probe.close()}
  console.log('PASS Vue + isolated preload + worker ping')
  app.quit()
}).catch(error=>{console.error(error);app.exit(1)})
