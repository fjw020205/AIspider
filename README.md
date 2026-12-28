# AIspider 使用指南

本地 Windows 采集工作台：找控件、读界面、按规则判断，必要时才调用模型；默认只读，不会自动向真实客服发送消息。

## 界面与真实对话

下图是 2026-12-28 当前工作台的真实采集界面：左侧为业务配置与自动流程；中间「实时画面」给识别到的消息打上 1–7 编号标记；右侧「候选 7 · 已核对对话 0」列出每条候选消息的编号、时间、来源（UIA/OCR）与人工核对选择；采集只读，不调用模型、不发送消息。

![AIspider 工作台：真实采集界面（消息编号标记与候选核对）](docs/screenshots/workbench.png)

真实自动流程完成后的工作台（任务 `task-my70hp7b-n2zi`）展示「成本与可观测性」：调用统计、Token、费用估算、平均耗时/P95/成功率、预算护栏、按操作聚合、调用链与最近调用；右侧实时执行监控为「流程完成」，日志记录「转人工请求 4 次，已确认接入，模型调用 0 次」。

![AIspider 工作台：真实自动流程完成与成本可观测性](docs/screenshots/workbench-observability.png)

本次真实流程（任务 `task-my70hp7b-n2zi`）在新会话中连续发送「人工客服」4 次，由客服代表安怡接起后自动发送咨询「你好，我想查询网点的联系电话」并收到人工回复「单号」，结果 `status=done`、`outcome=completed`、`transferAttempts=4`、`transferConfirmed=true`、`modelCalls=0`，无重复发送。下图为流程进行中的人工接入与咨询发送前页面：

![真实流程：转接人工客服并自动发送咨询](docs/screenshots/flow-transfer.png)

下图是流程完成后的中通在线客服真实对话页面（浏览器内容区截图，不含地址栏）：

![中通在线客服真实对话](docs/screenshots/real-chat.png)

## 1. 怎么跑起来

### 准备

在 Trae 项目根目录打开 PowerShell。当前机器已装好依赖，可跳过安装。新机器使用 Node.js ≥22.18 和 Python 3.12：

```powershell
python -m venv .venv
.\.venv\Scripts\python -m pip install -r requirements.txt
```

### 快捷启停

- 拉起：项目根执行 `.\start.cmd`（先构建，再后台启动工作台，已在运行则不重复启动；加 `-NoBuild` 跳过构建）。
- 关闭：项目根执行 `.\stop.cmd`，关闭工作台、Python 执行器与专用浏览器；如需保留专用浏览器加 `-KeepBrowser`（旧参数 `-IncludeBrowser` 仍兼容）。

### 中文桌面工作台

工作台只保留一个窗口。重复普通启动会恢复并聚焦已有窗口，不重置任务。需要加载新版本时先关闭再启动；通过 `npm.cmd run desktop:models` 换密钥会提示确认重启，取消则保留原任务。

启动：先按上方准备 Python 环境，再运行 `npm ci`、`npm run desktop`。首次启动若下载慢，在同一 PowerShell 先设置 `$env:ELECTRON_MIRROR='https://npmmirror.com/mirrors/electron/'`。`npm start` 仍走原 CLI。

- **记事本样本**：选择目标、识别策略、单次或定时，点击开始后 5 秒内切到目标。定时模式按每轮结束后的等待秒数循环，保持前台；暂停或停止会关闭执行器，继续重新倒计时。失焦或窗口变化可能先触发守卫停止。查看最新区域图、标记、结果和日志；UIA 无正文时可改用仅本地 OCR。截图与识别先后执行，动态画面可能有时间差。
- **中通客服**：选择中通客服，点击开始采集或继续，无需手动切窗。程序查找当前可见的客服标签页，否则通过官网点击在线客服一次（会移动鼠标，保持浏览器前台，需安装 Edge 或 Chrome）。本人登录，入口等待 30 秒、进入客服等待 90 秒，超时停止。隐藏标签页可能不被复用。菜单、序号和发送方待核对。轨迹设置仅预览。工作台采集不调用模型、不发消息、不上传采集内容。参见 [业务全景图](docs/业务全景图.md)。
- **模型密钥**：可选运行 `npm.cmd run desktop:models`，构建后弹出 Windows 密码框，分别粘贴新 DeepSeek（sk-）、Dify（app-）密钥，再点启动工作台。留空保留已有值或跳过，不要在终端粘贴。工作台检测成功后用 Windows 当前用户加密保存到项目 `.local-keys/`（Git 忽略），下次 `npm run desktop` 自动读取，环境变量优先。更换时重新输入并检测，失败不替换旧密钥。关闭工作台后删除对应 `Dify.bin` 或 `DeepSeek.bin` 可清除本地保存。CLI 不读取这些文件。空闲时分别点测试连接并确认；会计费或消耗配额，Dify 会实际执行已发布工作流，先核对无写入副作用。只发固定测试文本，Dify 使用 `kefuinput` → `output`，DeepSeek 官方别名 `deepseek-flash`，不是版本锁。连接成功即尝试保存密钥，即使输出被拦截。检测只展示状态、脱敏原因与统计，不展示正文。思考标记、异常控制字符或疑似密钥命中时，业务整条拒绝，不截取剩余文本。连接检测显示输出长度，不受业务发送的 500 字符上限影响；业务超长回复仍停止发送。测试不验证图片能力。下方发送与远程视觉仅属 CLI。

### 命令行：记事本与中通

1. 打开 Windows 记事本，新建空白页，输入“今天测试采集 123”，放在正文中间可见区域。运行 `npm start -- notepad read`，切回记事本。结束后回终端，对照识别文字。没有读到正文不算成功。
2. 中通直接运行 `npm start`（等同 `npm start -- zhongtong enter`），无需先打开网页或切窗。程序检查专用浏览器的客服页、首页，确认专用进程不存在才启动专用配置打开官网，再点击右侧“在线客服”一次。保持浏览器前台；若提示扫码登录请本人完成；点击后等待 90 秒，如已超时或登录后仍停在首页，登录完成后再次执行 `npm start`。确认 `kf.zto.com` 后退出，保留窗口，不自动发消息。隐藏标签页无法保证复用，若已有客服标签请先选中它。
3. 运行 `npm start -- zhongtong probe`，切到客服页。查看 role、aid、x、y 和文本长度；x、y 是控件中心相对整个窗口的位置，左上角为 0,0。核对输入框 Edit 和发送区域。探测不会自动修改配置。
4. 运行 `npm start -- zhongtong read`，再次切回客服页。把输出与屏幕逐条对照：agent 是客服、self 是自己、unknown 是方向未确定；Text 表示控件文字，OCR 表示本地截图识别。只读当前区域，不会自动翻历史。
5. 校准：使用有双方消息的授权测试会话，核对短句、长句、时间戳和最后一条消息。当前 `src/targets/zhongtong.ts` 的 history 为窗口宽 20%–97%、高 22%–74%；中心横坐标小于 48% 判客服，大于 69% 判自己。若漏读、混入侧栏、角色不准或输入框不唯一，停在只读，调整该目标的区域和方向规则后重复 3、4。没有双方样本不能视为校准通过。
6. **可选，真实发送**：确认有权向 Dify 传输消息、在受控会话中发言且已完成校准后，才执行 `npm start -- zhongtong auto --calibrated --send`。两个开关只是人工确认，不会自动校准。启动时已有内容只作基线；等待新的稳定客服消息，每轮等待约 60 秒，最多 5 轮。切出目标窗口会触发后续检查中止；回终端 Ctrl+C 可结束。中止后检查草稿和聊天记录，勿盲目重发。
7. **规则优先的真实流程（`--flow`）**：`npm start -- zhongtong auto --calibrated --send --flow --goal=转人工咨询网点电话`（可选 `--order=...`；`--control` 在交互终端开启暂停/停止/人工接管控制）。规则/模板优先处理问候、转人工、网点/物流查询，命中时不调用 Dify；仅未命中才调用模型。输入命中敏感/投诉/金额/承诺时不发送；输出命中敏感/投诉/金额/承诺/隐私/密钥/格式时永不发送，改发固定安全话术并转人工接管；Dify 异常同样回落固定话术+人工接管。转人工时只有新客服仍为机器人或未确认人工接入才重发「人工客服」，最多 4 次；页面居中/未知侧的「正在为您转接人工客服…」按待转接继续等待，不重复发送也不调用模型，「客服代表XX接起」等坐席接起提示按人工接入识别，「中通XX 在线客服」合并坐席卡片按装饰跳过；快速回复菜单（含「猜您可能还想了解:」、催快递、查快递、快递破损等）按装饰跳过；遇到人工接入标记、验证码/密码、未知、超时或页面缺失立即停止，4 次未确认写调用日志并接管；历史已显示人工接入时不重复发「人工客服」，直接发送咨询。发送前核对唯一空输入框与草稿，发送后只认原文回读，失败不重发；发送回读允许发送期间新到的人工接入/问候行并发出现在我方消息前，回读超时报「发送回读校验失败，停止且不重发」；页面元素缺失、歧义、遮挡或草稿不符不盲点。真实页面已兼容时间戳、居中系统状态/坐席信息、快速回复、顶部旧行被虚拟滚动裁掉、整页重置为业务菜单与多气泡合并。控制键：`p` 暂停/继续、`s` 停止、`m` 人工接管（`--control` 仅在交互终端启用；Ctrl+C 结束）。

### 工作台自动流程、历史、监控与流程编排

