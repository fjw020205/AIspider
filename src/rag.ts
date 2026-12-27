import {execFileSync} from 'node:child_process'
import {existsSync} from 'node:fs'
import path from 'node:path'
import {fileURLToPath} from 'node:url'

export interface RagHit {
  id: string
  title: string
  type: string
  city: string
  phone: string
  content: string
  score: number
  bm25Score: number
  vectorScore: number
}

export interface RagResult {
  query: string
  mode: 'bm25' | 'vector' | 'hybrid' | string
  refused: boolean
  reason: string
  tokenizer: string
  embedder: string
  hits: RagHit[]
}

export interface RetrieveOptions {
  mode?: 'bm25' | 'vector' | 'hybrid'
  topK?: number
  city?: string
  entryType?: string
}

export type Retriever = (query: string, opts?: RetrieveOptions) => RagResult

const ROOT = fileURLToPath(new URL('..', import.meta.url))

export function pythonExe(){
  const candidates = process.platform === 'win32'
    ? [path.join(ROOT, '.venv', 'Scripts', 'python.exe'), path.join(ROOT, 'python.exe')]
    : [path.join(ROOT, '.venv', 'bin', 'python'), path.join(ROOT, '.venv', 'bin', 'python3')]
  for(const candidate of candidates){ if(existsSync(candidate)) return candidate }
  return process.platform === 'win32' ? 'python' : 'python3'
}

export function retrieveLocal(query: string, opts: RetrieveOptions = {}): RagResult {
  const script = path.join(ROOT, 'python', 'rag.py')
  const args = [script, 'retrieve', '--query', query, '--mode', opts.mode ?? 'hybrid', '--topK', String(opts.topK ?? 3)]
  if(opts.city) args.push('--city', opts.city)
  if(opts.entryType) args.push('--type', opts.entryType)
  let stdout = ''
  try{
    stdout = execFileSync(pythonExe(), args, {
      cwd: ROOT,
      encoding: 'utf-8',
      timeout: 20000,
      windowsHide: true,
      maxBuffer: 2 * 1024 * 1024,
      env: {...process.env, PYTHONIOENCODING: 'utf-8'}
    })
  }catch(error){
    const detail = error instanceof Error ? error.message : String(error)
    throw Error(`本地知识库检索失败：${detail}`)
  }
  const line = stdout.trim().split(/\r?\n/).filter(Boolean).pop() ?? ''
  try{
    return JSON.parse(line) as RagResult
  }catch{
    throw Error('本地知识库检索返回了无法解析的结果')
  }
}
