# WORK.md · AIspider（2026-12-18）

下一步：开发120（转人工上限 4 次 + 发送回读兼容并发人工问候）已完成：开发119 默认转人工请求上限 3→4（知识库 FAQ/向量/评测同步），真实任务 `task-my6w5lgs-2p30` 验证 `transferAttempts=4`、`transferConfirmed=true`；开发120 修复转人工后发送咨询时并发人工问候导致 `sentBaseline` 拒绝确认、15 秒回读超时并误报等待超时/网络异常的问题，允许人工接入/问候行出现在我方新消息前（仍拒绝普通客服行、重复我方消息、前置插入/页面重置），回读超时文案改为「发送回读校验失败，停止且不重发」；先红→实现后绿、变异恢复旧限制先红后恢复绿；回归 Node 223 / Python 124 / eval ok / build 0 / smoke PASS 22；阶段 6 流程编排（离线试运行、保存/加载/删除、真实只读完成）与阶段 7 历史/成本与可观测性（历史详情、指标/调用链、展开最近调用、导出 CSV 表头含 TraceId/TaskId/阶段）代理实测通过；修复后真实现场复测通过（2026-12-28 16:24–16:26，任务 `task-my70hp7b-n2zi`：新会话 4 次「人工客服」→客服代表安怡接起→自动发送咨询→人工回复「单号」，`done/completed`、`transferAttempts=4`、`transferConfirmed=true`、`modelCalls=0`、无重复发送，截图 `docs/screenshots/flow-transfer.png`、`workbench.png`、`real-chat.png`）；阶段 5 控制未执行；剩余 D50-1 与已知边界。上一轮 开发118（异常分类文本匹配边界补齐 + 开发115 真实鼠标展开验收）已完成：`src/safety.ts` 的 `classifyIssue` 补充常见本地报错文案规则（登录失效：会话过期/未登录/身份验证失败；页面变化：标签页/地址栏/标题不匹配/目标缺失或不唯一/按钮/入口不可用/浏览器已关闭；网络异常：ETIMEDOUT/EAI_AGAIN/net::ERR_*/调试连接断开/服务响应异常；识别不确定：视觉结果无效），未知文案仍归「人工接管」；`tests/safety.test.ts` 新增边界用例先红（「会话已过期」实际「人工接管」期望「登录失效」）→ 实现后全绿，变异移除规则再次先红后恢复绿；生产工作台真实鼠标点击「最近调用」摘要展开成功（完整输入保留换行自动换行、成功调用显示输出、错误信息保持可见、展开前后无横向溢出，截图 `docs/screenshots/dev118-recent-expanded-input.png` / `dev118-recent-expanded-output.png`），开发115 低风险未验证项关闭；回归 Node 221 / Python 124 / eval ok / build 0 / smoke PASS 22；CI 运行 52228361664 success、ops:check PASS 7 / SKIP 0；剩余 D50-1 与已知边界。上一轮 开发117（D46-1 真实 Wi-Fi 断网现场验证）已完成：断网任务 `task-my6rxbj9-638l` 发送 1 条「人工客服」后真实断开 Wi-Fi，约 60.7 秒后 `manual` 安全停止（原因「等待结果超时，停止且不重复操作」，异常分类「网络异常」，`sent` 仅 1 条且无重发），验证生产 60 秒等待；恢复 Wi-Fi 并确认联网后任务 `task-my6s0qwn-ok9y` 真实客服页面变化被读取（客服代表晓绿接入并回复「您好」），以 `done`/`completed`/`transferConfirmed=true`/`modelCalls=0` 结束，`sent` 3 条无重复；D46-1 关闭，剩余 D50-1 与已知边界；无代码改动，回归沿用开发116（Node 220 / Python 124 / eval ok / build 0 / smoke PASS 22）；文档同步完成、CI 运行 52224769794 success、ops:check 待最终提交后复跑。上一轮开发116（D104-1 真实中通人工客服会话复验·在线）已完成：生产工作台启动「中通客服」自动流程（目标「转人工咨询网点电话」、AUTO、8 轮、60 秒），首次因登录态失效等待本人扫码（任务 `task-my6ptokh-h2fn` 登录等待超时安全停止，未发送）；本人登录后第一次重试因页面加载「对话已改变，未输入」安全停止（任务 `task-my6q4rlc-luzi`，未发送），第二次因等待结果超时安全停止（任务 `task-my6q5s8d-4xio`，`sent` 为空），第三次任务 `task-my6q6z2i-2ayj` 成功：`sent=["人工客服","人工客服","人工客服","你好，我想查询网点的联系电话"]`、`transferAttempts=3`、`transferConfirmed=true`、`turns=4`、`modelCalls=0`、`status=done`、`reason=已收到人工客服回复`、`outcome=completed`；真实页面显示「会话被客服代表苏沐接起」，人工回复「我是人工很高兴为您效劳~ / ~在的亲 抱歉让您久等了 / 在的亲 / 或可提供您的地址，为您查询当地网点号，您咨询网点查询下」；`trace-events.jsonl` 记录上述 task 启动/结束。D104-1 关闭；剩余 D46-1 剩余、D50-1 与已知边界；无代码改动，回归沿用开发115（Node 220 / Python 124 / eval ok / build 0 / smoke PASS 22）；CI 运行 52218491613 success；ops-check 待最终提交后复跑。此前开发115（工作台观测面板最近调用改为摘要 + 可展开详情）已完成：`desktop/ui.ts` 新增 `callSummary`（空白折叠、超过 64 字截断加 `…`、空输入显示「（无输入记录）」），最近调用改用原生 `<details class="obs-recent-detail">` 默认显示两行内摘要，点击「展开/收起」查看完整输入（保留换行）、输出与阶段/traceId/taskId，错误信息保持可见，摘要与详情均来自脱敏记录；`desktop/style.css` 增加摘要/详情样式，不新增按钮/输入框（`aside button` 8 / `aside input` 5），`.obs-scroll` 展开前后均无横向溢出；`desktop/main.ts` 冒烟种子加入长提示词并扩展断言（`.obs-recent-detail` 数量、默认收起、摘要 ≤66 字且以 `…` 结尾、完整输入/输出/阶段、展开后无敏感原文、无横向溢出）；先红 `模型调用监控检查失败 recent-details` → 构建退出 0、smoke PASS 22（一次已知外部焦点偶发后单独重跑通过）；变异 2 项（截断上限 64→1000 → `recent-summary` fail；`<details>` 默认 open → `recent-default-open` fail）先红后恢复绿；Node 220 / Python 124 / eval --check ok；CI 运行 52149869449 success；ops-check 待最终提交后复跑。此前开发114（文档收口：移除 D44-1 欠债项并更新剩余待做事项）已完成：README 欠债表删除 D44-1 行、已知边界移除 D44-1 编号并保留「费用估算口径」说明、D113-1 状态改为已完成（开发114 从欠债清单移除），新增「剩余待做事项（截至开发114）」：D104-1 真实中通人工客服会话复验、D46-1 剩余（真实物理断网/代理完整自动流程端到端、生产 60 秒等待、真实客服侧页面变化、异常分类按本地报错文本匹配需补规则/用例）、D50-1 第二台机器与 `--no-runtime` 目标机验证，已知边界：D50-2 安装包/签名/自动更新、D30-1 跨用户/机器、D38-1 300 毫秒强杀窗口/进行中流程不恢复/本机缓存不加密、多显示器、真实客服分布评测、历史 15:11 根因、D25 第二真实业务跳过、Agentic RAG 不做；纯文档无代码/测试改动，回归沿用开发113（Node 220 / Python 124 / eval ok / build 0 / smoke PASS 22），D44-1 关闭；CI 运行 52147788827 success；ops-check 待最终提交后复跑。此前开发113（成本与可观测性收口：trace 关联、预算护栏、脱敏/保留、工作台观测面板）已完成：模型日志新增可选 `traceId/taskId/phase`（CSV 末尾追加 `TraceId,TaskId,阶段`），新增同目录 `trace-events.jsonl`（`TRACE_EVENT_LOG` 可覆盖）记录 task/rag/draft/vision 事件，建议草稿（RAG→模型→草稿）与自动流程（任务启动→Dify 回复→任务结束）按 `traceId` 串联；写入与读取脱敏新增图片 `data:image/...;base64,...` → `[图片已省略]`；模型与 trace 日志超过 `OBS_LOG_MAX_BYTES`（默认 2,000,000）时保留最后 `OBS_LOG_MAX_ROWS`（默认 3000）行原子裁剪；新增可选预算护栏 `MODEL_BUDGET_DAILY_CNY`（单日）/`MODEL_BUDGET_TASK_CNY`（单任务），调用前检查，达到上限写 `blocked` 记录且不发请求，未设置不限制；观测视图输出 P95 耗时、成功率、按操作分组 Top5、合并 trace 事件与模型记录的调用链、事件与预算状态；工作台监控区升级为「成本与可观测性」卡片（保留既有指标文本与导出/脱敏/清空 3 个按钮，新增 P95/成功率/预算进度条或「未设置预算上限」/按操作/可折叠调用链/最近调用，`.obs-scroll` 最高 420px 垂直滚动且无横向溢出，不新增按钮/输入框，`aside button` 仍 8 个、`aside input` 仍 5 个）；费用仍为本地估算并标「估算（非账单）」，不做服务商账单对账；先红 `tests/observability.test.ts` 6 用例（缺 `src/observability.ts`）→ 6 pass；Node 220 pass / Python 124 OK / `rag.py eval --check` ok / build 0 / smoke PASS 22（含 `model call monitor` 扩展断言）；变异 2 项（预算拦截条件改 `false&&` → C113-3 fail 并实际发起 fetch；trace 事件写入条件改 `false&&` → C113-5 fail）均先红后恢复绿；D44-1 于开发114 关闭并从欠债清单移除（费用仍为本地估算、不对账，仅保留口径说明）；CI 运行 52146538123 success；ops-check 待最终提交后复跑。此前开发112（D47-1 远程视觉真实联调与健壮解析）已完成：`VISION_MODEL` 可配置默认 `deepseek-flash`（界面称 DeepSeek V4.1-Flash；`v4.1-flash` 非可用模型 ID），请求带 `stream:false` 与 DeepSeek `thinking:{type:'disabled'}`；兼容 JSON 对象/数组/单对象/markdown 代码块响应并统一校验（≤100 项、`text` 字符串、`x/y` 0–1，异常报「视觉结果无效」）；远程视觉调用写入模型记录（`operation:'vision'`，记录服务/端点/固定输入说明/输出/耗时/token/状态，不记录图片 base64）；仅显式 `--vision` 且控件与 OCR 无文字时调用，默认关闭；使用已提供 DeepSeek 密钥真实联调 `deepseek-flash` 多模态接口，`readText(..., vision=true, adaptive=true)` 返回「客服消息 12345」并完成自适应坐标映射（日志 `DeepSeek / vision / ok / 961ms / 274 tokens`，无密钥与图片泄漏）；先红 4 用例失败 → target.test 43 pass / Node 214；变异 3 项（默认模型回退、关闭 JSON 提取、关闭成功记录）均先红后绿；Python 124 / eval --check ok / build 0 / smoke PASS 22；CI 首次 52136574179 因 int8 跨 CPU 向量余弦 0.997484 < 0.999 失败，放宽至 0.99（错位条目 <0.94）后 CI 52137072332 success；ops-check PASS 7 / SKIP 0；D47-1 关闭。此前开发111（本地 bge-small-zh-v1.5 ONNX int8 神经 embedding 接入）已完成：`python/rag.py` 默认使用 `bge-small-zh-v1.5-onnx-int8`（512 维，`knowledge/models/bge-small-zh-v1.5/model.int8.onnx` + `tokenizer.json`，离线、不引 torch/transformers；缺模型/onnxruntime 回退哈希，`AISPIDER_EMBEDDER=hash` 强制回退）；纯 Python WordPiece 对齐 tokenizer.json；`load_vectors` 按 embedder/语料版本加载向量；多意图保留各子查询语义 Top1；重建 `vectors.json` 与评测报告；`config/release.json` 纳入知识库与模型，`requirements.txt` 加 onnxruntime；先红 errors=4 → test_rag 15 / Python 124；变异 2 项均先红后绿；eval-v3 87 条 hybrid Recall@3 100.0% / Hit@1 96.2% / 全期望 100.0% / 拒答 100.0% / 误拒 0.0% / 9.40ms（vector Hit@1 96.2%；hash 回退门禁 Hit@1 92.5%）；Node 209 / build 0 / smoke PASS 22 / ops PASS 7 / SKIP 0；CI 运行 52134652286 success；神经 embedding 边界关闭。剩余：D104-1 真实中通会话复验（明天）、D46-1 剩余、D50-1 第二台机器、已知边界（真实客服分布评测等）。

