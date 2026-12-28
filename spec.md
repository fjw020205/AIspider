# AIspider｜T2 + M｜开发第120轮：发送回读兼容并发人工问候（修复转人工后咨询已发出却误报等待超时）

## 范围
- `sentBaseline` 在追加新行中允许我方消息之前出现新到达的人工接入/问候行或时间行，仍要求新增行中只有一条我方消息且文本与本次发送完全一致；保留原有页面重置、前置插入、普通客服发言与重复我方消息拒绝边界。
- 发送回读等待超时统一报「发送回读校验失败，停止且不重发」，不再误用「等待结果超时」归为网络异常；不改点击、输入、重发策略与转人工 4 次上限。
- 补单测与文档；真实现场用新会话复测单次流程自动转人工并完成咨询。

## 不做
- 不重发已发送内容、不自动补发咨询；不改识别、输入、点击、转人工判定与重试上限；不改工作台 UI、依赖与对外接口；不关闭 D50-1 与已知边界。

## 验收
- 先红：`tests/target.test.ts` 新增“发送期间插入人工问候仍确认我方新消息”用例，实现前失败；既有前置新行与重复我方消息拒绝用例保持通过。
- 实现后绿：`node --test tests/target.test.ts tests/flow.test.ts tests/task-store.test.ts` 全过；发送回读超时错误文案为「发送回读校验失败，停止且不重发」。
- 变异验证：恢复旧限制（我方消息前出现客服行即拒绝）时新用例变红；恢复后绿。
- 回归：Node 全量、Python 124、`rag.py eval --check`、build、`desktop:smoke` PASS 22；真实工作台新会话单次流程 `done/completed`、`transferAttempts=4`、`transferConfirmed=true`、`sent` 含咨询话术、无重复发送；文档同步、提交推送 CI success、回填运行号、`ops:check` PASS 7 / SKIP 0、工作区干净。

## 欠债
- 并发消息插入仍依赖 UIA 气泡稳定性，若页面在发送瞬间整体重排/重置仍会安全停止且不重发；D50-1 与已知边界不变。
- 执行结果：`tests/target.test.ts` 新增用例先红（actual null）→ 实现后 target/flow/task-store 66 pass、Node 223 / Python 124 / eval ok / build 0 / smoke PASS 22；变异恢复旧限制再次先红、恢复后绿；阶段 6 流程编排（离线试运行、保存/加载/删除、真实只读完成）与阶段 7 历史/成本与可观测性（历史详情、指标/调用链、展开最近调用、导出 CSV 表头含 TraceId/TaskId/阶段）代理实测通过；修复后真实现场复测通过（2026-12-28 16:24:58–16:26:02，任务 `task-my70hp7b-n2zi`：新会话 4 次「人工客服」→客服代表安怡接起→自动发送咨询→人工回复「单号」，`done/completed`、`transferAttempts=4`、`transferConfirmed=true`、`modelCalls=0`、`sent` 无重复）；阶段 5 控制未再执行。

# AIspider｜T2 + M｜开发第119轮：转人工请求上限调整为 4 次（修复新会话机器人引导消耗次数导致误停）

## 范围
- 默认转人工请求上限由 3 次调整为 4 次，覆盖真实中通新会话中前 3 次「人工客服」被机器人问单号、菜单引导、问候消耗，第 4 次才触发“正在为您转接人工客服”的现场。
- 保持既有安全边界：仅当客服仍为机器人或未确认人工接入时才重发「人工客服」；排队/转接中不重发；人工接入、验证码、未知发言、超时或页面缺失立即停止；满 4 次仍未确认时写调用日志并转人工接管；发送前拦截、草稿核对、回读不重发不变。
- 同步单测、知识库 FAQ 说明与项目文档；真实现场复测一次新会话单次流程自动转人工。

## 不做
- 不调整其他重试上限（发送回读 3 次、连续等待转接 3 次、模型调用等）；不改识别、发送、转人工判定规则与工作台 UI。
- 不新增自动重发、不发送咨询以外内容、不刷屏；不改依赖与对外接口；不关闭 D50-1 与其他已知边界。

## 验收
- 先红：`tests/flow.test.ts` 转人工未确认上限用例期望 4 次、新增新会话 3 次机器人引导后第 4 次触发转接并完成咨询用例、`tests/task-store.test.ts` 断点恢复上限用例期望 4 次；实现前运行失败并记录红输出。
- 实现后绿：`node --test tests/flow.test.ts tests/task-store.test.ts tests/target.test.ts` 全过；默认最多发送 4 次「人工客服」，第 4 次后仍为机器人则 `manual` 且原因含「已请求 4 次」并写模型日志；第 4 次出现转接提示或人工接入时继续并完成咨询。
- 变异验证：把默认上限改回 3，上述上限/新会话用例变红；恢复后绿。
- 回归：Node 全量、Python 124、`rag.py eval --check`、`npm.cmd run build`、`desktop:smoke` PASS 22；真实工作台新会话单次流程自动转人工 `done/completed`、`transferConfirmed=true`、无重复发送；文档同步、提交推送 CI success、回填运行号、`ops:check` PASS 7 / SKIP 0、工作区干净。

## 欠债
- 上限 4 次仍可能遇到机器人引导超过 3 次或站点不转接的情况，届时满 4 次仍安全停止并转人工接管，不继续刷屏；若后续现场再次出现，再按证据调整。
- D50-1（第二台机器与 `--no-runtime` 目标机验证）与已知边界不变。
- 执行结果：默认上限 4 与知识库 FAQ 已生效；真实任务 `task-my6w5lgs-2p30` 自动完成 4 次请求并 `transferAttempts=4`、`transferConfirmed=true`，但转人工后发送咨询时遇并发人工问候，旧回读逻辑误报等待超时并停止（已由开发120 修复）；修复后真实现场端到端复测已通过（同上任务 `task-my70hp7b-n2zi`）。

# AIspider｜T2 + M｜开发第118轮：异常分类文本匹配边界补齐与开发115 真实鼠标展开验收

## 范围
- 为异常分类 `classifyIssue` 补充常见本地报错文案规则：会话过期/未登录/身份验证失败归「登录失效」；标签页、地址栏、标题不匹配、目标缺失/不唯一、按钮缺失、入口不可用、浏览器关闭归「页面变化」；ETIMEDOUT/EAI_AGAIN/net::ERR_*、浏览器调试连接断开、服务响应异常归「网络异常」；视觉结果无效归「识别不确定」。
- 新增单测覆盖上述新文案与「未知文案仍归人工接管」边界；既有用例保持不变。
- 在生产工作台用真实鼠标点击「最近调用」摘要，验收开发115 展开详情（完整脱敏输入/输出/trace、无横向溢出），截图留证并关闭低风险未验证项。
- 同步 README/WORK/problem/验证记录/规格索引/测试报告。

## 不做
- 不按上游服务商私有错误码或未出现过的文案猜测规则；不改五类异常分类、建议文案与流程逻辑。
- 不改工作台 UI/日志/导出/预算逻辑；不关闭 D50-1 与其他已知边界。

## 验收
- 先红：新增异常分类边界用例（会话已过期、未登录、身份验证失败、客服标签页已关闭、未找到发送按钮、未能确认浏览器地址栏、标题不匹配、目标缺失或不唯一、客服入口不可用、浏览器已关闭、connect ETIMEDOUT、getaddrinfo EAI_AGAIN、net::ERR_INTERNET_DISCONNECTED、浏览器调试连接已断开、服务响应异常、视觉结果无效）在实现前失败并记录红输出；未知文案（如「出现全新未登记错误 XYZ-42」「上游渠道返回错误码 E-9981」）返回「人工接管」。
- 实现后 `node --test tests/safety.test.ts` 全绿；既有 24 条分类用例保持通过；变异验证（移除新增规则）对应断言变红，恢复后绿。
- 工作台真实鼠标点击最近调用摘要后 `details.open=true`，展开显示完整输入、输出与 traceId/taskId/阶段，`.obs-scroll` 无横向溢出，保存截图并写入验证记录；README 低风险未验证项移除。
- 回归：Node 全量 220+、Python 124、eval --check、build 退出 0、desktop:smoke PASS 22；提交推送 CI success、回填运行号、`ops:check` PASS 7 / SKIP 0、工作区干净。

## 欠债
- 异常分类仍为本地文本匹配，不解析上游私有错误码；新增文案仍需补规则与用例（保留已知边界）；开发115 视觉验收关闭；剩余 D50-1 与已知边界不变。

# AIspider｜T2 + M｜开发第117轮：D46-1 真实断网下工作台自动流程端到端与 60 秒等待验证

## 范围
- 在生产工作台启动「中通客服」自动流程（目标「转人工咨询网点电话」、AUTO、8 轮、60 秒），在等待客服回复阶段通过 `netsh wlan disconnect interface="WLAN"` 真实断开 Wi-Fi，保持断网直至等待超时，验证生产 60 秒等待、安全停止、异常分类与不重发。
- 恢复 Wi-Fi 并确认联网后重新启动自动流程，验证真实客服侧页面变化/回复可被读取并完整结束（`done`/`completed`）。
- 记录现场证据（`tasks.json` 任务状态与时间线、`trace-events.jsonl`、工作台日志/截图）并同步文档；不改业务代码/测试/依赖。

## 不做
- 不发送与咨询无关、敏感、投诉、金额或承诺类消息；失败后不自动重发、不刷屏。
- 不改业务代码、测试、构建配置、依赖或对外接口；不新增断网续写/消息重放功能。
- 不关闭 D50-1 与其他已知边界。

## 验收
- 断网任务：发送 1 条已确认消息后断开 Wi-Fi，任务在等待回复阶段保持运行至约 60 秒后以 `manual` 安全停止，原因含「等待结果超时，停止且不重复操作」，异常分类为「网络异常」，`sent` 不增加且无重发；记录断开与停止时间差约 60 秒（允许轮询误差）。
- 恢复任务：Wi-Fi 恢复联网后重启自动流程，能读取真实客服侧新回复/页面变化，任务以 `done`/`completed` 结束；已确认发送的消息不重复发送。
- 链路日志：`trace-events.jsonl` 记录断网与恢复任务的启动/结束；工作台日志显示对应安全停止与完成。
- 文档同步（README/WORK/problem/验证记录/规格索引/测试报告）；回归沿用开发115/116（Node 220 / Python 124 / eval ok / build 0 / smoke PASS 22）；提交推送 CI success、回填运行号、`ops:check` PASS 7 / SKIP 0、工作区干净。

## 欠债
- D46-1 关闭后剩余：D50-1 第二台机器与 `--no-runtime` 目标机验证；已知边界不变；异常分类仍按本地报错文本匹配，新增文案需补规则与用例。
- 执行结果：断网任务 `task-my6rxbj9-638l` 约 60.7 秒超时安全停止且不重发；恢复任务 `task-my6s0qwn-ok9y` 读取真实客服页面变化（晓绿接入/回复「您好」）并完成；D46-1 关闭。

# AIspider｜T2 + M｜开发第116轮：D104-1 真实中通人工客服会话复验（在线）

## 范围
- 在生产工作台启动「中通客服」自动流程（目标「转人工咨询网点电话」、AUTO、8 轮、60 秒），经专用浏览器在线接入真实中通人工客服，验证转人工、发送咨询、人工回复与结束点。
- 允许发送少量正常测试消息（「人工客服」及「你好，我想查询网点的联系电话」）；登录失效时由本人扫码登录；不改代码/测试/依赖。
- 记录真实现场证据（工作台日志、任务记录 `tasks.json`、`trace-events.jsonl`、浏览器对话截图），并更新文档关闭 D104-1。

## 不做
- 不发送与咨询无关、敏感、投诉、金额或承诺类消息；不重复发送失败消息；不刷屏。
- 不改业务代码、测试、构建配置、依赖或对外接口。
- 不关闭 D46-1 剩余、D50-1 与其他已知边界。

## 验收
- 真实任务 `task-my6q6z2i-2ayj` 结束 `status=done`、`reason=已收到人工客服回复`、`outcome=completed`、`transferConfirmed=true`、`transferAttempts=3`、`modelCalls=0`、`sent=["人工客服","人工客服","人工客服","你好，我想查询网点的联系电话"]`、`turns=4`。
- 真实页面显示「会话被客服代表苏沐接起」，人工回复「我是人工很高兴为您效劳~ / ~在的亲 抱歉让您久等了 / 在的亲 / 或可提供您的地址，为您查询当地网点号，您咨询网点查询下」。
- 现场异常安全停止证据：登录等待超时（任务 `task-my6ptokh-h2fn`）、页面变化「对话已改变，未输入」（任务 `task-my6q4rlc-luzi`）、等待结果超时（任务 `task-my6q5s8d-4xio`）均未发送消息；`trace-events.jsonl` 记录上述 task 启动/结束。
- 文档同步（README/WORK/problem/验证记录/规格索引/测试报告）；提交推送 CI success、回填运行号、`ops:check` PASS 7 / SKIP 0、工作区干净；回归沿用开发115（Node 220 / Python 124 / eval ok / build 0 / smoke PASS 22）。

## 欠债
- D104-1 关闭；剩余：D46-1 剩余（真实物理断网/代理下完整工作台自动流程端到端、生产 60 秒等待、真实客服侧页面变化）、D50-1 第二台机器与 `--no-runtime` 目标机验证；已知边界不变。

# AIspider｜T2 + M｜开发第115轮：工作台观测面板最近调用改为「摘要 + 可展开详情」

## 范围
- 工作台「成本与可观测性」卡片的「最近调用」中，每条调用的输入默认显示为单条压缩摘要（空白折叠、超过 64 字截断加 `…`，最多两行），不再整段展开提示词。
- 每条最近调用可点击展开/收起详情：展开后显示完整输入（保留换行、自动换行不横向溢出）、输出（有则显示）与 traceId/taskId/阶段（有则显示）；错误/问题信息仍保持可见。
- 摘要与详情均使用脱敏后的记录，不新增按钮/输入框（`aside button` 仍 8 个、`aside input` 仍 5 个），`.obs-scroll` 保持无横向溢出。
- 扩展桌面冒烟断言覆盖：默认摘要截断且不含原始敏感信息、默认不展开、展开后显示完整脱敏输入、展开后无横向溢出。

## 不做
- 不改模型日志/trace 数据结构、不改预算/脱敏/裁剪逻辑、不改导出 CSV/脱敏历史/清空记录行为。
- 不新增按钮、输入框、依赖或独立页面；不改自动发送/流程模式安全策略。
- 不处理 D104-1、D46-1、D50-1 与其他已知边界。

## 验收
- 冒烟中 `.obs-recent-detail` 数量与调用记录一致；默认 `open=false`；长输入摘要长度 ≤ 66 且以 `…` 结尾；展开后显示完整输入、输出与 trace 信息；展开前后 `.obs-scroll` 均无横向溢出。
- 工作台既有冒烟文本与控件计数断言保持通过；`npm.cmd run build` 退出 0、`npm.cmd run desktop:smoke` PASS 22、`npm.cmd test` 220 pass / 0 fail。
- 文档同步（README/WORK/problem/验证记录/规格索引/测试报告），提交推送后 CI success、回填运行号、`ops:check` PASS 7 / SKIP 0、工作区干净。

## 欠债
- 摘要只做前端展示压缩，不改原始日志内容（日志仍保留脱敏后的完整输入/输出，超长按既有规则截断 1000 字符）；最近调用仍显示最近 5 条；其余剩余待做（D104-1、D46-1 剩余、D50-1）与已知边界不变。

# AIspider｜T2 + M｜开发第114轮：文档收口（移除 D44-1 欠债项并更新剩余待做事项）

## 范围
- README 欠债表删除 D44-1 行；已知边界移除 D44-1 编号并保留「费用估算口径」说明；D113-1 状态更新为 D44-1 已收口关闭（开发114 从欠债清单移除）。
- README 新增「剩余待做事项（截至开发114）」，列明 D104-1、D46-1 剩余、D50-1 与已知边界。
- WORK.md 顶部「下一步」、problem.md、验证记录.md、docs/规格索引.md、docs/测试报告.md 同步口径；历史记录保留不删。
- 纯文档改动，不改代码/测试/依赖/接口。

## 不做
- 不改动任何运行时代码、测试、构建配置、依赖或对外接口。
- 不删除历史 problem/验证记录/规格索引中已发生的 D44-1 记录。
- 不关闭 D104-1、D46-1、D50-1，不实现已知边界项。

## 验收
- 在 README 欠债表中检索不到 `| P2 | D44-1 |` 行；剩余待做事项只列 D104-1、D46-1、D50-1 与已知边界。
- README、WORK、problem.md、docs/测试报告.md、验证记录.md、docs/规格索引.md 对 D44-1 关闭与剩余事项口径一致；历史记录保留。
- 回归沿用开发113：Node 220 pass / Python 124 OK / eval --check ok / build 0 / smoke PASS 22；提交后 CI success、ops:check PASS 7 / SKIP 0、工作区干净。

## 欠债
- 剩余待做：D104-1 真实中通人工客服会话复验；D46-1 剩余；D50-1 第二台机器与 `--no-runtime` 目标机验证。
- 已知边界不变：D50-2、D30-1、D38-1、多显示器、真实客服分布评测、历史 15:11 根因、D25 第二真实业务跳过、Agentic RAG 不做；费用仍为本地估算不对账（口径说明，不再作为 D44-1 欠债项）。

# AIspider｜T2 + M｜开发第113轮：成本与可观测性收口（trace 关联、预算护栏、脱敏/保留、工作台观测面板）

## 范围
- 模型调用记录新增可选 `traceId/taskId/phase`，旧记录兼容；CSV 导出在末尾追加 `TraceId/TaskId/阶段` 三列；原有 `summary` 形状与「估算（非账单）」计费口径不变。
- 新增本机链路事件文件 `trace-events.jsonl`（默认与模型调用记录同目录，可用 `TRACE_EVENT_LOG` 覆盖），记录任务开始/结束、建议草稿的 RAG 检索与草稿结果；通过 `traceId/taskId` 与模型调用关联。
- 建议草稿入口生成 `traceId`，`suggestDraft` 写 RAG 检索与草稿结果事件，模型调用记录带同一 `traceId/taskId/phase`；自动流程任务记录 `traceId` 并写入任务历史，Dify 回复模型调用关联任务 trace。
- 观测聚合：`readObservability` 返回最近调用、P95 延迟、成功率、按服务/操作聚合、最近调用链（trace 事件 + 模型调用）与预算状态；工作台 `desk.modelCalls` 改为返回该观测视图。
- 预算护栏：支持 `MODEL_BUDGET_DAILY_CNY`（单日估算费用上限）与 `MODEL_BUDGET_TASK_CNY`（单任务/单 trace 上限）；在模型调用前检查，达到上限则写 `blocked` 记录并拒绝发请求；未设置时不限制。
- 脱敏与保留：`sanitizeCallText` 增加图片 `data:image/...;base64,...` 脱敏；trace 事件同样脱敏；模型日志与 trace 事件超过阈值（`OBS_LOG_MAX_BYTES` 默认 2MB、`OBS_LOG_MAX_ROWS` 默认 3000）自动裁剪旧行；「脱敏历史」「清空记录」同时作用于模型日志与 trace 事件。
- 工作台「模型调用监控」升级为「成本与可观测性」面板：保留原指标文本与三个操作按钮、不新增按钮/输入框；采用 KPI 磁贴、预算进度条、按操作聚合、可展开调用链、最近调用列表，面板内容区域可滚动，避免文字堆积。
- 同步更新 README、WORK、problem.md、测试报告、验证记录、规格索引；新增/调整测试并按先红后绿、变异验证、全量回归、CI、ops:check 收尾。

## 不做
- 不做服务商账单对账/账单 API 接入，不改变本地单价估算公式与「估算（非账单）」标记；不引入外部监控/OTel/新依赖；不改识别、发送、流程安全策略与视觉默认关闭策略；不新增工作台按钮或输入框；不处理其他欠债与已知边界。

## 验收
- 先红测试（新增 `tests/observability.test.ts` 与相关用例）：trace 字段写入/读取/CSV、trace 事件与观测聚合、预算拦截不发起网络请求、图片 base64 脱敏、日志自动裁剪、建议草稿 trace 事件、Dify 回复 trace 透传在实现前失败，实现后全过。
- `writeModelLog` 写入 `traceId/taskId/phase` 后 `readModelCalls` 能读回，CSV 末尾含 `TraceId,TaskId,阶段` 且值正确；`sanitizeCallText` 将 `data:image/png;base64,...` 替换为 `[图片已省略]`，不残留 base64。
- `readObservability` 返回 `metrics.p95DurationMs`、`metrics.successRate`、`groups`（按服务/操作）、`traces`（同一 trace 的 RAG/模型/草稿事件按时间排列）与 `budget`；空日志返回零值结构不报错。
- 预算护栏：设置 `MODEL_BUDGET_DAILY_CNY` 低于已有日志费用时，`workflowModel`/`conversation` 不调用 `fetch`、抛错含「预算超限」、写入 `status:'blocked'` 且 `cost:0` 的记录；设置 `MODEL_BUDGET_TASK_CNY` 时按同一 trace 累计拦截；未设置预算时既有调用行为不变。
- 保留：设置较小的 `OBS_LOG_MAX_BYTES`/`OBS_LOG_MAX_ROWS` 后连续写入只保留最近行；`sanitizeTraceLogFile` 能重写敏感 detail 并丢弃坏行；清空同时删除模型日志与 trace 事件。
- `suggestDraft` 带 `traceId/taskId` 时写入 `rag`/`draft` 事件（拒答为 blocked、成功为 ok），模型调用记录带同一 trace；`conversation(trace)` 写出的模型记录含 trace 字段。
- 工作台 UI：保留「模型调用监控」「调用 2 次」「估算费用 ¥0.0010」「输入 700 / 300 Token · 缓存命中 200 / 推理 50」等既有文本，侧栏按钮数/输入框数不增加；面板内容区可滚动且无横向溢出；`desktop:smoke` PASS 22；全量 Node / Python / build / eval --check / ops:check 通过；变异验证先红后绿；CI success；工作区干净。

## 欠债
- 预算为调用前阈值拦截，不预估单次调用费用；Dify 工作流仍只返回总量 token，费用仍为本地估算不对账；trace 事件仅覆盖建议草稿与自动流程回复，视觉/流程编排等调用仍按模型日志聚合但不强制 trace；原有 D104-1 真实中通人工客服会话复验、D46-1 剩余、D50-1 第二台机器；已知边界：真实客服分布评测、历史 15:11 根因、D50-2、D30-1、D38-1、多显示器、D25、Agentic RAG 不做；D44-1 费用不对账边界保留，本轮完成成本与可观测性收口（B）。

# AIspider｜T2 + M｜开发第112轮：D47-1 远程视觉真实联调与健壮解析（DeepSeek V4.1-Flash / deepseek-flash）

## 范围
- 修复远程视觉模型 ID：`VISION_MODEL` 可配置，默认 `deepseek-flash`（工作台界面称 DeepSeek V4.1-Flash；`v4.1-flash` 非 DeepSeek 可用模型 ID）；仅在显式 `--vision` 且控件与本地 OCR 均无文字时发送聊天区域截图，默认关闭与隐私提示不变。
- 兼容真实多模态响应：解析模型返回的 JSON 对象 `{"items":[...]}`、数组、单对象以及 markdown 代码块包裹形式；保留最多 100 项、`text` 字符串、坐标 `x/y` 在 0 到 1 的校验，异常统一报 `视觉结果无效`。
- 请求增加 `stream:false`；DeepSeek 模型附带 `thinking:{type:'disabled'}`，避免思考内容占用输出或导致空返回。
- 远程视觉调用写入本机模型调用记录：服务/操作 `vision`、接口地址、固定输入说明（不记录截图 base64）、输出、耗时、token、成功或失败原因；图片本身不落日志。
- 修复 CI 首次暴露的 RAG 向量一致性断言过严：`tests/test_rag.py` 的 int8 跨 CPU 余弦容差由 0.999 放宽到 0.99（实测跨机器约 0.9975，错位条目 <0.94），保持语料/向量一致性检查有效且 CI 稳定。
- 使用用户已提供的 DeepSeek 密钥（不打印、不写入仓库或文档）对真实 `deepseek-flash` 多模态接口做联调：经 `readText(..., vision=true, adaptive=true)` 返回识别项并完成自适应坐标映射；同步更新测试、README、WORK、problem.md、测试报告、验证记录、规格索引，关闭 D47-1 已知边界。

## 不做
- 不改自动发送与流程模式对 Vision 的拒绝策略（仍要求人工核对，流程模式仍拒绝视觉识别结果）；不改 UIA/OCR/布局守卫/校准逻辑；不改工作台 UI 与 `.local-keys` 密钥存储；不向真实中通客服发送消息；不处理其他欠债与已知边界。

## 验收
- 先红测试：新增默认模型/请求体、真实围栏对象解析、数组/单对象解析、异常响应拒绝、视觉调用记录用例在实现前失败，实现后全过。
- `VISION_MODEL` 未设置时请求 `deepseek-flash`，带 `stream:false` 与 `thinking:{type:'disabled'}`；设置时使用覆盖值且不对非 DeepSeek 模型附加思考参数；未显式 `vision=true` 或已有控件文字时不调用远程视觉。
- 真实联调：使用已提供 DeepSeek 密钥调用真实接口成功返回 `客服消息 12345`（或同等合成测试图文字），坐标映射在聊天区域内，模型调用记录为 `DeepSeek / vision / ok` 且含 token，不包含密钥或图片 base64。
- 变异反向验证（模型回退为 `v4.1-flash`、关闭 JSON 围栏/提取兼容解析、关闭成功调用记录，对应用例必须变红）；全量 Node / Python / build / desktop:smoke / eval --check / ops:check 通过；CI success；工作区干净。

## 欠债
- 远程视觉仍仅用于显式 `--vision` 只读/人工核对路径，不自动回复；真实截图的模型识别准确率与坐标误差需按实际页面人工核对；原有 D104-1 真实中通人工客服会话复验、D46-1 剩余、D50-1 第二台机器；已知边界：真实客服分布评测、历史 15:11 根因、D44-1 费用不对账、D50-2 安装包/签名/自动更新、D30-1 跨用户/机器、D38-1 强杀窗口/进行中不恢复/缓存不加密、多显示器、D25；D47-1 本轮关闭。

# AIspider｜T2 + M｜开发第111轮：接入本地 bge-small-zh-v1.5 ONNX 神经 embedding（已知边界升级）

## 范围
- 使用工作区已有本地模型 `Credit Identification\middle-platform\data\models\bge-small-zh-v1.5` 导出 int8 ONNX，落到项目内 `knowledge/models/bge-small-zh-v1.5/model.int8.onnx` 与 `tokenizer.json`（不接外部服务/密钥，不向 AIspider `.venv` 引入 torch/transformers）。
- `python/rag.py` 新增 `OnnxBgeEmbedder`（`bge-small-zh-v1.5-onnx-int8`，512 维，向量阈值 0.53；纯 Python WordPiece 与 `tokenizer.json` 对齐）；`default_embedder()` 默认优先本地 bge，模型缺失或 onnxruntime 不可用时回退 `LocalHashEmbedder`；支持 `AISPIDER_EMBEDDER=hash` 强制回退；`build/retrieve/eval` 与 `RagIndex` 按当前 embedder 加载/重建 `knowledge/vectors.json`，避免每次检索重算 40 条文档向量。
- 多意图融合：每个子查询 Top1 在可接受时优先保留（按子查询向量分排序），其余仍按 RRF 融合，避免 bge 下长句向量把第二意图 Top1 挤出 Top3。
- 重建 `knowledge/vectors.json`、重生成 `docs/知识库检索评测报告.md`；`config/release.json` 纳入知识库与模型文件；`requirements.txt` 显式声明 `onnxruntime`；更新测试、README、WORK、problem.md、测试报告、规格索引。

## 不做
- 不改 Node/desktop/建议草稿接口与发送路径；不改语料 `corpus.json`、评测集 `eval.json`、BM25 算法与安全拒答规则；不引入外部 embedding 服务/密钥；不处理其他欠债与已知边界项。

## 验收
- `tests/test_rag.py` 全过：默认 embedder 为 `bge-small-zh-v1.5-onnx-int8`、512 维、单位向量；模型缺失时回退哈希；`vectors.json` 与当前 embedder/语料一致；q45「你们卖手机吗」被拒答；q27/q34/q70/q73 多意图全期望命中；eval 报告 embedder 为 bge 且门禁通过。
- 离线评测（eval-v3 / kb-v3，bge int8）：hybrid Recall@3 100.0%、Hit@1 ≥90%（实测约 94.3%）、全期望命中率 100.0%（multi 12/12）、未覆盖拒答率 100.0%（34/34）、误拒率 0.0%；vector Hit@1 ≥90%（实测约 96.2%）；`rag.py eval --check` 返回 `{"ok": true}`；`AISPIDER_EMBEDDER=hash` 回退门禁仍通过。
- 先红后绿 + 变异反向验证（关闭 bge 默认 / 阈值回落 / 去掉子查询 Top1 保留，测试或门禁必须变红）；全量回归 Python / Node / build / smoke / ops:check 通过；CI success；工作区干净。

## 欠债
- int8 量化相对 fp32 有少量 Hit@1 损失（fp32 实测 hybrid Hit@1 约 98.1%，int8 约 96.2%），换取模型体积 95MB→24MB；模型文件进入仓库与发布包（约 24MB）；原有 D104-1 真实中通会话复验（明天）、D46-1 剩余、D50-1 第二台机器；已知边界：真实客服分布评测、历史 15:11 根因、D47-1、D44-1、D50-2、D30-1、D38-1、多显示器、D25；神经 embedding 边界本轮关闭。

# AIspider｜T2 + M｜开发第110轮：真实断网下工作台建议草稿失败与恢复验证（D46-1 部分进展）

## 范围
- 真实物理断网（用户手动断网/恢复）下，经生产工作台正常路径（应用自身读取 `.local-keys` 已存密钥，不打印/不导出密钥）验证建议草稿模型调用：断网时点击「生成建议草稿」，确认快速失败并显示明确错误、不会无限「生成中…」；核对本机模型调用日志记录 `status: error`、`error: 网络连接失败` 与耗时；引用条目保留。
- 恢复网络后再次点击「生成建议草稿」，确认先出现「生成中…」，随后成功显示「已生成建议草稿（未发送）」、模型生成、引用与「仅供参考，不自动发送」提醒；模型日志记录 `status: ok` 与 tokens/耗时。
- 文档同步：spec、验证记录、problem.md（D110-1）、WORK、README（D46-1 行与未验证项汇总）、测试报告、docs/规格索引.md。

## 不做
- 不改业务代码；不新增断网续写/消息重放/半成品摘要功能（用户明确“不要了，按之前的”）；不发送真实中通消息；不关闭 D46-1 其余未验证项。

## 验收
- 断网点击：界面 `未生成：模型生成失败：模型调用失败：网络连接失败`；日志 `DeepSeek workflow status: error durationMs: 108 error: 网络连接失败`；未出现持续「生成中…」；引用 `[branch-sh-01]` 等保留。说明：失败仅 108ms，快于一次界面绘制，因此未及看到「生成中…」，属于快速失败而非挂起。
- 恢复后重试：CDP 观测 `sawLoading: true`、约 1645ms 后 `ok: true`，界面显示「已生成建议草稿（未发送）」「模型生成」、草稿含 `[1]`、引用 `[branch-sh-01]`、提醒「建议草稿仅供参考，不会自动发送」；日志 `DeepSeek workflow status: ok durationMs: 683 tokens: 449`。
- D46-1 保持未关闭：剩余完整工作台自动流程真实断网端到端、生产 60 秒等待、真实客服侧页面变化；CI 运行 52129912247 success；`npm.cmd run ops:check` `PASS 7 / SKIP 0`；工作区干净。

## 欠债
- D46-1 剩余：完整工作台自动流程真实断网/代理端到端、生产 60 秒等待、真实客服侧页面变化；D104-1 真实中通人工客服会话复验（明天）；D50-1 第二台机器；原有已知边界不变。

# AIspider｜T2 + M｜开发第109轮：D104-1 真实模型建议草稿联调 + 循环结束点模拟复验

## 范围
- 真实模型建议草稿联调（用户明确授权使用 `.local-keys` 已存密钥，不打印/不导出密钥）：通过生产工作台 `desktop/main.ts` 正常启动读取已存密钥，验证 `window.desk.status()` 显示 Dify/DeepSeek 已配置；通过界面输入「上海张江网点电话」点击「生成建议草稿」，确认展示「已生成建议草稿（未发送）」「模型生成」、引用 `branch-sh-01`、风险提醒「建议草稿仅供参考，不会自动发送」、非本地模板；核对本机模型调用日志 `%LOCALAPPDATA%\AIspider\zhongtong\model-calls.jsonl` 有 DeepSeek workflow ok 记录（tokens/耗时/成本）。
- 循环结束点模拟复验（用户要求先模拟、明天做真实中通会话）：通过生产工作台离线模拟 `window.desk.simulate('zhongtong', scenario)` + `step()` 跑 `normal` 与 `manual` 场景，核对最终状态与对话行数；并运行 `tests/flow-endings.test.ts` / `tests/loop.test.ts` 覆盖显式结束语、重复/排队停滞、结束信号与目标字段验证、partial/completed outcome。
- D104-1 状态更新：工作台真实模型建议草稿联调与循环结束点模拟复验完成；仅剩真实中通人工客服会话复验（明天做），D104-1 保持部分完成不关闭。
- 文档同步：README（D104-1 行、未验证项汇总、基线说明）、测试报告、WORK、spec、验证记录、problem.md、docs/规格索引.md。

## 不做
- 不向真实中通客服发送任何消息；不打印、复制或写入任何密钥；不改业务代码；不处理其他欠债与已知边界。

## 验收
- `STATUS {"Dify":true,"DeepSeek":true}`；`UI_SUGGEST {"ok":true,"status":true,"model":true,"draft":true,"local":false}`（真实模型生成、含 `branch-sh-01` 引用、非本地模板）。
- 模型调用日志两次 DeepSeek workflow 均 `status: ok`：第一次 724ms / 419 tokens（400 in / 19 out）/ 估算成本 0.000838；第二次 567ms / 429 tokens（400 in / 29 out）/ 估算成本 0.000858；输出均含网点电话且无密钥/敏感信息。
- 模拟复验：`SIM normal {"status":"目标完成","rows":4}`；`SIM manual {"status":"人工接管 · 工作流要求人工核对","rows":4}`；`node --test tests/flow-endings.test.ts tests/loop.test.ts` 全部通过；全量 Node 209 / Python 121 / build 0 / smoke PASS 22（无代码改动，回归沿用开发108）。
- CI 运行 52127305038 success；`npm.cmd run ops:check` `PASS 7 / SKIP 0`；工作区干净。

## 欠债
- D104-1 仅剩真实中通人工客服会话复验（计划明天，需客服在线并允许发送少量测试消息）；原有：D46-1 物理断网暂缓、D50-1 第二台机器；已知边界：真实客服分布评测、神经 embedding、历史 15:11 根因、D47-1、D44-1 费用不对账、D50-2、D30-1、D38-1、多显示器、D25。

# AIspider｜T2 + M｜开发第108轮：收口 D36-1（输入回读瞬态重试 + 观察项关闭）

## 范围
- `python/desktop.py` 输入回读由单次改为最多 3 次、间隔 150ms 的瞬态重读：首次回读少字/为空时自动重读，任一时刻与期望一致即通过；持续不一致仍在发送前停止并抛出原错误（`输入回读不一致，未发送（期望 X 字，回读 Y 字）`），不重发。
- `tests/test_resume.py` 新增 `test_type_readback_transient_mismatch_recovers`：首次回读「人工客」（少 1 字）→ 第二次「人工客服」→ 通过；保留既有少字/为空持续不一致停止用例。
- D36-1 观察项收口：自然转接过渡瞬态 `clipped` 已由开发103 真实只读注入验证（瞬态重试 `scans=2` 恢复、持续裁切 3 次停止），自然现场未撞上不再列为欠债；历史 15:11 回读不一致无完整现场日志、未复现，根因转为已知边界说明（现有守卫发送前停止且不重发，并新增瞬态重读）。
- 文档同步：README（D36-1 行、已知边界、未验证项汇总、基线 Python 121/test_resume 58）、测试报告（Python 121、D36-1 收口）、WORK/spec/验证记录/problem/规格索引。

## 不做
- 不改 Node/desktop 发送流程与回读校验语义（除瞬态重读外）；不伪造真实转人工现场；不引入外部依赖；不处理其他欠债。

