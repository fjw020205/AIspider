import {readFileSync} from 'node:fs'
import {outputIssue} from './dify.ts'
import {draftIssue} from './safety.ts'
import {retrieveLocal, type RagHit, type RagResult, type Retriever} from './rag.ts'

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
  if(!text) return {...base, ok: false, reason: '问题为空，请先输入要咨询的内容'}
  if(text.length > 1000) return {...base, ok: false, reason: '问题过长，请缩短到 1000 字以内'}

  let result: RagResult
  try{
    result = (opts.retrieve ?? retrieveLocal)(text, {topK: opts.topK ?? 3, mode: opts.mode ?? 'hybrid'})
  }catch(error){
    return {...base, ok: false, reason: error instanceof Error ? error.message : String(error)}
  }
  if(result.refused || !result.hits?.length){
    return {...base, ok: false, reason: result.reason || '知识库未覆盖，请人工处理', hits: [], citations: [], mode: result.mode}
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
      if(!draft) return {...base, ok: false, reason: '模型返回空草稿，请人工处理', hits, citations, mode: result.mode, modelUsed: true}
      if(/^\[MANUAL\]$/i.test(draft)){
        return {...base, ok: false, reason: '模型判断知识库不足，请人工处理', hits, citations, mode: result.mode, modelUsed: true}
      }
      const blocked = outputIssue(draft)
      if(blocked) return {...base, ok: false, reason: `草稿被拦截：${blocked}`, hits, citations, mode: result.mode, modelUsed: true}
    }catch(error){
      return {
        ...base, ok: false, reason: `模型生成失败：${error instanceof Error ? error.message : String(error)}`,
        hits, citations, mode: result.mode, modelUsed: true
      }
    }
  }else{
    const top = hits[0]
    draft = `${top.title}：${top.content}`
  }

  const blocked = outputIssue(draft)
  if(blocked) return {...base, ok: false, reason: `草稿被拦截：${blocked}`, hits, citations, mode: result.mode, modelUsed}
  const warnings: string[] = []
  if(modelUsed && !/\[\d+\]/.test(draft)) warnings.push('草稿未标注引用编号，请人工核对来源')
  const risk = draftIssue(draft)
  if(risk) warnings.push(`草稿含「${risk}」风险词，仅供人工参考，发送前请修改`)
  warnings.push('建议草稿仅供参考，不会自动发送')
  return {
    ok: true, draft, citations, hits, promptVersion: PROMPT_VERSION, modelUsed, mode: result.mode,
    warning: warnings.join('；')
  }
}
