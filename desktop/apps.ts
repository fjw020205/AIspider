import {unlink} from 'node:fs/promises'
import type {Driver,Item} from '../src/targets.ts'
import type {FlowResult} from '../src/flow.ts'
import {enter,runFlowTarget,type FlowRunOptions} from '../src/targets/zhongtong.ts'
import {demo} from '../src/targets/zhongtongMock.ts'

export type CaptureProfile={
  bubbles?:boolean,dialogueOnly?:boolean,excludeSuggestions?:boolean,filterSuggestions?:boolean,mergeBubbles?:boolean
}
export type FlowProfile={
  order?:boolean,goalLabel?:string,goalPlaceholder?:string,orderLabel?:string,orderPlaceholder?:string,
  confirmLabel?:string,confirmError?:string,preview?:boolean,
  run:(driver:Driver,options:FlowRunOptions)=>Promise<FlowResult>
}
export type Business={
  id:string,label:string,hint:string,area:[number,number,number,number]
  actArea?:[number,number,number,number]
  countdown?:number,returnFocus?:boolean,notice?:string,review?:boolean,capture?:CaptureProfile,flow?:FlowProfile
  bind:(driver:Driver,log:(text:string)=>void,policy:'reuse-only'|'start')=>Promise<void>
  sender:(item:Item)=>string
  clearLogin?:(driver?:Driver)=>Promise<boolean>
  simulation?:{scenarios:Record<string,string>,note:string,create:typeof demo}
}
export function registry(entries:Business[]){
  const byId=new Map(entries.map(entry=>[entry.id,entry]))
  if(byId.size!==entries.length) throw Error('重复业务标识')
  return {
    get(id:string){
      const entry=byId.get(id)
      if(!entry) throw Error('未知目标')
      return entry
    },
    list(){
      return entries.map(({bind,sender,clearLogin,simulation,flow,actArea,...info})=>{
        const {run,...flowConfig}=flow??{} as FlowProfile
        return {
          ...info,
          ...(flow?{flow:flowConfig}:{}),
          ...(clearLogin?{loginReset:true}:{}),
          ...(simulation?{simulation:{scenarios:simulation.scenarios,note:simulation.note}}:{})
        }
      })
    }
  }
}
export const builtins:Business[]=[
  {id:'notepad',label:'Windows 记事本',hint:'开始或继续后，5 秒内切换前台',countdown:5,area:[0,.16,1,.93],actArea:[0,0,1,1],
    async bind(driver){await driver.call('bind',{target:{title:'记事本|Notepad',className:'Notepad',dirtyMark:true}})},sender:()=> '正文'},
  {id:'zhongtong',label:'中通客服',hint:'优先复用标签和浏览器登录态 · 无可用页面时自动进入官网客服',returnFocus:true,area:[.2,.22,.97,.74],actArea:[.2,.74,.98,1],
    review:true,capture:{bubbles:true,dialogueOnly:true,excludeSuggestions:true,filterSuggestions:true,mergeBubbles:true},
    flow:{order:true,goalLabel:'咨询目标',goalPlaceholder:'例如：查询网点电话',orderLabel:'快递单号（可选）',orderPlaceholder:'仅查件任务填写',
      confirmLabel:'我已核对当前客服页面与对话',confirmError:'请先核对当前客服页面与对话，再继续历史任务',preview:true,run:runFlowTarget},
    notice:'对照画面编号，仅给对话气泡选择方向。标注只在当前画面有效，不触发发送。',bind:enter,
    sender:()=> '未知',
    clearLogin:driver=>driver?driver.call('clear_login_state'):unlink(process.env.LOCALAPPDATA+'/AIspider/zhongtong/login-state.json').then(()=>true).catch((error:NodeJS.ErrnoException)=>{if(error.code==='ENOENT') return false; throw error}),
    simulation:{create:demo,note:'固定欢迎栏：你好（非对话）',scenarios:{normal:'正常对话',tracking:'查件报号即停',refusal:'站点拒收投诉',manual:'索要验证码转人工',vision:'控件缺失',unknown:'方向不明',empty:'两路不可用',bad:'输出异常',draft:'草稿不符',changed:'生成时有新消息',denied:'读取被拒',failure:'工作流失败',limit:'五轮上限',receipt:'回读失败',timeout:'等待超时'}}}
]
export const apps=registry(builtins)
export async function runBusinessFlow(driver:Driver,id:string,options:FlowRunOptions,catalog=apps){
  const flow=catalog.get(id).flow
  if(!flow) throw Error('该业务不支持自动流程')
  return flow.run(driver,options)
}