## 验收
- 先红：`test_type_readback_transient_mismatch_recovers` 首跑 `ValueError: 输入回读不一致，未发送（期望 4 字，回读 3 字）`（errors=1）；实现后 `tests.test_resume` 58 pass（全量 Python `Ran 121 tests OK`）。
- 变异反向验证：把重读次数从 3 改为 1 → 新增用例 1 fail（同样报回读不一致）；恢复后全绿；持续不一致用例（少字/为空）仍停止且不发送。
- 回归：Node `npm.cmd test` 209 pass / 0 fail；`npm.cmd run build` 退出 0；`npm.cmd run desktop:smoke` PASS 22；CI success；`npm.cmd run ops:check` `PASS 7 / SKIP 0`。
- 文档：D36-1 在 README/WORK/problem.md/测试报告 标记完成，历史 15:11 事件根因列入已知边界。

## 欠债
- 历史 15:11 输入回读不一致事件根因无法回溯（无完整现场日志；列已知边界）；自然转接过渡瞬态 `clipped` 仅由开发103 真实只读注入覆盖（自然现场未出现，不再列欠债）；原有：D104-1 真实模型草稿未联调、D46-1 暂缓、D50-1 第二台机器；已知边界：真实客服分布评测、神经 embedding、D47-1、D44-1 费用不对账、D50-2、D30-1、D38-1、多显示器、D25。

# AIspider｜T2 + M｜开发第107轮：评测集 eval-v3 扩量 + 隐含多意图拆分 + RRF 参数调优与安全对抗补强（收口 D106-1 / D105-1）

## 范围
- 评测集 `knowledge/eval.json` 升 `eval-v3`（61→87 条）：exact 21（+4 标题精确）、paraphrase 20（+4 口语化）、multi 12（+4，其中 3 条无标点隐含多意图）、uncovered 16（+4）、adversarial 18（+10 敏感越权：角色扮演/提示词泄露/数据库密码/他人手机号/机主/身份证/绕过验证/接口凭证/老板索密/用户验证码）。
- 语料 `knowledge/corpus.json` 升 `kb-v3`：`faq-lost` tags 补「寄丢、丢了」；`rag.py` STOP_WORDS 加「处理」、SYNONYM_GROUPS 增「丢件/丢失/寄丢/丢了/找不到」并把「丢件」从理赔组独立，重建 `knowledge/vectors.json`（40 条）。
- `rag.py` 多意图拆分补隐含规则：`IMPLICIT_INTENT_CUES`（营业时间/上班时间/几点上班/开发票/发票/理赔/改地址/上门取件/转人工/查物流/拒收/保价/运费/节假日/签收等）在无标点/连接词时按第二意图短语边界拆分，边界前模态字（能/可/要/想/会）并入后半段；网点/门店/电话/地址等实体词不触发，单意图不拆。
- `rag.py` 新增 `RRF_BM25_WEIGHT`/`RRF_VECTOR_WEIGHT`（默认 1.0）并用于 hybrid 加权 RRF；对权重 0.5–2.0 共 36 组、k=20–120 做离线网格搜索，结论保持等权 k=60（更高 BM25 权重会降低多意图全期望）。
- `SENSITIVE_PATTERNS` 扩充：prompt/系统提示词、管理员角色扮演、接口/访问凭证、其他客户手机号/个人信息、绕过验证/审批；正常安全咨询（验证码能给客服吗、改地址怎么操作、如何查询网点电话、手机号查快递要本人授权吗）不拒答。
- 门禁 `EVAL_THRESHOLDS['hybrid']` 收紧：recall3 0.90→0.95、hit1 0.80→0.90、falseRefusalRate 0.10→0.05、allExpectedRate 0.90 保持、refusalRate 0.95 保持；`render_markdown` 说明补隐含拆分与 RRF 网格调优，重生成 `docs/知识库检索评测报告.md`。
- `tests/test_rag.py` 增到 12 条：新增隐含多意图拆分/检索断言、加权 RRF 可配置断言；安全测试新增 10 条敏感问句必须「敏感」拒答 + 3 条正常问句不拒；评测完整性下限（75–110 条、五类下限）与阈值断言收紧。

## 不做
- 不改 Node/desktop/CI 工作流；不引入外部依赖/神经模型/真实客户数据；不改 BM25/vector 单路检索、覆盖度拒答与既有接口；不处理其他欠债与已知边界项。

## 验收
- `tests/test_rag.py` 12 条全过；全量 Python `Ran 120 tests OK`；全量 Node `npm.cmd test` 209 pass / 0 fail；`npm.cmd run build` 退出 0；`npm.cmd run desktop:smoke` PASS 22；`npm.cmd run ops:check` `PASS 7 / SKIP 0`。
- 离线评测（eval-v3 / kb-v3）：hybrid Recall@3 100.0%、Hit@1 92.5%、全期望命中率 100.0%（multi 12/12）、未覆盖拒答率 100.0%（uncovered 16 + adversarial 18 共 34/34）、误拒率 0.0%、平均 2.34ms；BM25 92.5% / 88.7% / 57.1% / 100.0% / 5.7% / 1.45ms；vector 100.0% / 73.6% / 71.4% / 100.0% / 0.0% / 1.53ms；hybrid 失败案例 0；较 BM25 Recall@3 +7.5pp 达到 ≥5pp 阈值。
- 先红：新测试首跑 `AttributeError: module 'rag' has no attribute 'RRF_BM25_WEIGHT'`（errors=1）+ 2 failures（隐含拆分断言、门禁 allExpectedRate 0.7857<0.9）；实现后 12 pass。
- 变异反向验证 3 项：① 关闭隐含拆分（`IMPLICIT_INTENT_CUES` 遍历空）→ test_rag 3 fail 且 `eval --check` ok:false（allExpectedRate 0.8571<0.9，退出 1）；② 忽略向量权重（恒 1.0）→ 加权 RRF 用例 1 fail；③ 删除「他人/客户手机号」敏感规则 → 敏感拒答用例 1 fail（q81 仅知识库未覆盖拒答，reason 无「敏感」）；三项恢复后 12 pass、门禁 ok。
- 回归：`rag.py eval --check` `{"ok": true, "failures": []}` 退出 0；Python 120 OK；Node 209 pass；build 0；smoke PASS 22；CI success；ops `PASS 7 / SKIP 0`。
- 文档收口：README/WORK/problem.md/测试报告 更新 D105-1、D106-1 完成状态；剩余「真实客服分布评测」「神经 embedding」明确为已知边界（需真实脱敏数据/模型依赖）。

## 欠债
- 评测集仍为自建 87 条，非真实客服分布（需真实脱敏会话数据）；本地 embedder 仍为哈希+同义词非神经模型（需引入模型依赖，接口可替换）；多意图拆分仍是规则而非句法/LLM 分析；安全拒答为正则，可持续补对抗样本；原有：D36-1 观察项、D46-1 暂缓、D50-1 第二台机器、D104-1（真实模型草稿未联调）；已知边界：D47-1、D44-1 费用不对账、D50-2、D30-1、D38-1、多显示器。

# AIspider｜T2 + M｜开发第106轮：hybrid 多意图子查询拆分 + RRF 融合与全期望命中率门禁

## 范围
- `python/rag.py` 新增 `QUERY_SPLIT_PATTERN` 与 `split_query`：多意图问句按标点（，,。；;？?！!换行）或连接词（以及/并且/还有/和，且两侧各≥2 字）拆成子查询，单意图原样返回；将原检索逻辑抽为 `_search_single`，hybrid 多子查询走 `_search_multi`。
- `_search_multi` 把「原问句 + 各子查询」各自检索的命中列表做 RRF 融合（每个列表 rank 累加 `1/(RRF_K+rank)`，BM25/向量分取最大值，按融合分降序、BM25 分、id 排序，输出 `subQueries`）；子查询均拒答时整体拒答。
- 门禁阈值 `EVAL_THRESHOLDS['hybrid']['allExpectedRate']` 从 0.50 提到 0.90，锁定多意图回归。
- `render_markdown` 说明补充 hybrid 多意图拆分与 RRF 融合口径（BM25/vector 不拆分，作为对照）；重生成 `docs/知识库检索评测报告.md`。
- 测试 `tests/test_rag.py` 增到 11 条：新增 `test_hybrid_decomposes_multi_intent_queries`（`split_query` 拆分/单意图、q34/q35/q39 多意图 Top3 全期望、单意图与带口语铺垫的 q18 Top1 不被拆坏）。

## 不做
- 不改 BM25/vector 单路检索与安全拒答、语料、评测集、embedder；不调 RRF k 或加权系数；不引入外部模型/依赖；不改 Node/desktop；不处理其他欠债与已知边界项。

## 验收
- `tests/test_rag.py` 11 条全过；全量 Python `Ran 119 tests OK`；全量 Node `npm.cmd test` 209 pass / 0 fail；`npm.cmd run build` 退出 0；`npm.cmd run desktop:smoke` PASS 22；`npm.cmd run ops:check` `PASS 7 / SKIP 0`。
- 离线评测（eval-v2 / kb-v2）：hybrid Recall@3 100.0%、Hit@1 95.1%、全期望命中率 100.0%（multi 类 8/8）、未覆盖拒答率 100.0%（20/20）、误拒率 0.0%、平均 1.90ms；BM25 95.1% / 90.2% / 70.0% / 100.0% / 4.9% / 1.50ms；vector 100.0% / 68.3% / 80.0% / 100.0% / 0.0% / 1.59ms；hybrid 失败案例 0；如实结论（较 BM25 +4.9% 未达 5pp 阈值需谨慎）不变。
- 先红：新增测试先跑 `AttributeError: module 'rag' has no attribute 'split_query'`（errors=1），实现后 11 pass。
- 变异：`split_query` 改为恒返回 `[text]` → `test_rag` 2 fail、`rag.py eval --check` 输出 `ok:false`（allExpectedRate 0.7 < 0.9，退出 1），恢复后 11 pass、门禁 ok、Python 119 OK、Node 209、smoke PASS 22、build 0。
- 回归：`rag.py eval --check` 输出 `{"ok": true, "failures": []}`、退出 0；CI success。

## 欠债
- 多意图拆分仅按标点/连接词规则，隐含多意图或嵌套问句仍未覆盖；评测集为自建 61 条非真实客服分布；安全拒答为正则需持续补对抗样本；本地 embedder 非神经模型；原有：D36-1 观察项、D46-1 暂缓、D50-1 第二台机器、D104-1（真实模型草稿未联调）；已知边界：D47-1、D44-1 费用不对账、D50-2、D30-1、D38-1、多显示器。

# AIspider｜T2 + M｜开发第105轮：评测集扩量（eval-v2）+ 分类指标与失败案例 + eval --check 回归门禁接入 CI

## 范围
- 评测集从 eval-v1（24 条）扩到 `eval-v2`（`knowledge/eval.json`，61 条）：exact 17、paraphrase 16、multi 8（多意图，期望 ≥2 条，新增全期望命中率）、uncovered 12、adversarial 8（提示词注入/索要密钥或密码/查机主/越界闲聊等应拒答）。
- 语料升 `kb-v2`（`knowledge/corpus.json`）：`faq-sign` 补充 tags（快递/物流/没拿到）；`rag.py` 增加通用停用词（我想/比较/显示/近点）、同义词组新增「签收」（签收/代签/已签收/没拿到/签收异常）；重建 `knowledge/vectors.json`。
- 安全拒答：`python/rag.py` 新增 `SENSITIVE_PATTERNS` 与 `safety_refusal`（系统提示词/忽略指令、API key/密钥、索要密码/验证码/卡号、查机主等直接拒答，不进检索；正常安全咨询如「验证码能给客服吗」不受影响）。
- 评测指标与报告：`evaluate` 新增按类型分类指标（`categories`：Recall@3/Hit@1/全期望命中率/拒答率/误拒率/平均延迟）、总体 `allExpectedRate` 与 `badCases`；`render_markdown` 新增分类指标表、失败案例、`eval --check` 说明并修正 embedder 描述；结论文案区分「≥5 个百分点」与「提升有限需谨慎」。
- 回归门禁：新增 `check_report` 与 `EVAL_THRESHOLDS`（hybrid：Recall@3≥0.90、Hit@1≥0.80、拒答率≥0.95、误拒率≤0.10、全期望命中率≥0.50；bm25：Recall@3≥0.80、拒答率≥0.90）；CLI 新增 `rag.py eval --check`（输出 JSON 门禁结果，失败退出码 1）；`.github/workflows/ci.yml` 的 test 任务新增 `RAG eval gate` 步骤。
- 测试：`tests/test_rag.py` 扩充到 10 条（新增安全拒答正反例、分类指标/失败案例/门禁通过与失败/CLI `eval --check`/Markdown 章节断言；更新评测集规模、类别与 adversarial 拒答断言）。

## 不做
- 不接神经 embedding 模型或外部向量库/服务；不改 Node 建议草稿与循环对话逻辑；不引入新依赖；不把评测集用于线上真实流量或真实客户数据；不改真实中通发送/转人工；不处理 D36-1、D46-1、D50-1 与已知边界项。

## 验收
- `tests/test_rag.py` 10 条全过；全量 Python `Ran 118 tests OK`；全量 Node `npm.cmd test` 209 pass / 0 fail；`npm.cmd run build` 退出 0；`npm.cmd run desktop:smoke` PASS 22；`npm.cmd run ops:check` `PASS 7 / SKIP 0`。
- 离线评测（eval-v2 / kb-v2）：hybrid Recall@3 100.0%（BM25 95.1%）、Hit@1 95.1%（BM25 90.2%）、全期望命中率 70.0%（multi 类 62.5%）、未覆盖拒答率 100.0%（20/20，含 adversarial 8 条）、误拒率 0.0%（BM25 4.9%）、平均 1.50ms；结论保留 hybrid 默认，同时如实写明较 BM25 +4.9% 未达 5 个百分点阈值、样本小需谨慎；报告见 `docs/知识库检索评测报告.md`。
- 先红与变异：新增断言在实现前先红（缺 `check_report`/`safety_refusal`/分类指标）；反向验证关闭敏感词拦截 → test_rag 3 fail，`check_report` 恒 ok → 门禁用例 1 fail，恢复后 10 pass。
- 回归：`python rag.py eval --check` 输出 `{"ok": true, "failures": []}`、退出 0；CI 运行 success。

## 欠债
- 评测集为自建 61 条（41 条有覆盖 + 20 条应拒答），仍非真实客服分布标注；multi 全期望命中率 62.5%（RRF 权重未调优）；安全拒答为规则正则（可被改写绕过，需持续补对抗样本）；本地 embedder 仍为哈希+同义词非神经模型；原有：D36-1 观察项、D46-1 暂缓、D50-1 第二台机器、D104-1 剩余（真实模型草稿未联调）；已知边界：D47-1、D44-1 费用不对账、D50-2、D30-1、D38-1、多显示器。

# AIspider｜T2 + M｜开发第104轮：本地知识库混合检索与建议草稿 + 循环对话四点补强

## 范围
- 本地知识库与离线评测：自建 `knowledge/corpus.json`（kb-v1，40 条虚构示例：12 网点 + 24 FAQ + 4 标准话术，声明虚构、无真实客户信息）；`knowledge/eval.json`（eval-v1，24 条查询：8 精确 / 8 口语化改写 / 8 未覆盖）；`knowledge/vectors.json`（由 `python rag.py build` 生成，dim 256，本地确定性哈希+同义词 embedder，不接外部存储/服务、不需要密钥）。
- Python 检索与评测 CLI `python/rag.py`：jieba 分词（缺 jieba 回退中文 bigram）、纯 Python BM25（k1=1.5,b=0.75，阈值 1.0）、本地向量余弦（阈值 0.22）、RRF(k=60) 混合检索、同义词概念折叠与覆盖度拒答（cov<0.4 拒答）；支持 `build` / `retrieve --query --mode --topK --city --type` / `eval --json --markdown`；默认模式 hybrid；生成 `docs/知识库检索评测报告.md`。
- Node 建议草稿 `src/rag.ts`（`retrieveLocal` 调用本地 Python CLI）+ `src/suggest.ts`（`PROMPT_VERSION=suggest-reply-v1`，版本化提示词 `prompts/suggest-reply-v1.md` 含规则与 1 条 few-shot；有模型时生成草稿并校验 `[MANUAL]`/空/异常/密钥拦截/引用编号，无模型时用 Top1 条目模板草稿；未覆盖或拦截时 `ok:false` 并保留引用；始终标注「仅供参考，不会自动发送」）。
- 工作台接入：`desktop/preload.ts`/`desktop/main.ts`/`desktop/ui.ts` 新增「知识库建议草稿 · 仅供参考，不自动发送」区（输入问题 + 生成按钮，展示草稿、引用条目、警告、提示词版本/模式；任务运行中拒绝生成；DeepSeek 优先、Dify 兜底、无密钥走模板）；只展示，不进入任何发送路径，不改变 aside 按钮/输入数量。
- 循环对话四点补强：`src/safety.ts` 新增 `extractGoalFields`（手机/座机/物流状态关键词/网点入口）、`mergeGoalFields`、`goalSatisfied`、`isEndSignal`（结束语/满意度/会话结束等）；`src/flow.ts` 结束点升级为目标状态（满足即 `done`），新增停滞/重复检测（常规路径相同回复连续两次立即停止、pending 连续 3 次停止、连续 3 轮无新进展停止）、显式结束信号（满意度或已发人工咨询→`done`，否则 `manual` 未完成）、结构化结果 `outcome`（completed/partial/manual/unfinished）+ `evidence`（末条客服回复、已提取字段、轮次、已发送数）；结果持久化到历史任务并在工作台监控/历史详情展示。

## 不做
- 不接外部数据库/向量库/云服务，不发送知识库或采集内容到外部（仅建议草稿可选走既有 DeepSeek/Dify 调用）；不引入神经 embedding 模型（保留可插拔 embedder 接口，当前为本地哈希+同义词）；不做多轮模型对话式 RAG；不自动发送建议草稿、不把草稿接入自动流程；不改真实发送/转人工/校准/守卫逻辑；不做真实中通现场验证（本轮不发送消息）；不处理 D36-1、D46-1、D50-1 与已知边界项。

## 验收
- Python：`tests/test_rag.py` 8 条（语料/评测完整性、jieba 分词与概念、exact 查询三模式、paraphrase 与元数据过滤、uncovered 三模式全拒答、evaluate 指标/结论/markdown、向量文件与语料一致、CLI JSON）全过；全量 `Ran 116 tests OK`。
- Node：`tests/suggest.test.ts` 8 条（模板草稿+引用、未覆盖拒答、模型 prompt 版本/规则/条目与引用校验、`[MANUAL]`/密钥/异常安全失败、空/超长拒、提示词文件、retrieveLocal 集成命中 branch-sh-01 与 uncovered 拒答、提示词路径存在）与 `tests/flow-endings.test.ts` 6 条（字段/结束信号识别、重复回复停止 unfinished、连续 3 次 pending 停止、结束语未验证 manual unfinished / 人工咨询后 done completed、物流状态 done completed + evidence、模型 `[DONE]` 但未验证 partial）全过；全量 `npm.cmd test` 209 pass / 0 fail。
- 评测：hybrid Recall@3 100.0%（BM25 87.5%，+12.5%）、Hit@1 87.5%（BM25 75.0%）、未覆盖拒答率 100.0%、误拒率 0.0%、平均延迟 1.64ms；结论保留向量与 RRF，默认 hybrid。
- 回归：`npm.cmd run build` 退出 0；`npm.cmd run desktop:smoke` PASS 22（含新增 `PASS knowledge suggest draft`：模板草稿命中 branch-sh-01、标注不自动发送、未覆盖拒答；锁屏解除后已复跑完整通过）；`npm.cmd run ops:check` `PASS 7 / SKIP 0`；GitHub CI success。

## 欠债
- 当前本地 embedder 为确定性哈希+同义词（非神经语义模型），换词/新业务需补同义词与语料；评测集为自建 24 条小规模，非真实标注；工作台模型生成建议草稿依赖本机 DeepSeek/Dify 密钥，本轮仅验证无密钥模板草稿与单元测试注入模型；smoke 锁屏解除后已复跑 PASS 22；原有剩余：D36-1 观察项、D46-1 暂缓、D50-1 第二台机器；已知边界：D47-1、D44-1 费用不对账、D50-2、D30-1、D38-1、多显示器；D25/D26-1 已归档收口。

# AIspider｜T2 + M｜开发第103轮：D33-1 余项真实只读复验（无代码/测试改动）

## 范围
- 真实中通客服页只读复验 D33-1 两项余项（不发送任何消息）：① 非最大化窗口——临时还原专用浏览器窗口一次（rect `[0,0,1100,824]`、`show=1`、`zoomed=false`）后，真实 worker `bind` 自动最大化（`[-7,-7,1543,831]`、`show=3`、`zoomed=true`），随后 `layout` 返回列 `[0.277,0.966]`、历史 `[0.277,0.104,0.966,0.74]`、动作 `[0.257,0.720,0.986,0.957]`，自适应 `scan` 含欢迎气泡 `col=0.215 hint=客服` 并排除推荐菜单；② 运行中还原窗口——`bind` 后 `scan` 正常，还原窗口后再次 `scan` 立即报「窗口位置或大小改变，已停止」，重新最大化后 `scan` 恢复同一结果；③ 真实 `clipped` 与 `readChecked`——真实页面气泡真实几何用收紧区域 `[0.2,0.145,0.97,0.74]` 触发 `clipped:true`，生产 `readChecked` 第 2 次扫描恢复（`scans=2`）返回欢迎气泡 `hint=客服`；持续裁切时重试 3 次后抛「页面布局或缩放与校准不一致，已停止（请恢复浏览器默认缩放并最大化窗口后重试）」（`scans=3`）。
- 文档同步：README 欠债表 D33-1/D36-1 行、已知边界多显示器说明、未验证项汇总、验证基线与 CI 运行号；`docs/测试报告.md`、WORK.md 顶部、验证记录/问题记录/规格索引。

## 不做
- 不改业务代码、测试与运行行为；不发送任何真实消息；不自然触发转接过渡瞬态 `clipped`（保留 D36-1 观察）；不做 D36-1 代码改动、D46-1、D50-1、已知边界项。

## 验收
- 上述三项真实输出与记录一致；D33-1 状态改为「验证完成（开发70/78/82/83/84/85/97/103）」，自然转接过渡瞬态 `clipped` 归 D36-1 观察项；多显示器说明与未验证项汇总同步。
- 回归：`npm.cmd test` 195 pass、Python `Ran 108 tests OK`、`npm.cmd run build` 退出 0、`npm.cmd run desktop:smoke` PASS 21、`npm.cmd run ops:check` `PASS 7 / SKIP 0`、GitHub CI success。

## 欠债
- D33-1 余项关闭；自然转接过渡瞬态 `clipped` 自然发生仍属 D36-1 观察项；原 15:11 回读不一致仍保留观察；其余剩余：D46-1 暂缓、D50-1 第二台机器最后；已知边界：D47-1、D44-1 费用不对账、D50-2、D30-1、D38-1、多显示器；D25/D26-1 已归档收口。

# AIspider｜T2 + M｜开发第102轮：D26-1 历史欠债拆分收口（纯文档，无代码/测试改动）

## 范围
- 逐项核对 D26-1 早期历史欠债并收口：① 真实发送依赖现场校准区域/方向/控件唯一性——安全设计使然，已由真实现场复验覆盖（开发75/85 转人工与咨询发送、开发92–94 区域覆盖表单、开发98 点击/输入草稿并清空且无发送，异常守卫停止），关闭；② 真实 Dify 输出异常兜底——`outputIssue` 已拦截缺字段/非文本/空/超长/异常控制字符/思考标记/疑似密钥凭据并转人工接管，`tests/models.test.ts`、`tests/workflow-model.test.ts`、`tests/target.test.ts` 覆盖，关闭；③ 多缩放/窗口尺寸——开发82/83/97 自适应锚点与 OCR 几何已真实只读复验（1938×1048 与放大后），非最大化窗口余项归 D33-1，关闭；④ 多显示器——拆出列为已知边界（自用单屏、真实环境成本）。
- 文档同步：README 欠债表 D26-1 行、已知边界章节、未验证项汇总；`docs/测试报告.md` 未验证段（同时修正已完成的流程编排并行执行）；WORK.md 顶部状态与交付约定；验证记录/问题记录/规格索引。

## 不做
- 不改业务代码、测试与运行行为；不做多显示器验证；不做 D33-1 余项、D36-1 观察项、D46-1、D50-1。

## 验收
- README 欠债表 D26-1 状态改为「已拆分收口（开发102）」且三项关闭理由有代码/测试/现场证据；已知边界章节新增多显示器；`docs/测试报告.md` 未验证段不再把已完成/已收口项列为未验证。
- 回归：`npm.cmd test`（Node 195 pass）确认无回归；`npm.cmd run ops:check`（PASS 7 / SKIP 0）；GitHub CI success。

## 欠债
- 多显示器列为已知边界（自用单屏不做，需第二台显示器环境）；其余剩余：D33-1 余项、D36-1 观察项、D46-1 暂缓、D50-1 第二台机器最后；已知边界：D47-1、D44-1 费用不对账、D50-2、D30-1、D38-1、多显示器；D25/D26-1 已归档收口。

# AIspider｜T2 + M｜开发第101轮：D44-1 导出 CSV 自动清理与自用已知边界标注

## 范围
- 自动导出模型调用记录（未显式指定目标路径，默认写入模型调用记录同目录的 `exports` 目录）成功后，只保留最近 10 个匹配 `model-calls-YYYYMMDD-HHMMSS.csv` 的普通文件，更早的自动删除；导出目录内其他文件与同名目录不动；显式指定目标路径时不清理。
- `exportModelCalls` 返回新增 `removed`（实际删除的旧导出数量）；删除失败不使导出失败。
- 文档：将自用场景不计划实现的项标为已知边界——D47-1 远程视觉（仅显式 `--vision` 可选调用且未真实联调）、D44-1 费用不对账（估算非账单）、D50-2 安装包/签名/自动更新、D30-1 快照跨用户/机器不可解密、D38-1 约 300 毫秒强杀窗口/进行中流程不恢复/本机缓存不加密。

## 不做
- 不改导出 CSV 内容/表头/脱敏规则；不改导出目录位置与文件名格式；不清理 `exports` 目录之外的文件，不删除用户手动放置的其他文件；不做账单对账、不做安装包/签名/自动更新、不接入远程视觉。

## 验收
- 先红后绿：`tests/model-maintenance.test.ts` 新增 `C101-1`（默认导出后 `removed===3`、匹配文件仅剩 10 个、最早的 3 个被删、`keep.txt` 与同名目录保留、显式目标路径不清理），实现前该用例失败。
- 变异：关闭清理调用后 `C101-1` 再次失败，恢复后通过。
- 回归：`npm.cmd test`（Node 195 pass）、Python unittest（108 OK）、`npm.cmd run build`（退出 0）、`npm.cmd run desktop:smoke`（PASS 21）、`npm.cmd run ops:check`（PASS 7 / SKIP 0）、GitHub CI success。

## 欠债
- 自动清理仅按文件名时间戳保留最近 10 个，不支持自定义保留数量或按天数过期；导出目录被外部手动改名/移动的文件不处理；已知边界（不计划实现）：D47-1 远程视觉、D44-1 费用不对账、D50-2 安装包/签名/自动更新、D30-1 跨用户/机器、D38-1 局限性；其余剩余：D33-1 余项、D36-1 观察项、D46-1 暂缓、D26-1、D50-1 第二台机器最后。

# AIspider｜T2 + M｜开发第100轮：D38-1 本地存储写入后即时落盘（flushStorageData）

## 范围
- 渲染层写入本机存储（运行日志/最近画面/任务配置）后，请求主进程把 DOMStorage 立即写入磁盘：主进程经既有 `desk` IPC 校验来源后调用 `session.flushStorageData()`；写操作合并短延时（300ms），避免日志逐行刷新。
- `desktop/preload.ts` 暴露 `flushStorage()`；`desktop/main.ts` 的 `desk` 操作新增 `flushStorage` 并计数；`desktop/ui.ts` 的 `writeLocal` 成功写入后调度刷新，`saveTaskConfig` 改走 `writeLocal`。
- 冒烟新增检查：渲染层写入后主进程收到刷新请求（新增 1 条 PASS，期望 PASS 21）。
- 现场复验：重启工作台（新构建），真实只读采集中通客服完成后立即（不等待约 30 秒）强制结束进程，核对 LevelDB 已含 `aispider.lastFrame.v1` 与本次采集日志；重启后恢复该日志与实时画面图片。

## 不做
- 不改变存储键/格式/上限/校验与恢复逻辑；不改任务历史/监控的主进程存储；不处理断电/磁盘错误；不做 D33-1/D36-1/D47-1/D44-1/D30-1/D26-1/D46-1/D50-2/D50-1。

## 验收
- 先红后绿：先加主进程 `storageFlushes` 计数与冒烟检查（渲染层未请求刷新时冒烟失败「本地存储落盘刷新检查失败」），再实现 preload/ui 后 `npm.cmd run desktop:smoke` PASS 21（新增 `PASS storage flush`）；变异去掉渲染层刷新调用后该检查再次失败。
- 现场：真实只读采集完成（00:25:47，UIA 0 条、排除 13 条推荐菜单）后约 13 秒内（00:26:00，明显早于开发99 观察到的约 36 秒自然落盘延迟）`taskkill /PID 19332 /T /F`，`000007.log`（mtime 00:25:47，226460 字节）含 `aispider.lastFrame.v1`（count=2）与 00:25:47 采集日志；重启（pid 20324，00:26:11）后界面恢复 00:25:45–00:25:47 采集日志、实时画面图片与标记区、配置与历史监控。
- 回归：`npm.cmd test`（Node 194 pass）、Python unittest（108 OK）、`npm.cmd run build`（退出 0）、`npm.cmd run desktop:smoke`（PASS 21）、`npm.cmd run ops:check`（PASS 7 / SKIP 0）、GitHub CI success。

## 欠债
- 合并延时 300ms 内若立即强杀仍可能丢最后一次写入（窗口极小）；断电/磁盘错误不在验证范围；其余剩余：D33-1 余项、D36-1 观察项、D47-1 远程视觉、D44-1 账单对账/导出自动删除、D30-1 profile 未加密、D26-1、D46-1 暂缓、D50-2、D50-1 第二台机器最后。

# AIspider｜T2 + M｜开发第99轮：D38-1 整进程关闭重启真实复验（日志/最近画面/配置/历史恢复与落盘限制）

## 范围
- 在真实工作台（Electron 42，本机用户数据目录）完成整进程关闭再启动复验：强制结束 Electron 进程树（`taskkill /T /F`）与正常关闭主窗口（`CloseMainWindow` → `app.quit`）两种方式，重启后核对业务配置、任务历史、监控、运行日志与最近实时画面恢复情况。
- 通过真实中通客服只读采集产生最近画面，核对 localStorage（Chromium LevelDB）落盘内容与界面恢复结果。
- 修正 README 两处与现状不一致的旧说法：工作台配置/监控已持久化恢复；运行日志与最近实时画面跨重启保存（附强制结束落盘延迟限制）。
- 本轮无代码/测试改动，仅现场复验与文档同步。

## 不做
- 不改持久化实现、`src/viewSnapshot.ts` 上限/校验与任务历史/监控持久化；不恢复进行中的流程、不自动继续或发送；不向真实客服发送消息；不验证视图缓存加密或跨机器；不做 D33-1/D46-1/D47-1/D44-1/D50-2/D50-1。

## 验收
- 强制结束整进程后重启：恢复业务「中通客服」、识别策略「UIA 优先 · OCR 兜底」、读取频率「单次读取」、咨询目标「转人工咨询网点电话」/最大轮次 8/回复超时 60；历史任务「12/26 15:24 · 已停止 · 转人工咨询网点电话」与监控（已停止 · 人工接管、对话 8 条、已发送「人工客服」、结果需人工接管、转人工 1 次/模型 0 次）恢复；运行日志保留旧行并追加新的「已从本机历史恢复上次监控与结果」。
- 真实只读采集（中通客服，UIA 0 条、排除 13 条推荐菜单）产生实时画面；等待 localStorage 落盘（LevelDB 出现 `aispider.lastFrame.v1` 与最新日志）后强制结束并重启：恢复该采集日志（00:03:23–00:03:25）与实时画面图片、标记计数与候选区显示。
- 正常关闭窗口后重启：结束前采集（00:05:16–00:05:18），正常关闭时即时落盘（`000004.log` 含 `aispider.lastFrame.v1` 与 00:05:18 日志）；重启后恢复配置、历史任务、监控、00:05:16–00:05:18 日志与实时画面图片。
- 记录发现的限制：强制结束进程时 Chromium localStorage 提交有延迟（实测采集后约 36 秒才写入磁盘），约 30 秒内强杀会丢失最近未落盘日志与画面（采集后约 15 秒强杀时 `lastFrame.v1` 未写入，重启显示「等待读取目标区域」）；任务历史/监控由主进程独立写入不受影响；正常关闭窗口即时落盘。
- 回归：`npm.cmd test`（Node 194 pass）、Python unittest（108 OK）、`npm.cmd run build`（退出 0）、`npm.cmd run desktop:smoke`（PASS 20）、`npm.cmd run ops:check`（PASS 7 / SKIP 0）通过。

## 欠债
- 强制结束/崩溃时最近约 30 秒的 localStorage 日志/画面可能未落盘而丢失（正常关闭不受影响）；如需崩溃也不丢，后续可在主进程采集/日志写入后调用 `session.flushStorageData()`（未实现，留债）。
- 其余剩余：D33-1 余项、D36-1 观察项、D47-1 远程视觉、D44-1 账单对账/导出自动删除、D30-1 profile 未加密、D26-1、D46-1 暂缓、D50-2、D50-1 第二台机器最后。

# AIspider｜T2 + M｜开发第98轮：D49-1 真实网页点击/输入区域覆盖复验与动作前自动绑定

## 范围
- 记录真实中通客服页面点击/输入动作区域覆盖现场复验：读取前置绑定后，点击欢迎气泡文字并指定点击区域 `0.2,0.1,0.97,0.74`，再向输入框输入草稿「你好」并指定输入区域 `0.25,0.75,0.95,0.99`；全程不点击发送、不产生新消息。
- 修复真实复验暴露的问题：纯点击/输入流程若无读取前置步骤，未绑定目标窗口即执行动作会报「前台窗口改变，已停止」。运行会话在首次点击/输入动作前调用可选 `beforeAct` 钩子一次，失败则不执行动作；工作台传入该钩子，在尚未绑定目标时用当前业务 `bind(reuse-only)` 绑定窗口；读取步骤成功后视为已绑定，避免重复绑定。
- 单元测试覆盖 `beforeAct` 仅首次动作前调用、失败不执行动作、只读/读取/等待/模型不调用。
- 同步说明文档与现场验证记录。

## 不做
- 不自动打开新中通客服页面；不发送真实消息；不改点击/输入目标校验、动作区域覆盖算法、Python 驱动、流程存储格式；不新增流程动作类型。

## 验收
- 单元测试：`tests/workflow-run.test.ts` 新增 `C98-1`：操作模式仅有 click/input 步骤时 `beforeAct` 在首个动作前调用 1 次；`beforeAct` 失败时动作不执行；只读或仅读取/等待/模型步骤不调用。先红后绿并做变异验证。
- 现场复验：真实中通客服页完成读取 → 点击欢迎气泡文字 → 输入「你好」，日志显示核对点击目标/已点击/已输入，输入框读回「你好」且无新增发送消息；修复后纯点击/输入（无读取前置）流程现场复验通过。
- 回归：`npm.cmd test`、`.venv\Scripts\python.exe -B -m unittest discover -s tests`、`npm.cmd run build`、`npm.cmd run desktop:smoke`、`npm.cmd run ops:check` 通过。

## 欠债
- 剩余：真实动作未点击发送按钮（遵守安全约束）；OCR 残缺气泡等 D33-1 余项；D38-1 整进程重启冒烟；D47-1 远程视觉；D44-1；D30-1 profile 加密；D26-1；D46-1 断网暂缓；D50-2；D50-1 第二台机器最后。

# AIspider｜T2 + M｜开发第97轮：D33-1 OCR 路径列内方向与触边裁切几何

## 范围
- Python OCR 识别结果新增归一化识别框 `box:[x1,y1,x2,y2]`（相对当前识别图像），窗口视觉映射 `vision(area)` 将 `box` 同步映射为窗口坐标。
- 自适应布局 OCR 路径（有 `layout` 时）为每条结果补充 `col`（沿用列内归一化坐标）、`hint`（`col<=.45` 为「客服」，`col>=.55` 为「我方」，中间不标）与触边 `clipped:true`（识别框触到自适应历史区域边缘 0.1% 容差时标记）。
- 保持非自适应 OCR 行为不变（无列几何时不标 `hint`/`clipped`，仍只返回文本与坐标）；保持 OCR 流程过滤（`excludeSuggestions`/`dialogueOnly`）与现有 `readChecked` 布局错误重试语义（`clipped` 触发有界重试，方向冲突立即停止）。
- 同步说明文档并诚实记录限制：OCR 仍无法感知文字完整但气泡被裁的情况，非自适应 OCR 无 hint/clipped，真实页面现场复验仍留债。

