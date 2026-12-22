export function kefuInput(goal:string,order:string,rows:{side:string;text:string}[]){
  const latest=rows.findLast(row=>row.side==='客服')?.text
  const history=rows.slice(-12).map(row=>`${row.side}：${row.text}`).join('\n')
  return [`目标：${goal}`,`订单号：${order}`,`客服最新消息：${latest||'（客服尚未发言，请主动提问，不索要订单号）'}`,
    '最近对话记录：',history||'（暂无）'].join('\n')
}
