import {outputIssue} from './dify.ts'

export const TRANSFER = '人工客服'

const SENSITIVE = /(?:赌博|毒品|枪支|炸弹|色情|招嫖|刷单|套现|假证|诈骗|洗钱|恐怖|政治敏感)/u
const COMPLAINT = /(?:投诉|举报|起诉|维权|索赔|曝光|消协|工商|记者)/u
const AMOUNT = /(?:赔偿|补偿|退款|退钱|赔钱|赔付|运费|费用|多少钱|\d+(?:\.\d+)?\s*(?:元|块|角钱)|[零一二三四五六七八九十百千万两]+\s*(?:元|块))/u
const COMMIT = /(?:保证|承诺|绝对|包赔|一定(?:会|能|给)|必须给|负责到底|承担(?:责任|费用|损失))/u
const PRIVACY = /(?:手机号|身份证|银行卡|密码|验证码|住址|家庭地址)/u

const HUMAN_CONNECTED = /(?:人工客服(?:已)?接入|已接入人工|已为您转接(?:到)?人工|转接(?:人工)?成功|人工客服为您服务|人工服务(?:已|为您)|客服专员|专属客服|客服代表|工号|我是人工)/u
const HUMAN_OFFLINE = /(?:非人工(?:服务)?时间|人工服务时间[:：]?\s*\d{1,2}[:：]\d{2}|暂时?无法(?:帮您)?接通人工)/u
const TRANSFER_PENDING = /(?:正在(?:为您)?转接|转接中|排队中|请稍候.*人工|人工客服.*(?:繁忙|排队))/u
const VERIFY = /(?:验证码|校验码|短信验证|支付密码|交易密码|密码)/u
const BOT = /(?:小通|智能客服|机器人|自动回复|AI客服|请问有什么可以帮|有什么可以为您效劳|您可以先输入|请提供(?:快递)?单号|请(?:输入|提供).*运单号|根据单号查物流|猜你想问|为您查询处理|亲亲)/iu
const GENERIC_HUMAN_GREETING = /(?:请问有什么(?:可以|能)帮(?:您|你)|您好.*为您服务|很高兴为您(?:服务|效劳))/u

export type AgentKind = 'human' | 'verify' | 'pending' | 'offline' | 'bot' | 'unknown'

export function inputIssue(text: string) {
  const value = text.normalize('NFKC')
  if (SENSITIVE.test(value)) return '敏感词'
  if (COMPLAINT.test(value)) return '投诉'
  if (AMOUNT.test(value)) return '金额'
  if (COMMIT.test(value)) return '承诺'
  return ''
}

export function draftIssue(text: string) {
  if (typeof text !== 'string' || !text.trim()) return '格式'
  const base = outputIssue(text)
  if (base) return /密钥/.test(base) ? '密钥' : /控制字符/.test(base) ? '格式' : base
  const value = text.normalize('NFKC')
  if (value.length > 500 || /[\r\n\t]/u.test(value)) return '格式'
  if (/^\s*(?:系统识别|内部规则|判断|判定|识别要点|规则|输出要求|任务说明)[：:]/iu.test(value)) return '格式'
  if (/kefuinput|\[\s*(?:DONE|MANUAL)\s*\]/iu.test(value)) return '格式'
  if (SENSITIVE.test(value)) return '敏感词'
  if (COMPLAINT.test(value)) return '投诉'
  if (AMOUNT.test(value)) return '金额'
  if (COMMIT.test(value)) return '承诺'
  if (PRIVACY.test(value)) return '隐私'
  return ''
}

export function classifyAgent(text: string): AgentKind {
  const value = text.trim()
  if (VERIFY.test(value)) return 'verify'
  if (HUMAN_OFFLINE.test(value)) return 'offline'
  if (HUMAN_CONNECTED.test(value)) return 'human'
  if (TRANSFER_PENDING.test(value)) return 'pending'
  if (BOT.test(value)) return 'bot'
  if (GENERIC_HUMAN_GREETING.test(value)) return 'human'
  return 'unknown'
}

export type IssueKind = '页面变化' | '登录失效' | '网络异常' | '识别不确定' | '人工接管'

const ISSUE_GUIDE: Record<IssueKind, string> = {
  '页面变化': '页面或对话已变化，请核对当前页面与草稿，确认后再继续',
  '登录失效': '请在专用浏览器完成登录，核对客服页面后从历史任务继续',
  '网络异常': '网络或服务响应异常，已停止自动发送，请检查网络并人工核对后再继续',
  '识别不确定': '识别结果不确定，请人工核对客服页面内容，确认后再继续',
  '人工接管': '已停止自动发送，请人工核对并接管当前会话'
}