开发110 历史（D46-1 部分进展：真实断网下工作台建议草稿失败与恢复）已完成：用户手动真实断网后点「生成建议草稿」，界面显示「未生成：模型生成失败：模型调用失败：网络连接失败」，模型日志 DeepSeek workflow error / 网络连接失败 / 108ms，无无限等待（失败太快未及显示「生成中…」），引用保留；恢复网络后重试先显示「生成中…」，约 1645ms 成功（「已生成建议草稿（未发送）」、模型生成、引用 branch-sh-01、含「仅供参考，不自动发送」提醒），日志 DeepSeek workflow ok / 683ms / 449 tokens；无代码改动，回归沿用 Python 121 / Node 209 / build 0 / smoke PASS 22；按用户决定不新增断网续写/重放/半成品功能；D46-1 保持未关闭：剩余完整工作台自动流程真实断网/代理端到端、生产 60 秒等待、真实客服侧页面变化；D104-1 仅剩真实中通人工客服会话复验（计划明天）；D50-1 第二台机器；CI 运行 52129912247 success，ops 提交后回填；已知边界：真实客服分布评测、神经 embedding、历史 15:11 根因、D47-1、D44-1 费用不对账、D50-2、D30-1、D38-1、多显示器、D25。 此前开发109（D104-1 真实模型建议草稿联调 + 循环结束点模拟复验）已完成：经用户授权用生产工作台正常路径读取 `.local-keys`（不打印密钥），`window.desk.status()` Dify/DeepSeek 均 true；界面点击「生成建议草稿」真实模型生成（引用 branch-sh-01、含「仅供参考，不自动发送」提醒、非本地模板）；模型日志两次 DeepSeek workflow ok（724ms/419 tokens/0.000838、567ms/429 tokens/0.000858）；循环结束点模拟复验：离线模拟 normal → 目标完成 4 行、manual → 人工接管 4 行，flow-endings/loop 测试全过；无代码改动，回归沿用 Python 121 / Node 209 / build 0 / smoke PASS 22；CI 运行 52127305038 success，ops 提交后回填；D104-1 保持部分完成：仅剩真实中通人工客服会话复验（计划明天，需客服在线并允许发送少量测试消息）；剩余 D46-1 物理断网暂缓、D50-1 第二台机器；已知边界：真实客服分布评测、神经 embedding、历史 15:11 根因、D47-1、D44-1 费用不对账、D50-2、D30-1、D38-1、多显示器、D25。 此前开发108（收口 D36-1：输入回读瞬态重试 + 观察项关闭）已完成：`python/desktop.py` `type` 回读改为最多 3 次/间隔 150ms 瞬态重读（一致即过，持续不一致仍发送前停止不重发）；`tests/test_resume.py` 新增瞬态恢复用例并保留少字/为空停止用例；先红 `ValueError: 输入回读不一致`（errors=1）→ test_resume 58 pass、Python 121 OK；变异重读改回 1 次 → 新增用例 fail 恢复后绿；Node 209、build 0、smoke PASS 22；CI 运行 52125986812 success（构建 + Node 209 + Python 121 + RAG eval gate）、ops 最终提交后复跑；D36-1 关闭（自然 `clipped` 已由开发103 真实只读注入验证，历史 15:11 根因列已知边界）；剩余：D104-1（真实模型草稿未联调）、D46-1 暂缓、D50-1 第二台机器；已知边界：真实客服分布评测、神经 embedding、历史 15:11 根因、D47-1、D44-1 费用不对账、D50-2、D30-1、D38-1、多显示器、D25。 此前开发107（收口 D106-1 / D105-1：eval-v3 87 条 + 隐含多意图 + RRF 调优 + 安全对抗补强）已完成：`knowledge/eval.json` 升 eval-v3（61→87：exact 21/paraphrase 20/multi 12 含 3 条无标点隐含/uncovered 16/adversarial 18 新增 10 条敏感越权）；`knowledge/corpus.json` 升 kb-v3（faq-lost 补寄丢/丢了 tags）；`python/rag.py` 新增 `IMPLICIT_INTENT_CUES` 隐含拆分（模态字前移、实体词不触发）、`RRF_BM25_WEIGHT`/`RRF_VECTOR_WEIGHT` 加权 RRF（36 组权重+7 个 k 网格搜索，保持等权 k=60 如实记录）、STOP_WORDS 加「处理」、SYNONYM_GROUPS 独立丢件组（「丢件」从理赔组移出）、`SENSITIVE_PATTERNS` 扩充、门禁收紧 recall3≥0.95/hit1≥0.90/falseRefusal≤0.05/allExpected≥0.90；重建 `vectors.json` 并重生成报告；复评 hybrid Recall@3 100.0%、Hit@1 92.5%、全期望 100.0%（multi 12/12）、拒答率 100.0%（34/34）、误拒 0.0%、2.34ms；BM25 92.5%/88.7%/57.1%/误拒 5.7%；vector 100.0%/73.6%/71.4%；先红 test_rag 12、变异 3 项先红后绿；Python 120 OK、Node 209、build 0、smoke PASS 22；CI 运行 52124418884 success（构建 + Node 209 + Python 120 + RAG eval gate）、ops 最终提交后复跑；剩余：D36-1 观察项、D46-1 暂缓、D50-1 第二台机器、D104-1（真实模型草稿未联调）；已知边界不做：真实客服分布评测（需真实脱敏数据）、神经 embedding（需模型依赖，接口可替换）、D47-1、D44-1 费用不对账、D50-2、D30-1、D38-1、多显示器；D105-1/D106-1 本轮收口。 此前开发106（hybrid 多意图子查询拆分 + RRF 融合与全期望命中率门禁）已完成：`python/rag.py` 新增 `QUERY_SPLIT_PATTERN`/`split_query`（按标点或 以及/并且/还有/和 拆子查询，单意图原样返回），检索拆为 `_search_single`/`_search_multi`，hybrid 多子查询把「原问句 + 各子查询」结果列表一起 RRF 融合（避免挤掉单意图 Top1，输出 `subQueries`）；`EVAL_THRESHOLDS['hybrid']['allExpectedRate']` 0.50→0.90；`render_markdown` 说明补多意图拆分口径并重生成 `docs/知识库检索评测报告.md`；复评 hybrid Recall@3 100.0%、Hit@1 95.1%、全期望 100.0%（multi 8/8）、拒答率 100.0%、误拒 0.0%、1.90ms；BM25 95.1%/90.2%/70.0%/误拒 4.9%；vector 100.0%/68.3%/80.0%；先红 test_rag 11、变异 `split_query` 恒返回 [text] → test_rag 2 fail 且 `eval --check` ok:false（0.7<0.9，退出 1）恢复后全绿；Python 119 OK、Node 209、build 0、smoke PASS 22；CI 运行 52122118834 success（构建 + Node 209 + Python 119 + RAG eval gate）、ops 最终提交后复跑；剩余：D36-1 观察项、D46-1 暂缓、D50-1 第二台机器、D104-1（真实模型草稿未联调）、D105-1（评测集自建非真实分布、安全拒答正则需补对抗样本、embedder 非神经）、D106-1（隐含多意图/嵌套问句未覆盖、RRF 权重未调优）；已知边界不做：D47-1、D44-1 费用不对账、D50-2、D30-1、D38-1、多显示器；D25/D26-1 已归档收口。 此前开发105（评测集扩量 eval-v2 + 分类指标/失败案例 + eval --check 门禁接入 CI）已完成：`knowledge/eval.json` 升 eval-v2 共 61 条（exact 17 / paraphrase 16 / multi 8 / uncovered 12 / adversarial 8），`knowledge/corpus.json` 升 kb-v2（`faq-sign` 补快递/物流/没拿到 tags）并重建 `knowledge/vectors.json`；`python/rag.py` 增通用停用词（我想/比较/显示/近点）、「签收」同义词组、`SENSITIVE_PATTERNS`/`safety_refusal` 显式拒答（提示词注入/密钥/索要密码/查机主，正常「验证码能给客服吗」不受影响）、分类指标/`allExpectedRate`/`badCases`/`check_report`/`EVAL_THRESHOLDS` 与 CLI `eval --check`；CI test 任务新增 `RAG eval gate`；扩量初评暴露 q26/q31 误拒、q28 误召回 faq-lost 并修复；复评 hybrid Recall@3 100.0%、Hit@1 95.1%、全期望 70.0%（multi 62.5%）、拒答率 100.0%（20/20）、误拒 0.0%、1.50ms；BM25 95.1%/90.2%/误拒 4.9%；如实结论 +4.9% 未达 5pp 阈值需谨慎、保留 hybrid 默认；报告重生成 `docs/知识库检索评测报告.md`；先红 test_rag 10、Python 118 OK、Node 209、smoke PASS 22，变异两项（关闭敏感词拦截→3 fail、门禁恒 ok→1 fail）先红后恢复绿；CI 运行 52117639342 success（构建 + Node 209 + Python 118 + RAG eval gate）、ops 最终提交后复跑；剩余：D36-1 观察项、D46-1 暂缓、D50-1 第二台机器、D104-1（真实模型草稿未联调）、D105-1（评测集自建非真实分布、multi 全期望 62.5% 未调 RRF、安全拒答正则需补对抗样本、embedder 非神经）；已知边界不做：D47-1、D44-1 费用不对账、D50-2、D30-1、D38-1、多显示器；D25/D26-1 已归档收口。 此前开发104（本地知识库混合检索与建议草稿 + 循环对话四点补强）已完成：自建 `knowledge/corpus.json`（kb-v1，40 条虚构示例）、`knowledge/eval.json`（eval-v1，24 条）、`knowledge/vectors.json`（本地哈希+同义词 embedder，dim 256）；`python/rag.py` 实现 jieba+BM25+向量+RRF 混合检索与 `build/retrieve/eval`，离线评测 hybrid Recall@3 100.0%（BM25 87.5%，+12.5%）、Hit@1 87.5%、未覆盖拒答率 100.0%、误拒 0.0%、平均 1.64ms，结论保留向量与 RRF 默认 hybrid，报告见 `docs/知识库检索评测报告.md`；`src/rag.ts`/`src/suggest.ts`/`prompts/suggest-reply-v1.md` 实现建议草稿（模板/模型+引用+输出拦截，仅展示不自动发送），工作台新增「知识库建议草稿 · 仅供参考，不自动发送」区；`src/safety.ts`/`src/flow.ts` 完成循环补强四点（目标字段与 `goalSatisfied`、相同回复重复/连续 3 次 pending/连续 3 轮无进展停止、显式结束信号、`outcome`+`evidence` 并持久化到历史与展示）；先红 Python 8、suggest 8、flow-endings 6，变异三项（关闭输出拦截/关闭重复检测/`acceptable` 恒真）均红后恢复绿；回归 Node 209、Python 116、build 0、smoke 解锁后复跑完整 PASS 22（含新增 `PASS knowledge suggest draft`）、CI 运行 52061649642 success（构建 + Node 209 + Python 116）、最终提交后 ops PASS 7 / SKIP 0；剩余：D36-1 观察项、D46-1 暂缓、D50-1 第二台机器、D104-1（本地 embedder 非神经、评测集小规模自建、工作台真实模型草稿未联调）；已知边界不做：D47-1、D44-1 费用不对账、D50-2、D30-1、D38-1、多显示器；D25/D26-1 已归档收口。 此前开发103（D33-1 余项真实只读复验，无代码/测试改动）已完成：真实中通客服页只读（0 输入/0 点击/0 发送）——① 非最大化窗口（`[0,0,1100,824]` show=1）经真实 worker `bind` 自动最大化（`[-7,-7,1543,831]` show=3），`layout` 返回列 `[0.277,0.966]`、自适应 `scan` 含欢迎气泡 `col=0.215 hint=客服` 并排除推荐菜单；② `bind` 后运行中还原窗口，`scan` 立即「窗口位置或大小改变，已停止」，重新最大化后恢复；③ 真实气泡几何用收紧区域触发 `clipped:true`，生产 `readChecked` 瞬态重试 1 次恢复（`scans=2`）、持续裁切 3 次停止（`scans=3`）；回归 Node 195、Python 108、build 0、smoke PASS 21、ops PASS 7 / SKIP 0；`.\stop.cmd` 关闭专用浏览器 9 进程。D33-1 关闭；自然转接过渡瞬态 `clipped` 归 D36-1 观察项；剩余：D36-1 观察项、D46-1 暂缓、D50-1 第二台机器最后；已知边界不做：D47-1、D44-1 费用不对账、D50-2、D30-1、D38-1、多显示器；D25/D26-1 已归档收口。 此前开发102（D26-1 历史欠债拆分收口，纯文档无代码/测试改动）已完成：核对 D26-1 三项——真实发送校准属安全设计且已真实现场复验（开发75/85/92–94/98），关闭；Dify 输出异常已有 `outputIssue` 拦截（缺字段/非文本/空/超长/控制字符/思考标记/疑似密钥）与 `tests/models.test.ts`、`tests/workflow-model.test.ts`、`tests/target.test.ts` 覆盖，关闭；多缩放/窗口尺寸已由开发82/83/97 自适应只读复验，非最大化余项归 D33-1；多显示器拆出列为已知边界（自用单屏不做）。同步 README 欠债表/已知边界/未验证项汇总、`docs/测试报告.md` 未验证段（并修正已完成的流程编排并行执行与过期表述）、WORK.md 交付约定新增欠债口径同步规则；回归 `npm.cmd test` 195 pass、`npm.cmd run ops:check` PASS 7 / SKIP 0。剩余：D33-1 余项、D36-1 观察项、D46-1 暂缓、D50-1 第二台机器最后；已知边界不做：D47-1、D44-1 费用不对账、D50-2、D30-1、D38-1、多显示器；D25/D26-1 已归档收口。此前开发101（D44-1 导出 CSV 自动清理与自用已知边界标注）已完成：`src/modelLog.ts` 的 `exportModelCalls` 默认导出到 `exports` 目录写入后仅保留最近 10 个匹配 `model-calls-YYYYMMDD-HHMMSS.csv` 的普通文件并删除更早旧导出（目录内其他文件/目录与显式 `dest` 路径不动，删除失败不影响导出），返回值新增 `removed`；`tests/model-maintenance.test.ts` 新增 `C101-1`（先红 `expected 3 actual undefined`，实现后 5 pass；变异 `removed=0` 报 `0 !== 3`，恢复后绿）；README 欠债表新增「已知边界（自用场景不计划实现）」并把 D47-1 远程视觉、D44-1 费用不对账、D50-2 安装包/签名/自动更新、D30-1 跨用户/机器、D38-1 300ms 窗口/进行中流程不恢复/缓存不加密标为已知边界；回归 Node 195 pass、Python 108 OK、build 退出 0、smoke PASS 21。剩余：D33-1 余项、D36-1 观察项、D46-1 暂缓、D26-1、D50-1 第二台机器最后；已知边界不做：D47-1 远程视觉、D44-1 费用不对账、D50-2 安装包/签名/自动更新、D30-1 跨用户/机器、D38-1 300ms 窗口/进行中流程不恢复/缓存不加密。此前开发100（D38-1 本地存储写入后即时落盘）已完成：`desktop/preload.ts` 暴露 `flushStorage()`（`desk` IPC）；`desktop/main.ts` 的 `desk` 处理器新增 `flushStorage` 操作（沿用来源校验、计数并调用 `wc.session.flushStorageData()`），冒烟新增 `storageFlushes>=1` 检查（`PASS storage flush`）；`desktop/ui.ts` 的 `writeLocal` 成功写入/删除后经 300ms 合并调度请求刷新（`api.flushStorage().catch(()=>{})`），`saveTaskConfig` 改走 `writeLocal`；先红：仅加主进程计数与冒烟检查时 `Error: 本地存储落盘刷新检查失败 {"storageFlushes":0}`（PASS candidate review 后失败，exit 1；首次外部焦点瞬态失败后重跑）；实现后 build 退出 0、smoke PASS 21（含 `PASS storage flush`）；变异删除 `writeLocal` 内 `scheduleStorageFlush()` 调用后冒烟再次 `storageFlushes:0` 变红，恢复后 PASS 21；现场真实只读采集 00:25:45–00:25:47（UIA 0 条、排除 13 条推荐菜单）后约 13 秒（00:26:00，早于约 36 秒自然延迟）强杀，`000007.log`（226460 字节，mtime 00:25:47）已含 `aispider.lastFrame.v1`（count=2）与 00:25:47 日志；重启（pid 20324，00:26:11）恢复 00:25:45–00:25:47 日志、实时画面图片与标记区、配置与历史监控；回归 Node 194 pass、Python 108 OK、build 0、smoke PASS 21。剩余：约 300 毫秒合并窗口内强杀可能丢最后一次写入（正常关闭即时落盘）、断电/磁盘错误未验证；D33-1 余项、D36-1 观察项、D46-1 暂缓、D47-1 远程视觉、D44-1 账单对账/导出自动删除、D30-1/D26-1 留债、D50-2、D50-1 第二台机器最后。此前开发99（D38-1 整进程关闭重启真实复验，无代码改动）已完成：真实工作台（Electron 42，本机用户数据目录）完成强制结束进程树与正常关闭两类整进程关闭重启复验——关闭前为业务「中通客服」/UIA 优先 OCR 兜底/单次读取/目标「转人工咨询网点电话」/轮次 8/超时 60、历史任务「12/26 15:24 · 已停止 · 转人工咨询网点电话」（已停止·人工接管、对话 8 条、已发送「人工客服」、转人工 1 次/模型 0 次）；强杀（`taskkill /PID 13636 /T /F`）后重启恢复配置六项、历史任务、监控、旧日志并追加「00:00:33 已从本机历史恢复上次监控与结果」；真实只读采集（00:03:23–00:03:25、00:05:16–00:05:18，UIA 0 条、排除 13 条推荐菜单）产生画面；发现 Chromium localStorage 提交延迟：采集后约 15 秒强杀时 `000003.log`（1742/2222 字节）无 `lastFrame.v1`，等待约 36 秒（00:04:01，220365 字节）后 `lastFrame.v1` 与采集日志落盘，强杀重启恢复「00:03:23–00:03:25」日志、图片与「识别区域 · X 20–97% / Y 22–74% · 0 个标记」；正常关闭（`CloseMainWindow`）即时落盘（`000004.log` 220697 字节含 `lastFrame.v1` 与 00:05:18 日志），重启（pid 23544，00:06:00）恢复配置/历史/监控、00:05:16–00:05:18 日志与画面图片、追加「00:06:01 已从本机历史恢复上次监控与结果」；同步修正 README 两处旧说法（配置与监控已持久化、运行日志与最近画面跨重启保存并注明强杀约 30 秒内可能丢最近未落盘日志/画面，任务历史/监控由主进程独立写入不受影响）；回归 Node 194 pass、Python 108 OK、build 0、smoke PASS 20。剩余：D38-1 崩溃即时落盘（可选 `session.flushStorageData()`）、D33-1 余项、D36-1 观察项、D46-1 暂缓、D47-1 远程视觉、D44-1 账单对账/导出自动删除、D30-1/D26-1 留债、D50-2、D50-1 第二台机器最后。此前开发98（D49-1 真实网页点击/输入区域覆盖现场复验与动作前自动绑定）已完成：真实中通客服页完成读取前置验证与纯动作两步流程验证：点击欢迎气泡文字并传点击区域 `0.2,0.1,0.97,0.74`、输入草稿「你好」并传输入区域 `0.25,0.75,0.95,0.99`，日志出现核对/已点击/已输入、textarea 读回「你好」、无新增我方气泡、草稿随后清空；期间修复无读取前置步骤时动作前未绑定目标的问题：`src/workflowRun.ts` 新增可选 `beforeAct`（首次点击/输入前调用一次，失败中止），`desktop/main.ts` 传入 `beforeAct` 在未绑定时 `plugin.bind(reuse-only)` 并在读取成功后标记已绑定；先红 C98-1 后绿，变异去掉 beforeAct 后 C98-1 变红；回归 Node 194 pass、Python 108 OK、build 0、smoke PASS 20。剩余：D33-1 余项、D38-1 整进程重启冒烟、D36-1 观察项、D46-1 暂缓、D47-1 远程视觉、D44-1 账单对账/导出自动删除、D30-1/D26-1 留债、D50-2、D50-1 第二台机器最后。此前开发97（D33-1 OCR 路径列内方向与触边裁切几何）已完成：`python/desktop.py` 的 `recognize` 输出归一化 `box`，`vision(area)` 将 `box` 映射到窗口坐标；新增 `ocr_geometry(row,column,area)` 为带 layout 的自适应 OCR 补 `col`、`hint`（<=.45 客服、>=.55 我方、中间不标）及识别框触历史区域边缘 0.1% 容差的 `clipped:true`；非自适应 OCR 不传 layout 保持原样；先红 C97-1/2/3（缺 box/未映射/hint 空）后绿，C97-4 保持；变异 clipped 固定 False 后 C97-3 AssertionError；回归 Python 108 OK、Node 193 pass、build 0、smoke PASS 20（首次三次外部焦点瞬态后重跑）。剩余：D49-1 真实网页点击/输入动作区域覆盖未现场复验；D33-1 文字完整但气泡裁切无法识别、非自适应 OCR 无列几何、无 Text 无 messageGroup、瞬态 clipped 重试真实未触发、真实非最大化窗口未现场复验（触边 clipped 近似需观察误报）；D38-1 整进程关闭重启未单独复验；D36-1 观察项；D46-1 断网暂缓；D47-1 远程视觉；D44-1 账单对账/导出自动删除；D30-1/D26-1 留债；D50-1 第二台机器放最后。此前开发96（D49-1 工作流并行执行步骤）已完成：`src/workflow.ts` 新增 `WorkflowParallelStep`（2–4 个非空分支、全局唯一 id、嵌套深度上限，并行分支禁止点击/输入，允许读取/等待/模型/条件/循环/嵌套并行）；`runWorkflow` 共享步骤计数并发执行分支、分支基于变量快照独立运行、父步骤先记「并行执行 id · N 个分支」、所有分支 settle 后按分支顺序合并日志/保存变量/模型调用数、任一分支出错等待其余分支结束后按序抛第一个错误；`src/workflowRun.ts` `walkActions` 遍历并行分支；`desktop/ui.ts` 新增并行执行类型/默认两分支等待/分支步骤添加与 2–4 分支增删；先红 C96-1/C96-2 未知步骤类型 parallel，C96-1 steps 期望修正 2→3，变异跳过写入合并后 C96-1 AssertionError；冒烟覆盖并行添加/文案/增加分支/删除后离线运行通过，PASS 20；全量 Node 193、Python 104、build 0。剩余：D49-1 真实网页点击/输入动作区域覆盖未现场复验；D33-1 瞬态 clipped/非最大化窗口/OCR hint 等、D38-1 整进程关闭重启未单独复验、D36-1 观察项、D47-1 远程视觉、D44-1 剩余账单对账/导出自动删除、D30-1/D26-1 留债；D46-1 断网暂缓；D50-1 第二台机器放最后。此前开发95（D49-1 循环步骤可选条件表单）已完成：`src/workflow.ts` 导出 `conditionWithOp`/`conditionValue`，条件步骤与循环条件共用（空操作返回 undefined、新建默认字段 result、按操作默认值、truthy/exists 删 value、gt/lt 保留数字或归 0、其他转字符串；比较值 gt/lt 合法数字转 number）；`desktop/ui.ts` 循环步骤新增可选「循环条件（可选）」下拉与按需「条件字段/比较值」，切回不设置删除 `while`；先红 `tests/workflow.test.ts` C95-1 缺导出，冒烟先红 loop-add/while-init，变异 truthy 保留旧值后 C95-1 报 AssertionError；冒烟覆盖循环条件初值、包含默认 result/空比较值、编辑并删除后原离线流程通过，PASS 20；全量 Node 191、Python 104、build 0。剩余：D46-1 真实物理断网/代理与 60 秒等待（你要求先不做断网）、D50-2 安装包/代码签名/自动更新、D33-1 瞬态 clipped/非最大化窗口/OCR hint 等、D49-1 其他动作复杂参数表单/并行执行、D47-1 远程视觉、D44-1 剩余账单对账/导出自动删除、D30-1/D26-1 留债；D50-1 第二台机器放最后。此前开发94（D49-1 点击/输入动作识别区域运行透传与校验）已完成：`src/workflowRun.ts` 点击/输入参数白名单加入 `area`，`normalizeActArgs` 保留 area 副本传给动作适配器，非法区域仍由 `validateWorkflow` 在运行前拒绝；先红 `tests/workflow-run.test.ts` C94-1 报「点击参数包含未支持字段：area」，变异取消 area 透传后 C94-1 报 AssertionError，恢复后通过；全量 Node 190、Python 104、build 0、smoke PASS 20；已同步更新 `local-notes.md` 面试稿（基线/已完成/未做边界）与 `docs/测试报告.md`（Node 190/Python 104/smoke 20）。剩余：D46-1 真实物理断网/代理与 60 秒等待（你要求先不做断网）、D50-2 安装包/代码签名/自动更新、D33-1 瞬态 clipped/非最大化窗口/OCR hint 等、D49-1 其他动作复杂参数表单/并行执行、D47-1 远程视觉、D44-1 剩余账单对账/导出自动删除、D30-1/D26-1 留债；D50-1 第二台机器放最后。此前开发93（D49-1 点击/输入动作识别区域表单与覆盖）已完成：`src/workflow.ts` 抽取 `validArea` 并导出 `actionArea`（合法 `args.area` 覆盖否则回退）；`desktop/main.ts` 点击/输入适配器改用 `actionArea(args,plugin.actArea??plugin.area)`；`desktop/ui.ts` 抽取 `workflowAreaField` 供读取/点击/输入共用；先红 `tests/workflow.test.ts` C93-1 缺导出，变异 actionArea 总回退后 C93-1 报 AssertionError，恢复后通过；冒烟覆盖点击步骤空初值、非法 `0.3` 提示与删除后原离线流程/区域检查通过，PASS 20；全量 Node 189、Python 104、build 0。剩余：D46-1 真实物理断网/代理与 60 秒等待（你要求先不做断网）、D50-2 安装包/代码签名/自动更新、D33-1 瞬态 clipped/非最大化窗口/OCR hint 等、D49-1 其他动作复杂参数表单/并行执行、D47-1 远程视觉、D44-1 剩余账单对账/导出自动删除、D30-1/D26-1 留债；D50-1 第二台机器放最后。此前开发92（D49-1 流程编排读取步骤识别区域表单与校验）已完成：`desktop/ui.ts` 读取步骤新增「识别区域（x1,y1,x2,y2，可选，留空用默认）」输入框，合法 4 个 0–1 数字且 x1<x2、y1<y2 写数组，留空删除 `area`，未完成/非法文本保留输入；`src/workflow.ts` 新增 `validateArea`，保存/运行统一报「识别区域需为 x1,y1,x2,y2（0–1，x1<x2，y1<y2）」；先红 `tests/workflow.test.ts` C92-1 报 Missing expected exception，变异禁用校验后 C92-1 变红，恢复后通过；冒烟覆盖初始 `0.2,0.22,0.97,0.74`、非法 `0.2,0.22` 提示与修正 `0.1,0.2,0.9,0.8` 离线通过，PASS 20；全量 Node 188、Python 104、build 0。剩余：D46-1 真实物理断网/代理与 60 秒等待（你要求先不做断网）、D50-2 安装包/代码签名/自动更新、D33-1 瞬态 clipped/非最大化窗口/OCR hint 等、D49-1 其他动作复杂参数表单/并行执行、D47-1 远程视觉、D44-1 剩余账单对账/导出自动删除、D30-1/D26-1 留债；D50-1 第二台机器放最后。此前开发91（D44-1 缓存/推理 Token 分项与费用口径标注）已完成：`src/dify.ts` 解析缓存/推理字段并写入三处调用记录（非法/超限忽略，兼容旧记录）；`src/modelLog.ts` 记录/解析/汇总新增 `cachedInputTokens`/`reasoningOutputTokens`，`estimateCallCost` 支持缓存输入单价环境变量（未配置回退输入单价，推理不重复计费），CSV 增加 `输入缓存Token`/`输出推理Token`/`计费口径（估算（非账单））`；界面监控显示 `缓存命中 / 推理`；先红 `tests/model-usage.test.ts` C91-1/2/3 与表头断言，变异禁用缓存单价 C91-2 报 `expected 0.00028 actual 0.00032`，恢复后通过；冒烟种子缓存 200/推理 50 断言通过，PASS 20；全量 Node 187、Python 104、build 0、smoke PASS 20。剩余：D46-1 真实物理断网/代理与 60 秒等待（你要求先不做断网）、D50-2 安装包/代码签名/自动更新、D33-1 瞬态 clipped/非最大化窗口/OCR hint 等、D49-1 限制、D47-1 远程视觉、D44-1 剩余账单对账/导出自动删除、D30-1/D26-1 留债；D50-1 第二台机器放最后。此前开发90（D38-1 运行日志与最近实时画面跨重启恢复）已完成：新增 `src/viewSnapshot.ts`（日志键 `aispider.runLogs.v1` 最多 80 条、画面键 `aispider.lastFrame.v1` 图片 base64 上限 1,500,000 字符、按业务/结构/候选方向严格校验）；`desktop/ui.ts` 分键保存并按上次业务恢复日志与画面，切换业务覆盖新业务初始日志并移除旧画面，清空历史清除日志/画面/保存键，提示改为「仅留在本机（不上传）」；先红 `tests/view-snapshot.test.ts`（模块缺失→C90-1 测试顺序修正→2 pass），Electron 冒烟新增 `wc.reload()` 恢复日志、图片/2 标记、`候选 2 · 已核对对话 1` 与切换业务清除检查，变异关闭日志恢复时冒烟失败 `重启日志与画面恢复检查失败 {"step":"restore"}`，恢复后 PASS 20（原 19）；全量 Node 184、Python 104、build 退出 0、smoke PASS 20。不恢复进行中的流程/不自动发送；缓存仅本机不加密不跨机器；未单独做整进程关闭重启复验。剩余：D46-1 真实物理断网/代理与 60 秒等待（你要求先不做断网）、D50-2 安装包/代码签名/自动更新、D33-1 瞬态 clipped/非最大化窗口/OCR hint 等、D49-1 限制、D47-1 远程视觉、D44-1/D30-1/D26-1 留债；D50-1 第二台机器放最后。此前开发89（D36-1 输入回读不一致深究与诊断）已完成：专用浏览器「在线客服」页连续 10 次输入「人工客服」→回读→清空均一致（10/10，0 发送，输入框最终为空），真实 `python/desktop.py` 的 `bind`/`layout`/`type` 走通并清空（回读 `'人工客服'`、清空 `''`，0 发送）；原 15:11 回读不一致无法复现，未定位根因（疑似瞬时重置或偶发漏字）；`desktop.py` 失败文案补充「期望 N 字，回读 M 字」，新增 `test_type_readback_success` 与 `test_type_readback_mismatch_stops`（少字/为空两例）先红后绿并做变异（关闭校验时用例变红）；全量 Node 182、Python 104、build 退出 0、smoke PASS 19；转接过渡瞬态 `clipped` 重试仍未真实触发（保留观察）。剩余：D46-1 真实物理断网/代理与 60 秒等待（你要求先不做断网）、D50-2 安装包/代码签名/自动更新、D33-1 瞬态 clipped/非最大化窗口/OCR hint 等、D49-1 限制、D47-1 远程视觉、D44-1/D38-1/D30-1/D26-1 留债；D50-1 第二台机器放最后。此前开发88（D50-2 v1.0.1 标签发布链路验证）已完成：版本升至 1.0.1；首次标签运行 `51916294056` release 因干净检出未先构建 `dist` 导致 `C26-5` 失败（180/181），按 `C26-6` 先红把 `tools/release.ts` 顺序改为「构建 → Node 单测 → Python 单测 → 桌面冒烟」，并修正 `RELEASE_NOTE` 标签文案（`C26-2` 先红）；本地无 `dist` 下 `npm.cmd run release -- --no-runtime --skip-smoke` 退出 0（Node 182 / Python 102），`desktop:smoke` PASS 19；最终 annotated tag `v1.0.1` 指向 `4bcd0f5`，标签运行 `51918205421` 的 `test`（1m19s）与 `release`（1m12s）均 success，Release `v1.0.1` 与资产 `AIspider-release.zip`（163680 字节，`state=uploaded`）已创建；本机 DNS 把 `release-assets.githubusercontent.com` 解析为 `127.0.0.1`，`gh release download` 失败，未下载解压远端 zip，以 CI 日志/资产元数据/本地同脚本生成包核对（`AIspider.cmd`、`dist/main.mjs`、`config/release.json` 版本 1.0.1、`RELEASE_NOTE.md`、`test-report.md`）。剩余：D46-1 真实物理断网/代理端到端与生产 60 秒等待（你要求先不做断网）、D50-2 剩余安装包（exe/msi）/代码签名/自动更新（需决策与证书）、D50-1 第二台机器放最后。此前开发87（D43-1 真实工作台崩溃→重启→核对→继续复验）已完成（无代码改动，仅文档）：清空 15:11 残留草稿后重跑发送 1 条「人工客服」（`task-my43f7hr-d73j`，15:23:42），机器人回复后、第二次输入前 `taskkill /IM electron.exe /T /F` 模拟崩溃；重启恢复 `interrupted`（界面「异常退出 · 待核对 · 继续追问」）保留步骤/对话/`已发送：人工客服`，未勾选核对时「继续上次任务」禁用；勾选继续生成 `resumedFrom` 新任务 `task-my43glqb-xo22`（15:24:47），日志「断点恢复：已有 1 条已发送记录，不重复开场，继续等待客服回复」，4 秒内无新增发送、页面仍仅 1 条「人工客服」；15:25:08 点击停止 `stopped`（「用户已停止自动发送」），`checkpoint.sent=["人工客服"]` 未变；首次重跑（15:21:52）被残留草稿安全拦截 `manual`（「输入框非空或内容不合规」，0 发送）。剩余需你现场/复看：D46-1 真实物理断网/代理端到端与生产 60 秒等待（需你配合断网/确认场景）、D50-2 安装包/签名/自动更新与 `v*` 标签发布决策；D50-1 第二台机器放最后。此前开发86（D56-1 cmd 中文日志按控制台代码页输出 + D41-1 p 继续/m 人工接管真实复验）已完成：`worker.ts` 启动 Python 前用 `chcp` 读取控制台代码页（936→`cp936`、65001/未知→UTF-8）并经 `AISPIDER_STDERR_ENCODING` 传入，`forwardStderr` 改为原始字节透传；`worker.py` 按该编码重配 `sys.stderr`、协议 stdout 保持 UTF-8（配置与主循环拆分便于单测）；先红 Node 导入失败 1 fail + Python `configure` 缺失 2 errors，实现后定向 Node 4 pass / Python 2 OK；两次变异（恢复 UTF-8 重编码、忽略控制台编码）均红后恢复；回归 Node 181 / Python 102 / build 0 / smoke PASS 19；用户现场复看确认 cmd 中文日志正常；真实控制台 `--control`（15:13，`%TEMP%\d41-verify\control_pm.py`，浏览器保持前台，`WriteConsoleInputW` 注入真实按键）：`控制已启用`→`p`「已暂停，按 p 继续」→2 秒内 0 发送→`p`「已继续自动发送」→`m`「异常安全暂停（人工接管）：已切换人工接管，停止自动发送；未自动重试」→「流程结束：manual」、`EXIT=1`、共 0 发送；专用浏览器最大化/无遮挡本人确认（14:52）；观察：15:11 首次注入 `GetStdHandle` 无效时流程自然发送 2 条「人工客服」后第三次输入回读不一致安全暂停未发送（`输入回读不一致，未发送`），未重发；重定向日志文件时 Python 按控制台代码页与 Node UTF-8 混写乱码（仅保证控制台显示）。下一步需你现场/复看：D43-1 真实崩溃→重启→核对→继续复验（涉及真实会话，需你确认时机）、D46-1 真实物理断网/代理端到端与生产 60 秒等待（需你配合断网/确认场景）、D50-2 安装包/签名/自动更新与 `v*` 标签发布决策；D50-1 第二台机器放最后。此前开发85（真实转接复验暴露的机器人问候误判与发送回读整段滚出）已完成：真实首跑 14:42 发现小通问候「嗨~我是小通，很高兴为您服务…」被判 human（跳过转人工）与发送回读在旧行整段滚出时 15 秒超时（安全暂停无重复发送）；修复 `classifyAgent` 顺序（显式人工→机器人标记→通用问候）与 `sentBaseline` 无重叠新基线核对（`sameHistory` 不放宽）；先红 safety 5 pass/1 fail + target 0 pass/1 fail，两次变异均红；回归 Node 179 / Python 100 / build 0 / smoke PASS 19；真实转接过渡二次复验 14:46–14:47：同一 CLI 进程「已发送：人工客服」×3 → 转接提示 →「会话被客服代表浩宇接起」→ 咨询发送确认 → 人工回复「…我是人工很高兴为您效劳~」→ `done`（转人工 3 次、已确认接入、模型 0 次），无重复发送；`.\stop.cmd` 关闭专用浏览器 8 进程；D33-1/D36-1 真实转接过渡标记完成（留债：转接过渡瞬态 `clipped` 重试本次未触发、真实非最大化窗口、OCR 无 `hint`/`clipped`）。此前开发84（OCR 流程模式页面文字/菜单过滤）已完成：Python 自适应 `ocr` 在 `dialogueOnly` 下追加可见 UIA `Group`（`message`/`message question-btn`）消息区域，无区域时回落为排除菜单建议结果（旧版无 `adaptive` 仍空）；`readText`/引擎自适应 OCR 传 `excludeSuggestions:true,dialogueOnly:true`；先红 Python 15 条（2 fail/1 error）+ Node 定向 3 条（1 pass/2 fail），四次变异均红；回归 Node 178 / Python 100 / build 0 / smoke PASS 19；真实只读复验 14:38–14:40：不带过滤自适应 OCR 11 条含「设置及其他」与菜单，带过滤仅 1 条欢迎气泡 `col=0.2124`，`.\stop.cmd` 关闭专用浏览器 8 进程；D33-1 OCR 过滤标记完成（留债：真实转接过渡二次复验、真实非最大化窗口、OCR 无 `hint`/`clipped`、无 Text 且无 message Group 时仅能过滤菜单建议）。下一步可自主：无（OCR 过滤已清）；需本人复看/现场：D56-1 cmd 中文日志观感、D41-1 最大化观感与 `p`/`m` 真实流程、D33-1/D36-1 真实转接过渡二次复验、D43-1 真实崩溃续跑、D46-1 物理断网/60 秒等待、D50-2 安装包/签名/自动更新；D50-1 第二台机器放最后。此前开发83（D33-1 OCR/视觉路径自适应几何与列坐标阈值统一）已完成：新增只读 `layout` 动作；`ocr adaptive` 用自适应历史区域识别并附加 `col`（保留 `excludeSuggestions`/`dialogueOnly`）；`readText`/引擎 OCR 先取 `layout` 再按历史区域 OCR/裁图并映射坐标，无效布局停止；列内方向阈值统一 ≤ .45 客服 / ≥ .55 我方（无 `col` 保持旧阈值）；先红 Python 12 条（3 fail/1 error）+ Node 定向 16 条（11 pass/5 fail），五次变异均红；回归 Node 178 / Python 97 / build 0 / smoke PASS 19；真实只读复验 14:28–14:31：`layout` 列 `[0.277,0.966]`、历史 `[0.277,0.104,0.966,0.74]`，旧 OCR 10 条无 `col`，自适应 OCR 11 条含欢迎气泡 `col=0.2124`，`dialogueOnly` 仅 1 条欢迎气泡，`.\stop.cmd` 关闭专用浏览器 7 进程；D33-1 OCR/视觉几何标记完成（留债：真实转接过渡二次复验、真实非最大化窗口、OCR 无 UIA 角色区分/页面文字与菜单过滤）。下一步可自主：D56-1 cmd 中文日志观感核对（仍需本人复看）；需本人现场/授权：D43-1 真实崩溃续跑、D46-1 物理断网/60 秒等待、D50-2 安装包/签名/自动更新；D50-1 第二台机器放最后。此前开发82（D33-1 锚点自适应定位）已完成：新增 `adaptive_geometry`/`column_x`，由 `Document` 顶边、输入框 `Edit`、`发送` 按钮推导列/历史/操作区域；`scan` 附加列内坐标 `col` 并按列内坐标判方向，`scan/type/click/find` 透传 `adaptive:true`，缺锚点报布局错误；先红 Python 8 条（2 fail/6 error）+ Node 定向 9 条（4 pass/5 fail），四次变异均红；回归 Node 173 / Python 93 / build 0 / smoke PASS 19；真实只读复验 14:04–14:12：旧固定区域 13 条无气泡，自适应 14 条含欢迎气泡 `hint=客服 col=0.215`，放大后仍 14 条含气泡 `col=0.2479`，`find` 唯一找到输入框与发送按钮，`.\stop.cmd` 关闭 8 进程复查 PIDS []；D33-1 自适应定位标记完成（剩余真实转接过渡二次复验、OCR/视觉路径几何、非最大化窗口复验）。下一步可自主：D56-1 cmd 中文日志观感核对（仍需本人复看）；需本人现场/授权：D43-1 真实崩溃续跑、D46-1 物理断网/60 秒等待、D50-2 安装包/签名/自动更新；D50-1 第二台机器放最后。此前开发81（D46-1 真实中通页键盘/鼠标守卫复验）已完成：真实客服页只读基线 `scan` 31 条，按住 `Ctrl` 时 `scan` 报「按键中断」、松开恢复 31 条；`click` 移动中外部移动光标报「鼠标已被接管或移动受限，停止操作」、按 `Esc` 报「按键中断，停止移动」，结束扫描与基线一致、无输入无发送；`.\stop.cmd` 关闭专用浏览器 9 进程复查 PIDS []；回归 Node 168 / Python 85 / build 0 / smoke PASS 19；D46-1 真实键鼠守卫标记完成（剩余物理断网/代理、生产 60 秒等待、真实客服侧页面变化）。下一步可自主：D33-1 任意窗口尺寸/缩放自适应定位（高风险，需设计先红）；需本人现场/授权：D43-1 真实崩溃续跑、D46-1 物理断网/60 秒等待、D56-1 cmd 中文日志观感；D50-1 第二台机器、D50-2 安装包/签名/自动更新放最后。此前开发80（修复 D41-1a/D41-1b）已完成：只读 `scan` 放宽前台检查（写动作仍强制前台），`control.detach()` 在 `runBusiness` finally 解除 stdin 监听/恢复 raw mode/pause；先红 Node 1 条 + Python 3 条错误、两次变异均红，全量 Node 168 / Python 85 / build 0 / smoke PASS 19；真实控制台复验 13:10：`控制已启用`→按 `p` 后 `已暂停…` 在流程结束前（发送前暂停、0 条发送）→按 `s` 后 `流程结束：manual · 用户已停止自动发送`、`EXIT=1`、1 秒内退出；`.\stop.cmd` 关闭 8 进程复查 PIDS []；D41-1 标记验证完成（限制：本人复看最大化观感、`p` 继续/`m` 人工接管真实流程未单独复核）。下一步可自主：D33-1 任意窗口尺寸/缩放自适应定位（高风险，需设计先红）；需本人现场：D43-1 真实崩溃续跑、D46-1 物理断网/键盘鼠标守卫、D56-1 cmd 中文日志观感；D50-1 第二台机器、D50-2 安装包/签名/自动更新放最后。此前开发79（D41-1 真实交互复核）已完成复核并发现缺陷：专用浏览器全新启动窗口 1115670 首次采样即最大化（rect `[-7,-7,1543,831]`、工作区 `1536×824`），35 秒 614 次采样无最小化/还原/重复最大化，浏览器保持打开待本人复看观感；真实控制台 `--control` 发送 1 条正常咨询后切终端按 `p`，因下一次轮询的前台守卫先触发而报「前台窗口改变，已停止」，暂停日志出现在流程结束后（D41-1a）；按 `s` 后进程 45 秒未退出、无 EXIT 文件（D41-1b）；下一步优先：开发80 修复 D41-1a（只读 `scan` 放宽前台检查、写动作仍强制前台）与 D41-1b（finally detach stdin/raw mode），先红单测+变异+真实复验；之后 D43-1/D46-1/D56-1 需本人现场；D33-1 自适应定位可自主；D50-1 第二台机器与安装包/签名/自动更新放最后。此前开发78（布局守卫对转接过渡瞬态裁切的有界重试，D33-1 部分）已完成：新增 `readChecked`，仅当气泡 `clipped` 且无方向提示冲突时最多重试 3 次、间隔 400ms，CLI `read` 与自动流程历史读取统一走该入口；先红缺少导出 `not ok`，实现后 D33-1 4 pass；变异 `LAYOUT_RETRY_LIMIT=1` → 2 fail、禁用 `clipped` 判断 → 3 fail，恢复后通过；回归 Node 167/167、Python 81 OK、构建退出 0、`desktop:smoke` PASS 19 退出 0；开发78 提交 `a0924b7` 推送后 `ops:check` `PASS 7 / SKIP 0`，CI 运行 `51724718773` 结论 `success`；下一步优先：D43-1 真实崩溃续跑、D41-1 `--control` 真实按键与最大化观感、D46-1 物理断网/键盘鼠标守卫等需本人或现场时段；D33-1 任意窗口尺寸/缩放自适应定位与真实转接过渡复验留债；D50-1 第二台机器与安装包/签名/自动更新放最后。此前开发77（异常分类规则补全与冒烟隔离，D46-1 规则部分）已完成：`classifyIssue` 将「点击后校验失败/输入后校验失败」归为「页面变化」，先红 `not ok 3`（实际「人工接管」）→ 修复后 safety 6 pass，移除 `校验失败` 变异再红；补齐 14 条现场与代码报错文案用例；回归中修复冒烟隔离（`userData` 指向 `%TEMP%\aispider-smoke-userdata` 并每次清空，外部焦点辅助窗口按需附加前台输入线程），清理真实 Electron Local Storage 后 `desktop:smoke` PASS 19 退出 0 且真实本地存储未再生成；Node 164/164、Python 81 OK、构建退出 0；下一步优先：D33-1 瞬态裁切/自适应（高风险，需设计先红）；D43-1 真实崩溃续跑、`--control` 真实按键、最大化真实观感需本人核对；D50-1 第二台机器与安装包/签名/自动更新放最后。此前开发76（中通专用浏览器 focus 分支只读真实验证，D47-1）已完成：`npm.cmd start -- zhongtong` 恢复登录进入客服后，只读调用 `DesktopDriver` 的 `focus`：临时 Tk 窗口 263828 为前台时 focus 返回 true、专用浏览器 198210 回到前台且保持最大化、`ShowWindow` 最大化调用 0 次，再次 focus 仍 true/0 次；切到「我的快递 - 中通快递」标签后 focus 按 resume.json 恢复分支与临时隐藏 resume.json 后的标题匹配分支均切回「在线客服」并返回 true，resume.json 已恢复；`.\stop.cmd` 关闭专用浏览器 8 进程并复查清空；无消息发送；开发75 CI 运行 `51722136936` 结论 `success`；下一步优先：D46-1 异常分类规则补全、D33-1 瞬态裁切/自适应（高风险）；D43-1 真实崩溃续跑与 `--control`/最大化观感需本人核对，D50-1 第二台机器放最后。此前开发75（真实人工服务时段「转人工→咨询→人工回复」闭环复验，D36-1）已完成：真实运行首跑暴露初始业务菜单「热点」未过滤导致发送回读超时（页面实际已发送、未重发），补 `MENU_LINE` 热点白名单与先红测试/变异验证后，真实运行发送「人工客服」3 次（机器人两次回复后收到转接提示，等待人工接入期间因布局守卫瞬态裁切安全停止，未重发），只读确认人工客服「杰伟」接入；新 CLI 识别历史人工不重复请求，直接发送 1 条咨询并收到人工回复「可提供您的地址 ，为您查询当地网点号」，`status=done`、`transferConfirmed=true`、`modelCalls=0`（转人工与咨询跨两个 CLI 进程，非单进程从零）；`.\stop.cmd` 关闭专用浏览器 9 进程并复查清空；Node 164/164、Python 81 OK、构建退出 0、桌面冒烟退出 0；下一步优先：D47-1 中通 focus 分支只读真实验证、D46-1 异常分类规则补全、D33-1 瞬态裁切/自适应（高风险）；D50-1 第二台机器与 D41-1 本人现场确认放最后。此前开发74（GitHub Actions CI 与标签自动发布，D50-2 部分）已完成：新增 `.github/workflows/ci.yml`，`test` 任务在 `windows-latest` 上执行 `npm ci`、创建 `.venv` 安装 `requirements.txt`、先构建再跑 Node/Python 全量测试；`release` 任务仅在 `v*` 标签且测试通过后生成无运行时发布目录、压缩 zip 并用 `GITHUB_TOKEN` 执行 `gh release create --generate-notes`；首次远端运行 `51627923403` 因测试先于构建导致 `C26-5` 失败，调整顺序后运行 `51628220472` 结论 `success`（本地构建 0、工作区干净、`ops:check PASS 7 / SKIP 0`）；未创建新标签、未实际发布，安装包/签名/自动更新与 CI 桌面冒烟仍未做。此前开发73（登录态快照 DPAPI 加密与旧文件迁移，D30-1）已完成：`python/login_state.py` 在 Windows 下用当前用户 DPAPI 加密登录态快照为 `{"version":2,"encrypted":"dpapi","data":"<base64>"}` 信封（仍原子写并收紧权限），读取识别信封解密、旧明文读取成功后原地加密迁移、损坏/篡改密文按读取失败处理不回落明文，新增 `read_login_snapshot`；先红后绿（21 项，先红 2 failures/4 errors）与变异（改回明文 2 failures/1 error）通过；真实本机快照由旧明文迁移为 dpapi（9 cookie、OFFICIAL_TOKEN/customerId 为 True、无明文泄漏），`npm.cmd start -- zhongtong` 冷启动恢复（补回 4/已有 5、进入客服）并再次保存仍为加密信封，`.\stop.cmd` 关闭专用浏览器 8 个进程；Python 81 OK、Node 163/163、构建退出 0、桌面冒烟 PASS 19。此前开发72（重启后恢复监控、对话与流程结果，D38-1 剩余部分）已完成：`TaskRecord` 新增可选 `target`，新流程记录写入业务标识；新增浏览器安全纯函数模块 `src/monitorSnapshot.ts` 的 `latestMonitor(list,target)`（按业务与最新时间取带监控/结果的记录并返回副本与界面状态）；工作台启动恢复配置后从历史恢复监控阶段、步骤、对话、结果与状态并写日志「已从本机历史恢复上次监控与结果」，清空历史成功后清空监控/结果并回到待命；冒烟预置最新已完成记录 `smoke-done-task` 验证启动恢复，并在 `task history clear` 验证清空后回到待命且不再显示恢复内容；先红后绿（缺 `latestMonitor` 导出）与变异（忽略 `target` 过滤变红）通过；Node 163/163、Python 78 OK、构建退出 0、桌面冒烟 PASS 19。此前开发71（历史任务清理入口，D43-1 本地部分）已完成：`src/taskStore.ts` 新增 `clear()` 原子写入空数组（无记录/坏文件返回 false）；主进程 `historyClear` 在任务运行中/检测中拒绝；侧栏历史区新增「清空历史」二次点击确认按钮（首点仅改文案不删除），清空后写日志、刷新历史区、取消核对勾选并禁用按钮；先红后绿与变异验证通过；冒烟新增 `task history clear` 验证首点不执行、二次清空后 `history()` 为空且界面显示暂无历史任务、任务文件为空数组；Node 162/162、Python 78 OK、构建退出 0、桌面冒烟 PASS 19。此前开发70（中通对话读取布局安全守卫，D33-1）已完成：新增 `checkLayout`，流程历史读取与 CLI `read` 请求 `bubbles:true`，气泡被校准区域截断或方向提示与位置阈值冲突时停止并提示恢复默认缩放/最大化，自动流程转安全暂停不发送、CLI 抛错；先红后绿与两次变异通过；真实中通登录快照进入客服后只读 `read` 返回 13 条且无布局误报，`.\stop.cmd` 关闭 8 个浏览器进程；Node 161/161、Python 78 OK、构建退出 0、桌面冒烟 PASS 18。此前开发69（模型监控费用拆分、CSV 导出与历史脱敏清理，D44-1）已完成：服务返回时记录输入/输出 Token 并按拆分单价估算、旧记录补算；监控区新增「导出 CSV」「脱敏历史」（历史文件重写脱敏并丢弃坏行）「清空记录」，脱敏/清空需二次点击确认，任务运行中禁用；先红后绿与两次变异验证通过；真实工作台经临时日志验证导出文件 BOM/脱敏/无敏感原值、二次确认首点不执行、历史重写后无敏感原值、清空后文件删除且界面显示暂无调用记录；Node 160/160、Python 78 OK、构建退出 0、桌面冒烟 PASS 18；下一步：D36-1 人工回复闭环待人工服务时段（8:30–21:00）复验；本机可继续 D33-1 任意窗口尺寸/缩放定位；D50-1 第二台机器与发布包跨机项仍放最后（用户 2026-12-25 授权可多次真实测试，仍只发正常咨询、失败不自动重发）。