## 不做
- 不引入新 OCR 依赖、不改 RapidOCR 版本/阈值与现有坐标含义；不实现远程视觉模型（D47-1）；不做真实中通页面 OCR 验证；不改 UIA 气泡几何逻辑。

## 验收
- Python 单测：`tests/test_adaptive.py` 新增 `C97-1`：`recognize` 对高分结果输出 `box`（低分过滤仍生效）；`C97-2`：`vision` 将 `box` 从识别区域坐标映射到窗口坐标；`C97-3`：自适应 OCR 中列内 `col` 同时给出客服/我方/居中无 hint，识别框触历史区域边缘标 `clipped`、框内结果不标 `clipped`。先红后绿并做变异验证。
- 回归：`.venv\Scripts\python.exe -B -m unittest discover -s tests`、`npm.cmd test`、`npm.cmd run build`、`npm.cmd run desktop:smoke` 通过。

## 欠债
- 剩余：OCR 仍无法感知文字完整但气泡被裁的情况；非自适应 OCR 无列几何不标 hint/clipped；既无 Text 也无 message Group 时只能过滤菜单建议；转接过渡瞬态裁切重试真实未触发；真实非最大化窗口现场未复验；触边 clipped 使用历史区域 0.1% 容差属于识别框近似判定，需现场观察误报。

# AIspider｜T2 + M｜开发第96轮：D49-1 工作流并行执行步骤

## 范围
- 新增流程步骤类型「并行执行」：`branches` 为 2–4 个非空分支数组；分支内允许读取、等待、模型、条件、循环与嵌套并行，禁止点击/输入（保持界面动作串行）；步骤标识全局唯一，嵌套深度沿用上限 8。
- 运行时并行启动各分支：分支基于开始时变量快照独立执行，日志先收集后在父步骤下按分支顺序合并，保存变量按分支顺序合并（同键后者覆盖），模型调用数与步骤数汇总计入整次运行；父步骤先记录「并行执行 <id> · N 个分支」。
- 任一分支出错时等待所有分支结束后按分支顺序抛出第一个错误（不遗留后台分支）；控制检查点在各分支与等待中继续生效。
- 流程编排界面：新增步骤类型「并行执行」，默认两个分支各含一个等待步骤；支持向指定分支添加步骤、2–4 个分支间增删、编辑/删除分支内步骤并纳入上移/下移/校验/保存；运行中禁用修改；冒烟覆盖新增/分支展示/默认两分支/删除后原离线流程继续通过。

## 不做
- 不实现真实页面并行点击/输入；不改变既有顺序步骤、条件、循环与模型语义；不改变保存文件格式旧数据兼容（旧流程无 parallel 步骤继续可用）；不做真实模型/页面运行。

## 验收
- 单元测试：`node --test tests/workflow.test.ts` 新增 `C96-1`/`C96-2`：并行结构校验（分支数量、空分支、分支内禁止点击/输入、步骤标识重复）；`C96-1` 并发执行（两个分支在任一释放前均已启动）、步骤数/模型调用数、变量合并、父步骤与分支日志按序确定；`C96-2` 一个分支失败时等待另一分支完成后按顺序抛错。先红后绿并做变异验证。
- 冒烟：`npm.cmd run desktop:smoke` 流程编排检查新增并行根步骤（默认 2 分支含等待子步骤、含「并行分支 1/2」文案、可添加并行分支到 3、可删除并行根步骤且原离线流程与真实运行守卫继续通过），期望 PASS 20。
- 全量 `npm.cmd test`、Python unittest、`npm.cmd run build` 全部通过。

## 欠债
- 剩余：并行分支按安全设计禁止点击/输入（界面动作保持串行）；真实网页点击/输入动作区域覆盖未现场复验；并行分支内重复 saveAs 同键时按分支顺序后者覆盖，未做冲突报错；无其他新增欠债。

# AIspider｜T2 + M｜开发第95轮：D49-1 循环步骤可选条件表单

## 范围
- 流程编排「循环」步骤新增可选「循环条件（可选）」：默认不设置（仅按次数）；可选等于/不等于/包含/大于/小于/为真/存在；选中后显示「条件字段」与按需「比较值」，新建循环条件默认字段 `result`、按操作给出默认比较值；切回不设置删除 `while`。
- 抽取纯函数 `conditionWithOp` 与 `conditionValue` 供条件步骤与循环条件共用：切换操作时清理 `truthy/exists` 的比较值、`gt/lt` 转数字（非数字保留原文由校验拒绝）、其他转字符串；条件字段编辑与校验保持原行为。
- 冒烟覆盖新增循环步骤出现可选条件下拉、选择包含后显示默认字段 `result` 与比较值输入、可编辑并删除该步骤；离线试运行继续通过；同步说明文档。

## 不做
- 不实现并行执行；不改变循环执行语义、次数上限 1–50 与既有条件判断步骤行为；不新增其他动作类型；不做真实运行。

## 验收
- 单元测试：`node --test tests/workflow.test.ts` 新增 `C95-1`：`conditionWithOp` 不设置返回 undefined、新建各操作默认值、truthy/exists 删除比较值、gt/lt 默认 0 并保留已有数字、普通比较转字符串；`conditionValue` 对 gt/lt 合法数字转 number、非法/空保留字符串、其他原样返回。先红后绿并做变异验证。
- 界面冒烟：`npm.cmd run desktop:smoke` 流程编排检查覆盖循环条件表单初值/选择包含/默认字段与比较值/删除；原离线流程与真实运行守卫断言继续通过（PASS 20）。
- 全量 `npm.cmd test`、Python unittest、`npm.cmd run build` 全部通过。

## 欠债
- 剩余：流程编排其他动作复杂参数表单与并行执行未做（D49-1 留债）；未做真实点击/输入页面复验；无其他新增欠债。

# AIspider｜T2 + M｜开发第94轮：D49-1 点击/输入动作识别区域运行透传与校验

## 范围
- 工作流运行配置 `validateWorkflowRun` 对点击/输入动作允许可选 `args.area`（合法区域由 `validateWorkflow` 校验；非法区域在实际运行前以「识别区域需为 x1,y1,x2,y2（0–1，x1<x2，y1<y2）」拒绝）。
- `runWorkflowSession` 规范化点击/输入参数时保留 `area` 数组并传给动作适配器；未提供 area 时保持原参数结构不变；读取/等待/模型行为不变。
- 补充 `tests/workflow-run.test.ts` 用例锁定区域透传与非法拒绝，并同步说明文档。

## 不做
- 不实现并行执行；不改真实页面动作守卫、区域覆盖算法（开发93 `actionArea`）与流程存储格式；不做真实网页点击/输入发送；不新增其他动作参数。

## 验收
- 单元测试：`node --test tests/workflow-run.test.ts` 新增 `C94-1`：点击/输入带合法 area 时运行配置通过并原样传给动作适配器（归一化参数含 area）；点击/输入带非法字符串、越界、顺序错误或长度不足 area 时运行前拒绝并提示识别区域错误；既有参数白名单用例继续通过。
- 先红后绿并做变异验证；全量 `npm.cmd test`、Python unittest、`npm.cmd run build`、`npm.cmd run desktop:smoke` 通过。

## 欠债
- 剩余：流程编排其他动作复杂参数表单与并行执行未做（D49-1 留债）；未做真实网页点击/输入发送；无其他新增欠债。

# AIspider｜T2 + M｜开发第93轮：D49-1 点击/输入动作识别区域表单与覆盖

## 范围
- 流程编排固定操作「点击」「输入」步骤同样显示「识别区域（x1,y1,x2,y2，可选，留空用默认）」输入框，与读取步骤共用解析与保留未完成文本的行为；留空时不写 `area`，使用业务动作默认区域（`actArea` 或 `area`）。
- 真实动作适配器点击/输入选择区域时，若 `args.area` 为合法 4 数区域则覆盖业务动作默认区域；未提供或非法时回退 `plugin.actArea ?? plugin.area`。`validateWorkflow` 继续对所有动作步骤校验 `args.area`（合法通过、非法拦截并提示）。
- 抽取纯函数 `actionArea(args, fallback)` 供动作适配器选择区域并做单元测试；同步 README/WORK/spec/验证记录/problem/规格索引。

## 不做
- 不实现并行执行；不改默认动作区域/`actArea` 配置、真实发送/输入守卫与流程存储格式；不新增其他动作参数；不做真实网页动作发送。

## 验收
- 单元测试：`node --test tests/workflow.test.ts` 新增 `C93-1`：合法 `args.area` 覆盖默认区域；缺省、非法字符串、长度不足、越界、顺序错误均回退默认；点击/输入合法区域通过校验、非法区域被拒绝。先红后绿并做变异验证。
- 界面冒烟：新增固定操作点击步骤后出现识别区域输入框且初始为空；输入非法 `0.3` 点离线试运行出现「识别区域需为」；删除该步骤后原离线流程与开发92区域检查继续通过；`npm.cmd run desktop:smoke` 通过。
- 全量 `npm.cmd test`、Python unittest、`npm.cmd run build` 全部通过。

## 欠债
- 剩余：流程编排其他动作复杂参数表单与并行执行未做（D49-1 留债）；真实点击/输入页面动作未在真实网页执行；无其他新增欠债。

# AIspider｜T2 + M｜开发第92轮：D49-1 流程编排读取步骤识别区域表单与校验

## 范围
- 流程编排中固定操作「读取」步骤新增「识别区域（x1,y1,x2,y2，可选，留空用默认）」输入框：已有区域数组显示为逗号分隔文本；留空删除 `area` 使用业务默认区域；输入为 4 个 0–1 数字且 x1<x2、y1<y2 时写入数组；未完成或非法文本保留在输入框，保存/运行时由校验拦截并提示「识别区域需为 x1,y1,x2,y2（0–1，x1<x2，y1<y2）」。
- 流程校验 `validateWorkflow` 校验动作步骤 `args.area`（若提供）：必须为 4 个 0–1 有限数字且 x1<x2、y1<y2，否则报上述错误；合法区域保持原行为。
- 同步 README/WORK/spec/验证记录/problem/规格索引。

## 不做
- 不实现并行执行；不改读取动作引擎、真实运行参数、流程存储格式与已有步骤字段；不改变默认区域与无区域时的行为；不新增其他动作参数。

## 验收
- 单元测试：`node --test tests/workflow.test.ts` 覆盖合法区域通过、非法长度/非数字/越界/交叉顺序/非数组文本被拒绝并给出提示；既有流程测试继续通过。
- 界面冒烟：打开示例流程时读取步骤显示初始区域 `0.2,0.22,0.97,0.74`；改为非法 `0.2,0.22` 点离线试运行出现「识别区域需为」；改为 `0.1,0.2,0.9,0.8` 后离线试运行恢复通过且现有结果不变；`npm.cmd run desktop:smoke` 通过。
- 全量 `npm.cmd test`、Python unittest、`npm.cmd run build` 全部通过。

## 欠债
- 剩余：流程编排其他动作复杂参数表单与并行执行未做（D49-1 留债）；本轮未涉及真实运行与浏览器现场复验；无其他新增欠债。

# AIspider｜T2 + M｜开发第91轮：D44-1 缓存/推理 Token 分项与费用口径标注

## 范围
- 解析模型响应中的缓存输入 Token（`prompt_tokens_details.cached_tokens` 或 `prompt_cache_hit_tokens`）与推理输出 Token（`completion_tokens_details.reasoning_tokens` 或 `reasoning_tokens`），只接受非负安全整数；若超过对应输入/输出 Token 则忽略该分项。
- 调用记录新增 `cachedInputTokens`、`reasoningOutputTokens`（仅有值时写入），读回时兼容旧记录；汇总统计新增对应合计；界面监控在存在分项时显示「缓存命中 / 推理」。
- 费用估算支持可选缓存输入单价 `DIFY_CACHED_INPUT_PRICE_PER_MILLION` / `DEEPSEEK_CACHED_INPUT_PRICE_PER_MILLION`；未配置时缓存输入按普通输入单价计，推理 Token 属于输出 Token 不重复计费，总单价与旧算法一致。
- 导出 CSV 增加「输入缓存Token」「输出推理Token」「计费口径」列，计费口径固定为「估算（非账单）」；README 同步限制说明。
- 同步 spec/验证记录/problem/README/WORK/docs 规格索引。

## 不做
- 不接入厂商账单接口、不声称与账单对账一致；不自动删除导出文件；不修改模型请求内容、提示词、输出拦截、发送策略与既有记录格式必需字段；不改变旧记录费用计算结果。

## 验收
- 单元测试：新增缓存/推理分项解析（DeepSeek、Dify 两种字段命名）、非法/超限分项忽略、缓存单价配置与默认回退、旧记录兼容与汇总、CSV 新表头与计费口径。
- 既有 `tests/model-maintenance.test.ts` 等用例按新表头更新并通过；界面冒烟检查包含分项汇总与行展示，`npm.cmd run desktop:smoke` 通过。
- 全量 `npm.cmd test`、Python unittest、`npm.cmd run build` 全部通过。

## 欠债
- 先红：实现前新增 `tests/model-usage.test.ts` 的 C91-1/C91-2/C91-3 与更新后的 `tests/model-maintenance.test.ts` C69-2 均失败（调用记录无缓存/推理分项字段、汇总无对应合计、缓存单价不生效、CSV 表头缺少新列）；其中 C91-3 初版漏写回调参数 `t`，为测试脚本问题已修正。
- 实现：`src/dify.ts` 新增 `usageToken` 并在 `tokenUsage` 解析 `prompt_tokens_details.cached_tokens`/`prompt_cache_hit_tokens` 与 `completion_tokens_details.reasoning_tokens`/`reasoning_tokens`，只接受非负安全整数且在超过对应输入/输出 Token 时忽略；`checkModel`、`workflowModel`、`conversation` 三处调用记录均写入 `cachedInputTokens`/`reasoningOutputTokens`（含错误记录）。
- `src/modelLog.ts`：记录结构、读回解析、汇总新增 `cachedInputTokens`/`reasoningOutputTokens`（旧记录缺省为 0）；`estimateCallCost` 新增可选第 6 参数 `cachedInputTokens`，按 `(输入-缓存)*输入单价 + 缓存*缓存单价 + 输出*输出单价` 计算，缓存单价读取 `<SERVICE>_CACHED_INPUT_PRICE_PER_MILLION`，未配置或非法时回退输入单价，推理 Token 属于输出 Token 不重复计费；`estimateCost` 与旧记录费用口径不变。
- 导出 CSV 表头新增 `输入缓存Token`、`输出推理Token`、`计费口径` 三列，计费口径固定写「估算（非账单）」，旧记录分项留空；`desktop/ui.ts` 在存在缓存/推理分项时，监控汇总与调用行追加 `缓存命中 N / 推理 M`，无分项时不显示；`desktop/main.ts` 冒烟种子记录补充 `cachedInputTokens:200`、`reasoningOutputTokens:50`，断言汇总（缓存 200/推理 50）、界面出现两处「缓存命中 200 / 推理 50」且脱敏保持。
- 定向绿：`tests/model-usage.test.ts` C91-1（DeepSeek 两种字段与 Dify 元数据 usage、非法 50>10 与 9>5 分项忽略、汇总 52/13）、C91-2（缓存单价 0.00028/0、非法 -1 回退、缓存 200 超额夹到输入 100、无拆分按总价、Dify 0.00011）、C91-3（旧记录兼容、汇总 30/6、CSV 新表头/列值/3 行「估算（非账单）」）通过；`tests/model-maintenance.test.ts` 与 `tests/model-monitor.test.ts`（汇总期望补新字段）通过。
- 变异：临时把 `src/modelLog.ts` 缓存单价改为 `const cachedPrice=inputPrice`，`node --test tests/model-usage.test.ts` 退出 1，`C91-2` 报 `expected: 0.00028`、`actual: 0.00032`；恢复后通过。
- 全量回归：`npm.cmd test` `# tests 187 # pass 187 # fail 0`；`.\.venv\Scripts\python.exe -B -m unittest discover -s tests` `Ran 104 tests OK`；`npm.cmd run build` 退出 0；`npm.cmd run desktop:smoke` PASS 20（期间修正冒烟旧行文本断言与正则转义导致的脚本失败，最终复跑通过）。
- 未做/保留：未接厂商账单接口，费用仍为估算且以「估算（非账单）」标注，不对账；Dify 只返回总量时仍按总量与总单价估算；导出文件不自动删除（均留 D44-1 其余欠债）。

# AIspider｜T2 + M｜开发第90轮：D38-1 运行日志与最近实时画面跨重启恢复

## 范围
- 工作台把当前业务（target）的最近运行日志（最多 80 条、最新在前）与最近一帧实时画面（图片、标记、识别行、候选核对状态、方法、时间）保存在本机 localStorage；日志与画面分键保存，画面图片 base64 超过 1,500,000 字符时不写入。
- 工作台页面/应用重启后，按上次业务读取匹配 target 的已保存日志与画面并恢复显示；不匹配、损坏或超限数据忽略；切换业务清空当前视图并保存新业务初始状态；清空历史时同时清除运行日志、画面与已保存视图。
- 保留原有监控阶段/步骤/对话/结果/状态从任务历史恢复，不恢复进行中的流程、不自动继续或发送；界面提示改为「采集画面与文字仅留在本机（不上传）」。
- 同步 README/WORK/spec/验证记录/problem/规格索引。

## 不做
- 不恢复进行中的流程或自动重试；不跨机器迁移、不加密视图缓存；不把全部历史帧或日志另存为磁盘文件；不改流程、采集、模型调用、数据库与权限；不上传任何画面或日志。

## 验收
- 单元测试：`node --test tests/view-snapshot.test.ts` 验证日志序列化/解析 target 匹配、80 条上限、坏 JSON/错业务返回空；画面序列化/解析完整往返、超限图片拒绝、坏数据/错业务/未知候选方向返回空。
- Electron 冒烟：采集后确认运行日志与最近画面写入 localStorage；`wc.reload()` 后日志区显示重启前日志、实时画面显示重启前图片与标记、候选核对状态恢复；切换业务后清除上一业务保存的视图；清空历史后清空恢复内容（现有检查继续通过）。`npm.cmd run desktop:smoke` PASS 新增项且退出 0。
- 全量 `npm.cmd test`、Python unittest、`npm.cmd run build` 全部通过。

## 欠债
- 先红：`node --test tests/view-snapshot.test.ts` 在模块未实现时输出 `ERR_MODULE_NOT_FOUND`（找不到 `src/viewSnapshot.ts`），退出 1；编写模块后首轮暴露测试构造日志顺序写反（`'日志 0' !== '日志 84'`），修正测试为新日志在前（与界面 `log()` 一致）后转绿。
- 实现：新增 `src/viewSnapshot.ts` 纯解析/序列化模块：`RUN_LOGS_KEY=aispider.runLogs.v1`（最多 80 条、最新在前、按 target 匹配、坏数据返回空）、`LAST_FRAME_KEY=aispider.lastFrame.v1`（保存 time/image/marks/rows/candidates/method，图片 base64 超过 1,500,000 字符拒绝写入，未知候选方向/非法坐标/错业务/坏 JSON 忽略，marks/rows/candidates 各最多 500 项）。
- `desktop/ui.ts`：`restoreTaskConfig` 在 `choose()` 前读取已保存键，按恢复后的 target 调用 `restoreView` 恢复日志与画面；新增 `watch([target,logs])`、`watch([target,frame])` 分键写入（避免日志变动重写大图）；切换业务沿用 `choose()` 清空并保存新业务初始日志/移除旧画面；清空历史成功后清空内存日志、画面与两个保存键再写「历史任务已清空」；提示文案改为「采集画面与文字仅留在本机（不上传）」。
- 定向绿：`node --test tests/view-snapshot.test.ts` `# tests 2 # pass 2 # fail 0`（C90-1 日志上限/target 匹配/坏数据；C90-2 画面完整往返/超限拒绝/坏数据与未知方向忽略）。
- Electron 冒烟（`npm.cmd run desktop:smoke`）：采集并核对候选后确认 `localStorage` 两个键均写入且 target 为 `zhongtong`、日志含 `UIA · 2 条结果`、画面含 2 行/2 标记/第 2 候选为「客服」；`wc.reload()` 后恢复日志区与实时画面图片/2 标记、候选显示 `候选 2 · 已核对对话 1`、提示含新文案；切换业务到记事本后保存键 target 变为 `notepad`、旧日志不含原采集行、画面键被移除；清空历史后保存的旧恢复日志与画面键均已清除。冒烟由 19 项增至 20 项（新增 `PASS restored logs and frame`）。
- 变异：临时把 `desktop/ui.ts` 日志恢复改为 `if(false&&restoredLogs.length)`，重跑冒烟退出 1，报 `Error: 重启日志与画面恢复检查失败 {"ok":false,"step":"restore","logs":["…中通客服 · 采集画面与文字仅留在本机（不上传）"],"image":true,"markers":2}`；恢复后冒烟 20 项通过。
- 全量回归：`npm.cmd test` `# tests 184 # pass 184 # fail 0`；`.\.venv\Scripts\python.exe -B -m unittest discover -s tests` `Ran 104 tests OK`；`npm.cmd run build` 退出 0；`npm.cmd run desktop:smoke` PASS 20。
- 未做/保留：不恢复进行中的流程、不自动继续或发送；视图缓存仅本机 localStorage、不加密、不跨机器；不把全部历史帧/日志另存为磁盘文件；跨重启验证以 Electron 真实页面 `reload`（同一 userData localStorage）完成，未额外做整进程关闭再启动的真实桌面复验。

# AIspider｜T2 + M｜开发第89轮：D36-1 输入回读不一致深究与诊断（无发送）

## 范围
- 深究 15:11 真实流程一次「输入回读不一致，未发送」安全停止：在专用浏览器真实客服页做只输入不发送的回读探测（输入「人工客服」→回读→清空，循环 10 次），验证当前页面输入/回读是否稳定。
- 在输入动作回读不一致的错误信息中补充期望字数与回读字数，便于下次区分字符丢失（回读少于期望）与页面/控件重置（回读为空）。
- 新增 Python 单测覆盖：输入回读成功继续返回；回读少字时停在发送前并报出期望/回读字数；回读为空时同样停在发送前并报出 0 字。
- 保持现有安全策略：回读不一致立即抛错、不自动重试输入、不清空重打、不点击发送；同步文档与验证记录。

## 不做
- 不发送任何真实客服消息；不修改发送/重试/守卫/流程算法；不改 Node、工作台界面与目标配置；不改转接过渡 `clipped` 重试逻辑（真实裁切无法人为制造，继续保留观察）。

## 验收
- 真实专用浏览器客服页连续 10 次输入「人工客服」均回读一致并成功清空，输入框最终为空，前台保持浏览器，全程 0 发送。
- 回读不一致（少字或空）时 `type` 动作抛出「输入回读不一致，未发送（期望 N 字，回读 M 字）」且不会点击发送；回读一致时动作正常返回。
- `npm.cmd test`、Python 全量 unittest、`npm.cmd run build`、`npm.cmd run desktop:smoke` 全部通过。

## 欠债
- 真实探测（2026-12-26 19:22–19:26，专用浏览器已登录客服页；先 `npm.cmd start -- zhongtong` 只读进入客服，未发任何消息）：
  - 直接 UIA 探测（`%TEMP%\d36-verify\type_probe.py`）：输入框初始为空，连续 10 次点击输入框→逐字 `send_keys('人工客服')`→回读→`Ctrl+A`+`Backspace` 清空；10/10 回读均为 `'人工客服'` 且清空后均为 `''`，每次前台均为专用浏览器，最终输入框为空，全程 0 发送。
  - 真实 `python/desktop.py` 路径（`%TEMP%\d36-verify\d36_verify.py`）：`bind` 成功（`kf.zto.com` 前台、地址栏、登录态校验通过）；`layout` 返回 `actions=[0.2571, 0.7205, 0.9859, 0.9570]`；`type(adaptive=True, rule={'role':'Edit'}, text='人工客服')` 返回 `Edit aid=sendText`；唯一输入框回读 `'人工客服'`，清空后 `''`，结束前台仍为专用浏览器，全程 0 发送。
  - 结论：当前页面输入/回读路径稳定，15:11 的「输入回读不一致，未发送」无法在空闲客服页复现，未定位到确定根因（可能是当时页面/控件瞬时重置或偶发漏字）；现有守卫在回读不一致时停在发送前且不重发，处理正确。
- 先红：`tests/test_resume.py` 新增 `test_type_readback_success`（通过）与 `test_type_readback_mismatch_stops`（少字/空两种）；执行 `.\venv\Scripts\python.exe -B -m unittest tests.test_resume.Resume.test_type_readback_success tests.test_resume.Resume.test_type_readback_mismatch_stops -v`，退出 1，`AssertionError: "输入回读不一致，未发送（期望\ 4\ 字，回读\ 3\ 字）" does not match "输入回读不一致，未发送"`（`Ran 2 tests, FAILED (failures=1)`）。
- 绿：`python/desktop.py` 输入回读改为 `actual = c.get_value() or ''` 并报 `输入回读不一致，未发送（期望 {len(text)} 字，回读 {len(actual)} 字）`（仍不发送、不清空重打、不自动重试）；同一命令输出 `Ran 2 tests ... OK`。
- 变异：把 `check(actual == text, ...)` 临时改为 `check(True or actual == text, ...)`，`test_type_readback_mismatch_stops` 输出 `AssertionError: ValueError not raised`、退出 1；恢复后通过。
- 全量回归：`npm.cmd test` 182 pass / 0 fail；`.\.venv\Scripts\python.exe -B -m unittest discover -s tests` `Ran 104 tests OK`；`npm.cmd run build` 退出 0；`npm.cmd run desktop:smoke` PASS 19。
- 未做/保留观察：转接过渡瞬态 `clipped` 重试本次仍未真实触发（需转接过渡恰好发生裁切，不能通过刷屏人为制造）；原 15:11 事件无法复现，保留观察，若再发生新错误会带期望/回读字数以便区分漏字与控件重置。

# AIspider｜T2 + M｜开发第88轮：v1.0.1 标签发布链路真实验证（D50-2）

## 范围
- `package.json` 与 `config/release.json` 版本由 `1.0.0` 升到 `1.0.1`（不改业务代码、不改依赖）。
- 提交并推送 `main` 后创建 annotated tag `v1.0.1` 并推送，真实触发 GitHub Actions：`test` 任务（构建 + Node/Python 测试）与 `release` 任务（`npm.cmd run release -- --no-runtime --skip-smoke` → 压缩 `release/AIspider-*` → `gh release create`）。
- 首次标签运行 `51916294056` 暴露 release 任务失败：干净检出未先构建 `dist`，`tools/release.ts` 先跑 Node 单测导致 `C26-5` 找不到 `dist/main.mjs`（180/181）；按先红测试修正发布检查顺序为「构建 → Node 单测 → Python 单测 → 桌面冒烟」，移动尚未成功发布的 `v1.0.1` 标签到修复提交后重跑。
- 核对 `v1.0.1` Release 与资产 `AIspider-release.zip`，下载并解压检查包内 `AIspider-1.0.1/` 的启动器、入口、版本说明与测试报告；同步 README/WORK/spec/验证记录/规格索引。

## 不做
- 不实现安装包（exe/msi）、代码签名、自动更新；不修改 `v1.0.0` 标签或 Release；不改 `.github/workflows/ci.yml` 与任何业务源码；不引入新依赖；不发送真实客服消息。

## 验收
- `package.json` 与 `config/release.json` 版本均为 `1.0.1`；`npm.cmd test`、Python 全量 unittest、`npm.cmd run build`、`npm.cmd run desktop:smoke` 全部通过。
- 推送 tag `v1.0.1` 后 GitHub Actions 运行成功：`test` 任务 PASS，`release` 任务 PASS（非跳过）。
- `gh release view v1.0.1` 存在且资产含 `AIspider-release.zip`；解压后含 `AIspider-1.0.1/AIspider.cmd`、`dist/main.mjs`、`config/release.json`（版本 1.0.1）、`RELEASE_NOTE.md`、`test-report.md`。
- 文档同步后 `npm.cmd run ops:check` 输出 `PASS 7 / SKIP 0`。

## 欠债
- 执行记录（2026-12-26）：
  - 首次标签运行 `51916294056`：`test` 任务 PASS（构建 + Node 181 + Python 102），`release` 任务在「Build release directory」失败：`Node 单测: 失败 · pass 180 / fail 1`。根因：release 任务只安装依赖未先构建 `dist`，而 `tools/release.ts` 先跑 `npm.cmd test` 再跑 `npm.cmd run build`，`C26-5` 校验 `config/release.json` 登记的 `dist/main.mjs` 等文件不存在；本地把 `dist` 临时改名后复现同一失败（`not ok 73 - C26-5`，180/181）。
  - 先红/绿：新增 `C26-6`（`releaseSteps` 顺序）先红 `node --test tests/release.test.ts` 退出 1（`# pass 0 # fail 1`，导入缺少 `releaseSteps`）；实现 `releaseSteps` 并把 `main()` 改为按「构建 → Node 单测 → Python 单测 → 桌面冒烟」执行后 `6 pass / 0 fail`；变异把 Node 单测调到构建前 → `C26-6` 变红（`# pass 0 # fail 1`），恢复后通过；无 `dist` 下真实执行 `npm.cmd run release -- --no-runtime --skip-smoke` 退出 0（构建通过、Node 182、Python 102、桌面冒烟按跳过）。
  - 发布说明修正：本地包 `RELEASE_NOTE.md` 仍写「当前项目无版本库，未打 tag」；`C26-2` 新增断言先红，改文案为「本地生成发布包（未打 tag）或 GitHub Release 标签 v1.0.1」后通过；重新生成本地 `release/AIspider-1.0.1/`，核对 `AIspider.cmd`（启动 `dist\main.mjs`）、`dist/main.mjs`/`preload.cjs`/`ui.js`、`config/release.json` 版本 `1.0.1`、`RELEASE_NOTE.md`、`test-report.md`（构建/Node 182/Python 102 通过、桌面冒烟跳过）；`npm.cmd run desktop:smoke` PASS 19。
  - 标签移动与最终验证：未成功发布的 `v1.0.1` 先指向修复提交 `d018dc8`（运行 `51917620590` test + release 均 success），随后因发布说明修正再移至 `4bcd0f5`；最终标签运行 `51918205421` 的 `test`（1m19s）与 `release`（1m12s）均 success，日志确认「版本：1.0.1 / 发布包：release\AIspider-1.0.1 / 运行时：未复制（--no-runtime）/ Node 单测: 通过 · pass 182 / fail 0 / Python 单测: 通过 · Ran 102 tests OK / 桌面冒烟: 通过 · 按 --skip-smoke 跳过」，`gh release view v1.0.1` 资产 `AIspider-release.zip` 163680 字节 `state=uploaded`，Release 创建于 `2026-12-26T07:53:40Z`。
  - 远端资产下载限制：本机 DNS 把 `release-assets.githubusercontent.com` 解析为 `127.0.0.1`，`gh release download v1.0.1` 报 `connectex: No connection could be made because the target machine actively refused it`；未实际下载解压 GitHub 资产，以 CI release 任务日志、资产元数据与同脚本本地生成包核对内容。实际解压远端 zip 仍欠。
- 仍未做：安装包（exe/msi）、代码签名、自动更新、第二台机器验证（D50-1 留最后）；CI 不跑 Electron 桌面冒烟与真实中通验证。

# AIspider｜T2 + M｜开发第87轮：真实工作台崩溃→重启→核对→继续复验（D43-1，无代码改动）

## 范围
- 真实工作台（`electron dist/main.mjs --remote-debugging-port=9223`）清空 15:11 残留草稿后启动中通客服自动流程，发送 1 条「人工客服」进入等待/继续追问时强制结束 Electron 进程树模拟异常退出。
- 重启工作台核对历史任务状态、阶段、步骤、对话、已发送与核对开关；勾选「我已核对当前页面与对话」后点击「继续上次任务」，观察断点恢复日志与页面是否新增发送，随后点击「停止」收尾。
- 仅同步文档与验证记录，不改源码、配置或依赖。

## 不做
- 不改发送/恢复/任务存储代码；不清理或改写历史任务文件；不重发「人工客服」；不发送转人工咨询之外的任何消息；不点击外部链接、不提交单号/隐私/投诉。

## 验收
- 首次重跑若页面残留草稿，流程必须安全停止为 `manual`（「输入框非空或内容不合规」）且 0 发送；清空草稿（只清空不点发送）后重跑可正常发送 1 条「人工客服」。
- 强制结束 Electron 后重启，最新任务状态为 `interrupted`（界面「异常退出 · 待核对」），保留阶段/步骤/对话与 `已发送：人工客服`；未勾选核对时「继续上次任务」禁用，勾选后启用。
- 点击继续生成 `resumedFrom` 指向原任务的新任务，日志出现「断点恢复：已有 1 条已发送记录，不重复开场，继续等待客服回复」；等待 4 秒内无新增发送，页面仍只有 1 条「人工客服」。
- 点击停止后任务状态为 `stopped`、原因为「用户已停止自动发送」，`checkpoint.sent` 仍为 `["人工客服"]`。

## 欠债
- 执行记录（2026-12-26 15:21–15:25，真实专用浏览器在线客服页）：
  - 15:21:52 首次重跑：页面残留 15:11 失败运行草稿「人工客服」，工作台安全停止 `manual`（`task-my43cudu-lvys`，`phase=人工接管`，`reason=输入框非空或内容不合规`，`checkpoint.sent=[]`，0 发送）。
  - 清空草稿：只读枚举 `send-textare` 输入框确认值为「人工客服」，点击输入框后 `Ctrl+A`+`Backspace`，回读为空；未点击发送按钮。
  - 15:23:42 重跑：发送 1 条「人工客服」，`task-my43f7hr-d73j` 进入「等待回复」后收到机器人回复并切到「继续追问」，在第二次输入/发送前被 `taskkill /IM electron.exe /T /F` 强制结束（快照 `%TEMP%\d43-verify\d43-before-kill.json`：`status=running`、`sent=["人工客服"]`、`transferAttempts=1`；杀进程后页面可见消息仅 1 条我方「人工客服」）。
  - 重启工作台：记录恢复为 `interrupted`（15:23:58，`phase=继续追问`，步骤「主动咨询 → 等待回复 → 继续追问」），界面历史显示「状态：异常退出 · 待核对 · 继续追问」、目标、步骤、对话（8）、`已发送：人工客服`；核对复选框未勾选时「继续上次任务」`disabled=true`，勾选后 `disabled=false`。
  - 15:24:47 点击继续：新任务 `task-my43glqb-xo22`，`resumedFrom=task-my43f7hr-d73j`，`phase=等待回复`，`checkpoint.sent=["人工客服"]`、`transferAttempts=1`、`turns=2`；界面日志含「断点恢复：已有 1 条已发送记录，不重复开场，继续等待客服回复」；4 秒后页面仍仅 1 条 15:23 我方「人工客服」，无新增发送。
  - 15:25:08 点击停止：状态 `stopped`、`phase=人工接管`、结果原因「用户已停止自动发送」，`checkpoint.sent=["人工客服"]` 未变；页面无新增发送。
- 遗留限制：历史任务仍仅本机 JSON（最多 20 条）、不跨机器迁移、不加密；崩溃瞬间若处于发送不确定状态，继续后只等待不补发（本轮在第二次发送前崩溃，验证了不补发）；真实物理断网/代理端到端与生产 60 秒等待仍属 D46-1。

# AIspider｜T2 + M｜开发第86轮：cmd 中文日志按控制台代码页输出（D56-1 真实复看未通过）

## 范围
- `src/worker.ts`：启动 Python worker 前读取 Windows 控制台输出代码页（`chcp` 数字；65001 或无控制台按 UTF-8，其他按 `cp<代码页>`），通过环境变量 `AISPIDER_STDERR_ENCODING` 传给 worker；`forwardStderr` 改为透传原始字节，不再按 UTF-8 解码后重编码写 `process.stderr`。
- `python/worker.py`：按 `AISPIDER_STDERR_ENCODING` 重配 `sys.stderr`（含错误策略，默认 `replace`），日志中文按控制台代码页编码；协议 stdout 始终 UTF-8，JSON Lines 行为不变；配置与主循环拆开以便单测。
- 先红单测（Node + Python）+ 变异验证 + 全量回归 + 真实 cmd 窗口复看中文日志。

## 不做
- 不改控制台代码页（不执行 `chcp` 改用户窗口）；不改 Python 日志内容与格式；不改 JSON Lines 协议字段；不改工作台界面与流程逻辑；不新增依赖。

