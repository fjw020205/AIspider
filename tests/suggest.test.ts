import assert from 'node:assert/strict'
import test from 'node:test'
import {existsSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {PROMPT_VERSION, loadSuggestPrompt, suggestDraft} from '../src/suggest.ts'
import {pythonExe, retrieveLocal, type RagResult} from '../src/rag.ts'

const hit = {
  id: 'branch-sh-01', title: '示例网点·上海张江', type: 'branch', city: '上海', phone: '021-5550-0101',
  content: '示例网点·上海张江，联系电话：021-5550-0101。', score: 1, bm25Score: 1, vectorScore: 1
}

function retriever(result: Partial<RagResult>) {
  return (_query: string) => ({
    query: '上海张江网点电话', mode: 'hybrid', refused: false, reason: '', tokenizer: 'jieba',
    embedder: 'local-hash-token-char-syn-v1', hits: [hit], ...result
  }) as RagResult
}

test('建议草稿：无模型时用本地模板，只返回草稿与引用，不发送', async () => {
  const result = await suggestDraft('上海张江网点电话', {retrieve: retriever({})})
  assert.equal(result.ok, true)
  assert.equal(result.modelUsed, false)
  assert.match(result.draft ?? '', /021-5550-0101/)
  assert.equal(result.citations?.[0].id, 'branch-sh-01')
  assert.equal(result.promptVersion, PROMPT_VERSION)
})

test('建议草稿：知识库未覆盖时拒答并提示人工处理', async () => {
  const result = await suggestDraft('你们卖手机吗', {
    retrieve: retriever({refused: true, reason: '知识库未覆盖，请人工处理', hits: []})
  })
  assert.equal(result.ok, false)
  assert.match(result.reason ?? '', /未覆盖/)
  assert.equal(result.draft, undefined)
})

test('建议草稿：调用模型时提示词带版本/规则/引用条目，输出需通过校验', async () => {
  let seen = ''
  const result = await suggestDraft('上海张江网点电话', {
    retrieve: retriever({}),
    model: async prompt => {
      seen = prompt
      return '上海张江示例网点的联系电话是 021-5550-0101 [1]。'
    }
  })
  assert.equal(result.ok, true)
  assert.equal(result.modelUsed, true)
  assert.ok(seen.includes('suggest-reply-v1'))
  assert.ok(seen.includes('[1] 示例网点·上海张江'))
  assert.ok(seen.includes('不得编造知识库之外的信息'))
  assert.match(result.draft ?? '', /\[1\]/)
})

test('建议草稿：模型要求人工、输出密钥或异常时安全失败', async () => {
  const manual = await suggestDraft('上海张江网点电话', {
    retrieve: retriever({}), model: async () => '[MANUAL]'
  })
  assert.equal(manual.ok, false)
  assert.match(manual.reason ?? '', /人工处理/)
  const secret = await suggestDraft('上海张江网点电话', {
    retrieve: retriever({}), model: async () => 'sk-abcdefghijklmnopqrstuvwx'
  })
  assert.equal(secret.ok, false)
  assert.match(secret.reason ?? '', /拦截/)
  const failed = await suggestDraft('上海张江网点电话', {
    retrieve: retriever({}), model: async () => { throw Error('超时') }
  })
  assert.equal(failed.ok, false)
  assert.match(failed.reason ?? '', /模型生成失败/)
  assert.equal(failed.citations?.[0].id, 'branch-sh-01')
})

test('建议草稿：空问题与超长问题直接拒绝', async () => {
  assert.equal((await suggestDraft('   ', {retrieve: retriever({})})).ok, false)
  assert.equal((await suggestDraft('x'.repeat(1001), {retrieve: retriever({})})).ok, false)
})

test('提示词文件存在且带版本', () => {
  const prompt = loadSuggestPrompt()
  assert.ok(prompt.includes('suggest-reply-v1'))
  assert.ok(prompt.includes('[MANUAL]'))
  assert.ok(prompt.includes('不会自动发送'))
})

test('本地检索集成：调用 Python 检索并命中示例网点', () => {
  const exe = pythonExe()
  assert.ok(existsSync(exe), `缺少 Python 环境：${exe}`)
  const result = retrieveLocal('上海张江网点电话', {topK: 2})
  assert.equal(result.mode, 'hybrid')
  assert.equal(result.refused, false)
  assert.equal(result.hits[0].id, 'branch-sh-01')
  assert.equal(result.tokenizer, 'jieba')
  const uncovered = retrieveLocal('你们提供宠物寄养吗')
  assert.equal(uncovered.refused, true)
  assert.equal(uncovered.hits.length, 0)
})

test('提示词与语料版本路径在仓库内', () => {
  const promptUrl = new URL('../prompts/suggest-reply-v1.md', import.meta.url)
  assert.ok(existsSync(fileURLToPath(promptUrl)))
})