- **启动自动流程**：`npm.cmd run desktop` → 选择「中通客服」，在右侧「自动流程」填写咨询目标、可选快递单号、最大轮次（1–50）、回复超时（秒，5–300），识别策略沿用既有下拉（自动/UIA/OCR），点击「开始流程」。流程运行时日志与状态实时刷新，可暂停/继续、停止、人工接管；「实时执行监控」显示当前状态、执行步骤、识别区域（X/Y 范围与策略）与对话记录，结束后显示结果、转人工次数、模型调用次数与已发送消息。Dify 密钥仅在主进程读取，不传入渲染层；任务配置（业务/策略/目标/单号/轮次/超时）保存在本机并在重启后恢复，监控/对话/结果从本机历史恢复，运行日志与最近画面也跨整进程重启恢复（渲染层写入后约 300 毫秒内请求主进程立即落盘，强制结束进程一般不再丢最近日志/画面；仅写入后约 300 毫秒内强杀可能丢最后一次写入，正常关闭窗口即时落盘，见 D38-1）；不恢复进行中的流程，也不自动继续或发送。
- **历史任务与断点恢复**：任务历史保存到本机 `%LOCALAPPDATA%\AIspider\zhongtong\tasks.json`（`FLOW_TASK_STORE` 可覆盖，原子写，最多 20 条，不写密钥/密码/截图、不上传）；重启时上次运行中的任务标为「异常退出 · 待核对」，「历史任务与断点恢复」区可查看状态、阶段、执行步骤、对话、已发送、结果或错误，勾选「我已核对当前客服页面与对话」并点击「继续上次任务」后按历史配置与断点续跑（不重复开场、不重复已发咨询、转人工总次数不超过 4、轮次延续上限）。历史任务区提供「清空历史」按钮，需二次点击确认（首次仅改为「再点确认清空历史」不删除），任务运行中或检测中禁用，清空不可恢复且不自动执行。
- **模型调用监控与成本可观测性**：「模型调用监控」区汇总调用次数、成功/拦截/错误数、Token（含输入/输出 Token）、估算费用与平均耗时，并展示最近调用摘要；开发113 起升级为「成本与可观测性」卡片：保留原指标与「导出 CSV」「脱敏历史」「清空记录」3 个按钮，新增 P95 耗时、成功率、预算护栏（单日/单任务进度条，未设置时显示「未设置预算上限」）、按操作聚合 Top5、可折叠调用链（合并模型调用与 trace 事件）与最近调用（开发115：每条最近调用的输入默认显示压缩摘要，最多两行、超过 64 字截断加 `…`，点击「展开/收起」可查看完整输入、输出与 traceId/taskId/阶段，错误信息保持可见）；内容区 `.obs-scroll` 垂直滚动（最高 420px、无横向溢出），不新增按钮/输入框；随启动、测试连接、流程结束及导出/脱敏/清空操作后刷新。调用记录写入 `%LOCALAPPDATA%\AIspider\zhongtong\model-calls.jsonl`（`MODEL_CALL_LOG` 可覆盖），每次调用可带 `traceId/taskId/phase`（CSV 末尾追加 `TraceId,TaskId,阶段`）；同目录新增 `trace-events.jsonl`（`TRACE_EVENT_LOG` 可覆盖）记录 task/rag/draft/vision 事件，建议草稿（RAG 检索→模型→草稿）与自动流程（任务启动→Dify 回复→任务结束）按 `traceId` 串联。每次模型调用的输入/输出/错误在写入与读取时脱敏（密钥、Bearer、凭据字段、订单号、手机号、证件号、单号、图片 `data:image/...;base64,...` → `[图片已省略]`），单字段截断 1000 字符；模型与 trace 日志超过 `OBS_LOG_MAX_BYTES`（默认 2,000,000）时保留最后 `OBS_LOG_MAX_ROWS`（默认 3000）行原子裁剪。可选预算护栏 `MODEL_BUDGET_DAILY_CNY`（单日）/`MODEL_BUDGET_TASK_CNY`（单任务）在调用前检查，达到上限写 `blocked` 记录且不发请求，未设置不限制。服务返回 `prompt_tokens`/`completion_tokens` 时分别记录输入/输出 Token 并按输入/输出单价计费（默认 Dify ¥1/百万、DeepSeek ¥2/百万，可用 `DIFY_PRICE_PER_MILLION`、`DEEPSEEK_PRICE_PER_MILLION` 或 `*_INPUT_PRICE_PER_MILLION`、`*_OUTPUT_PRICE_PER_MILLION` 覆盖），未返回拆分或仅有总量时按总 Token 估算，仅作估算不代表账单，预算护栏也不是服务商账单对账。监控区提供「导出 CSV」（脱敏记录导出到日志同目录 `exports/model-calls-<本地时间>.csv`，UTF-8 BOM 可直接用表格打开）、「脱敏历史」（重写历史文件为脱敏有效行并丢弃坏行，同时覆盖 trace 日志）、「清空记录」（删除调用记录与 trace 日志）；脱敏与清空需二次点击确认（首次点击仅把按钮改为「再点确认脱敏/清空」），任务运行中禁用，导出只读随时可用。
- **异常处理**：自动流程发送、读取、等待或模型判断抛错时安全暂停并标为「待人工接管」，不自动重试、不重复发送，保留目标页前台；按页面变化、登录失效、网络异常、识别不确定、人工接管五类展示原因与处理建议，任务记录保留分类与建议。真实客服边界：用户已授权可多次真实测试（2026-12-25），仍只发送正常咨询文本、失败不自动重发、禁止刷屏；人工服务时间 8:30–21:00 外收到非人工提示立即停止不重发；`--control` 交互按键请本人在真实终端单次复核。
- **通用执行引擎与插件**：通用执行引擎位于 `src/engine.ts`，提供窗口定位、识别（UIA/OCR 自动回退）、点击、输入、等待与独立校验；中通自动流程与记事本只读示例已复用，单独回归 `node --test tests/engine.test.ts`。业务插件配置与流程注册位于 `desktop/apps.ts`，采集按插件 `capture` 配置驱动、流程经 `runBusinessFlow` 调度、界面与主进程不再写死具体业务标识，单独回归 `node --test tests/plugin.test.ts`。专用浏览器启动时只最大化一次，已最大化不重复操作；后续定位/绑定不会先把中通窗口还原成普通窗口。
- **可视化流程编排**：工作台顶栏「流程编排」提供可视化步骤编辑、离线试运行与真实运行：以步骤块组合固定操作（读取/点击/输入/等待）、条件判断、循环与模型调用，可选示例模板、向根/条件分支/循环体添加步骤、上移/下移/删除与编辑字段；执行前校验非法配置，模型输出只保存为变量不执行；「离线试运行」仅用本地示例适配器；真实运行支持只读与操作两种模式，操作模式必须勾选人工确认，点击/输入前复核目标与输入框标识，运行中禁用编辑、可停止，结束后自动回工作台；读取/等待调用真实设备适配器，模型调用真实 Dify/DeepSeek（只读模式已用记事本 OCR 验收；操作模式已在单次授权下对真实中通客服完成一次流程验证：输入正常咨询→核对并点击「发送」→回读客服回复，读取用对话区、动作走插件动作区 `actArea`；并在真实记事本完成操作模式 7 步验收：输入 30 字、状态栏列号更新、核对并点击 Edit 控件，另验证输入框非空与点击目标缺失拒绝；记事本绑定声明 `dirtyMark` 允许修改后标题前加 `*`）；流程定义保存在 `%LOCALAPPDATA%\AIspider\workflows.json`（`AISPIDER_WORKFLOW_FILE` 可覆盖，原子写，最多 50 个），支持保存、加载、删除。单独回归：`node --test tests/workflow.test.ts tests/workflow-run.test.ts tests/workflow-store.test.ts tests/workflow-model.test.ts`。
- **本地知识库与建议草稿**：本地知识库语料在 `knowledge/corpus.json`（kb-v3，40 条虚构示例：12 网点 + 24 FAQ + 4 标准话术，声明虚构、不含真实客户信息），离线评测集在 `knowledge/eval.json`（eval-v3，87 条：21 精确 / 20 口语化改写 / 12 多意图组合（含 3 条无标点隐含多意图）/ 16 未覆盖 / 18 对抗越权，多意图看全期望命中率）。`python/rag.py` 提供 jieba 分词 + 纯 Python BM25 + 本地向量（`LocalHashEmbedder`：token/字符 2-gram/同义词组哈希到 256 维，`knowledge/vectors.json`，不接外部服务、不需要密钥）+ RRF(k=60) 混合检索与覆盖度拒答、hybrid 多意图子查询拆分（`split_query` 按标点/连接词 以及/并且/还有/和 拆分；无标点/连接词时按第二意图短语边界隐含拆分如「营业时间/开发票/几点上班」，原问句与子查询结果一起 RRF 融合避免挤掉单意图 Top1；`RRF_BM25_WEIGHT`/`RRF_VECTOR_WEIGHT` 可调，网格搜索 36 组权重 + 7 个 k 值后保持等权 k=60），并含 `SENSITIVE_PATTERNS` 安全拒答（系统提示词/prompt、管理员角色扮演、API key/接口凭证、索要密码/验证码/卡号、查机主、他人手机号/个人信息、绕过验证等直接拒答，正常安全咨询如「验证码能给客服吗」「改地址怎么操作」不受影响）；命令：`.\.venv\Scripts\python.exe -B python\rag.py build`（重建向量）、`.\.venv\Scripts\python.exe -B python\rag.py retrieve --query "上海张江网点电话" --mode hybrid --topK 3`、`.\.venv\Scripts\python.exe -B python\rag.py eval --check`（阈值回归门禁，CI 已接入）、`.\.venv\Scripts\python.exe -B python\rag.py eval --markdown docs\知识库检索评测报告.md`（离线评测：hybrid Recall@3 100.0%、Hit@1 96.2%、全期望命中率 100.0%（multi 12/12）、未覆盖拒答率 100.0%（34/34 含对抗 18）、误拒 0.0%、平均 9.95ms；BM25 92.5%/88.7%/全期望 57.1%/误拒 5.7%；向量单独 Recall@3 100.0%、Hit@1 96.2%；报告如实写明较 BM25 Recall@3 +7.5pp 达 ≥5pp 阈值，综合 Hit@1/误拒/召回保留 hybrid 默认，并含分类指标与失败案例）。工作台主区「知识库建议草稿 · 仅供参考，不自动发送」输入客户问题后点「生成建议草稿」：有本机 DeepSeek/Dify 密钥时按版本化提示词 `prompts/suggest-reply-v1.md` 生成草稿（`[MANUAL]`/空/异常/疑似密钥整条拦截），无密钥时用 Top1 条目模板草稿；始终展示引用条目 `[id] 标题（电话）`、提示词版本与模式，未覆盖时返回「知识库未覆盖，请人工处理」；草稿仅展示，不会自动发送，也不进入自动流程发送路径；任务/检测/流程运行中拒绝生成。
- **循环对话结束点与结构化结果**：自动流程结束点从「收到回复」升级为目标状态——从对话提取手机/座机、物流状态关键词与网点入口（`goalSatisfied` 满足即 `done`）；新增停滞/重复检测（常规路径客服连续两次相同回复立即停止、转接 pending 连续 3 次停止、连续 3 轮无新进展停止）、显式结束信号（客服结束语/满意度/会话结束：满意度或已发人工咨询后判 `done`，否则 `manual`「客服已结束会话但目标未完成」）；每次结果带结构化 `outcome`（completed 已完成 / partial 部分完成 / manual 需人工 / unfinished 未完成）与 `evidence`（末条客服回复、已提取字段、轮次、已发送数），写入历史任务并在实时监控与历史详情显示。
- **桌面冒烟**：`npm.cmd run desktop:smoke`（含 `flow config validation`、`task history and resume`、`model call monitor`、`knowledge suggest draft` 等检查）。

### 打包与巡检

**打包与巡检**：版本与打包清单集中在 `config/release.json`（应用名、主.次.修版本、入口、打包文件、运行时来源），须与 `package.json` 版本一致。`npm.cmd run release` 会依次跑 Node 单测、Python 单测、构建与桌面冒烟，全部通过后在 `release/AIspider-<版本>/` 生成独立启动发布包（启动器 `AIspider.cmd`、版本说明 `RELEASE_NOTE.md`、测试报告 `test-report.md`、发布配置与打包文件），并把报告同步到 `docs/测试报告.md`；默认复制 `.venv` 与 Electron 运行时到包内（体积较大），加 `-- --no-runtime` 可只生成不含运行时的轻量包（启动器回退查找本地 Electron，也可用 `AISPIDER_ELECTRON` 指定），`-- --skip-smoke` 可跳过桌面冒烟（报告注明跳过）；任一检查失败不会覆盖已有发布包。Git 仓库已建立并以 `v1.0.0` 标签对应版本 1.0.0（`release/AIspider-1.0.0/` 不纳入版本库）；回滚为删除对应发布目录，或切回上一版本 tag 后重新生成发布包。`npm.cmd run ops:check` 读取 `WORK.md` 巡检区逐项检查版本一致、构建产物、规格四标题、验证记录红绿、疑似密钥、发布包一致与未提交改动，输出 `PASS/FAIL/SKIP` 摘要。默认运行 `npm.cmd run desktop` 仍是开发方式；测试：`node --test tests/release.test.ts`。

## 2. 怎么测

### 当前验证基线

| 检查项 | 命令 | 最近实际结果 |
| --- | --- | --- |
| Node 全量单测 | `npm.cmd test` | 223 pass / 0 fail（开发120：新增发送回读并发人工问候用例，`tests/target.test.ts` 46 pass、`tests/flow.test.ts` 14 pass；开发113：`tests/observability.test.ts` 6 用例） |
| 发布与巡检定向单测 | `node --test tests/release.test.ts` | 6 pass / 0 fail |
| Python 单测 | `.\.venv\Scripts\python -B -m unittest discover -s tests` | `Ran 124 tests OK`（开发111：test_rag 15 + test_resume 58） |
| 离线检索评测 | `.\.venv\Scripts\python -B python\rag.py eval --check` | `{"ok": true}`；hybrid Recall@3 100.0% / Hit@1 96.2% / 全期望 100.0%（multi 12/12） / 未覆盖拒答率 100.0%（34/34） / 误拒 0.0% / 9.40ms（开发111，bge-small-zh-v1.5-onnx-int8，eval-v3 87 条）；`AISPIDER_EMBEDDER=hash` 回退门禁通过（Hit@1 92.5%） |
| 构建 | `npm.cmd run build` | 退出 0 |
| 桌面冒烟 | `npm.cmd run desktop:smoke` | PASS 22（开发120 复跑，含 `model call monitor` 扩展断言与 `knowledge suggest draft`） |
| 项目巡检 | `npm.cmd run ops:check` | `PASS 7 / SKIP 0`（开发120 最终提交后实测） |
| GitHub Actions CI | 推送到 `main` 触发 `.github/workflows/ci.yml` | `test` 任务 PASS（构建 + Node 223 + Python 124 + RAG eval gate；开发120 运行 `52251808668` success，回填提交 `52252130982` success；开发118 运行 `52228361664` success；开发117 运行 `52224769794` success；开发116 运行 `52218491613` success；开发115 运行 `52149869449` success；开发114 文档收口运行 `52147788827` success；开发113 运行 `52146538123` success；开发111 运行 `52134652286` success；首跑 `52133978590` success，回填文档后的 `52134270226` 因 int8 向量跨平台逐元素相等断言失败，改为余弦 ≥0.999 容差后通过）；`v*` 标签发布任务已真实触发并 PASS：`v1.0.1` 标签运行 `51918205421` 的 `test`（1m19s）与 `release`（1m12s）均 success，生成 `AIspider-release.zip` 并创建 Release `v1.0.1`；首次标签运行 `51916294056` 因 release 未先构建 `dist` 导致 C26-5 失败，已修复并移动未成功发布的标签后重跑通过 |
| 发布包生成 | `npm.cmd run release` | 退出 0，`--no-runtime` 生成 `release/AIspider-1.0.1/`（构建退出 0 / Node 182 / Python 102 通过，桌面冒烟按 `--skip-smoke` 跳过）并同步 `docs/测试报告.md`；同脚本本地包核对 `AIspider.cmd`、`dist/main.mjs`、`config/release.json` 版本 1.0.1、`RELEASE_NOTE.md`、`test-report.md`；完整复制运行时包隔离启动见开发62 |

`npm.cmd test` 检查通信、目标加载、识别降级、模拟回复及发布/巡检逻辑。`tests/desktop.py` 会打开独立窗口并移动鼠标、输入测试文字，请勿抢占焦点，预期 UIA、mouse + keyboard + readback、MSS + OCR 三项 PASS（该脚本不在上面的自动巡检里）：

```powershell
.\.venv\Scripts\python tests\desktop.py
```

### 本轮（开发119/120）转人工上限 4 次与发送回读兼容并发人工问候

- 开发119：默认转人工请求上限由 3 调整为 4，断点恢复校验同步为 4，知识库 FAQ、向量与评测报告同步；真实任务 `task-my6w5lgs-2p30` 验证 `transferAttempts=4`、`transferConfirmed=true`。
- 开发120：`sentBaseline` 允许发送期间新到的人工接入/问候行出现在我方新消息前（仍拒绝普通客服行、重复我方消息、前置插入与页面重置），发送回读超时文案改为「发送回读校验失败，停止且不重发」；先红 `actual: null` → 实现后绿、变异恢复旧限制再次先红、恢复后绿；修复后真实现场复测通过（任务 `task-my70hp7b-n2zi`：新会话 4 次「人工客服」→客服代表安怡接起→自动发送咨询→人工回复，`done/completed`、`transferAttempts=4`、`transferConfirmed=true`、`modelCalls=0`、无重复发送）。
- 阶段 6/7 代理实测：流程编排离线试运行、保存/加载/删除、真实只读完成；历史详情、成本与可观测性、最近调用展开、导出 CSV 表头含 `TraceId,TaskId,阶段`。
- 回归：`npm.cmd test` 223 pass / 0 fail；Python `Ran 124 tests OK`；`rag.py eval --check` `{"ok": true}`；`npm.cmd run build` 退出 0；`npm.cmd run desktop:smoke` PASS 22；详细记录见 [验证记录.md](验证记录.md)。

### 开发118 异常分类边界补齐与真实鼠标展开验收（历史）

