import {messageBody} from './dify.ts'
import {kefuInput} from './kefu.ts'
import {writeModelLog} from './modelLog.ts'
import {
  asksOrder, classifyAgent, classifyIssue, consultationText, doneReason, draftIssue, extractGoalFields,
  goalSatisfied, inputIssue, isEndSignal, isTransferGoal, issueGuide, mergeGoalFields, openingRule,
  TRANSFER, type GoalFields, type IssueKind
} from './safety.ts'

export type FlowRow = {side: 'agent' | 'self' | 'unknown', text: string}
export type FlowPhase = '主动咨询' | '等待回复' | '继续追问' | '判断结束' | '人工接管'

export interface FlowPort {
  history(): Promise<FlowRow[]>
  send(text: string): Promise<void>
  nextAgent(): Promise<string>
  checkpoint?(): Promise<void>
  log?(message: string): void
}

export interface FlowState {
  sent: string[]
  transferAttempts: number
  transferConfirmed: boolean
  modelCalls: number
  transferMode: boolean
  transferReason: string
  branchSent: boolean
  orderSent: boolean
  consultationSent: boolean
  turns: number
}

export interface FlowOptions {
  goal: string
  order?: string
  model?: (query: string) => Promise<string>
  maxTurns?: number
  maxTransfer?: number
  log?: (message: string) => void
  onProgress?: (phase: FlowPhase) => void
  resume?: FlowState
  onState?: (state: FlowState) => void
}

export type FlowOutcome = 'completed' | 'partial' | 'manual' | 'unfinished'

export interface FlowEvidence {
  lastAgentReply: string
  fields: GoalFields
  turns: number
  sentCount: number
}

export interface FlowResult {
  status: 'done' | 'manual'
  reason: string
  phase: FlowPhase
  sent: string[]
  transferAttempts: number
  transferConfirmed: boolean
  modelCalls: number
  issue: IssueKind
  guide: string
  outcome: FlowOutcome
  evidence: FlowEvidence
}

const reasonOf = (e: unknown) => e instanceof Error ? e.message : String(e)