项目约束：不要过度解耦。避免为单一用途拆过多层、接口或抽象；保持简单直接、按需分层，新增抽象必须有明确收益，不为“以后可能”提前设计。真实会话边界：用户 2026-12-25 授权可多次真实测试，仍只发送正常咨询文本、发送失败不自动重发、禁止刷屏；人工服务时间 8:30–21:00 外收到非人工提示立即停止不重发。窗口操作边界：打开专用浏览器后只最大化一次，已最大化不重复操作；禁止用 `SW_RESTORE` 或 `restore()` 反复还原中通窗口造成最大化/窗口化抖动。冒烟注意：`npm.cmd run desktop:smoke` 的 `external focus` 断言依赖真实前台焦点，运行期间避免抢占前台，失败时先直接重跑确认。PowerShell 5 工具脚本（如 `tools/ops-check.ps1`）必须保存为 UTF-8 带 BOM；`WORK.md` 巡检表格单元格命令不得包含 `|`，嵌套 PowerShell 命令由脚本以 `-EncodedCommand` 执行；疑似密钥扫描对登记的测试假密钥占位串 `sk-abcdefghijklmnopqrstuvwx` 先去噪。流程真实运行约定：真实 UI 验证脚本连上 CDP 后不得立即访问 `document.body`，先轮询 body 与关键文本就绪，关闭应用发送 `Browser.close` 后等待退出不等待响应；面向用户生成的文件名时间统一用本地时间，不用 `toISOString()` 切片；Windows 本地 file URL 来源校验统一大小写不敏感比较（desktop/main.ts isPage）；任何真实运行绑定前台窗口的入口必须先倒计时让用户切换目标并可取消，禁止工作台在前台时直接绑定目标；流程读取用对话区、点击/输入用插件动作区 `actArea`（中通 `[.2,.74,.98,1]`），不得用对话区操作底部输入/发送控件；任何因内容修改自动改标题的窗口只能显式声明 `dirtyMark` 放开单个前导 `*`（目前仅记事本），不得全局放宽标题比较守卫；Windows 下发布包整目录重命名遇到 `EPERM` 先重试一次并确认 `release/` 无占用，若再次出现改为在 `tools/release.ts` 内做带退避的重试并补先红测试。真实键鼠守卫复验脚本先聚焦再启动注入线程，以光标开始移动作为 `glide` 已启动信号，不按固定延时注入（开发81）。知识库语料/评测/提示词版本化：改 `knowledge/corpus.json`、`knowledge/eval.json`、`prompts/` 或 `python/rag.py` 检索/拒答/embedder 逻辑必须重跑 `python rag.py build`（语料变化时）、`python rag.py eval --check` 门禁（CI 已接入）与 `python rag.py eval --markdown docs\知识库检索评测报告.md` 并更新报告；建议草稿只展示与引用，不自动发送、不得接入自动流程发送路径；工作台任务运行中禁止生成建议草稿。远程视觉仅在显式 `--vision` 且控件与本地 OCR 均无文字时调用，默认关闭；默认模型 `deepseek-flash`，改模型/解析/记录逻辑必须复跑 `tests/target.test.ts`；模型调用日志不得记录截图 base64 或密钥。

