import type {Frame} from './capture.ts'
import {kefuInput} from '../src/kefu.ts'

export function preview(frame:Frame){
  if(!frame.candidates || frame.candidates.some(row=>!row.side)) return '请先核对全部候选'
  const rows=reviewed(frame).map(({sender,text})=>({side:sender,text}))
  if(!rows.length) return '当前画面无已确认对话。开场示例：请问我的快递到哪里了？'
  return kefuInput('查询配送进度','700000000016',rows)
}

export function reviewed(frame:Frame){
  return frame.candidates?.flatMap(({side},i)=>side==='我方'||side==='客服'?[{sender:side,text:frame.rows[i].text}]:[])??[]
}