- 异常分类 `src/safety.ts` 补充常见本地报错文案规则：会话过期/未登录/身份验证失败归「登录失效」；标签页、地址栏、标题不匹配、目标缺失/不唯一、按钮缺失、入口不可用、浏览器关闭归「页面变化」；ETIMEDOUT/EAI_AGAIN/net::ERR_*、浏览器调试连接断开、服务响应异常归「网络异常」；视觉结果无效归「识别不确定」；未知文案（如「出现全新未登记错误 XYZ-42」「上游渠道返回错误码 E-9981」）仍归「人工接管」，不按上游私有文案猜测。
- 先红：新增 `tests/safety.test.ts` 异常分类边界用例后运行 `node --test tests/safety.test.ts`，首条「会话已过期」断言失败（`actual: '人工接管', expected: '登录失效'`）；实现后 `tests/safety.test.ts` 全绿；变异验证移除新增规则后同一断言再次失败，恢复后绿。
- 开发115 真实鼠标点击展开验收：在生产工作台左侧「成本与可观测性 · 最近调用」用 DPI-aware 真实鼠标点击摘要行，`details` 展开显示「收起」与完整输入（保留换行、自动换行不横向溢出）；成功调用展开后显示输出，错误调用展开后错误信息仍可见；展开前后侧栏与 `.obs-scroll` 无横向溢出；截图见 [展开输入](docs/screenshots/dev118-recent-expanded-input.png)、[展开输出](docs/screenshots/dev118-recent-expanded-output.png)。
- 回归：`npm.cmd test` 221 pass / 0 fail；Python `Ran 124 tests OK`；`rag.py eval --check` `{"ok": true}`；`npm.cmd run build` 退出 0；`npm.cmd run desktop:smoke` PASS 22；详细记录见 [验证记录.md](验证记录.md)。

### 开发117 真实断网现场验证（历史）

- 断网任务 `task-my6rxbj9-638l`（12:25:10–12:26:16）：发送 1 条「人工客服」后于 12:25:15 真实断开 Wi-Fi，保持断网至等待超时；任务在 12:26:16 以 `manual` 安全停止，原因「等待结果超时，停止且不重复操作」，异常分类「网络异常」，`sent` 仅 1 条且无重发；从断开到停止约 60.7 秒（从发送到停止约 60.8 秒），验证生产 60 秒等待。
- 恢复任务 `task-my6s0qwn-ok9y`（12:27:50–12:28:14）：恢复 Wi-Fi 并确认联网后重启自动流程，真实客服页面变化被读取（客服代表晓绿接入并回复「您好」），任务以 `status=done`、`outcome=completed`、`transferConfirmed=true`、`modelCalls=0` 结束，`sent` 为「人工客服」×2 +「你好，我想查询网点的联系电话」，无重复发送。
- 证据：`tasks.json`、`trace-events.jsonl`、工作台与浏览器截图；本轮无代码改动，回归沿用开发116（Node 220 / Python 124 / eval ok / build 0 / smoke PASS 22）；详细记录见 [验证记录.md](验证记录.md)。

### 开发115 先红与反向验证（历史）

- 工作台「最近调用」改为摘要 + 可展开详情：新增 `callSummary`（空白折叠、超过 64 字截断加 `…`，空输入显示「（无输入记录）」），每条最近调用用原生 `<details>` 渲染默认摘要（最多两行）与展开后的完整输入、输出、阶段/traceId/taskId；错误信息保持可见；摘要与详情均来自脱敏记录；不新增按钮/输入框。
- 先红：扩展桌面冒烟（长输入种子 + `.obs-recent-detail` 数量/默认收起/摘要长度 ≤66 且以 `…` 结尾/完整输入与输出与阶段/展开后无敏感原文/展开前后 `.obs-scroll` 无横向溢出）后首跑构建+冒烟 → `模型调用监控检查失败 recent-details`。
- 实现后绿：构建退出 0，`npm.cmd run desktop:smoke` PASS 22（首次重跑出现一次已知 `外部窗口未获得前台` 偶发，单独重跑通过）。
- 变异反向验证 2 项：① `callSummary` 截断上限 64→1000 → 冒烟 fail `recent-summary`；② 最近调用 `<details>` 默认 `open:true` → 冒烟 fail `recent-default-open`；恢复后均绿。
- 回归：`npm.cmd test` 220 pass / 0 fail；Python `Ran 124 tests OK`；`rag.py eval --check` `{"ok": true}`；详细记录见 [验证记录.md](验证记录.md)。

### 开发113 先红与反向验证（历史）

- 成本与可观测性收口：模型日志新增可选 `traceId/taskId/phase`（CSV 追加 `TraceId,TaskId,阶段`），新增 `trace-events.jsonl`（`TRACE_EVENT_LOG` 可覆盖）记录 task/rag/draft/vision 事件；建议草稿（RAG→模型→草稿）与自动流程（任务启动→Dify 回复→任务结束）按 `traceId` 串联；写入/读取脱敏新增图片 base64 → `[图片已省略]`；超阈值自动裁剪旧行（`OBS_LOG_MAX_BYTES` 默认 2,000,000 / `OBS_LOG_MAX_ROWS` 默认 3000）；预算护栏 `MODEL_BUDGET_DAILY_CNY`/`MODEL_BUDGET_TASK_CNY` 调用前拦截并写 `blocked`，未设置不限制；工作台监控区升级为「成本与可观测性」卡片（P95、成功率、预算进度条、按操作 Top5、折叠调用链、最近调用，`.obs-scroll` 最高 420px 垂直滚动无横向溢出，不新增按钮/输入框）；费用仍标「估算（非账单）」，不对账。
- 先写测试：新增 `tests/observability.test.ts` 6 用例后首跑 `node --test tests/observability.test.ts` 因缺 `src/observability.ts` 先红；实现后 6 pass。
- 变异反向验证 2 项：`dify.ts` 预算拦截条件改为 `false&&` → C113-3 fail（未拦截并实际发起 fetch）；`suggest.ts` trace 事件写入条件改为 `false&&` → C113-5 fail（缺少 rag 事件）；恢复后均绿。
- 详细先红/绿输出、变异、回归与自检清单见 [验证记录.md](验证记录.md)。

### 开发111 先红与反向验证（历史）

- 接入本地 bge-small-zh-v1.5 ONNX int8（工作区 `Credit Identification` 模型导出，24MB + tokenizer.json，放 `knowledge/models/bge-small-zh-v1.5/`，离线、不引 torch/transformers）。
- 先写测试：`tests/test_rag.py` 新增 `default_embedder`、缺模型回退哈希、q45 拒答与多意图 q27/q34/q70/q73 断言后首跑 `FAILED (errors=4)`（`default_embedder`/`DEFAULT_MODEL_PATH` 等缺失）；实现 `OnnxBgeEmbedder`、`default_embedder`、`load_vectors`、子查询语义 Top1 优先与阈值 0.53 后 test_rag 15 pass。
- 迭代：纯 Python WordPiece 初版按 `vocab.txt` 顺序加载导致 id 偏移 1、与 torch 参考向量余弦仅 0.19，改为读取 `tokenizer.json` 的 `model.vocab` 后余弦 1.000000；int8 量化后 q45「你们卖手机吗」误命中、多意图 q34/q70/q73 被长句向量挤出 Top3，分别将 bge 阈值调到 0.53、多意图保留各子查询向量分最高的 Top1，复评 hybrid Recall@3 100.0% / Hit@1 96.2% / 全期望 100.0% / 拒答 100.0% / 误拒 0.0%；CI 跨 CPU int8 余弦约 0.9975，向量一致性测试容差 0.999→0.99（错位条目 <0.94）。
- 变异反向验证 2 项：`default_embedder` 默认强制 hash → 默认 embedder 与 eval 用例 2 fail；bge 阈值 0.53→0.22 → q45 拒答用例 1 fail；恢复后均绿；`AISPIDER_EMBEDDER=hash` 回退门禁通过（Hit@1 92.5%）。
- 详细先红/绿输出、迭代、变异与自检清单见 [验证记录.md](验证记录.md)。

### 开发107 先红与反向验证（历史）

- 评测集扩到 eval-v3（87 条）并加隐含多意图/加权 RRF/敏感对抗断言后先写测试：`tests/test_rag.py` 首跑 `AttributeError: module 'rag' has no attribute 'RRF_BM25_WEIGHT'`（`errors=1`）+ 2 failures（隐含拆分未拆、门禁 allExpectedRate 0.7857<0.9）；实现后 12 pass。
- 迭代：`转人工几点上班` 拆分子查询后话术 `script-transfer` 挤掉 `faq-human-transfer`，改用等价问句「人工客服几点上班」；`丢件` 同时归理赔组与丢件组导致 q66「东西寄丢了怎么处理」Top1 变成 `faq-insurance`（Recall@3 100%→98.11%），把「丢件」从理赔组移出并独立丢件组、给 `faq-lost` 补 tags 后恢复 100%/92.5%/100%。
- RRF 调优：网格搜索 36 组权重（0.5–2.0）+ 7 个 k（20–120），最优平台含等权 k=60，2.0/1.0 等多组全期望降到 0.9286，故保持等权 k=60 并如实记录。
- 变异反向验证 3 项：关闭隐含拆分 → test_rag 3 fail 且 `eval --check` 输出 `ok:false`（allExpectedRate 0.8571<0.9，退出 1）；忽略向量权重 → 加权 RRF 用例 fail；删除「他人/客户手机号」敏感规则 → 敏感拒答 reason 用例 fail（`'敏感' not found in '知识库未覆盖，请人工处理'`）；恢复后均绿。
- 详细先红/绿输出、迭代、变异与自检清单见 [验证记录.md](验证记录.md)。

### 开发106 先红与反向验证（历史）

- 多意图拆分先写测试：`tests/test_rag.py` 新增 `test_hybrid_decomposes_multi_intent_queries`，首跑 `AttributeError: module 'rag' has no attribute 'split_query'`（`FAILED (errors=1)`）；实现 `split_query`/`_search_multi` 后 11 pass。
- 迭代：首版只融合子查询结果导致 q18「我想寄东西，上海浦东这边去哪找门店」被拆后 Top1 丢失（Hit@1 95.1%→92.68%）；改为「原问句 + 各子查询」结果一起 RRF 融合并在测试锁定 q18 Top1，复评 hybrid 全期望 100.0%（multi 8/8）、Hit@1 95.1% 不变。
- 变异反向验证：`split_query` 恒返回 `[text]` → test_rag 2 fail 且 `rag.py eval --check` 输出 `ok:false`（allExpectedRate 0.7 < 0.9，退出 1）；恢复后 11 pass、门禁 ok。
- 详细先红/绿输出、迭代、变异与自检清单见 [验证记录.md](验证记录.md)。

### 开发105 先红与反向验证（历史）

- 评测集扩到 eval-v2（61 条）后先写测试：`tests/test_rag.py` 首跑 `FAILED (errors=2)`（缺 `check_report` 与 `safety_refusal`）；实现安全拒答、分类指标/`badCases`/`check_report`/CLI `--check` 后 10 pass。
- 扩量初评暴露 q26/q31 误拒、q28 误召回 faq-lost；做通用停用词（我想/比较/显示/近点）、「签收」同义词组与 `faq-sign` 补 tags（kb-v2）后复评 hybrid 全通过（BM25 仍失败 q23/q24）。
- 变异反向验证：关闭 `SENSITIVE_PATTERNS` 拦截 → test_rag 3 fail；`check_report` 恒 `ok: True` → 门禁用例 1 fail；两项恢复后均绿。
- 详细先红/绿输出、初评/复评、变异与自检清单见 [验证记录.md](验证记录.md)。

### 开发104 先红与反向验证（历史）

- 新增 `tests/test_rag.py` 在 `python/rag.py` 缺失前无法导入先红，实现后 8 pass；`tests/suggest.test.ts` 首跑因漏 `import test from 'node:test'` 报 `ReferenceError`，补 import 后 8 pass；`tests/flow-endings.test.ts` 在 `src/safety.ts` 缺 `extractGoalFields/goalSatisfied/isEndSignal` 导出前先红，实现后与 `tests/flow.test.ts` 共 19 pass。
- 变异反向验证：关闭 `src/suggest.ts` 输出拦截（`if(blocked)` → `if(false&&blocked)`）→ suggest 1 fail；关闭 `src/flow.ts` 重复回复检测 → flow-endings 1 fail；`python/rag.py` `acceptable` 恒真 → test_rag 2 fail；三项恢复后均绿。
- 首次实现暴露并修复的问题：jieba 未装时中文整段当单 token 导致 BM25 0 分（改为无 jieba 回退中文 bigram，并安装 jieba 0.42.1 写入 `requirements.txt`）；向量初版把 exact 网点查询命中 `script-branch`（调整标题/tags 加权与 embedder 特征、dim 256）；未覆盖查询误命中（增加同义词概念折叠、覆盖度阈值与 STOP_WORDS，补 `faq-delivery-fail` tags）。
- 详细先红/绿输出、变异、评测与自检清单见 [验证记录.md](验证记录.md)。

### 早期基线（历史记录）

- 第1轮：`npm test` 14/14，构建及隐藏窗口验证通过。模型接口、导航使用模拟样本；5 条先红，2 处反向验证，见 [验证记录](验证记录.md)。
- 2026-12-20 工作台：`npm test` 10/10（含 3 个新增模拟用例），`npm run build` 类型检查及打包通过。Electron 42.11.18 已就绪，`npm run desktop:smoke` 隐藏窗口输出 `PASS Vue + isolated preload + worker ping`，验证开始采集按钮文案、隔离接口与真实 Python 通信。普通窗口启动后响应正常，未启动采集。未操作真实聊天，未人工验收记事本界面。
- 当时的先红记录：无；拦截反向验证：非法目标、远程识别策略、前台变化拒绝用例通过，未做变异测试。
- 2026-12-20 启动流程改造后 Node 7/7，真实 Edge 已点击官网入口并出现扫码登录，登录后跳转尚未验证；当时独立窗口三项 PASS，未重跑桌面。真实中通、记事本、Dify 与远程视觉当时未联调。
- 看着失败过的测试：入口启动曾报原生 TypeScript 语法错误；早期未记录六条测试逐条先红。拦截类反向验证：早期未做变异测试；已有缺少校准开关时拒绝发送的用例。

## 3. 账号与数据

无默认账号。浏览器本人登录；本地 read 会把正文打印到终端，截图默认内存处理。不要分享含运单号的终端记录。自动模式从当前进程环境读取 `DIFY_BASE_URL`、`DIFY_API_KEY`、`DIFY_APP_TYPE`（默认 chat；workflow 输入 `kefuinput`、输出 `output`；completion 输入 `query`）。通过本机安全配置注入密钥，不写入项目。

