import {spawn} from 'node:child_process'
import {createInterface} from 'node:readline'
import type {Readable} from 'node:stream'
import {fileURLToPath} from 'node:url'

export function forwardStderr(source:Readable, target:{write(chunk:string):unknown}) {
  source.setEncoding('utf8')
  source.on('data', (chunk:string) => {
    try { target.write(chunk) } catch {}
  })
}

export function worker() {
  const root = fileURLToPath(new URL('../', import.meta.url))
  const child = spawn(root + '.venv/Scripts/python.exe', ['-X','utf8','-u','python/worker.py'], {
    cwd:root, windowsHide:true, stdio:['pipe','pipe','pipe'],
    env:Object.fromEntries(Object.entries(process.env).filter(([k])=>!k.match(/^(DIFY|VISION|DEEPSEEK)_/i)))
  })
  if (child.stderr) forwardStderr(child.stderr, process.stderr)
  const lines = createInterface({input:child.stdout})[Symbol.asyncIterator]()
  let id=0, busy=false, failure:Error|undefined, closing=false
  function close(){
    if(closing||child.exitCode!==null) return
    closing=true
    try{child.stdin.end()}catch{}
    const timer=setTimeout(()=>{if(child.exitCode===null)try{child.kill()}catch{}},1500)
    child.once('exit',()=>clearTimeout(timer))
  }
  child.on('error', e=>{failure=e; close()})
  child.stdin.on('error', e=>{failure=e; close()})
  async function call(action:string, args:Record<string,unknown>={}) {
    if (busy || child.killed) throw failure ?? Error('执行器忙或已停止')
    busy=true
    const timer=setTimeout(()=>{failure=Error('执行器超时，未重试');close()},45000)
    try {
      child.stdin.write(JSON.stringify({...args,action,id:++id})+'\n')
      const line=await lines.next()
      if(line.done) throw failure ?? Error('Python 已退出，请检查依赖')
      const reply=JSON.parse(line.value)
      if(reply.id!==id) throw Error('响应序号不匹配')
      if(reply.error) throw Error(reply.error)
      return reply.result
    } finally {clearTimeout(timer);busy=false}
  }
  return {call,close}
}