开发57 T2+M（修复启动默认业务为记事本导致不跳浏览器，未提交）：用户报错 `Error: 前台窗口标题不匹配`（cmd 中仍旧乱码说明运行中的工作台仍是旧进程），栈定位 `dist/main.mjs:1389` 为内置“Windows 记事本”的 `bind`；工作台 `desktop/ui.ts` 启动时 `choose(list[0].id)` 默认选 `list[0]`（`desktop/apps.ts` 中先列 notepad），点击“开始采集”倒计时 5 秒后按记事本 `bind` 校验前台标题，失败并报该错；记事本业务按设计不会打开浏览器，所以“没有跳转浏览器”。处理：`desktop/ui.ts` 默认优先选 `zhongtong`（找不到再回退首项）；`desktop/main.ts` 冒烟导航用例先断言默认 `select.value==='zhongtong'` 再手动切换（先红：`npm.cmd run desktop:smoke` 报“默认业务不是中通客服或导航提示/独立检测按钮缺失”；修复后 `npm.cmd run build` 与 `npm.cmd run desktop:smoke` 全部 PASS）。回退：恢复 `choose(list[0].id)` 并删除冒烟默认断言。未验证：用户重启工作台后实际点击“开始采集”是否打开/切到专用浏览器，以及重启后 dev56 修复是否让 cmd 中文日志正常；未提交/未推送。