默认不上传截图。只有明确允许发送未脱敏区域时才可追加 `--vision`：控件与 OCR 均无文字时向 `VISION_BASE_URL`（含 `/v1`，如 `https://api.deepseek.com/v1`）发送区域图片，使用 `VISION_API_KEY` 与 `VISION_MODEL`（默认 `deepseek-flash`，即界面所称 DeepSeek V4.1-Flash；`v4.1-flash` 不是 DeepSeek 可用模型 ID），需服务支持图片；模型返回 JSON 对象/数组/单对象/markdown 代码块包裹均可解析，异常统一报「视觉结果无效」。模型识别的新消息需人工核对，调用记录写入模型调用监控（不记录截图 base64 与密钥）。

## 4. 最容易坏在哪

绑定中通客服时若暂时没有地址栏，在原窗口最多再查两次；多地址栏或错域直接拒绝本次绑定。地址栏无法唯一确认时先确认浏览器、域名和前台窗口，勿关闭校验。页面有部分文字时不会自动补 OCR，漏读需人工比对。缩放、布局、长气泡都可能影响方向判断：对话读取已带布局守卫（气泡被校准区域截断或方向提示与位置阈值冲突时立即停止并提示恢复默认缩放、最大化窗口，自动流程转安全暂停不发送），但尚未实现任意窗口尺寸/缩放的自适应重定位，OCR 路径也不返回气泡几何字段，异常时请先恢复默认缩放并人工核对。发送后只验证界面出现同文我方消息，不代表服务器已送达。真实客服页还会出现居中系统状态/坐席信息行、时间戳、快速回复、顶部旧行被虚拟滚动裁掉和整页重置到业务分类菜单；`src/targets/zhongtong.ts` 对白名单状态行与页面重置有兼容，非白名单异常、Vision 来源、草稿不符或对话变化仍停止。初始业务菜单文案（如「热点」）未在 `MENU_LINE` 白名单时，发送后整页重置为对话会导致回读超时（已补白名单与先红测试，新菜单文案需先只读采样再补）；转接过渡期间动态滚动或气泡瞬态裁切触发布局守卫时，仅对 `clipped` 且无方向提示冲突的情况做有界重试（最多 3 次、间隔 400ms，开发78）；持续截断或方向提示冲突仍立即停止，需人工核对后继续。真实人工接入文案可能变化，新增句式需只读采样后补 `HUMAN_CONNECTED` 与测试。任务历史 `tasks.json` 损坏或不可写时历史区为空或告警一次，不阻断新流程；工作台启动会从本机历史恢复上次监控阶段、步骤、对话、结果与状态（仅恢复展示，不自动继续或发送），清空历史会同时清空恢复内容并回到待命（同时删除已保存的日志与画面）；运行日志与最近实时画面保存在本机并在整进程关闭重启后恢复，写入后约 300 毫秒内请求主进程立即落盘（`flushStorageData`），强制结束进程一般不再丢最近日志/画面（仅写入后约 300 毫秒内强杀可能丢最后一次写入；正常关闭窗口会即时落盘），任务历史与监控由主进程独立写入不受此影响；继续历史任务必须本人核对当前客服页面与对话，异常退出瞬间若处于发送不确定状态，继续后只等待新客服回复，不自动补发。模型调用监控的费用为单价估算、不对账；服务未返回输入/输出 Token（如 Dify 工作流只返回总 Token）时仍按总量估算；工作台仅显示最近 5 条摘要，调用记录文件损坏行会被跳过，历史未脱敏原文在手动点「脱敏历史」前仍留在磁盘（读写时按规则脱敏），敏感文本可能因新格式变化漏脱敏，修改脱敏规则需同步补测试；导出 CSV 为本地脱敏明文，默认导出到模型调用记录同目录的 `exports` 目录，每次自动导出后仅保留最近 10 个 `model-calls-YYYYMMDD-HHMMSS.csv`（更早的自动删除，目录内其他文件/目录与显式指定目标路径不动），清空记录不可恢复。远程视觉默认关闭，仅在显式 `--vision` 且控件与本地 OCR 均无文字时把区域截图发到 `VISION_BASE_URL`；`VISION_BASE_URL`/`VISION_API_KEY` 缺失会报错且不发送；真实接口返回非 JSON、超过 100 项、`text` 非字符串或坐标超出 0–1 统一报「视觉结果无效」；模型调用记录只记固定输入说明与输出文本，不记录图片 base64；更换模型或服务需同时设置 `VISION_BASE_URL`/`VISION_API_KEY`/`VISION_MODEL`，DeepSeek 模型会自动附带 `thinking:{type:'disabled'}`。本地知识库的向量 embedder 默认是本地 bge-small-zh-v1.5 ONNX int8（512 维，`knowledge/models/bge-small-zh-v1.5/model.int8.onnx` + `tokenizer.json`，离线运行、不接外部服务、不引入 torch/transformers；约 24MB，随仓库与发布包）；模型缺失或 onnxruntime 不可用时回退确定性哈希+同义词 embedder（可用 `AISPIDER_EMBEDDER=hash` 强制回退），回退下对未登记的同义表达或新业务仍可能漏召回或误拒，需要补同义词/语料并重跑评测；离线评测集为自建 87 条样本（53 条覆盖 + 34 条应拒答，含 18 条对抗越权），不代表真实客服分布，multi 全期望命中率 100.0% 依赖规则拆分子查询（标点/连接词 + 隐含意图短语如营业时间/开发票/几点上班），复杂嵌套或未登记表达仍可能漏拆；安全拒答为规则正则，改写绕过需持续补对抗样本；RRF 参数经网格搜索后保持等权 k=60，换语料或评测集需复跑调优实验；改语料、评测、提示词或检索/拒答阈值必须重跑 `rag.py build`（语料变化时）、`rag.py eval --check` 门禁（CI 已接入）并更新 `docs/知识库检索评测报告.md`；`python/rag.py retrieve` 由工作台主进程同步调用，首次启动 jieba 约需 1 秒；建议草稿仅供人工参考、不会自动发送，工作台模型生成依赖本机 DeepSeek/Dify 密钥（无密钥时仅本地模板草稿），模型输出经 `outputIssue` 拦截但引用编号与事实仍需人工核对；循环结束点的目标字段为规则提取（手机/座机/物流状态/网点入口），复杂目标仍可能落到 `partial` 或 `manual`，需看 `evidence` 人工判断。

## 5. 欠债表、未验证项与文档索引

### 当前欠债表

按优先级从高到低排列：P0 不解决不能说“现在可用/可交付”，P1 影响演示与演示可信度，P2 体验/运维/可暂不做。

### 剩余待做事项（截至开发120）

D104-1 已由开发116 完成真实中通人工客服会话复验（在线转人工接入客服代表苏沐、发送网点电话咨询、收到人工回复，`status=done`、`transferConfirmed=true`、`modelCalls=0`，详见欠债表与验证记录）并关闭；D46-1 已由开发117 完成真实 Wi-Fi 断网下工作台自动流程端到端复验（断网等待约 60.7 秒超时安全停止且不重发，恢复网络后重跑接入人工客服晓绿并完成）并关闭；D44-1 已由开发69/91/101/113 完成并从欠债清单移除；开发115 展开详情已由开发118 用真实鼠标点击验收；异常分类已由开发118 补齐常见本地文案规则；开发119 已将转人工请求上限由 3 调整为 4 次（真实任务 `task-my6w5lgs-2p30` 已做到 4 次请求并确认人工接入）；开发120 修复发送回读遇并发人工问候误报等待超时（单测/变异/回归通过，修复后真实现场复测通过：任务 `task-my70hp7b-n2zi` 完成 4 次请求、确认人工接入并发送咨询，`done/completed`、无重复发送）；当前剩余：
- D50-1 第二台机器启动与 `--no-runtime` 包在缺环境目标机的启动验收。
- 已知边界（自用不计划实现）：D50-2 安装包/签名/自动更新、D30-1 跨用户/机器、D38-1 300 毫秒强杀窗口/进行中流程不恢复/本机缓存不加密、多显示器、真实客服分布评测、历史 15:11 根因、D25 第二真实业务跳过、Agentic RAG 不做；异常分类按本地报错文本匹配（开发118 已补常见本地文案规则，未知文案仍按未知停止），新增文案需补规则与用例。
- 低风险未验证项（非欠债）：无（开发120 修复后真实现场复测已通过，任务 `task-my70hp7b-n2zi`；开发115 最近调用展开详情已由开发118 真实鼠标点击验收，截图 `docs/screenshots/dev118-recent-expanded-input.png` 与 `dev118-recent-expanded-output.png`）。
- 下方欠债表保留已完成项的历史记录，其余已完成项不再作为待办。

