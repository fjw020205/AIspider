import {readFileSync} from 'node:fs'
import {outputIssue} from './dify.ts'
import {draftIssue} from './safety.ts'
import {retrieveLocal, type RagHit, type RagResult, type Retriever} from './rag.ts'
import {writeTraceEvent} from './observability.ts'

export const PROMPT_VERSION = 'suggest-reply-v1'

export interface SuggestCitation {
  id: string
  title: string
  content: string
  phone?: string
}

export interface SuggestResult {
  ok: boolean
  draft?: string
  citations?: SuggestCitation[]
  hits?: RagHit[]
  reason?: string
  promptVersion: string
  modelUsed: boolean
  mode?: string
  warning?: string
}

export interface SuggestOptions {
  retrieve?: Retriever
  model?: (prompt: string) => Promise<string>
  topK?: number
  mode?: 'bm25' | 'vector' | 'hybrid'
  traceId?: string
  taskId?: string
}

export function loadSuggestPrompt(){
  return readFileSync(new URL('../prompts/suggest-reply-v1.md', import.meta.url), 'utf-8')
}

function formatEntries(hits: RagHit[]){
  return hits.map((hit, index) => {
    const phone = hit.phone ? `（电话：${hit.phone}）` : ''
    return `[${index + 1}] ${hit.title}${phone}：${hit.content.slice(0, 400)}`
  }).join('\n')
}

export function buildSuggestPrompt(query: string, hits: RagHit[]){
  const rules = loadSuggestPrompt().trim()
  return `${rules}\n\n【知识库条目】\n${formatEntries(hits)}\n【客户问题】${query.slice(0, 300)}\n【建议草稿】`
}

export async function suggestDraft(query: string, opts: SuggestOptions = {}): Promise<SuggestResult> {
  const text = (query ?? '').trim()
  const base = {promptVersion: PROMPT_VERSION, modelUsed: false}
  const started = Date.now()
  const traceId = opts.traceId?.trim()
  const trace = (kind: 'rag' | 'draft', phase: string, status: 'ok' | 'blocked' | 'error', detail: string | undefined, durationMs: number) => {
    if(traceId) writeTraceEvent({traceId, taskId: opts.taskId, kind, phase, status, durationMs, detail})
  }
  const finish = (result: SuggestResult, status: 'ok' | 'blocked' | 'error', detail?: string) => {
    trace('draft', '建议草稿', status, detail ?? result.reason, Date.now() - started)
    return result
  }
  if(!text) return finish({...base, ok: false, reason: '问题为空，请先输入要咨询的内容'}, 'blocked', '问题为空')
  if(text.length > 1000) return finish({...base, ok: false, reason: '问题过长，请缩短到 1000 字以内'}, 'blocked', '问题过长')

  let result: RagResult
  const ragStart = Date.now()
  try{
    result = (opts.retrieve ?? retrieveLocal)(text, {topK: opts.topK ?? 3, mode: opts.mode ?? 'hybrid'})
  }catch(error){
    const reason = error instanceof Error ? error.message : String(error)
    trace('rag', '知识检索', 'error', reason, Date.now() - ragStart)
    return finish({...base, ok: false, reason}, 'error', reason)
  }
  const ragRefused = result.refused || !result.hits?.length
  trace('rag', '知识检索', ragRefused ? 'blocked' : 'ok',
    ragRefused ? (result.reason || '知识库未覆盖，请人工处理') : `命中 ${result.hits.length} 条：${result.hits.map(hit => hit.id).join('、')}`,
    Date.now() - ragStart)
  if(ragRefused){
    const reason = result.reason || '知识库未覆盖，请人工处理'
    return finish({...base, ok: false, reason, hits: [], citations: [], mode: result.mode}, 'blocked', reason)
  }

  const hits = result.hits.slice(0, opts.topK ?? 3)
  const citations: SuggestCitation[] = hits.map(hit => ({
    id: hit.id, title: hit.title, content: hit.content, phone: hit.phone || undefined
  }))
  let draft = ''
  let modelUsed = false
  if(opts.model){
    try{
      const raw = await opts.model(buildSuggestPrompt(text, hits))
      modelUsed = true
      draft = (raw ?? '').replace(/\s+/g, ' ').trim()
      if(!draft) return finish({...base, ok: false, reason: '模型返回空草稿，请人工处理', hits, citations, mode: result.mode, modelUsed: true}, 'blocked', '模型返回空草稿')
      if(/^\[MANUAL\]$/i.test(draft)){
        return finish({...base, ok: false, reason: '模型判断知识库不足，请人工处理', hits, citations, mode: result.mode, modelUsed: true}, 'blocked', '模型判断知识库不足')
      }
      const blocked = outputIssue(draft)
      if(blocked) return finish({...base, ok: false, reason: `草稿被拦截：${blocked}`, hits, citations, mode: result.mode, modelUsed: true}, 'blocked', `草稿被拦截：${blocked}`)
    }catch(error){
      const reason = `模型生成失败：${error instanceof Error ? error.message : String(error)}`
      return finish({
        ...base, ok: false, reason,
        hits, citations, mode: result.mode, modelUsed: true
      }, 'error', reason)
    }
  }else{
    const top = hits[0]
    draft = `${top.title}：${top.content}`
  }

  const blocked = outputIssue(draft)
  if(blocked) return finish({...base, ok: false, reason: `草稿被拦截：${blocked}`, hits, citations, mode: result.mode, modelUsed}, 'blocked', `草稿被拦截：${blocked}`)
  const warnings: string[] = []
  if(modelUsed && !/\[\d+\]/.test(draft)) warnings.push('草稿未标注引用编号，请人工核对来源')
  const risk = draftIssue(draft)
  if(risk) warnings.push(`草稿含「${risk}」风险词，仅供人工参考，发送前请修改`)
  warnings.push('建议草稿仅供参考，不会自动发送')
  return finish({
    ok: true, draft, citations, hits, promptVersion: PROMPT_VERSION, modelUsed, mode: result.mode,
    warning: warnings.join('；')
  }, 'ok', modelUsed ? '模型生成建议草稿' : '本地知识库摘要')
}
