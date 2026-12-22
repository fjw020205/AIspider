import {contextBridge,ipcRenderer} from 'electron'
import type {Target,Method,Frame} from './capture.ts'
import type {apps} from './apps.ts'
import type {Snapshot} from '../src/loop.ts'
import type {TaskRecord} from '../src/taskStore.ts'
import type {ModelCallRow,ModelCallSummary} from '../src/modelLog.ts'
export type ModelCallMonitor={rows:ModelCallRow[],summary:ModelCallSummary}
export type FlowConfig={goal:string,order?:string,method:Method,maxTurns:number,timeoutMs:number,resumeFrom?:string,confirmed?:boolean}
export type FlowEvent=
  |{kind:'log',message:string}
  |{kind:'progress',phase?:string,rows?:{side:string,text:string}[]}
  |{kind:'result',status:'done'|'manual',reason:string,phase:string,sent:string[],transferAttempts:number,transferConfirmed:boolean,modelCalls:number,control:string,issue?:string,guide?:string}
  |{kind:'error',message:string,control:string,status?:string,issue?:string,guide?:string}
const api={
  businesses:():Promise<ReturnType<typeof apps.list>>=>ipcRenderer.invoke('desk','businesses'),
  simulate:(name:string,scenario:string):Promise<void>=>ipcRenderer.invoke('desk','simulate',name,scenario),
  cancelSimulation:():Promise<void>=>ipcRenderer.invoke('desk','cancelSimulation'),
  step:():Promise<(Snapshot & {calls:number})|null>=>ipcRenderer.invoke('desk','step'),
  onStage:(listen:(message:string)=>void)=>{ipcRenderer.on('stage',(_,message:string)=>listen(message))},
  onFlow:(listen:(event:FlowEvent)=>void)=>{ipcRenderer.on('flow',(_,event:FlowEvent)=>listen(event))},
  start:(name:Target,method:Method):Promise<Frame>=>ipcRenderer.invoke('desk','start',name,method),
  next:():Promise<Frame>=>ipcRenderer.invoke('desk','next'),
  history:():Promise<TaskRecord[]>=>ipcRenderer.invoke('desk','history'),
  modelCalls:():Promise<ModelCallMonitor>=>ipcRenderer.invoke('desk','modelCalls'),
  flowStart:(name:Target,config:FlowConfig):Promise<boolean>=>ipcRenderer.invoke('desk','flowStart',name,'auto',config),
  flowControl:(name:Target,action:'pause'|'resume'|'stop'|'takeover'):Promise<string>=>ipcRenderer.invoke('desk','flowControl',name,action),
  stop:(name:Target):Promise<boolean>=>ipcRenderer.invoke('desk','stop',name),
  check:(name:string):Promise<string>=>ipcRenderer.invoke('desk','check',name),
  clearLogin:(name:Target):Promise<boolean>=>ipcRenderer.invoke('desk','clearLogin',name),
  status:():Promise<Record<string,boolean>>=>ipcRenderer.invoke('desk','status')
}
contextBridge.exposeInMainWorld('desk',api)
declare global {interface Window {desk:typeof api}}