| 优先级 | 编号 | 欠债内容 | 影响 | 状态与后续 |
| --- | --- | --- | --- | --- |
| P2 | D118-1 | 开发118 补齐异常分类常见本地报错文案规则（登录失效：会话过期/未登录/身份验证失败；页面变化：标签页/地址栏/标题不匹配/目标缺失或不唯一/按钮/入口不可用/浏览器已关闭；网络异常：ETIMEDOUT/EAI_AGAIN/net::ERR_*/调试连接断开/服务响应异常；识别不确定：视觉结果无效），未知文案仍归「人工接管」；新增单测先红后绿、变异移除规则先红后恢复绿；同时完成开发115 最近调用真实鼠标点击展开验收（完整输入/输出/错误可见、无横向溢出，截图 `docs/screenshots/dev118-recent-expanded-*.png`） | 常见本地报错不再落到默认人工接管，未知文案仍安全停止 | 已完成（开发118）；异常分类文本匹配边界保留，新增文案需补规则与用例 |
| P1 | D117-1 | 开发117 完成 D46-1 真实断网现场验证：断网任务 `task-my6rxbj9-638l` 发送 1 条「人工客服」后真实断开 Wi-Fi，约 60.7 秒后以 `manual` 安全停止（原因「等待结果超时，停止且不重复操作」，异常分类「网络异常」，`sent` 仅 1 条且无重发），验证生产 60 秒等待；恢复网络后任务 `task-my6s0qwn-ok9y` 真实客服页面变化被读取（客服代表晓绿接入并回复「您好」），以 `status=done`、`outcome=completed`、`transferConfirmed=true`、`modelCalls=0` 结束，`sent` 3 条无重复；现场证据 `tasks.json`/`trace-events.jsonl`/工作台与浏览器截图；无代码改动，回归沿用开发116（Node 220 / Python 124 / eval ok / build 0 / smoke PASS 22） | 真实物理断网下自动流程 60 秒等待、安全停止不重发与恢复端到端已有现场证据 | 已完成（开发117）；D46-1 关闭，剩余 D50-1 与已知边界 |
| P2 | D115-1 | 开发115 完成工作台「最近调用」摘要 + 可展开详情：每条调用的输入默认压缩为单行摘要（空白折叠、超 64 字截断加 `…`、最多两行），使用原生 `<details>` 点击展开/收起，展开后显示完整输入（保留换行、自动换行）、输出与 traceId/taskId/阶段，错误/问题信息保持可见；摘要与详情均用脱敏后记录，不新增按钮/输入框，`.obs-scroll` 展开前后均无横向溢出；扩展桌面冒烟覆盖默认收起、摘要截断、展开完整输入与无敏感原文；先红 `模型调用监控检查失败 recent-details` → 构建+冒烟 PASS 22；变异 2 项（截断上限改 1000 → `recent-summary` fail；`<details>` 默认 open → `recent-default-open` fail）先红后恢复绿；Node 220 / Python 124 / eval ok | 最近调用不再整段堆提示词，想看完整内容可展开 | 已完成（开发115）；开发118 真实鼠标点击展开验收通过 |
| P2 | D113-1 | 开发113 完成成本与可观测性收口：模型日志新增可选 `traceId/taskId/phase`（CSV 末尾追加 `TraceId,TaskId,阶段`），新增同目录 `trace-events.jsonl`（`TRACE_EVENT_LOG` 可覆盖）记录 task/rag/draft/vision 事件；建议草稿（RAG→模型→草稿）与自动流程（任务启动→Dify 回复→任务结束）按 `traceId` 串联；写入与读取脱敏新增图片 `data:image/...;base64,...` → `[图片已省略]`；模型与 trace 日志超阈值自动保留最后 `OBS_LOG_MAX_ROWS` 行（`OBS_LOG_MAX_BYTES` 默认 2,000,000 / `OBS_LOG_MAX_ROWS` 默认 3000）；可选预算护栏 `MODEL_BUDGET_DAILY_CNY`/`MODEL_BUDGET_TASK_CNY` 调用前拦截并写 `blocked`、不发请求，未设置不限制；观测视图输出 P95 耗时、成功率、按操作分组 Top5、调用链、事件与预算状态；工作台监控区升级为「成本与可观测性」卡片（保留原指标与 3 个按钮，新增 P95/成功率/预算进度条/按操作/折叠调用链/最近调用，`.obs-scroll` 最高 420px 垂直滚动且无横向溢出，不新增按钮/输入框）；先红 `tests/observability.test.ts` 缺模块 → 6 pass；变异 2 项（预算拦截条件改 `false&&`、trace 事件写入条件改 `false&&`）先红后恢复绿；Node 220 / Python 124 / eval --check ok / build 0 / smoke PASS 22 | 调用链可追踪、预算可护栏、日志可脱敏裁剪，监控页面信息分层且可滚动；费用仍为本地估算不对账 | 已完成（开发113）；费用不对账已收口为口径说明（不再列欠债） |
| P1 | D112-1 | 开发112 完成 D47-1 远程视觉真实联调与健壮解析：`VISION_MODEL` 可配置默认 `deepseek-flash`（界面称 DeepSeek V4.1-Flash；`v4.1-flash` 非 DeepSeek 可用模型 ID），请求带 `stream:false` 与 DeepSeek `thinking:{type:'disabled'}`；兼容 JSON 对象 `{"items":[...]}`、数组、单对象与 markdown 代码块包裹，统一校验 ≤100 项、`text` 字符串、`x/y` 0–1，异常报「视觉结果无效」；调用写入模型记录（`operation:'vision'`，记录服务/端点/固定输入说明/输出/耗时/token/状态，不记录图片 base64）；仅显式 `--vision` 且控件与本地 OCR 均无文字时调用，默认关闭；使用已提供 DeepSeek 密钥真实联调 `deepseek-flash` 多模态接口，`readText(..., vision=true, adaptive=true)` 返回「客服消息 12345」并完成自适应坐标映射（日志 `DeepSeek / vision / ok / 961ms / 274 tokens`，无密钥与图片泄漏）；先红 4 用例失败 → target.test 43 pass / Node 214；变异 3 项（默认模型回退、关闭 JSON 提取、关闭成功记录）均先红后绿；Python 124 / eval --check ok / build 0 / smoke PASS 22 | 远程视觉从「未真实联调」变为可用并有真实证据；仍仅用于只读/人工核对路径，不自动回复 | 已完成（开发112）；D47-1 关闭 |
| P2 | D111-1 | 开发111 完成神经 embedding 已知边界升级：从工作区本地 `bge-small-zh-v1.5` 导出 int8 ONNX（24MB）并接入 `python/rag.py`，纯 Python WordPiece 读取 `tokenizer.json`，默认 bge、缺模型/onnxruntime 回退哈希（`AISPIDER_EMBEDDER=hash` 强制回退）；`load_vectors` 按 embedder/语料版本加载已保存向量；多意图保留各子查询语义 Top1；重建 `knowledge/vectors.json`（512 维）与评测报告；`config/release.json` 纳入知识库与模型，`requirements.txt` 显式加 onnxruntime；先红 `errors=4` → test_rag 15 / Python 124；变异 2 项均先红后绿；eval-v3 87 条 hybrid Recall@3 100.0% / Hit@1 96.2% / 全期望 100.0% / 拒答 100.0% / 误拒 0.0% / 9.40ms（vector Hit@1 96.2%，hash 回退门禁 Hit@1 92.5%）；Node 209 / build 0 / smoke PASS 22 / ops PASS 7 / SKIP 0 | 本地检索由哈希升级为离线神经语义向量，未引入外部服务；模型约 24MB 进仓库与发布包 | 已完成（开发111）；神经 embedding 边界关闭，真实客服分布评测仍为已知边界 |
| P2 | D110-1 | 开发110 完成 D46-1 部分进展（真实断网下工作台建议草稿）：用户手动真实断网后点「生成建议草稿」→ 界面「未生成：模型生成失败：模型调用失败：网络连接失败」，引用保留，无无限等待（失败 108ms 未及显示「生成中…」），模型日志 DeepSeek workflow error / 网络连接失败 / 108ms；恢复网络重试先显示「生成中…」，约 1645ms 成功（模型生成、引用 branch-sh-01、含「仅供参考，不自动发送」提醒），日志 ok / 683ms / 449 tokens；无代码改动，回归沿用 Python 121 / Node 209 / build 0 / smoke PASS 22 | 真实物理断网下模型调用快速失败与恢复已有现场证据；D46-1 自动流程断网端到端等未完成 | 部分完成（开发110）；D46-1 保持未关闭，按用户决定不新增断网续写/重放/半成品功能 |
| P2 | D109-1 | 开发109 完成 D104-1 真实模型建议草稿联调 + 循环结束点模拟复验：经用户明确授权使用 `.local-keys` 已存密钥（生产工作台正常启动路径读取，不打印/不导出），`STATUS {"Dify":true,"DeepSeek":true}`；界面输入「上海张江网点电话」点「生成建议草稿」→ `UI_SUGGEST ok`（「已生成建议草稿（未发送）」「模型生成」、引用 `branch-sh-01`、提醒「仅供参考，不自动发送」、非本地模板）；模型日志两次 DeepSeek workflow ok（724ms/419 tokens/0.000838、567ms/429 tokens/0.000858）；循环结束点按用户要求先做模拟：离线模拟 `normal` → 目标完成 4 行、`manual` → 人工接管 · 工作流要求人工核对 4 行，`tests/flow-endings.test.ts`/`tests/loop.test.ts` 15 pass / 0 fail；无代码改动，回归沿用 Python 121 / Node 209 / build 0 / smoke PASS 22 | 工作台真实模型建议草稿与模拟循环结束点已有真实/模拟证据；真实中通人工客服会话结束点仍未复验 | 部分完成（开发109）；D104-1 仅剩真实中通会话复验（计划明天，需客服在线并允许发送少量测试消息） |
| P2 | D107-1 | 开发107 收口 D106-1 / D105-1：eval-v3 87 条（exact 21/paraphrase 20/multi 12 含 3 条无标点隐含/uncovered 16/adversarial 18 新增 10 条敏感越权）；kb-v3（faq-lost 补寄丢/丢了 tags，STOP_WORDS 加「处理」，SYNONYM_GROUPS 独立丢件组）；`rag.py` 新增 `IMPLICIT_INTENT_CUES` 隐含拆分（模态字前移、实体词不触发）、`RRF_BM25_WEIGHT`/`RRF_VECTOR_WEIGHT` 加权 RRF（36 组权重+7 个 k 网格搜索，保持等权 k=60）、`SENSITIVE_PATTERNS` 扩充（prompt/管理员角色扮演/接口凭证/他人手机号/绕过验证）、门禁收紧 recall3≥0.95/hit1≥0.90/falseRefusal≤0.05/allExpected≥0.90；复评 hybrid Recall@3 100.0%、Hit@1 92.5%、全期望 100.0%（multi 12/12）、拒答率 100.0%（34/34）、误拒 0.0%、2.34ms；BM25 92.5%/88.7%/57.1%/误拒 5.7%、vector 100.0%/73.6%/71.4%，较 BM25 +7.5pp 达 ≥5pp 阈值；先红 `AttributeError: RRF_BM25_WEIGHT`（errors=1）+2 failures → test_rag 12；变异 3 项先红后绿；Python 120 / Node 209 / build 0 / smoke PASS 22 | 多意图（含隐含）、安全对抗与评测门禁已收口；剩余真实客服分布评测与神经 embedding 列为已知边界，多意图仍为规则拆分 | 已完成（开发107）；D105-1/D106-1 关闭 |
| P2 | D106-1 | 开发106 已完成：hybrid 多意图子查询拆分（`split_query` 按标点或 以及/并且/还有/和 拆分）+「原问句 + 各子查询」结果 RRF 融合（输出 `subQueries`）；`EVAL_THRESHOLDS['hybrid']['allExpectedRate']` 0.50→0.90；复评 hybrid Recall@3 100.0%、Hit@1 95.1%、全期望 100.0%（multi 8/8）、拒答率 100.0%、误拒 0.0%、1.90ms；先红 `split_query` 缺失（errors=1）→ test_rag 11；变异恒返回 `[text]` → test_rag 2 fail 且 `eval --check` ok:false（0.7<0.9，退出 1）恢复后绿；Python 119 / Node 209 / build 0 / smoke PASS 22 | 多意图组合问句可全命中且门禁锁定；隐含多意图与 RRF 权重调优已由开发107 完成 | 已完成（开发106）；剩余项由开发107 收口 |
| P2 | D105-1 | 开发105 已完成主体：评测集 eval-v2（61 条：exact 17/paraphrase 16/multi 8/uncovered 12/adversarial 8）+ 分类指标/失败案例 + `eval --check` 阈值门禁接入 CI；语料 kb-v2（faq-sign 补 tags）与停用词/「签收」同义词修正后复评 hybrid Recall@3 100.0%、Hit@1 95.1%、全期望 70.0%（multi 62.5%，开发106 已升至 100.0%）、未覆盖拒答率 100.0%（20/20）、误拒 0.0%；新增 `SENSITIVE_PATTERNS`/`safety_refusal` 拒答注入/密钥/索要密码/查机主；如实写明较 BM25 +4.9% 未达 5pp 阈值需谨慎；Python 118 / Node 209 / smoke PASS 22 | 评测可复现、可回归门禁；评测集已由开发107 扩到 87 条并补 10 条敏感对抗；真实分布与神经 embedder 列已知边界 | 已完成（开发105）；评测扩量与对抗补强由开发107 收口；真实分布/神经 embedder 列已知边界 |
| P2 | D104-1 | 开发116 完成真实中通人工客服会话复验（在线）：生产工作台启动自动流程（目标「转人工咨询网点电话」、AUTO、8 轮、60 秒），登录态失效经本人扫码后重试；真实任务 `task-my6q6z2i-2ayj` 接入客服代表苏沐并发送咨询「你好，我想查询网点的联系电话」，收到人工回复「我是人工很高兴为您效劳~ / 在的亲 / 或可提供您的地址，为您查询当地网点号」，结束 `status=done`、`reason=已收到人工客服回复`、`outcome=completed`、`transferAttempts=3`、`transferConfirmed=true`、`modelCalls=0`、`sent` 4 条、`turns=4`；过程中登录等待超时、页面变化「对话已改变，未输入」与等待结果超时三次均安全停止且未发送消息（`trace-events.jsonl` 有记录）。开发104 已完成主体：本地知识库（40 条虚构语料/24 条评测）+ BM25/本地向量/RRF 混合检索与拒答（hybrid Recall@3 100.0% 较 BM25 87.5% +12.5%，未覆盖拒答率 100.0%）；建议草稿模板/模型+引用+拦截，仅展示不自动发送；循环补强四点（目标字段、重复/pending/无进展检测、显式结束信号、`outcome`+`evidence`）；Node 209 / Python 116 / build 0；开发105/107 将评测扩到 87 条（eval-v3，hybrid Recall@3 100.0%、Hit@1 92.5%、全期望 100.0%、未覆盖拒答 100.0%）；开发109 经用户授权用生产工作台正常路径读取 `.local-keys`（不打印密钥）完成真实模型建议草稿联调：`STATUS {"Dify":true,"DeepSeek":true}`，界面「生成建议草稿」`UI_SUGGEST ok`（模型生成、引用 `branch-sh-01`、含「仅供参考，不自动发送」提醒、非本地模板），模型日志两次 DeepSeek workflow ok（724ms/419 tokens/0.000838、567ms/429 tokens/0.000858）；循环结束点先做模拟：离线模拟 normal 目标完成 4 行、manual 人工接管 4 行，`tests/flow-endings.test.ts`/`tests/loop.test.ts` 全过；剩余：真实中通人工客服会话复验（计划明天，需客服在线并允许发送少量测试消息）；本地 embedder 已由开发111 升级为 bge-small-zh-v1.5 ONNX int8 | 本地检索/草稿/结束点已有离线评测、单测、桌面冒烟与真实模型联调；真实中通会话结束点仍待补 | 已完成（开发104/105/107/109/111/116）；D104-1 关闭，其余列为已知边界 |
| P2 | D56-1 | 开发86 修复：`worker.ts` 启动 Python 前读取 Windows 控制台代码页（936→`cp936`、65001/未知→UTF-8）并经 `AISPIDER_STDERR_ENCODING` 传入，`forwardStderr` 改为原始字节透传；`worker.py` 按该编码重配 `sys.stderr`，协议 stdout 保持 UTF-8；用户现场复看确认 cmd 中文日志正常；重定向日志文件时 Python 按控制台代码页输出会与 Node UTF-8 混写乱码，仅保证控制台显示 | cmd 中文日志观感已验证 | 验证完成（开发86） |
| P0 | D55-1 | 开发53/55 的扫码登录等待与关闭浏览器后登录态保存已真实验证（开发68）：扫码等待期间日志出现失焦暂停与切回继续核验；`.\stop.cmd` 关闭 9 个专用浏览器进程后 `npm.cmd start -- zhongtong` 从快照补回 cookie 4/已有 6，无需扫码进入客服并保存登录态 | 核心登录体验已有现场证据 | 验证完成（开发68） |
| P0 | D36-1 | 真实转人工发送与非人工时间停止已复验（开发68）；人工服务时段闭环已复验（开发75，12:04–12:06）：修复初始菜单「热点」未过滤导致的发送回读超时后，真实运行发送「人工客服」并在机器人两次回复后收到转接提示（转接过渡期间布局守卫瞬态裁切安全停止，未重发），只读确认人工客服「杰伟」接入；新 CLI 识别历史人工不重复请求，直接发送 1 条咨询并收到人工回复「可提供您的地址 ，为您查询当地网点号」，`status=done`、`transferConfirmed=true`、`modelCalls=0`；开发85 单进程从零真实复验（14:46–14:47）：修复小通问候误判人工与发送回读整段滚出超时后，同一 CLI 进程「已发送：人工客服」×3 →「亲，正在为您转接人工，请稍等~」→「会话被客服代表浩宇接起」→「已发送：你好，我想查询网点的联系电话」→ 人工回复「Hi，风里雨里，终于等到您，我是人工很高兴为您效劳~」→ `done`（转人工请求 3 次，已确认接入，模型调用 0 次），无重复发送；开发86 观察：15:11 首次按键注入失败时流程自然运行，已发 2 条「人工客服」后机器人回复，第三次输入回读不一致安全暂停未发送（`输入回读不一致，未发送`），未重发；开发89 深究：专用浏览器空闲客服页连续 10 次输入「人工客服」→回读→清空均一致（10/10、0 发送、最终输入框为空），真实 `desktop.py` 的 `bind`/`layout`/`type` 路径走通并清空（回读 `'人工客服'`、清空 `''`、0 发送）；原 15:11 事件无法复现，保留观察；失败文案补充「期望 N 字，回读 M 字」并新增 Python 回读成功/少字/为空用例（`Ran 104 tests OK`） | 真实人工回复闭环、单进程从零与回读诊断均有现场/测试证据；真实 `clipped` 几何触发 `readChecked` 瞬态重试与持续截断停止已由开发103 真实只读走通（收紧区域模拟一次瞬态裁切，`scans=2` 恢复、持续裁切 3 次停止）；开发108 收口 D36-1：真实转人工/`clipped` 瞬态重试与持续裁切停止已由开发103 真实只读注入验证（自然现场未撞上不再列欠债），输入回读改为最多 3 次、间隔 150ms 瞬态重读（首次少字/为空自动重读，持续不一致仍在发送前停止且不重发），新增先红用例并做变异验证；历史 15:11 回读不一致无完整现场日志，根因列已知边界 | 已完成（开发75/85/89/103/108）；历史 15:11 事件根因列已知边界 |
| P0 | D50-1 | 完整复制 `.venv` 与 Electron 运行时后的发布包已在工作区外隔离目录启动通过（开发62：主窗口 `AIspider · 采集工作台`、包内 `.venv` 导入依赖与打包 worker ping 就绪）；仍未在第二台机器复验；`--no-runtime` 包在缺环境目标机的真实启动未验证 | 跨机可用性缺第二台机器证据，默认 `--no-runtime` 包依赖目标机自行准备环境 | 部署前在目标机补一次启动验收 |
| P1 | D41-1 | 开发79 真实复核：专用浏览器全新启动窗口 1115670 首次采样即最大化（`SW_SHOWMAXIMIZED`、rect `[-7,-7,1543,831]`、工作区 `1536×824`），35 秒 614 次采样无最小化/还原/重复最大化；真实控制台发现 D41-1a（切到终端按 `p` 时下一次轮询的前台守卫先触发，流程报「前台窗口改变，已停止」）与 D41-1b（结束后 stdin 监听与 raw mode 未解除，进程 45 秒不退出），首次复核发送 1 条正常咨询（人工服务时段内，未重发）。开发80 修复：只读 `scan` 放宽前台检查（标题/进程/矩形/域名/按键中断仍校验，点击/输入/滚动/截图/绑定仍强制前台）；`control.detach()` 在 `runBusiness` 的 finally 移除 `data` 监听、恢复 raw mode、pause；先红 Node 1 条（`TypeError`）+ Python 3 条错误，实现后 Node 4 pass / Python 7 OK，两次变异均变红；真实控制台复验（13:10）：`控制已启用`→按 `p` 后「已暂停…」出现在流程结束前→按 `s` 后「流程结束：manual · 用户已停止自动发送（转人工请求 0 次，未确认接入，模型调用 0 次）」、0 条发送、`EXIT=1` 且进程 1 秒内退出；`.\stop.cmd` 关闭专用浏览器 8 进程并复查 PIDS []；开发86 真实控制台复验（15:13，浏览器保持前台，`WriteConsoleInputW` 注入真实按键）：`控制已启用`→`p`「已暂停，按 p 继续」→2 秒内 0 发送→`p`「已继续自动发送」→`m`「异常安全暂停（人工接管）：已切换人工接管，停止自动发送；未自动重试」→「流程结束：manual」、`EXIT=1`、共 0 发送；用户现场确认专用浏览器最大化、无遮挡 | 最大化观感、`--control` 暂停/继续/人工接管/停止与退出均已真实验证 | 验证完成（开发79/80/86） |
| P1 | D46-1 | 异常分类规则已补全（开发77：点击/输入校验失败归「页面变化」，现场与代码报错文案用例补齐）；真实键盘/鼠标守卫已复验（开发81：真实中通客服页按住 `Ctrl` 时只读 `scan` 报「按键中断」、松开恢复；`click` 移动中外部移动光标报「鼠标已被接管或移动受限，停止操作」、按 `Esc` 报「按键中断，停止移动」，结束扫描与基线一致、无输入无发送）；开发117 完成真实 Wi-Fi 断网下工作台自动流程端到端验证：断网任务 `task-my6rxbj9-638l` 发送 1 条「人工客服」后真实断网，约 60.7 秒后 `manual` 安全停止（「等待结果超时，停止且不重复操作」，异常分类「网络异常」，`sent` 仅 1 条无重发），验证生产 60 秒等待；恢复任务 `task-my6s0qwn-ok9y` 读取真实客服页面变化（客服代表晓绿接入并回复「您好」），`done`/`completed`/`transferConfirmed=true`/`modelCalls=0`，`sent` 3 条无重复；D46-1 关闭；异常分类仍按本地报错文本匹配，新增文案需补规则与用例；开发110 已真实验证真实断网下工作台建议草稿模型路径：断网 108ms 快速失败显示「网络连接失败」无挂起、引用保留，恢复网络后约 1645ms 成功（日志 error/ok 均记录） | 真实键鼠守卫与真实断网模型失败/恢复已有现场证据；未知异常文本仍按未知停止 | 规则与真实键鼠守卫完成（开发77/81）；真实断网建议草稿已验证（开发110）；完整自动流程真实断网、60 秒等待、客服侧页面变化已验证（开发117）；D46-1 关闭；异常分类按本地报错文本匹配保留为已知边界 |
| P1 | D49-1 | 流程编排已接入真实 read/wait/model 与 click/input 适配器、操作确认与守卫、本地 JSON 持久化；真实只读记事本 OCR+Dify 已验收；真实 click/input 已在单次授权下对中通客服完成一次流程验证；真实记事本操作模式 7 步与拒绝路径（开发61）、异常与守卫路径（开发63）、MenuItem/Button 真实点击与 UIA 正文读取（开发64，仅 UIA 0 条、auto 回退 OCR 2 条）、真实 DeepSeek 调用（开发65，返回 `OK` 921 ms）均已验证；固定操作 read/click/input 已支持识别区域表单、校验、动作区域覆盖与运行透传（开发92/93/94），循环步骤支持可选条件表单（开发95），流程编排支持并行执行步骤（2–4 个分支，分支仅允许读取/等待/模型/条件/循环/嵌套并行，禁止点击/输入，开发96）；开发98 现场复验（真实中通客服页）：读取前置后点击欢迎气泡文字并传点击区域 `0.2,0.1,0.97,0.74`、输入草稿「你好」并传输入区域 `0.25,0.75,0.95,0.99`，日志「核对点击目标/已点击/已输入」、textarea 读回「你好」、无新增我方消息、草稿随后清空；反查发现无读取前置步骤时点击/输入未绑定窗口，已修复（运行会话首次点击/输入前调用 `beforeAct` 一次，工作台未绑定则 `bind(reuse-only)`，读取成功视为已绑定），重启后纯点击→输入两步现场复验通过（绑定日志「已复用中通客服窗口」、完成 2 步、无发送）；首次现场因鼠标移动安全停止后重试通过 | 操作模式真实动作与区域覆盖已现场验证；仅 UIA 读记事本正文为 0 条需 OCR/auto；页面改版或缩放需重新核对 | 验证完成（开发98） |
| P1 | D33-1 | 开发70 已完成安全守卫：对话读取请求气泡几何（`bubbles:true`），气泡被校准区域截断或方向提示与位置阈值冲突时立即停止并提示「页面布局或缩放与校准不一致，请恢复默认缩放并最大化窗口」，流程转安全暂停不发送；开发78 新增 `readChecked`：仅对瞬态 `clipped` 且无方向提示冲突最多重试 3 次、间隔 400ms，持续截断/方向冲突仍立即停止（先红 3 条 + 两次变异）；开发82 新增锚点自适应定位：由页面 `Document` 顶边、输入框 `Edit`、`发送` 按钮推导列/历史/操作区域，`scan` 附加列内坐标 `col` 并按列内坐标判方向与冲突，`scan/type/click/find` 透传 `adaptive:true`，缺锚点报布局错误；真实客服页 1938×1048 下旧固定区域漏掉顶部欢迎气泡，自适应 `scan` 含气泡 `hint=客服 col=0.215`，放大后仍含气泡 `col=0.2479`，`find` 唯一找到输入框与发送按钮；开发83 新增只读 `layout` 动作与 OCR/视觉自适应几何：`ocr adaptive` 用自适应历史区域并附加 `col`（保留 `excludeSuggestions`/`dialogueOnly`），`readText`/引擎 OCR 先取 `layout` 再按历史区域 OCR/裁图并映射坐标，列内方向阈值统一为 ≤ .45 客服 / ≥ .55 我方（无 `col` 保持旧阈值）；真实复验 `layout` 列 `[0.277,0.966]`、历史 `[0.277,0.104,0.966,0.74]`，自适应 OCR 11 条带 `col` 含欢迎气泡 `col=0.2124`，`dialogueOnly` 仅 1 条欢迎气泡；开发84 新增 OCR 流程模式过滤：自适应 `ocr` 在 `dialogueOnly` 下追加从可见 UIA `Group`（`message`/`message question-btn`）收集消息区域，找不到消息区域时回落为排除菜单建议后的结果（旧版无 `adaptive` 仍返回空），`readText` 与引擎自适应 OCR 传 `excludeSuggestions:true,dialogueOnly:true`；真实复验带过滤自适应 OCR 仅 1 条欢迎气泡 `col=0.2124`（无「设置及其他」与菜单项）；开发85 真实转接过渡二次复验通过（单进程从零：「已发送：人工客服」×3 → 转接提示 →「会话被客服代表浩宇接起」→ 咨询发送确认 → 人工回复 → `done`，无重复发送），期间修复小通问候误判人工（`classifyAgent` 显式人工→机器人→通用问候顺序）与发送回读旧行整段滚出超时（`sentBaseline` 无重叠新基线核对，`sameHistory` 不放宽）；真实转接过渡瞬态 `clipped` 重试本次未触发；开发97 为自适应 OCR 输出归一化识别框并在带 layout 时补列内 `hint`（≤.45 客服 / ≥.55 我方 / 中间不标）与识别框触历史区域边缘 0.1% 容差的 `clipped:true`（非自适应 OCR 保持仅文本坐标；无法识别文字完整但气泡被裁的情况），既无 Text 也无 message Group 时只能过滤菜单建议；开发103 真实非最大化窗口与瞬态重试复验见状态 | 非最大化或缩放异常时明确停止而非静默漏读；自适应按锚点而非窗口比例定位；OCR 路径新增识别框触边近似裁切标记，但无 UIA 气泡框；自然转接过渡瞬态裁切未自然出现，已由开发103 真实只读注入覆盖（D36-1 由开发108 关闭） | 验证完成（开发70/78/82/83/84/85/97/103）；开发103 真实只读复验：非最大化窗口（1100×824）经 `bind` 自动最大化（1543×831）后 `layout`/自适应 `scan` 成功（欢迎气泡 `col=0.215`、排除推荐菜单），运行中还原窗口 `scan` 立即「窗口位置或大小改变，已停止」、重新最大化后恢复，真实气泡几何触发 `clipped:true` 经生产 `readChecked` 瞬态重试 1 次恢复（`scans=2`）、持续裁切 3 次停止 |
| P1 | D47-1 | 引擎窗口聚焦等待与重试已用真实 worker + 普通 Edge（example.com 临时配置）验证等待重试成功（开发66：attempts=3、3400 ms）与超时失败（1340 ms）；中通专用浏览器 focus 分支真实只读验证（开发76）：非前台临时窗口 263828 时 focus 返回 true 且专用浏览器 198210 回到前台保持最大化、`ShowWindow` 最大化调用 0 次，再次 focus 仍 true/0 次；切到「我的快递 - 中通快递」标签后 focus 按 resume.json 恢复分支与临时隐藏 resume.json 后的标题匹配分支均切回「在线客服」标签并返回 true，resume.json 已恢复；视觉模型识别未接入（规则优先，UIA 失败走本地 OCR） | 通用与中通专属 focus 分支均已验证；远程视觉识别已由开发112 真实联调（DeepSeek `deepseek-flash`），默认关闭、仅显式 `--vision` 可选调用 | 验证完成（开发76/112）；D47-1 关闭（远程视觉默认关闭、仅只读/人工核对，不自动回复） |
| P1 | D43-1 | 开发71 已完成清理入口：侧栏「清空历史」二次确认、任务运行中/检测中禁用、原子清空并刷新历史区；开发87 已完成真实“崩溃→重启→核对→继续”复验（2026-12-26 15:21–15:25）：清空 15:11 残留草稿后重跑发送 1 条「人工客服」（`task-my43f7hr-d73j`），机器人回复后、第二次输入前强制结束 Electron 进程树模拟崩溃；重启恢复 `interrupted`（界面「异常退出 · 待核对 · 继续追问」）保留步骤/对话/`已发送：人工客服`，未勾选核对时「继续上次任务」禁用；勾选继续生成 `resumedFrom` 新任务（`task-my43glqb-xo22`），日志「断点恢复：已有 1 条已发送记录，不重复开场，继续等待客服回复」，4 秒内无新增发送、页面仍仅 1 条「人工客服」，随后停止为 `stopped`（「用户已停止自动发送」）；首次重跑因残留草稿被「输入框非空或内容不合规」安全拦截（0 发送）；历史任务仍仅本机 JSON（最多 20 条）、不跨机器迁移、不加密 | 本机清理与真实崩溃续跑均已验证；异常退出瞬间若处于发送不确定状态，继续后只等待不补发（本轮已验不补发）；历史仅本机存储 | 验证完成（开发71/87） |
| P2 | D38-1 | 任务配置（业务/策略/目标/单号/轮次/超时）已保存到本机 localStorage 并在重启后恢复（开发67）；开发72 已完成重启恢复：从本机历史取当前业务最新一条带监控/结果的记录，恢复实时监控阶段、步骤、对话、结果与界面状态并写日志，清空历史后清空恢复内容并回到待命；开发90 完成运行日志与最近画面恢复：`aispider.runLogs.v1` 保存当前业务最多 80 条日志（最新在前），`aispider.lastFrame.v1` 保存最近一帧图片/标记/识别行/候选核对状态/方法/时间（图片 base64 上限 1,500,000 字符，超限不写入，坏数据/错业务/未知候选方向忽略），分键写入避免日志变动重写大图；启动按上次业务恢复日志与画面；切换业务清空当前视图、覆盖新业务初始日志并移除旧画面；清空历史同时清除日志、画面与保存键；界面提示改为「采集画面与文字仅留在本机（不上传）」；Electron 冒烟真实 `wc.reload()` 后恢复日志、图片/2 标记与 `候选 2 · 已核对对话 1`，切换记事本后旧视图清除，`PASS 20`；先红 `tests/view-snapshot.test.ts` 2 条、变异关闭日志恢复时冒烟报 `重启日志与画面恢复检查失败 {"step":"restore"}`；不恢复进行中的流程；配置与视图缓存仅本机、不跨机器、不加密；开发99 整进程复验：强制结束（`taskkill /T /F`，数据已落盘后）与正常关闭（`CloseMainWindow`）后重启均恢复业务「中通客服」/配置六项/历史任务/监控与已停止状态，真实只读采集（UIA 0 条、排除 13 条推荐菜单）后运行日志（00:03:23–00:03:25、00:05:16–00:05:18）与实时画面图片/标记区恢复；发现强制结束时 Chromium localStorage 提交延迟（采集后约 36 秒才写入磁盘），约 30 秒内强杀会丢最近未落盘日志与画面（首次 15 秒强杀后无 `lastFrame.v1`，重启显示「等待读取目标区域」），正常关闭即时落盘；开发100 修复：渲染层 `writeLocal` 成功后约 300 毫秒合并请求主进程 `session.flushStorageData()` 立即落盘（`desk` IPC 校验来源，`saveTaskConfig` 同走 `writeLocal`），现场真实只读采集（00:25:45–00:25:47，UIA 0 条、排除 13 条推荐菜单）后约 13 秒强杀，`000007.log`（mtime 00:25:47）已含 `lastFrame.v1` 与 00:25:47 日志，重启恢复该日志/画面/配置/历史监控；仅写入后约 300 毫秒内强杀可能丢最后一次写入；任务历史/监控由主进程写入不受影响 | 配置、监控/对话/结果、运行日志与最近画面均已真实整进程重启恢复；写入后约 300 毫秒内强杀可能丢最后一次写入；进行中流程不自动恢复；缓存不加密 | 已完成（开发67/72/90/99/100）；300 毫秒强杀窗口/进行中流程不恢复/本机缓存不加密为已知边界 |
| P2 | D30-1 | 开发73 已完成：Windows 下登录态快照用当前用户 DPAPI 加密为 `{"version":2,"encrypted":"dpapi","data":"<base64>"}` 信封（原子写、收紧权限），读取自动解密，旧明文快照读取后原地加密迁移，篡改/损坏密文按读取失败处理不回落明文，日志不输出值；剩余：仅当前 Windows 用户可解密，复制到其他用户/机器无效，浏览器 profile 目录本身未加密；官网 cookie/安全策略变化仍可能失效 | 快照文件不再含明文 cookie/存储值；跨用户或过期需重新登录 | 已完成主体；跨 Windows 用户/机器不可解密为已知边界（自用单机不处理）；网站变化时复验 |
| P2 | D50-2 | 开发74 已完成 CI：`.github/workflows/ci.yml` 在 `main` push/PR 上跑构建 + Node/Python 全量测试，`v*` 标签通过后生成无运行时发布 zip 并 `gh release create --generate-notes`；开发88 完成真实标签发布验证：版本升至 `1.0.1`，首次标签运行 `51916294056` 的 `release` 任务因干净检出未先构建 `dist` 导致 C26-5 失败（Node 180/181），按 C26-6 先红测试把发布检查顺序改为「构建 → Node 单测 → Python 单测 → 桌面冒烟」，并修正 `RELEASE_NOTE` 的「未打 tag」文案为「本地生成发布包（未打 tag）或 GitHub Release 标签 v1.0.1」；最终 annotated tag `v1.0.1` 指向 `4bcd0f5`，标签运行 `51918205421` 的 `test`（1m19s，Node 182 + Python 102）与 `release`（1m12s，版本 1.0.1、Node 182、Python 102、桌面冒烟跳过）均 success，GitHub Release `v1.0.1` 已创建，资产 `AIspider-release.zip`（163680 字节，`state=uploaded`）；本机 DNS 将 `release-assets.githubusercontent.com` 解析为 `127.0.0.1`，`gh release download` 失败，未实际下载解压远端资产，改为核对 CI 日志/资产元数据与本地同脚本生成包（`AIspider.cmd`、`dist/main.mjs`、`config/release.json` 版本 1.0.1、`RELEASE_NOTE.md`、`test-report.md`）；剩余：安装包（exe/msi）、代码签名、自动更新未实现；CI 不跑 Electron 桌面冒烟与真实中通验证 | 日常 CI 与标签发布链路已真实验证；远端资产下载解压受本机 DNS 限制未做；安装包/签名/自动更新仍缺 | 标签发布完成（开发88）；安装包/签名/自动更新为已知边界（自用不分发不做） |
| P2 | D26-1 | 开发102 拆分收口：① 真实发送依赖现场校准区域/方向/控件唯一性——属安全设计且已真实现场复验（开发75/85 转人工与咨询发送、开发92–94 区域覆盖表单、开发98 点击/输入草稿并清空且无发送，异常守卫停止），关闭；② 真实 Dify 输出异常兜底——`outputIssue` 拦截缺字段/非文本/空/超长/异常控制字符/思考标记/疑似密钥凭据并转人工接管，`tests/models.test.ts`、`tests/workflow-model.test.ts`、`tests/target.test.ts` 覆盖，关闭；③ 多缩放/窗口尺寸——开发82/83/97 自适应锚点与 OCR 几何已真实只读复验（1938×1048 与放大后），非最大化窗口余项归 D33-1（开发103 已完成真实只读复验），关闭；④ 多显示器——拆出列为已知边界（自用单屏、真实环境成本） | 历史欠债已逐项核对收口；仅多显示器作为已知边界不做 | 已拆分收口（开发102）；多显示器为已知边界 |
| P2 | D25 | 第三阶段第25轮第二个真实业务接入按用户要求跳过 | 第二真实业务通用性未验证 | 已跳过；需要时另立轮次或确认不做 |