开发56 T2+M（修复 cmd 中 Python 日志乱码，未提交）：`src/worker.ts` 将 worker 的 `stdio` 从 `['pipe','pipe','inherit']` 改为 `['pipe','pipe','pipe']`，新增 `forwardStderr` 以 UTF-8 解码字节流后写入 `process.stderr`，保持日志内容与 JSON Lines 协议不变；`desktop/main.ts:499` 的临时窗口输出不含中文日志未改；`python/`、启动脚本未改。测试：`tests/protocol.test.ts` 新增中文 stderr 透传用例，先红（模块缺 `forwardStderr` 导出，`# tests 1 / # pass 0 / # fail 1`），实现后定向 2 pass；全量 `npm.cmd test` 133 pass、`npm.cmd run build` 退出 0。回退：恢复 `src/worker.ts` 的 `stdio` 为 `inherit` 并删除 `forwardStderr` 与 `tests/protocol.test.ts` 新增用例。未验证：真实 cmd 窗口现场中文日志观感待用户复看；未提交/未推送。

开发55 T2+M（README 演示截图、本地草稿隔离与 v1.0.0 公开推送）：在专用浏览器真实在线客服页面已登录状态下，工作台以 `--remote-debugging-port=9222` 启动并经 CDP 选择「中通客服」执行一次只读「开始采集」（不点开始流程、不发消息、不调模型），返回已完成、候选 3 条；渲染进程 CDP 截图保存 `docs/screenshots/workbench.png`，专用浏览器 CDP 截取 `kf.zto.com` 内容区保存 `docs/screenshots/real-chat.png`，人工核对无地址栏/令牌/手机号/订单号/姓名后插入 `README.md` 首页；`.gitignore` 增加 `!docs/screenshots/*.png` 白名单并忽略 `local-notes.md`、`dist/`、`.screenshots/`、`.trae-html-share-packages/`；更新 `local-notes.md` 为当前验证与边界；回归 Node 132 pass / Python 75 OK / 构建 0 / 冒烟全 PASS；`git init -b main`、提交、annotated tag `v1.0.0`、`gh repo create fjw020205/AIspider --public`、推送 `main` 与标签并建 GitHub Release；`ops-check` 提交后 PASS 7 / SKIP 0。遗留：真实扫码登录等待修复后的本人复测、跨机器发布包启动验证、CI/安装包/签名/自动更新未做。

开发54 T2+M（stop 默认关闭专用浏览器）：`tools/stop.ps1` 将 `$closeBrowser` 改为默认开启（`-IncludeBrowser` 兼容，新增 `-KeepBrowser` 保留），按专用配置目录匹配全部 msedge/chrome 进程，主进程先 `CloseMainWindow` 等待再对全部残留进程强制关闭；同步 `tools/start.ps1` 提示与 `README.md`。实测 8 个专用浏览器进程执行 `.\stop.cmd` 后输出“专用浏览器 8 个进程”并复查“专用浏览器进程已清空”。回退：恢复 `tools/stop.ps1` 默认仅 `$IncludeBrowser` 关闭浏览器的旧分支、恢复 `start.ps1` 与 `README.md` 旧说明即可（无 Git 节点）。未验证：真实拉起浏览器复验 `-KeepBrowser` 与 `-IncludeBrowser` 分支。

开发53 T2+M（修复登录等待期间前台切换中断采集）：`src/targets/zhongtong.ts` 的 `waitReady(page,timeout,recoverForeground=false)` 增加登录等待恢复分支，仅首页 `waitReady(home,LOGIN_WAIT_MS,true)` 对“前台窗口改变/窗口位置或大小改变/窗口进程或线程改变，已停止”记录一次“浏览器不在前台，已暂停等待，期间不操作，请切回浏览器继续登录”并返回 false 继续轮询；恢复分支置 `fresh=true`，下一次 `bind` 以 `waiting=false` 非固定重绑当前前台，成功后恢复固定等待，期间不执行点击输入，客服页等待与正式操作阶段失焦保护不变，未改 `python/*.py`。测试：`tests/target.test.ts` 新增 C53-1（旧实现先红，临时改回 `waitReady(home,LOGIN_WAIT_MS)` 事实变异再次变红，恢复后绿）；`npm.cmd test` 132 pass、Python `Ran 75 tests OK`、`npm.cmd run build` 退出 0、`npm.cmd run desktop:smoke` 全部 PASS、`npm.cmd run release -- --no-runtime` 退出 0、`npm.cmd run ops:check` PASS 6 / SKIP 1。回退：移除 `recoverForeground` 参数与恢复分支、恢复调用为 `waitReady(home,LOGIN_WAIT_MS)` 并删除 C53-1 用例与本轮文档记录（无 Git 节点）。未验证：真实扫码登录失焦场景待用户重启工作台复测，未连接真实客服。

开发50 T2+M（第三阶段第26轮打包交付）：新增 `config/release.json`（`name=AIspider`、`version=1.0.0`、`entry=dist/main.mjs`、`artifact=AIspider-{version}`、文件清单含 `dist/main.mjs/preload.cjs/ui.js`、`desktop/index.html/style.css/models.ps1`、`python/*.py`、`requirements.txt`、`README.md`、`config/release.json`，运行时来源 `node_modules/electron/dist` 与 `.venv`）；新增 `tools/release.ts` 导出 `validateReleaseConfig`（应用名/主.次.修版本/非空安全相对路径/入口必须在清单中/运行时路径安全，中文报错）、`launcherScript`（优先 `electron\electron.exe`，回退 `node_modules\electron\dist\electron.exe` 与 `AISPIDER_ELECTRON`，缺 Electron 或 `.venv` 时明确提示）、`releaseNote`（版本/日期/变更/回滚/无版本库未打 tag）、`testReport`（检查结果表与固定“哪些测试是看着失败过的/拦截类是否做过反向验证/未验证”小节）、`stageRelease`（项目 `package.json` 版本与发布配置不一致拒绝；检查失败先抛错且不动旧包；写 `<artifact>.tmp-<pid>-<ts>` 后 `rmSync`+`renameSync` 整体替换；`runtime:'copy'` 复制 `.venv` 与 Electron 并校验存在），CLI `node tools/release.ts` 依次跑 `npm.cmd test`、Python unittest、`npm.cmd run build`、`npm.cmd run desktop:smoke`，支持 `--no-runtime`/`--skip-smoke`，失败写 `docs/测试报告.md` 并 exit 1，全部通过写发布包并同步 `docs/测试报告.md`。新增 `tools/ops-check.ps1`（UTF-8 带 BOM，`-WorkFile` 可指定工作文件，解析 `<!-- ops-check:begin/end -->` 表格，命令由嵌套 `powershell.exe -EncodedCommand` 执行，退出 0=PASS、2=SKIP、其它非 0 按第三列 SKIP/否则 FAIL，无失败只输出 `ops-check: PASS n / SKIP m` exit 0，有失败输出 `FAIL [name] 输出` 并 exit 1，缺巡检区/空检查项报错 exit 1）；`package.json` 增 `"version":"1.0.0"` 与 `release`/`ops:check` 脚本，`.gitignore` 追加 `release/`，`README.md` 增「打包与巡检」段落，`WORK.md` 巡检区替换为版本配置一致、构建产物、规格四标题、验证记录红绿、疑似密钥、发布包一致（未生成 SKIP）、未提交改动（无 `.git` SKIP）七项。测试：`tests/release.test.ts` 5 条（C26-1..C26-5），先红为模块缺失 `ERR_MODULE_NOT_FOUND`，实现后 5 pass；另真实运行 `npm.cmd run release -- --no-runtime` 生成 `release/AIspider-1.0.0/`（18 个文件，含 `AIspider.cmd`、`RELEASE_NOTE.md`、`test-report.md`）与 `docs/测试报告.md`；`npm.cmd test` 130 pass、Python `Ran 73 tests OK`、`npm.cmd run build` 退出 0、`npm.cmd run desktop:smoke` PASS 17、`npm.cmd run ops:check` PASS 6 / SKIP 1。先红/修复：首次实现 C26-4 因 `ops-check.ps1` 无 BOM 被 PowerShell 5 按 ANSI 解码中文失败，加 BOM 后通过；真实巡检首跑发现表格命令含 `|` 被截断、嵌套双引号被剥离与测试假密钥 `sk-abcdefghijklmnopqrstuvwx` 误报，分别改为无 `|` 单行命令、`-EncodedCommand` 与登记占位串去噪后通过；真实发布首跑 Python 解析正则漏掉耗时换行而报 `发布检查未通过：Python 单测`，改为 `/Ran (\d+) tests? in [\d.]+s\s+OK/` 后成功。变异：版本正则放宽允许 `1.0` → C26-1 fail（5 tests/4 pass/1 fail）；`if(failed.length) throw` 改为 `if(false && failed.length) throw` → C26-3 fail；`ops-check.ps1` 失败分支 `exit 1` 改为 `exit 0` → C26-4 fail，三项恢复后均 5 pass。回退：删除 `config/release.json`、`tools/release.ts`、`tools/ops-check.ps1`、`tests/release.test.ts`、`release/` 与 `docs/测试报告.md`，移除 `package.json` 的 `version` 与两个脚本、`.gitignore` 的 `release/`、`WORK.md` 巡检区七项、`README.md` 打包与巡检段落及本轮文档记录（无 Git 节点、无 tag）；未改 `src/engine.ts`、`python/login_state.py` 及其测试与调用点，未改采集/流程/模型/任务/编排/登录态业务逻辑，未新增依赖、未写密钥或真实凭据。未验证：完整复制 `.venv` 与 Electron 运行时后的独立机器真实启动、未复制运行时的发布包在另一机器的真实启动、安装包/签名/自动更新/远端发布、第三阶段第25轮第二个真实业务接入。

开发49 T2+M（第三阶段第24轮可视化流程编排）：新增 `src/workflow.ts` 纯引擎导出 `validateWorkflow(input)`、`runWorkflow(steps,adapters,options)` 与 `demoWorkflow()`：固定操作白名单 `read|click|input|wait` 由注入适配器执行，条件运算符 `eq/ne/contains/gt/lt/truthy/exists` 走 `then`/`else`，循环 `times` 1–50 可带 `while` 提前结束，模型步骤仅将 `{{变量}}` 单次替换后交注入适配器并把字符串结果写入 `saveAs`，模型输出绝不作为代码或动作执行；执行前校验空流程/未知类型/缺失或重复 ID/非法操作/无效变量名/非法条件/越界循环/空提示词/嵌套超过 8 等，失败时不调用任何适配器；每步与每轮前检查 `control.checkpoint()`，`maxSteps` 默认 500（1–5000），适配器或检查点报错即停且不重试；错误文案 `固定操作 ${id} 失败：...` / `模型调用 ${id} 失败：...` / `模型返回格式无效`。工作台 `desktop/ui.ts`/`style.css` 在 header 新增「流程编排」/「返回工作台」入口（默认关闭，打开时以 `.workflow` 面板替换 nav+grid），支持示例模板（`demoWorkflow` 6 块：`read-1`、`check-1`→then `model-1`/else `wait-1`、`loop-1`×2→`model-2`）、向根/条件分支/循环体添加四类步骤、上移/下移/删除、字段编辑与离线试运行（本地 stub，不调用真实模型/客服/设备），显示 `完成 · 步骤 6 · 模型调用 3 次 · 不调用真实模型`、变量 `advice = 建议核对单号并回复`、`summary = 已总结` 与日志；`desktop/main.ts` 冒烟新增 `workflow visual editor and offline run`（校验 6 块与四类标签、增删回到 6、离线结果、返回后 `.workflow` 消失且既有选择业务/开始采集恢复）。测试：`tests/workflow.test.ts` 6 条（C25-1..C25-6），定向 6 pass、全量 `npm.cmd test` 125 pass 0 fail、Python `Ran 73 tests OK`、`npm.cmd run build` 退出 0、`npm.cmd run desktop:smoke` 全部 PASS（既有 PASS 保留）。先红：模块不存在 `ERR_MODULE_NOT_FOUND`；冒烟初次因误期望 5 块报 `流程编排检查失败 blocks {"ok":false,"step":"blocks","count":6}`，修正为 6 后通过。变异：条件分支 `ok?step.then:(step.else??[])` 临时改坏为 `await runSteps(step.then)` → `not ok 1 - C25-1`，实际 `['read','model']` 期望 `['read','wait']`，`# tests 6 # pass 5 # fail 1`，exit 1；恢复后 6 pass 0 fail。回退：删除 `src/workflow.ts`、`tests/workflow.test.ts`，移除 `desktop/ui.ts` 工作流状态/渲染/header 按钮与 `desktop/style.css` `.workflow` 样式、`desktop/main.ts` 冒烟新增断言及本轮文档记录（无 Git 节点）；`src/engine.ts`、`python/login_state.py` 及其测试与调用点未改动，未新增依赖、未写密钥/真实凭据。未验证：真实视觉/Dify/DeepSeek 模型 adapter、真实设备动作 adapter、工作台真实流程执行、流程持久化与中途强制中止。

开发48 T2+M（第三阶段第23轮业务插件标准化）：`desktop/apps.ts` 的 `Business` 支持可选 `capture`（气泡/仅正文/排除菜单/过滤推荐/合并多行）、`flow`（目标/单号/确认语句/确认失败提示/本地预演/`run`）与 `clearLogin`，`registry.list()` 剥离绑定/发送/登录清理/模拟创建/流程执行回调并仅在声明时暴露 `loginReset`；新增 `runBusinessFlow(driver,id,options,catalog)` 调度插件流程（主进程 `flowStart` 改用该入口）；`desktop/capture.ts` 按 `catalog.get(name).capture` 驱动扫描/OCR 请求、过滤、截断与时间占位、气泡合并，未配置时仅传识别区域；`desktop/main.ts`/`desktop/ui.ts`/`desktop/preload.ts` 流程校验文案、输入项、本地预演与清除登录态按钮均按插件配置/能力开关渲染，`clearLogin` 传业务标识，冒烟新增中通显示清除登录态、记事本与样例业务不显示自动流程/清除登录态断言。测试：新增 `tests/plugin.test.ts` 4 条（C24-1/C24-3/C24-4 及内置插件配置）、定向回归 59 pass、全量 `npm.cmd test` 119 pass、Python `Ran 73 tests OK`、构建退出 0、桌面冒烟全部 PASS。变异：禁用采集 `bubbles` 配置 → C24-3 fail（4 tests/3 pass/1 fail）；`runBusinessFlow` 绕过 `catalog` 写死中通流程 → C24-1 fail（4 tests/3 pass/1 fail），均恢复后 4 pass。回退：移除 `capture/flow/clearLogin` 字段与 `runBusinessFlow`，恢复 `capture.ts` 直接请求与 `main.ts`/`ui.ts`/`preload.ts` 旧的中通判断，删除 `tests/plugin.test.ts` 与冒烟新增断言及本轮文档记录（无 Git 节点）；`src/engine.ts`、`tests/engine.test.ts`、`python/login_state.py`、`tests/test_login_state.py` 未改动。未验证：未接入第二个真实业务窗口/真实流程，未做真实转人工后咨询闭环、真实物理断网端到端，未调用真实模型或发送真实消息。

开发46 T2+M（第二阶段第22轮首读异常收口与历史异常详情冒烟）：`src/targets/zhongtong.ts` 的 `runFlowTarget` 将首次基线读取从 `runFlow` 外移入 `port.history()`，首读页面变化/登录失效等异常由 `runFlow` 统一捕获为 `manual` 并保留 `resume` 的已发送/转人工/模型计数，不发送不重试；`tests/target.test.ts` 新增两条 R22 用例；`desktop/main.ts` 冒烟预置 `smoke-fault-task` 并断言历史详情显示异常类型/建议/结果、隐藏「错误：」行且控件保持 4/5；`desktop/ui.ts` 既有渲染未改（仅变异验证临时改坏后恢复）。先红：旧实现首读直接抛出，两条 R22 用例 `# tests 2 # pass 0 # fail 2`；变异恢复首读外置同样 2 fail，隐藏历史异常行冒烟报 `历史异常详情检查失败 issue`。绿：R22 2 pass、`npm.cmd test` 105 pass、Python `Ran 73 tests OK`、构建退出 0、冒烟全部 PASS（新增 `history fault details`）。回退：恢复 `runFlowTarget` 首读在 `runFlow` 前并删除 R22 两条单测、smoke 预置任务/断言及对应文档记录（无 Git 节点）；`python/login_state.py`、`tests/test_login_state.py` 未改动。未验证：未连接真实客服/模型，真实首次只读异常与完整断网工作台端到端仍待另行授权复验。