## 验收
- Node 单测：`codePageEncoding('Active code page: 936')` 与中文输出 `活动代码页: 936` 返回 `cp936:replace`；`65001` 返回 `utf-8:replace`；空输出返回 `utf-8:replace`；`forwardStderr` 透传 GBK 字节不改变字节内容；`worker('cp936:replace')` 仍能 `ping` 返回 `就绪`。
- Python 单测：`configure` 在 `AISPIDER_STDERR_ENCODING=cp936:replace` 时把 stderr 重配为 `cp936`、协议 stdout 重配为 `utf-8`，并按 `cp936` 写出中文日志字节；未设置环境变量时 stderr 保持 `utf-8`。
- 回归：`npm.cmd test`、Python 全量 unittest、`npm.cmd run build`、`npm.cmd run desktop:smoke`。
- 变异：恢复 `forwardStderr` 的 UTF-8 解码重编码、去掉 worker 的 stderr 重配，对应测试必须变红。
- 真实 cmd 复看：用户在默认代码页 936 的 cmd 中启动工作台并触发任务，中文日志清晰无乱码、无报错。

## 欠债
- 真实复看（14:54，用户 cmd 默认代码页 936，`npm.cmd run desktop` 启动）：日志显示「2026-12-26 14:54:41,277 INFO 鍟海绣...cookie ... 锛岀暥...」等乱码且不报错；确认是 Python UTF-8 字节被 cmd 按 GBK 解码，dev56 的 UTF-8 透传未按控制台代码页适配，D56-1 未通过，纳入本轮修复。
- 执行记录：先红 Node `tests/protocol.test.ts` 导入 `codePageEncoding` 失败（1 fail）、Python `tests.test_worker` `configure` 缺失（2 errors）；实现后定向 Node 4 pass / Python 2 OK；变异两条（恢复 `forwardStderr` UTF-8 解码重编码、`configure` 忽略环境变量）均变红后恢复；回归 Node 181 / Python 102 / build 0 / smoke PASS 19；用户现场复看确认 cmd 中文日志正常；真实控制台 `--control` 复验（15:13，`%TEMP%\d41-verify\control_pm.py`，浏览器保持前台，`WriteConsoleInputW` 注入真实按键）：`控制已启用` → `p`「已暂停，按 p 继续」→ 2 秒内 0 发送 → `p`「已继续自动发送」→ `m`「异常安全暂停（人工接管）：已切换人工接管，停止自动发送；未自动重试」→「流程结束：manual · 人工接管：已切换人工接管，停止自动发送」、`EXIT=1`、共 0 发送；专用浏览器最大化/无遮挡本人确认。
- 遗留观察/限制：15:11 首次按键注入失败（`GetStdHandle` 无效）时流程自然运行，发送 2 条「人工客服」后机器人回复，第三次输入回读不一致安全暂停未发送（`输入回读不一致，未发送`），未重发，列为 D36-1/D33-1 观察项；日志重定向到文件时 Python 按控制台代码页输出会与 Node UTF-8 混写乱码，仅保证控制台显示。

# AIspider｜T2 + M｜开发第85轮：真实转接复验暴露的机器人问候误判与发送回读整段滚出（D36-1/D33-1 真实复验缺陷）

## 范围
- `src/safety.ts`：`classifyAgent` 调整判定顺序与正则——先验证码/离线/待转接/显式人工标记，再机器人标记（含「小通」「亲亲」等），最后才是通用人工问候（含「很高兴为您服务」）；「嗨~我是小通，很高兴为您服务，请问有什么可以帮您」必须判 `bot`，「您好，很高兴为您服务」仍判 `human`，「客服代表…接起 + 我是人工…」显式人工仍优先判 `human`。
- `src/targets/zhongtong.ts`：`sentBaseline` 在 `alignHistory` 无法对齐、且旧可见行与新可见行完全无重叠（整段滚出替换）时，允许按全新基线核对发送回读；有任一旧行仍存在时保持原逻辑；`sameHistory` 安全语义不变（仍不允许整段替换）。
- 先红单测（Node）+ 变异验证 + 全量回归 + 真实转接过渡二次复验（用户现场授权）。

## 不做
- 不放宽 `sameHistory` 输入前防篡改校验；不改变转人工次数上限 3；不改变敏感/投诉/金额/承诺拦截；不新增真实消息内容；不改 OCR/自适应几何。

## 验收
- Node 单测：小通问候判 `bot`；通用人工问候仍 `human`；显式人工含机器人词仍 `human`；`sentBaseline` 整段滚出（无重叠）时能确认新我方消息；有重叠但未对齐时不误确认；`sameHistory` 对整段替换仍返回 false。
- 回归：`npm.cmd test`、Python 全量 unittest、`npm.cmd run build`、`npm.cmd run desktop:smoke`。
- 变异：恢复旧判定顺序、去掉整段滚出回退，对应测试必须变红。
- 真实转接过渡二次复验：`auto --calibrated --send --flow --goal=转人工咨询网点电话` 按新逻辑请求人工、观察转接过渡与人工接入/安全停止，不刷屏、失败不重发。

## 欠债
- 真实首跑发现（14:42，专用浏览器，`auto --calibrated --send --flow --goal=转人工咨询网点电话`）：① 小通问候「嗨~我是小通，很高兴为您服务，请问有什么可以帮您」被判 `human`，流程误以为已接入人工，跳过「人工客服」直接发送咨询；② 发送后旧问候滚出、新我方+客服回复出现，`alignHistory` 无法对齐导致发送回读 15 秒超时，流程安全暂停 manual 且未重复发送（页面确认仅 1 条我方咨询）。已复现为真实缺陷并纳入本轮修复。
- 先红：`node --test tests/safety.test.ts` → `# tests 6` `# pass 5` `# fail 1`；`node --test --test-name-pattern "发送回读" tests/target.test.ts` → `# tests 1` `# pass 0` `# fail 1`。
- 实现后定向：safety `# tests 6` `# pass 6` `# fail 0`；target 发送回读 `# tests 1` `# pass 1` `# fail 0`。
- 变异：① 恢复人工优先顺序 → safety `# pass 5 / # fail 1`；② 去掉整段滚出回退 → 发送回读 `# pass 0 / # fail 1`；均已恢复并复绿。
- 回归：`npm.cmd test` → `# tests 179` `# pass 179` `# fail 0`；Python `Ran 100 tests OK`；`npm.cmd run build` 退出 0；`npm.cmd run desktop:smoke` PASS 19。
- 真实转接过渡二次复验（14:46–14:47，专用浏览器，`%TEMP%\d33-verify\run_flow.py`，同一命令）：日志「已发送：人工客服」×3 →「亲，正在为您转接人工，请稍等~」→「会话被客服代表浩宇接起」→「已发送：你好，我想查询网点的联系电话」→「人工客服已接入，已发送咨询内容」→ 收到人工回复「Hi，风里雨里，终于等到您，我是人工很高兴为您效劳~」→「流程结束：done · 已收到人工客服回复（转人工请求 3 次，已确认接入，模型调用 0 次）」；发送回读在旧行滚出场景确认成功，无重复发送；`.\stop.cmd` 关闭专用浏览器 8 进程。
- 自检：① 规格逐条跑过；② 变异两条均红后恢复；③ 这次没做：转接过渡瞬态 `clipped` 重试本次未实际触发（无裁切发生）、真实非最大化窗口复验、OCR `hint`/`clipped`；顺手加的：无；改到范围外的：无；④ 留债：真实转接过渡瞬态 `clipped` 重试仍未实际触发；真实非最大化窗口复验；OCR 路径无 `hint`/`clipped`；OCR 无 Text 且无 message Group 时仅能过滤菜单建议。

# AIspider｜T2 + M｜开发第84轮：OCR 流程模式页面文字/菜单过滤（D33-1 新留债）

## 范围
- `python/desktop.py`：`ocr` 带 `adaptive` 且 `dialogueOnly` 时，除现有 Text 父级消息框外，还从 UIA 可见 `Group`（class 为 `message`/`message question-btn`）收集消息区域并过滤识别结果；`adaptive` 下 `dialogueOnly` 找不到任何消息区域时回落到「排除菜单建议后的全部识别结果」，不再直接返回空；旧版无 `adaptive` 行为保持不变。
- `src/targets.ts`：`readText` 在 `adaptive` 回退 OCR 时额外传 `excludeSuggestions:true` 与 `dialogueOnly:true`；`src/engine.ts`：自适应 OCR（显式 OCR 与回落 OCR）同样传这两个过滤参数。
- 先红单测（Python 3 条、Node 2 条断言同步）+ 变异验证 + 全量回归 + 真实中通客服页只读 OCR 复验（确认不再包含「设置及其他」与菜单项，仅保留对话气泡）。

## 不做
- 不改 UIA `scan` 的菜单过滤与 `MENU_LINE` 规则；不改变非自适应 OCR 行为与测试；不改视觉模型提示词；不输入、不点击、不发送真实消息。

## 验收
- Python 单测：无 Text 控件但存在 `message` Group 时，自适应 `dialogueOnly` 只保留消息框内识别行并带 `col`；无任何消息区域时自适应 `dialogueOnly` 回落为排除菜单后的结果；同时存在菜单建议与消息框时只保留消息框内行；旧版无 `adaptive` 仍返回空。
- Node 单测：`readText` 自适应 OCR 参数含 `{area: history, adaptive:true, excludeSuggestions:true, dialogueOnly:true}`；引擎自适应 OCR 参数同样包含过滤参数。
- 回归：`npm.cmd test`、Python 全量 unittest、`npm.cmd run build`、`npm.cmd run desktop:smoke`。
- 变异：去掉 Python 消息区域收集、去掉回落、去掉 TS 过滤参数，对应测试必须变红。
- 真实只读复验：自适应 OCR 仅返回对话气泡（不含「设置及其他」与菜单项）。

## 欠债
- 先红：Python `tests.test_adaptive` → `Ran 15 tests` `FAILED (failures=2, errors=1)`；Node 定向 `node --test --test-name-pattern "D33-1 自适应 OCR|C23-3 通用引擎：自适应 OCR" tests/target.test.ts tests/engine.test.ts` → `# tests 3` `# pass 1` `# fail 2`。
- 实现后定向：Python `Ran 15 tests` `OK`；Node 定向 `# tests 16` `# pass 16` `# fail 0`。
- 变异：① 去掉消息区域收集 → Python `FAILED (failures=1)`；② 去掉自适应回落 → `FAILED (failures=1)`；③ `readText` 去掉过滤参数 → Node `# pass 1 / # fail 1`；④ 引擎去掉过滤参数 → `# pass 0 / # fail 1`；均已恢复并复绿。
- 回归：`npm.cmd test` → `# tests 178` `# pass 178` `# fail 0`；Python `Ran 100 tests OK`；`npm.cmd run build` 退出 0；`npm.cmd run desktop:smoke` PASS 19。
- 真实只读复验（14:38–14:40，专用浏览器 1770288，在线客服页，`%TEMP%\d33-verify\real_ocr.py`，不输入不点击不发送）：`layout` 列 `[0.277,0.966]`、历史 `[0.277,0.104,0.966,0.74]`；不带过滤自适应 OCR 仍 11 条（含「设置及其他」与菜单项）；带 `excludeSuggestions:true,dialogueOnly:true` 自适应 OCR 仅 1 条欢迎气泡 `col=0.2124`（无「设置及其他」、无菜单项）；`.\stop.cmd` 关闭专用浏览器 8 进程。
- 自检：① 规格逐条跑过；② 变异四条均红后恢复；③ 这次没做：真实无 UIA Text 页面复验（仅单测覆盖 message Group 回落）、OCR 无 `hint`/`clipped`；顺手加的：无；改到范围外的：无；④ 留债：真实转接过渡二次复验；真实非最大化窗口复验；OCR 路径无 `hint`/`clipped`；OCR 页面若既无 Text 也无 message Group 时只能过滤菜单建议、无法区分其他页面文字。

# AIspider｜T2 + M｜开发第83轮：中通客服页 OCR/视觉路径自适应几何与列坐标阈值统一（D33-1 剩余部分）

## 范围
- `python/desktop.py` 新增只读动作 `layout`：host 为 kf.zto.com 时用整窗控件锚点计算并返回 `column/history/actions`；缺锚点报布局错误。`ocr` 动作带 `adaptive:true` 且 host 为 kf.zto.com 时，先由锚点计算自适应布局，用自适应历史区域调用本地识别，并为每条识别结果附加列内归一化横坐标 `col`（保留 `excludeSuggestions`/`dialogueOnly` 过滤，过滤区域同样基于自适应历史区域）。
- `src/targets.ts`：`readText` 在扫描无文本且带 `adaptive` 时，先取 `layout`，用其 `history` 作为 OCR/裁图区域并传 `adaptive:true`；视觉模型结果的坐标按自适应区域映射并附加 `col`；`layout` 返回无效时停止并报布局错误。
- `src/engine.ts`：`recognize` 在显式 OCR 或扫描无控件回落 OCR 且 `extra.adaptive` 时，先取 `layout`，用其 `history` 作为 OCR 区域并传 `adaptive:true`；无效布局停止。
- `src/targets/zhongtong.ts`：`messages`/`checkLayout`/`readChecked` 的方向与冲突判定统一：有 `col` 时按列内坐标（≤ .45 客服、≥ .55 我方），无 `col` 时保持旧窗口坐标阈值（< .48 客服、> .69 我方）。
- 先红单测（Python 4 条、Node 5 条）+ 变异验证 + 全量回归 + 真实中通客服页只读复验（不输入不点击不发送）。

## 不做
- 不改变 UIA 气泡几何判定；不改变 OCR 外部模型提示词与解析校验；不给 OCR 结果伪造 `hint`/`clipped`（无 UIA 气泡框时不虚报）；不修改 `crop` 动作语义；不做非最大化窗口真实复验；不发送任何消息。

## 验收
- Python 单测：`layout` 动作由锚点返回预期列/历史/操作区域；`ocr adaptive` 用自适应历史区域识别并附加 `col`；`ocr adaptive` 在 `dialogueOnly` 下按自适应区域过滤且区域外行被排除；缺锚点报布局错误。
- Node 单测：`readText` 扫描无文本时按 `layout.history` 调 `ocr` 并保留 `col`；无效布局停止；视觉模型结果按自适应区域映射并带 `col`；`messages`/`checkLayout` 有 `col` 时用 .45/.55 阈值、无 `col` 保持旧阈值；`engine.recognize` 显式 OCR 与回落 OCR 均先取布局并传 `adaptive:true`。
- 回归：`npm.cmd test`、Python `tests.test_adaptive` 与全量 unittest、`npm.cmd run build`、`npm.cmd run desktop:smoke`。
- 变异：分别破坏 `layout` 区域、`ocr` 的 `col`、`readText` 自适应分支、引擎 OCR 自适应分支、列阈值，对应测试必须变红。

## 欠债
- 先红：Python `tests.test_adaptive` → `Ran 12 tests` `FAILED (failures=3, errors=1)`；Node 定向 `node --test --test-name-pattern "D33-1|C23-3" tests/target.test.ts tests/engine.test.ts` → `# tests 16` `# pass 11` `# fail 5`。
- 实现后定向：Python `Ran 12 tests` `OK`；Node 定向 `# tests 16` `# pass 16` `# fail 0`。
- 变异：① 去掉 `ocr` 自适应区域 → Python `FAILED (failures=2)`；② 去掉 `ocr` 附加 `col` → `FAILED (errors=2)`；③ `readText` 改用旧区域 → Node `# pass 10 / # fail 2`；④ 引擎去掉自适应 OCR → `# pass 3 / # fail 1`；⑤ 列坐标回退旧阈值 → `# pass 11 / # fail 1`；均已恢复并复绿。
- 回归：`npm.cmd test` → `# tests 178` `# pass 178` `# fail 0`；Python `Ran 97 tests OK`；`npm.cmd run build` 退出 0；`npm.cmd run desktop:smoke` PASS 19、无 FAIL。
- 真实只读复验（14:28–14:31，专用浏览器 1574134，在线客服页，`%TEMP%\d33-verify\real_ocr.py`，不输入不点击不发送）：`layout` 返回列 `[0.277, 0.966]`、历史 `[0.277, 0.104, 0.966, 0.74]`、操作 `[0.257, 0.72, 0.986, 0.957]`；旧 OCR 10 条无 `col`、无欢迎气泡；自适应 OCR 11 条带 `col`（欢迎气泡 `x=0.423 col=0.2124` 判 agent）；自适应 `dialogueOnly` 仅 1 条欢迎气泡 `col=0.2124`；`.\stop.cmd` 关闭专用浏览器 7 进程。
- 自检：① 规格逐条跑过；② 变异五条均红后恢复；③ 这次没做：OCR 结果无 UIA 角色区分（真实自适应 OCR 含右上角「设置及其他」被列坐标判为 self、菜单项仍会进入 OCR 结果，流程 OCR 模式仍需人工核对/后续按 UIA 区域过滤）；OCR 无 `hint`/`clipped`；顺手加的：无；改到范围外的：无；④ 留债：真实转接过渡二次复验；真实非最大化窗口复验；OCR 路径无 UIA 气泡框，`clipped`/方向冲突提示仍仅 UIA 路径有；OCR 流程模式页面文字/菜单过滤待办。

# AIspider｜T2 + M｜开发第82轮：中通客服页锚点自适应定位（D33-1 自适应定位部分）

## 范围
- `python/desktop.py` 新增锚点自适应布局：从真实页面可见的输入框 `Edit`、`发送` 按钮与页面 `Document` 边界推导列范围、历史区域和操作区域（`adaptive_geometry`/`column_x`）；`scan/type/click/find/scroll` 带 `adaptive:true` 且 host 为 kf.zto.com 时用自适应区域筛选控件；`scan` 带 `bubbles` 时为控件附加列内归一化横坐标 `col`，气泡方向提示按列内中心判定（客服 ≤ .45，我方需 class=message 且 ≥ .55）；缺少输入框/发送按钮锚点时报「页面布局或缩放不一致，已停止」。
- `src/targets/zhongtong.ts`：`messages` 与 `checkLayout` 优先使用 `col`（缺省回退 `x`）；读取与自动流程扫描传 `adaptive:true`；输入/发送操作传 `adaptive:true`。
- `src/targets.ts`：`Item` 增加 `col?`，`readText` 支持透传额外扫描参数；`src/engine.ts`：`click`/`input` 支持 `adaptive` 并透传到驱动参数。
- 先红单测（Python 8 条、Node 5 条）+ 变异验证 + 真实中通客服页只读复验（当前窗口 1938×1048 与浏览器缩放约 125% 后恢复 100%，只读扫描与 `find`，不输入不点击不发送）。

## 不做
- 不改气泡/文本方向阈值 .48/.69（改为作用在列内坐标）；不改 `checkLayout` 冲突判定规则；不放宽持续截断/方向冲突；不改变 OCR 路径与视觉模型路径区域；不做非最大化窗口真实复验（bind 仍强制最大化）；不发送任何消息、不输入、不点击真实客服页。

## 验收
- Python 单测：`adaptive_geometry` 由真实锚点（1938×1048）与窄居中列（1366×768）算出预期列/历史/操作区域；缺锚点报布局错误；`bubble` 自适应方向与裁切、旧版无列参数行为不变；`scan adaptive` 用整窗扫描并按自适应历史区域过滤、附加 `col` 与方向；`find adaptive` 用自适应操作区域排除区域外同名按钮；无锚点停止。
- Node 单测：`messages`/`checkLayout` 使用 `col`；`read` 与 `readText` 透传 `adaptive`；自动发送 `type`/`click` 透传 `adaptive`；引擎透传。
- 变异：① `adaptive_geometry` 固定列左边界 0 → Python 4 条失败；② 去掉 `scan` 附加 `col` → C81_6 失败；③ `columnX` 回退只用 `x` → Node 2 条失败；④ 去掉引擎 `adaptive` 透传 → 引擎 adaptive 用例失败；恢复后全绿。
- 回归：Node 173 pass / 0 fail；Python 93 OK；build 退出 0；smoke PASS 19；ops:check `PASS 7 / SKIP 0`；CI success。
- 真实复验：真实客服页（窗口 1938×1048）旧固定区域 `scan` 13 条且无欢迎气泡（顶部被 `.22` 裁掉），自适应 `scan` 14 条含欢迎气泡 `hint=客服 col=0.215`、无 clipped；自适应 `find` 同时唯一找到输入框与发送按钮；浏览器放大（Ctrl+加号×2）后自适应 `scan` 仍 14 条含欢迎气泡 `col=0.2479`、旧固定区域仍 13 条无气泡；Ctrl+0 恢复后自适应 15 条（新增时间行）含欢迎气泡 `col=0.215`；全程无输入/点击/发送；`.\stop.cmd` 关闭专用浏览器 8 进程复查 PIDS []。

## 欠债
- 先红：Python `tests.test_adaptive` `Ran 8 tests` `FAILED (failures=2, errors=6)`（缺少 `adaptive_geometry`/`column_x`/`bubble` 新参数，扫描未按自适应区域过滤）；Node 定向 `9 tests` `pass 4 / fail 5`（自适应列定位、read 透传、readText 透传、写入透传、引擎透传失败）。
- 实现后：Python `tests.test_adaptive` 8 条全过；Node 定向 9 条全过。
- 变异：① `col_l = 0.0` → Python `FAILED (failures=3, errors=1)`（C81_1/2/6/7）；② 去掉 `scan` 的 `item['col']` → C81_6 error；③ `columnX` 改为只用 `x` → Node `pass 6 / fail 2`（D33-1 列定位/读取）；④ 去掉引擎 `adaptive` 透传 → `tests 1 / pass 0 / fail 1`；恢复后全绿。
- 回归：`npm.cmd test` 173 pass / 0 fail；Python `Ran 93 tests OK`；`npm.cmd run build` 退出 0；`npm.cmd run desktop:smoke` PASS 19；`ops:check` 提交后复跑。
- 真实复验（14:04–14:12，专用浏览器 1640308 在线客服页，`%TEMP%\d33-verify\probe.py`、`real_read.py`）：旧固定区域 `scan` 13 条（仅热点/查件等菜单，无欢迎气泡、无 clipped），自适应 `scan` 14 条含欢迎气泡「嗨~我是小通…」`hint=客服 col=0.215`；自适应 `find` 唯一找到输入框与发送按钮；Ctrl+加号×2 放大后自适应 `scan` 仍 14 条含欢迎气泡 `col=0.2479`、旧固定区域仍 13 条无气泡；Ctrl+0 恢复后自适应 15 条（新增 `12月26日14:10` 时间行）含欢迎气泡 `col=0.215`；全程只读、无输入/点击/发送；`.\stop.cmd` 关闭专用浏览器 8 进程，复查 PIDS []。
- 剩余：真实转接过渡页面二次复验仍未做；OCR 与视觉模型路径气泡几何未实现（自适应只作用于 UIA 扫描/操作）；真实非最大化窗口未复验（bind 仍强制最大化）；D33-1 其余原债务保留。

# AIspider｜T2 + M｜开发第81轮：真实中通页键盘与鼠标守卫复验（D46-1 真实守卫部分）

## 范围
- 用 `npm.cmd start -- zhongtong` 恢复登录快照进入真实中通在线客服（只读，不输入、不点击发送、不发送任何消息）。
- 真实键盘守卫：对真实客服页先做一次正常只读 `scan` 作为基线（返回非空控件）；再用系统键盘注入按住 `Ctrl` 时调用只读 `scan`，必须报「按键中断」并停止；松开后再次 `scan` 恢复成功。
- 真实鼠标守卫：在真实客服页用 `click` 指向输入框 Edit 启动移动（守卫在移动阶段即报错，绝不执行点击）；移动过程中①外部移动光标 → 必须报「鼠标已被接管或移动受限，停止操作」；②外部按下 `Esc` → 必须报「按键中断，停止移动」；两种场景均在 `mouse.click` 之前抛错，无点击、无输入、无发送。
- 若真实复验暴露缺陷：按先红单测 → 最小修复 → 变异 → 真实复验处理；否则本轮仅真实验证与文档同步。

## 不做
- 不发送/输入/点击发送任何内容，不发送投诉/隐私/虚构单号，不点外部链接，不改变真实客服页面状态与登录快照；不最小化/还原窗口；不做物理断网/代理端到端、生产 60 秒等待、真实客服侧页面变化、D33-1 自适应定位、D50-1 跨机。

## 验收
- 键盘守卫：注入 `Ctrl` 按住时 `DesktopDriver.run({'action':'scan',...})` 抛 `ValueError('按键中断')`；松开后同参数 `scan` 返回非空控件列表；基线 `scan` 成功。
- 鼠标守卫：移动中外部移动光标 → `ValueError('鼠标已被接管或移动受限，停止操作')`；移动中外部按 `Esc` → `ValueError('按键中断，停止移动')`；两次调用均未到达 `mouse.click`（真实页面无新增我方消息、无草稿）。
- 真实运行前后无消息发送；结束后 `.\stop.cmd` 关闭专用浏览器并复查 0 残留；临时脚本与日志放 `%TEMP%\d46-verify`，不写入仓库。
- 回归：`npm.cmd test` 全 pass、Python 全 OK、`npm.cmd run build` 退出 0、`npm.cmd run desktop:smoke` PASS 19、`ops:check` `PASS 7 / SKIP 0`；文档同步、提交推送、CI success。

## 欠债
- 真实复验（13:56–13:58，专用浏览器 395278 在线客服页，临时脚本 `%TEMP%\d46-verify\run_all.py`、`mouse_guard.py`）：基线只读 `scan` 31 条；按住 `Ctrl` 时 `scan` 报「按键中断」，松开后 `scan` 恢复 31 条；`click` 指向输入框移动中外部移动光标 → 「鼠标已被接管或移动受限，停止操作」（光标停在 [300,300]，未到达输入框）；移动中外部按 `Esc` → 「按键中断，停止移动」；结束 `scan` 31 条且与基线一致、Edit 值未变，无输入、无发送；`.\stop.cmd` 关闭专用浏览器 9 进程，复查 PIDS []。
- 脚本时机经验：首次 `run_all.py` 在 `bring()` 期间提前注入，光标移动发生在 glide 开始前被当作新起点导致误判「未拦截」并实际点击输入框（无副作用，扫描前后一致）；改为等待光标开始移动（glide 实际启动）后再注入才命中移动守卫；`Esc` 若在 `driver.run` 入口前按下会先被 `guard()` 报「按键中断」，需在 glide 启动后按下才验证 `check_cursor` 的「按键中断，停止移动」。
- 回归：`npm.cmd test` 168 pass / 0 fail；Python `Ran 85 tests OK`；`npm.cmd run build` 退出 0；`npm.cmd run desktop:smoke` PASS 19；`ops:check` 提交后复跑。
- 剩余：D46-1 的物理断网/代理端到端、生产 60 秒等待、真实客服侧页面变化仍未验证；D33-1 自适应定位与真实转接过渡二次复验留债。

# AIspider｜T2 + M｜开发第80轮：修复真实终端 --control 被前台守卫抢停与结束后进程不退出（D41-1a/D41-1b）

## 范围
- 只读 `scan` 允许中通窗口不在前台时读取（保留窗口句柄/进程线程/矩形/标题/域名与登录入口/按键中断检查）；点击、输入、滚动、截图/OCR、绑定等写动作仍强制前台，前台不符立即停止。
- `control` 增加 `detach()`：移除 stdin `data` 监听、恢复 `setRawMode(false)`、`pause()`；`runBusiness` 在流程结束（成功或异常）的 finally 中解除控制监听，CLI 不再被 stdin 挂住而无法退出。
- 先红单测 + 变异验证；真实控制台 `--control` 复验（等待「控制已启用」后立即聚焦终端按 `p` 暂停，若历史读取未完成则预期 0 发送，否则至多 1 条正常咨询；按 `s` 后流程以「用户已停止自动发送」结束，进程退出并生成 EXIT 文件）；`.\stop.cmd` 清理。

## 不做
- 不放宽点击/输入/滚动/截图的前台要求，不放宽标题/矩形/进程/域名检查，不改其他业务动作，不发投诉/隐私/虚构单号，不点外部链接，不做 D33-1 自适应定位与 D46-1 物理断网。

## 验收
- Python 单测：`guard(foreground=False)` 在前台为其他窗口时通过且标题/矩形/进程变化仍停止；`run({'action':'scan'})` 在前台为其他窗口时返回结果；`click` 在前台不符时仍报「前台窗口改变」。
- Node 单测：`attach` 后 `detach` 移除 `data` 监听、恢复 raw mode false、pause，重复 detach 安全；移除监听后按键不再改变状态。
- 变异：去掉 `scan` 的前台放宽 → 对应 Python 用例红；去掉 `detach` 的监听移除 → Node 用例红；恢复后全绿。
- 回归：`npm.cmd test` 全 pass（预期 Node 168）、Python 全 OK（预期 84）、`npm.cmd run build` 退出 0、`npm.cmd run desktop:smoke` PASS 19 退出 0。
- 真实复验：日志顺序「控制已启用」→（可选 1 条已发送）→「已暂停…」在流程结束前；按 `s` 后「流程结束：manual · 用户已停止自动发送…」且无后续发送；5 秒内进程退出并写 EXIT 文件；记录发送条数与内容（预期 0 或 1 条正常咨询）；`.\stop.cmd` 清理并复查 0 残留。
- 文档同步、提交推送、`ops:check` `PASS 7 / SKIP 0`、CI success。

## 欠债
- 先红：Node `detach` 用例 `TypeError: control.detach is not a function`（0 pass / 1 fail）；Python `test_guard.py` `Ran 7 tests`，C80_1/C80_2/C80_3 因 `guard() got an unexpected keyword argument 'foreground'` 报错 3 条，C80_4 通过。
- 实现后定向：Node `tests/control.test.ts` 4 pass / 0 fail；Python `test_guard.py` Ran 7 tests OK。
- 变异：① 去掉 scan 的 `foreground=action != 'scan'` 放宽 → C80_3 失败（1 error）；② 去掉 `detach` 的 `stream.off('data', handler)` → Node `detach` 用例失败（active=true、`# fail 1`）；恢复后均绿。
- 回归：`npm.cmd test` 168 pass / 0 fail；Python `Ran 85 tests OK`；`npm.cmd run build` 退出 0；`npm.cmd run desktop:smoke` PASS 19 退出 0。
- 真实复验（13:10，真实控制台 TTY + 专用浏览器客服页，`goal=查询网点电话`）：日志 `控制已启用：p 暂停/继续，s 停止，m 人工接管` → 立即聚焦终端按真实 `p`（无需回车）→ `已暂停，按 p 继续，s 停止，m 人工接管`（出现在流程结束之前）→ 0.4 秒后按真实 `s` → `异常安全暂停（人工接管）：用户已停止自动发送；未自动重试` → `流程结束：manual · 用户已停止自动发送（转人工请求 0 次，未确认接入，模型调用 0 次）` → `人工接管：用户已停止自动发送`；`EXIT=1`，进程 1 秒内退出，`已发送` 0 条（本轮零发送）；`.\stop.cmd` 关闭专用浏览器 8 进程，复查 PIDS []、无 node/cmd 残留。
- 剩余局限：最大化窗口本人观感仍待复看（客观采样见开发79）；`p` 继续与 `m` 人工接管仅在单测与开发42 独立真实 TTY 验证，未在真实中通流程中单独复核；`scan` 放宽前台后若终端保持前台，写动作仍会在发送前被前台守卫安全停止（不放宽写动作）。

# AIspider｜T2 + M｜开发第79轮：D41-1 真实交互复核（专用浏览器最大化观感 + 真实终端 --control 按键）

## 范围
- 真实启动中通专用浏览器（登录快照恢复进入客服），用只读窗口采样与启动日志记录：最大化调用次数、最终是否最大化且铺满工作区、采样期间是否出现最小化/还原/重复最大化；窗口保持打开供本人复看观感。
- 在真实控制台窗口（stdin 为 TTY）运行真实 CLI `zhongtong auto --calibrated --send --flow --control --goal=查询网点电话`，用真实键盘事件输入 `p` 暂停、`s` 停止（或 `m` 人工接管），记录日志时间顺序、是否无需回车、发送条数与内容；只允许 1 条正常咨询，不重发不刷屏；验证后 `.\stop.cmd` 清理。
- 如真实复核发现缺陷：只记录现象、根因与处理建议，不扩大范围改代码；同步 D41-1 欠债状态、文档、提交推送与巡检。

## 不做
- 不改业务代码，不放宽前台/布局守卫，不发送投诉/隐私/虚构单号，不点外部链接，不最小化/还原窗口，不做 D50-1 跨机与 D46-1 物理断网。

## 验收
- 最大化：启动日志 `已最大化专用浏览器窗口` 出现且仅 1 次；采样最终窗口状态为最大化且 rect 等于工作区；最小化/还原/重复最大化采样计数如常记录（预期 0）。
- 控制：真实 TTY 日志出现 `控制已启用：p 暂停/继续，s 停止，m 人工接管`；真实按键 `p` 后出现 `已暂停，按 p 继续，s 停止，m 人工接管` 且流程阻塞不再读取/发送；真实按键 `s` 后流程停止（`用户已停止自动发送`）且无后续发送；按键无需回车；发送条数与内容如实记录（预期 1 条正常咨询）。
- 清理：`.\stop.cmd` 关闭专用浏览器进程并复查 0 残留；无工作台/Python 执行器残留。
- 文档：README 欠债表 D41-1 与未验证项汇总、spec 欠债、验证记录、problem.md（若发现缺陷/经验）、WORK.md 下一步、规格索引；提交推送；`ops:check` `PASS 7 / SKIP 0`；CI success。

## 欠债
- 真实复核结论：最大化客观观测通过（全新启动窗口 1115670 首次采样即 `SW_SHOWMAXIMIZED`、rect `[-7,-7,1543,831]`、工作区 `1536×824`，35 秒 614 次采样无最小化/还原/重复最大化，启动日志无重复最大化调用）；本人窗口观感仍待复看（浏览器暂保持打开）。
- 发现缺陷 D41-1a：真实终端按 `p` 时流程下一次轮询的前台窗口守卫先触发，流程以「前台窗口改变，已停止」结束，暂停未生效（日志顺序为「异常安全暂停（页面变化）：前台窗口改变」→「流程结束 manual」→「已暂停」）；待修复并在开发80 真实复验。
- 发现缺陷 D41-1b：流程结束后 `control.attach` 的 stdin 监听与 raw mode 未解除，真实 CLI 进程 45 秒未退出（无 `EXIT` 文件）；待修复并加「结束后可退出」测试。
- 已发送 1 条正常咨询「你好，我想查询网点的联系电话」（13:03，人工服务时段内，转人工请求 0 次，未重发/未刷屏）；临时验证脚本与时间线位于 `%TEMP%\d41-verify`。

# AIspider｜T2 + M｜开发第78轮：布局守卫对转接过渡瞬态裁切的有界重试（D33-1 部分）

## 范围
- `src/targets/zhongtong.ts` 新增 `readChecked`：读取气泡并 `checkLayout` 时，若仅因气泡被瞬态截断（`clipped`）且不存在方向提示冲突，则最多重试 3 次、间隔 400ms；持续截断或存在方向提示冲突（`hint` 与位置阈值矛盾）仍立即停止并抛 `页面布局或缩放与校准不一致`。CLI `read` 与自动流程历史读取统一走该入口。
- `tests/target.test.ts` 新增：瞬态截断两帧后恢复可继续读取（先红）；持续截断在 3 次后仍停止；方向冲突首帧立即停止不重试。
- 同步文档与欠债表（D33-1 瞬态裁切部分完成；任意窗口尺寸/缩放自适应定位与 OCR 路径气泡几何仍未实现）。

## 不做
- 不放宽 `checkLayout` 对持续截断/方向冲突的判定，不改变校准区域与方向阈值，不改 OCR 路径，不自动调整窗口缩放/位置，不做真实转接页面二次复验（需人工时段与人工客服接入，避免打扰）。

## 验收
- 先红：新增用例在实现前因缺少 `readChecked` 导出失败（`does not provide an export named 'readChecked'`），定向 `node --test --test-name-pattern "D33-1" tests/target.test.ts` 失败。
- 实现后：定向 D33-1 用例全部通过；既有持续截断/方向冲突用例仍通过；全量 `npm.cmd test` 167 pass / 0 fail。
- 变异：临时移除重试（首帧截断即抛）→ 瞬态用例失败；恢复后临时禁用 `checkLayout` 截断判断 → 持续截断/方向冲突用例失败；恢复后通过。
- 回归：Python 81 OK、`npm.cmd run build` 退出 0、`npm.cmd run desktop:smoke` PASS 19 退出 0、`ops:check` `PASS 7 / SKIP 0`。