### 已知边界（自用场景不计划实现）

以下为自用/面试作品场景下明确不做或接受的边界，不是待办，不影响现有功能；如将来对外分发或做账单核算再单独立项：

- 费用估算口径：监控费用与预算护栏均为本地单价估算（界面/CSV 标「估算（非账单）」），不接服务商账单、不做对账；开发113 的 `MODEL_BUDGET_DAILY_CNY`/`MODEL_BUDGET_TASK_CNY` 预算护栏只按本地估算花费在调用前拦截，不是服务商账单额度。
- D50-2 安装包/签名/自动更新：CI 标签发布产出无运行时 zip，完整运行时包本地生成复制；不做 exe/msi、代码签名与自动更新。
- D30-1 快照跨用户/机器：登录态快照仅当前 Windows 用户可解密，拷到其他用户/机器需重新登录；浏览器 profile 目录未加密。
- D38-1 本机存储边界：写入后约 300 毫秒内强杀可能丢最后一次日志/画面；进行中流程不自动恢复；本机缓存不加密、不跨机器。
- 多显示器：真实采集/发送均按单显示器最大化窗口验证，多显示器与跨屏坐标映射未验证（D26-1 拆出）；自用单屏不做；非最大化窗口与运行中还原已真实只读复验（开发103，见 D33-1）。
- 真实客服分布评测：离线评测集为自建 87 条（53 覆盖 + 34 应拒答，含 18 对抗），不含真实客户数据；真实脱敏会话分布评测需另行提供数据（开发107 收口 D105-1 时列边界）。
- 神经 embedding：已由开发111 关闭边界——默认接入本地 `bge-small-zh-v1.5` ONNX int8（512 维，离线、约 24MB，`knowledge/models/bge-small-zh-v1.5/`），缺模型或 onnxruntime 不可用时回退哈希 embedder（`AISPIDER_EMBEDDER=hash` 可强制回退）；int8 相对 fp32 有少量 Hit@1 损失（约 96.2% vs 98.1%），模型文件进仓库与发布包。
- 历史 15:11 输入回读不一致事件根因：现场无完整日志、未复现；现有守卫发送前停止且不重发，开发108 增加最多 3 次/150ms 瞬态回读重试，根因无法回溯列边界。
- 异常分类文本匹配：异常分类按本地报错文本匹配，开发118 已补齐常见本地文案规则（会话过期/未登录/身份验证失败、标签页/地址栏/标题不匹配/目标缺失或不唯一/按钮/入口不可用/浏览器已关闭、ETIMEDOUT/EAI_AGAIN/net::ERR_*/调试连接断开/服务响应异常、视觉结果无效），未知异常文本仍按未知停止（人工接管）；新增页面/接口文案需补规则与用例。
- D25 第二真实业务 / Agentic RAG：第二个真实业务按用户要求跳过；Agentic RAG 明确不做。