开发45 T2+M（第二阶段第21轮异常处理与人工接管）：`src/safety.ts` 新增 `classifyIssue`（页面变化/登录失效/网络异常/识别不确定/人工接管）与 `issueGuide`；`src/flow.ts` 将发送/读取/等待/模型判断抛错统一捕获为 `manual` 结果并带 `issue`/`guide`，保留已发送/计数、不自动重试，日志记 `异常安全暂停（类别）`；`src/taskStore.ts` 记录新增 `issue`/`guide`；`desktop/main.ts` 异步异常归为 `manual`、保留目标页前台并持久化建议（用户停止仍 `stopped`），`preload.ts` 补事件字段，`ui.ts` 实时监控与历史详情展示异常类型和建议、异步异常状态为「待人工接管」。先红：`node --test tests/safety.test.ts tests/flow.test.ts` 缺 `classifyIssue` 导出。绿：定向 19 pass、`npm.cmd test` 103 pass、Python `Ran 73 tests OK`、构建退出 0、冒烟全部 PASS（新增 `abnormal manual takeover ui`，按钮/输入 4/5）。变异：分类固定人工接管单测 17 pass/2 fail；监控标签改成「异常类别」冒烟报 `异常人工接管展示检查失败 text`，恢复后全绿。回退：删除 `classifyIssue`/`issueGuide` 与 `flow.ts` 外层捕获及结果 `issue`/`guide`，恢复任务记录/预载/界面异常字段与监控行，删除新增 3 条单测、冒烟注入断言与文档记录（无 Git 节点）；`python/login_state.py`、`tests/test_login_state.py` 未改动。真实故障注入复验（2026-12-22，断点 resume，不发送、未重试）：页面变化（临时窗口抢占前台→`前台窗口改变，已停止`）、登录失效（真实地址栏 `/login`→`已进入中通登录页`）、等待超时（6000ms 真实 `until` 超时）、模型网络故障（`127.0.0.1:9` 真实 fetch 失败，隔离日志 `error=1`、无假密钥）均安全暂停为 `manual` 并给出对应 `issue`/建议，`sent=2/modelCalls=1/transferAttempts=2` 未变；临时窗关闭、地址栏恢复后重新绑定与只读扫描正常。未验证：历史详情异常行未单独冒烟；模型故障仅独立客户端验证，真实物理断网/代理完整工作台端到端、真实键盘/鼠标守卫、生产 60 秒等待与真实客服侧页面变化未验。用户授权真实验证（单次已用、未重试）：目标「咨询寄件包装要求」、`maxTurns=1`、`timeoutMs=30000`，真实模型输出「人工客服」后实际发送两条 `["人工客服","人工客服"]`，未触发鼠标守卫，达轮次上限返回 `manual`（`issue='人工接管'`、建议「已停止自动发送，请人工核对并接管当前会话」），任务 `task-mxyd9fb5-hr0c`；真实 Dify 调用 `status=ok/durationMs=2975/tokens=1322/cost=0.001322 CNY`，监控 `total=4/ok=4/tokens=5100/cost=0.0051/avgDurationMs=2376`，无敏感原文；测试工作台与临时脚本已清理，专用浏览器保留。未验证：拟咨询文本未发出（模型输出转人工短语），真实转人工后咨询闭环未验。

开发44 T2+M（第二阶段第20轮模型调用监控）：`src/modelLog.ts` 新增 `sanitizeCallText`（密钥、Bearer、凭据字段、订单号/手机号/证件号/单号脱敏，单字段最多 1000 字符）、`estimateCost`（默认 Dify ¥1/百万、DeepSeek ¥2/百万，`DIFY_PRICE_PER_MILLION`/`DEEPSEEK_PRICE_PER_MILLION` 覆盖，非法回落）、`readModelCalls`（缺文件空、坏行跳过、倒序 `limit` 默认 20 最大 100、旧行补估算费用、读取时再脱敏，汇总次数/成功/拦截/错误/Token/费用/平均耗时）；`writeModelLog` 写入耗时、Token、估算费用与 `CNY`、状态及拦截/错误原因；`src/dify.ts` 的 `failureReason` 分级给出超时/HTTP/非 JSON/网络/配置错误，配置缺失也写入调用日志。工作台 `desktop/preload.ts`/`desktop/main.ts`/`desktop/ui.ts` 新增只读「模型调用监控」区与 `window.desk.modelCalls()`（无新按钮/输入，随启动、测试连接、流程结束刷新），smoke 使用临时模型日志 `%TEMP%\aispider-smoke-model-calls.jsonl` 并预置含敏感文本样本。先红：`tests/model-monitor.test.ts` 缺 `estimateCost` 导出 `# tests 5 # pass 3 # fail 2`；smoke 旧界面缺监控区报 `导航提示或独立检测按钮缺失`。绿：定向 8 pass、`npm.cmd test` 100 pass、Python `Ran 73 tests OK`、`npm.cmd run build` 退出 0、`npm.cmd run desktop:smoke` 全部 PASS（新增 `model call monitor`）。变异：关闭脱敏 3 fail、令 `estimateCost` 返回 0 为 3 fail，恢复后全绿。回退：移除 `sanitizeCallText`/`estimateCost`/`readModelCalls` 与 `writeModelLog` 的脱敏/费用字段，恢复 `src/dify.ts` 的错误分类与配置检查位置，删除 `tests/model-monitor.test.ts`、恢复 `tests/model-log.test.ts` 两处旧期望，移除桌面监控 IPC/刷新/只读区及 smoke 种子/断言，删除对应文档记录（无 Git 节点）；`python/login_state.py`、`tests/test_login_state.py` 未改动。用户授权真实验证（单次已用、未重试）：默认日志基线 `total=2/ok=2/tokens=2408/cost=0.002408`；工作台单次真实链路 `task-mxycrfno-qe31` 用目标「咨询寄件包装要求」、`maxTurns=1`、`timeoutMs=30000`，真实 Dify 调用成功（`durationMs=2484, tokens=1370, cost=0.00137 CNY, status=ok`，输入历史消息中订单号脱敏为 `订单号：[已脱敏]`），监控真实显示 `调用 3 次 · 成功 3 · 拦截 0 · 错误 0`、`Token 3778 · 估算费用 ¥0.0038 · 平均耗时 2176 ms`；但流程在发送前被鼠标守卫拦截报「鼠标已被接管或移动受限，停止操作」，断点 `sent=[]/turns=0/consultationSent=false`，无真实消息发出、未重发。未验证：真实客服消息发送闭环、真实计费账单核对；历史日志原文不重写。

开发43 T2+M（第二阶段第19轮历史任务与断点恢复）：`src/taskStore.ts` 本机 JSON 任务历史（默认 `%LOCALAPPDATA%\AIspider\zhongtong\tasks.json`，`FLOW_TASK_STORE` 覆盖，原子写，最多 20 条，保存倒序去重，坏文件返回空，写失败告警一次不中断，`recoverInterrupted()` 启动时把 running 改 interrupted 并保留阶段步骤）；`src/flow.ts` 新增 `FlowState` 断点快照（已发送、转人工次数/确认/模式、模型调用、分支/咨询/报号标记、轮次）与 `resume`/`onState`，恢复时跳过开场、延续计数、转人工仍最多 3 次；`src/targets/zhongtong.ts` 转发 `resume`/`onState`；工作台 `desktop/main.ts`/`preload.ts`/`ui.ts`/`style.css` 新增「历史任务与断点恢复」区（历史下拉、状态/阶段/步骤/对话/已发送/结果或错误、核对现场复选框、继续上次任务），`flowStart` 校验 `resumeFrom` 仅可继续带断点的异常退出/待接管/停止/异常中断任务且必须 `confirmed===true`，继续时沿用历史配置并写 `resumedFrom`，任务记录随阶段/断点/结果/错误实时持久化，smoke 用临时文件隔离并预置 interrupted 任务。先红：`tests/task-store.test.ts` 缺模块加载失败；smoke 旧界面缺历史区导航断言失败。绿：定向 4 pass、`npm.cmd test` 96 pass、Python `Ran 73 tests OK`、`npm.cmd run build` 退出 0、`npm.cmd run desktop:smoke` 全部 PASS（新增 `task history and resume`）。变异：`resumedWithSent=false` 使断点续跑 2 条失败；删除主进程 `confirmed` 校验使冒烟报 `历史任务与断点恢复检查失败 unconfirmed`，恢复后全绿。回退：删除 `src/taskStore.ts` 与 `tests/task-store.test.ts`，移除 `src/flow.ts` 的 `FlowState`/`resume`/`onState` 及 `flow.ts`、`targets/zhongtong.ts`、`desktop/main.ts`、`preload.ts`、`ui.ts`、`style.css` 的对应改动与文档记录（无 Git 节点）；`python/login_state.py`、`tests/test_login_state.py` 未改动。未验证：未在真实中通页做崩溃→重启→核对→继续的真实会话复验；默认 `tasks.json` 的非 smoke 桌面人工复核未做。

开发42 T2+M（第19轮前专项：真实 TTY 控制键、真实模型调用与页面级转人工信号）：`src/control.ts` 的 `attach()` 启用 `setRawMode?.(true)` 并逐字符处理，修复真实 TTY 单键需回车才生效；`src/targets/zhongtong.ts` 将居中/未知侧的「正在为您转接人工客服…」作为 pending 信号、「客服代表XX接起」等坐席接起提示作为人工信号参与判定，合并坐席卡片「中通XX 在线客服」按装饰跳过；`src/flow.ts` 对 pending 统一继续等待，不调用模型、不重发。先红：`tests/control.test.ts` 新用例 stream `setRawMode` 为 `[]`；`tests/target.test.ts` 与 `tests/flow.test.ts` 新用例 2 fail。绿：`npm.cmd test` 91 pass 0 fail、`npm.cmd run build` 退出 0、Python `Ran 73 tests OK`。真实 A 档：真实可见 TTY 验证脚本 `inTTY=true outTTY=true`，单键 `p/p/s/m` 无需回车即时得到 paused/run/stopped/manual；Electron 解密本地 Dify 密钥真实调用 `checkModel` 与 `conversation()` 均 `ok`，默认 `model-calls.jsonl` 两条 `status=ok` 且无密钥明文（未打印密钥）。B 档最早一次因目标页是已关闭旧会话（评价面板多出输入框）在绑定阶段报 `中通登录或客服状态未知，请检查网络和页面` 退出 1，未发消息且未重试；用户手动回复恢复活动会话并再次授权后，单次执行 `node src/index.ts zhongtong auto --calibrated --send --flow --goal=你好`，真实输出 `已发送：你好`，小通回复后因页面「猜您可能还想了解:/催快递/快递破损」等未识别菜单行 fail-closed 输出 `流程结束：manual · 出现未知或异常发言，停止（转人工请求 0 次，未确认接入，模型调用 0 次）` 退出 1，未发第二条、未触发验证码、未转人工；随后按只读 UIA 采样在 `MENU_LINE` 补 `快递破损/催快递/查快递/猜您可能还想了解:`，新增测试先红后绿，`npm.cmd test` 92 pass。真实 60 秒超时分支未走到，仍只有离线证据；真实会话不再重试。回退：移除 raw mode 与按字符处理、恢复 `STATUS_LINE`/未知行逻辑、删除 `HUMAN_LINE`/`PENDING_LINE` 与 flow pending 提前分支、删除 3 条新增测试与文档记录（无 Git 节点）；`python/login_state.py`、`tests/test_login_state.py` 及调用点未改动。未验证：B 档真实长等待/60 秒超时无真实证据，待用户另行授权。

开发41 T2+M（打开浏览器最大化一次、避免反复最大化与窗口化）：修复专用浏览器启动后未立即最大化、以及中通窗口最小化时先 `window.restore()` 变普通窗口再最大化导致抖动。改动：`python/zt_browser.py` 新增 `maximize_browser(pid)`，在 `launch()` 确认进程后调用一次，窗口已最大化则跳过，否则只 `ShowWindow(SW_MAXIMIZE)` 一次；`python/desktop.py` 中通窗口最小化时未最大化直接 `window.maximize()`，不再先 `restore()`；非中通目标保持原还原逻辑。测试：`tests/test_resume.py` 新增启动最大化一次、已最大化跳过、未最大化只最大化一次、最小化定位不还原 4 条用例；先红 `Ran 53 tests FAILED (failures=1, errors=3)`（缺 `maximize_browser`/`gui` 属性、`restore()` 被调用），实现后 `Ran 53 tests OK`；全量 Python `Ran 73 tests OK`，`npm.cmd test` 88 pass。回退：移除 `maximize_browser` 及 `launch()` 调用、恢复中通窗口 `window.restore()` 分支、删除新增 4 条测试与文档记录（无 Git 节点）；`python/login_state.py`、`tests/test_login_state.py` 未改动。未验证：未启动真实浏览器观感复核（按用户要求停止真实会话）。

开发40 T2+M（真实会话重排与居中菜单兼容修复）：真实 CLI 首轮发送「人工客服」后页面重排/丢掉旧菜单，旧 `agentReply` 因历史对齐失败报「对话已改变，停止」；第二轮页面重置为居中业务菜单，未知行白名单漏掉菜单项报「出现未知或异常发言」。修复：`agentReply` 增加可选 `sentSelf`，历史无法对齐但所有我方行均为本次已发送文本时取最后一条我方行之后的新增行，仍有异常自发话则继续停止；`nextAgent` 传入本次已发送文本；`src/targets/zhongtong.ts` 增加 `MENU_LINE` 放行已知菜单文案（`网点电话` 等）。绿：`node --test tests/target.test.ts` 19 pass 0 fail，`npm.cmd test` 88 pass 0 fail，`npm.cmd run build` 退出 0，`npm.cmd run desktop:smoke` 全部 PASS，Python Ran 69 tests OK；真实 CLI 第三次执行成功走通单进程从零「发送人工客服→转人工→发送咨询→人工回复→done」，`modelCalls=0`；真实工作台一次端到端显示实时监控阶段/步骤/识别区域/对话记录并得到 `done`，期间未再重复发送。变异关闭进度转发后监控用例报「缺少已发送对话记录」1 fail，恢复后 19 pass。回退：移除 `sentSelf` 重排分支与 `MENU_LINE` 放行条件、删除对应两条测试与文档记录（无 Git 节点）；`python/login_state.py`、`tests/test_login_state.py` 未改动。未验证：真实 `--control` 交互终端按键现场复核（自动化终端无稳定 TTY，且按用户要求停止真实会话），仅由控制/流程单测与冒烟覆盖。

开发39 T2+M（第二阶段第18轮实时执行监控）：`src/flow.ts` 的 `onProgress` 推送阶段（主动咨询/等待回复/继续追问/判断结束/人工接管）；`src/targets/zhongtong.ts` 的 `runFlowTarget` 去重推送识别对话行并转发阶段；`desktop/preload.ts`/`desktop/main.ts` 新增 `flow` 进度事件与监控状态；`desktop/ui.ts` 中通页新增“实时执行监控”区，展示当前状态、执行步骤、识别区域（X/Y 范围与策略）与对话记录。绿：`tests/target.test.ts` 新增监控断言通过，`npm.cmd test` 88 pass，`npm.cmd run build` 退出 0，`npm.cmd run desktop:smoke` 全部 PASS，Python 69 OK；真实工作台端到端观察监控阶段与对话记录更新。回退：移除 `onProgress` 进度链路与监控界面、删除对应测试（无 Git 节点，改动在 `src/flow.ts`、`src/targets/zhongtong.ts`、`desktop/preload.ts`、`desktop/main.ts`、`desktop/ui.ts`、`tests/target.test.ts` 与文档记录）；`python/login_state.py` 未改动。

开发38 T2+M（第二阶段第17轮任务配置中心）：中通工作台新增“自动流程”配置（咨询目标、可选快递单号、最大轮次 1–50、回复超时 5–300 秒），识别策略复用既有下拉（自动/UIA/OCR），`flowStart` 主进程校验后传入 `runFlowTarget`；界面显示运行日志与流程结果、转人工/模型调用次数/已发送消息，支持暂停/继续、停止、人工接管。绿：`npm.cmd test` 86 pass 0 fail、`npm.cmd run build` 退出 0、`npm.cmd run desktop:smoke` 全部 PASS（含 `flow config validation`）、Python 69 OK；变异固定识别策略为 auto 后新用例 `5 !== 0` 失败，恢复后 17 pass。回退：移除工作台侧配置块、状态与通道（改动在 `desktop/main.ts`、`desktop/preload.ts`、`desktop/ui.ts`、`desktop/style.css`、`src/targets/zhongtong.ts`、`tests/target.test.ts` 与轮次记录；无 Git 节点）。

开发37 T2+M（工作台集成自动流程）：从 `src/targets/zhongtong.ts` 抽取可复用 `runFlowTarget`（目标/订单/识别策略/最大轮次/回复超时/控制），原 `runBusiness` 保留日志与人工接管抛错语义；`desktop/main.ts` 新增 `flowStart`/`flowControl`，复用 `createControl`、目标绑定与 `conversation`，Dify 密钥仅主进程读取，事件经 `flow` 推送；`desktop/preload.ts`、`desktop/ui.ts` 增流程控制与结果；`desktop/apps.ts` 中通声明 `flow:true`，`desktop/modelKeys.ts` 提供主进程密钥读取。绿：全量 Node 86、Python 69、构建与桌面冒烟全部通过。回退：恢复 `runBusiness` 内联流程并移除桌面 flow 状态、IPC 与界面（改动在 `src/targets/zhongtong.ts`、`desktop/main.ts`、`desktop/preload.ts`、`desktop/ui.ts`、`desktop/apps.ts`、`desktop/modelKeys.ts`、`desktop/style.css`、`tests/target.test.ts` 与轮次记录；无 Git 节点）；`python/login_state.py` 未改动。

开发36 T2+M（第二阶段前收尾：确定性优先、拦截兜底与转人工/咨询链路加固）：新增 `src/flow.ts` 真实命令行 `--flow` 流程（目标/订单/控制键/暂停停止人工接管），`src/safety.ts` 规则开场与输入/输出拦截、转人工重试与分类，`src/targets/zhongtong.ts` 真实页快速回复/时间戳/居中状态行/虚拟裁行/整页重置/多气泡兼容及发送回读；`tests/flow.test.ts`、`tests/control.test.ts`、`tests/safety.test.ts`、`tests/target.test.ts` 覆盖。绿：`npm.cmd test` 85 pass 0 fail、`npm.cmd run build` 退出 0、`.\.venv\Scripts\python -B -m unittest discover -s tests` Ran 69 tests OK；三项变异（关转人工重试/关输出拦截/关规则开场）分别 3/1/1 fail，恢复后 flow 10 pass。真实第16轮复验：13:07 真实流程发「人工客服」后真人客服代表接入，旧解析器因居中状态行停止；补白名单与历史人工识别后，13:11 真实流程不重复发「人工客服」，发送「你好，我想查询网点的联系电话」，收到人工回复「哪个网点」，`done`，模型调用 0 次。回退：本轮改动在 `src/safety.ts`、`src/flow.ts`、`src/targets/zhongtong.ts`、`tests/flow.test.ts`、`tests/control.test.ts`、`tests/safety.test.ts`、`tests/target.test.ts` 与文档记录（无 Git 节点）；`python/login_state.py` 未改动。

