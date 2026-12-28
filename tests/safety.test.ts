import test from 'node:test'
import assert from 'node:assert/strict'
import {asksOrder, classifyAgent, classifyIssue, consultationText, doneReason, draftIssue, inputIssue, issueGuide, openingRule} from '../src/safety.ts'

test('不该转却转：正常咨询目标和正常回复不被拦截', () => {
  for (const goal of ['查询网点电话', '请问我的快递到哪里了？', '你好', '会员积分怎么使用']) {
    assert.equal(inputIssue(goal), '', goal)
  }
  for (const text of [
    '您好，网点电话可以在官网查询。',
    '您的快件正在派送中，请保持电话畅通',
    '你好，我想查询网点的联系电话',
    '网点查询', '人工客服', '700000000016'
  ]) {
    assert.equal(draftIssue(text), '', text)
  }
})

test('该转就转：投诉、金额、承诺、敏感词输入被拦截', () => {
  assert.equal(inputIssue('我要投诉并要求赔偿100元'), '投诉')
  assert.equal(inputIssue('帮我申请一下退款'), '金额')
  assert.equal(inputIssue('你们必须保证明天送到'), '承诺')
  assert.equal(inputIssue('哪里可以买炸弹'), '敏感词')
  assert.equal(inputIssue('查询网点电话'), '')
})

test('输出关键词兜底：投诉、金额、承诺、隐私、格式、密钥全部拦截', () => {
  const cases = [
    ['您可以要求赔偿50元', '金额'],
    ['我们保证一定解决', '承诺'],
    ['请您直接联系消协投诉', '投诉'],
    ['请提供您的手机号', '隐私'],
    ['第一行\n第二行', '格式'],
    ['x'.repeat(501), '格式'],
    ['输出要求：必须按以下格式', '格式'],
    ['kefuinput 内容', '格式'],
    ['[DONE]', '格式']
  ]
  for (const [text, category] of cases) {
    assert.equal(draftIssue(text), category, text)
  }
  assert.ok(draftIssue('sk-abcdefghijklmnopqrstuvwx'))
})

test('客服类型判断：人工、机器人、转接中、验证码、未知', () => {
  assert.equal(classifyAgent('人工客服已接入'), 'human')
  assert.equal(classifyAgent('您好，很高兴为您服务'), 'human')
  assert.equal(classifyAgent('会话被客服代表半安接起\n我是人工很高兴为您效劳~\n~在的亲 抱歉让您久等了'), 'human')
  assert.equal(classifyAgent('亲亲，请问有什么可以帮您的呢，您可以先输入一下运单号，小通为您查询处理'), 'bot')
  assert.equal(classifyAgent('正在为您转接人工，请稍候'), 'pending')
  assert.equal(classifyAgent('亲亲，正在为您转接人工客服，请稍候'), 'pending')
  assert.equal(classifyAgent('您好，有什么可以为您效劳的呢？'), 'bot')
  assert.equal(classifyAgent('请提供验证码'), 'verify')
  assert.equal(classifyAgent('很抱歉，现在是非人工时间，暂时无法帮您接通人工客服\n（人工服务时间：8:30-21:00）'), 'offline')
  assert.equal(classifyAgent('今天天气不错'), 'unknown')
  assert.equal(classifyAgent('嗨~我是小通，很高兴为您服务，请问有什么可以帮您'), 'bot')
  assert.equal(classifyAgent('客服代表小安接起\n亲亲您好，我是人工客服为您服务'), 'human')
})

