import {mkdirSync,readFileSync,renameSync,rmSync,writeFileSync} from 'node:fs'
import {homedir} from 'node:os'
import {dirname,join} from 'node:path'
import {validateWorkflow} from './workflow.ts'
import type {WorkflowStep} from './workflow.ts'
import {validateWorkflowRun} from './workflowRun.ts'

export type SavedWorkflow={name:string;steps:WorkflowStep[];updatedAt:string}

const MAX_SAVED=50
const NAME_MAX=40

export function defaultWorkflowFile(env:NodeJS.ProcessEnv=process.env){
  const custom=env.AISPIDER_WORKFLOW_FILE?.trim()
  if(custom) return custom
  const local=env.LOCALAPPDATA?.trim()||join(homedir(),'.local','share')
  return join(local,'AIspider','workflows.json')
}

function isRecord(value:unknown):value is Record<string,unknown>{
  return typeof value==='object'&&value!==null&&!Array.isArray(value)
}

function readAll(file:string):SavedWorkflow[]{
  let raw:string
  try{
    raw=readFileSync(file,'utf8')
  }catch(error){
    if((error as NodeJS.ErrnoException)?.code==='ENOENT') return []
    throw Error('流程文件格式无效')
  }
  let data:unknown
  try{
    data=JSON.parse(raw)
  }catch{
    throw Error('流程文件格式无效')
  }
  if(!Array.isArray(data)) throw Error('流程文件格式无效')
  const names=new Set<string>()
  const rows:SavedWorkflow[]=[]
  for(const item of data){
    if(!isRecord(item)||typeof item.name!=='string'||!item.name.trim()||!Array.isArray(item.steps)) throw Error('流程文件格式无效')
    if(names.has(item.name)) throw Error('流程名称重复')
    names.add(item.name)
    try{
      validateWorkflow(item.steps)
    }catch{
      throw Error('流程文件格式无效')
    }
    const updatedAt=typeof item.updatedAt==='string'&&item.updatedAt?item.updatedAt:''
    rows.push({name:item.name,steps:item.steps as WorkflowStep[],updatedAt})
  }
  return rows
}

function writeAll(file:string,rows:SavedWorkflow[]){
  mkdirSync(dirname(file),{recursive:true})
  const temp=`${file}.tmp-${process.pid}-${Date.now()}`
  try{
    writeFileSync(temp,JSON.stringify(rows,null,2),'utf8')
    renameSync(temp,file)
  }catch(error){
    try{rmSync(temp,{force:true})}catch{}
    throw error
  }
}

export function createWorkflowStore(file:string=defaultWorkflowFile()){
  return {
    list():SavedWorkflow[]{
      return readAll(file)
    },
    get(name:string):SavedWorkflow{
      const clean=typeof name==='string'?name.trim():''
      const found=readAll(file).find(row=>row.name===clean)
      if(!found) throw Error('流程不存在')
      return found
    },
    save(name:string,steps:unknown):SavedWorkflow{
      const clean=typeof name==='string'?name.trim():''
      if(!clean||clean.length>NAME_MAX) throw Error('流程名称需为 1–40 个字符')
      const validated=validateWorkflowRun({steps,mode:'operate',confirmed:true}).steps
      const rows=readAll(file)
      const updatedAt=new Date().toISOString()
      const index=rows.findIndex(row=>row.name===clean)
      if(index>=0){
        const saved={name:clean,steps:validated,updatedAt}
        rows[index]=saved
        writeAll(file,rows)
        return saved
      }
      if(rows.length>=MAX_SAVED) throw Error('最多保存 50 个流程')
      const saved={name:clean,steps:validated,updatedAt}
      rows.push(saved)
      writeAll(file,rows)
      return saved
    },
    remove(name:string){
      const clean=typeof name==='string'?name.trim():''
      const rows=readAll(file)
      const index=rows.findIndex(row=>row.name===clean)
      if(index<0) throw Error('流程不存在')
      rows.splice(index,1)
      writeAll(file,rows)
      return true
    }
  }
}