开发35 T2+M（一期第16轮端到端真实验收，部分通过）：经用户授权，在真实中通客服页由人工监督完成一次“查询网点电话”咨询。真实 Dify 两次均返回“人工客服”，未适用；停止自动发送并人工接管，经真实驱动分步键入、核对草稿、单击发送并回读，最终机器人给出“查询网点号码可点击下方蓝色按钮入口输入您需要查询地区的详细地址进行查询哦~”及“【查询网点入口】”，任务完成即停止，未点击外部链接、未提交虚构单号/隐私/投诉、未重发。真实过程使用 `%TEMP%` 临时监督脚本串联真实驱动与 Dify，未改工作区代码；真实命令行 `run auto` 仍缺主动开场/完整上下文/内置暂停停止接管，自动闭环未通过。回退：仅更新文档（无 Git 节点）。

开发34 T2+M（一期第15轮输入与发送校验）：`python/desktop.py` 的 `type` 在点击聚焦后、实际键入前二次校验唯一空输入框与焦点，异常抛“输入前页面或输入框已改变，未输入”；`src/targets/zhongtong.ts` 发送后回读要求对话在点击前末尾恰好新增一条我方消息且文本一致，否则超时停止不重发；新增 `tests/test_resume.py Resume.test_type_precheck` 与 `tests/target.test.ts` 严格回读用例。回退：移除 `type` 中新增的二次校验与严格回读条件，恢复宽松回读及删除两条新用例（无 Git 节点，改动仅在 `python/desktop.py`、`src/targets/zhongtong.ts`、`tests/test_resume.py`、`tests/target.test.ts` 和轮次记录）。
- 方案与任务卡：沿用现有驱动/目标结构，不新增依赖、接口或界面；卡1 输入前页面与输入框二次校验，断言（先红）：`.\.venv\Scripts\python -B tests\test_resume.py Resume.test_type_precheck`，期望旧实现抛“输入回读不一致，未发送”而测试失败；卡2 发送后严格回读不重发，断言（先红）：`node --test tests/target.test.ts`，期望旧实现把重复我方回显当成功并继续下一轮而测试失败。
- 绿：`tests/test_resume.py` 49 OK、`tests/test_login_state.py` 17 OK、`tests/test_motion.py` 3 OK、`npm.cmd test` 64 pass、`npm.cmd run build` 退出 0；两处变异恢复旧逻辑后新断言均报红，恢复后全绿。`python/login_state.py` 未改动，未发送真实客服消息。

开发33 T2+M（中通自动最大化）：`python/desktop.py` 新增 `is_maximized`/`maximize_window`；`focus` 将中通窗口置前后未最大化则最大化，`bind` 非 pinned 绑定前同样检查并等待最大化稳定后再记录窗口矩形，失败停止；`tests/test_resume.py` 新增 4 条断言。回退：移除两处 `maximize_window` 调用及对应测试（无 Git 节点，改动仅在 `python/desktop.py`、`tests/test_resume.py` 和记录）。

开发33 T2+M（中通自动最大化）：`python/desktop.py` 新增 `is_maximized`/`maximize_window`；`focus` 将中通窗口置前后未最大化则最大化，`bind` 非 pinned 绑定前同样检查并等待最大化稳定后再记录窗口矩形，失败停止；`tests/test_resume.py` 新增 4 条断言。回退：移除两处 `maximize_window` 调用及对应测试（无 Git 节点，改动仅在 `python/desktop.py`、`tests/test_resume.py` 和记录）。
- 先红：`.\.venv\Scripts\python -B tests\test_resume.py Resume.test_focus_maximizes_window Resume.test_bind_maximizes_window Resume.test_bind_skips_maximize_when_maximized Resume.test_bind_fails_when_not_maximized`，3 fail（maximize 未调用、ShowWindow 未调用、未抛最大化错误）。
- 绿：同命令 4 OK；全量 `tests/test_resume.py` 48 OK、`tests/test_login_state.py` 17 OK、`tests/test_motion.py` 3 OK；`npm.cmd test` 63 pass；`npm.cmd run build` 退出 0。
- 变异：令 `maximize_window` 直接返回，4 条中 3 fail；恢复后 48 OK。`python/login_state.py` 未改动。

开发32 T2+M（一期第14轮）：`src/loop.ts` 快照增加阶段字段并按轮次/出口转移；新增 `tests/state-machine.test.ts` 覆盖 S1–S6，不改既有状态文案、yield 顺序与发送规则。回退：移除 `phase` 字段与测试文件，恢复 `src/loop.ts` 开发31版本（无 Git 节点，改动仅在 `src/loop.ts` 与新增测试）。

开发32 T2+M（一期第14轮）：`src/loop.ts` 快照增加阶段字段并按轮次/出口转移；新增 `tests/state-machine.test.ts` 覆盖 S1–S6，不改既有状态文案、yield 顺序与发送规则。回退：移除 `phase` 字段与测试文件，恢复 `src/loop.ts` 开发31版本（无 Git 节点，改动仅在 `src/loop.ts` 与新增测试）。
- S1–S6 断言（先红）：`node --test tests/state-machine.test.ts`，6 fail（快照无 `phase`，期望主动咨询等）；实现后 6 pass 0 fail，`npm.cmd test` 63 pass 0 fail。
- 变异验证：后续阶段写死主动咨询 → 4 pass 2 fail；报号停止条件反转 → 5 pass 1 fail；均恢复后 6 pass。构建 `npm.cmd run build` 退出 0；Python 17+44 通过；`python/login_state.py` 未改动。

开发31 T2+M：每次模型调用在本机追加 JSONL（默认 `%LOCALAPPDATA%\AIspider\zhongtong\model-calls.jsonl`，`MODEL_CALL_LOG` 覆盖），记录输入、返回、耗时、用量、状态及原因，不写密钥与 Bearer，写失败告警一次且不中断；`kefuInput` 拆至 `src/kefu.ts` 避免渲染层打入 Node 模块。回退：移除 `src/modelLog.ts` 接入并恢复 `src/dify.ts` 原错误处理。
- A31/B31/C31 记录断言（先红）：`node --test tests/model-log.test.ts`，缺 `src/modelLog.ts` 加载失败；实现后 4 pass 0 fail，变异令写入直接返回时 1 pass 3 fail。
- 联调断言：真实 Dify 固定样本与合成 `kefuinput` 均成功并写记录；无效密钥记 `HTTP 401`；不发送真实客服消息；`python/login_state.py` 未改动。


开发30 T2+M：专用浏览器增加随机调试端口（仅 127.0.0.1），登录态本地快照仅 zto.com，原子写+仅当前用户权限，日志脱敏；先恢复再导航空白页到 myExpress；工作台“清除登录态”入口。回退：删除 login_state.py 相关调用并恢复开发29启动参数。
- D30 保存断言：`.\.venv\Scripts\python -B tests\test_login_state.py` 仅保存 zto.com cookie（含 expires=-1）、原子写、日志无明文。
- R30 恢复断言：同命令，只补缺失 cookie、不覆盖已有、页面加载前回填存储。
- S30 周期保存断言：同命令，登录确认立即存、周期存、停止前再存；失败写日志。
- Z30 启动链断言：同命令 + `tests/test_resume.py`，先恢复再导航，失败留日志并降级开页。

开发29 T2+M：本机 WMI 创建固定官网进程，返回码与 PID 分开校验；枚举只接纳路径及配置均匹配的主进程。单工作台，无新存储和权限提升，失败停止，回退开发28。范围：浏览器启动模块、恢复测试、现有记录。
- E29 断言（先红）：`.\.venv\Scripts\python -B tests/test_resume.py` 混合枚举误报权限。
- A29 断言（先红）：同命令，缺少 WMI 创建入口。
- A29 失败分支断言（先红）：同命令，创建失败未返回原因。

开发28 T2+M：单工作台，浏览器独立启动，认证由浏览器管理；每次等待按阶段保存窗口身份与位置，仅内存，失败人工重启流程，无数据库改动。回退恢复开发27代码。
- W28 断言（先红）：`.\.venv\Scripts\python -B tests/test_resume.py` 启动缺少独立标记。
- G28 断言（先红）：同上，重新绑定接受其他窗口。
- G28 标题重验断言（先红）：`node --test tests/target.test.ts` 标题变化直接退出。

开发27 T2+M：单工作台沿用专用配置，固定个人入口；登录模块只落本地状态、时间和来源，旧值不参与决策。绑定失败返回需本人登录或未知，工作台限时等待，独立复验停止。无数据库变更。回退恢复开发26代码，不改浏览器数据。
- L03/L07 固定启动。断言（先红）：`.\.venv\Scripts\python -B tests/test_resume.py`，启动仍读取定位。
- L01/L02/L04/L05/L06 实时门禁。断言（先红）：同上，未登录仍可绑定。
- L08 自动续跑。断言（先红）：`node --test tests/target.test.ts`，本人登录提示中断流程。

D26 入口父控件支持 Invoke 时优先原生触发。断言（先红）：恢复测试 test_entry_invoke 不应移动鼠标。

## 开发26：专用配置仍由浏览器保管；快照只记固定入口代号，旧成功记录按同一入口恢复。仅改桌面驱动、启动器、恢复测试和记录。回退取消入口选择，保留原配置。
断言（先红）：`.\.venv\Scripts\python -B tests/test_resume.py`，A26 新快照缺入口；B26 旧快照仍开首页；C26 新快照仍开首页。无历史沿用首页，不从文件执行任意地址。

## 开发25：单任务，专用官网入口复用原定位、绑定和点击校验
限 python/desktop.py、tests/test_resume.py 和轮次记录。无权限或存储变更，回退恢复仅首页。
- A25 当前个人页。断言（先红）：`.\.venv\Scripts\python -B tests/test_resume.py` 预期未命中。
- B25 后台个人页。断言（先红）：同命令预期未选中。
- C25 同域换页保护。断言（先红）：同命令预期未阻断。

后续：双方增量、OCR、调用记录与真实闭环。

## 开发第24轮 · 一期第12轮（T2 + M）

限 python/zt_browser.py、desktop.py、中通入口文案、恢复测试与轮次记录。单用户，沿用现有 focus/bind/open 请求，按本机可执行文件、Windows 会话、专用配置实参识别主进程。启动互斥，身份不明停止。原生持久化与本地非凭据定位快照分离，无数据库、外发或新增依赖。回滚恢复旧驱动及入口后重建，保留独立目录不迁移。
- A24 身份隔离。断言（先红）：`.\.venv\Scripts\python -B tests/test_resume.py` 日常窗口错误命中。
- B24 单次启动。断言（先红）：同命令预期缺少专用启动模块；已有进程不得再次启动。
- C24 环境恢复。断言（先红）：同命令预期缺少核验时间；验证重启选择原配置。

## 开发第23轮 · 一期补验（T2 + M）

单用户只读，沿用方向与新增标记，可靠气泡才初始化内存基线；驱动对明确的中通登录跳转报错，不放宽域名限制。范围 desktop/capture.ts、python/desktop.py、相关测试及轮次记录。无新存储或权限。回退恢复上版基线与域名提示后重建。
- A 方向冲突。断言（先红）：`node --test tests/workbench.test.ts` 预期误标客服。
- B 首次基线。断言（先红）：同命令预期旧消息被提示新增。
- C 登录跳转。断言（先红）：`.\.venv\Scripts\python -B tests/test_resume.py` 预期缺少本人登录提示。
- D 停止验收。断言（先红）：`node --test tests/loop.test.ts` 以取消后仍继续的变异检查误提交。

- E 前台确认。断言（先红）：`.\.venv\Scripts\python -B tests/test_resume.py` 预期非前台仍报成功，未拦截选页。只在恢复后短暂复核，超时即停。

## 三期原规划（用户确认）

规划轮次是验收项编号，实际开发轮次是工作记录，两者不一一对应。后续记录同时注明规划项，不按开发轮次推断阶段。

### 第一阶段：中通客服业务跑通

| 轮次 | 任务 | 验收标准 |
|---|---|---|
| 第9轮 | 真实聊天气泡识别 | 区分我方、客服、系统提示、推荐菜单，同文不误判 |
| 第10轮 | 消息增量识别与去重 | 只处理新消息，重复采集不重复回复，不遗漏同文新消息 |
| 第11轮 | 本地视觉识别兜底 | 控件识别失败时自动切换本地 OCR，无法确认时转人工 |
| 第12轮 | 登录态与快照恢复验收 | 重启工作台、切换标签、最小化后能够恢复，登录过期提示本人处理 |
| 第13轮 | Dify 工作流真实联调 | 验证输入输出、上下文、异常拦截、超时和调用记录 |
| 第14轮 | 对话状态机 | 主动咨询、等待回复、理解回复、继续追问、判断结束 |
| 第15轮 | 输入与发送校验 | 输入前检查页面，发送前核对草稿，发送后确认回读，失败不重复发送 |
| 第16轮 | 端到端真实验收 | 经授权后完成一次完整咨询任务，全程可暂停、停止和人工接管 |

### 第二阶段：工作台产品化

| 轮次 | 任务 | 验收标准 |
|---|---|---|
| 第17轮 | 任务配置中心 | 界面配置咨询目标、识别策略、最大轮次及超时 |
| 第18轮 | 实时执行监控 | 展示执行步骤、识别区域、对话记录、当前状态 |
| 第19轮 | 历史任务与断点恢复 | 异常退出后可查看历史进度，核对现场后继续 |
| 第20轮 | 模型调用监控 | 记录耗时、Token、费用、错误原因及脱敏调用信息 |
| 第21轮 | 异常处理与人工接管 | 页面变化、网络异常、登录失效、识别不确定时安全暂停 |

### 第三阶段：通用 AI 爬虫平台

| 轮次 | 任务 | 验收标准 |
|---|---|---|
| 第22轮 | 通用执行引擎 | 将窗口定位、识别、点击、输入、等待、校验独立复用 |
| 第23轮 | 业务插件标准化 | 新增业务只需注册自身配置与流程，不修改底层引擎 |
| 第24轮 | 可视化流程编排 | 在工作台组合固定操作、条件判断、循环及模型调用 |
| 第25轮 | 第二个真实业务接入 | 用另一款软件或网站验证通用性 |
| 第26轮 | 打包交付 | 独立启动、配置管理、自动巡检、测试报告及版本发布 |

### 始终遵守的技术原则

- 能用程序解决的，不调用大模型。
- 优先控件识别，其次本地视觉，最后才是经授权的远程视觉。
- 大模型负责理解和决策建议，不直接掌握操作权限。
- 优先复用已有窗口和浏览器原生登录环境。
- 每一步操作必须有结果校验，不能只执行不确认。
- 每轮按规格、方案、任务、先红后绿、变异测试、自检、收尾执行。

当前建议集中完成第9～16轮，不急着扩展平台功能。先证明一个真实业务能够稳定完成，再抽象通用能力，避免做出一个功能很多但实际任务跑不通的工作台。

## 历史进度与复验边界

第22轮独立复验仅查客服两次，不启用主动启动、不用命令行进入客服做复验。第20轮现场连续复用同一窗口和标签通过，3 条未知行均为 DD月DD日DD:DD。真实一轮查件已验证双方方向、客服新增和索单，按授权停止；Dify 报号即停仅通过临时本地回放。真实外发仍未接入四段输入；不投诉、不向真实客服提交虚构单号。第 12 轮隔离完整工作台重启后从后台恢复成功，未验证登录过期或浏览器重启。

历史待办：实测中通单次结束自动回台、连续采集中途不切回（S2 窗口冒烟已过）；已验证双启动只保留原窗口；用 `npm.cmd run desktop:models` 验证换密钥确认重启， 复测 Dify 连接成功与内容拦截分别显示、密钥保存（本地 22/22、构建通过），确认成功后重启工作台自动读取项目下 .local-keys/ 的 Windows 用户密文，再用授权样本实测中通复用、官网跳转、登录与暂停恢复。未验证消息方向前禁止发送。第1轮 T2 + M：14/14、构建、隐藏窗口通过，未做发布验收。

> 用法：新建项目时把它复制进去，把下面的【】填掉再开工。
> 通用流程在全局规则里，这份只写"这个项目的具体情况"，不要把全局规则抄进来。
> 顶部那行 `下一步：` 每次收尾必须更新——停几天回来先看它，不翻日志找线索。

## 第 22 轮方案与任务（T2 + M）

单任务，主进程启动显式传入开页策略，独立 reader 仅复用；限主进程、注册、采集、中通入口、工作台测试及记录。无存储、模型或远端操作变化。回退恢复旧调用并停用独立复验。
- V1 未定位禁止新开。断言（先红）：`node --test tests/workbench.test.ts` 应意外查找官网。
- V2 复查命中。断言（先红）：同命令应误走官网。
- V3 手动启动。断言（先红）：沿用原工作台无客服测试作正向对照，禁用开页后应失败。

## 第 21 轮方案与任务（T2 + M）