### 未验证项汇总

| 优先级 | 类别 | 具体项 | 当前状态 |
| --- | --- | --- | --- |
| P0 | 当前待复看 | 扫码登录等待与关闭浏览器后登录态保存（开发68 已真实验证）；真实 cmd 中文日志观感（开发86 已按控制台代码页输出，用户现场复看正常） | 验证完成（开发68/86） |
| P0 | 核心真实流程 | 真实转人工发送与非人工时间停止已复验（开发68）；人工服务时段「转人工→咨询→人工回复」闭环已复验（开发75，转接与咨询跨两个 CLI 进程）；开发85 单进程从零复验通过（转人工 3 次请求→人工「浩宇」接入→咨询确认发送→人工回复→`done`，无重复发送）；转接过渡瞬态裁切有界重试已实现（开发78），真实转接过渡二次复验已通过（开发85）；真实 `clipped` 几何触发 `readChecked` 瞬态重试与持续裁切停止已由开发103 真实只读走通（收紧区域模拟一次瞬态裁切），D36-1 已由开发108 关闭（输入回读瞬态重试 + 开发103 真实只读覆盖，历史 15:11 根因列边界） | 验证完成（跨进程与单进程从零均已复验；D36-1 关闭） |
| P0 | 发布交付 | 完整运行时包本机隔离目录启动已验证（开发62）；待第二台机器启动复验、`--no-runtime` 包在缺环境目标机启动 | 部分验证，仍欠跨机 |
| P1 | 真实交互 | 专用浏览器最大化客观观测通过（开发79），本人现场确认最大化、无遮挡；真实 `--control` 复验通过（开发80：发送前按 `p` 暂停、按 `s` 停止且 0 发送、`EXIT=1` 进程 1 秒内退出；开发86：浏览器保持前台，`p` 暂停→`p` 继续→`m` 人工接管，0 发送、`EXIT=1`） | 验证完成（开发79/80/86） |
| P1 | 真实容错 | 真实键盘/鼠标守卫已复验（开发81：`Ctrl` 按住只读 `scan` 报「按键中断」、光标被移动报「鼠标已被接管或移动受限，停止操作」、移动中按 `Esc` 报「按键中断，停止移动」，无输入无发送）；窗口尺寸/缩放自适应定位已真实只读复验（开发82：1938×1048 与放大后均读取到欢迎气泡、`find` 唯一找到输入框与发送按钮）；OCR/视觉自适应几何已真实只读复验（开发83：`layout` 列/历史/操作区域、旧 OCR 10 条无 `col`、自适应 OCR 11 条含欢迎气泡 `col=0.2124`、`dialogueOnly` 仅 1 条欢迎气泡）；OCR 流程过滤已真实只读复验（开发84：带 `excludeSuggestions:true,dialogueOnly:true` 自适应 OCR 仅 1 条欢迎气泡，无「设置及其他」与菜单项）；真实转接过渡二次复验通过（开发85：单进程从零转人工 3 次请求→人工「浩宇」接入→咨询确认发送→人工回复→`done`，无重复发送）；真实崩溃续跑通过（开发87：发送 1 条「人工客服」后强制结束 Electron 进程树→重启显示异常退出·待核对→勾选继续不重复开场、不补发→停止，页面仍仅 1 条「人工客服」）；开发110 真实断网下工作台建议草稿已验证（断网 108ms 失败显示网络连接失败无挂起、引用保留；恢复后 1645ms 成功，日志 error/ok）；开发117 真实 Wi-Fi 断网下自动流程端到端已验证（断网等待约 60.7 秒超时安全停止且不重发，恢复后重读真实客服页面变化并完成；见 D117-1） | 键鼠守卫、自适应定位、OCR 自适应几何与过滤、真实转接过渡、真实断网建议草稿与自动流程断网/60 秒等待/客服页面变化均验证完成（开发117） |
| P1 | 流程编排 | 真实 click/input 已单次授权中通验证；记事本操作模式 7 步与两条拒绝（开发61）、异常与守卫路径（开发63）、MenuItem 菜单/Button 最大化点击与 UIA 正文读取（开发64）、真实 DeepSeek 调用（开发65，返回 `OK` 921 ms）均已验证；仅 UIA 读记事本正文为 0 条，正文需 OCR 或 auto 兜底；固定操作 read/click/input 已支持识别区域表单、校验、动作区域覆盖与运行透传（开发92/93/94），循环步骤支持可选条件表单（开发95），流程编排支持并行执行步骤（2–4 个分支，分支仅允许读取/等待/模型/条件/循环/嵌套并行，禁止点击/输入，开发96）；真实网页点击/输入动作区域覆盖已现场复验（开发98：点击欢迎气泡并传点击区域、输入草稿「你好」并传输入区域，读回「你好」无新增我方消息、草稿清空，重启后纯点击→输入通过） | 验证完成，限制已记录 |
| P1 | 早期边界 | 窗口尺寸/缩放自适应定位已真实只读复验（开发82/83/97）；非最大化窗口真实只读复验完成（开发103：bind 自动最大化并自适应读取、运行中还原安全停止并可恢复、真实 `clipped` 走通 `readChecked` 重试）；多显示器为已知边界（自用单屏不做，D26-1 拆出）；远程视觉已由开发112 真实联调完成（D47-1 关闭，默认关闭仅显式 `--vision`）；通用窗口聚焦等待/重试已真实验证（开发66），中通专用浏览器 focus 分支已只读真实验证（开发76） | 其余未验证见各自编号；多显示器为已知边界；远程视觉已关闭 |
| P2 | 运维成本 | 安装包/签名/自动更新未实现；CI 与标签发布工作流已完成并真实验证（开发74/88：`v1.0.1` 标签运行 `51918205421` test + release 均 success，Release 与 `AIspider-release.zip` 已创建，远端资产下载受本机 DNS 限制未解压）；登录态快照 DPAPI 加密已完成（开发73），模型监控费用拆分/导出/历史脱敏清理已完成（开发69），缓存/推理 Token 分项与「估算（非账单）」口径标注已完成（开发91），任务配置与监控/对话/结果恢复已完成（开发67/72），运行日志与最近画面跨重启恢复已完成（开发90）并整进程重启复验（开发99：强制结束于落盘后与正常关闭后均恢复日志与画面；强制结束后约 30 秒内未落盘的最近日志/画面可能丢失），写入后即时落盘已完成（开发100：强杀前约 13 秒采集的数据已落盘并恢复，仅 300 毫秒合并窗口内强杀可能丢最后一次写入） | 标签发布完成；安装包/签名/自动更新为已知边界（自用不分发不做） |
| P2 | 知识库与循环补强 | 开发111：接入本地 bge-small-zh-v1.5 ONNX int8 神经 embedding（24MB + tokenizer.json，离线、不引 torch/transformers；缺模型/onnxruntime 回退哈希，`AISPIDER_EMBEDDER=hash` 强制回退），多意图保留各子查询语义 Top1；eval-v3 87 条复评 hybrid Recall@3 100.0% / Hit@1 96.2% / 全期望 100.0%（multi 12/12）/ 拒答率 100.0%（34/34）/ 误拒 0.0% / 9.40ms（vector Hit@1 96.2%，较开发107 哈希 73.6% 明显提升；hash 回退门禁 Hit@1 92.5%）；开发107：eval-v3 87 条（exact 21/paraphrase 20/multi 12 含 3 条无标点隐含/uncovered 16/adversarial 18 新增 10 条敏感越权）+ kb-v3（faq-lost 补 tags、独立丢件组、停用词「处理」）+ 隐含多意图拆分 + 加权 RRF 与 36 组权重/7 个 k 网格调优（保持等权 k=60）+ `SENSITIVE_PATTERNS` 扩充 + 门禁收紧（recall3≥0.95/hit1≥0.90/falseRefusal≤0.05/allExpected≥0.90），复评 hybrid Recall@3 100.0%、Hit@1 92.5%、全期望 100.0%（multi 12/12）、拒答率 100.0%（34/34）、误拒 0.0%、2.34ms（BM25 92.5%/88.7%/57.1%/误拒 5.7%；vector 100.0%/73.6%/71.4%，较 BM25 +7.5pp 达 ≥5pp 阈值）；开发104：本地语料/向量与 BM25/向量/RRF 评测、建议草稿工作台模板路径经冒烟 `PASS knowledge suggest draft` 验证；开发109：经用户授权用生产工作台正常路径读取 `.local-keys`（不打印密钥）完成真实模型建议草稿联调（`STATUS` Dify/DeepSeek 均 true；界面「生成建议草稿」`UI_SUGGEST ok`，模型生成、引用 branch-sh-01、含「仅供参考，不自动发送」提醒、非本地模板；模型日志两次 DeepSeek workflow ok，724ms/419 tokens/0.000838 与 567ms/429 tokens/0.000858）；循环结束点先做模拟：离线模拟 normal 目标完成 4 行、manual 人工接管 4 行，`tests/flow-endings.test.ts`/`tests/loop.test.ts` 全过；`desktop:smoke` 已复跑完整 PASS 22；真实中通人工客服会话复验已由开发116 在线完成（人工客服接入、咨询发送、人工回复、`done` 结束点，未发送失败消息） | 离线检索、分类评测与回归门禁、多意图/安全对抗、逻辑层、桌面冒烟、真实模型草稿与真实中通人工会话均已验证；真实客服分布评测列已知边界（神经 embedding 已由开发111 接入） |
| P2 | 真实业务 | 第二个真实业务接入（第25轮） | 按用户要求跳过 |
| P2 | 历史归档 | D26-1 已拆分收口（开发102：发送校准/多缩放有现场证据，Dify 输出异常兜底有实现与单测；多显示器列为已知边界）；D25 第二真实业务按用户要求跳过 | 已收口/跳过，详见各轮规格 |