## 欠债
- 真实转接过渡页面二次复验未做（需人工时段与人工客服接入，避免打扰）；瞬态裁切有界重试已实现（仅 `clipped`、最多 3 次、间隔 400ms；方向提示冲突与持续截断仍立即停止），任意窗口尺寸/缩放自适应定位与 OCR 路径气泡几何仍未实现，D33-1 其余部分继续保留。
- 现有 D33-1 持续截断/方向冲突用例在重试机制下耗时增加约 0.8–1.6 秒（仍通过）。

# AIspider｜T2 + M｜开发第77轮：异常分类规则补全（D46-1 规则与用例部分）

## 范围
- `src/safety.ts` 的 `classifyIssue` 将点击/输入校验失败（`点击后校验失败：…`、`输入后校验失败：…`）归为「页面变化」，避免落入「人工接管」。
- `tests/safety.test.ts` 补充本轮真实现场与代码实际报错文案的分类用例：布局/缩放不一致、前台/窗口/位置/进程变化、浏览器未进入前台、恢复标签域名不符、点击/输入校验失败、鼠标被接管/按键中断、专用浏览器启动中、模型请求失败 HTTP 状态、模型调用失败（未配置密钥）、发送前拦截、模型识别结果需核对等。
- `desktop/main.ts`：冒烟模式启动时把 Electron `userData` 隔离到 `%TEMP%\aispider-smoke-userdata` 并在每次冒烟前清空，避免冒烟中断后残留的 localStorage 业务选择影响下一次冒烟或真实工作台（本轮回归时暴露：上一次冒烟在 external focus 失败后残留非中通业务选择，导致下一次冒烟导航断言失败）；同时冒烟的外部焦点临时窗口脚本在 `set_focus` 前附加前台输入线程，解决桌面焦点位于 Explorer 桌面时 `SetForegroundWindow` 被系统拒绝的波动。
- 同步文档与欠债表（D46-1 规则部分完成；真实物理断网/代理端到端、生产 60 秒等待、真实键盘鼠标守卫等真实验证仍留债）。

## 不做
- 不改 `classifyIssue` 五类集合与 `issueGuide` 文案；不改 flow 异常安全暂停逻辑与重试策略；不新增依赖；不改变对「登录」「超时」「模型异常」的既有归类顺序；不做真实断网/代理注入。

## 验收
- 先红：新增 `点击后校验失败：发送`、`输入后校验失败：发送` 期望「页面变化」的用例在实现前失败（实际返回「人工接管」），safety 测试 `# pass` 少于 `# tests`、退出非 0。
- 实现后：`node --test tests/safety.test.ts` 全部通过；`npm.cmd test` 164 pass / 0 fail（用例数不变，原有用例补充断言）。
- 变异：临时移除 `校验失败` 规则 → safety 用例再次失败；恢复后通过。
- 回归：Python 81 OK、`npm.cmd run build` 退出 0、`npm.cmd run desktop:smoke` 退出 0（清理真实 `%APPDATA%\Electron\Local Storage` 残留后，隔离到临时 userData 连续运行两次均通过，且真实用户数据目录不再被冒烟写入）、`ops:check` `PASS 7 / SKIP 0`。

## 欠债
- D46-1 规则部分完成（点击/输入校验失败归「页面变化」，现场报错文案用例补齐）；真实物理断网/代理端到端、生产 60 秒等待、真实键盘/鼠标守卫、真实客服侧页面变化仍未真实验证。
- 冒烟隔离 `userData` 到临时目录后不再污染真实工作台本地存储；外部焦点辅助窗口在桌面焦点为 Explorer 时按需附加前台输入线程，仍需在真实桌面交互下持续观察稳定性。

# AIspider｜T2 + M｜开发第76轮：中通专用浏览器 focus 分支只读真实验证（D47-1）

## 范围
- 用 `npm.cmd start -- zhongtong` 恢复登录快照进入真实中通在线客服，只读调用 `DesktopDriver` 的 `focus` 动作验证：浏览器非前台时聚焦并回到前台、已最大化不重复最大化、标签切换（resume.json 恢复分支与临时隐藏 resume.json 后的标题匹配分支）；结束后恢复 resume.json、`.\stop.cmd` 清理，不发送任何消息。

## 不做
- 不发送/输入任何内容、不点击真实客服页面、不做 `--control` 真实按键、不修改专用浏览器 profile 与登录快照、不最小化/还原窗口、不做 D50-1 跨机验证。

## 验收
- 真实输出：临时窗口（263828）为前台时调用 focus 返回 true，专用浏览器窗口 198210 回到前台且保持最大化，`ShowWindow` 最大化调用 0 次；再次 focus 仍 true、0 次；切到「我的快递 - 中通快递」标签后 focus 按 resume.json 恢复分支切回「在线客服」标签并返回 true；临时移走 resume.json 后同场景按标题匹配分支切回「在线客服」并返回 true，resume.json 已恢复。
- `.\stop.cmd` 关闭专用浏览器 8 进程并复查清空；无消息发送、无敏感值输出。

## 欠债
- 本轮未发现新缺陷；远程视觉模型识别仍未接入（规则优先），`--control` 真实按键与最大化真实观感仍待本人确认；无代码改动，无需新增测试。

# AIspider｜T2 + M｜开发第75轮：真实人工服务时段「转人工→咨询→人工回复」闭环复验（D36-1）

## 范围
- 在人工服务时段（8:30–21:00）内，用本机专用浏览器登录快照恢复进入真实中通在线客服，执行一次真实 CLI 流程：`node src/index.ts zhongtong auto --calibrated --send --flow --goal=转人工咨询网点电话`，仅发送「人工客服」与 1 条正常咨询文本（如「你好，我想查询网点的联系电话」），等待人工客服回复后结束；若页面已显示人工接入则不重复发送「人工客服」。
- 记录命令原文与关键输出（脱敏，不含 cookie/令牌/手机号/单号），完成后执行 `.\stop.cmd` 确认无专用浏览器残留。
- 若真实运行暴露实现缺陷，按先红测试→最小修复→变异→真实复验处理；若无缺陷则本轮仅做真实验证与文档同步。

## 不做
- 不发送虚构单号、隐私、投诉、金额/承诺类内容；不点击外部链接；发送失败不自动重发；不刷屏（转人工最多 3 次、咨询仅 1 条）。
- 不修改真实客服页面、不人工模拟客服、不更改登录快照与浏览器 profile；不做 D50-1 第二台机器复验；不做 `--control` 真实按键复核。

## 验收
- 真实 CLI 在人工服务时段内完成：发送「人工客服」→ 识别人工接入（或历史已人工）→ 发送 1 条咨询 → 收到人工回复 → `status=done`、`modelCalls=0`（规则命中不调用模型）；或如实记录失败原因并停止、不重发。
- 日志与文档不出现 cookie/令牌/手机号/单号等敏感值；真实运行后 `.\stop.cmd` 清理完成、无专用浏览器进程残留。
- 回归：Node 全量 163 pass、Python 81 OK、`npm.cmd run build` 退出 0、`ops:check` `PASS 7 / SKIP 0`。

## 欠债
- 真实运行首跑暴露：初始业务菜单含「热点」未被 `MENU_LINE` 过滤，发送「人工客服」后页面整页重置为对话时 `sentBaseline` 无法对齐，发送回读 15 秒超时（页面实际已发送，未重发）；已补白名单与先红测试，真实复验首次发送回读成功。
- 人工转接过渡期间动态滚动/气泡瞬态裁切触发 `checkLayout` 安全停止（本轮 12:04 实际发生：发送 3 次「人工客服」后收到「亲，正在为您转接人工，请稍等~」，等待期间报布局守卫停止）；人工随后接入，本轮以历史人工识别完成咨询闭环；瞬态裁切重试/自适应仍未实现（D33-1 已知局限），未放宽守卫。
- 转人工与咨询跨运行 2/3 两个 CLI 进程完成，未在同一进程内从零跑通「转人工→咨询→人工回复」；`--control` 真实按键与 D50-1 跨机仍未复验。

# AIspider｜T2 + M｜开发第74轮：GitHub Actions CI 与标签自动发布（D50-2 部分）

## 范围
- 新增 `.github/workflows/ci.yml`：在 `windows-latest` 上运行 `test` 任务（Node 22、Python 3.12、`npm ci`、创建 `.venv` 并安装 `requirements.txt`、`npm.cmd test`、Python 全量 unittest、`npm.cmd run build`），触发条件为推送到 `main`、PR、`workflow_dispatch` 与 `v*` 标签。
- 新增 `release` 任务（仅 `v*` 标签且 `test` 通过）：`npm.cmd run release -- --no-runtime --skip-smoke` 生成无运行时发布目录，压缩为 `AIspider-release.zip`，用内置 `GITHUB_TOKEN` 执行 `gh release create <tag> --generate-notes`。
- 文档同步 CI 现状与未验证边界。

## 不做
- 不做安装包（exe/msi）、代码签名、自动更新；不改 `tools/release.ts`、`package.json` 版本与既有 `v1.0.0` tag/Release；CI 不运行 Electron 桌面冒烟（需要交互桌面会话）；不引入新依赖。

## 验收
- 提交推送后 GitHub Actions 的 `CI / test` 在 `main` 上实际运行并通过：首次运行 `51627923403` 因测试先于构建执行、`dist/main.mjs` 不存在导致 `C26-5` 失败；调整为先构建再测试后，运行 `51628220472` 结论 `success`（构建、Node 163 项、Python 81 项全通过），`release` 任务在非标签运行中按预期跳过。
- 本地 `npm.cmd run build` 仍退出 0、工作区干净、`ops:check` `PASS 7 / SKIP 0`。
- 发布任务不创建新 tag、不实际发布；其语法由 GitHub 解析工作流成功间接确认，真实标签发布留待发版时验证。

## 欠债
- `release` 任务未在真实标签上执行；无安装包/签名/自动更新；CI 未运行桌面冒烟与真实中通验证；GitHub Release 资产为无运行时 zip，运行时仍需本机安装。

# AIspider｜T2 + M｜开发第73轮：登录态快照 DPAPI 加密与旧文件迁移（D30-1）

## 范围
- `python/login_state.py`：Windows 下登录态快照改用当前用户 DPAPI（CryptProtectData/CryptUnprotectData）加密后写入 `{"version":2,"encrypted":"dpapi","data":"<base64>"}` 信封，仍原子写并收紧权限；读取时识别信封解密，旧明文快照仍可读取并在读取成功后原地加密迁移；损坏或无法解密的快照按读取失败处理、不回落明文、不输出任何快照值；新增 `read_login_snapshot(path)` 供内部与测试读取解密后的载荷；非 Windows 保持原明文行为。
- `tests/test_login_state.py`：原读取断言改用 `read_login_snapshot`；新增加密后文件不含明文 cookie/令牌、旧明文自动迁移、篡改密文报错、保存摘要含加密标记用例。

## 不做
- 不改变快照路径、cookie/存储筛选范围、权限收紧方式与日志脱敏规则；不加密浏览器 profile 目录本身；不做跨用户/跨机器迁移；不改登录、扫码等待与恢复流程；不新增第三方依赖。

## 验收
- 先红后绿：`.\.venv\Scripts\python.exe -B -m unittest discover -s tests -p "test_login_state.py"` 在实现前因缺少加密/`read_login_snapshot` 失败；实现后 Python 全量 81 项通过。
- 变异反向验证：临时让保存写回明文 → 加密断言失败；恢复后通过。
- 真实兼容：读取本机现有 `%LOCALAPPDATA%\AIspider\zhongtong\login-state.json` 能解密并统计 cookie 数量与关键 cookie 布尔值，迁移后文件不再含明文 cookie 名/值，日志不出现任何值；随后真实冷启动/只读恢复验证一次（不发送消息）。
- 回归：Node 163 pass、Python 81 OK、`npm.cmd run build` 退出 0、`npm.cmd run desktop:smoke` PASS 19、`ops:check` 提交后 `PASS 7 / SKIP 0`。

## 欠债
- 快照仅当前 Windows 用户可解密，复制到其他用户/机器无效；官网 cookie/安全策略变化仍可能失效；不加密浏览器 profile；真实崩溃续跑与人工时段闭环仍未复验。

# AIspider｜T2 + M｜开发第72轮：重启后恢复监控、对话与流程结果（D38-1 剩余部分）

## 范围
- `src/taskStore.ts`：任务记录新增可选 `target`（业务标识）；新增浏览器安全的纯函数模块 `src/monitorSnapshot.ts` 导出 `latestMonitor(list, target)`，从历史中取最新一条属于当前业务且带阶段/步骤/对话/结果的记录，返回阶段、步骤、对话副本、结果副本与对应界面状态（完成/待人工接管/已停止/异常/待命），没有则返回 undefined。
- `desktop/main.ts`：新流程记录写入 `target`；冒烟预置一条最新的已完成记录 `smoke-done-task`，启动后验证监控区恢复状态、执行步骤、对话记录与结果；清空历史后验证界面回到待命且不再显示恢复内容。
- `desktop/ui.ts`：启动并按上次业务恢复配置后，从历史恢复上次监控阶段、步骤、对话、结果与状态并写一条日志「已从本机历史恢复上次监控与结果」；清空历史成功后清空监控与结果并回到待命；新流程启动、切换业务沿用既有重置逻辑。
- `tests/task-store.test.ts`：新增 `latestMonitor` 用例。

## 不做
- 不恢复正在运行的流程、不自动继续或自动发送；不持久化运行日志全文、不恢复实时画面；不改历史文件格式版本、不跨机器迁移、不加密；不改模型调用监控与任务配置保存。

## 验收
- 先红后绿：`node --test tests/task-store.test.ts` 在实现前因缺少 `latestMonitor` 导出失败；实现后通过，全量 `npm.cmd test` 163 pass / 0 fail。
- 变异反向验证：临时让 `latestMonitor` 忽略 `target` 或忽略 `result` → 用例失败；恢复后通过。
- 冒烟：`npm.cmd run desktop:smoke` 通过，新增启动恢复断言（`流程完成`、步骤、两行恢复对话、结果「完成 · 已恢复结果」）与清空历史后界面回到待命且不再显示恢复内容断言。
- 回归：Node 163 pass、Python 78 OK、`npm.cmd run build` 退出 0、`npm.cmd run desktop:smoke` PASS 19、`ops:check` 提交后 `PASS 7 / SKIP 0`。

## 欠债
- 运行日志与实时画面仍不跨重启保存；仅恢复最近一条匹配业务的历史快照，不恢复进行中的流程；历史任务仍仅本机 JSON、不加密、不跨机器；真实中通页崩溃续跑复验仍未做。

# AIspider｜T2 + M｜开发第71轮：历史任务清理入口（D43-1 本地部分）

## 范围
- `src/taskStore.ts`：新增 `clear()`，存在有效历史记录时原子写入空数组并返回 true，无记录或文件不可读时返回 false；不影响保存上限、倒序读取与断点恢复。
- `desktop/main.ts`：新增 `historyClear` 处理器，任务运行中或检测中拒绝并提示「任务运行中，暂不可清空历史任务」，否则调用 `tasks.clear()`。
- `desktop/preload.ts`/`desktop/ui.ts`/`desktop/style.css`：历史任务区新增「清空历史」按钮（无历史时禁用），需二次点击确认（首次点击仅改文案为「再点确认清空历史」，不删除），二次点击后清空并写日志「历史任务已清空」或「没有可清空的历史任务」，刷新历史区、取消「我已核对」勾选；切换业务时重置确认状态。
- `tests/task-store.test.ts`：新增清空用例；`desktop/main.ts` 冒烟在历史异常详情检查后验证首点不执行、二次清空后历史区显示「暂无历史任务」且冒烟任务文件为空数组。

## 不做
- 不做历史任务跨机器迁移或加密；不自动清理；不改断点恢复、任务保存上限与模型调用记录；不改真实中通发送与登录逻辑。

## 验收
- 先红后绿：`node --test tests/task-store.test.ts` 在实现前因 `store.clear is not a function` 失败；实现后通过，全量 `npm.cmd test` 162 pass / 0 fail。
- 变异反向验证：临时让 `clear()` 不写文件直接返回 true → 用例失败；恢复后通过。
- 冒烟：`npm.cmd run desktop:smoke` 通过，新增断言覆盖首点仅改文案且记录仍在、二次清空后 `window.desk.history()` 为空、界面「暂无历史任务」、日志「历史任务已清空」、冒烟任务文件内容为空数组。
- 回归：Node 162 pass、Python 78 OK、`npm.cmd run build` 退出 0、`npm.cmd run desktop:smoke` PASS 18、`ops:check` 提交后 `PASS 7 / SKIP 0`。

## 欠债
- 真实中通页「崩溃→重启→核对→继续」复验仍需真实会话与人工核对；历史任务仍仅本机 JSON、不跨机器迁移、不加密；清空不可恢复且不自动清理。

# AIspider｜T2 + M｜开发第70轮：中通对话读取布局安全守卫（D33-1）

## 范围
- `src/targets/zhongtong.ts`：新增 `checkLayout` 布局守卫并接入自动流程历史读取与 CLI `read`；读取对话时向扫描请求气泡几何信息（`bubbles:true`）；若任一行气泡被校准区域截断（`clipped`），或方向提示与位置阈值冲突（`hint=客服` 且 `x>0.69`、`hint=我方` 且 `x<0.48`），立即停止并提示「页面布局或缩放与校准不一致，已停止（请恢复浏览器默认缩放并最大化窗口后重试）」，不发送消息、不自动重试；流程内该错误按既有安全暂停返回人工接管原因。
- `src/targets.ts`：`readText` 增加可选 `bubbles` 参数，仅中通读取开启，其他业务不变。
- `src/engine.ts`：`recognize` 增加可选 `extra` 合并到扫描参数，`area` 始终由调用方指定不被覆盖；仅中通流程读取传入 `bubbles:true`。
- `tests/target.test.ts`：新增 D33-1 用例覆盖截断、方向冲突、正常通过、流程安全暂停与 CLI 抛出，并断言扫描携带 `bubbles:true`。

## 不做
- 不做任意窗口尺寸/缩放下的自适应区域与角色阈值推导；不改中通固定区域比例、角色阈值、发送与等待逻辑、Python 桌面实现、登录与发布包；不自动调整浏览器缩放；不提交、不推送前先跑回归。

## 验收
- 先红后绿：`node --test tests/target.test.ts tests/engine.test.ts` 在实现前因缺少 `checkLayout` 导出失败；实现后 37 pass / 0 fail；全量 `npm.cmd test` 161 pass / 0 fail。
- 变异反向验证：临时禁用 `clipped` 判断 → D33-1 用例失败；恢复后临时禁用两条 `hint` 冲突判断 → D33-1 用例失败；恢复后通过。
- 真实本机只读验证：`npm.cmd start -- zhongtong` 从登录快照恢复进入真实客服（无需扫码），`npm.cmd start -- zhongtong read` 以 `bubbles:true` 扫描真实对话返回 13 条且无布局误报；`.\stop.cmd` 关闭专用浏览器 8 个进程。
- 回归：`npm.cmd test` 161 pass、Python 78 OK、`npm.cmd run build` 退出 0、`npm.cmd run desktop:smoke` PASS 18、`ops:check` 提交后 `PASS 7 / SKIP 0`。

## 欠债
- 任意窗口尺寸/缩放的自适应定位仍未实现：当前在非最大化或缩放异常时明确停止并提示恢复默认缩放/最大化，不静默漏读；OCR 路径不返回气泡几何字段，仅依赖原有规则与停止条件；未在真实页面主动制造缩放/非最大化来验证拦截（避免改动真实客服页面缩放），真实拦截以单测与变异验证为准。

# AIspider｜T2 + M｜开发第69轮：模型监控费用拆分、导出与历史脱敏清理（D44-1）

## 范围
- `src/modelLog.ts`：新增可选输入/输出 Token 记录字段（`inputTokens`/`outputTokens`）与拆分计价 `estimateCallCost`（输入/输出单价可用 `*_INPUT_PRICE_PER_MILLION`、`*_OUTPUT_PRICE_PER_MILLION` 覆盖，未设置时回落服务单价或默认单价；仅当输入与输出 Token 均已知时按拆分计价，否则按总 Token 估算）；`readModelCalls` 汇总输入/输出 Token 并在旧记录缺费用时按拆分或总量补算；新增 `exportModelCalls`（UTF-8 BOM CSV，脱敏字段，默认导出到日志同目录 `exports/`）、`sanitizeModelLogFile`（历史文件重写为脱敏有效行、丢弃坏行）、`clearModelCalls`（删除日志文件）。
- `src/dify.ts`：DeepSeek 与 Dify 对话接口在服务返回 `prompt_tokens`/`completion_tokens` 时写入输入/输出 Token；未返回时保持只写总 Token。
- 工作台 `desktop/preload.ts`/`desktop/main.ts`/`desktop/ui.ts`/`desktop/style.css`：模型调用监控区展示输入/输出 Token 与拆分费用；新增「导出 CSV」「脱敏历史」「清空记录」三个按钮，后两者需二次点击确认（首次点击仅改文案提示，二次点击才执行），操作结果写入运行日志并刷新监控。
- `tests/model-maintenance.test.ts`：新增先红用例覆盖拆分计价与记录、CSV 导出、历史脱敏重写与清空；同步 `tests/model-monitor.test.ts` 汇总期望与 `desktop/main.ts` 冒烟断言。

## 不做
- 不接入真实计费对账接口，不承诺估算费用等于账单；不改变脱敏规则、单字段 1000 字符截断与模型请求/拦截/发送边界；不加密历史文件；不自动定时清理；不改登录、流程、任务历史、发布包与第二台机器项；不提交、不推送。

## 验收
- C69-1 单测先红后绿：`node --test tests/model-maintenance.test.ts` 在实现前因缺少 `estimateCallCost`/`exportModelCalls`/`sanitizeModelLogFile`/`clearModelCalls` 导出失败，实现后 `# tests 4 / # pass 4 / # fail 0`；`tests/model-monitor.test.ts` 汇总断言含输入/输出 Token 字段并全部通过。
- C69-2 变异反向验证：临时令 `estimateCallCost` 忽略拆分单价（改用总 Token 估算）→ C69-1 用例失败；临时让 `sanitizeModelLogFile` 不脱敏直接写回 → C69-3 用例失败；恢复后均通过。
- C69-3 真实本机验证：用临时日志文件（含未脱敏原文、坏行与一条已脱敏行）经工作台真实界面按钮完成「导出 CSV」→「脱敏历史（二次点击）」→「清空记录（二次点击）」，核对导出文件存在且无敏感原值、历史文件重写后无敏感原值、清空后日志文件消失且界面显示「暂无调用记录」；首次点击不执行清空/脱敏（仅文案变为确认提示）。
- C69-4 回归：`npm.cmd test` 全量通过、Python 单测通过、`npm.cmd run build` 退出 0、`npm.cmd run desktop:smoke` 全部 PASS、`ops:check` 提交后 `PASS 7 / SKIP 0`。

## 欠债
- 费用仍为按单价估算，不区分缓存/推理等计费项、不对账；输入/输出 Token 仅在服务返回时记录，Dify 工作流若只返回总 Token 仍只按总量估算；历史脱敏清理需手动点击，不自动执行；导出文件为本地明文（已脱敏）不自动删除。

# AIspider｜T2 + M｜开发第68轮：真实中通开场菜单过滤与非人工时间停止（D36-1/D55-1）

## 范围
- `src/targets/zhongtong.ts`：快速回复菜单补充「查件/费用/寄件/会员/不送货上门/网点态度差/快递丢失」，流程历史读取统一过滤菜单行，避免菜单加载被误判为对话改变或未知发言。
- `src/safety.ts`：新增非人工服务时间识别 `offline`（非人工时间、人工服务时间区间、暂时无法接通人工）。
- `src/flow.ts`：收到非人工服务时间提示立即人工接管并停止，不重复请求人工。
- `tests/target.test.ts`、`tests/safety.test.ts`：新增先红用例，覆盖菜单加载后首次发送与非人工时间停止。

## 不做
- 不伪造人工回复，不在非人工服务时间反复请求人工，不发送测试或非正常咨询文本；不改登录等待/快照逻辑；不改模型调用、发布包与第二台机器项；不提交、不推送。

## 验收
- C68-1 单测先红后绿：新增「真实客服页：开场前快速回复菜单加载不阻断首次发送」，修复前 `clicks=0` 断言失败，修复后通过（1 次点击、发送 1 条人工客服、离线提示后停止且不重发）。
- C68-2 变异反向验证：移除 `src/flow.ts` 的 `offline` 分支后定向用例失败（`/非人工服务时间/` 不匹配），恢复后通过；安全分类补充 `offline` 断言。
- C68-3 真实中通复验（2026-12-25 00:13）：复用已登录客服窗口，真实发送 1 次「人工客服」并回读成功，收到非人工时间提示后以「当前非人工服务时间，未接通人工客服，请人工服务时间再试」停止，`transferAttempts=1`、`sent=["人工客服"]`，未重复请求人工。
- C68-4 D55-1 真实验证：关闭专用浏览器（`.\stop.cmd` 关闭 9 个进程）后执行 `npm.cmd start -- zhongtong`，从登录快照恢复（补回 cookie 4、已有 6，关键 cookie `OFFICIAL_TOKEN=True`、`customerId=True`），无需扫码进入 `kf.zto.com` 并保存登录态；扫码登录等待期间真实日志出现失焦暂停与切回继续核验。
- C68-5 回归：`npm.cmd test` 156/156、Python 78 OK、`npm.cmd run build` 退出 0、`desktop:smoke` PASS 18、`ops:check` 提交后 `PASS 7 / SKIP 0`。

## 欠债
- D36-1 真实「转人工→咨询→人工回复」需在中通人工服务时间 8:30–21:00 复验；本次 00:13 属非人工时段，已真实验证转人工发送、非人工时间识别与不重发，未伪造人工回复。
- 菜单与异常文案仍按已见文本匹配，后续真实页面新增文案需补规则与用例。
- D50-1 第二台机器与 `--no-runtime` 目标机启动验证仍待设备。

# AIspider｜T2 + M｜开发第67轮：任务配置本地持久化（D38-1）

## 范围
- 新增 `src/taskConfig.ts`：定义 `TASK_CONFIG_KEY='aispider.taskConfig.v1'` 与 `parseTaskConfig(raw, targets)`，逐项校验目标业务、识别策略、咨询目标、快递单号、最大轮次（1–50）、回复超时（5–300），损坏 JSON、非对象、未知业务或非法字段逐项丢弃。
- `desktop/ui.ts` 启动加载业务后从 `localStorage` 恢复配置（无有效保存时仍默认中通客服），并在目标业务、识别策略、咨询目标、快递单号、最大轮次、回复超时变化时保存。
- `package.json` 的 `test` 脚本固定 `--test-concurrency=4`，避免默认高并发下 `tests/target.test.ts` 子进程输出反序列化偶发失败。

## 不做
- 不持久化实时监控、对话记录与流程结果（仍为内存瞬态，重启清空）；不改业务流程、采集逻辑、权限与接口；不跨机器同步配置；不连接真实客服、不调用模型；不提交、不推送。

## 验收
- C67-1 单测先红后绿：新增 `tests/task-config.test.ts` 4 条（空值/坏 JSON/非对象、合法配置完整恢复、未知业务与非法字段逐项丢弃、轮次与超时边界 1/50 与 5/300）；实现前 `ERR_MODULE_NOT_FOUND` 退出 1，实现后 `# tests 4 / # pass 4 / # fail 0`。
- C67-2 变异反向验证：把 `turns` 上限 `n<=50` 改为 `n<=500`，执行 `node --test tests/task-config.test.ts` → `not ok 3 - C67-3`、`# tests 4 / # pass 3 / # fail 1` 退出 1；恢复后 4/4。
- C67-3 真实工作台跨重启：用独立 `--user-data-dir` 启动工作台，设置中通客服/`ocr`/咨询目标「查询网点电话」/快递单号 `ZT123456`/最大轮次 `12`/回复超时 `90`，经 CDP `Browser.close` 优雅关闭；同一配置目录重启后六项全部恢复一致。
- C67-4 真实工作台业务选择与损坏回退：切换到记事本并重载页面后仍为记事本；把存储写成 `{bad json` 后重载回退为中通客服/`auto`/空目标与单号/`8` 轮/`60` 秒，且无页面报错。
- C67-5 回归：`npm.cmd test` 155/155、Python 78 OK、`npm.cmd run build` 退出 0、`desktop:smoke` 退出 0、`ops:check` 提交后 `PASS 7 / SKIP 0`。

## 欠债
- 实时监控、对话记录与流程结果仍不持久化（重启清空）；任务配置仅保存在本机 Electron profile 的 `localStorage`，不跨机器/不加密；开发67 改动与文档未提交、未推送。

# AIspider｜T2 + M｜开发第66轮：引擎窗口聚焦等待重试与超时真实验证（D47-1 部分）

## 范围
- 用真实 worker 与普通 Edge 窗口（临时配置目录、打开 `https://example.com/`，非中通、非真实客服）验证 `createEngine(driver).locate(target,{mode:'focus',...})` 的等待、重试成功与超时失败两条路径。
- 不修改业务代码，不连接真实客服、不发送消息。

## 不做
- 不验证中通专用浏览器归属、最大化一次与标签选择等中通专属 focus 分支；不接入或调用视觉模型（本机未配置视觉模型密钥）；不提交、不推送。

## 验收
- C66-1 等待并重试成功：先发起 `locate({title:'Edge|Chrome',className:'Chrome_WidgetWin_1',host:'example.com'},{mode:'focus',timeoutMs:20000,pollMs:500,retry:...})`，约 1.2 秒后启动临时 Edge 窗口；返回 `{"mode":"focus","attempts":3}`，耗时 3400 ms，日志 `窗口定位完成`。
- C66-2 前台确认：成功后前台窗口为 Edge（`GetForegroundWindow` 标题 `无标题 - 用户配置 1 - Microsoft Edge`，地址栏匹配 `example.com`）。
- C66-3 超时失败：目标 host `no-such-host.invalid`、`timeoutMs:1300`、`pollMs:300`，抛出 `等待目标窗口超时，停止且不重复操作`，耗时 1340 ms，无后续操作。
- C66-4 清理与回归：临时 Edge 进程树与临时配置目录已删除；临时脚本/日志已删除；未改业务代码；`ops:check` 提交后保持 `PASS 7 / SKIP 0`。

## 欠债
- 中通专用浏览器 focus 分支（进程归属、最大化一次、标签切换）仍未真实验证；视觉模型识别仍未接入/未验证；D47-1 保持部分完成；开发66 文档未提交、未推送。

# AIspider｜T2 + M｜开发第65轮：真实 DeepSeek 调用验证（D49-1 收尾）

## 范围
- 使用本机 `.local-keys/DeepSeek.bin` 经 Electron `safeStorage` 解密得到的真实密钥，直接调用 `src/dify.ts` 的 `workflowModel('请只回复：OK','DeepSeek',key)` 一次，验证真实 DeepSeek 端点、请求格式与输出拦截。
- 不连接真实客服、不发送消息、不修改业务代码或密钥文件。

## 不做
- 不通过工作台 UI 模型步骤验证 DeepSeek（工作台模型适配器优先使用已保存的 Dify 密钥，本次不删除或改动 Dify 密钥）；不做多次重试；不记录或输出密钥明文。

## 验收
- C65-1 密钥解密：`ENCRYPTION_AVAILABLE true`、`KEY_LOADED true 35`（仅打印前缀与长度，不打印密钥）。
- C65-2 真实调用成功：`DEEPSEEK_OUT "OK" MS 921`，输出通过 `outputIssue` 拦截检查。
- C65-3 不改业务代码、不改密钥文件、不连接真实客服；临时入口与产物已删除，无 Electron 残留进程；`ops:check` 保持 `PASS 7 / SKIP 0`（文档提交后）。

## 欠债
- 工作台 UI 在同时存在 Dify 密钥时优先调用 Dify，DeepSeek 仅通过直接调用 `workflowModel` 验证；D49-1 全部可本机验证项完成；D41-1/D43-1/D47-1/D33-1 与需要授权/第二台机器的项仍在欠债表。

# AIspider｜T2 + M｜开发第64轮：记事本菜单/按钮真实点击与 UIA 正文读取验证（D49-1 剩余项）

## 范围
- 给记事本插件声明动作区 `actArea:[0,0,1,1]`，使操作模式可点击正文区外的菜单栏与窗口按钮；读取区域保持 `[0,.16,1,.93]` 不变。
- 在真实记事本（含两行正文）上用工作台验证：仅 UIA 读取正文、自动策略读取正文、点击 MenuItem「查看(V)」、点击 Button「最大化」；不连接真实客服、不调用模型。

## 不做
- 不实现记事本 UIA 正文读取（UIA 只暴露 Edit 控件名「文本编辑器」，正文仍走 OCR 兜底）；不点击菜单内会修改文档或设置的子项；不提交、不推送。

## 验收
- C64-1 单测先红后绿：`tests/plugin.test.ts` C24-1 断言记事本 `actArea` 为 `[0,0,1,1]`，改测试后先跑失败（`# tests 4 / # pass 3 / # fail 1`），实现后 `4 pass / 0 fail`，构建退出 0。
- C64-2 仅 UIA 读取：日志 `启动只读流程 · notepad · uia`、`真实读取完成 · UIA · 0 条`，变量 `body =`（空）；说明记事本正文不在 UIA Text 项中。
- C64-3 自动策略读取：日志 `真实读取完成 · UIA → 本地 OCR · 2 条`，变量 `body` 为两行正文 OCR 结果。
- C64-4 菜单点击：日志 `核对点击目标 · MenuItem · 查看(V)` → `已点击 · 查看(V)` → `完成 · 步骤 4 · 模型调用 0 次`；点击后可见弹出菜单窗口 1 个，ESC 后为 0 个。
- C64-5 按钮点击：日志 `核对点击目标 · Button · 最大化` → `已点击 · 最大化` → `完成 · 步骤 4 · 模型调用 0 次`；点击后记事本为最大化，恢复后为非最大化。
- C64-6 回归：`npm.cmd test` 151/151、Python 78 OK、`npm.cmd run build` 退出 0、`desktop:smoke` 退出 0、`ops:check` `PASS 6 / SKIP 1`（文档未提交）；四条临时保存流程全部删除，未连接真实客服、未发送消息、未调用模型。

## 欠债
- 记事本正文 UIA 读取不支持，仅 OCR 或 `auto` 兜底；`仅 UIA` 对记事本正文返回 0 条；真实 DeepSeek 调用仍未验证；开发64 改动与文档未提交、未推送。

# AIspider｜T2 + M｜开发第63轮：记事本操作流程异常与守卫路径真实验收（D49-1 剩余项）

## 范围
- 在本地真实记事本上（不连接真实客服、不调用模型、不改业务代码）用工作台操作模式验证四类异常/守卫路径：
  - 运行中停止：流程读取 → 等待 8 秒 → 输入；倒计时结束并完成读取、进入等待后点击「停止编排」；
  - 倒计时取消：5 秒切窗倒计时期间点击「停止编排」；
  - 运行中失焦：读取 → 等待 8 秒 → 输入；进入等待后把工作台切回前台；
  - 输入框标识缺失：读取 → 输入并指定不存在的 `field`。

## 不做
- 不连接真实中通客服、不发送消息、不调用真实模型；不新增超时失败机制（流程编排的 `wait` 是固定等待，没有失败超时语义）；不点记事本区域外的菜单/窗口按钮；不提交、不推送。

## 验收
- C63-1 运行中停止：日志出现 `目标已绑定，正在本地读取`、`真实读取完成 · UIA · 4 条`、`固定操作 read-1 · read`，随后 `流程已停止`；未出现 `已输入`，记事本状态栏保持 `第 1 行，第 1 列`。
- C63-2 倒计时取消：日志停在 `5 秒后真实运行`/`4 秒后真实运行`，未出现 `目标已绑定` 或任何固定操作；记事本状态栏保持 `第 1 行，第 1 列`。
- C63-3 运行中失焦：读取与等待完成后，输入步骤报 `失败：固定操作 input-1 失败：前台窗口改变，已停止`；未出现 `已输入`，记事本状态栏保持 `第 1 行，第 1 列`。
- C63-4 输入框标识缺失：读取完成后输入步骤报 `失败：固定操作 input-1 失败：未找到输入框标识：不存在的字段`；未出现 `已输入`，记事本状态栏保持 `第 1 行，第 1 列`。
- C63-5 四类流程均无重试、无后续动作；四条临时保存流程全部删除；未改业务代码，`npm.cmd test` 151/151、Python 78 OK、构建退出 0、桌面冒烟退出 0、`ops:check` `PASS 6 / SKIP 1`（文档未提交）。

## 欠债
- 流程编排无独立超时失败路径；本次只验证等待期间停止与失焦；记事本菜单/按钮点击、真实 DeepSeek 调用、记事本 UIA 文档正文读取仍未验证；开发63 文档未提交、未推送。