仅中通工作台采集、驱动、对应测试与记录。单帧可选布尔 dialogueOnly，控件按父级消息容器、图片按框中心过滤，菜单优先排除；无存储变更，异常沿用停止。回退撤销请求参数并重建。
- U1 控件分类。断言（先红）：`.\.venv\Scripts\python -B tests/test_resume.py Resume.test_dialogue` 预期时间混入。
- U2 图片分类。断言（先红）：同命令改为 Resume.test_dialogue_ocr，预期边角文字混入。
- U3 业务隔离。断言（先红）：`node --test tests/workbench.test.ts` 预期缺少过滤请求。

## 第 20 轮方案与任务（T2 + M）

仅桌面驱动、中通入口、对应测试与记录。单任务，旧快照核验为首页后继续检查其他客服候选；准备打开时复查一次，沿用原布尔定位协议，异常停止。无权限、存储变更。回退恢复原定位顺序并重建。
- W1 旧页退回首页。断言（先红）：`.\.venv\Scripts\python -B tests/test_resume.py Resume.test_other_chat` 预期 False is not true。
- W2 多候选停止。断言（先红）：同命令改为 Resume.test_other_ambiguous，预期 ValueError not raised。
- W3 开页前复查。断言（先红）：`node --test tests/target.test.ts` 预期意外执行 open。

## 第 11 轮方案与任务（T2 + M）

单窗口只读；python/desktop.py 按容器边界返回可选 clipped 布尔值，src/targets.ts、desktop/capture.ts 识别不完整帧后整帧降级，避免混合拼接。仅对应测试及轮次记录，无存储变更。回退到上轮构建。
- K1 跨界保护。断言（先红）：`.\.venv\Scripts\python -B tests/test_resume.py` 预期缺少截断标记；`node --test tests/workbench.test.ts` 预期未降级。
- K2 时间占位。断言（先红）：同命令预期未调用图片识别、按钮回灌。
- K3 空结果。断言（先红）：同 Node 命令预期缺少人工提示。

## 第 10 轮方案与任务（T2 + M）

仅 python/desktop.py、src/targets.ts、desktop/capture.ts、desktop/ui.ts、对应测试与轮次记录。只读 scan 按需返回方向提示与可选容器编号，单任务内存按编号合并并比对相邻帧。编号不稳定时仅供核对，回滚恢复普通 scan 并重建。无库表或授权变更。
- J1 现场方向。断言（先红）：`.\.venv\Scripts\python -B tests/test_resume.py` 预期缺少气泡识别。
- J2 卡片聚合。断言（先红）：`node --test tests/workbench.test.ts` 预期多行未合并。
- J3 增量提示。断言（先红）：同命令预期缺少新增标记。

## 第 9 轮方案与任务（T2 + M）

仅 python/desktop.py、desktop/capture.ts、对应测试及轮次记录。单窗口本地 OCR 增加可选布尔 excludeSuggestions，按已核验容器与识别框中心过滤，缓存仍存原始结果；缺证据保留人工候选。回退移除请求参数，无数据库变化。
- I1 容器内外同文。断言（先红）：`.\.venv\Scripts\python tests/test_resume.py` 预期多返回菜单行。
- I2 无定位证据。断言（先红）：同命令检查无菜单时保留原行，作为 I1 反例。
- I3 业务隔离。断言（先红）：`node --test tests/workbench.test.ts` 预期中通未声明过滤。

## 第 8 轮方案与任务（T2 + M）

仅 python/desktop.py、tests/test_resume.py 与轮次记录。单窗口同步绑定，空列表才在原窗口间隔 100ms 复查两次，仍走原校验；无新接口、数据或权限。回滚恢复单次查询。
- H1 暂缺恢复。断言（先红）：`.\.venv\Scripts\python tests/test_resume.py` 预期未能确认浏览器地址栏。
- H2 持续缺失。断言（先红）：同命令预期查询次数 1 != 3。
- H3 前台改变。断言（先红）：同命令预期未识别前台变化；错域、多候选、拒绝读取作基线回归。

## 第 7 轮方案与任务（T2 + M）

仅 python/desktop.py、desktop/capture.ts、desktop/apps.ts、src/targets.ts、对应测试与轮次记录。单用户单帧，控件读取只附可选布尔值 suggestion；先判定原始文字是否为空，再排除菜单并记录数量。无写库或外发；结构变化退回人工。回滚恢复原采集逻辑并重建。

- G1 双层菜单匹配。断言（先红）：`.\.venv\Scripts\python tests/test_resume.py` 预期缺少结构判断。
- G2 同文保留。断言（先红）：`node --test tests/workbench.test.ts` 预期候选多一条。
- G3 仅菜单。断言（先红）：`node --test tests/workbench.test.ts` 预期未提示排除数。

## 第 18 轮方案与任务（T2 + M）

仅中通当前帧人工核对结果 → 复用四段组装 → 本地折叠展示。单窗口，无网络、存储或发送权限变更。限 desktop/review.ts、ui.ts、tests/workbench.test.ts 和记录。回退移除展示并重建。
- P18 断言（先红）：`node --test tests/workbench.test.ts` 应缺少本地预演函数。

## 第 17 轮方案与任务（T2 + M）

仅修改桌面驱动与恢复测试、入口测试及记录。保留原等待期限，到期确认快照落在官网根路径才返回未命中，沿用既有首页定位和入口点击。单任务，无新增存储或授权，回退恢复原驱动。
- R17 断言（先红）：`.\.venv\Scripts\python tests/test_resume.py` 预期首页被错误拦截；`node --test tests/target.test.ts` 验证复用首页、只点击一次。

## 第 16 轮方案与任务（T2 + M）

对照旧版，工作流字符串按目标、单号、最近客服、最近 12 条构造。仅单窗口内存，使用离线固定数字，禁止外发；循环在回读后终止，不重试。限工作流组装、离线循环、场景注册、测试和记录。回退停用新场景。
- Q1 输入契约。断言（先红）：`node --test tests/loop.test.ts` 缺少组装函数。
- Q2 报号即停。断言（先红）：同命令预期多一次生成。

## 第 14–15 轮方案与任务（T2 + M）

单用户，现有离线循环按模拟客服事件和我方记录推进，固定虚构单号；共享回复校验拦截控制串。命令行点击请求附预期正文字符串，驱动重查唯一输入框，不符抛错并保留草稿。无持久化和权限变化；异常停机不重试，回退恢复原版并停用自动发送。限循环、模拟、注册、回复校验、中通目标、桌面驱动与对应测试及记录。
- N14 拒收演练。断言（先红）：`node --test tests/loop.test.ts` 应缺少人工客服阶段。
- N15 控制串。断言（先红）：同上，预计人工标记未被拒绝。
- N16 点击前复核。断言（先红）：`.\.venv\Scripts\python tests/test_resume.py` 应未阻断已变化草稿。

## 第 6 轮方案与任务（T2 + M）

仅修复桌面回台，使用独立进程窗口验证，失败只提示一次，无存储变更。回滚恢复上版并重建。
- F1 跨进程回台。断言（先红）：`npm.cmd run desktop:smoke -- --user-data-dir="$env:TEMP\aispider-focus"`，期望前台验证失败。

## 第 5 轮方案与任务（T2 + M）

中通桌面驱动沿用系统默认浏览器的原生用户配置，已有页面优先；按窗口、进程和标签标识恢复，再核验地址。当前用户本地目录只存最近一个定位快照，原子替换；无数据库。恢复不确定停止，不反复开窗。回滚恢复旧版驱动，不影响浏览器。

- E1 标签复用。断言（先红）：`.\.venv\Scripts\python tests/test_resume.py` 应报后台标签未恢复。
- E2 错页阻断。断言（先红）：同命令应报未阻止错页。
- E3 快照恢复。断言（先红）：同命令应报缺少快照。

## 第 4 轮方案与任务（T2 + M）

仅桌面采集、模拟循环、界面桥接及测试记录。单窗口一个内存迭代器；每次请求只推进一步，返回快照与调用数，重复启动拒绝，停止释放。无数据库、外发或真实写入。现场找不到唯一窗口则停止取证，不按横坐标认证。回退：停任务、恢复上版并重建。

- D1 人工核对同文行。断言（先红）：`node --test tests/workbench.test.ts`，预期缺少候选位置。
- D2 暂停继续。断言（先红）：桌面冒烟，预期暂停不可用。
- D3 提交前复核。断言（先红）：`node --test tests/loop.test.ts`，预期缺少草稿检查点。

## 第 3 轮方案与任务（T2 + M）

主进程静态注册可信业务，向界面仅返回可序列化展示信息；只接受登记的字符串标识和识别方式。只读采集共用调度、结果展示，不动态加载外部脚本。单窗口单任务，无持久化。仅调整桌面注册、采集、桥接、界面和测试记录。失败可退回原内置业务版本。

- C1 注册第三个只读样例。断言（先红）：`node --test tests/workbench.test.ts`，预期缺少注册接口。
- C2 隔离切换。断言（先红）：同上，预期未知标识被拒绝；桌面冒烟期望缺少业务选择器。
- C3 保留原有能力。断言（先红）：桌面冒烟期望切换后仍有旧日志或缺少新入口。

## 第 2 轮方案与任务（T2 + M）

单窗口单任务，渲染进程内存模拟，不接 IPC 设备、网络或数据库。通用循环消费两路有序快照（区域、唯一编号、方向、文本），中通脚本模拟工作流 inputs.kefuinput → data.outputs.output，错误停机，重新启动清空。仅变更模拟模块、回复校验复用、工作台入口/冒烟、对应测试和轮次记录。回退用原只读入口。

- B1 新消息追加。断言（先红）：`node --test tests/loop.test.ts`，预期缺少循环模块；验证同文异区与上下文。
- B2 识别降级。断言（先红）：`node --test tests/loop.test.ts`，预期缺少循环模块；验证视觉与人工分支。
- B3 提交核对。断言（先红）：`node --test tests/loop.test.ts`，预期缺少循环模块；验证异常不重发。

## 一、项目是什么

Windows 桌面自动化引擎 ｜ Node.js ≥22.18 原生 TypeScript + Python 3.12，UIA 优先、MSS + RapidOCR 兜底。添加 src/targets/<名称>.ts 导出 run(driver, mode, flags)，按名称动态加载。

## 二、怎么跑、怎么测

- 安装：`python -m venv .venv`，再执行 `.\.venv\Scripts\python -m pip install -r requirements.txt`
- 启动：`npm start -- zhongtong read` 或 `npm start -- notepad read`，5 秒内将目标切至前台。登录由本人完成。中通官网首页用 `enter` 进入客服，`probe` 仅打印控件属性和文本长度。read 输出可见文字，注意终端隐私。
- 自动模式：仅在确认区域与发送方向后运行 `npm start -- zhongtong auto --calibrated --send`；新消息文本会发送至 DIFY_BASE_URL（DIFY_API_KEY，DIFY_APP_TYPE 默认 chat），最多 5 轮，切窗中止。额外传 --vision 才允许将未识别的聊天区域截图发到 VISION_BASE_URL（含 /v1，如 https://api.deepseek.com/v1），使用 VISION_API_KEY 与 VISION_MODEL（默认 deepseek-flash，即界面所称 DeepSeek V4.1-Flash；需支持图片），涉及隐私勿开启；返回 JSON 对象/数组/单对象/markdown 代码块均可解析，调用写入模型记录（不记录图片 base64）。
- 跑全部测试：`npm test`，再运行 `.\.venv\Scripts\python tests\desktop.py`（会占用前台测试窗口）。
- 2026-12-20：Node 6/6；独立 Windows 窗口 UIA、键鼠中文回读、MSS + OCR 均 PASS；真实中通、远程模型未验。见过启动时参数属性语法失败，已改为原生可运行语法；未做变异测试。
- 只跑单个测试：`【命令】`
- 类型检查 / 代码风格检查：`【命令】`

## 三、这个项目要做到什么程度（定级）

T2 + M，正经模式，SDD + TDD。固定流程禁止调用大模型：定位、导航、权限、去重、停止和验收均由程序决定。仅语义理解或开放式草拟允许显式调用，模型不能授权操作。无密钥可采集。工作台单用户单任务，允许打开官方入口和本地读取；登录仅本人，禁止工作台发送和上传采集数据。独立模型测试仅允许固定样本，需手动确认。无数据库变更。

## 四、不许动的文件和目录

【例如：数据库迁移目录、线上配置、鉴权中间件、公共组件、别人的模块】

## 五、数字（先估，跑起来再改）

- 预计同时使用人数 / 峰值怎么算的：【】
- 单次请求允许的耗时上限：【】
- 每月接口费用预算：【】
- 每条回复的长度上限：【】

## 六、本项目的自动检查

前三条靠工具或 CI，第四条靠巡检脚本（T0 不建）。

- 密钥拦截：【哪条命令 / 哪个 CI；例如 pre-commit 里跑 gitleaks】
- 检查全绿：【类型检查、风格、测试的具体命令】
- 新增代码带测试：【怎么扫 diff、白名单写哪（迁移/配置/纯 DTO）】
- 测试约定：【测试放哪个目录、叫什么名；没写就默认同目录同名 + `.test`】
- 越界提示：【怎么判定"任务单没声明的文件"】
- 有数据库 → 迁移文件：【怎么查】
- 有登录 → 权限校验：【怎么查】

## 七、巡检检查项（T0 不填；ops-check 只读这一段）

改检查项只改这张表，不用改脚本。`服务没启动时` 一列决定它算 `SKIP` 还是 `FAIL`。

<!-- ops-check:begin -->
| 检查项 | 怎么查 | 服务没启动时 |
| --- | --- | --- |
| 版本配置一致 | `$c=ConvertFrom-Json (Get-Content -Raw -Encoding UTF8 config/release.json); $p=ConvertFrom-Json (Get-Content -Raw -Encoding UTF8 package.json); if($c.version -eq $p.version){exit 0}else{exit 1}` | FAIL |
| 构建产物 | `if((Test-Path dist/main.mjs) -and (Test-Path dist/preload.cjs) -and (Test-Path dist/ui.js)){exit 0}else{exit 1}` | FAIL |
| 规格四标题 | `$t=Get-Content -Raw -Encoding UTF8 spec.md; $i=$t.IndexOf("# AIspider",10); if($i -gt 0){$t=$t.Substring(0,$i)}; if(($t -match '## 范围') -and ($t -match '## 不做') -and ($t -match '## 验收') -and ($t -match '## 欠债')){exit 0}else{exit 1}` | FAIL |
| 验证记录红绿 | `$t=Get-Content -Raw -Encoding UTF8 验证记录.md; if(($t -match '先红') -and ($t -match '变异') -and ($t -match 'pass')){exit 0}else{exit 1}` | FAIL |
| 疑似密钥 | `$files=@(); foreach($p in @('src','desktop','python','tests','tools','config','docs')){ if(Test-Path $p){ $files+=Get-ChildItem -Path $p -Recurse -File } }; foreach($p in @('README.md','WORK.md','spec.md','验证记录.md','problem.md')){ if(Test-Path $p){ $files+=Get-Item $p } }; $hit=$false; foreach($f in $files){ if(($f.FullName -match '\\node_modules\\') -or ($f.FullName -match '\\.venv\\') -or ($f.FullName -match '\\release\\')){continue}; $txt=Get-Content -Raw -Encoding UTF8 $f.FullName -ErrorAction SilentlyContinue; $txt=$txt.Replace('sk-abcdefghijklmnopqrstuvwx',''); if(($txt -match 'sk-[A-Za-z0-9]{20,}') -or ($txt -match 'app-[A-Za-z0-9]{20,}')){ $hit=$true } }; if($hit){exit 1}else{exit 0}` | FAIL |
| 发布包一致 | `$c=ConvertFrom-Json (Get-Content -Raw -Encoding UTF8 config/release.json); $d=Join-Path 'release' ($c.artifact.Replace('{version}',$c.version)); if(Test-Path (Join-Path $d 'config/release.json')){ $r=ConvertFrom-Json (Get-Content -Raw -Encoding UTF8 (Join-Path $d 'config/release.json')); if($r.version -eq $c.version -and (Test-Path (Join-Path $d 'AIspider.cmd'))){exit 0}else{exit 1} }else{exit 2}` | SKIP |
| 未提交改动 | `if(Test-Path .git){ $s=git status --porcelain; if($LASTEXITCODE -eq 0 -and -not $s){exit 0}else{exit 1} }else{exit 2}` | SKIP |
<!-- ops-check:end -->

## 八、交付约定（项目级 · 一次定死）

- 发布目标：【GitHub 仓库地址 / 只本地跑，不发布】
- 版本号与 tag：【主.次.修；T2 必须打 tag，T0/T1 小改可用一条 commit】
- 回滚方式：【git revert / 迁移回滚脚本 / 备份还原】
- 界面验收点：【响应式断点、有没有横向滚动、深浅色模式】
- 欠债口径同步：【每轮收尾同时核对 README 欠债表/已知边界、docs/测试报告.md 未验证段、WORK.md 顶部剩余欠债三处口径一致】

## 九、业务全景图

- 出图时机：【开工前先出 / 收尾时出】——**开工时先看这一行：还是空的，就问一句"要不要先出业务全景图？"，把答案填进来，填过就不再重复问。**
  - 填「开工前先出」：开工前先用 Mermaid 出一版草图（一屏、几分钟），指导这一轮怎么拆；
  - 填「收尾时出」：这一轮做完、收尾时再生成；
  - 两种都行，但之后流程或分层变了，都要同步更新这张图。
- 文件：`docs\业务全景图.md`（Mermaid 代码块），README 里留一行链接。
- 画什么：外部入口 → 各层 → 出口，一屏看完；标出哪些层可替换、数据落在哪、分支与终止状态；不画类/字段级细节。

## 十、这个项目反复踩过的坑

【坑 + 什么时候发现的 + 怎么避免；同一类踩两次，第三次之前必须升级成规则或测试】