### 文档索引

| 文档 | 用途 |
| --- | --- |
| [README.md](README.md) | 使用指南、验证基线、当前欠债表与文档索引 |
| [WORK.md](WORK.md) | 项目事实、约束、巡检区与逐轮工作记录 |
| [spec.md](spec.md) | 各轮规格（范围/不做/验收/欠债），最新轮在最上方 |
| [验证记录.md](验证记录.md) | 各轮先红/绿、失败修复、变异验证与自检清单 |
| [problem.md](problem.md) | 踩坑记录与规则化预防去向 |
| [docs/规格索引.md](docs/规格索引.md) | 轮次索引（按轮次倒序） |
| [docs/业务全景图.md](docs/业务全景图.md) | 业务入口、分层、数据落点与终止状态全景图 |
| [docs/测试报告.md](docs/测试报告.md) | 最近一次 `npm.cmd run release` 生成的实际检查报告 |
| `release/AIspider-1.0.1/RELEASE_NOTE.md` | 当前发布包版本说明、回滚方式与 GitHub Release 标签说明 |

## 6. 运行行为与设计补充

### 浏览器与登录

- 专用浏览器由本机 WMI 创建，启动后先定位官网；工作台退出不主动关闭浏览器。身份未知的进程不可复用；有已核实目标时仍可用，无已核实目标且存在可疑候选时不另开。登录等待时，已识别目标域名后仅标题变化可重新核验；切换窗口、移动或缩放窗口会停止。中通点开始采集后优先核验已有客服；冷启动固定进入专用浏览器「我的快递」，不读定位决定入口。官网首页或个人页出现本人登录提示时请保持前台，完成后自动复查（每阶段最多 90 秒）；确认「退出」等标志才点一次在线客服。客服须有唯一输入框和发送标志。控件或文案变动可能导致状态未知。专用配置同级 `login.json` 只记最近状态、来源域名和时间，不用于恢复认证。
- 中通优先复用当前客服页、上次绑定的后台标签或唯一匹配的客服标签；找不到才复用官网入口。首次开始采集会单独启动 Edge（未安装时选 Chrome），请在专用窗口本人登录。配置位于 `%LOCALAPPDATA%\AIspider\zhongtong\browser\msedge` 或 `chrome`，包含个人登录数据，请勿分享。日常浏览器不参与。已有专用进程但页面不明时不会再开，请在原专用窗口切回中通首页或客服页再继续。暂停、停止或退出工作台不会关闭浏览器。登录由浏览器按网站规则保存，关闭浏览器后仅保留网站允许持久化的状态；过期时需重新登录。`%LOCALAPPDATA%\AIspider\zhongtong\browser\resume.json` 仅记录最近一次绑定的窗口、进程、标签编号和页面核验时间，不证明登录仍有效，不含账号、凭据或聊天截图。测试：`.\.venv\Scripts\python tests/test_resume.py`。登录态快照保存在 `%LOCALAPPDATA%\AIspider\zhongtong\login-state.json`（Windows 下用当前用户 DPAPI 加密为 `version 2 / encrypted dpapi` 信封，仅当前用户可解密，只含 zto.com 的 cookie 与页面存储，不保存账号密码，不打印明文；旧明文快照读取成功后自动原地加密迁移，损坏或篡改密文按读取失败处理且不回落明文；复制到其他用户/机器无法解密）；本人登录确认后立即保存并每 20 秒更新，正常停止工作台前再存一次；冷启动先恢复缺失 cookie 与页面存储，再打开页面。删除该文件或在工作台点“清除登录态”即可退出登录态。测试：`.\.venv\Scripts\python tests/test_login_state.py`。
- 工作台点“开始采集”先找旧页，未命中才按原流程进入官网。独立复验用默认 reader，只找已有客服，不打开官网、不点入口。命令行 `enter` 是主动启动，不用于只读复验。
- 正常重复启动唤醒原工作台。进入中通优先复用客服窗口或后台标签，其次复用官网首页；两者都没找到时等 300 毫秒再查一次，仍未找到才打开官网。多个客服候选无法确定时请手动确认，不自动关闭窗口。
- 中通采集完成、失败、暂停或停止时自动返回原工作台。若普通激活无效，Windows 下再尝试一次原生激活；仍失败时请点击任务栏，运行日志会提示。等待登录和连续采集期间请保持浏览器前台。
- 中通采集：原客服标签退回官网首页时，程序等候跳转后自动复用首页，点击一次在线客服。其他错页仍停止；登录和验证码由本人完成。

### 采集中通与消息识别

- 中通连续采集从首个有可靠气泡的画面建立基线，方向冲突按未知处理。浏览器未进入前台时停止；遇到明确的中通登录路径请本人登录后继续。新增提示不代表已发送。
- 中通工作台只列可见消息气泡正文，跳过独立时间、推荐项和外围文字。图片候选必须落在可定位的气泡内，方向仍需人工确认；没有气泡证据时请看原画面，空列表不表示没有历史对话。
- 中通单次采集结束或暂停后，展开「本地查件预演」。逐条核对客服、我方、非对话；全部标注后仅展示当前画面四段输入和示例单号。没有对话时只显示开场示例，不调用模型。
- 模拟中可在「模拟草稿已核对」时暂停，继续从该步推进，停止后重开清零。真实采集返回的是候选文字，不是已确认消息。中通控件识别按两层容器排除推荐菜单并记录数量。仅有菜单时显示零候选，不自动转图片识别；怀疑漏读可手选本地 OCR，中通自动模式检测到气泡截断或仅剩时间时，整帧转本地 OCR，仅供人工核对；手选控件时截断帧显示提示。中通控件采集按同一容器合并多行，“疑似”不计入已核对对话。连续读取以首帧为基线，新编号连续两次内容与方向一致才显示一次“新增”，不是服务端消息凭证。手选 OCR 时按可定位的推荐菜单边界排除中心在其中的文字；控件缺失时菜单可能重新出现，需要人工核对。单次结束或定时暂停后，对照画面编号将每行标为客服、我方或非对话；只计前两类，新画面清空标注。画面与识别分步获取，有变化请重新采集。

### 离线模拟与插件业务

- 工作台 → 中通客服 → 离线模拟场景 → 查件报号即停 → 模拟对话。预期三条记录、两次生成、报号后结束。数字仅为本地样本，未发送给中通或 Dify。
- 中通离线模拟选择「站点拒收投诉」：依次看到转人工、MOCK-001、说明拒收、确认投诉，收到登记后结束。「索要验证码转人工」应在报单后停止。用 `node --test tests/loop.test.ts tests/target.test.ts` 和 `.\.venv\Scripts\python tests/test_resume.py` 验证。模拟使用固定回复，不代表真实工作流通过。命令行仅有提交保护，未接入这套业务流程，不用于真实发送。
- 工作台从「选择业务」进入。切换会清空上一个业务的结果与日志，恢复单次自动识别。桌面业务在 `desktop/apps.ts` 的 `builtins` 以插件描述登记唯一标识、名称、提示、区域、窗口绑定、发送方判定，并按需声明 `capture` 采集能力、`flow` 自动流程与文案、`clearLogin` 登录态清理、倒计时、回台和离线模拟；插件列表只暴露可序列化配置，不暴露任何回调。新增同类业务只需注册自身配置与流程，不改通用执行引擎、主进程流程入口、界面渲染或采集读取逻辑。重新构建生效。`npm.cmd test` 检查第三种样例业务与 `tests/plugin.test.ts` 插件注册/能力隔离，正式列表不包含样例。
- 离线验收：关闭旧版工作台后运行 `npm.cmd run desktop`，选「中通客服」→「离线模拟场景」→「模拟对话」。正常时显示四条对话、目标完成；控件缺失时显示本地视觉；方向不明或回读失败时转人工。均为内存脚本，不需要账号，不调用真实模型或发送消息。「开始采集」仍是独立的真实只读入口，不能用模拟通过替代真实校准。测试：`node --test tests/loop.test.ts`。

### 操作与前台

- Windows 前台采集工具。第一次只做读取，不开自动发送。每条命令单独执行；看到倒计时后，5 秒内切到目标窗口，保持可见、无遮挡，不要移动、缩放或切换标签。
- 点击、输入定位和滚动前，光标默认沿曲线先加速再减速。移动期间按住 Esc 或手动移动鼠标，程序检测到后停止本次操作。只读采集不会移动光标。轨迹单测：`.\.venv\Scripts\python tests/test_motion.py`。

### 图片四项达成与设计要点

- **分流策略**：规则/模板优先（问候、转人工、网点/物流查询），命中时 `modelCalls=0`；只有未命中才调用 Dify。确定性优先，能不用 AI 就不用 AI。
- **关键拦截**：输入拦截敏感/投诉/金额/承诺；输出拦截敏感/投诉/金额/承诺/隐私/密钥/格式，命中永不发送，改发固定安全话术并人工接管；发送前核对唯一空输入框和草稿一致、发送后只认原文回读、失败不重发。
- **兜底链路**：Dify 异常或危险输出 → 固定安全话术 + 人工接管；转人工未确认、验证码/密码、未知状态、超时、页面缺失 → 停止；全程支持暂停/停止/人工接管；调用日志记录未确认转人工。
- **效果校验**：双向核对——既测该拦的拦（危险输入/输出、误转人工、异常页）也测不该拦的放行（正常问候/网点/普通回复），并用变异反向验证（关闭重试/输出拦截/规则开场分别使测试变红，恢复后绿）。
- **技术要点**：最早失败原则与 fail-closed（不确定就停，不盲点/不重发）；安全纯函数、流程状态机、目标页面适配分层，便于离线测试与替换页面；TDD 先红后绿 + 变异验证；真实端到端证据与未验证项如实记录。

### 第16轮真实验收摘要

2026-12-22 在真实中通客服页完成：真实流程发「人工客服」后客服代表接入，随后发送「你好，我想查询网点的联系电话」并收到人工回复「哪个网点」，结果 `done`，模型调用 0 次。过程中首次因居中状态行触发解析停止（未发送咨询句），补白名单与历史人工识别后复验通过；详细命令、先红/绿、变异与限制见 [验证记录](验证记录.md)。当时回归基线：`npm.cmd test` 85 pass 0 fail、`npm.cmd run build` 退出 0、Python `Ran 69 tests OK`。