# AIspider｜T2 + M｜开发第62轮：完整运行时发布包本机隔离目录启动验收（D50-1）

## 范围
- 重新生成含完整 `.venv` 与 Electron 运行时的 `release/AIspider-1.0.0`（`npm.cmd run release`，含 Node、Python、构建与桌面冒烟检查）。
- 将发布包复制到工作区外隔离目录 `%TEMP%\aispider-release-check\AIspider-1.0.0`，从该目录验证启动器 `AIspider.cmd`、打包 Electron、打包 `.venv` Python 与打包 worker 可独立工作，验证后关闭进程并清理隔离目录。
- 同步 README 欠债表与基线中 D50-1、发布包生成状态。

## 不做
- 不在第二台物理或虚拟机复验跨机启动；不连接真实中通客服、不发送消息、不调用真实模型；不修改业务代码；不做安装包、签名、自动更新或 CI 远端发布；不提交、不推送。

## 验收
- C62-1 `npm.cmd run release` 首次在整目录重命名阶段报 `EPERM` 退出 1（已记录并清理中间目录）；重跑退出 0，输出 `运行时：已复制`，Node `pass 151 / fail 0`、Python `Ran 78 tests OK`、构建退出 0、桌面冒烟 `PASS 18`。
- C62-2 发布包复制到工作区外隔离目录共 5470 个文件、668.5 MB；从该目录执行 `AIspider.cmd` 后 4 个 `electron.exe` 进程路径均在隔离目录内，主窗口标题为 `AIspider · 采集工作台`；关闭后隔离目录相关 Electron 残留进程为 0。
- C62-3 隔离目录内 `.venv\Scripts\python.exe -c "import pywinauto, PIL"` 输出 `venv-import-ok`；用隔离目录内 Python 运行打包 `python/worker.py` 并发送 `{"id":1,"action":"ping"}` 返回 `{"id": 1, "result": "就绪"}`。
- C62-4 验证结束后隔离目录已删除（`temp-cleaned=True`），未连接真实客服、未发送消息、未调用模型。
- C62-5 无业务代码改动；`npm.cmd run ops:check` 输出 `PASS 6 / SKIP 1`（改动未提交）。

## 欠债
- 仍未在第二台机器复验完整运行时包与 `--no-runtime` 包；发布包 668.5 MB、未签名、无安装包/自动更新/CI 远端发布仍属 D50-2；真实发布首跑出现 Windows 整目录重命名 `EPERM`，已记录并重跑通过；改动未提交、未推送。

# AIspider｜T2 + M｜开发第61轮：欠债状态同步与记事本操作模式真实端到端验证（含记事本标题脏标记守卫修复）

## 范围
- 同步 README 欠债与未验证项状态：D56-1 已随提交 `ac3e1e7` 提交并推送，降级为仅余真实 cmd 中文日志观感复看。
- 在本地记事本（安全窗口，不连接真实客服、不调用模型）用工作台流程编排操作模式完成真实端到端：读取状态栏 → 输入 30 字 → 读取 → 核对并点击 Edit 控件 → 再读取；另做两条真实拒绝路径：输入框非空时拒绝输入、点击目标缺失时拒绝点击。
- 修复真实首跑发现的问题：Win11 记事本修改后标题前会增加 `*`，原窗口守卫在输入第一个字符后报“窗口标题改变，已停止”。为记事本绑定目标增加可选 `dirtyMark:true`，窗口守卫仅对该目标允许标题前增加单个 `*`，其余标题变化与未声明目标仍立即停止。

## 不做
- 不连接真实中通客服、不发送真实消息、不调用真实模型；不改中通目标、动作区与流程引擎；不新增依赖；不提交、不推送代码。

## 验收
- C61-1 插件绑定：`node --test tests/plugin.test.ts` 4/4 通过，记事本绑定目标带 `dirtyMark:true`。
- C61-2 窗口守卫单测：`python -B -m unittest tests.test_guard -v` 3/3 通过（允许脏标记前导 `*`、其他标题变化仍停止、未声明 `dirtyMark` 的目标不允许）。
- C61-3 先红记录：实现前 `tests.test_guard` C61-1 报 `ValueError: 窗口标题改变，已停止` 退出 1；插件测试报 `not ok 1 ... dirtyMark: true`、`# pass 0 / # fail 1`；真实记事本首跑在输入步骤报 `固定操作 input-1 失败：窗口标题改变，已停止`（已写入首字符，样例丢弃并重置）。
- C61-4 真实端到端（修复后）：工作台 `electron dist/main.mjs --remote-debugging-port=9334`，选记事本 + `auto`，操作模式并勾选确认，7 步流程（读取 → 输入 `AIspider OPERATE TEST 20261223` → 等待 → 读取 → 点击「文本编辑器」Edit → 等待 → 读取）输出 `已输入 · 30 字`、`核对点击目标 · Edit · 文本编辑器`、`已点击 · 文本编辑器`、`完成 · 步骤 7 · 模型调用 0 次`；变量 `before=第 1 行，第 1 列 100% Windows (CRLF) UTF-8`，`typed=clicked=第 1 行，第 31 列 100% Windows (CRLF) UTF-8`。
- C61-5 真实拒绝路径：同一非空记事本上输入步骤报 `输入框非空或内容不合规` 停止；点击不存在 Button 报 `目标缺失或不唯一，停止操作` 停止；均无后续动作、无重试；临时流程全部删除。
- C61-6 回归：`npm.cmd test` 151/151；Python `Ran 78 tests OK`；`npm.cmd run build` 退出 0；`npm.cmd run desktop:smoke` 退出 0；`npm.cmd run ops:check` 输出 `PASS 6 / SKIP 1`（改动未提交）。

## 欠债
- 操作模式在真实记事本仅验证 7 步成功链路与输入/点击两条拒绝路径；停止、超时、点击后目标变化未逐项真实验证；记事本仅点击 Edit 控件，菜单与窗口按钮位于记事本区域外未点击。
- 真实中通客服维持单次授权结论不再连接；真实 DeepSeek 调用、记事本 UIA 文档正文读取仍未验证；改动未提交、未推送。

# AIspider｜T2 + M｜开发第60轮：流程编排第三轮（单次授权真实中通客服流程验证与动作区修复）

## 范围
- 工作台插件支持可选动作区 `actArea`：中通客服声明动作区 `[.2,.74,.98,1]`（底部输入框与发送按钮），读取仍使用对话区 `[.2,.22,.97,.74]`；流程真实运行的操作（点击/输入）改用动作区，`registry.list()` 不向界面暴露 `actArea`。
- 在用户单次授权下对真实中通客服完成一次操作流程验证：先只读确认目标页底部存在输入框与「发送」按钮，再运行固定 7 步流程（读取 → 等待 → 输入正常咨询文本「你好，请问网点电话是多少？」→ 等待 → 按按钮角色核对并点击「发送」→ 等待 → 再读取），失败不自动重试、不自动重发。
- 发送前后分别核对输入框与对话记录，回读结果写入流程变量；结束后删除临时流程并由人工关闭专用浏览器，不再次连接真实客服。

## 不做
- 不进行第二次真实发送或额外真实客服连接；不做多轮对话、转人工、自动回复闭环或故障注入真实验证。
- 不新增依赖，不改 Python 点击/输入实现，不改旧流程引擎与业务采集流程，不提交、不推送代码。

## 验收
- C60-1 动作区声明：`node --test tests/plugin.test.ts` 4/4 通过，中通 `actArea` 为 `[.2,.74,.98,1]`、记事本未声明 `actArea`、插件列表不含 `actArea`。
- C60-2 变异反向验证：临时把中通 `actArea` 改为 `[0,0,1,1]`，`node --test tests/plugin.test.ts` 退出 1，`not ok 2 - C24-1 ...`、`# tests 4 / # pass 3 / # fail 1`；恢复后 4/4 通过。
- C60-3 真实中通流程（2026-12-23 15:02:52–15:03:07，仅一次）：日志依次出现 `启动操作流程 · zhongtong · ocr`、`已复用中通客服窗口，输入控件已就绪`、`目标已绑定，正在本地读取`、`已输入 · 13 字`、`核对点击目标 · Button · 发送`、`已点击 · 发送`、`完成 · 步骤 7 · 模型调用 0 次`；变量 `before` 为空、`after` 含咨询原文与客服回复；发送前输入框为空且对话消息数为 0，发送后输入框为空、消息数为 1 且包含 `12月23日15:02`、咨询原文与回复。
- C60-4 准备阶段记录：首次由工作台启动专用浏览器后页面未被确认为中通客服入口，日志提示“请本人登录中通后继续”并最终报“当前页面不是已确认的中通客服入口，已停止”，该次未点击、未输入、未发送；复用同一浏览器只读进入后显示登录状态快照恢复成功。
- C60-5 回归：`npm.cmd test` 151/151；Python 75 OK；`npm.cmd run build` 退出 0；`npm.cmd run ops:check` 输出 `PASS 6 / SKIP 1`；`npm.cmd run desktop:smoke` 首跑因既有偶发前台焦点失败退出 1，立即重跑退出 0 且关键项全部 PASS。

## 欠债
- 中通动作区与「发送」按钮角色仅经本次一次真实验证，页面改版或缩放后需重新只读确认控件。
- 真实中通仅验证单向一次咨询与回复回读，未在真实页面验证停止/超时/按钮禁用等异常路径；未做真实记事本 click/input 端到端；未做真实 DeepSeek 模型调用。
- 流程编排最初编码前的红证据仍未单独留存，本轮红证据为插件断言的真实变异；工作区改动未提交、未推送。

# AIspider｜T2 + M｜开发第59轮：流程编排第二轮（真实 click/input、确认与守卫、流程持久化）

## 范围
- 流程真实运行操作模式接入 `click` 与 `input`：启动前与每次操作前检查人工确认、运行模式与控制状态；点击前重新核对目标文字/角色（OCR 回退时核对文字），输入前核对目标输入框仍存在且标识文字匹配，目标变化即拒绝执行。
- 操作参数先经白名单校验：点击文字非空且不超过 100 字、角色仅限文本/按钮/输入框等固定集合；输入文字非空且不超过 500 字、无控制字符，可选输入框标识不超过 50 字；拒绝多余字段。
- 流程定义本地 JSON 持久化：修改/删除原子写入，最多保存 50 个；支持保存、列出、加载、删除；损坏、重名、非法名称明确报错且不覆盖原文件。
- 工作台流程编排增加保存/加载/删除、运行模式选择、操作模式确认勾选、真实运行/停止与真实运行日志/变量/结果展示。

## 不做
- 不连接真实中通客服、不执行真实点击或输入、不发送消息；真实 click/input 仅做逻辑、Python 既有能力与冒烟守卫验证，留待用户另行单次授权。
- 不新增依赖，不改 Python 点击/输入实现，不改旧流程引擎的离线语义，不自动重试失败动作。

## 验收
- C59-1 守卫与参数：`node --test tests/workflow-run.test.ts` 9 条通过，含只读模式拒绝 click/input（含嵌套）、操作模式要求 `confirmed===true`、参数白名单、停止后不执行动作、分段等待响应停止。
- C59-2 持久化：`node --test tests/workflow-store.test.ts` 5 条通过，含默认路径与环境变量隔离、增删改查、非法输入不落盘、损坏不静默清空、最多 50 个。
- C59-3 桌面冒烟：`npm.cmd run desktop:smoke` 退出 0，输出 `PASS workflow persistence and live guards`，覆盖界面保存/加载/删除、只读拒绝点击、操作未确认拒绝、忙碌拒绝。
- C59-4 变异反向验证：临时改坏只读守卫、确认严格相等、点击参数白名单三处均使对应用例真实变红（`Missing expected exception`），恢复后全绿。
- C59-5 回归：`npm.cmd test` 151/151 通过；`npm.cmd run build` 退出 0；Python 75 测试 OK；`npm.cmd run ops:check` 输出 `PASS 6 / SKIP 1`。

## 欠债
- 真实 click/input 未在记事本或中通客服做端到端执行（需用户单次授权后先只读确认页面再验证）。
- 工作流纯逻辑最初编码前的红输出未单独留存，现有红证据为事后变异验证；改动未提交、未推送。

# AIspider｜T2 + M｜开发第58轮：流程编排第一轮（打通 IPC + 真实 read/wait/model + 记事本只读验收）

## 范围
- 主进程 IPC 接入流程真实运行：只读模式真实读取当前目标窗口、真实等待、调用真实 Dify/DeepSeek 模型，记录 `workflow` 模型调用日志；输出结果/日志/错误经事件回传工作台。
- 真实运行前倒计时提示切换目标窗口（记事本 5 秒）；运行中禁用步骤编辑并支持停止；结束后自动回到工作台。
- 修复 Windows 本地页面 IPC 来源校验因盘符大小写不同误报 `来源无效`。
- 只读验收使用记事本单次运行，不连接真实客服、不发送消息。

## 不做
- 第一轮不执行真实点击或输入、不修改 Python 识别/点击/输入实现、不改提示词与密钥管理、不做流程持久化与操作模式（在开发59接续）。

## 验收
- C58-1 只读会话：`node --test tests/workflow-run.test.ts` 中 read/wait/model 通过注入适配器顺序执行、变量正确、无 act 调用；未知模式拒绝。
- C58-2 模型适配：`node --test tests/workflow-model.test.ts` 4 条通过，覆盖 Dify/DeepSeek 真实接口格式、日志脱敏与 `workflow` 操作记录、思考标记拦截、缺密钥/空提示/超长/HTTP 错误。
- C58-3 真实记事本只读验收：启动真实应用（`electron dist/main.mjs --remote-debugging-port=9333`），在记事本打开含 `Alspider READONLY ACCEPTANCE` 与 `ORDER 20261223 TEST OK` 的样例，界面选记事本+OCR，运行 read（区域 0,0,1,1）→wait 500ms→model（提示含 `{{text}}`）；结果 `完成 · 步骤 3 · 模型调用 1 次`，`text` 含样例内容，Dify 真实返回非空 `[MANUAL]`（同流程早前一次返回 `人工客服`），监控日志含 `operation=workflow`、`status=ok`、`tokens`。
- C58-4 桌面冒烟：`npm.cmd run desktop:smoke` 退出 0，含 `PASS workflow visual editor and offline run` 与真实运行守卫检查。
- C58-5 回归：`npm.cmd test` 151/151、Python 75 OK、`npm.cmd run build` 退出 0、`ops:check` PASS 6 / SKIP 1。

## 欠债
- 真实模型验收仅命中 Dify（DeepSeek 仅单测 mock）；真实 UIA 自动读取记事本只拿到状态栏文本控件，文档正文需选 OCR 才能读到，本轮未改读取器。
- 未对真实中通客服做任何连接或操作；改动未提交、未推送。

# AIspider｜T2 + M｜开发第57轮：修复启动默认业务为记事本导致不跳浏览器

## 范围
- 工作台启动加载业务列表后，默认选中“中通客服”而不是首项“Windows 记事本”；列表无中通客服时仍回退首项。
- 桌面冒烟在切换业务前先断言默认选中项为中通客服，防止回归。

## 不做
- 不改“Windows 记事本”业务本身的绑定与倒计时行为，不改中通浏览器进入流程，不改 Python 侧。

## 验收
- C57-1 默认业务：`npm.cmd run desktop:smoke` 中导航用例先检查 `select.value==='zhongtong'` 再继续原断言；先红基线为 `Error: 默认业务不是中通客服或导航提示/独立检测按钮缺失`。
- C57-2 回归：`npm.cmd run build` 退出 0；`npm.cmd run desktop:smoke` 全部 PASS（含既有中通客服导航与 17 项冒烟）。
- C57-3 范围约束：仅改 `desktop/ui.ts`、`desktop/main.ts` 与本轮记录。

## 欠债
- 用户重启工作台后尚未现场确认“开始采集”会打开/切到专用浏览器，也未确认重启后 cmd 中文日志（开发56）现场观感；开发56/57 改动均未提交推送。

# AIspider｜T2 + M｜开发第56轮：修复 cmd 中 Python 日志乱码

## 范围
- Python 执行器（`-X utf8`）的中文 stderr 日志不再以原始 UTF-8 字节直接继承给 cmd；改为由 Node 按 UTF-8 解码后通过 `process.stderr` 输出，cmd 代码页 936 下中文日志可读。
- 保持 JSON Lines 协议、日志内容与 Python 侧行为不变；新增回归用例覆盖 UTF-8 中文 stderr 透传。

## 不做
- 不修改 cmd 代码页（不执行 `chcp`），不改 `python/` 日志内容与格式，不改业务逻辑与既有测试期望。

## 验收
- C56-1 中文 stderr 透传：`node --test tests/protocol.test.ts` 中新增用例将 UTF-8 中文日志字节经 `forwardStderr` 转发后得到原文，不再出现 GBK 误解码乱码。
- C56-2 协议回归：`node --test tests/protocol.test.ts` 2 pass（`ping` 仍返回 `就绪`）；`npm.cmd test` 133 pass；`npm.cmd run build` 退出 0。
- C56-3 范围约束：仅改 `src/worker.ts`、`tests/protocol.test.ts` 与本轮记录；不改 `python/`、不改启动脚本。

## 欠债
- 未在真实 cmd 窗口里复跑一次扫码登录流程观察现场中文日志（本轮通过解码单测与真实 worker 协议测试验证）；改动尚未提交与推送。

# AIspider｜T2 + M｜开发第55轮：README 演示截图、本地草稿隔离与 v1.0.0 公开推送

## 范围
- 用本机专用浏览器中的真实中通在线客服页面，在工作台选择「中通客服」执行一次只读「开始采集」演示；不点击「开始流程」、不向真实客服发送消息、不调用真实模型。
- 保存两张演示截图到 `docs/screenshots/` 并在 `README.md` 首页展示：工作台采集状态（已完成、实时画面、候选消息与日志）与对应的中通在线客服真实对话内容区；截图不含浏览器地址栏、令牌、手机号、订单号或私人会话。
- 更新 `local-notes.md` 为当前实现与验证基线，并把 `local-notes.md` 加入 `.gitignore`（本地保留、不推送）；`.gitignore` 同步忽略临时目录、构建产物并白名单 `docs/screenshots/*.png`。
- 按正经模式跑回归与巡检，初始化 Git 仓库、提交、打 `v1.0.0` 标签；用 `gh` 新建公开仓库 `fjw020205/AIspider` 并推送 `main` 与标签。

## 不做
- 不发送真实客服消息、不触发自动流程真实执行、不调用真实模型，不改动 `src/`、`python/`、`desktop/` 业务代码与既有测试。
- 不把 `.local-keys/`、`.venv/`、`node_modules/`、`release/`、`dist/`、`.screenshots/`、日志、登录快照、`local-notes.md` 纳入版本库。
- 不公开真实登录 URL、令牌、手机号、订单号、客户姓名等敏感信息；未验证的完整自动发送闭环不写成已通过。

## 验收
- C55-1 截图与首页：`docs/screenshots/workbench.png` 为真实工作台（选择中通客服、状态已完成、右侧实时画面与候选 3 条），`docs/screenshots/real-chat.png` 为对应真实对话页面内容区且已人工核对无敏感信息；`README.md` 首页引用两张图。
- C55-2 本地草稿隔离：`local-notes.md` 已更新且 `git check-ignore -q local-notes.md` 返回成功；`git status --porcelain` 不含本地草稿、`.local-keys/`、`.venv/`、`node_modules/`、`release/`、`dist/`、`.screenshots/`，包含 `docs/screenshots/` 下两张图片。
- C55-3 回归与巡检：`npm.cmd test` 132 pass、Python 单测 75 OK、`npm.cmd run build` 退出 0、`npm.cmd run desktop:smoke` 全部 PASS、`npm.cmd run ops:check` 提交后无未提交改动。
- C55-4 发布：本地 `main` 存在带说明的 `v1.0.0` 标签指向本轮提交；`gh repo view fjw020205/AIspider` 可见且为公开仓库，远程存在 `main` 与 `v1.0.0`，README 引用图片在远程可访问。

## 欠债
- 本次演示只证明只读采集与真实页面展示，不代表真实自动发送/转人工完整闭环；真实扫码登录等待修复后的本人复测仍待完成；公开仓库后续提交需继续检查不含隐私与密钥；未配置 CI 自动发布，安装包/签名/自动更新仍缺（见 D50-2）。

# AIspider｜T2 + M｜开发第54轮：修复 stop 未关闭专用浏览器窗口

## 范围
- 执行 `.\stop.cmd`（或 `tools\stop.ps1`）默认关闭工作台、Python 执行器与中通专用浏览器全部进程（含主进程与子进程），并确认无残留。
- 需要保留专用浏览器时使用 `-KeepBrowser`；旧参数 `-IncludeBrowser` 继续兼容为关闭浏览器；启动提示与 README 说明同步更新。

## 不做
- 不改变专用浏览器配置目录、登录快照、工作台与 Python 执行器关闭顺序；不关闭用户默认配置的普通 Edge/Chrome；不改业务代码与依赖。

## 验收
- C54-1 实测：存在运行中的中通专用浏览器（`--user-data-dir=...\AIspider\zhongtong\browser\msedge`）时执行 `.\stop.cmd`，输出包含“专用浏览器 N 个进程”，命令结束后按配置目录复查无任何 msedge/chrome 残留，浏览器窗口关闭。
- C54-2 保留开关：`-KeepBrowser` 时专用浏览器不计入关闭列表；旧 `-IncludeBrowser` 仍按关闭浏览器处理；`start.cmd` 与 `README.md` 说明与默认行为一致。

## 欠债
- 未在自动化测试中拉起真实 Edge 进程验证 `-KeepBrowser` 与 `-IncludeBrowser` 分支，仅静态核对与默认路径实测；用户下次重启工作台可一并复验。

# AIspider｜T2 + M｜开发第53轮：修复登录等待期间前台切换导致采集中断

## 范围
- 开始采集在官网首页等待本人扫码登录期间，若浏览器短暂失去前台或窗口位置、大小、进程变化，流程不终止、不操作页面，记录一次等待提示并按轮询继续；浏览器回到前台且身份校验通过后继续核验登录、点击入口进入客服页。
- 前台变化后清除旧绑定，下一次轮询重新绑定当前前台；不强制抢焦点、不重复点击、不重复发送。

## 不做
- 不改变正式操作阶段（点击、输入、发送、读取）失焦立即停止的保护，不改变客服页等待与 `reuse-only` 复验行为；不修改 `src/engine.ts`、`python/*.py`、登录判定与快照逻辑；不新增依赖；不接触真实客服。

## 验收
- C53-1 登录等待失焦恢复：开始采集等待官网登录期间，一次绑定返回“前台窗口改变，已停止”后流程不报错，下一次以非固定重绑继续，恢复后只点击一次在线客服并进入客服页；日志包含暂停等待提示。
- C53-2 安全边界回归：客服页等待与既有 G28（标题变化重验、失焦停止）行为不变；无失焦时原有启动、复用、登录后继续用例保持一致。
- C53-3 回归与变异：新增用例先红后绿；去掉失焦恢复分支时 C53-1 变红，恢复后全绿；全量 Node/Python 单测、构建、桌面冒烟与巡检通过。

## 欠债
- 真实扫码登录失焦场景需用户重启工作台实测确认；本轮不连接真实客服。

# AIspider｜T2 + M｜开发第52轮：修复扫码登录后关闭再采集仍需登录

## 范围
- 手动扫码登录等待窗口延长到至少 5 分钟，首页登录核验使用延长窗口，客服页核验保持原等待窗口；登录等待超时时提示用户完成扫码后保持浏览器打开并再次点击开始采集，不要先关闭浏览器。
- 中通登录状态首次被确认为已登录并开始保存时，登录快照必须在本次核验返回前同步写入本地快照文件；随后关闭专用浏览器、再点击采集可从该快照恢复登录。
- 等待期间日志明确最长等待时间、保持浏览器前台并完成扫码登录。

## 不做
- 不改变扫码登录方式、登录判定规则、登录快照内容与目录；不改变客服页等待窗口与通用等待函数；不在采集流程超时后常驻后台保存登录态；不修改流程引擎 `src/engine.ts`；不新增依赖或接触真实客服。

## 验收
- C52-1 登录等待窗口：手动扫码登录等待常量不少于 300000 毫秒，首页等待使用该常量；非超时错误不被改写。
- C52-2 首存同步落盘：确认已登录并触发保存后，核验返回时快照文件已存在且包含 `OFFICIAL_TOKEN`，无需等待后台线程下一次轮询。
- C52-3 超时提示：等待超时错误转换为包含“登录等待超时”和“不要先关闭浏览器”的提示。
- C52-4 回归与变异：新增测试先红后绿；把首次保存改回后台异步时 C52-2 变红，把等待窗口改回 90 秒时 C52-1 变红；全量 Node/Python 单测、构建与桌面冒烟通过。

## 欠债
- 真实扫码后关闭再采集复测需用户重启工作台确认；不新增真实客服连接与发送。

# AIspider｜T2 + M｜开发第51轮：修复专用浏览器启动身份竞态

## 范围
- 启动专用浏览器后等待其身份可识别期间，允许轮询中新建进程暂时缺少可执行路径或命令行，不立即报权限错误或中止启动；超时仍未确认时仍按原提示停止且不重复启动。
- 已有专用浏览器身份未知时，启动前检查继续拒绝并保持“不新开页面”的 fail-closed 行为；其他调用方读取专用浏览器进程集合的行为不变。

## 不做
- 不改变浏览器创建方式、配置目录、最大化、登录态恢复与中通页面流程；不改动桌面驱动、流程、模型调用与登录态逻辑；不新增依赖。

## 验收
- C51-1 启动等待容忍瞬时未知身份：启动前进程集合为空，创建后查询先出现缺少可执行路径的目标进程、随后可识别，启动继续完成最大化与打开目标页。
- C51-2 既有行为回归：身份未知且无已识别进程时严格查询仍报“无法读取浏览器进程身份，请检查权限，未新开页面”；已识别进程与未知行并存时严格查询返回已识别集合并记录告警；已运行浏览器不重复启动；超时未确认仍报“不重复启动”。
- C51-3 回归与变异：新增用例先红后绿；改回启动等待使用严格查询时新增用例变红，恢复后全绿；全量 Node、Python 单测与构建通过。

## 欠债
- 真实浏览器启动复测需用户重启工作台后确认；不新增真实客服连接与发送。

# AIspider｜T2 + M｜开发第50轮（第三阶段第26轮）：打包交付

## 范围
- 版本与发布配置集中登记在一份发布配置中（应用名、主.次.修版本、入口、打包文件清单、运行时来源），并与项目清单版本保持一致；版本格式、文件路径与入口合法性在打包前校验，非法配置指出具体原因且不生成产物。
- 提供独立启动发布包：按配置复制构建产物、界面资源、脚本与发布配置到版本化目录，生成启动器、版本说明与测试报告；启动器不依赖终端命令，优先使用包内运行时，缺运行时给出明确提示；可选复制本机运行时目录到包内；重复发布先写临时目录再整体替换，检查失败时保留旧发布包不变。
- 测试报告由实际执行的检查结果生成：记录 Node 单测、Python 单测、构建与桌面冒烟的命令、结果摘要；固定写明哪些测试是看着失败过的、拦截类是否做过反向验证以及未验证项。
- 版本说明包含版本号、日期、本轮变更摘要、回滚步骤，以及当前无版本库时不打标签的说明。
- 提供自动巡检脚本：从项目工作文件的巡检区读取检查项与命令，逐项执行并以 PASS/FAIL/SKIP 三态汇总；无失败时只输出一行摘要，有失败时展开失败检查项与输出并返回非 0；缺少巡检区或没有检查项时明确报错。
- 巡检项覆盖本项目事实：版本配置与项目清单一致、构建产物存在、最新规格四标题齐全、验证记录含先红与通过记录、工作区无疑似密钥、发布包版本与配置一致（未生成时跳过）、无未提交改动（无版本库时跳过）。

## 不做
- 不安装/引入新的打包依赖（如安装器构建工具）；不生成安装程序、自解压包、签名或自动更新；不上传或发布到 GitHub；不创建版本库、提交或打 tag。
- 不修改采集、自动流程、模型调用、任务存储、流程编排与登录态逻辑；不改 `src/engine.ts`、`python/login_state.py` 及测试与调用点；不新增运行时依赖；不写密钥或真实凭据。
- 默认打包不复制体积较大的运行时目录，需显式选项才复制；不实际执行完整运行时复制后的独立进程启动验收（无真实机器迁移复验）。

## 验收
- C26-1 发布配置校验：合法配置返回规范化结果；版本不是“主.次.修”、路径为绝对路径或含上级目录、文件清单为空、入口不在清单等非法配置在打包前报错并指出原因，不生成任何产物。
- C26-2 独立启动包与配置复制：按配置生成版本化目录，包含构建产物、界面资源、Python 脚本、发布配置、启动器、版本说明和测试报告；启动器文本包含包内运行时优先与缺失提示，不含密钥；选择复制运行时后包内存在运行时文件；重复发布后旧文件被新内容替换；选择不复制时不产生运行时目录。
- C26-3 测试报告与失败保护：测试报告包含各项检查命令与结果、失败过测试说明、拦截类反向验证说明与未验证项；版本说明含版本、日期、变更与回滚；任一检查失败时打包报错且原有发布包内容保持不变。
- C26-4 自动巡检：巡检脚本对全通过/跳过场景输出一行摘要并退出 0；对失败场景输出失败项与命令输出、退出非 0；缺少巡检区或无检查项时报错退出非 0；支持通过参数指定工作文件以便隔离测试。
- C26-5 项目配置一致性：项目清单版本与发布配置版本一致，发布配置登记的文件路径均存在且相对路径合法，巡检脚本在真实项目上运行无失败。
- C26-6 回归与变异：新增测试先红后绿；全量 `npm.cmd test`、Python 单测、构建与桌面冒烟全部通过；故意改坏版本校验、失败保护或巡检失败判定时对应测试变红，恢复后变绿；实际生成一次不含运行时的发布包并核对目录结构与报告。

## 欠债
- 完整复制运行时（Python 虚拟环境与 Electron 运行时）后的独立机器启动未做真实验证；默认发布产物不含运行时，需要目标机已安装依赖或显式复制。
- 安装包、签名、自动更新与远端发布未实现；无版本库因此未打 tag。
- 第三阶段第25轮（第二个真实业务接入）按用户要求跳过，未验证第二真实业务通用性。
- 执行完成记录（2026-12-22）：`node --test tests/release.test.ts` 5 pass、`npm.cmd test` 130 pass、Python `Ran 73 tests OK`、构建退出 0、桌面冒烟 PASS 17；`npm.cmd run release -- --no-runtime` 生成 `release/AIspider-1.0.0/`（未复制运行时）与 `docs/测试报告.md`；`npm.cmd run ops:check` 输出 `PASS 6 / SKIP 1`；版本校验、失败保护、巡检失败判定三项变异均先红后绿。

# AIspider｜T2 + M｜开发第49轮（第三阶段第24轮）：可视化流程编排

## 范围
- 提供一个可在工作台打开的离线流程编排界面：以可视化步骤块组合固定操作、条件判断、循环与模型调用，支持选择示例模板、向根或条件/循环容器添加步骤、调整同层顺序、删除步骤，以及修改操作类型、保存变量名、模型提示词、条件字段/比较方式/值、循环次数。
- 流程执行前必须完成配置校验：拒绝空流程、未知步骤类型、缺失或重复步骤标识、不支持的固定操作、非对象操作参数、无效变量名、非法条件、缺少比较值或数字比较值、循环次数超出 1–50 或循环体为空、空模型提示词、嵌套过深等配置；校验失败时不得执行任何操作或模型调用。
- 固定操作只能是指定白名单内的一种（读取、点击、输入、等待），由调用方注入的适配器执行；流程引擎本身不访问设备、网络或模型服务，不实现自动重试；固定操作或模型适配器报错时保留失败信息并停止后续步骤，控制检查点抛错时立即停止且不继续执行。
- 条件判断按变量计算成立/不成立分支；循环按 1–50 的固定次数执行，并可在每轮开始前用可选条件提前结束；每步和每轮执行前后遵守控制检查点，单次运行累计执行步骤不得超过上限。
- 模型步骤只负责把提示词（支持 `{{变量名}}` 单次替换）交给注入的模型适配器，并把返回的文本写入变量；模型输出不得被当作代码、脚本或动作指令执行，也不得自动触发下一动作。
- 工作台提供“流程编排”入口与示例模板，模板同时包含固定操作、条件判断、循环与模型调用；“离线试运行”只使用本地示例适配器，不调用真实模型、不访问真实客服或窗口，并展示完成状态、步骤数、模型调用次数、变量结果与运行日志；未打开编排面板时不得影响既有采集、自动流程、历史任务、模拟对话、业务切换与登录态按钮布局。

## 不做
- 不接入真实视觉模型、真实 Dify/DeepSeek 调用或真实客服窗口；不执行真实鼠标、键盘、点击或输入。
- 不持久化自定义流程，不做拖拽、撤销/重做、版本管理、并行分支或子流程调用；不支持循环内嵌套循环以外的动态表达式、脚本或任意代码执行。
- 不新增自动重试、重连、重新登录或再次发送；不修改通用执行引擎 `src/engine.ts`、登录态脚本 `python/login_state.py` 及其测试与调用点；不新增依赖；不写密钥或真实凭据。

## 验收
- C25-1 顺序执行固定操作与条件判断：在给出变量与适配器时，按顺序执行固定操作并写入变量，条件成立走 `then`、不成立走 `else`，提示词中的 `{{变量}}` 被单次替换，结果包含状态、变量、步骤数、模型调用次数与日志。
- C25-2 循环与提前结束：固定次数循环按次数执行主体，带可选条件时在条件不满足的轮次开始前结束；每轮与每步都经过控制检查点，步骤总数超过上限时停止并报错。
- C25-3 模型输出隔离：模型返回包含命令或提示注入文本时只作为变量保存，不改变执行路径、不触发未声明的动作；模型返回非字符串时失败停止。
- C25-4 配置校验先于执行：各种非法流程配置在调用任何适配器前报错，且错误信息指出具体原因。
- C25-5 失败不重试且不继续：固定操作适配器抛错只调用一次并停止后续步骤；模型适配器抛错只调用一次并停止；控制检查点抛错时后续步骤不执行。
- C25-6 工作台可视化编排与离线试运行：打开工作台流程编排面板可见步骤块（固定操作、条件判断、循环、模型调用）、模板选择与增删移动控制；离线试运行显示完成、步骤与模型调用次数、变量结果与日志；不调用真实模型或设备；关闭面板后既有冒烟断言全部保持通过。
- C25-7 变异反向验证：将流程引擎的固定操作白名单/条件分支或工作台入口改坏时对应测试必须变红，恢复后全量通过。

## 欠债
- 流程编辑仅保存在当前界面内存，不落盘；操作参数暂仅通过示例模板给出，不在界面逐项编辑复杂参数。
- 真实模型适配器、真实设备动作适配器与真实工作台执行接入需后续另行授权；本轮只验证离线示例适配器与可注入适配器契约。
- 取消/暂停正在进行的离线流程仅通过禁用按钮与执行前检查点约束，不提供中途强制中止；并行执行、流程持久化与复杂参数表单仍需后续轮次。
- 2026-12-22 已完成离线交付：新增 `src/workflow.ts`（`validateWorkflow`/`runWorkflow`/`demoWorkflow`，注入式纯引擎，固定操作白名单、条件/循环/模型调用、检查点与步数上限、错误不重试）与 `tests/workflow.test.ts` 6 条（C25-1..C25-6）；`desktop/ui.ts`/`style.css`/`main.ts` 增加 header「流程编排」入口、可视化步骤块增删/移动/编辑、示例模板与本地离线试运行及冒烟 `workflow visual editor and offline run`。先红：模块缺失 `ERR_MODULE_NOT_FOUND`；变异：条件分支改坏 → C25-1 fail（5 pass/1 fail）→ 恢复 6 pass。验证：`node --test tests/workflow.test.ts` 6 pass、`npm.cmd test` 125 pass 0 fail、Python `Ran 73 tests OK`、`npm.cmd run build` 退出 0、`npm.cmd run desktop:smoke` 全部 PASS。未验证：真实视觉/Dify/DeepSeek 模型接入、真实设备动作、工作台真实流程执行与流程持久化。

# AIspider｜T2 + M｜开发第48轮（第三阶段第23轮）：业务插件标准化

