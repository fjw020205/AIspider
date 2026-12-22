import type {NodeRow} from '../loop.ts'
import {kefuInput,outputIssue,workflowOutput} from '../dify.ts'

function refusalReply(rows:NodeRow[],order:string){
  const latest=rows.at(-1)?.text
  if(!rows.some(r=>r.side==='客服' && r.text==='人工客服已接入')) return '人工客服'
  if(!rows.some(r=>r.side==='我方' && r.text===order)) return order
  if(latest==='请问有什么问题？') return '站点拒收电商件，麻烦协调接收'
  if(latest==='是否需要登记投诉？') return '需要，麻烦帮我登记'
  if(latest==='已登记站点拒收投诉') return '[DONE]'
  return '[MANUAL]'
}

export function demo(mode:string){
  const refusal=mode==='refusal'||mode==='manual'
  const tracking=mode==='tracking'
  const order=tracking?'700000000016':'MOCK-001'
  const responses=['人工客服已接入',mode==='manual'?'请提供验证码':'请问有什么问题？','是否需要登记投诉？','已登记站点拒收投诉']
  const screen:NodeRow[]=[{zone:'fixed',id:'banner',text:'你好',side:'未知'}]
  const sent:string[]=[], calls:{input:string,output:string,ms:number,tokens:number}[]=[]
  let pending='',draft='',generated=false,visualReads=0
  function add(side:NodeRow['side'],text:string){
    screen.push({zone:'bubble',id:String(screen.length),side,text})
  }
  return {
    stopAfterReceipt:tracking?order:undefined,
    calls,sent,get visualReads(){return visualReads},
    read(visual:boolean){
      if(mode==='denied') throw Error()
      if(visual) visualReads++
      if(mode==='empty'||(!visual && mode==='vision')) return null
      if(mode==='changed' && generated && screen.length===1) add('客服','还有其他问题吗？')
      const frame=screen.slice()
      if(pending){add(mode==='unknown'?'未知':'客服',pending); pending=''}
      return frame
    },
    generate(rows:NodeRow[]){
      const start=Date.now()
      const latest=rows.at(-1)?.text
      const goal=refusal?'站点拒收电商件，协调接收或登记投诉':'查询配送进度'
      const inputs={kefuinput:kefuInput(goal,order,rows)}
      const output=tracking?(!rows.length?'请问我的快递到哪里了？':
        rows.at(-1)?.side==='客服'&&latest==='请提供快递单号'?order:'[MANUAL]'):
        refusal?refusalReply(rows,order):mode==='bad'?'<think>':!rows.length?'你好，请问模拟订单目前到哪里了？':
        latest==='你好'?'麻烦查一下 MOCK-001 的配送进度。':mode==='limit'?'请问还有新的进度吗？':'[DONE]'
      const data={status:mode==='failure'?'failed':'succeeded',outputs:{output}}
      calls.push({input:inputs.kefuinput,output,ms:Date.now()-start,tokens:0})
      generated=true
      const raw=workflowOutput({data})
      if(raw==='[DONE]') return null
      if(outputIssue(raw)||raw.length>500||/[\r\n\t]|kefuinput|\[DONE\]|^(系统识别|内部规则|判断|判定|识别要点|规则|输出要求|任务说明)[：:]/i.test(raw)||(!rows.length&&/请(提供|输入|告知|发送)/.test(raw))) throw Error()
      return raw.trim()
    },
    draft(text:string){draft=text; return mode==='draft'?'':draft},
    submit(){
      sent.push(draft)
      if(mode==='receipt') return
      add('我方',draft)
      if(tracking) pending=sent.length===1?'请提供快递单号':''
      else if(refusal) pending=responses[sent.length-1]
      else if(mode!=='timeout') pending=sent.length===1?'你好':'模拟订单正在派送中。'
    }
  }
}
