import type {Driver} from '../targets.ts'
import {createEngine} from '../engine.ts'
export async function run(driver:Driver,mode:string){
  if(mode!=='read') throw Error('记事本示例只读')
  const engine=createEngine(driver)
  await engine.locate({title:'记事本|Notepad',className:'Notepad'})
  const items=await engine.recognize({
    area:[0,.16,1,.93],
    accept:item=>(item.role==='Text'||item.role==='OCR')&&!!item.text.trim()
  })
  console.log(items)
}