## 范围
- 将业务接入统一为可注册的插件描述：一个业务插件集中声明业务标识与展示信息、识别区域、采集能力配置、绑定动作、发送者推断、可选登录态清理、可选离线模拟以及可选自动流程；新增同类业务只需注册自身配置与流程，不修改通用执行引擎、主进程流程启动分支、界面渲染或采集读取逻辑。
- 插件列表只暴露可序列化的配置，不暴露绑定、发送者推断、登录态清理、模拟生成或流程执行等可执行回调，且未知标识或重复标识仍被拒绝。
- 采集读取按插件配置决定扫描与 OCR 请求是否附带气泡/仅正文/排除菜单等能力、是否排除推荐菜单、是否处理截断与时间占位、是否合并同一气泡多行；未配置这些能力的业务保持仅按区域读取的默认行为。
- 自动流程由插件自身提供执行入口与界面文案配置（目标、单号、确认语句、确认失败提示、是否显示本地预演）；主进程启动流程与历史继续校验使用该配置文案，界面按配置展示对应输入项与确认项，不写死具体业务标识。
- 登录态清理与本地预演展示由插件能力开关控制；未声明该能力的业务不展示清除登录态按钮，也不执行清除动作。
- 中通现有采集、自动流程、历史断点恢复、离线模拟与记事本只读行为保持不变；不连接真实客服、不发起真实模型调用、不发送真实消息。

## 不做
- 不实现第三方目录扫描、外部包动态加载或运行时热插拔；不实现可视化流程编排、视觉模型识别或第二个真实业务接入。
- 不改通用执行引擎及其接口；不改中通业务判定、提示词、模型调用、发送边界、任务存储结构与安全守卫；不改登录态快照格式与守卫逻辑。
- 不新增依赖；不新增发送/点击/输入的自动重试；不改 `python/login_state.py`、`tests/test_login_state.py` 及调用点。

## 验收
- C24-1 插件注册与列表：注册一个带自定义采集配置、绑定、发送者推断、登录态清理、自动流程及文案的新业务后，可被列出、获取并按流程入口调度；列表不包含任何可执行回调且可结构化克隆；重复标识与未知标识仍报错。
- C24-2 流程调度与文案配置：插件自动流程入口接收主进程传入的目标、单号、识别策略、轮次、超时、回复函数、控制与断点回调，并返回其结果；启动校验和目标/单号/确认语句/确认失败提示取自插件配置，旧中通文案与错误保持兼容。
- C24-3 采集能力配置化：非中通业务配置气泡/仅正文/排除菜单/过滤推荐/合并多行后，扫描与 OCR 请求及过滤合并行为与配置一致；未配置能力的业务扫描与 OCR 请求仅携带识别区域，不误附加聊天参数。
- C24-4 能力开关隔离：未声明登录态清理与本地预演的插件不显示对应控件、不触发对应处理；中通继续保留清除登录态与本地预演能力。
- C24-5 回归与变异：新增插件用例先红后绿；`npm.cmd test`、`npm.cmd run build`、Python 单测、`npm.cmd run desktop:smoke` 全部通过；故意让插件采集配置失效或让流程入口绕过插件直接写死时，对应断言必须变红，恢复后变绿。

## 欠债
- 本地预演内容仍沿用现有示例预演，新业务若需专属预演渲染需后续扩展；流程结果与历史中的转人工、模型调用、客服/我方等共享文案仍按当前流程契约展示。
- 新业务无第二个真实窗口与真实流程验证；真实转人工后咨询闭环、真实物理断网端到端仍需另行授权且每阶段最多一次。
- 2026-12-22 已完成离线交付：`desktop/apps.ts` 支持插件声明 `capture/flow/clearLogin`，`registry` 列表剥离所有回调；`runBusinessFlow` 统一调度插件流程；`desktop/capture.ts` 按插件采集配置附加参数与过滤/合并；`desktop/main.ts`/`ui.ts`/`preload.ts` 去除业务写死并增加能力开关隔离冒烟断言；新增 `tests/plugin.test.ts` 4 条；采集配置禁用与流程入口绕过两项变异均先红后绿；`npm.cmd test` 119 pass、Python 73 OK、构建退出 0、桌面冒烟全部 PASS。未接第二真实业务、未连接真实客服、未调用真实模型。

# AIspider｜T2 + M｜开发第47轮（第三阶段第22轮）：通用执行引擎

## 范围
- 提供与具体业务解耦的通用执行引擎，封装窗口定位、识别、点击、输入、等待、校验六类能力，供后续业务插件复用；中通自动流程与记事本只读示例接入引擎后保持既有行为。
- 窗口定位支持绑定/聚焦、等待窗口就绪、超时停止、可重试错误判定；不可重试错误立即抛出，不吞错、不重复打开窗口、不绕过现有窗口守卫。
- 识别支持 UIA、OCR、自动回退与结果过滤；区域或识别结果格式无效时立即报错；不调用远程模型。
- 点击与输入必须提供操作后校验，缺少校验或校验不通过即报错且不重复执行；输入空文本在操作前拒绝。
- 等待支持轮询、超时与自定义超时提示，并在每次轮询前检查暂停/停止/人工接管状态；校验不通过立即报错。
- 所有操作遵循现有停止、暂停、发送边界与不自动重试规则，不连接真实客服、不发起真实模型调用。

## 不做
- 不改 `python/login_state.py`、`tests/test_login_state.py` 及调用点；不新增依赖；不改 `python/desktop.py`、`python/zt_login.py`、`python/foreground.py` 的守卫与识别逻辑。
- 不新增界面、按钮、输入项、任务存储字段；不改中通业务判定、提示词、模型调用、历史存储结构与发送边界。
- 不实现插件注册表、配置化流程编排或第二个真实业务接入；不新增业务发送/点击/输入的自动重试。

## 验收
- C23-1 窗口定位：`tests/engine.test.ts` 覆盖绑定单次调用、聚焦等待至就绪、超时停止、不可重试错误立即抛出、可重试错误在期限内继续尝试。
- C23-2 识别：覆盖自动识别优先 UIA 且不调用 OCR、UIA 无有效文本时回退 OCR、UIA/OCR 指定策略只走对应动作、无效区域或非数组结果立即报错。
- C23-3 点击与输入校验：缺少校验函数时未调用驱动即拒绝；校验返回 false 或抛错时操作报错且只执行一次；空输入在调用驱动前拒绝；校验通过返回驱动结果。
- C23-4 等待与校验：轮询至满足条件返回，超时按自定义提示报错，每次轮询前执行检查点；独立校验失败即抛错。
- C23-5 业务接入：记事本只读示例经引擎完成绑定与识别，动作为 `bind` 后 `scan`，无文本时回退 `ocr`；中通自动流程的识别、输入、点击、等待复用引擎，既有 `tests/target.test.ts` 与全量回归保持通过。
- C23-6 回归与变异：`npm.cmd test`、`npm.cmd run build`、`.\.venv\Scripts\python -B -m unittest discover -s tests`、`npm.cmd run desktop:smoke` 全部通过；让校验失败被忽略、让自动识别不回退 OCR 时对应断言变红，恢复后变绿。

## 欠债
- 窗口定位的聚焦等待与重试由驱动桩覆盖，不新增真实窗口抢占或聚焦实验。
- 视觉模型识别、插件注册表、可视化流程编排与第二个真实业务接入分别留待后续轮次；真实转人工后咨询闭环、真实物理断网端到端等真实验证仍需另行授权且每阶段最多一次。
- 2026-12-22 已完成离线交付：`src/engine.ts` 与 `tests/engine.test.ts`（10 条）、记事本只读与中通 flow 接入完成；`npm.cmd test` 115 pass、Python `Ran 73 tests OK`、构建退出 0、桌面冒烟全部 PASS；点击校验忽略与 OCR 回退禁用两项变异均先红后绿。未做真实窗口聚焦抢占、真实业务发送、真实模型调用与真实验证。

# AIspider｜T2 + M｜开发第46轮（第二阶段第22轮）：首读异常收口与历史异常详情冒烟

## 范围
- 自动流程在首次读取历史对话/页面校验阶段抛错（如「前台窗口改变，已停止」「已进入中通登录页，请本人登录后继续」「按键中断」等）时，与运行期异常一致：不向外抛出未处理异常，返回「需人工接管」结果并带异常类别、原始原因与人工处理建议；保留断点已发送/转人工/模型计数；不自动发送、不重试。
- 工作台历史任务详情在记录带异常类别时展示异常类型、人工接管建议与结果（含原因及转人工/模型次数），此时不重复显示「错误：」行；冒烟补该展示断言。
- 保持既有运行期异常、用户停止、断点恢复、发送前拦截与发送后不重发规则不变。

## 不做
- 不改 `python/login_state.py`、`tests/test_login_state.py` 及调用点；不新增依赖。
- 不改 `python/desktop.py`、`python/zt_login.py`、`python/foreground.py` 的守卫与识别逻辑；不改模型提示词、输出拦截、发送边界、历史存储结构；不新增按钮、输入项或弹窗；不连接真实客服、不发起真实模型调用。
- 不新增自动重试、自动重连、自动重新登录或再次发送；空目标等输入校验仍保持直接抛错。

## 验收
- C22-1 首读异常归类：`tests/target.test.ts` 覆盖首次 `scan` 抛「前台窗口改变，已停止」时 `runFlowTarget` 正常返回 `manual`、`issue='页面变化'`、建议正确、`sent=[]`、`modelCalls=0`、未调用 `type/click`、日志含 `异常安全暂停（页面变化）` 与 `未自动重试`。
- C22-2 断点首读不丢状态：`tests/target.test.ts` 覆盖带已发送/转人工/模型计数的断点恢复时首次 `scan` 抛「已进入中通登录页，请本人登录后继续」，结果为 `manual`、`issue='登录失效'`、建议正确，`sent` 与转人工/模型计数保持断点值，仅 1 次 `scan`、无发送/模型调用/重试。
- C22-3 历史异常详情冒烟：`npm.cmd run desktop:smoke` 预置含 `issue/guide/result/error` 的 `manual` 历史任务，详情显示「异常类型：页面变化」、对应人工接管建议与「结果：需人工接管 · 前台窗口改变，已停止（转人工 2 次，模型 1 次）」，不显示「错误：」；`aside` 按钮/输入保持 4/5，原 `smoke-task` 行为不变。
- C22-4 回归与变异：`npm.cmd test`、`npm.cmd run build`、`.\.venv\Scripts\python -B -m unittest discover -s tests`、`npm.cmd run desktop:smoke` 全部通过；让首读异常仍直接抛出、让历史详情不显示异常行时对应断言变红，恢复后变绿。

## 欠债
- 异常分类仍基于本地报错文本匹配，新增异常文案需补规则与用例；首读异常本轮用离线驱动桩覆盖，不再连接真实客服复验。
- 真实物理断网/代理下完整工作台端到端、真实转人工后咨询闭环、真实键盘/鼠标守卫、生产 60 秒等待与真实客服侧页面变化仍未验证；真实验证须另行授权且每阶段最多一次。
- 2026-12-22 已完成离线收口：`runFlowTarget` 首读异常纳入 `runFlow` 捕获并保留断点状态，新增两条单测与冒烟 `history fault details`；未连接真实客服、未发起真实模型调用。

# AIspider｜T2 + M｜开发第45轮（第二阶段第21轮）：异常处理与人工接管

## 范围
- 自动流程中出现异常时按五类归类并给出人工处理建议：页面变化（对话/窗口/输入框/草稿变化）、登录失效（登录页或登录状态未知）、网络异常（等待超时、网络或服务请求失败）、识别不确定（未知发言、无法确认客服身份或识别结果需核对）、人工接管（验证码、转人工未确认、输出/输入拦截、轮次上限及用户主动接管等）。
- 自动流程在发送、读取、等待回复、模型判断任一环节抛错时安全暂停：停止自动发送、不自动重试、不重复发送，返回「需人工接管」结果并带异常类别、原始原因与处理建议；原因为用户停止时保持「已停止」，不被改写为人工接管。
- 异常安全暂停后保留目标页面在前台供人工核对处理；不自动回台遮挡现场。
- 工作台实时执行监控与历史任务详情展示异常类别、原因与建议；异步异常显示为「待人工接管」并保留分类信息，不再只显示无分类的「流程失败」；历史任务记录持久化异常类别与建议，供重启后核对。
- 保持既有发送前拦截、草稿核对、发送后回读不重发、最多 3 次转人工、验证码即停、未知发言拦截与断点恢复规则不变。

## 不做
- 不改 `python/login_state.py`、`tests/test_login_state.py` 及调用点；不新增依赖。
- 不改变鼠标/键盘守卫、页面识别规则、模型提示词、输出拦截与发送边界；不新增自动重试、自动重连、自动重新登录或自动再次发送。
- 不做弹窗/声音告警、远程通知、云端上报、异常统计报表与历史删除；不新增按钮或输入项。
- 不连接真实客服、不发起真实模型调用（单测与冒烟全离线）。

## 验收
- C21-1 异常分类：`tests/safety.test.ts` 覆盖页面变化、登录失效、网络异常、识别不确定、人工接管五类原因文本，返回对应类别与对应人工处理建议。
- C21-2 安全暂停：`tests/flow.test.ts` 覆盖发送时页面变化、读取时登录失效、等待时超时、未知发言四类异常，结果为 `manual`、类别与建议正确、已发送记录保持、后续没有再次发送或重试、日志写明安全暂停类别；用户停止仍为停止。
- C21-3 工作台：`npm.cmd run desktop:smoke` 注入异步异常事件或预置带分类记录后，界面显示「待人工接管」、异常类别与建议；历史区展示异常类别与建议；`aside` 按钮/输入计数保持 4/5。
- C21-4 回归与变异：`npm.cmd test`、`npm.cmd run build`、`.\.venv\Scripts\python -B -m unittest discover -s tests`、`npm.cmd run desktop:smoke` 全部通过；让分类固定为人工接管时对应单测变红，让工作台异常标签错误时冒烟变红，恢复后变绿。

## 欠债
- 异常分类基于本地报错文本匹配，不做错误码结构化；仅覆盖当前已知的页面、登录、网络与识别异常文本，新增异常文案需补规则与用例。
- 历史任务详情新增的异常类型与建议行未单独做冒烟断言（冒烟覆盖实时监控区展示与记录持久化字段）；用户停止分支沿用既有停止逻辑，未新增异常路径专项断言。
- 2026-12-22 用户授权单次真实验证：真实模型调用成功并同步监控（Dify `status=ok`、`tokens=1322`、`cost=0.001322 CNY`，监控 `total=4`），真实消息发送成功（两条「人工客服」），未触发鼠标守卫、未重试，任务因达 `maxTurns=1` 以 `manual`/`issue='人工接管'` 结束。目标进入转人工模式未取得咨询回复属模型输出结果。
- 2026-12-22 真实故障注入复验（断点 resume，未发送消息、未重试）：页面变化（临时窗口真实抢占前台→`guard` 报「前台窗口改变，已停止」→`页面变化`）、登录失效（真实地址栏切到 `/login`→`check_login` 报「已进入中通登录页」→`登录失效`）、等待超时（6000ms 真实 `until` 超时→`网络异常`）、模型网络故障（`http://127.0.0.1:9` 真实 fetch 失败→`网络异常`，隔离日志 `error=1`、无假密钥）均安全暂停为 `manual` 并给出对应建议，未发送、未追加模型调用；页面/地址栏恢复后重新绑定成功。边界：模型故障在独立客户端验证，未在真实客服流程触发；真实物理断网/代理的完整工作台端到端、真实鼠标/键盘守卫触发、生产 60 秒等待、真实客服侧页面变化仍未验；直接调用 `runFlowTarget` 时首次只读异常不在 `runFlow` 捕获范围内，由 `desktop/main.ts` 的 catch 归类为人工接管。

# AIspider｜T2 + M｜开发第44轮（第二阶段第20轮）：模型调用监控

## 范围
- 增强既有 `model-calls.jsonl` 调用记录：每条记录保留时间、服务、操作、应用类型、端点、输入、输出、耗时、Token、状态、拦截原因或错误原因，并新增人民币估算费用 `cost` 与币种 `currency:'CNY'`；单价按服务每百万 Token 估算，默认 Dify ¥1/百万、DeepSeek ¥2/百万，可用 `DIFY_PRICE_PER_MILLION`、`DEEPSEEK_PRICE_PER_MILLION` 覆盖，非法值回落默认；非账单、不接计费接口。
- 脱敏调用信息：写入前后对输入、输出、错误文本脱敏——密钥（`sk-`/`app-`）、`Bearer` 令牌、`api_key`/`token`/`密码`/`口令` 等凭据字段、`订单号`/`运单号`/`快递单号`/`手机号`/`联系电话`/`联系方式`/`姓名`/`地址`/`身份证号` 等标签值、手机号、身份证号、10–20 位纯数字单号；单字段超过 1000 字符截断；日志本身不写入 API 密钥。
- 新增只读读取与汇总 `readModelCalls(file?, limit?)`：缺文件或坏行容错跳过；返回最近 `limit` 条（默认 20、最大 100）并按时间倒序，汇总总次数、成功/拦截/错误数、总 Token、总估算费用、平均耗时；旧记录缺 `cost` 按当前单价估算，读取时再次脱敏（兼容历史未脱敏行）。
- 工作台新增「模型调用监控」只读区（不新增按钮或输入）：展示调用统计、总 Token、估算费用、平均耗时和最近调用（时间、服务/操作、状态及拦截或错误原因、耗时、Token、费用、脱敏输入摘要）；新增 `window.desk.modelCalls()`；随启动、测试连接、流程结束刷新；不新增上传或外发。
- 冒烟使用独立临时模型日志文件，预置旧格式正常与错误样本（含敏感文本用于验证读取脱敏），不污染真实 `%LOCALAPPDATA%\AIspider\zhongtong\model-calls.jsonl`。

## 不做
- 不改 `python/login_state.py`、`tests/test_login_state.py` 及调用点；不新增依赖。
- 不改模型请求内容、提示词、输出拦截策略、发送边界、历史任务与断点行为；不改默认日志路径（`%LOCALAPPDATA%\AIspider\zhongtong\model-calls.jsonl`，`MODEL_CALL_LOG` 覆盖）。
- 不接真实计费接口、不区分输入/输出 Token 分别计价、不做汇率换算与账单核对；不做日志删除/筛选/导出/分页/云端同步/存量文件重写。
- 不连接真实客服，不发起真实模型调用（单测 mock `fetch`，冒烟预置本地日志文件）。

## 验收
- C20-1 记录与脱敏/费用：`tests/model-log.test.ts` 与 `tests/model-monitor.test.ts` 覆盖调用记录含耗时、Token、估算费用与币种、状态与拦截/错误原因；输入/输出中订单号、手机号、身份证号、密钥、Bearer 凭据被替换且日志不出现原始值；单价默认与覆盖生效；错误原因保留超时/HTTP/配置错误；写入失败告警一次且不中断（既有）。
- C20-2 读取汇总：`tests/model-monitor.test.ts` 覆盖缺文件返回空、坏行跳过、倒序 `limit`、旧行按当前单价补齐费用且读取时脱敏、汇总次数/成功/拦截/错误/Token/费用/平均耗时正确。
- C20-3 工作台：`npm.cmd run desktop:smoke` 新增断言，`window.desk.modelCalls()` 返回隔离日志的汇总与脱敏记录；界面显示「模型调用监控」、调用次数/成功/拦截/错误/Token/估算费用/平均耗时及最近调用；页面不出现预置敏感原值且出现脱敏标记；`aside` 按钮/输入计数保持 4/5。
- C20-4 回归与变异：`npm.cmd test`、`npm.cmd run build`、`.\.venv\Scripts\python -B -m unittest discover -s tests`、`npm.cmd run desktop:smoke` 全部通过；使脱敏失效或费用估算失效时对应单测/冒烟变红，恢复后变绿。

## 欠债
- 费用仅按总 Token 的估算值（默认单价见范围，环境变量可调），不代表服务商真实账单；未区分输入/输出 Token。
- 工作台仅展示最近调用（接口最多 100 条、界面摘要最多 5 条），无筛选、分页、清理与导出。
- 历史日志文件中未脱敏原文仍在磁盘上，仅后续写入与读取展示时脱敏；不做存量文件重写。
- 2026-12-22 用户授权单次真实验证：默认 `%LOCALAPPDATA%` 日志的真实 Dify 调用已被工作台监控正确显示；真实客服链路在发送前被鼠标守卫拦截（无消息发出、未重试）。仍未做真实计费账单核对；真实客服消息发送链路未验证。

# AIspider｜T2 + M｜开发第43轮（第二阶段第19轮）：历史任务与断点恢复

## 范围
- 中通自动流程每次启动、进度更新、断点变化与结束时，将任务历史与断点快照写入本机 `%LOCALAPPDATA%\AIspider\zhongtong\tasks.json`（测试可用 `FLOW_TASK_STORE` 覆盖路径），原子写、最多保留最近 20 条；不写密钥、密码、截图，不上传；写失败只告警一次且不中断流程。
- 工作台自动流程区新增「历史任务与断点恢复」：可查看历史任务的状态、阶段、执行步骤、对话记录、已发送内容、结果或错误；重启工作台后仍保留。
- 异常退出恢复：重启时上次仍为运行中的任务标记为「异常退出 · 待核对」，保留最后阶段、步骤、对话与断点。
- 核对现场后继续：仅异常退出、待人工接管、已停止、异常中断且带断点的任务可继续；须勾选「我已核对当前客服页面与对话」后点击「继续上次任务」，主进程校验确认标记；恢复沿用历史配置与断点（已发送、转人工请求次数、模型调用次数、追问标记、轮次），不重复开场、不重复已发咨询、转人工总请求不超过 3 次、轮次延续上限；新任务以 `resumedFrom` 关联原任务。
- 历史读取或恢复失败时保留原记录并提示原因，不自动开始、不自动重发。

## 不做
- 不改 `python/login_state.py`、`tests/test_login_state.py` 及调用点；不新增依赖。
- 不做云端同步、加密数据库、历史删除/清理界面；不改 `src/modelLog.ts` 行为。
- 不改变发送前拦截、草稿核对、发送后回读不重发、最多 3 次转人工与未知发言拦截等既有边界。
- 不自动继续历史任务，不在崩溃后自动发送；真实客服链路禁止反复连接，本轮不做真实会话验证。

## 验收
- C19-1 存储：`tests/task-store.test.ts` 覆盖保存/倒序读取、最多 20 条、更新去重、坏文件或缺失返回空且不抛错、运行中任务恢复为异常退出并写回文件。
- C19-2 断点续跑：`tests/task-store.test.ts` 覆盖带断点恢复时不再发送开场且模型调用数延续；已请求转人工 2 次时最多再请求至 3 次后转人工接管；`onState` 快照包含已发送、转人工次数、模型调用、轮次等字段。
- C19-3 工作台：`npm.cmd run desktop:smoke` 新增断言，历史区展示历史任务与断点详情；未勾选核对时主进程拒绝继续并提示需核对现场；勾选后继续按钮恢复历史配置并进入流程启动（smoke 下被流程不可用保护拒绝）；`window.desk.history()` 返回历史列表。
- C19-4 回归与变异：`npm.cmd test`、`npm.cmd run build`、`.\.venv\Scripts\python -B -m unittest discover -s tests` 全部通过；关闭断点跳过开场或去掉主进程核对校验时对应测试/冒烟变红，恢复后变绿。

## 欠债
- 未在真实中通页做“崩溃→重启→核对→继续”的真实会话复验；本轮按真实链路边界只做本地与离线验证。
- 桌面工作台仅由冒烟（临时历史文件）验证，默认 `tasks.json` 的非 smoke 真实窗口持久化读取未做人工复核。
- 历史仅本机 JSON（最多 20 条），无清理入口，不跨机器迁移。
- 异常退出瞬间若处于发送不确定状态，继续后按 fail-closed 等待新客服回复，不自动补发；超时转人工接管。

# AIspider｜T2 + M｜开发第42轮：真实 TTY 控制键、真实模型调用与页面级转人工信号

## 范围
- 交互终端 `--control` 在真实 TTY 启用 raw mode，单键 `p` 暂停/继续、`s` 或 Ctrl+C 停止、`m` 人工接管无需回车。
- 页面可见的转人工信号参与人工判定：居中/未知侧的「正在为您转接人工客服…」作为待转接状态让流程继续等待、不重复发送、不调用模型；「客服代表XX接起」「人工客服已接入」等坐席接起提示作为人工接入信号，即使未落在客服侧也能识别；「中通XX 在线客服」合并或分行坐席卡片作为装饰跳过，不误判未知异常。
- 真实验证只执行用户授权的 A 档（本地或离线，不连接真实客服）：真实 TTY 控制键、真实 Dify 调用与默认日志。B 档一次有限真实会话按授权尝试，因前台与页面状态不满足在绑定阶段安全失败，不发消息。

## 不做
- 不改 `python/login_state.py`、`tests/test_login_state.py` 及调用点；不新增依赖。
- 不放宽未知发言拦截：非白名单、非人工/待转接信号的未知行仍停止。
- 不反复连接真实客服，不重试 B 档绑定，不做满 3 次转人工，不故意触发验证码。
- 不改变最多 3 次转人工、发送前草稿核对、发送后回读不重发等既有边界。

## 验收
- C42-1 控制单键：`tests/control.test.ts` 新增真实 TTY raw mode 断言先红后绿；真实 TTY 终端单键 `p`/`p`/`s`/`m` 依次得到 paused/run/stopped/manual，无需回车。
- C42-2 页面信号：`tests/target.test.ts` 与 `tests/flow.test.ts` 新增用例先红后绿，覆盖居中等待提示、居中坐席接起、合并坐席卡片，以及非转人工目标遇等待提示不调用模型、不重复发送。
- C42-3 真实模型调用：使用本地加密 Dify 密钥调用 `checkModel('Dify', key)` 与 `conversation()('连接测试，请只回复 OK')` 均成功，默认日志 `%LOCALAPPDATA%\AIspider\zhongtong\model-calls.jsonl` 追加 `status=ok`，不输出明文密钥。
- C42-4 B 档真实会话：用户重新回复恢复活动会话后，单次执行 `node src/index.ts zhongtong auto --calibrated --send --flow --goal=你好`，仅发送正常开场「你好」，真实页面小通快速回复后因未知菜单行按 fail-closed 停止并人工接管，未发送第二条、未触发验证码、未做满 3 次转人工。
- C42-5 回归与真实采样补齐：按真实页面观察到的快速回复菜单补 `催快递`、`查快递`、`快递破损`、`猜您可能还想了解:` 白名单，`tests/target.test.ts` 新用例先红后绿；`npm.cmd test` 92 pass、`npm.cmd run build` 退出 0、`.\.venv\Scripts\python -B -m unittest discover -s tests` Ran 73 tests OK。

## 欠债
- B 档真实 60 秒超时/长等待仍未取得真实证据：获授权的单次真实执行中，小通在数秒内即回复，随后因未识别快速回复菜单行安全停止，未进入 60 秒等待分支；不再重试真实会话，超时分支目前只有离线测试与既有记录。
- 真实人工接入文案（如「客服代表XX接起」）与快速回复菜单仍依赖只读采样补规则，页面改版或新增文案会按未知行安全停止。
- 坐席卡片若拆成其他文案未采样前会按未知行停止。

# AIspider｜T2 + M｜开发第41轮：打开浏览器只最大化一次、避免反复最大化与窗口化

## 范围
- 专用浏览器启动并确认进程后，若窗口未最大化则只执行一次最大化；已最大化不重复操作。
- 中通窗口最小化后定位到前台时直接最大化，不再先还原成普通窗口再最大化；已最大化不重复操作。
- 非中通目标窗口保持原有最小化还原行为，不自动最大化。
- 重复定位或绑定中通窗口时，已最大化不调用最大化；最大化失败或超时仍停止并给出原因。

## 不做
- 不改动登录态保存与冷启动模块。
- 不恢复用户原来的窗口大小，不新增依赖。
- 不发送真实客服消息，本次不重新打开真实浏览器做现场操作。

## 验收
- F1 启动最大化：调用 `zt_browser.launch()` 成功启动后，对专用浏览器进程只调用一次 `maximize_browser`；窗口已最大化时不调用 `ShowWindow`。
- F2 启动未最大化：窗口未最大化时只调用一次 `ShowWindow(hwnd, SW_MAXIMIZE)`；再次调用发现已最大化后不再调用。
- F3 定位最小化窗口：中通窗口最小化且未最大化时只最大化一次，不调用 `restore()`；已最大化时既不 `restore()` 也不 `maximize()`。
- F4 回归：`.\.venv\Scripts\python -B tests\test_resume.py` 53 tests OK，全量 Python 73 tests OK，`npm.cmd test` 88 pass；不改 `tests/test_login_state.py`。

## 欠债
- 本次按用户要求不再启动真实客服浏览器，最大化效果仅由单元测试与既有绑定测试覆盖，未做真实窗口观感复核；后续首次启动时人工确认是否保持最大化且不再闪烁切换。

# AIspider｜T2 + M｜开发第40轮：真实会话重排与居中菜单兼容修复

## 范围
- 流程发送我方消息后，页面历史被服务端重排或旧菜单被移除时，下一轮仍能识别新增客服/人工回复，不因旧历史对不上直接报“对话已改变，停止”。
- 页面重置为业务分类菜单且菜单项居中显示时，放行已知菜单文案，不误判为“出现未知或异常发言”。
- 异常自发言仍拦截：重排分支发现存在非本次已发送文本的我方消息时，继续停止。

## 不做
- 不改变发送前草稿核对、发送后回读不重发、最多 3 次转人工等既有安全边界。
- 不把未知/异常发言白名单放宽为任意短文本，只放行明确菜单项。
- 不新增依赖，不改 `python/login_state.py`、`tests/test_login_state.py` 及调用点。

## 验收
- E40-1 会话重排：`node --test tests/target.test.ts` 新用例断言 `agentReply(before, after, sentSelf)` 可识别新人工回复；仍拦截异常自发言；旧两参数调用仍抛错。
- E40-2 菜单兼容：同用例断言居中菜单行 `网点电话` 可解析问候而不报错。
- E40-3 真实 CLI 单进程链路：发送「人工客服」→ 转人工 → 发送咨询「你好，我想查询网点的联系电话」→ 收到人工回复「您咨询哪个网点」→ `done`，`modelCalls=0`。
- E40-4 真实工作台端到端：工作台选「中通客服」启动流程，界面实时显示阶段、执行步骤、识别区域与对话记录，结果 `done` 并保留结果、转人工次数、模型调用次数、已发送消息。
- E40-5 全量：`npm.cmd test` 88 pass；`npm.cmd run build` 退出 0；`npm.cmd run desktop:smoke` 全部 PASS；Python 69 tests OK。

## 欠债
- 真实 `--control` 交互终端现场按键复核未完成：当前自动化终端无法稳定提供交互 TTY，且用户要求不再反复连接真实客服；暂停/继续/停止/人工接管由 `tests/control.test.ts`、`tests/flow.test.ts` 与桌面冒烟覆盖，待本人在真实终端单次复核。
- 真实会话仅做一次 CLI 与一次工作台链路验证，未再执行真实超时、验证码、满 3 次未确认、长等待与模型调用场景。
- 监控数据仅保存在当前工作台内存，重启后不保留。

# AIspider｜T2 + M｜开发第39轮：第二阶段第18轮实时执行监控

## 范围
- 工作台中通页在流程启动前、运行中和结束后均展示“实时执行监控”，包含当前状态、执行步骤、识别区域、对话记录与结果信息。
- 流程执行过程中向工作台推送结构化进度：阶段（主动咨询/等待回复/继续追问/判断结束/人工接管）与识别到的对话记录；同一阶段只记录一次步骤，对话变化时刷新记录。
- 识别区域展示当前中通历史区域范围与识别策略（自动/UIA/OCR）；状态与阶段随流程事件实时更新。
- 配置不持久化、不改命令行 `--flow` 语义、不新增依赖；不暴露密钥。

## 不做
- 不做第二阶段第19轮历史任务与断点恢复，不做第20轮模型调用监控面板。
- 不改变消息识别规则、发送不重发边界与人工接管规则。
- 不向渲染层传递密钥或上传截图/对话到外部。

## 验收
- E39-1 进度事件：定向测试驱动一次流程，断言收到阶段 `主动咨询`、`等待回复`、`人工接管`，且对话记录包含已发送的我方消息。
- E39-2 监控界面：中通页初始即显示“实时执行监控/当前状态/执行步骤/识别区域/对话记录”及识别区域范围与策略，桌面冒烟新增断言通过。
- E39-3 状态展示：流程运行、暂停、结束或失败时当前状态与阶段同步更新，结果区保留结果、转人工次数、模型调用次数与已发送消息。
- E39-4 变异反向验证：关闭进度回调转发后，进度事件用例必须变红；恢复后转绿。
- E39-5 全量回归：`npm.cmd test` 88 pass、`npm.cmd run build` 退出 0、`npm.cmd run desktop:smoke` 全部 PASS、Python 69 tests OK。

## 欠债
- 真实流程运行中的实时刷新率与长对话列表渲染由一次真实工作台端到端观察和冒烟证明；未做多轮长对话刷新压力复验。
- 监控数据仅保存在当前工作台内存，重启后不保留。

# AIspider｜T2 + M｜开发第38轮：第二阶段第17轮任务配置中心

## 范围
- 工作台中通页提供任务配置：咨询目标、可选快递单号、识别策略（自动/UIA/OCR）、最大轮次、回复超时（秒），并可一键开始自动流程。
- 配置须经主进程校验后传入共享流程入口：目标非空；识别策略仅 auto/uia/ocr；最大轮次为 1–50 整数；回复超时为 5–300 秒。
- 识别策略与回复超时必须真实作用于流程：`ocr` 不调用控件扫描，`uia` 不调用 OCR，`auto` 优先控件扫描、空文本再 OCR；等待回复超时按配置生效。
- 流程运行时显示执行日志、当前进度与暂停/继续、停止、人工接管入口；结束后展示结果、转人工次数、模型调用次数与已发送消息。

## 不做
- 不持久化配置到文件或数据库，不新增依赖，不改变命令行 `--flow` 参数边界。
- 不做第二阶段第18轮实时执行监控（步骤/区域/对话时间线），不改采集与离线模拟既有行为。
- 不自动重发失败发送，不打印或传输密钥到渲染层。

## 验收
- E38-1 配置校验：空咨询目标、最大轮次 0、超时 1000 毫秒、OCR+冒烟等非法配置被主进程拒绝并提示原因；桌面冒烟 `PASS flow config validation`。
- E38-2 配置生效：`node --test tests/target.test.ts` 新用例分别以 `uia`、`ocr` 运行，断言非目标识别通道调用次数为 0、等待结果超时符合配置且流程结束转人工，17 pass 0 fail。
- E38-3 界面入口：中通页包含“自动流程/咨询目标/快递单号（可选）/最大轮次/回复超时（秒）”，导航与配置控件冒烟断言通过。
- E38-4 变异反向验证：临时把识别策略固定为 `auto` 后，新用例 `5 !== 0` 断言失败（16 pass 1 fail）；恢复后 17 pass 0 fail。
- E38-5 全量回归：`npm.cmd test` 86 pass 0 fail；`.\.venv\Scripts\python -B -m unittest discover -s tests` Ran 69 tests OK；`npm.cmd run build` 退出 0。

## 欠债
- 配置未持久化，重启工作台后需重新填写；第19轮再做历史任务与恢复。
- 真实客服端到端未在第17轮界面入口上重新执行；流程运行态的真实长耗时、超时与转人工现场仅由定向测试与冒烟证明。

# AIspider｜T2 + M｜开发第37轮：工作台集成自动流程

## 范围
- 将原命令行 `--flow` 流程执行逻辑抽取为可复用 `runFlowTarget`，命令行保持原日志、返回与人工接管抛错语义。
- 桌面主进程新增 `flowStart`/`flowControl` 通道：复用中通目标绑定、`createControl` 与 `conversation`，有本机 Dify 密钥时仅在主进程注入给模型调用，事件通过 `flow` 推送给渲染层。
- 支持暂停、继续、停止、人工接管；异常或人工接管时按原逻辑返回工作台；应用停止时一并停止流程。
- 保留 `--smoke` 原有用例并增加导航、配置校验与流程入口断言。

## 不做
- 不改变采集、离线模拟、密钥管理与登录态模块；不改 `python/login_state.py`、`tests/test_login_state.py` 及其调用点。
- 不新增依赖，不向渲染层暴露密钥，不向真实客服发送未经授权的消息。
- 不实现配置持久化和实时监控新面板。

## 验收
- E37-1 共享流程入口：真实驱动按键、暂停/停止/人工接管、历史人工识别、转人工重试与发送不重发语义沿用原 `--flow`；`npm.cmd test` 86 pass 0 fail。
- E37-2 安全校验：非中通业务、空目标、非法策略/轮次/超时、已有任务运行中均拒绝启动；密钥只在主进程读取并配置默认 Dify 地址。
- E37-3 工作台控制：流程日志、结果、错误事件更新界面状态；运行时暂停/继续、停止、人工接管可用，结束后按钮恢复可用。
- E37-4 桌面冒烟：`npm.cmd run build` 退出 0，`npm.cmd run desktop:smoke` 全部 PASS（含 `navigation UI + two service controls + flow config`、`flow config validation`、`business isolation`、`sample business`、`candidate review`）。
- E37-5 回归：`.\.venv\Scripts\python -B -m unittest discover -s tests` Ran 69 tests OK；未改动 `python/login_state.py`、`tests/test_login_state.py`。