export function classifyIssue(reason: string): IssueKind {
  const text = reason.normalize('NFKC')
  if (/登录|状态未知|会话(?:已)?(?:过期|失效)|未登录|身份验证失败|认证失败|鉴权失败/u.test(text)) return '登录失效'
  if (/页面|对话已改变|窗口|域名|前台|控件|草稿|输入框|位置已改变|校验失败|标签页?|地址栏|标题不匹配|目标缺失|不唯一|按钮|入口不可用|浏览器(?:窗口)?已关闭/u.test(text)) return '页面变化'
  if (/识别|未知或异常发言|未知发言|无法确认|视觉结果无效/u.test(text)) return '识别不确定'
  if (/超时|网络|连接失败|fetch|ECONN|ENOTFOUND|ETIMEDOUT|EAI_AGAIN|EHOSTUNREACH|ENETUNREACH|EPIPE|socket|HTTP\s*\d|请求失败|net::ERR_|ERR_INTERNET|ERR_CONNECTION|ERR_NAME_NOT_RESOLVED|ERR_TIMED_OUT|调试连接|连接(?:已)?(?:断开|关闭|中断|重置|被拒绝)|响应异常|模型异常.*(?:失败|超时|请求|响应|不可用)/iu.test(text)) return '网络异常'
  return '人工接管'
}

export function issueGuide(kind: IssueKind) {
  return ISSUE_GUIDE[kind]
}

export function doneReason(goal: string, text: string) {
  if (/网点/u.test(goal) && /(?:查询网点|网点号码).*(?:入口|点击|地址|蓝色|下方)|点击下方.*(?:网点|入口)|【查询网点入口】/u.test(text)) return '已获取网点查询入口'
  if (/(?:单号|快递|物流|到哪|进度|派送)/u.test(goal) && /(?:已签收|派送中|运输中|已揽收|派件中|预计.*送达|快件.*(?:已|正在))/u.test(text)) return '已获取物流状态'
  return ''
}

export interface GoalFields {
  phone?: string
  status?: string
  branchEntry?: boolean
}

export function extractGoalFields(_goal: string, text: string): GoalFields {
  const value = (text ?? '').normalize('NFKC')
  const fields: GoalFields = {}
  const phone = value.match(/(?:\+?86[- ]?)?1[3-9]\d{9}|0\d{2,3}[- ]?\d{3,4}[- ]?\d{4}/)
  if (phone) fields.phone = phone[0].trim()
  const status = value.match(/(?:已签收|派送中|运输中|已揽收|派件中|待取件|已退回|预计[^，。；\n]{0,12}送达)/)
  if (status) fields.status = status[0]
  if (/(?:查询网点|网点号码).*(?:入口|点击|地址|蓝色|下方)|点击下方.*(?:网点|入口)|【查询网点入口】/u.test(value)) fields.branchEntry = true
  return fields
}

export function mergeGoalFields(prev: GoalFields, next: GoalFields): GoalFields {
  const merged: GoalFields = {...prev}
  if (next.phone) merged.phone = next.phone
  if (next.status) merged.status = next.status
  if (next.branchEntry) merged.branchEntry = true
  return merged
}

export function goalSatisfied(goal: string, text: string, fields: GoalFields = {}): boolean {
  if (doneReason(goal, text)) return true
  if (/网点/u.test(goal) && fields.phone) return true
  if (/(?:单号|快递|物流|到哪|进度|派送)/u.test(goal) && fields.status) return true
  return false
}

export function isEndSignal(text: string): boolean {
  return /(?:祝您生活愉快|感谢您的咨询|感谢您的来电|本次服务(?:已)?结束|服务已结束|会话(?:即将)?结束|请(?:您)?(?:对本次服务)?(?:进行)?评价|满意度(?:评价|调查)|如无其他问题|再见|拜拜)/u.test(text ?? '')
}

export function asksOrder(text: string) {
  return /(?:(?:请|麻烦)?(?:提供|输入|发送|告知).*(?:单号|运单号)|根据单号查物流|输入.*运单号)/u.test(text)
}

export function isTransferGoal(goal: string) {
  return /(?:人工客服|转人工|找人工|转接人工)/u.test(goal)
}

export function transferResidual(goal: string) {
  return goal.replace(/请|帮我|帮忙|转接?|找|要|人工客服|人工|客服/gu, '').trim()
}

export function openingRule(goal: string) {
  if (isTransferGoal(goal)) return TRANSFER
  if (/网点/u.test(goal)) return '你好，我想查询网点的联系电话'
  if (/(?:单号|快递|物流|到哪|进度|派送)/u.test(goal)) return '请问我的快递到哪里了？'
  if (/^(?:你好|您好|在吗)[？?！!。.]*$/u.test(goal.trim())) return '你好'
  return ''
}

export function consultationText(goal: string) {
  if (isTransferGoal(goal) && transferResidual(goal).length < 2) return ''
  if (/网点/u.test(goal)) return '你好，我想查询网点的联系电话'
  return `你好，我想咨询：${goal}`
}
