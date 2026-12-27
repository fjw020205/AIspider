import {checkBudget,writeModelLog,type ModelTrace} from './modelLog.ts'

export async function post(base:string, key:string, path:string, payload:object) {
  if (!base || !key) throw Error('请先设置服务 BASE_URL 和 API_KEY')
  const url=new URL(base.replace(/\/+$/,'')+path)
  if(url.protocol!=='https:' && !['localhost','127.0.0.1'].includes(url.hostname)) throw Error('远程接口需要 HTTPS')
  const response=await fetch(url,{method:'POST',redirect:'error',signal:AbortSignal.timeout(30000),
    headers:{Authorization:`Bearer ${key}`,'Content-Type':'application/json'},body:JSON.stringify(payload)})
  if(!response.ok) throw Error(`模型请求失败 HTTP ${response.status}`)
  return response.json()
}

class OutputError extends Error {}

function usageToken(value:unknown){
  return Number.isSafeInteger(value)&&(value as number)>=0?value as number:undefined
}

function tokenUsage(dify:boolean,data:any){
  const usage=dify?(data?.metadata?.usage??data?.usage):data?.usage
  const rawTotal=dify?(data?.data?.total_tokens??usage?.total_tokens):usage?.total_tokens
  const inputTokens=Number.isSafeInteger(usage?.prompt_tokens)?usage.prompt_tokens as number:undefined
  const outputTokens=Number.isSafeInteger(usage?.completion_tokens)?usage.completion_tokens as number:undefined
  const cached=usageToken(usage?.prompt_tokens_details?.cached_tokens)??usageToken(usage?.prompt_cache_hit_tokens)
  const reasoning=usageToken(usage?.completion_tokens_details?.reasoning_tokens)??usageToken(usage?.reasoning_tokens)
  return {
    tokens:Number.isSafeInteger(rawTotal)?rawTotal as number:undefined,
    inputTokens,
    outputTokens,
    cachedInputTokens:cached!==undefined&&(inputTokens===undefined||cached<=inputTokens)?cached:undefined,
    reasoningOutputTokens:reasoning!==undefined&&(outputTokens===undefined||reasoning<=outputTokens)?reasoning:undefined
  }
}

export function workflowOutput(data:any){
  if(!data?.data?.status) throw new OutputError('缺少工作流状态')
  if(data.data.status!=='succeeded') throw new OutputError('工作流执行失败或未完成，请查 Dify 运行日志')
  return data.data.outputs?.output
}