export async function runFlow(port: FlowPort, opts: FlowOptions): Promise<FlowResult> {
  const log = opts.log ?? (() => {})
  const progress = (phase: FlowPhase) => opts.onProgress?.(phase)
  const goal = opts.goal.trim()
  const order = (opts.order ?? '').trim()
  const maxTurns = opts.maxTurns ?? 8
  const maxTransfer = opts.maxTransfer ?? 4
  const resume = opts.resume
  const sent: string[] = resume ? resume.sent.slice() : []
  let transferAttempts = resume?.transferAttempts ?? 0
  let transferMode = resume?.transferMode ?? false
  let transferReason = resume?.transferReason ?? ''
  let modelCalls = resume?.modelCalls ?? 0
  let branchSent = resume?.branchSent ?? false
  let orderSent = resume?.orderSent ?? false
  let consultationSent = resume?.consultationSent ?? false
  let humanConnected = resume?.transferConfirmed ?? false
  let turns = resume?.turns ?? 0
  const resumedWithSent = !!resume && sent.length > 0
  let goalFields: GoalFields = {}
  let lastAgentReply = ''
  let lastNormalizedReply = ''
  let noProgress = 0
  let pendingCount = 0

  const checkpoint = () => {
    opts.onState?.({
      sent: sent.slice(), transferAttempts, transferConfirmed: humanConnected, modelCalls,
      transferMode, transferReason, branchSent, orderSent, consultationSent, turns
    })
  }
  checkpoint()

  const result = (status: FlowResult['status'], reason: string, phase: FlowPhase): FlowResult => {
    const issue = classifyIssue(reason)
    progress(phase)
    checkpoint()
    let outcome: FlowOutcome = 'manual'
    if(status === 'done'){
      const verified = goalSatisfied(goal, lastAgentReply, goalFields)
        || (isTransferGoal(goal) && humanConnected)
        || /已收到(?:人工)?客服回复/u.test(reason)
      outcome = verified ? 'completed' : 'partial'
    }else if(/(?:轮次上限|重复相同回复|连续 \d+ 轮无新进展|连续等待转接 \d+ 次无进展|未确认转接人工|模型异常|模型要求人工|输出拦截|输入拦截|已结束会话但目标未完成)/u.test(reason)){
      outcome = 'unfinished'
    }
    return {
      status, reason, phase, sent: sent.slice(), transferAttempts, transferConfirmed: humanConnected,
      modelCalls, issue, guide: issueGuide(issue), outcome,
      evidence: {lastAgentReply, fields: {...goalFields}, turns, sentCount: sent.length}
    }
  }

  const rawSend = async (text: string) => {
    const issue = draftIssue(text)
    if (issue) throw Error(`发送前拦截：${issue}`)
    if (port.checkpoint) await port.checkpoint()
    await port.send(text)
    sent.push(text)
    log(`已发送：${text}`)
    checkpoint()
  }

  const fallbackStop = async (reason: string) => {
    if (sent.at(-1) !== TRANSFER) await rawSend(TRANSFER)
    log(`已回落固定话术并转人工：${reason}`)
    return result('manual', reason, '人工接管')
  }

  const generate = async () => {
    if (!opts.model) return {error: '未配置模型'}
    const rows = (await port.history()).map(row => ({
      side: row.side === 'agent' ? '客服' : row.side === 'self' ? '我方' : '未知', text: row.text
    }))
    const query = kefuInput(goal, order, rows)
    let raw: string
    modelCalls++
    checkpoint()
    try {
      raw = await opts.model(query)
    } catch (e) {
      return {error: reasonOf(e)}
    }
    let body: string | null
    try {
      body = messageBody(raw)
    } catch {
      return {manual: true as const}
    }
    if (body === null) return {done: true as const}
    const text = body.trim()
    if (!text) return {blocked: '格式'}
    if (text === TRANSFER) return {text: TRANSFER}
    const issue = draftIssue(text)
    if (issue) return {blocked: issue}
    return {text}
  }

  const askHuman = async () => {
    const question = consultationText(goal)
    if (!question) return null
    const issue = draftIssue(question)
    if (issue) return `咨询话术被拦截：${issue}`
    await rawSend(question)
    consultationSent = true
    checkpoint()
    log('人工客服已接入，已发送咨询内容')
    return null
  }

  try {
  const badInput = inputIssue(goal)
  const transferGoal = isTransferGoal(goal)
  const openingHistory = await port.history()
  const recentAgent = openingHistory
    .filter(row => row.side === 'agent' && row.text.trim())
    .slice(-5)
    .map(row => row.text)
    .join('\n')
  const alreadyHuman = transferGoal && !badInput && classifyAgent(recentAgent) === 'human'
  progress('主动咨询')
  if (resumedWithSent) {
    log(`断点恢复：已有 ${sent.length} 条已发送记录，不重复开场，继续等待客服回复`)
  } else if (alreadyHuman) {
    transferMode = true
    humanConnected = true
    transferReason = '历史已接入人工'
    log('历史消息显示已接入人工客服，不重复请求，直接发送咨询')
    progress('继续追问')
    const issue = await askHuman()
    if (issue) return result('manual', issue, '人工接管')
    if (!consultationSent) return result('done', '人工客服已接入，转人工完成', '判断结束')
  } else {
    let opening = ''
    if (badInput || transferGoal) {
      transferMode = true
      transferReason = badInput ? `输入拦截：${badInput}` : '目标为转人工'
      opening = TRANSFER
    } else {
      const rule = openingRule(goal)
      if (rule) opening = rule
      else {
        const generated = await generate()
        if ('error' in generated) return fallbackStop(`模型异常：${generated.error}`)
        if ('manual' in generated) return result('manual', '模型要求人工接管', '人工接管')
        if ('done' in generated) return result('done', '模型判断结束', '判断结束')
        if ('blocked' in generated) return fallbackStop(`输出拦截：${generated.blocked}`)
        opening = generated.text!
        if (opening === TRANSFER) {
          transferMode = true
          transferReason = '模型判断需转人工'
        }
      }
    }
    if (opening === TRANSFER) {
      await rawSend(TRANSFER)
      transferAttempts = 1
      checkpoint()
      log(`${transferReason}，第 1 次请求人工客服 (${openingHistory.length ? '含历史' : '主动开场'})`)
    } else {
      await rawSend(opening)
    }
  }

  while (turns < maxTurns) {
    turns++
    checkpoint()
    progress('等待回复')
    const reply = await port.nextAgent()
    log(`收到客服消息：${reply}`)
    lastAgentReply = reply
    goalFields = mergeGoalFields(goalFields, extractGoalFields(goal, reply))
    const satisfied = goalSatisfied(goal, reply, goalFields)
    const kind = classifyAgent(reply)
    if (kind === 'verify') return result('manual', '客服索要验证码或密码，停止自动发送，请人工接管', '人工接管')
    if (kind === 'offline') return result('manual', '当前非人工服务时间，未接通人工客服，请人工服务时间再试', '人工接管')
    if (kind === 'pending') {
      pendingCount++
      log('正在转接或排队中，不重复发送人工客服')
      if (pendingCount >= 3) {
        log('连续等待转接 3 次无进展，停止自动发送，请人工接管')
        return result('manual', '连续等待转接 3 次无进展，停止自动发送，请人工接管', '人工接管')
      }
      continue
    }
    pendingCount = 0
    if (isEndSignal(reply)) {
      if (satisfied || doneReason(goal, reply) || (humanConnected && consultationSent)) {
        return result('done', satisfied ? '客服已结束会话，目标已完成' : '客服已结束会话', '判断结束')
      }
      return result('manual', '客服已结束会话但目标未完成，请人工接管', '人工接管')
    }
    if (humanConnected && consultationSent) {
      return result('done', kind === 'human' ? '已收到人工客服回复' : '已收到客服回复', '判断结束')
    }
    if (transferMode) {
      if (kind === 'human') {
        humanConnected = true
        checkpoint()
        if (badInput) return result('manual', `已接入人工客服；${transferReason}，请人工继续`, '人工接管')
        progress('继续追问')
        const issue = await askHuman()
        if (issue) return result('manual', issue, '人工接管')
        if (!consultationSent) return result('done', '人工客服已接入，转人工完成', '判断结束')
        continue
      }
      if (kind === 'bot') {
        if (transferAttempts < maxTransfer) {
          progress('继续追问')
          await rawSend(TRANSFER)
          transferAttempts++
          checkpoint()
          log(`客服仍为机器人，第 ${transferAttempts} 次请求人工客服`)
          continue
        }
        try {
          writeModelLog({
            service: '规则', operation: 'transfer', endpoint: 'local', input: `目标：${goal}`,
            durationMs: 0, status: 'error', error: `未确认人工接入（已请求 ${transferAttempts} 次）`
          })
        } catch {}
        log(`未确认转接人工：已请求人工客服 ${transferAttempts} 次，最后仍为机器人回复，停止自动发送`)
        return result('manual', `未确认转接人工（已请求 ${transferAttempts} 次），请人工接管`, '人工接管')
      }
      log('无法确认客服是否人工，停止自动发送')
      return result('manual', '无法确认是否人工客服，停止自动发送，请人工接管', '人工接管')
    }

    if (kind === 'human') {
      humanConnected = true
      checkpoint()
      progress('继续追问')
      const issue = await askHuman()
      if (issue) return result('manual', issue, '人工接管')
      if (!consultationSent) return result('done', '人工客服已接入，转人工完成', '判断结束')
      continue
    }

    const normalized = reply.replace(/\s+/g, '').slice(0, 120)
    if (normalized && normalized === lastNormalizedReply) {
      log('客服连续重复相同回复，停止自动发送，请人工接管')
      return result('manual', '客服连续重复相同回复，停止自动发送，请人工接管', '人工接管')
    }
    if (normalized) lastNormalizedReply = normalized
    if (satisfied) {
      noProgress = 0
    } else {
      noProgress++
      if (noProgress >= 3) {
        log('连续 3 轮无新进展，停止自动发送，请人工接管')
        return result('manual', '连续 3 轮无新进展，停止自动发送，请人工接管', '人工接管')
      }
    }

    const done = doneReason(goal, reply)
    if (done) return result('done', done, '判断结束')
    if (satisfied) return result('done', '已获取目标信息', '判断结束')

    if (/网点/u.test(goal) && !branchSent) {
      progress('继续追问')
      await rawSend('网点查询')
      branchSent = true
      checkpoint()
      log('规则命中：发送结构化模板「网点查询」')
      continue
    }
    if (/(?:单号|快递|物流|到哪|进度|派送)/u.test(goal) && asksOrder(reply)) {
      if (order && !orderSent) {
        progress('继续追问')
        await rawSend(order)
        orderSent = true
        checkpoint()
        continue
      }
      if (transferAttempts >= maxTransfer) {
        return result('manual', `未确认转接人工（已请求 ${transferAttempts} 次），请人工接管`, '人工接管')
      }
      transferMode = true
      transferReason = '缺少运单号或机器人未识别'
      progress('继续追问')
      await rawSend(TRANSFER)
      transferAttempts++
      checkpoint()
      log(`规则命中：${transferReason}，请求人工客服`)
      continue
    }

    const generated = await generate()
    if ('error' in generated) return fallbackStop(`模型异常：${generated.error}`)
    if ('manual' in generated) return result('manual', '模型要求人工接管', '人工接管')
    if ('done' in generated) return result('done', '模型判断结束', '判断结束')
    if ('blocked' in generated) return fallbackStop(`输出拦截：${generated.blocked}`)
    const next = generated.text!
    if (next === TRANSFER) {
      transferMode = true
      transferReason = '模型判断需转人工'
      progress('继续追问')
      await rawSend(TRANSFER)
      transferAttempts++
      checkpoint()
      log(`模型输出转人工，第 ${transferAttempts} 次请求人工客服`)
      continue
    }
    progress('继续追问')
    await rawSend(next)
    log('已发送模型生成回复')
  }
  return result('manual', '已达对话轮次上限，停止自动发送，请人工接管', '人工接管')
  } catch (e) {
    const reason = reasonOf(e)
    log(`异常安全暂停（${classifyIssue(reason)}）：${reason}；未自动重试`)
    return result('manual', reason, '人工接管')
  }
}
