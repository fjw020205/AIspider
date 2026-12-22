import {messageBody} from './dify.ts'

export type NodeRow={id:string,zone:'bubble'|'fixed',side:'我方'|'客服'|'未知',text:string}
export type Phase='主动咨询'|'等待回复'|'理解回复'|'继续追问'|'判断结束'|'人工接管'
type Port={
  read:(visual:boolean)=>NodeRow[]|null
  generate:(history:NodeRow[])=>string|null
  draft:(text:string)=>string
  stopAfterReceipt?:string
  submit:()=>void
}
export type Snapshot={rows:NodeRow[],status:string,method:string,phase:Phase,draft?:string}

function bubbles(nodes:NodeRow[]|null){
  if(!nodes) return null
  const rows=nodes.filter(n=>n.zone==='bubble')
  if(rows.some(r=>!r.id||!r.text.trim()||r.side==='未知')||new Set(rows.map(r=>r.id)).size!==rows.length) return null
  return rows
}
const same=(a:NodeRow[],b:NodeRow[])=>JSON.stringify(a)===JSON.stringify(b)
export function* loop(port:Port):Generator<Snapshot,void>{
  let rows:NodeRow[]=[], method='控件', reason='无读取权限'
  const show=(status:string,phase:Phase)=>({rows,status,method,phase})
  function read(){
    method='控件'
    const controls=bubbles(port.read(false))
    if(controls) return controls
    method='控件 → 本地视觉'
    const visual=bubbles(port.read(true))
    if(!visual) {reason='无法确认对话区域或方向'; throw Error()}
    return visual
  }
  try {
    rows=read()
    yield show('已建立基线','主动咨询')
    for(let turn=0;turn<5;turn++){
      const replying=turn>0
      if(replying){
        let candidate:NodeRow[]|undefined
        for(let tick=0;tick<6;tick++){
          const next=read()
          reason='对话记录变化'
          if(!same(next.slice(0,rows.length),rows)) throw Error()
          if(next.length>rows.length){
            if(next.slice(rows.length).some(n=>n.side!=='客服')) throw Error()
            if(candidate && same(candidate,next)){
              rows=next
              yield show('新消息已核对','理解回复')
              break
            }
            candidate=next
            yield {...show('等待再次核对','等待回复'),rows:next}
          } else {
            candidate=undefined
            yield show('等待客服','等待回复')
          }
          if(tick===5){reason='等待超时'; throw Error()}
        }
      }
      reason='工作流失败或输出被拦截'
      const raw=port.generate(rows)
      if(raw==='[MANUAL]') reason='工作流要求人工核对'
      const text=messageBody(raw)
      if(text===null){yield show('目标完成','判断结束'); return}
      const nextPhase:Phase=replying?'继续追问':'主动咨询'
      yield show('模拟回复已生成',nextPhase)
      reason='生成期间对话改变'
      if(!same(read(),rows)) throw Error()
      reason='草稿核对失败'
      if(port.draft(text)!==text) throw Error()
      yield {...show('模拟草稿已核对',nextPhase),draft:text}
      reason='提交前对话改变'
      if(!same(read(),rows)) throw Error()
      reason='发送回读失败，不重发'
      port.submit()
      const after=read(), last=after.at(-1)
      if(after.length!==rows.length+1 || !same(after.slice(0,-1),rows) || last?.side!=='我方' || last.text!==text) throw Error()
      rows=after
      if(text===port.stopAfterReceipt){yield show('已报单号，停止','判断结束'); return}
      yield show(`第 ${turn+1} 轮模拟发送已回读`,replying?'继续追问':'等待回复')
    }
    yield show('已达五轮上限','判断结束')
  } catch {yield show('人工接管 · '+reason,'人工接管')}
}