export function outputIssue(value:unknown){
  if(value===undefined) return '缺少 output 或回复字段'
  if(typeof value!=='string') return '输出非文本'
  if(!value.trim()) return '输出为空'
  if(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/u.test(value)) return '异常控制字符'
  const text=value.normalize('NFKC').replace(/&(?:lt|#0*60|#x0*3c);/gi,'<')
  if(/<\s*\/?\s*(?:think|reasoning|analysis)|(?:^|\n)\s*[#*【\[]*\s*(?:思考过程|推理过程|内部思考|chain of thought|reasoning_content|analysis)\s*[:】\]]/im.test(text)) return '思考标记'
  if(/(?:sk|app)-[\w-]{16,}|\bBearer\s+\S+|(?:api[_ -]?key|access[_ -]?token|密码|口令)["']?\s*[:=]\s*\S/i.test(text)) return '疑似密钥或凭据'
  return ''
}

export async function checkModel(name:string,providedKey?:string,onSuccess?:()=>string){
  if(name!=='Dify' && name!=='DeepSeek') throw Error('未知服务')
  const dify=name==='Dify'
  const key=providedKey??(dify?process.env.DIFY_API_KEY:process.env.DEEPSEEK_API_KEY)?.trim()
  if(!key) return '未配置'
  const sample='连接测试，请只回复 OK'
  const endpoint=dify?'https://api.dify.ai/v1/workflows/run':'https://api.deepseek.com/chat/completions'
  const start=Date.now()
  const budget=checkBudget({})
  if(!budget.ok){
    writeModelLog({service:name,operation:'check',appType:dify?'workflow':'chat',endpoint,input:sample,
      durationMs:0,status:'blocked',issue:budget.reason})
    return `失败 · ${budget.reason} · 0 ms`
  }
  let output:unknown
  let tokens:number|undefined
  let inputTokens:number|undefined
  let outputTokens:number|undefined
  let cachedInputTokens:number|undefined
  let reasoningOutputTokens:number|undefined
  try {
    const data= dify ? await post('https://api.dify.ai/v1',key,'/workflows/run',{
      inputs:{kefuinput:sample},user:'aispider-test',response_mode:'blocking'
    }) : await post('https://api.deepseek.com',key,'/chat/completions',{
      model:'deepseek-flash',messages:[{role:'user',content:sample}],stream:false,thinking:{type:'disabled'}
    })
    const message=data?.choices?.[0]?.message
    if(data?.error || (!dify && (!message || typeof message!=='object' || Array.isArray(message)))) throw new OutputError('服务响应异常')
    output=dify?workflowOutput(data):message.content
    const issue=outputIssue(output)
    const usage=tokenUsage(dify,data)
    tokens=usage.tokens; inputTokens=usage.inputTokens; outputTokens=usage.outputTokens
    cachedInputTokens=usage.cachedInputTokens; reasoningOutputTokens=usage.reasoningOutputTokens
    writeModelLog({service:name,operation:'check',appType:dify?'workflow':'chat',endpoint,input:sample,
      output:typeof output==='string'?output:undefined,durationMs:Date.now()-start,tokens,inputTokens,outputTokens,
      cachedInputTokens,reasoningOutputTokens,status:issue?'blocked':'ok',issue:issue||undefined})
    return ['成功（连接）',onSuccess?.(),issue?`输出已拦截：${issue}`:'输出校验通过',
      `${Date.now()-start} ms`,typeof output==='string'?`输出 ${output.length} 字符`:'',
      tokens!==undefined?`${tokens} token`:'用量未返回'].filter(Boolean).join(' · ')
  } catch(e){
    const reason=failureReason(e)
    writeModelLog({service:name,operation:'check',appType:dify?'workflow':'chat',endpoint,input:sample,
      output:typeof output==='string'?output:undefined,durationMs:Date.now()-start,tokens,inputTokens,outputTokens,
      cachedInputTokens,reasoningOutputTokens,status:'error',error:reason})
    return `失败 · ${reason} · ${Date.now()-start} ms`
  }
}

export async function workflowModel(prompt:string,service:'Dify'|'DeepSeek',providedKey?:string,trace?:ModelTrace){
  if(service!=='Dify'&&service!=='DeepSeek') throw Error('未知服务')
  if(typeof prompt!=='string'||!prompt.trim()) throw Error('模型提示词为空')
  if(prompt.length>4000) throw Error('模型提示词过长')
  const dify=service==='Dify'
  const rawKey=providedKey!==undefined?providedKey:(dify?process.env.DIFY_API_KEY:process.env.DEEPSEEK_API_KEY)
  const key=(rawKey??'').trim()
  if(!key) throw Error(`未配置 ${service} 密钥`)
  const endpoint=dify?'https://api.dify.ai/v1/workflows/run':'https://api.deepseek.com/chat/completions'
  const start=Date.now()
  const budget=checkBudget(trace??{})
  if(!budget.ok){
    writeModelLog({service,operation:'workflow',appType:dify?'workflow':'chat',endpoint,input:prompt,
      durationMs:0,status:'blocked',issue:budget.reason,...trace})
    throw Error(`模型调用失败：${budget.reason}`)
  }
  let output:unknown
  let tokens:number|undefined
  let inputTokens:number|undefined
  let outputTokens:number|undefined
  let cachedInputTokens:number|undefined
  let reasoningOutputTokens:number|undefined
  let logged=false
  const record=(status:'ok'|'blocked'|'error',extra:{issue?:string;error?:string}={})=>{
    writeModelLog({service,operation:'workflow',appType:dify?'workflow':'chat',endpoint,input:prompt,
      output:typeof output==='string'?output:undefined,durationMs:Date.now()-start,tokens,inputTokens,outputTokens,
      cachedInputTokens,reasoningOutputTokens,status,...extra,...trace})
    logged=true
  }
  try{
    const data=dify?await post('https://api.dify.ai/v1',key,'/workflows/run',{
      inputs:{kefuinput:prompt},user:'aispider-workflow',response_mode:'blocking'
    }):await post('https://api.deepseek.com',key,'/chat/completions',{
      model:'deepseek-flash',messages:[{role:'user',content:prompt}],stream:false,thinking:{type:'disabled'}
    })
    const message=data?.choices?.[0]?.message
    if(data?.error||(!dify&&(!message||typeof message!=='object'||Array.isArray(message)))) throw new OutputError('服务响应异常')
    output=dify?workflowOutput(data):message.content
    const usage=tokenUsage(dify,data)
    tokens=usage.tokens; inputTokens=usage.inputTokens; outputTokens=usage.outputTokens
    cachedInputTokens=usage.cachedInputTokens; reasoningOutputTokens=usage.reasoningOutputTokens
    const issue=outputIssue(output)
    if(issue){
      record('blocked',{issue})
      throw Error(`模型调用失败：${issue}`)
    }
    record('ok')
    return (output as string).trim()
  }catch(e){
    if(logged) throw e
    const reason=failureReason(e)
    record('error',{error:reason})
    throw Error(`模型调用失败：${reason}`)
  }
}

export function failureReason(e:unknown){
  if(e instanceof Error && e.name==='TimeoutError') return '超时'
  if(e instanceof SyntaxError) return '响应非 JSON'
  if(e instanceof TypeError) return '网络连接失败'
  if(e instanceof OutputError) return e.message
  if(e instanceof Error){
    const status=e.message.match(/HTTP \d{3}$/)?.[0]
    if(status) return status
    if(/请先设置|远程接口需要 HTTPS|检查 DIFY_/.test(e.message)) return e.message
  }
  return '请求异常'
}

export function messageBody(text:string|null){
  if(text===null || text==='[DONE]') return null
  if(/\[\s*(?:manual|done)\s*\]/i.test(text)) throw Error('控制标记，需人工接管')
  return text
}

export {kefuInput} from './kefu.ts'

export function conversation(trace?:ModelTrace){
  let conversation_id:string|undefined
  return async (query:string)=>{
    const {DIFY_BASE_URL:base='',DIFY_API_KEY:key='',DIFY_APP_TYPE:type='chat'}=process.env
    const start=Date.now()
    const budget=checkBudget(trace??{})
    if(!budget.ok){
      writeModelLog({service:'Dify',operation:'reply',appType:type,endpoint:'',input:query,
        durationMs:0,status:'blocked',issue:budget.reason,...trace})
      throw Error(`${budget.reason}，停止发送`)
    }
    let endpoint=''
    let output:unknown
    let tokens:number|undefined
    let inputTokens:number|undefined
    let outputTokens:number|undefined
    let cachedInputTokens:number|undefined
    let reasoningOutputTokens:number|undefined
    let logged=false
    const record=(status:'ok'|'blocked'|'error',extra:{issue?:string;error?:string}={})=>{
      writeModelLog({service:'Dify',operation:'reply',appType:type,endpoint,input:query,
        output:typeof output==='string'?output:undefined,durationMs:Date.now()-start,tokens,inputTokens,outputTokens,
        cachedInputTokens,reasoningOutputTokens,status,...extra,...trace})
      logged=true
    }
    try {
      const path=({chat:'/chat-messages',workflow:'/workflows/run',completion:'/completion-messages'} as Record<string,string>)[type]
      if(!path || !base) throw Error('检查 DIFY_BASE_URL 和 DIFY_APP_TYPE')
      endpoint=base.replace(/\/(v1\/?)?$/,'')+'/v1'+path
      const payload=type==='chat'?{inputs:{},query,conversation_id}:type==='workflow'?{inputs:{kefuinput:query}}:{inputs:{query}}
      const data=await post(base.replace(/\/(v1\/?)?$/,'')+'/v1',key,path,{...payload,user:'aispider',response_mode:'blocking'})
      const raw=type==='workflow'?workflowOutput(data):data.answer
      output=raw
      const usage=tokenUsage(true,data)
      tokens=usage.tokens; inputTokens=usage.inputTokens; outputTokens=usage.outputTokens
      cachedInputTokens=usage.cachedInputTokens; reasoningOutputTokens=usage.reasoningOutputTokens
      const issue=outputIssue(raw)
      if(issue){
        record('blocked',{issue})
        throw new OutputError(`${issue}，停止发送`)
      }
      const text=raw.trim()
      if(text.length>500 || /[\r\n\t]/.test(text)){
        record('blocked',{issue:'回复超长或非单行'})
        throw Error('回复超长或非单行，停止发送')
      }
      conversation_id=data.conversation_id ?? conversation_id
      record('ok')
      return text
    } catch(e){
      if(logged) throw e
      const reason=failureReason(e)
      record('error',{error:reason})
      throw new Error(`${reason}，停止发送`)
    }
  }
}