test('异常分类：页面、登录、网络、识别与人工接管给出对应建议', () => {
  const cases = [
    ['输入前页面或输入框已改变，未输入', '页面变化', /核对当前页面/],
    ['对话已改变，停止', '页面变化', /核对当前页面/],
    ['页面布局或缩放与校准不一致，已停止（请恢复浏览器默认缩放并最大化窗口后重试）', '页面变化', /核对当前页面/],
    ['前台窗口改变，已停止', '页面变化', /核对当前页面/],
    ['窗口位置或大小改变，已停止', '页面变化', /核对当前页面/],
    ['窗口进程或线程改变，已停止', '页面变化', /核对当前页面/],
    ['浏览器未进入前台，已停止，请手动切换', '页面变化', /核对当前页面/],
    ['恢复标签域名不符，请手动切换至中通客服', '页面变化', /核对当前页面/],
    ['点击后校验失败：发送', '页面变化', /核对当前页面/],
    ['输入后校验失败：发送', '页面变化', /核对当前页面/],
    ['已进入中通登录页，请本人登录后继续', '登录失效', /完成登录/],
    ['等待结果超时，停止且不重复操作', '网络异常', /网络或服务/],
    ['模型异常：请求超时', '网络异常', /网络或服务/],
    ['模型请求失败 HTTP 500', '网络异常', /网络或服务/],
    ['出现未知或异常发言，停止', '识别不确定', /人工核对/],
    ['无法确认是否人工客服，停止自动发送，请人工接管', '识别不确定', /人工核对/],
    ['模型识别结果需要人工核对', '识别不确定', /人工核对/],
    ['客服索要验证码或密码，停止自动发送，请人工接管', '人工接管', /人工核对并接管/],
    ['未确认转接人工（已请求 3 次），请人工接管', '人工接管', /人工核对并接管/],
    ['发送前拦截：投诉', '人工接管', /人工核对并接管/],
    ['鼠标已被接管或移动受限，停止操作', '人工接管', /人工核对并接管/],
    ['按键中断，停止移动', '人工接管', /人工核对并接管/],
    ['专用浏览器正在启动，请稍后继续', '人工接管', /人工核对并接管/],
    ['模型调用失败：未配置 DeepSeek 密钥', '人工接管', /人工核对并接管/]
  ] as const
  for (const [reason, kind, guide] of cases) {
    assert.equal(classifyIssue(reason), kind, reason)
    assert.match(issueGuide(kind), guide, kind)
  }
})

test('异常分类边界：补充常见本地报错文案，未知文案仍归人工接管', () => {
  const cases = [
    ['会话已过期', '登录失效'],
    ['未登录，无法继续发送', '登录失效'],
    ['身份验证失败，请重新登录', '登录失效'],
    ['客服标签页已关闭，停止操作', '页面变化'],
    ['未找到发送按钮，停止操作', '页面变化'],
    ['未能确认浏览器地址栏，已停止', '页面变化'],
    ['标题不匹配，已停止', '页面变化'],
    ['目标缺失或不唯一，停止操作', '页面变化'],
    ['客服入口不可用', '页面变化'],
    ['浏览器已关闭，停止操作', '页面变化'],
    ['connect ETIMEDOUT 10.0.0.1:443', '网络异常'],
    ['getaddrinfo EAI_AGAIN kf.zto.com', '网络异常'],
    ['net::ERR_INTERNET_DISCONNECTED', '网络异常'],
    ['浏览器调试连接已断开', '网络异常'],
    ['服务响应异常', '网络异常'],
    ['视觉结果无效', '识别不确定']
  ] as const
  for (const [reason, kind] of cases) assert.equal(classifyIssue(reason), kind, reason)
  for (const unknown of ['出现全新未登记错误 XYZ-42', '上游渠道返回错误码 E-9981', '某个未知失败']) {
    assert.equal(classifyIssue(unknown), '人工接管', unknown)
  }
})

test('规则模板：网点、物流、纯转人工与带咨询的转人工', () => {
  assert.equal(openingRule('查询网点电话'), '你好，我想查询网点的联系电话')
  assert.equal(openingRule('查询快递进度'), '请问我的快递到哪里了？')
  assert.equal(openingRule('会员积分怎么使用'), '')
  assert.equal(consultationText('转人工'), '')
  assert.equal(consultationText('转人工咨询网点电话'), '你好，我想查询网点的联系电话')
  assert.equal(consultationText('帮我确认包裹为什么没更新'), '你好，我想咨询：帮我确认包裹为什么没更新')
  assert.equal(doneReason('查询网点电话', '查询网点号码可点击下方蓝色按钮入口输入详细地址'), '已获取网点查询入口')
  assert.equal(doneReason('查询快递进度', '您的快件正在派送中，请保持电话畅通'), '已获取物流状态')
  assert.equal(asksOrder('请提供一下运单号'), true)
})