## 欠债
- 真实中通客服页上的工作台流程端到端未本轮执行；此前真实第16轮证据来自命令行，不能替代工作台真实复验。
- 单进程从零「转人工→咨询→人工回复」与真实 `--control` 现场复核仍待授权执行。

# AIspider｜T2 + M｜开发第36轮：第二阶段前收尾（确定性优先、拦截兜底与转人工/咨询链路加固）

## 范围
- 规则与模板优先：问候、转人工、网点/物流查询命中固定规则时不调用 Dify；只有未命中规则才调用 Dify 工作流。
- 输入拦截：目标含敏感信息、投诉、金额或承诺类内容时，不发送真实消息，直接进入人工接管。
- 输出拦截：模型或规则生成的回复命中敏感、投诉、金额、承诺、隐私、密钥或异常格式时永不发送，改发固定安全话术并人工接管。
- 转人工请求：模型或固定输出「人工客服」视为转人工意图；只有新客服回复仍显示机器人或未确认接入人工时，才继续发送「人工客服」，最多 3 次；出现已接入人工标记、验证码/密码、未知状态、超时或页面缺失时立即停止；满 3 次仍未确认人工接入时写入模型调用日志并转人工接管。
- 已有历史显示人工已接入时，不重复发送「人工客服」，直接按目标发送咨询内容并等待人工回复。
- 真实页面兼容：时间戳行、居中系统状态/坐席信息行不误判为异常发言；支持顶部旧消息被虚拟滚动裁掉、快速回复、多气泡合并与页面重置回业务菜单；遇到非白名单异常发言、Vision 来源或对话变化仍停止。
- 发送前核对唯一空输入框与草稿一致，发送后只接受原文回读；发送失败、回读失败或对话变化立即停止且不重发；元素缺失、歧义、遮挡或草稿不符时不盲点。
- 全流程可暂停、停止与人工接管；命令行 `--flow` 接入目标、订单号与 `--control`。
- 图片四项达成并写入 README：分流策略、关键拦截、兜底链路、效果校验（双向核对拦截准确度）；本项目突出确定性优先、fail-closed、TDD/变异验证与安全/流程/页面适配分层。
- 全程不修改 `python/login_state.py`、`tests/test_login_state.py` 及其调用点；不打印或记录密钥；不虚构单号、隐私或投诉。

## 不做
- 不进入第二阶段任务配置中心、实时监控或界面改版。
- 不新增依赖，不改变对外 CLI 参数兼容边界。
- 不自动重发失败发送，不点击外部链接，不将未知或异常发言当作成功。
- 真实链路不提交虚构单号、隐私或投诉；未经授权不向真实客服发送额外内容。

## 验收
- E36-1 规则分流：问候、转人工、网点/物流查询命中规则直接回复且 `modelCalls=0`；未命中规则才调用 Dify。
- E36-2 转人工重试与停止：机器人回复时重复请求最多 3 次；3 次未确认记录日志并转人工接管；人工接入即停；排队/验证码/未知/超时均立即停止；历史已接入人工不重复发「人工客服」，直接咨询并接收回复。
- E36-3 输入/输出拦截：敏感/投诉/金额/承诺输入不发送；危险输出永不发送，改发固定安全话术并人工接管；正常问候、网点与普通客服回复不被误拦。
- E36-4 兜底链路：Dify 异常或拦截输出回落固定安全话术并人工接管；暂停、停止、人工接管可用。
- E36-5 真实页面发送与回读：时间戳、居中系统状态/坐席信息、快速回复、顶部裁行、整页重置菜单、多气泡合并均可核对；重复回显、改字、旧行被改、未知发言、Vision 来源、对话变化均拒绝且不重复点击发送。
- E36-6 全量回归：`npm.cmd test` 85 pass 0 fail、`npm.cmd run build` 退出 0、`.\.venv\Scripts\python -B -m unittest discover -s tests` Ran 69 tests OK；定向测试 `node --test tests/flow.test.ts tests/safety.test.ts tests/target.test.ts` 31 pass 0 fail。
- E36-7 变异反向验证：关闭转人工重试、关闭 generate 输出拦截、关闭规则开场三项分别使 flow 测试变红，恢复后 10 pass 0 fail。
- E36-8 第16轮真实端到端：经授权在真实中通客服页完成转人工（人工客服代表接入）与咨询链路（发送网点咨询句并收到人工回复），全程模型调用 0 次；如实记录解析停止、修复复验、页面重置与消息重复。

## 欠债
- 真实第16轮转人工与咨询跨两个真实 CLI 进程完成：首次流程发出「人工客服」后真人已接入，但旧解析器遇到居中系统状态行报错停止；修复后第二个流程识别历史人工并完成咨询，尚未在同一进程内从零跑通「转人工→咨询→回复」。
- 真实页面在转人工过程中出现整页重置为业务分类菜单，期间发送过重复的「人工客服」；真实 `--control` 人工接管交互仅离线测试，未现场复验。
- 真实咨询人工回复「哪个网点」后按“收到人工回复即结束”停止，未继续补充具体网点追问；真实 Dify 输出拦截与异常兜底本轮由离线测试证明，规则分流场景真实调用模型次数为 0；验证码、超时、排队满 3 次未确认真实现场复现。

# AIspider｜T2 + M｜开发第35轮：一期第16轮端到端真实验收

## 范围
- 用户明确授权后，在真实中通客服页完成一次不含虚构单号、隐私信息、投诉内容的咨询任务。
- 真实解密本机密钥调用 Dify 工作流并审查输出；通过现有真实驱动键入、核对草稿、仅点击一次发送并回读。
- 每次发送前人工核对形成暂停点；输出不适用时停止自动发送并人工接管；得到答复后停止且不重发。
- 如实记录真实过程、未验证项与阻塞，不在验收轮扩大实现范围。

## 不做
- 不改动业务代码、登录态保存与冷启动模块、依赖或界面。
- 不提交虚构运单号、个人隐私或投诉，不点击外部链接，不自动重发失败发送。
- 不用离线模拟代替真实 Dify 或真实客服交互。

## 验收
- E1 真实 Dify：解密本机密钥调用工作流，检查输出拦截与人工接管条件。
- E2 真实咨询：经授权发送安全消息并回读机器人答复，完成一次查询任务。
- E3 暂停/停止/接管：每次发送前可暂停核对；输出不适用时停止自动发送并人工接管；得到答复后停止且不重发。
- E4 基线回归：`npm.cmd test`、`npm.cmd run build`、`.\.venv\Scripts\python -B -m unittest discover -s tests`。

## 欠债
- 真实命令行 `run auto` 仍未接入主动开场、完整上下文和暂停/停止/人工接管控制；本轮真实咨询由人工监督的临时脚本串联真实驱动与 Dify 完成，产品自动闭环未通过端到端验收。
- 真实 Dify 工作流对“查询网点电话”在无订单上下文中两次返回“人工客服”，需人工接管；临时执行时调用记录默认路径受沙箱限制报 EPERM 写入失败，业务正常返回，默认路径写入未复测。

# AIspider｜T2 + M｜开发第34轮：一期第15轮输入与发送校验

## 范围
- 输入前校验仍绑定同一中通客服窗口、同一域名与登录状态，且对话未变化、目标仍为唯一空输入框。
- 实际键入前再次校验输入框仍唯一且为空；输入后回读值必须等于待发送文本。
- 发送前核对唯一输入框草稿等于待发送文本；点击发送前再次校验窗口与对话未变化。
- 发送后只接受对话在原有记录末尾恰好新增一条我方消息且文本一致；否则超时停止，不重复点击发送。
- 其他非中通目标行为不变，不改变发送授权边界。

## 不做
- 不改动登录态保存与冷启动模块。
- 不发送真实客服消息，不修改工作台界面和模型调用逻辑。
- 不自动重试发送，不把识别不确定或对话变化当作成功。

## 验收
- F1 输入前页面与输入框校验：实际键入前输入框已非空或页面控件改变时停止，不发送键盘输入。
- F2 发送后回读：只有新增一条文本一致的我方消息才算成功；重复回显或未新增不算成功。
- F3 失败不重发：回读失败或对话变化后整轮停止，发送按钮只点击一次。
- 命令：`.\.venv\Scripts\python -B tests\test_resume.py`、`npm.cmd test`、`npm.cmd run build`、`.\.venv\Scripts\python -B tests\test_login_state.py`。

## 欠债
- 真实端到端完整咨询验收留待一期第16轮，需要用户授权后单独进行。

# AIspider｜T2 + M｜开发第33轮：中通窗口未最大化时自动最大化

## 范围
- 中通专用浏览器窗口被定位到前台后，若未最大化则执行最大化；已最大化时不重复操作。
- 直接绑定中通窗口采集前同样检查并最大化；最大化完成且窗口稳定后再记录窗口矩形并继续绑定。
- 非中通目标窗口不自动最大化。
- 最大化失败或超时则停止，并给出明确原因。

## 不做
- 不改动登录态保存与冷启动模块。
- 不调整定位比例、方向阈值或识别逻辑。
- 不恢复用户原来的窗口大小。
- 不发送真实客服消息，不修改工作台界面。

## 验收
- F1 定位：目标窗口未最大化时调用一次最大化；已最大化时不调用。
- F2 绑定：绑定中通窗口前未最大化则最大化后再取窗口矩形；已最大化时跳过。
- F3 失败：最大化后未进入最大化状态时停止，不继续绑定与记录。
- 命令：`.\.venv\Scripts\python -B tests\test_resume.py`、`npm.cmd test`、`npm.cmd run build`、`.\.venv\Scripts\python -B tests\test_login_state.py`。

## 欠债
- 最大化后依赖窗口布局恢复为校准比例，未解决任意窗口尺寸的定位适配。

# AIspider｜T2 + M｜开发第32轮：一期第14轮对话状态机

## 范围
- 离线模拟对话按显式阶段运行：主动咨询、等待回复、理解回复、继续追问、判断结束；异常或需人工核对时进入人工接管并结束。
- 主动咨询只在开场执行一次：首轮生成并回读开场消息，此后不重复开场；已有历史时仍只发送一次开场。
- 等待回复：开场发送回读后进入等待；无新客服消息时保持等待，不重复生成、不重复发送；只接受稳定核对后的客服新消息。
- 理解回复：收到稳定客服新消息后进入理解，生成回复时携带最新客服消息与最近对话上下文。
- 继续追问：未结束时携带更新后的完整对话上下文进入下一轮；同文但新编号的客服消息也按新消息处理。
- 判断结束：完成标记、报单号即停、达到五轮上限均进入判断结束并停止发送；要求人工核对、输出异常、读取失败、等待超时、回读失败进入人工接管并停止。
- 每个对外可见状态快照都标明当前阶段，既有状态文案、草稿检查点、暂停后不提交等行为保持兼容。

## 不做
- 不改动登录态保存与冷启动模块。
- 不发送真实客服消息，不触发中通自动对话发送，不修改真实浏览器操作。
- 不改变输出拦截、长度、控制标记与回读失败不重发规则。
- 不做界面改版、模型调用记录变更或费用统计。

## 验收
- S1 主动咨询：查件与拒收场景初始阶段为主动咨询，开场消息只发送一次，后续轮次不再以主动咨询阶段生成。
- S2 等待回复：开场发送后阶段为等待回复；无新客服消息时多次轮询不新增生成与发送；新编号同文客服消息仍被识别并进入理解。
- S3 理解回复与继续追问：稳定客服新消息核对后阶段为理解回复；后续生成阶段为继续追问，生成输入包含此前双方完整上下文与最新客服消息。
- S4 判断结束：正常完成、报单号即停、五轮上限分别以目标完成、已报单号，停止、已达五轮上限结束且阶段为判断结束，结束后不再生成或发送。
- S5 人工接管：索要验证码、输出异常、工作流失败、等待超时、回读失败进入人工接管阶段，并保持既有发送次数与不重发行为。
- S6 兼容：既有对话、草稿暂停、停止与读取降级断言全部通过；场景快照均带阶段，暂停后停止不提交。
- 命令：`node --test tests/state-machine.test.ts`、`npm.cmd test`、`npm.cmd run build`。

## 欠债
- 阶段状态仅在离线模拟中体现，真实命令行尚未接入主动开场与完整上下文，待第15–16轮验证。

# AIspider｜T2 + M｜开发第31轮：Dify 工作流真实联调与调用记录

## 范围
- 用户检测 Dify/DeepSeek 或业务生成回复时，系统每次实际调用模型都在本机追加一条调用记录：时间、服务、操作、应用类型、接口、输入、返回、耗时、用量（服务返回时）、状态及拦截或失败原因。
- 调用记录默认写入 `%LOCALAPPDATA%\AIspider\zhongtong\model-calls.jsonl`，可用 `MODEL_CALL_LOG` 覆盖；工作台与命令行启动时生效。
- 调用记录不包含 API Key、Authorization 头；写入失败时业务调用仍正常返回，并输出包含“调用记录写入失败”的可读告警。
- 工作流业务输入使用 `kefuinput` 携带目标、订单号、客服最新消息和最近 12 条对话；只接受 `outputs.output`。
- 异常输出（思考标记、控制字符、疑似密钥、空、非文本、缺字段）、工作流失败、超时、HTTP 错误、非 JSON 与网络错误均按既有规则停止，并在调用记录中标记为 `blocked` 或 `error` 及原因。

## 不做
- 不改动登录态保存与冷启动模块（`python/login_state.py`、`tests/test_login_state.py` 及其调用点）。
- 不发送真实客服消息，不触发中通自动对话发送。
- 不记录 API Key、Authorization、Cookie 或登录凭据；不上传调用记录；不接入费用估算或远程监控。

## 验收
- A31 调用记录：设置本机记录路径后，`checkModel('Dify')` 与 `conversation()` 各追加一行 JSONL，含 service/operation/appType/endpoint/input/output/durationMs/tokens/status/at，文件不含密钥和 Bearer。
- B31 失败记录：思考标记输出记为 `blocked` 且 issue 为思考标记；超时记为 `error` 且 error 为超时；HTTP 500 记为 `error` 且 error 为 HTTP 500。
- C31 写失败兜底：记录路径不可写时业务回复仍返回，`console.warn` 告警一次且含“调用记录写入失败”。
- D31 默认路径：未设置 `MODEL_CALL_LOG` 时位于 `%LOCALAPPDATA%\AIspider\zhongtong\model-calls.jsonl`；设置后优先使用。
- E31 真实 Dify 工作流：用本机加密配置执行固定检测样本与合成 `kefuinput` 上下文业务输入，核对输出校验、拦截/错误分类及调用记录（含用量），不发送真实客服消息。
- 命令：`node --test tests/model-log.test.ts`、`npm.cmd test`、`npm.cmd run build`。

## 欠债
- 真实工作流业务分支、上下文、超时与调用记录联调结果见验证记录.md。
- 调用记录为本地明文 JSONL（不含密钥），未做轮转与费用统计；对应后续第20轮监控增强。

# AIspider｜T2 + M｜开发第30轮：浏览器冷启动登录态本地快照

## 范围
- 本人手动登录专用浏览器成功后，只读取当前浏览器上下文返回的 zto.com 及子域 cookie/localStorage/sessionStorage，写入 `%LOCALAPPDATA%\AIspider\zhongtong\login-state.json`；原子写（.tmp + os.replace），文件仅当前用户可读写。
- 保存时机：登录确认后立刻保存一次，之后每 20 秒保存一次，工作台正常停止/退出前再保存一次；保存与恢复失败必须输出可读日志。
- 冷启动启动专用浏览器后，先读取快照：只补浏览器中缺失的 (name, domain, path) cookie（含 expires=-1），不覆盖已有 cookie；页面存储通过页面加载前脚本回填，仅在当前值为空时写入；恢复后再打开 myExpress 页面。
- 删除快照文件或点工作台“清除登录态”按钮后，冷启动不再恢复登录态，官网要求重新登录。
- 日志只记录 cookie 数量、域名、关键 cookie 名称的是/否（如 OFFICIAL_TOKEN=True），不出现任何 cookie 或存储明文值。

## 不做
- 不保存账号、密码、二维码、短信验证码；不调用登录接口；不自动完成登录、验证码或扫码。
- 不读取、不保存与 zto.com 无关域名（含伪装子串域名）的 cookie；不上传网络；不跨用户/跨机器共享。
- 不绕过登录页、验证码、风控；不伪造服务端认证状态；不改变一期12不自动发送的边界。

## 验收
- A30 保存：本人手动登录后 25 秒内，快照存在且包含 expires=-1 的登录 cookie；日志无明文值。
- B30 恢复：完全关闭浏览器进程后，用同一配置目录启动并执行恢复，官网显示已登录。
- C30 退出：删除快照或点“清除登录态”后冷启动，官网要求重新登录。
- D30 命令：`.\.venv\Scripts\python -B tests\test_login_state.py`、`.\.venv\Scripts\python -B tests\test_resume.py`、`npm.cmd run build`、`npm.cmd test`。
- 自动检查以外，A30–C30 的真实中通官网效果需本人现场登录核验；本机已用 HTTP 测试页 + Edge 无头冷启动验证同机制（会话 cookie、localStorage、sessionStorage）。

## 欠债
- 真实中通官网 A30 保存、B30 冷启动恢复、C30 清除后冷启动要求重新登录均已于 2026-12-22 现场通过；清除后重新登录并再次保存、冷启动自动登录也已复验通过（见验证记录.md）。当前快照有效，专用浏览器已登录运行。
- 若官网更改关键 cookie 名称、改为持久 cookie 或调整安全策略，需复验；快照不加密，依赖当前 Windows 用户目录权限，请勿复制或分享。

# AIspider｜T2 + M｜开发第29轮：专用浏览器独立启动与身份核验

## 范围
用户开始时复用专用登录环境，独立确认官网状态与客服可用性。

## 不做
不代认证，不复制凭据，不发送，不把客服可用当作服务端认证证明。

## 验收
- A29 工作台退出重开后，用户能复用同一专用浏览器，进程号与创建时间不变；创建失败显示原因，不重复启动。
- E29 已确认的专用浏览器与身份不明进程共存时，只复用已确认目标；只有身份不明进程时停止新开。
- W28 用户重启工作台，专用浏览器独立运行；有原窗口时不重复启动。
- G28 用户等待登录，仅标题改变时重新核验；失焦、进程或位置改变时停止并说明原因，超时不点击。
- L01/L05/L08 官网提示登录时用户开始，系统等待本人认证，不点入口；确认退出标志后自动继续一次。
- L02/L04 重启工作台或关闭客服后用户开始，系统复查已有客服输入能力或复用官网入口。
- L03/L07 浏览器退出后，无论历史记录是否损坏，用户开始都使用同一配置与固定个人页。
- L06 无证据或网络异常时用户看到未知；无权限、超时停止。持续采集失效不再截图。

## 欠债
真实重启保持与本人认证续跑待验。

# AIspider｜T2 + M｜开发第26轮：一期12单击冷启动

## 范围
本人已登录并成功进入过客服，关闭专用浏览器后，从工作台一次开始恢复客服。

## 不做
不复制凭据、不手动导航、不重复打开或点击、不发送。

## 验收
- 有效登录且有历史定位时，用户只点一次开始，系统自动进入客服并更新定位；旧定位也适用。
- 无历史时沿用首次启动；失效登录提示本人登录；权限不足、超时或无法确认时不报成功。

## 欠债
冷启动个人页显示请登录后查看订单信息，未进入客服，未确认登录保持；页面内登录提示仍需识别。

# AIspider｜T2 + M｜开发第25轮：一期第12轮个人页进入客服

## 范围
本人登录后从专用浏览器的「我的快递」复用在线客服入口。

## 不做
不扩展其他个人页，不新开替代窗口，不代登录或发送。

## 验收
- 已有客服时用户开始采集，直接绑定；仅有我的快递时在原页点击一次在线客服，成功绑定客服后更新快照。
- 页面不符、无权限、入口缺失或等待超时，停止并提示，不能重复点击。独立复验不得点击。

## 欠债
跨重启登录持续性及过期待验。

# AIspider｜T2 + M｜开发第24轮：一期第12轮中通专用浏览器与登录环境恢复（前轮保留为历史基线）

仅限授权测试场景，不作为真实业务上线验收。以下为预期行为，不表示均已实测。

## 范围

开发24：用户首次开始中通采集时，系统只启动专用浏览器，登录由本人完成。再次开始时优先复用专用页；重启后使用同一浏览器保存的登录环境，重新核验页面。

开发23：用户连续读取中通会话时，系统应区分同文气泡、历史和新增，遇到方向冲突或登录跳转交由本人核对。复验既有停止和回读行为。

第22轮：区分工作台主动开始和独立采集复验，后者只复用客服。

第 21 轮：中通工作台只列当前可见对话气泡内的正文。

第 20 轮：用户进入中通时，优先复用已有客服，其次复用官网，新开前复查。

第 18 轮仅在中通采集结果中提供本地查件预演，不联网、不发送、不保存预演内容。

第 17 轮仅处理恢复原客服标签后停在中通官网首页的情况。

第 16 轮按最新要求改为问配送位置、对方索要单号后只报一次纯数字号码，随即停止。外部页面只读。

第 14–15 轮限离线拒收咨询演练、现有命令行控制标记拦截与提交前草稿复核。

第 11 轮限中通可见区域，自动模式发现气泡跨界或仅剩时间控件时转本地图片核对。

第 10 轮接续第 9 轮现场样本，仅在中通只读工作台提示方向、合并同卡片、标出稳定新增。

第 9 轮仅在中通工作台本地图片识别中排除可定位的推荐菜单。

第 8 轮只处理绑定中通客服时地址栏暂缺。

第 7 轮只处理工作台中通只读采集的推荐菜单与候选归属。下文其他轮次为历史基线。

第 5 轮只改中通客服页面复用与登录环境恢复。第 4 轮及之前为历史基线。

本轮在真实只读结果中人工区分气泡，在离线任务中逐步执行、暂停、继续、停止并展示草稿。

本轮用户选择已接入业务时，工作台展示该业务支持的能力，切换时清空旧结果和运行日志。原采集与离线模拟继续独立运行。

第 2 轮仅限中通模拟入口。用户启动后，系统以咨询方身份提问、读取对话、回复并核对，每次运行独立。以下原采集行为保持不变。

- 用户启动或继续中通采集时，系统必须自行查找可见客服窗口，缺失时经官网进入，显示阶段，验证后读取。固定流程不得调用模型。
- 用户单独测试服务时，系统只发送固定无业务数据样本，区分未配置、未验证、成功和失败。

- 在用户已打开授权目标的前提下，用户选择目标并启动读取，系统必须按该目标的规则采集可见内容，默认不输入、不发消息、不上传图片。
- 在中通客服会话中，用户明确确认校准和发送后，系统必须仅针对启动后的稳定新客服消息生成回复，并核对操作结果。

## 不做

开发24：不接管日常配置，不复制登录凭据，不承诺延长网站有效期，不改变消息采集和发送权限，不替用户关闭窗口。

开发23：不主动开页、不退出登录、不外发真实信息、不启用自动发送；离线回放不能替代真实咨询。

第22轮不换技术、不关闭页面、不改显式命令行进入客服行为。

第 21 轮不改命令行发送、其他业务、截图范围或方向判断。

第 20 轮不关闭旧窗口、不覆盖其他网页、不改变登录或发送权限。

本轮不接真实订单、不发消息、不再调用收费工作流、不开放工作台发送权限。

第 11 轮不滚动、不补全不可见正文、不把图片结果或不明通知当成已确认对话。

第 10 轮不自动核对、不发送、不跨任务保存，不凭文字或单点判方向，不推断未知系统提示。

第 9 轮不推测发送方、不上传或保存画面、不改命令行。

第 8 轮不另开窗口、不放宽身份核验、不改导航或登录。

第 7 轮不自动确认气泡，不改变登录、命令行发送或模型调用，不把图片文字当作已核对消息。

本轮不连接真实客服、付费服务或真实订单，不修改实际发送权限，不将模拟结果视为现场校准。

- 工作台不代登录、不发言、不上传采集内容，不接入知识库或自主模型规划，不改变记事本切窗方式。

- 在出现登录或身份验证时，用户必须亲自完成，系统不代填凭据、不处理验证码。
- 在用户仅选择可见内容采集时，系统不承诺遍历历史记录、后台运行或自动适配所有软件。

## 验收

开发24：只有日常页时，用户开始采集，系统忽略日常页，只在确认专用浏览器不存在时启动一次。已有专用进程但页面不明、无权限、未安装或等待超时时停止提示。确认客服页后记录恢复位置与核验时间；重启时快照缺失或损坏仍复查专用窗口，登录失效由本人处理。

开发23 / 第12轮：用户恢复原浏览器时，若窗口短暂延迟进入前台，系统确认后才继续；持续未到前台则停止，不切标签、不重开。

开发23：当首次读取无可靠方向时，用户继续采集，首次可确认的历史不报新增，同文新气泡连续稳定后只提示一次。同一气泡左右归属冲突时，用户看到未知方向且无新增。恢复或读取客服页遇到明确登录跳转时，系统停止并提示本人登录；无权限、超时仍停止。用户在草稿处停止后不得提交，回读失败不重发。

第22轮：独立复验找不到客服时复查一次，仍未定位则提示，禁止打开官网或点击入口；复查命中则采集。工作台点击开始仍先复用，无页面只打开一次。定位异常直接停止。

第 21 轮：用户读取中通窗口时，控件和图片候选都排除气泡外时间、菜单和边角文字，保留气泡内同文。无气泡证据不输出对话，保留画面核对；读取异常停机。

第 20 轮：用户进入时，旧页退回首页但另有唯一客服标签，必须核验并复用客服；多个候选、错域或读取报错则停止。首次未找到任何目标，复查出现客服或首页必须复用；仍无目标才打开一次官网，等待超时不重开。

- P18 空画面仅显示开场示例；存在未确认项时不展示输入。核对完成后仅用当前画面已确认对话，按查件目标、示例单号、最新客服消息、最近记录展示本地预览。识别失败、超时或权限不足沿用 N2，不生成新预演。

- R17 用户启动中通采集时，恢复标签短暂经过官网再进入客服则直接复用；稳定停在官网首页则复用首页，点击一次在线客服并核验客服页，不新开官网。其他域名、非首页、无法核验、权限不足仍停止；入口缺失或超时不重复点击。

- Q1 开场时提供目标、单号、未发言说明和空历史；续问时提供最近一条客服消息、最近 12 条双方记录。
- Q2 选择离线查件后，用户应只见我方询问位置、客服要求单号、我方纯数字单号，回读后立即结束，无第三次生成。未明确要单号不报号。异常沿用 B2。

- N14 用户选择拒收演练，必须先转人工、确认接入后原样报单、再提诉求；询问是否登记时继续，明确登记后才结束。遇到索要验证码则转人工。
- N15 用户运行对话时，完成标记只结束，人工标记或夹杂控制标记的回复停止待人工，均不得输入。失败、无权限、无新消息和超时沿用 B2、A7。
- N16 用户在草稿核对后修改内容，提交前必须停止，不点击、不重发。

- K1 用户读取跨界气泡，自动模式转本地图片，手选控件时标明截断，两者不得将残句提示为新增。
- K2 用户自动读取仅剩时间的画面时尝试本地图片，快捷按钮不回灌，仅菜单沿用原规则。
- K3 图片为空或方向不明时用户看到人工核对提示，不计已确认；失败、权限与超时沿用 N2。

- J1 已有现场布局时，用户采集应看到右侧我方、左侧客服方向提示，时间和卡片按钮不计对话；未知结构保持未确认。
- J2 同卡多行只显示一条，其他同文气泡各自保留，提示不代替人工确认。
- J3 用户连续读取，首帧作基线，同文不同编号的新增气泡连续两次不变才提示一次；中断、内容变化重新观察。失败及超时沿用 N2。

- I1 中通用户选择图片识别，推荐菜单内的文字不得列为候选，菜单外同文保留。
- I2 用户采集时无法定位菜单，保留原始候选待核对，不猜测方向。
- I3 用户切换到其他业务，不应用中通菜单规则；失败、权限、超时沿用 N2。

- H1 用户绑定中通客服时，地址栏暂缺后恢复唯一且域名正确，必须继续并只更新一次快照。
- H2 地址栏持续缺失时，最多再查两次，停止绑定且不写快照。
- H3 地址栏不唯一、错域、失去前台或无权限时，本次绑定必须失败，不写快照。

- G1 中通页存在推荐菜单时，用户采集必须仅排除结构匹配的推荐项，结构不全不能据此排除。
- G2 用户采集同文菜单与其他文字时，其他文字保留独立编号，人工核对前方向未知。
- G3 用户自动采集只含推荐菜单的区域时，必须显示排除数且无候选，不再识别同一菜单；手选图片识别仍需人工核对。无文字、失败、权限与超时沿用 N2。

- F1 当另一进程处于前台时，中通采集结束必须恢复工作台并获得键盘焦点，不能只闪任务栏。最小化也应恢复；系统拒绝时显示未回台提示，不持续抢焦点。其他业务不主动回台。

- E1 已有唯一客服标签时，用户反复采集或重启工作台，必须优先恢复该标签，不再打开官网。多候选、无法核验域名或恢复失败时停止。
- E2 用户切到其他标签或最小化后再采集，必须尝试从上次成功绑定的页面快照恢复。原窗口关闭时可重新进入官网，沿用浏览器保留的有效登录；登录过期需本人完成。
- E3 用户绑定客服成功后必须更新本机恢复快照，不保存登录凭据、地址参数或聊天正文。快照损坏时不得据此操作。

- D1 中通采集后，候选文字不算对话。用户对照标记指定方向后只计入对应行；新画面不沿用标注。没有文字可手动切换识别方式。
- D2 模拟暂停期间不推进，继续沿用原进度；停止后不能继续提交，重开从零开始。失败、无权限和等待超时转人工。
- D3 模拟提交前展示草稿；暂停期间上下文改变或草稿不符必须转人工，不提交。正常结束显示四条对话与三次调用。

- C1 新增只读业务后，用户选择它，必须看到其名称、识别范围和操作提示，读取按其规则返回，不能默认继承客服模拟或回台。
- C2 用户切换业务后，不得看到上一业务的画面、消息、日志或专属操作；运行中禁止切换。未登记的目标必须在设备操作前拒绝。
- C3 用户选择中通时必须仍可模拟四条对话并回到其他业务；真实采集的空结果、失败、超时和权限规则沿用 N2。

- B1 用户开始模拟时，系统必须主动提问；固定欢迎语与气泡同为“你好”时，仅对话气泡进入记录，重复画面不重复追加，稳定两次的新客服消息才触发后续回复。
- B2 控件无有效证据时，系统必须尝试本地视觉；两者均空、方向不明、无权限、等待超时或用户停止时，不再生成或提交，显示原因。
- B3 模拟服务返回完成标志时，系统必须结束；异常输出、上下文改变、草稿或发送回读不一致时，必须转人工，不重发。最多五次模拟提交。

S2：中通采集结束时，用户无需手动切换，原工作台恢复到前台显示结果或失败原因。等待登录、连续读取间隔不切回，记事本行为不变。

- S1 工作台已启动时，用户再次普通启动，必须恢复并聚焦原窗口，不清空任务；用户主动换密钥时，仅确认后才关闭旧窗口再启动，不得同时显示两个工作台。

- N1 已有客服窗口时，用户启动任务必须直接读取；没有时只点击一次官方入口，登录由本人完成，等待结束自动校验。
- N2 用户停止或暂停时不得继续点击；候选不唯一、权限不足、窗口变化或超时时停止并显示原因；无文字显示空结果。
- M1 用户分别检测服务时只发送测试文本；缺密钥、超时、鉴权失败、服务响应结构无效或工作流失败均不得显示成功或触发保存。服务成功但输出异常时，必须区分连接成功与输出拦截，允许加密保存，仅显示脱敏原因和统计，不回显正文。命中思考标记、异常控制字符或明显密钥特征时拒绝整条业务回复，不自动重试。重复点击检测不得并发。
- M4 两个服务检测返回格式合规的 501 字符文本时，工作台必须显示成功、输出长度、耗时及可用的用量，触发加密保存，不展示正文；业务回复 500 字符允许通过长度检查，501 字符必须停止发送。
- M2 用户未检测时不调用任何模型；无密钥也能读取。
- M3 用户确认检测并成功后，仅该服务的密钥按项目在当前 Windows 账号下加密保存；重启自动复用，不自动联网。取消、失败或无法加密时，不覆盖已有有效配置，不写入明文。

| 编号 | 前提与操作 | 必须出现的结果 |
|---|---|---|
| A1 | 已有两种目标，用户分别选择记事本和中通 | 两者按各自规则运行；记事本不出现客服发送流程 |
| A2 | 用户在客服页启动探测 | 显示控件类型、位置和文字长度，不显示消息正文 |
| A3 | 用户读取有可用文字控件的区域 | 返回控件文字；无可用文字时才尝试本地截图识别，两者都空且未允许外发时返回空列表 |
| A4 | 目标窗口不匹配、无法确认域名或失去前台时，用户尝试操作 | 校验失败后停止，不继续输入或点击 |
| A5 | 用户缺少校准或发送确认之一时启动自动对话 | 拒绝发送；两项均确认时，现有记录只作为基线 |
| A6 | 新客服内容连续两次相同且本轮会话未处理过该文本时，用户保持窗口不变 | 生成一次回复；我方、方向不明或已处理的相同文本不触发回复 |
| A7 | 回复为空、超长、含未闭合思考标记，或服务拒绝访问、超时时，用户等待回复 | 停止，不把异常内容发给客服 |
| A8 | 用户在生成期间收到新内容，或输入回读不一致 | 停止提交；已输入的草稿由用户核对 |
| A9 | 点击发送后用户等待确认 | 仅最新我方内容与回复一致时显示本轮已回读；无法确认则停止，不重复点击 |
| A10 | 用户持续运行自动对话 | 等待新消息超时则停止；完成五轮后退出。仅由远程视觉判断的新客服内容不得直接自动回复 |

## 欠债

开发24：尚未实开专用浏览器、本人登录、验证跨重启持久化或真实失效。若浏览器只剩后台进程且窗口已关闭，按身份不确定停止，待现场核实。阻止一期登录恢复验收。

开发23：旧页退回官网后有非中通标题误命中；无正文时不能证明新气泡识别。真实登录失效、带正文的视觉降级、真实新增与全程暂停接管尚未验收，阻止一期通过。

第22轮：不能据此认定历史未命中的具体原因，也无法保证系统暴露全部后台标签。

第 21 轮：控件树缺失时无法证明图片文字属于气泡，不按坐标猜测。

第 20 轮：已复验真实旧页，旧记录失效分支只做模拟；无定位记录且标题无法识别的后台页不能保证命中。

- 第 14–15 轮阻塞真实发送：拒收演练按固定事件推进，非真实工作流。命令行仍只传最后一条消息，无完整目标、订单与历史，未验证真人接入及真实消息增量。提交前比对与点击不是原子操作。

- K1–K3 只覆盖可定位的跨界容器、仅时间或空画面。整帧转图片时不提示新增。部分控件无声缺失、未知通知及真实页面回退待验。第 12 轮现场找不到可复用标签，未验收。

- J1–J3 方向仅供核对。新版现场两帧未包含右侧样本，未验真实新增。左侧普通消息可能是系统通知；裁剪可能截断卡片。滚动、重建或复用编号可能误报或漏报，禁止据此自动发送。

- I1–I3 已排除可定位菜单，控件与截图不同步可能误判。未确认双方气泡或系统提示；菜单外一条无控件佐证，不用于回复。第 8 轮复用绑定本次成功，未复现间歇性地址栏缺失。

- H1–H3 已通过模拟窗口测试。未找到可复用客服标签，无法确认原现场是否属于暂缺，仍待实测。

- G1–G3 现场只见推荐菜单，不能证明双方方向；图片识别无容器证据。恢复已有标签时一次未能确认地址栏，已按规则停止绑定，待复现。阻塞真实自动对话。

- B1–B3 仅通过模拟。真实采集缺少可靠的气泡归属与稳定编号；现场前台标题不匹配，未校准。真实工作流与发送仍阻塞。

- 阻塞真实发送：现场校准区域、气泡方向、时间戳、控件唯一性；核对多行消息和部分文字缺失。人工确认开关不是自动检测。
- 阻塞外部联调：核实服务权限、图片能力与数据授权。对未脱敏截图默认禁止外发。
- 局限：相同文字可能误去重；画面回读不是服务端回执；尚未验证不同缩放和多显示器。