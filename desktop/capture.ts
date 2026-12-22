import {apps} from './apps.ts'
import type {Driver,Item} from '../src/targets.ts'
export type Target = string
export type Method = 'auto'|'uia'|'ocr'
export function reader(driver:Driver, name:Target, method:Method,log:(message:string)=>void=()=>{},catalog=apps,policy:'reuse-only'|'start'='reuse-only') {
  const {bind,area,sender,review,capture={}}=catalog.get(name)
  if(!['auto','uia','ocr'].includes(method)) throw Error('未知识别策略')
  const [l,t,r,b]=area
  let bound=false
  const seen=new Set<string>()
  let previous:Map<string,string>|undefined
  return async function readFrame(){
    if(!bound){
      await bind(driver,log,policy)
      log('目标已绑定，正在本地读取')
      bound=true
    }
    const image:string=await driver.call('crop',{area})
    const time=Date.now()
    const scanArgs:Record<string,unknown>={area}
    if(capture.bubbles) scanArgs.bubbles=true
    if(capture.dialogueOnly) scanArgs.dialogueOnly=true
    const controls:Item[]=method==='ocr'?[]:await driver.call('scan',scanArgs)
    let items=controls.filter(i=>i.role==='Text' && i.text.trim())
    const empty=!items.length
    if(capture.filterSuggestions){
      const total=items.length
      items=items.filter(i=>!i.suggestion)
      if(total!==items.length) log(`已排除 ${total-items.length} 条推荐菜单文字`)
    }
    const clipped=!!capture.bubbles&&items.some(i=>i.clipped)
    const timeOnly=!!capture.bubbles&&items.length>0&&items.every(i=>!i.bubbleId&&/^(?:(?:今天|昨天)\s*)?\d{1,2}:\d{2}(?::\d{2})?$/.test(i.text.trim()))
    const fallback=method==='auto'&&(empty||clipped||timeOnly)
    const ocr=method==='ocr'||fallback
    if(ocr){
      const ocrArgs:Record<string,unknown>={area}
      if(capture.excludeSuggestions) ocrArgs.excludeSuggestions=true
      if(capture.dialogueOnly) ocrArgs.dialogueOnly=true
      items=await driver.call('ocr',ocrArgs)
      if(capture.filterSuggestions) log((clipped?'气泡截断，':'')+(items.length?'本地识别方向未知':'未识别到文字')+'，请人工核对')
    }
    const marks=(ocr?[...controls,...items]:controls).map(({role,x,y})=>({role,x:(x-l)/(r-l),y:(y-t)/(b-t)}))
    items.sort((a,b)=>a.y-b.y)
    const groups=new Map<string,Item>()
    if(capture.mergeBubbles&&!ocr){
      const merged:Item[]=[]
      for(const item of items){
        const id=item.bubbleId
        if(item.clipped||!id||!item.hint){merged.push(item);continue}
        const first=groups.get(id)
        if(first){
          if(first.hint!==item.hint) delete first.hint
          first.text+='\n'+item.text.trim()
        }
        else {
          const copy={...item}
          groups.set(id,copy)
          merged.push(copy)
        }
      }
      items=merged
    }
    const current=new Map<string,string>()
    const rows=items.map(item=>{
      const text=item.text.trim(), id=item.bubbleId
      if(!id||!item.hint||groups.get(id)!==item) return {text,sender:sender(item)}
      const signature=item.hint+'\n'+text
      current.set(id,signature)
      const fresh=!!previous&&!seen.has(id)&&previous.get(id)===signature
      if(!previous||fresh) seen.add(id)
      return {text,sender:item.hint!,fresh}
    })
    // 空帧打断连续确认，但不能充当首次历史基线。
    if(previous || current.size) previous=current
    const candidates=review?items.map(({x,y})=>({x:(x-l)/(r-l),y:(y-t)/(b-t),side:'' as ''|'我方'|'客服'|'非对话'})):undefined
    return {time,image,marks,rows,candidates,method:fallback?'UIA → 本地 OCR':ocr?'本地 OCR':clipped?'UIA · 截断待核对':'UIA'}
  }
}
export type Frame=Awaited<ReturnType<ReturnType<typeof reader>>>

