import {spawn, spawnSync} from 'node:child_process'
import {createInterface} from 'node:readline'
import type {Readable} from 'node:stream'
import {fileURLToPath} from 'node:url'

export function codePageEncoding(output:string) {
  const match=/\d{3,5}/.exec(output)
  const cp=match?Number(match[0]):0
  return cp>0&&cp!==65001?`cp${cp}:replace`:'utf-8:replace'
}

export function stderrEncoding() {
  if (process.platform !== 'win32') return 'utf-8:replace'
  try {
    const out=spawnSync(process.env.ComSpec || 'cmd.exe', ['/d','/c','chcp'], {encoding:'latin1', windowsHide:true, timeout:2000})
    return codePageEncoding(String(out.stdout || ''))
  } catch { return 'utf-8:replace' }
}

export function forwardStderr(source:Readable, target:{write(chunk:Uint8Array|string):unknown}) {
  source.on('data', (chunk:Buffer|string) => {
    try { target.write(chunk) } catch {}
  })
}

export function worker(encoding = stderrEncoding()) {
  const root = fileURLToPath(new URL('../', import.meta.url))
  const child = spawn(root + '.venv/Scripts/python.exe', ['-X','utf8','-u','python/worker.py'], {
    cwd:root, windowsHide:true, stdio:['pipe','pipe','pipe'],
    env:{...Object.fromEntries(Object.entries(process.env).filter(([k])=>!k.match(/^(DIFY|VISION|DEEPSEEK)_/i))), AISPIDER_STDERR_ENCODING:encoding}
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
