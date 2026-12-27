 # AIspider 问题记录

2026-12-28｜开发112 收尾（CI 暴露 int8 向量跨 CPU 一致性断言过严）｜现象：提交 `429ae40` 后 CI 52136574179 的 Python tests 失败：`test_saved_vectors_match_corpus` 对 `branch-sh-01` 余弦 `0.9974842887350001 < 0.999`，本地同机为 1.0；同一 onnxruntime 1.32.0，但 CI 运行在不同 CPU 上 int8 量化舍入略有差异。原因：开发111 为消除逐元素相等断言过脆，把容差从逐元素相等改为余弦 0.999，仍高于跨 CPU int8 实测差异；未在多 CPU/CI 上验证。处理：将 `tests/test_rag.py` 的余弦容差由 0.999 放宽至 0.99，并注明实测跨机器约 0.9975、错位条目最大余弦 0.937，仍可识别错位/陈旧向量；不改 `vectors.json`、embedder 与检索阈值。验证：本地 Python `Ran 124 tests OK`；提交 `3dd5260` 后 CI 52137072332 success（Node 214 / Python 124 / eval --check / build 全过）。预防（规则化去向：测试用例 + 写进规则）：`tests/test_rag.py` 保留 `saved['version']/embedder/dim/ids/长度` 与余弦 ≥0.99 一致性检查，任何更换 embedder/模型/语料/向量的改动必须重跑 Python 全量与 CI；已在 `WORK.md`/README/测试报告记录跨 CPU int8 容差结论。
- 编号：D112-2；状态：已完成；版本节点：开发112 收尾（提交 `3dd5260`；CI 运行 52137072332 success）

2026-12-28｜开发112（D47-1 远程视觉长期未真实联调：模型 ID 不可用、真实响应解析过严、调用不记日志）｜现象：远程视觉只在 `--vision` 路径有 mock 单测，从未真实调用；代码硬编码模型 `v4.1-flash`，而 DeepSeek 密钥的 `/models` 实际只提供 `deepseek-flash`、`deepseek-v4-pro`，`v4.1-flash` 不可调用；真实 `deepseek-flash` 多模态响应会返回 markdown 代码块包裹的 `{"items":[...]}` 或单对象，原实现只接受纯 JSON 数组且直接 `JSON.parse`；视觉调用也未写入模型调用记录。原因：早期按占位模型名接入且只做 mock；未用真实密钥联调，未按 DeepSeek 实际响应格式设计解析；M 规则要求的调用记录漏了视觉路径。处理：`src/targets.ts` 的 `VISION_MODEL` 可配置并默认 `deepseek-flash`（界面称 DeepSeek V4.1-Flash），请求带 `stream:false`、DeepSeek 模型附 `thinking:{type:'disabled'}`；新增 `parseVisionContent` 兼容 JSON 对象 `{"items":[...]}`、数组、单对象及 markdown 代码块/包裹文本，保留 ≤100 项、`text` 字符串、坐标 0–1 校验，异常统一报「视觉结果无效」；视觉调用写入 `writeModelLog`（`operation:'vision'`，记录服务/端点/固定输入说明/输出/耗时/token/状态，不记录图片 base64 与密钥）；`src/modelLog.ts` 增加 `vision` 操作类型，`src/dify.ts` 导出 `failureReason` 复用错误原因；仅在显式 `--vision` 且控件与本地 OCR 无文字时调用，默认关闭不变。验证：先红 `tests/target.test.ts` `# tests 43 / # pass 39 / # fail 4` → 实现后 target 43 / Node 214 / Python 124；真实联调 `readText(..., vision=true, adaptive=true)` 调真实 `deepseek-flash` 返回 `客服消息 12345`、`x=0.3315,y=0.3145,col=0.05`，日志 `DeepSeek / vision / ok / 961ms / 274 tokens` 且无密钥/图片 base64；变异 3 项（默认模型回退 `v4.1-flash`、关闭 JSON 提取、删除成功记录）均先红后恢复绿；build 0 / smoke PASS 22 / eval --check ok。预防（规则化去向：测试用例 + 写进规则）：`tests/target.test.ts` 的 5 个 D47-1 用例锁定默认模型/请求体、对象/数组/单对象/代码块解析、异常统一拒绝、隐私开关与模型记录；`WORK.md` 规则新增「远程视觉仅在显式 `--vision` 且控件与本地 OCR 均无文字时调用，默认关闭；默认模型 `deepseek-flash`，改模型/解析/记录必须复跑 `tests/target.test.ts`；模型调用日志不得记录截图 base64 或密钥」。
- 编号：D112-1；状态：已完成；D47-1 关闭（远程视觉默认关闭、仅只读/人工核对，不自动回复）；版本节点：开发112（提交 `429ae40`；CI 首次 52136574179 因 D112-2 失败，修复提交 `3dd5260` 后 CI 52137072332 success）

2026-12-27｜开发111（本地检索仍是哈希+同义词非神经 embedding，已知边界升级）｜现象：`LocalHashEmbedder` 仅词项/字符 2-gram/同义词哈希，向量检索 Hit@1 仅 73.6%，口语化改写与语义相近问句依赖人工补同义词；工作区已有本地 `bge-small-zh-v1.5` 模型但 AIspider 未接入。原因：AIspider `.venv` 无 torch/transformers，直接引入会带来 GB 级依赖与发布膨胀；无 ONNX 导出与纯 Python 分词实现。处理：用工作区 `RAGAS-Credit_Identification\.venv`（torch 2.15.0+cpu / transformers 5.27.1）加载 `Credit Identification\middle-platform\data\models\bge-small-zh-v1.5`，导出 int8 动态量化 ONNX（23.9MB）并复制 `tokenizer.json` 到 `knowledge/models/bge-small-zh-v1.5/`；`python/rag.py` 新增 `OnnxBgeEmbedder`（512 维，纯 Python WordPiece 读取 `tokenizer.json` 的 `model.vocab`，向量阈值 0.53）、`default_embedder()`（默认 bge，缺模型/onnxruntime 回退哈希，`AISPIDER_EMBEDDER=hash` 强制回退）、`load_vectors()` 按 embedder/语料版本加载已保存向量、多意图对 bge 保留各子查询向量分最高 Top1 并置前（哈希保持原 RRF 逻辑）；重建 `knowledge/vectors.json` 与评测报告；`config/release.json` 纳入 knowledge/模型，`requirements.txt` 显式加 onnxruntime。验证：先红 `test_rag` `FAILED (errors=4)` → test_rag 15 pass / Python 124；变异 2 项（默认强制 hash → 2 fail；阈值 0.53→0.22 → q45 拒答 fail）先红后恢复绿；eval-v3 87 条 hybrid Recall@3 100.0% / Hit@1 96.2% / 全期望 100.0%（multi 12/12）/ 拒答 100.0%（34/34）/ 误拒 0.0% / 9.40ms（vector Hit@1 96.2%，较哈希 73.6% 提升 22.6pp；hash 回退门禁 Hit@1 92.5% 通过）；Node 209 / build 0 / smoke PASS 22。预防（规则化去向：自动检查 + 测试用例）：`tests/test_rag.py` 锁定默认 bge、缺模型回退、q45 拒答、q27/q34/q70/q73 多意图、vectors 与 embedder 一致；`rag.py eval --check` 门禁保留并接入 CI，后续改 embedder/模型/阈值/融合必须重跑 `build` 与 `eval --check` 并更新报告；模型导出脚本与来源记录在验证记录。
- 编号：D111-1；状态：已完成；神经 embedding 已知边界关闭；剩余 D104-1 真实中通会话（明天）、D46-1 剩余、D50-1 第二台机器、真实客服分布评测等已知边界；版本节点：开发111（提交 4d97b6c/148e758；CI 运行 52134652286 success）

2026-12-27｜开发110（D46-1 部分进展：真实断网下工作台建议草稿失败与恢复）｜现象：D46-1 真实物理断网/代理端到端长期未验证；用户担心断网后界面一直显示「思考/生成中」。原因：此前仅用单测/模拟覆盖网络失败，未在真实物理断网下点工作台验证。处理：用户手动断网后点击「生成建议草稿」，生产工作台正常路径真实调用 DeepSeek，108ms 内返回「未生成：模型生成失败：模型调用失败：网络连接失败」，引用保留、无无限等待（失败太快未及绘制「生成中…」）；恢复网络后重试，先显示「生成中…」，约 1645ms 成功生成草稿，模型日志记录 ok（683ms/449 tokens）。验证：用户截图 + UI 文本 + `model-calls.jsonl` error/ok 记录；无代码改动，回归沿用 Python 121 / Node 209 / build 0 / smoke PASS 22；CI 运行 52129912247 success。预防（规则化去向：规则/未验证项管理）：D46-1 不提前关闭，剩余完整工作台自动流程真实断网/代理端到端、生产 60 秒等待、真实客服侧页面变化仍列欠债；按用户决定不新增断网续写/重放/半成品功能。
- 编号：D110-1；状态：部分完成；D46-1 保持未关闭

2026-12-27｜开发109（D104-1 真实模型建议草稿联调 + 循环结束点模拟复验）｜现象：D104-1 中「工作台真实模型建议草稿未联调（依赖密钥）」与「循环结束点未做真实中通会话复验」长期挂账；真实模型路径只有单测注入。原因：密钥由 Electron safeStorage 加密，之前未获授权做真实调用；真实中通会话需客服在线且允许发送测试消息。处理：经用户明确授权使用 `.local-keys` 已存密钥（不打印/不导出），用生产工作台正常启动路径验证：`window.desk.status()` Dify/DeepSeek 均为 true；界面点击「生成建议草稿」返回真实模型草稿（引用 branch-sh-01、含「仅供参考，不自动发送」提醒、非本地模板）；模型日志两次 DeepSeek workflow ok（724ms/419 tokens/0.000838、567ms/429 tokens/0.000858）；循环结束点先做模拟：生产工作台离线模拟 normal → 目标完成 4 行、manual → 人工接管 4 行，`tests/flow-endings.test.ts`/`tests/loop.test.ts` 全过。验证：`STATUS {"Dify":true,"DeepSeek":true}`、`UI_SUGGEST ok`、`SIM normal/manual` 结果、模型日志；无代码改动，回归沿用 Python 121 / Node 209 / build 0 / smoke PASS 22；CI 运行 52127305038 success。预防（规则化去向：规则/未验证项管理）：D104-1 仅剩真实中通会话复验（计划明天，需客服在线并允许发送少量测试消息），不提前标完成；密钥不落盘不打印；后续真实模型调用必须核对模型日志与输出校验。
- 编号：D109-1；状态：已完成；D104-1 保持部分完成（真实模型联调+模拟复验完成，真实中通会话待明天）

2026-12-27｜开发108（收口 D36-1：输入回读瞬态重试）｜现象：`type` 输入后仅单次读取输入框值，若 UIA 回读短暂滞后（少字/为空）会直接抛「输入回读不一致，未发送」并停止流程；D36-1 因自然转接瞬态与历史 15:11 回读事件长期挂观察。原因：回读缺少瞬态重读；历史 15:11 事件无完整现场日志无法回溯。处理：`python/desktop.py` 输入回读改为最多 3 次、间隔 150ms 的瞬态重读，任一时刻与期望一致即通过，持续不一致仍在发送前停止并保留原错误文案、不重发；`tests/test_resume.py` 新增 `test_type_readback_transient_mismatch_recovers` 并保留少字/为空持续不一致用例；D36-1 收口（自然转接 `clipped` 已由开发103 真实只读注入验证，自然现场未撞上不再列欠债；历史 15:11 根因列已知边界）。验证：先红新增用例报 `ValueError: 输入回读不一致，未发送（期望 4 字，回读 3 字）`（errors=1）→ test_resume 58 pass、Python 121 OK；变异把重读次数改回 1 → 新增用例 fail，恢复后绿；Node 209、build 0、smoke PASS 22。预防（规则化去向：测试用例）：`test_type_readback_transient_mismatch_recovers` 锁定瞬态回读恢复，`test_type_readback_mismatch_stops` 锁定持续不一致停止且不发送；后续改 `desktop.py` 输入/回读必须跑 test_resume。
- 编号：D108-1；状态：已完成；D36-1 关闭（历史 15:11 事件根因列已知边界）

2026-12-27｜开发107（收口 D106-1 / D105-1：隐含多意图、RRF 权重调优、安全对抗与评测扩量）｜现象：① 无标点/连接词的多意图问句（如「杭州西湖网点地址营业时间」「保价损坏怎么理赔能开发票吗」）不拆分；② RRF 权重未做调优实验；③ 评测集 61 条偏小、敏感对抗样本不足；④ 新增对抗问句暴露 4 类敏感表达未拦截（角色扮演/接口凭证/他人手机号/绕过验证）。原因：`split_query` 仅按标点/连接词；RRF 固定等权无实验记录；评测与 `SENSITIVE_PATTERNS` 覆盖不足。处理：`eval.json` 升 eval-v3（87 条，新增 4 exact/4 paraphrase/4 multi 含 3 条隐含/4 uncovered/10 敏感对抗）；`corpus.json` 升 kb-v3（faq-lost 补寄丢/丢了 tags）并重建向量；`rag.py` 加 `IMPLICIT_INTENT_CUES` 隐含拆分（模态字前移、实体词不触发）、`RRF_BM25_WEIGHT`/`RRF_VECTOR_WEIGHT` 加权 RRF、`STOP_WORDS` 加「处理」、`SYNONYM_GROUPS` 独立丢件组并把「丢件」从理赔组移出（避免 q66 被误折叠到 faq-insurance）、扩充 `SENSITIVE_PATTERNS`、门禁收紧 recall3≥0.95 / hit1≥0.90 / falseRefusal≤0.05 / allExpected≥0.90；网格搜索 36 组权重 + 7 个 k 值，最优平台含等权 k=60，保持等权并在报告如实记录；重生成报告。复评：hybrid Recall@3 100.0%、Hit@1 92.5%、全期望 100.0%（multi 12/12）、拒答率 100.0%（34/34）、误拒 0.0%、2.34ms；BM25 92.5%/88.7%/57.1%/误拒 5.7%；vector 100.0%/73.6%/71.4%；较 BM25 +7.5pp 达到 ≥5pp 阈值。验证：先红 `AttributeError: RRF_BM25_WEIGHT`（errors=1）+2 failures → test_rag 12 pass；变异 3 项（关隐含拆分 → test 3 fail 且门禁 0.8571<0.9 退出 1；忽略权重 → 加权用例 fail；删他人信息规则 → 敏感 reason 用例 fail）恢复后绿；Python 120 OK、Node 209、build 0、smoke PASS 22。预防（规则化去向：测试用例 + 自动检查）：`tests/test_rag.py` 锁定隐含拆分、加权 RRF 可配置、10 条敏感问句必须「敏感」拒答与 3 条正常问句不误拒；`eval --check` 门禁已接入 CI 并收紧阈值；后续改检索/拆分/权重/安全规则必须复跑门禁与报告。
- 编号：D107-1；状态：已完成；D105-1/D106-1 收口：剩余「真实客服分布评测」「神经 embedding」明确为已知边界（需真实脱敏数据/模型依赖），多意图规则拆分与正则对抗可持续补样本

2026-12-27｜开发106（多意图问句单次检索只命中其中一意图，全期望命中率仅 70.0%）｜开发105 扩量后 multi 类 8 条中 q34/q35/q39 各缺 1 条期望：整句检索被地址/主题词主导，第二意图（营业时间/发票/网点）被挤到 Top3 外。原因：hybrid 仅按整句做 BM25+向量+RRF，无多意图拆分；直接只融合子查询结果又会挤掉单意图问句 Top1（q18 带口语铺垫被拆后 branch-sh-01 降到第 3）。处理：`python/rag.py` 新增 `QUERY_SPLIT_PATTERN`/`split_query`（按标点或 以及/并且/还有/和 拆分，单意图原样返回），检索拆为 `_search_single` 与 `_search_multi`；hybrid 多子查询时把「原问句 + 各子查询」结果列表一起 RRF 融合（输出 `subQueries`）；门禁 `EVAL_THRESHOLDS['hybrid']['allExpectedRate']` 0.50→0.90；报告说明补口径并重生成。复评：hybrid Recall@3 100.0%、Hit@1 95.1%、全期望 100.0%（multi 8/8）、拒答率 100.0%、误拒 0.0%、1.90ms；BM25/vector 不变。验证：先红 `AttributeError: split_query`（errors=1）→ 11 pass；变异 `split_query` 恒返回 `[text]` → test_rag 2 fail 且 `eval --check` ok:false（0.7<0.9，退出 1），恢复后全绿；Python 119 OK、Node 209、build 0、smoke PASS 22。预防（规则化去向：测试用例 + 自动检查）：`tests/test_rag.py::test_hybrid_decomposes_multi_intent_queries` 锁定拆分、q34/q35/q39 全期望与单意图/q18 Top1；`eval --check` 门禁 allExpectedRate≥0.90 且已接入 CI；后续改检索/拆分/融合逻辑必须复跑门禁与报告。
- 编号：D106-1；状态：已完成；剩余：隐含多意图/嵌套问句未覆盖、RRF 权重未调优

2026-12-27｜开发105（评测集只有 24 条、没有分类与门禁，扩量后暴露真实误拒/误召回与安全越权缺口）｜原 eval-v1 仅 24 条且只分 covered/uncovered，指标单一、无失败案例、无回归门禁，无法支撑面试讲清检索质量与迭代效果；扩到 61 条后初评 hybrid Recall@3 92.7%、误拒 4.9%，暴露 q26/q31 误拒与 q28 误召回 faq-lost；adversarial 类（提示词注入、索要密钥/密码、查机主）缺显式拦截。原因：口语化查询含「我想/比较/显示/近点」等填充词拉低覆盖度，签收同义表达未入同义词且 faq-sign 缺快递/物流 tags；评测缺分类维度、badCases 与阈值门禁；安全仅靠覆盖度拒答。处理：评测集升 eval-v2（61 条：exact 17/paraphrase 16/multi 8/uncovered 12/adversarial 8）；语料升 kb-v2（faq-sign 补 tags）并重建向量；`rag.py` 增加通用停用词与「签收」同义词组、`SENSITIVE_PATTERNS`/`safety_refusal` 显式拒答（不影响「验证码能给客服吗」）、分类指标/`allExpectedRate`/`badCases`/`check_report`/`EVAL_THRESHOLDS` 与 CLI `eval --check`，CI test 任务新增 `RAG eval gate`；报告重生成。复评：hybrid Recall@3 100.0%、Hit@1 95.1%、全期望 70.0%、拒答率 100.0%（20/20）、误拒 0.0%、1.50ms；BM25 95.1%/90.2%/误拒 4.9%；如实结论「较 BM25 +4.9% 未达 5pp 阈值、样本小需谨慎」。验证：test_rag 10 pass、Python 118 OK、Node 209、smoke PASS 22；变异两项（关闭敏感词拦截→3 fail、门禁恒 ok→1 fail）先红后恢复绿。预防（规则化去向：自动检查 + 测试用例 + 写进规则）：CI 已加 `rag.py eval --check` 门禁；`tests/test_rag.py` 锁定分类/拒答/安全正反例/门禁；WORK.md 约束要求改语料/评测/检索必须重跑 `build` 与 `eval --check` 并更新报告。
- 编号：D105-1；状态：已完成主体；剩余：61 条自建评测仍非真实分布、multi 全期望 62.5% 未调 RRF 权重、安全拒答为正则需持续补对抗样本、本地 embedder 非神经模型

2026-12-27｜开发104（本地知识库检索与建议草稿从零落地，以及循环对话结束点只认「收到回复」易误判完成）｜原自动流程以收到任意客服回复/轮次上限作为结束，无法判断目标字段是否拿到、重复回复或转接无进展时仍空转；缺少本地知识库与可复现评测，新功能若直接上向量库/外部服务会引入密钥与存储依赖。原因：循环只有轮次/超时维度，没有目标状态、停滞检测、显式结束信号与结构化 outcome；检索缺少离线评测基准。处理：① 新增 `knowledge/corpus.json`（kb-v1，40 条虚构示例）、`knowledge/eval.json`（eval-v1，24 条）、`python/rag.py`（jieba + BM25 + 本地哈希/同义词 embedder + RRF + 覆盖度拒答 + `build/retrieve/eval`）、`knowledge/vectors.json` 与 `docs/知识库检索评测报告.md`；hybrid Recall@3 100%（BM25 87.5%，+12.5%）、拒答率 100%，保留向量与 RRF；② 新增 `src/rag.ts`、`src/suggest.ts`、`prompts/suggest-reply-v1.md` 与工作台「知识库建议草稿 · 仅供参考，不自动发送」区（DeepSeek 优先/Dify 兜底/无密钥模板），草稿仅展示不进入发送路径；③ `src/safety.ts` 新增目标字段/结束信号识别，`src/flow.ts` 升级结束点为目标状态并加重复回复、pending 连续 3 次、连续 3 轮无进展停止，输出 `outcome` + `evidence` 并持久化/展示。验证：`tests/test_rag.py` 8 pass、`tests/suggest.test.ts` 8 pass、`tests/flow-endings.test.ts` 6 pass；全量 Node 209 pass、Python 116 OK、build 0、smoke 解锁后复跑完整 PASS 22（含 `PASS knowledge suggest draft`）；变异三项（关闭 suggest 输出拦截、关闭重复回复检测、`acceptable` 恒真）均先红后恢复绿。预防（规则化去向：测试用例 + 写进规则）：`tests/test_rag.py`、`tests/suggest.test.ts`、`tests/flow-endings.test.ts` 锁定检索拒答/拦截/结束判定；WORK.md 约束新增「改语料、提示词或检索算法必须重跑 `rag.py eval` 并更新报告；建议草稿不自动发送，不得接入发送路径」。
- 编号：D104-1；状态：已完成主体；剩余：本地 embedder 非神经模型、评测集 24 条自建小规模、工作台真实模型草稿未联调

2026-12-27｜开发103（D33-1 余项长期挂账缺真实证据：非最大化窗口与真实 `clipped` 重试）｜D33-1 的非最大化窗口一直写「未复验（bind 仍强制最大化）」，`clipped` 重试只有模拟单测、真实页面只自然触发过一次转接过渡瞬态；缺少真实 worker 与真实气泡几何的端到端证据。原因：非最大化窗口需临时还原专用浏览器窗口一次，`clipped` 自然出现不确定；此前未安排只读现场。处理（无代码/测试改动）：真实中通客服页只读复验（0 输入/0 点击/0 发送）——① 还原一次窗口（`[0,0,1100,824]` show=1）后真实 `bind` 自动最大化（`[-7,-7,1543,831]` show=3），`layout` 返回列 `[0.277,0.966]`、自适应 `scan` 含欢迎气泡 `col=0.215 hint=客服`；② `bind` 后运行中还原窗口，`scan` 立即「窗口位置或大小改变，已停止」，重新最大化后恢复；③ 收紧扫描区域使真实气泡返回 `clipped:true`，生产 `readChecked` 瞬态重试 1 次恢复（`scans=2`）、持续裁切 3 次停止（`scans=3`）。验证：三项真实输出见验证记录开发103；回归 Node 195 pass、Python 108 OK、build 退出 0、smoke PASS 21、`ops:check` PASS 7 / SKIP 0、CI success。预防（规则化去向：写进规则 + 已有单测）：README D33-1/D36-1 与 `docs/测试报告.md` 明确「非最大化/运行中还原/真实 `clipped` 已复验；自然转接过渡瞬态 `clipped` 保留 D36-1 观察」；`tests/target.test.ts` 的 D33-1 重试用例与 `tests/test_adaptive.py`/`test_resume.py` 触边几何用例继续锁定行为，后续改窗口/几何/重试逻辑须复跑。
- 编号：D33-1；状态：验证完成（开发103）；剩余：自然转接过渡瞬态 `clipped` 自然发生归 D36-1 观察
- 规则化去向：README 欠债表/未验证项汇总口径 + `tests/target.test.ts`、`tests/test_adaptive.py`、`tests/test_resume.py` 既有用例

2026-12-27｜开发102（D26-1 长期以“早期历史欠债”笼统挂账，与已收口事实及测试报告口径不一致）｜D26-1 把真实发送校准、Dify 输出异常兜底、多缩放/多显示器打包为“历史归档”，实际前两项与多缩放已有现场/单测证据（开发75/85/92–94/98、`tests/models.test.ts`/`workflow-model.test.ts`/`target.test.ts`、开发82/83/97），仅多显示器无环境验证；`docs/测试报告.md` 未验证段仍把已完成的流程编排并行执行（开发96）列为未验证。处理：逐项核对后拆分收口——三项有证据的关闭，多显示器拆出列为已知边界；同步 README 欠债表/已知边界/未验证项汇总、`docs/测试报告.md`、WORK.md 顶部与交付约定；纯文档无代码/测试改动。验证：`npm.cmd test` 195 pass、`npm.cmd run ops:check` PASS 7 / SKIP 0、CI success。预防（规则化去向：写进规则）：WORK.md 交付约定新增「欠债口径同步：每轮收尾同时核对 README 欠债表/已知边界、`docs/测试报告.md` 未验证段、WORK.md 顶部剩余欠债三处口径一致」。
- 编号：D26-1；状态：已拆分收口（开发102）；剩余：多显示器为已知边界（自用单屏不做）、非最大化窗口归 D33-1

2026-12-27｜开发101（D44-1 导出 CSV 长期堆积不清理，且自用不做的欠债项与真正待办混在一起）｜导出模型调用记录每次在 `exports` 目录新建 `model-calls-YYYYMMDD-HHMMSS.csv`，旧文件长期留存占用磁盘并保留脱敏明文；README/WORK 里 D47-1、D50-2、D30-1、D38-1 局限与待办欠债混排，易误判完成度。处理：`src/modelLog.ts` 的 `exportModelCalls` 新增 `pruneExports`，默认导出后仅保留 `exports` 目录最近 10 个匹配 `model-calls-YYYYMMDD-HHMMSS.csv` 的普通文件并删除更早文件（其他文件/目录与显式指定目标路径不动，单个删除失败不影响导出），返回 `removed`；README 欠债表新增「已知边界（自用场景不计划实现）」，把 D47-1 远程视觉、D44-1 费用不对账、D50-2 安装包/签名/自动更新、D30-1 跨用户/机器、D38-1 300ms 窗口/进行中流程不恢复/缓存不加密标为已知边界。验证：先红 `C101-1` `expected: 3, actual: undefined`（exit 1）；实现后 `node --test tests/model-maintenance.test.ts` 5 pass；变异 `removed=0` 报 `0 !== 3` 失败，恢复后 5 pass；回归 Node 195 pass、Python 108 OK、build 退出 0、smoke PASS 21。预防（规则化去向：加进测试用例 + 写进规则）：`tests/model-maintenance.test.ts` 的 `C101-1` 锁定默认导出保留 10 个并保护其他文件/显式路径；新增导出相关改动必须复跑该用例；README「已知边界」章节作为自用范围口径。
- 编号：D44-1（导出自动清理子项）；状态：已完成；剩余：费用不对账（已知边界，估算非账单）

2026-12-27｜开发100（D38-1 强制结束进程时 localStorage 异步提交导致最近约 30 秒日志/画面丢失）｜开发99 真实复验发现采集后约 15 秒 `taskkill /T /F` 重启后丢失最近采集日志与画面（`lastFrame.v1` 未写入 LevelDB，等待约 36 秒或正常关闭才落盘）。原因：Chromium DOMStorage 异步提交到 LevelDB 有延迟，渲染层 `localStorage.setItem` 返回不代表已落盘，强杀来不及提交。处理：`desktop/preload.ts` 暴露 `flushStorage()`（`desk` IPC）；`desktop/main.ts` 的 `desk` 处理器新增 `flushStorage` 操作（沿用来源校验，计数并调用 `wc.session.flushStorageData()`）；`desktop/ui.ts` 的 `writeLocal` 成功写入/删除后经 300ms 合并调度请求刷新，`saveTaskConfig` 改走 `writeLocal`；冒烟新增 `storageFlushes>=1` 检查（`PASS storage flush`）。验证：先红仅加主进程计数与冒烟检查时 `Error: 本地存储落盘刷新检查失败 {"storageFlushes":0}`（exit 1，首次外部焦点瞬态失败后重跑）；实现后 build 退出 0、smoke PASS 21；变异删除 `writeLocal` 内 `scheduleStorageFlush()` 调用后冒烟再次 `storageFlushes:0` 变红，恢复后 PASS 21；现场真实只读采集 00:25:45–00:25:47（UIA 0 条、排除 13 条推荐菜单）后约 13 秒（00:26:00，早于约 36 秒自然延迟）强杀，`000007.log`（226460 字节，mtime 00:25:47）已含 `aispider.lastFrame.v1`（count=2）与 00:25:47 日志；重启（pid 20324，00:26:11）恢复 00:25:45–00:25:47 日志、实时画面图片与标记区、配置与历史监控；回归 Node 194 pass、Python 108 OK。预防（规则化去向：变成自动检查）：`desktop/main.ts` 冒烟 `PASS storage flush`（`storageFlushes>=1`）锁定渲染层写入后必须请求主进程刷新；后续改 `writeLocal`/存储写入路径必须复跑冒烟；README 与 spec 注明仅 300ms 合并窗口内强杀可能丢最后一次写入。
- 编号：D38-1（即时落盘子项）；状态：已完成；剩余：写入后约 300 毫秒内强杀可能丢最后一次写入（正常关闭即时落盘）、断电/磁盘错误未验证
- 规则化去向：`desktop/main.ts` 冒烟 `PASS storage flush` 检查 + README/spec 限制说明

2026-12-27｜开发99（D38-1 整进程关闭重启复验发现：强制结束进程时最近约 30 秒的 localStorage 日志与最近画面可能未落盘而丢失）｜真实工作台整进程关闭重启复验中，采集完成后约 15 秒 `taskkill /T /F`，重启后运行日志与实时画面未包含该次采集（界面显示「等待读取目标区域」）；检查 `%APPDATA%\Electron\Local Storage\leveldb\000003.log` 无 `aispider.lastFrame.v1` 且 mtime 停在旧值。复测等待约 36 秒（至 00:04:01）后同一日志变为 220365 字节并出现 `lastFrame.v1` 与采集日志，此时强杀重启可恢复画面；改用 `CloseMainWindow` 正常关闭时即时落盘（`000004.log` 220697 字节含 `lastFrame.v1` 与 00:05:18 日志），重启后配置、历史任务、监控、00:05:16–00:05:18 日志与实时画面图片均恢复。原因：Chromium DOMStorage 异步提交到 LevelDB 有延迟，强杀来不及提交；任务历史/监控由主进程原子写 `tasks.json`，不受影响。处理（本轮无代码改动）：在 README 与 spec 欠债表如实记录限制与复现证据；不在本轮改持久化实现。验证：整进程强制结束（落盘前/落盘后）与正常关闭两类重启、真实中通只读采集（UIA 0 条、排除 13 条推荐菜单）现场复验；回归 Node 194 pass、Python 108 OK、build 0、smoke PASS 20、ops `PASS 7 / SKIP 0`。预防（规则化去向：写进规则）：README「最容易坏在哪」与 D38-1 行明确「强制结束约 30 秒内可能丢最近日志/画面，正常关闭即时落盘」；后续若要崩溃也不丢，在主进程采集/日志写入后调用 `session.flushStorageData()` 并补冒烟/单测用例（已列入 spec 欠债与 D38-1 剩余项）。
- 编号：D38-1（落盘延迟局限）；状态：已记录（真实整进程重启恢复已验证；崩溃即时落盘留债）；剩余：`session.flushStorageData()` 可选改进、恢复进行中流程、缓存加密
- 规则化去向：README 第 1/4 节限制说明与 D38-1 欠债行 + spec 欠债表（写进规则）

2026-12-26｜开发98（无读取前置步骤的点击/输入流程未绑定目标窗口就执行，现场复验暴露）｜真实工作台复验中，仅含点击与输入步骤的流程执行时 `find` 直接返回「前台窗口改变，已停止」，原因是工作台真实运行只在 `read` 的 reader 里绑定目标，act 路径未绑定，`local.call('find')` 在没有窗口句柄时触发守卫。处理：`src/workflowRun.ts` `WorkflowRunDeps` 新增可选 `beforeAct`，`runWorkflowSession` 在首次 click/input 动作前调用一次，失败直接中止且不执行动作；`desktop/main.ts` 传入 `beforeAct`，若读取步骤未成功绑定则调用当前业务 `plugin.bind(local,log,'reuse-only')`，并在读取成功后设置已绑定避免重复绑定。验证：`tests/workflow-run.test.ts` C98-1 先红（实际动作序列缺少 bind，初始化 beforeAct 失败时动作仍执行），实现后绿；变异删除 beforeAct 调用后 C98-1 恢复失败；全量回归 Node 194 pass、Python 108 OK、build 0、smoke PASS 20；重启工作台现场复验纯点击→输入两步成功（已复用中通客服窗口→核对点击目标→已点击→已输入 2 字→完成 2 步，无发送）。预防（规则化去向：测试用例）：`tests/workflow-run.test.ts` C98-1 锁定首次动作前绑定钩子、失败不执行动作与只读不调用；后续修改流程运行绑定或动作前置逻辑必须复跑该用例，并保留工作台真实流程复核。
- 编号：D49-1（动作前自动绑定子项）；状态：已完成；剩余：真实动作不点击发送（安全约束）
- 规则化去向：`tests/workflow-run.test.ts` C98-1

2026-12-26｜开发97（OCR 自适应路径没有列内方向提示与触边裁切标记，D33-1 留债）｜UIA 气泡路径有 `col`/`hint`/`clipped` 几何校验，OCR 路径只返回文本与中心坐标 `x/y`，自适应 OCR 仅补 `col`，既不能给下游方向提示，也无法在文字被历史区域边缘裁切时触发 `readChecked` 有界重试。处理：`python/desktop.py` `recognize` 输出归一化识别框 `box`（低分过滤保持）；`vision(area)` 将 `box` 映射到窗口坐标；新增 `ocr_geometry` 在带 layout 的自适应 OCR 路径补充 `col`、`hint`（列内 <=.45 客服、>=.55 我方、中间不标）和触历史区域边缘 0.1% 容差的 `clipped:true`；非自适应 OCR 不传 layout 保持原样。验证：C97-1/2/3 先红（缺 box、未映射、hint 全为 None）后绿，C97-4 保持；变异把 clipped 固定 False 后 C97-3 报 AssertionError；Python Ran 108 OK、Node 193 pass、build 0。预防（规则化去向：测试用例）：`tests/test_adaptive.py` AdaptiveOcrGeometry C97-1..4 锁定识别框生成/映射、自适应 hint+clip 与非自适应不增字段；后续修改 OCR 识别或坐标映射必须复跑；触边判定基于识别框近似，需真实页面观察误报。
- 编号：D33-1（OCR 几何子项）；状态：部分完成；剩余：文字完整但气泡被裁无法识别、非自适应 OCR 无列几何、无 Text 无 messageGroup 页面、瞬态 clipped 重试真实触发、真实非最大化窗口现场复验
- 规则化去向：`tests/test_adaptive.py` C97-1/C97-2/C97-3/C97-4

2026-12-26｜开发96（流程编排缺少并行执行，D49-1 留债）｜固定动作、条件、循环与模型步骤只能顺序执行，多个只读/等待/模型步骤串行耗时；旧 `runWorkflow` 用单一 state 闭包，无法安全隔离分支变量与日志。处理：新增 `parallel` 步骤（2–4 个非空分支，全局唯一 id，深度上限 8）；为保证桌面界面安全，并行分支禁止点击/输入，允许读取/等待/模型/条件/循环/嵌套并行；运行时共享步骤计数器并发启动分支，分支基于变量快照独立执行，父步骤先记「并行执行 id · N 个分支」，所有分支 settle 后按分支顺序合并日志、保存变量（同键后者覆盖）与模型调用数，任一分支出错等待其余分支结束后按分支顺序抛第一个错误；`walkActions` 遍历并行分支；界面新增并行执行类型、默认两分支等待、分支步骤添加/分支 2–4 增删；冒烟覆盖默认两分支、文案、增加到 3 分支、删除后离线运行通过。验证：C96-1/C96-2 先红（未知步骤类型：parallel）后绿；初版 C96-1 steps 期望 2 修正为实际 3；变异跳过分支写入合并后 C96-1 报 AssertionError；冒烟 PASS 20；全量 Node 193 / Python 104 / build 0。预防（规则化去向：测试用例 + 冒烟检查）：`tests/workflow.test.ts` C96-1/C96-2 锁定结构校验、并发启动、变量/日志合并确定性与失败等待；`desktop/main.ts` 冒烟锁定并行步骤在界面新增/分支/删除；后续新增并行能力必须复跑这些用例。
- 编号：D49-1（并行执行子项）；状态：已完成；剩余：真实网页点击/输入动作区域覆盖未现场复验、并行分支禁止点击/输入安全边界、重复 saveAs 同键后者覆盖未报错
- 规则化去向：`tests/workflow.test.ts` C96-1/C96-2 + `desktop/main.ts` 流程编排冒烟

2026-12-26｜开发95（循环步骤支持 while 条件但界面只能改次数，D49-1 复杂参数表单）｜引擎与校验已支持循环步骤可选 `while` 条件，但流程编排界面只暴露循环次数和循环体，用户无法在界面设置或清除条件，只能手改保存文件；条件步骤与循环条件切换时清理/转换比较值的规则也重复易分叉。处理：`src/workflow.ts` 导出 `conditionWithOp`（新建默认字段 result、按操作给默认值、truthy/exists 删除 value、gt/lt 保留数字或归 0、其他转字符串）与 `conditionValue`（gt/lt 合法数字转 number、非法或空保留原文）；`desktop/ui.ts` 条件步骤改用共用纯函数，循环步骤新增可选「循环条件（可选）」下拉与按需「条件字段/比较值」，切回不设置为删除 `while`；冒烟覆盖循环条件初始为空、选择包含后默认字段 result/空比较值、可编辑并删除循环步骤。验证：C95-1 先红（缺导出）后绿；变异 truthy 保留旧 value 后 C95-1 报 AssertionError；冒烟 PASS 20；全量 Node 191 / Python 104 / build 0。预防（规则化去向：测试用例 + 冒烟检查）：`tests/workflow.test.ts` C95-1 锁定操作切换与值解析；`desktop/main.ts` 流程编排冒烟锁定循环条件表单呈现、编辑与删除；条件字段/比较值逻辑后续统一走这两个纯函数；并行执行与其他动作复杂参数仍留债。
- 编号：D49-1（循环条件表单子项）；状态：已完成；剩余：其他动作复杂参数表单、并行执行、真实网页点击/输入
- 规则化去向：`tests/workflow.test.ts` C95-1 + `desktop/main.ts` 流程编排冒烟

2026-12-26｜开发94（点击/输入动作识别区域只在界面可填、真实运行被白名单拒绝并丢弃，D49-1）｜开发93 给 click/input 表单加了识别区域且 `actionArea` 支持覆盖，但 `src/workflowRun.ts` 的 `validateActionArgs` 白名单仍是点击 `text/role`、输入 `text/field`，真实运行会报「点击参数包含未支持字段：area」；即使放行，`normalizeActArgs` 也会重建对象时丢掉 area，导致区域覆盖到不了适配器。处理：点击/输入参数白名单加入 `area`，`normalizeActArgs` 保留 area 数组副本；`validateWorkflow` 继续在运行前校验区域并拒绝非法值。验证：C94-1 先红（点击参数包含未支持字段：area）后绿；变异让 normalize 丢弃 area 后 C94-1 报 AssertionError；全量 Node 190 / Python 104 / build 0。预防（规则化去向：测试用例 + 冒烟检查）：`tests/workflow-run.test.ts` C94-1 锁定点击/输入 area 透传与非法区域拒绝；后续新增动作参数必须同时改白名单、规范化与运行测试；`desktop/main.ts` 冒烟覆盖界面表单与运行接线。
- 编号：D49-1（动作区域运行透传子项）；状态：已完成；剩余：其他动作复杂参数表单、并行执行、真实网页点击/输入
- 规则化去向：`tests/workflow-run.test.ts` C94-1 + `tests/workflow.test.ts` C93-1

2026-12-26｜开发93（流程编排点击/输入动作无识别区域表单且忽略 `args.area`，D49-1 小项）｜开发92 只为 read 暴露了识别区域，click/input 界面仍无区域输入；即使流程 JSON 手写 `args.area`，真实动作适配器也固定使用 `plugin.actArea ?? plugin.area` 而忽略动作级区域。处理：`src/workflow.ts` 抽取 `validArea` 并导出 `actionArea(args,fallback)`（合法区域覆盖、缺省/非法回退）；`desktop/main.ts` 点击/输入适配器选择区域改走 `actionArea`；`desktop/ui.ts` 抽取 `workflowAreaField` 供读取/点击/输入共用，未完成/非法文本保留并由统一校验拦截。验证：C93-1 先红（缺 actionArea 导出）后绿；变异让 actionArea 始终回退后 C93-1 断开；冒烟覆盖点击步骤空初值、非法 `0.3` 提示与后续原流程通过，PASS 20；全量 Node 189 / Python 104 / build 0。预防（规则化去向：测试用例 + 冒烟检查）：`tests/workflow.test.ts` C93-1 锁定覆盖与回退；`desktop/main.ts` 流程编排冒烟锁定点击识别区域表单与非法拦截；剩余其他动作复杂参数表单与并行执行留债。
- 编号：D49-1（点击/输入区域子项）；状态：已完成；剩余：其他动作复杂参数表单、并行执行、真实网页点击/输入
- 规则化去向：`tests/workflow.test.ts` C93-1 + `desktop/main.ts` 流程编排冒烟

2026-12-26｜开发92（流程编排读取步骤无识别区域表单，D49-1 小项）｜示例流程的 read 步骤带 `args.area=[0.2,0.22,0.97,0.74]`，但界面只显示操作与保存变量，无法查看或编辑区域；手工改动区域文本也缺少校验，非法值会被静默忽略并按默认区域读取。处理：`desktop/ui.ts` 为 read 动作增加「识别区域（x1,y1,x2,y2，可选，留空用默认）」输入框，合法 4 个 0–1 数字且 x1<x2、y1<y2 写入数组，留空删除 area，未完成/非法文本保留输入；`src/workflow.ts` 新增 `validateArea`，保存/运行时校验 `args.area` 并统一提示「识别区域需为 x1,y1,x2,y2（0–1，x1<x2，y1<y2）」；冒烟覆盖初始值、非法拦截与修正后离线试运行。验证：C92-1 先红（Missing expected exception）后绿；变异禁用校验后 C92-1 变红；冒烟 PASS 20；全量 Node 188 / Python 104 / build 0。预防（规则化去向：测试用例 + 冒烟检查）：`tests/workflow.test.ts` C92-1 锁定合法/非法区域；`desktop/main.ts` 冒烟锁定界面初始值、非法提示与修正通过；其余动作复杂参数表单与并行执行仍留债。
- 编号：D49-1（read 区域子项）；状态：已完成；剩余：其他动作复杂参数表单、并行执行
- 规则化去向：`tests/workflow.test.ts` C92-1 + `desktop/main.ts` 流程编排冒烟

2026-12-26｜开发91（D44-1 费用估算无缓存/推理分项且口径不清，提交 9b448b4）｜模型调用记录只有输入/输出 Token 与单一估算费用，DeepSeek/Dify 返回的缓存命中 Token、推理 Token 被丢弃，无法判断费用构成，导出与界面也未说明是估算。原因：`tokenUsage` 仅读取 `prompt_tokens`/`completion_tokens`/`total_tokens`；`ModelCallRow`/汇总/CSV 无分项字段；`estimateCallCost` 不区分缓存输入单价。处理：`dify.ts` 解析 `prompt_tokens_details.cached_tokens`/`prompt_cache_hit_tokens` 与 `completion_tokens_details.reasoning_tokens`/`reasoning_tokens`，非法或超限分项忽略；`modelLog.ts` 三处链路记录、旧记录兼容解析、汇总与 CSV 新增 `输入缓存Token`/`输出推理Token`/`计费口径（估算（非账单））`；`estimateCallCost` 支持 `*_CACHED_INPUT_PRICE_PER_MILLION`（未配置回退输入价），推理不重复计费；界面显示缓存/推理分项。验证：C91-1/2/3 先红后绿；变异禁用缓存单价 C91-2 报 `expected 0.00028 actual 0.00032`；冒烟种子缓存 200/推理 50 且汇总与两处文本通过，PASS 20；全量 Node 187 / Python 104 / build 0。预防（规则化去向：测试用例 + 冒烟检查）：`tests/model-usage.test.ts` 锁定分项解析、超限忽略、缓存单价与 CSV 口径；`desktop/main.ts` 冒烟锁定汇总与界面展示；后续新增用量字段须同步解析校验、汇总、CSV 与冒烟。
- 编号：D44-1（费用分项子项）；状态：已完成；剩余：账单对账未做、导出不自动删除
- 规则化去向：`tests/model-usage.test.ts` + `desktop/main.ts` 冒烟模型监控断言

2026-12-26｜开发90（运行日志与实时画面重启后丢失，提交 6c5bd29）｜工作台重启只能从任务历史恢复阶段/步骤/对话/结果，运行日志全文与实时画面仍为内存瞬态（D38-1 留债）。原因：`desktop/ui.ts` 的 `logs`/`frame` 只在渲染进程内存，未持久化；大截图 base64 每次日志变动重写会阻塞且可能超 localStorage 配额。处理：新增 `src/viewSnapshot.ts` 纯序列化/解析，日志与画面分键保存（日志最多 80 条、图片 base64 上限 1,500,000 字符、严格校验 target/结构/候选方向）；`ui.ts` 启动读取保存键并在 `choose()` 后按 target 恢复，`watch([target,logs])`/`watch([target,frame])` 分键写入，切换业务清空并保存新业务初始状态，清空历史清除视图；文案改为「仅留在本机（不上传）」。验证：C90-1/C90-2 先红后绿；Electron 冒烟 `wc.reload()` 后恢复日志与画面/2 标记/候选核对计数，切换记事本清除旧视图，`PASS 20`；变异关闭日志恢复时冒烟失败 `重启日志与画面恢复检查失败 {"step":"restore"}`，恢复后通过；全量 Node 184 / Python 104 / build 0。预防（规则化去向：测试用例 + 冒烟检查）：`tests/view-snapshot.test.ts` 锁定上限/target/坏数据/超限拒绝；`desktop/main.ts` 冒烟锁定保存→reload 恢复→切换业务清除→清空历史清除；后续新增视图字段必须同步更新解析校验与上限。
- 编号：D38-1；状态：已完成（开发90，页面 reload 真实恢复；整进程重启未单独复验）
- 规则化去向：`tests/view-snapshot.test.ts` + `desktop/main.ts` 冒烟恢复检查

2026-12-26｜开发89（15:11 输入回读不一致一次安全停止，未复现，提交 34d202a）｜15:11 第一次真实按键注入失败时流程自然运行，发送 2 条「人工客服」后机器人回复，第三次输入报「输入回读不一致，未发送」安全暂停，未重发。深究：专用浏览器空闲客服页连续 10 次输入「人工客服」→回读→清空均一致（10/10，0 发送），真实 `desktop.py` 的 `bind`/`layout`/`type` 路径走通并清空（回读 `'人工客服'`、清空 `''`，0 发送）；原事件无法复现，未定位确定根因（可能页面/控件瞬时重置或偶发漏字）。处理：保持回读不一致即停在发送前、不自动重试/不重发，错误信息补充「期望 N 字，回读 M 字」；新增 `test_type_readback_success` 与 `test_type_readback_mismatch_stops`（少字/为空），先红后绿并做变异验证。预防（规则化去向：变成自动检查/测试用例）：回读不一致用例锁定发送前停止与字数诊断；真实页面输入探测确认当前路径 10/10 稳定；若再出现，按新错误字数区分漏字（回读少于期望）与控件重置（回读为空）。
- 编号：D36-1；状态：观察保留（原事件未复现）
- 规则化去向：`tests/test_resume.py` 回读不一致用例 + `python/desktop.py` 诊断信息

2026-12-26｜开发88（v1.0.1 标签发布 release 任务失败，提交 d018dc8/4bcd0f5）｜首次标签运行 `51916294056` 的 `test` 通过，但 `release` 任务 `npm.cmd run release -- --no-runtime --skip-smoke` 中 Node 单测 180/181 失败。复现（改名 `dist` 后 `npm.cmd test`）：`C26-5` 校验 `config/release.json` 登记的 `dist/main.mjs` 等文件不存在；根因是 release 任务干净检出未先构建 `dist`，而 `tools/release.ts` 先跑 Node 单测再跑构建。处理：新增 `C26-6` 先红（缺少 `releaseSteps` 导出），导出 `releaseSteps` 并让 `main()` 按「构建 → Node 单测 → Python 单测 → 桌面冒烟」执行；变异把单测调到构建前 `C26-6` 变红后恢复；无 `dist` 下本地 `npm run release -- --no-runtime --skip-smoke` 通过（Node 182 / Python 102）；移动尚未成功发布的 `v1.0.1` 标签重跑，最终运行 `51918205421` 的 test 与 release 均 success。预防（规则化去向：变成自动检查/测试用例）：`C26-6` 锁定发布检查顺序，`C26-5` 继续校验发布登记文件存在；CI release 任务每次真实运行该顺序。

2026-12-26｜开发88（发布说明仍写「当前项目无版本库，未打 tag」，提交 4bcd0f5）｜本地生成 `release/AIspider-1.0.1/RELEASE_NOTE.md` 第 3 行仍为旧文案，与真实 GitHub Release 标签发布矛盾。处理：`C26-2` 新增 `GitHub Release 标签 v1.2.3` 断言先红，`releaseNote` 改为「发布方式：本地生成发布包（未打 tag）或 GitHub Release 标签 v${version}」后转绿；重新生成本地包并移动 `v1.0.1` 标签至 `4bcd0f5` 重跑发布通过。预防（规则化去向：测试用例）：`C26-2` 固定校验版本说明包含版本号、日期、回滚方式、未打 tag 与 GitHub Release 标签文案。

2026-12-26｜开发87（真实发送中止后页面残留草稿，导致 D43-1 首次重跑安全停止，未提交）｜15:11 失败运行在输入框留下草稿「人工客服」，15:21 工作台重跑时被 `输入框非空或内容不合规` 安全停止为 `manual`（`checkpoint.sent=[]`，0 发送），未能进入崩溃续跑验证。处理：只读枚举 UIA `send-textare` 输入框确认草稿，点击输入框 `Ctrl+A`+`Backspace` 清空并回读为空（未点发送），重跑后发送 1 条「人工客服」并完成真实崩溃→重启→核对→继续验证。预防（规则化去向：写进规则与测试用例）：真实发送失败/中止后页面可能残留草稿，重跑前必须只读核对并清空草稿（不得点击发送），不得在草稿非空时启动自动流程；现有 `输入框非空或内容不合规` 守卫与单测已覆盖，真实测试脚本启动流程前先检查输入框值为空。

2026-12-26｜开发86（cmd 中文日志仍乱码，开发56 UTF-8 透传未适配控制台代码页，未提交）｜用户在默认代码页 936 的 cmd 启动新版工作台并运行采集，日志显示「INFO 鍟海绣...cookie ... 锛岀暥...」乱码且不报错；原因：Python 日志以 UTF-8 输出，`forwardStderr` 解码为字符串后 `process.stderr.write` 再按 UTF-8 写控制台，cmd 按 GBK 解码。处理：`src/worker.ts` 启动 worker 前用 `chcp` 读取控制台代码页（936→`cp936`、65001/未知→UTF-8）并通过 `AISPIDER_STDERR_ENCODING` 传给 Python，`forwardStderr` 改为原始字节透传；`python/worker.py` 按该编码重配 `sys.stderr`（协议 stdout 保持 UTF-8，配置与主循环拆分便于单测）。真实复看：用户确认 cmd 中文日志正常；真实控制台 `--control` 复验 `p` 暂停→`p` 继续→`m` 人工接管、0 发送、`EXIT=1`；首次注入脚本 `GetStdHandle` 无效导致按键未注入时流程自然发送 2 条「人工客服」后第三次输入回读不一致安全暂停未发送，未重发。预防（规则化去向：写进规则与测试用例）：Windows 控制台输出必须按控制台代码页编码，不得假定 UTF-8；跨进程 stderr 透传保持原始字节不重编码；`forwardStderr` 原始字节透传、代码页映射、worker 流重配均有单测覆盖；真实交互复验的按键注入用 `AttachConsole` + `CONIN$` 句柄并先验证暂停生效再继续。

2026-12-26｜开发85（真实转接复验：小通问候被判人工 + 发送回读在旧行整段滚出时超时，未提交）｜真实运行 `auto --calibrated --send --flow --goal=转人工咨询网点电话`：① 新会话只有小通问候「嗨~我是小通，很高兴为您服务，请问有什么可以帮您」，`classifyAgent` 先匹配 `HUMAN_CONNECTED` 的「很高兴为您服务」再匹配 `BOT` 的「小通/亲亲」，把机器人问候判成 `human`，流程误以为已接入人工、跳过「人工客服」直接发送咨询；② 发送后旧问候滚出可视区、新我方气泡与机器人回复出现，`sentBaseline` 依赖的 `alignHistory` 在旧行全部滚出（无重叠）时返回 null，发送回读 15 秒超时，流程安全暂停 manual（页面确认仅 1 条我方咨询，未重复发送）。处理：`classifyAgent` 调整顺序为验证码/离线/显式人工（人工客服接入、客服代表、工号、我是人工等）→待转接→机器人标记（小通/亲亲等）→通用人工问候（含很高兴为您服务），显式人工含「亲亲」仍判 human；`sentBaseline` 在 `alignHistory` 失败且新旧可见行完全无重叠时允许按全新基线核对，有任一旧行重叠仍不确认，`sameHistory` 不放宽。真实复验：重跑日志「已发送：人工客服」×3 →「亲，正在为您转接人工，请稍等~」→「会话被客服代表浩宇接起」→「已发送：你好，我想查询网点的联系电话」→ 人工回复 →「流程结束：done（转人工请求 3 次，已确认接入）」，无重复发送。预防（规则化去向：加进测试用例）：小通问候判 bot、显式人工含机器人词判 human、整段滚出回读确认、重叠未对齐不误确认、sameHistory 整段替换仍 false。

2026-12-26｜开发84（OCR 自适应结果含页面文字与菜单项，未提交）｜开发83 真实复验发现自适应 OCR 11 条结果包含右上角「设置及其他」（`col=0.9693` 被判为 `self`）和菜单建议项（热点/查件等）；流程 OCR 模式未传 `excludeSuggestions`/`dialogueOnly`，且仅靠 Text 父级收集消息框，纯 OCR 页面（无 UIA Text）会返回空。处理：`python/desktop.py` 自适应 `ocr` 在 `dialogueOnly` 下追加从可见 UIA `Group`（class `message`/`message question-btn`）收集消息区域；自适应找不到任何消息区域时回落为「排除菜单建议后的全部结果」，旧版无 `adaptive` 仍返回空；`readText` 与引擎自适应 OCR 传 `excludeSuggestions:true,dialogueOnly:true`。真实复验：带过滤自适应 OCR 仅 1 条欢迎气泡 `col=0.2124`，无「设置及其他」与菜单项。预防（规则化去向：加进测试用例）：消息 Group 回落、无区域回落、菜单+消息框混合过滤、TS 过滤参数断言；真实 OCR 复验固定检查不含「设置及其他」与菜单项。

2026-12-26｜开发83（开发82 遗留：列内坐标仍用旧窗口阈值，且 OCR/视觉路径未接入自适应几何，未提交）｜开发82 让 `messages`/`checkLayout` 优先用 `col`，但方向阈值仍用旧窗口值（< .48 客服、> .69 我方），而气泡提示按列内 ≤ .45 客服、≥ .55 我方：我方气泡 `col` 在 [.55,.69) 会被静默判为 `unknown`，[.45,.48) 会被判为 `agent` 且与气泡提示不一致；同时 `ocr` 动作与 `readText`/引擎回落 OCR 仍按旧固定区域识别，结果无 `col`，列偏移时方向失效，视觉模型结果也按旧区域映射。处理：新增只读 `layout` 动作返回锚点几何；`ocr` 带 `adaptive` 时用自适应历史区域识别并附加 `col`（保留 `excludeSuggestions`/`dialogueOnly` 过滤）；`readText` 与引擎 OCR 先取 `layout`、按历史区域调 OCR/裁图并映射坐标附加 `col`，无效布局停止；`messages`/`checkLayout`/`readChecked` 统一阈值（有 `col` 用 ≤ .45 / ≥ .55，无 `col` 保持旧阈值）。真实复验：`layout` 列 `[0.277,0.966]`、历史 `[0.277,0.104,0.966,0.74]`；自适应 OCR 11 条带 `col` 含欢迎气泡 `col=0.2124`，`dialogueOnly` 仅 1 条欢迎气泡。预防（规则化去向：加进测试用例）：列内坐标与气泡提示共用 .45/.55 阈值并有边界用例（col .45/.55/.5）；OCR/视觉路径新增 `layout`→`ocr`/`crop` 顺序与无效布局停止用例。

2026-12-26｜开发82（固定窗口比例在真实窗口 1938×1048 下漏掉顶部欢迎气泡，未提交）｜旧历史读取区域 `[.2,.22,.97,.74]` 与气泡方向阈值按窗口比例硬编码；真实窗口变为 1938×1048 后，顶部可见欢迎气泡（y 约 0.13–0.18）被 `.22` 裁掉，旧固定区域 `scan` 只返回 13 条菜单项且无气泡、`messages` 无法识别最新客服消息；浏览器缩放变化时列位置偏移也会使固定阈值失效。处理：新增锚点自适应布局（`adaptive_geometry`/`column_x`）：由页面 `Document` 顶边、输入框 `Edit` 与 `发送` 按钮矩形推导列范围、历史区域与操作区域；自适应 `scan` 整窗扫描后按自适应历史区域过滤并为每项附加列内坐标 `col`，气泡方向按列内中心判定（客服 ≤ .45、我方 class=message 且 ≥ .55）；TS `messages`/`checkLayout` 优先用 `col` 回退 `x`；`scan/type/click/find` 透传 `adaptive:true`；缺锚点报「页面布局或缩放不一致，已停止」。真实复验：自适应 `scan` 14 条含欢迎气泡 `hint=客服 col=0.215`，缩放放大后仍 14 条含气泡 `col=0.2479`，`find` 唯一找到输入框与发送按钮。预防（规则化去向：写进规则与验证记录）：中通客服页的读取/操作区域与方向判定一律用锚点自适应坐标（`adaptive:true`），不再新增窗口比例常量；真实复验须覆盖窗口尺寸与缩放变化。

2026-12-26｜开发81（真实守卫复验脚本注入时机错误，导致误判鼠标守卫「未拦截」并实际点击输入框，未提交）｜首次 `run_all.py` 把光标移动/`Esc` 注入放在线程中、0.15 秒后触发，但 `call()` 内的 `bring()` 已耗时约 0.23 秒：光标移动发生在 `glide` 记录起点之前，被当成新起点，移动守卫未触发且流程继续执行了一次真实 `mouse.click`（点中输入框，无输入、无发送、扫描前后一致）；`Esc` 在 `driver.run` 入口前按下则被 `guard()` 抢先报「按键中断」，未验证到 `check_cursor` 的「按键中断，停止移动」。处理：改为先 `bring()`，注入线程轮询 `GetCursorPos()` 等光标真正开始移动（`glide` 启动）后再移动光标或按 `Esc`，重跑得到「鼠标已被接管或移动受限，停止操作」与「按键中断，停止移动」，结束扫描与基线一致。预防（规则化去向：写进规则与验证记录）：真实键鼠守卫复验必须先完成聚焦再启动注入线程，并以光标开始移动作为 `glide` 已启动的信号，不得按固定延时注入；区分 `guard()` 的「按键中断」与 `check_cursor` 的「按键中断，停止移动」两类文案。

2026-12-25｜开发80（修复开发79 两缺陷：只读 `scan` 放宽前台检查；`control.detach()` 解除 stdin 监听与 raw mode，未提交）｜真实控制台复验 `--control`：`控制已启用` 后立即按 `p`，日志出现 `已暂停…` 且位于流程结束之前（发送前暂停、0 条发送）；按 `s` 后 `流程结束：manual · 用户已停止自动发送`、`EXIT=1`、进程 1 秒内退出；`.\stop.cmd` 清理 8 进程并复查 PIDS []。先红 Node 1 条 + Python 3 条错误，变异两项均变红，全量 Node 168 / Python 85 / build 0 / smoke PASS 19。根因同开发79（`scan` 也强制前台、stdin 监听未 detach）。预防（规则化去向：写进规则与测试用例）：只读动作可放宽前台但写动作必须保持前台守卫，任何 stdin 监听必须在流程结束的 finally 中 detach，并以单元测试 + 真实控制台日志顺序双重验证；后续新增只读动作接入时沿用 `guard(foreground=False)` 并在测试中同时验证对应写动作仍被前台拦截。

2026-12-25｜开发79（真实终端 `--control` 按 p 被前台窗口守卫抢停，且流程结束后 stdin 监听未解除导致进程不退出，未提交）｜真实控制台运行 `--control` 流程：发送 1 条咨询后切到终端按 p，日志先报「异常安全暂停（页面变化）：前台窗口改变，已停止」并结束流程，随后才打印「已暂停」；按 s 后进程 45 秒未退出、无 `EXIT` 文件。原因：① 流程每次只读 `scan` 都调用 `guard()` 强制要求中通窗口在前台，用户切到终端按键时下一次轮询先触发守卫；② `control.attach` 注册的 stdin `data` 监听与 raw mode 未在流程结束后解除，Node 事件循环被 stdin 挂住。处理：本轮按范围只记录不改代码、不放宽守卫；拟在开发80 修复：只读 `scan` 放宽前台检查但保留标题/进程/矩形/域名与键鼠中断检查，发送/点击/输入/滚动仍强制前台；`runBusiness` 在 finally 调用 `control.detach()`（移除监听、恢复 raw mode、pause），补先红单测并做真实复验。预防（规则化去向：写进规则与测试用例）：真实交互控制的按键窗口必须被守卫显式允许（只读动作可后台读取，写动作强制前台）；任何 attach 到 stdin 的交互监听必须在流程结束的 finally 中 detach，并加「结束后可退出」测试；真实复核必须检查按键前后日志顺序，不只检查关键字是否存在。

2026-12-25｜开发78（布局守卫把转接过渡瞬态裁切当作持续布局异常直接停止，未提交）｜开发75 真实转接过渡期间气泡瞬时被裁切，`checkLayout` 立即抛错导致流程安全停止（页面稳定后人工已接入）。原因：布局守卫单帧判定，未区分动画/滚动中的瞬态 `clipped` 与持续截断或方向提示冲突。处理：新增 `readChecked`，仅当存在 `clipped` 且无 `hint` 与位置阈值冲突时最多重试 3 次、间隔 400ms；持续截断与方向冲突仍立即停止；补瞬态恢复/持续截断/方向冲突三条先红用例并做两次变异验证；真实转接过渡未二次复验。预防（规则化去向：写进规则与测试用例）：真实页面动态过渡触发 `clipped` 时先只读核对稳定态再继续；放宽守卫仅允许对 `clipped` 做有界重试，方向冲突与重试上限后持续截断必须仍停止，新增守卫改动须带瞬态与持续两类用例。

2026-12-25｜开发77（冒烟中断残留 localStorage 业务选择，且外部焦点辅助窗口在 Explorer 桌面焦点下无法获得前台，未提交）｜`npm.cmd run desktop:smoke` 在 `external focus` 失败后，下一次冒烟导航断言失败（`默认业务不是中通客服或导航提示/独立检测按钮缺失 false`）；清理残留后外部焦点临时窗口连续报 `外部窗口未获得前台`（`SetForegroundWindow` 被拒、`AttachThreadInput` 参数错误）。原因：冒烟与真实工作台共用 `%APPDATA%\Electron` 的 localStorage，失败中断时把非中通业务选择持久化；外部焦点辅助脚本直接 `set_focus`，未处理前台输入线程附加且桌面焦点为 Explorer 时受限。处理：冒烟启动时把 Electron `userData` 隔离到 `%TEMP%\aispider-smoke-userdata` 并每次清空；辅助脚本在 `set_focus` 前按需附加前台输入线程并在 finally 分离；清理真实 Local Storage 后冒烟 `PASS 19` 退出 0。预防（规则化去向：变成自动检查与规则）：冒烟固定使用独立临时 `userData`，不再读写真实工作台本地存储；真实桌面焦点变化下若 `external focus` 仍失败，先确认辅助窗口是否真正获得前台再重跑。

2026-12-25｜开发75（真实中通初始业务菜单含「热点」导致首次发送回读超时，页面实际已发送，未提交）｜真实人工时段首次运行 `zhongtong auto --calibrated --send --flow --goal=转人工咨询网点电话`，日志报 `manual · 等待结果超时，停止且不重复操作`、`sent=[]`；只读 `read` 确认我方「人工客服」已发出且机器人已回复。根因：初始业务菜单中「热点」未在 `MENU_LINE` 白名单，开场历史 `current=[agent 热点]`；发送后页面整页重置为对话，`alignHistory` 拒绝 `kept=0`，`sentBaseline` 无法对齐。处理：`MENU_LINE` 增加 `热点`，补先红用例（真实菜单 + 页面重置 + 人工闭环）并做移除变异验证；修复后真实复验首次发送回读成功。预防（规则化去向：写进规则与测试用例）：初始页面/快速回复菜单出现新文案时先只读采样并补 `MENU_LINE` 与先红用例；发送回读超时后先只读核对页面再决定是否继续，禁止盲目重发。

2026-12-25｜开发75（真实转接过渡期间气泡瞬态裁切触发布局守卫安全停止，未提交）｜修复后真实运行发送 3 次「人工客服」并收到「亲，正在为您转接人工，请稍等~」，等待人工接入期间报 `页面布局或缩放与校准不一致，已停止`；随后只读探测确认人工客服已接入、页面无截断行。原因：转接过渡期间动态滚动/气泡动画使 `bubble()` 瞬时判定超出校准区域。处理：按守卫设计安全停止、未重发未放宽，人工接入后由新运行识别历史人工完成咨询闭环。预防（规则化去向：写进规则与欠债表）：真实页面动态过渡触发布局守卫时先只读核对稳定态再继续；瞬态裁切重试/自适应列入 D33-1 已知局限，不擅自放宽守卫。

2026-12-25｜开发74（CI 首次运行 Node 测试失败：测试依赖未构建的 `dist/main.mjs`，未提交）｜GitHub Actions 工作流先跑 `npm.cmd test` 再 `npm.cmd run build`，`C26-5` 检查发布配置登记文件 `dist/main.mjs` 存在时失败（本地因已有构建产物未暴露）。处理：把 `Build desktop` 调整到 `Node tests` 之前，第二次远端运行 `51628220472` 通过。预防（规则化去向：变成自动检查）：CI 任务顺序固定为构建 → 测试，任何依赖构建产物的测试须在构建之后执行。

2026-12-25｜开发73（登录态快照改加密后旧测试直接 `json.loads` 文件失效，未提交）｜`test_login_state.py` 原通过 `json.loads(state.read_text())` 断言明文载荷，快照改为 DPAPI 信封后该读取方式无法得到 cookie；真实本机快照也是旧明文格式。处理：模块导出 `read_login_snapshot(path)` 统一解密读取，测试改用它；加载旧明文成功后原子重写为加密信封，失败保留原文件并记日志不中断恢复。预防（规则化去向：写进规则）：修改落盘文件格式时同步提供读取/迁移入口，测试只通过该入口读载荷，并补旧格式自动迁移与篡改密文失败用例。

2026-12-25｜开发72（工作台界面导入任务存储运行时导致浏览器构建失败，未提交）｜`desktop/ui.ts` 需要读取任务历史做启动恢复，直接从 `src/taskStore.ts` 导入 `latestMonitor` 后 `npm.cmd run build` 报 `Could not resolve "node:fs"/"node:os"/"node:path"`，因为该模块顶层依赖 Node 内置模块而界面由浏览器打包。处理：把纯函数拆到 `src/monitorSnapshot.ts`，只用 `import type` 引用类型，界面从新模块导入，`taskStore.ts` 只保留 Node 侧存储逻辑。预防（规则化去向：写进规则）：任何会被 `desktop/ui.ts` 导入的模块不得在运行时导入 `node:*` 或 Node 专用依赖，纯计算逻辑单独放浏览器安全模块并保留先红单测。

2026-12-25｜开发72（冒烟 innerText 断言把相邻节点文本直接拼接导致误报，未提交）｜监控行由 `<small>当前状态</small><div>流程完成 · 判断结束</div>` 组成，`innerText` 实际为「当前状态\n流程完成 · 判断结束」；冒烟断言写 `includes('当前状态流程完成 · 判断结束')` 导致恢复检查误判失败。处理：断言改为分别匹配值文本（如 `流程完成 · 判断结束`、`主动咨询 → 等待回复 → 判断结束`、`完成 · 已恢复结果`）。预防（规则化去向：写进规则）：冒烟对 `innerText` 的断言不跨标签拼接，标签与值分别匹配或限定在独立区块内匹配。

2026-12-25｜开发71（清空历史后历史详情与核对勾选框消失导致侧栏控件数量变化，未提交）｜新增「清空历史」后，历史区由「选中详情 + 我已核对勾选框」变为「暂无历史任务」，侧栏按钮数由 8 变为 7、输入框由 5 变为 4；若冒烟在清空后继续按旧数量断言会误报。处理：把 `task history clear` 检查放在依赖历史选中态的检查（历史异常详情、模型清空、异常人工接管）之后，并在清空后按新状态断言按钮 7 / 输入 4；既有检查按历史存在状态更新为 8 / 5。预防（规则化去向：写进规则）：新增会改变侧栏控件数量的操作（清空/切换业务/折叠区块）时，冒烟按界面状态分别断言数量，并把状态变更类检查放在依赖旧状态的检查之后。

2026-12-25｜开发70（布局守卫错误在自动流程内被安全暂停捕获，测试误期望抛出，未提交）｜新增 D33-1 用例时先按 `assert.rejects(runFlowTarget(...))` 编写，实现后运行报 `Missing expected rejection`：自动流程把历史读取抛错统一转为安全暂停结果（`status='manual'`、`reason` 为错误原文、`issue` 按文案分类为「页面变化」、`sent=[]`），只有 CLI `read` 直接抛错。处理：用例改为断言流程返回 `manual` + `reason` 匹配布局提示 + `issue='页面变化'` + 未发送，CLI `read` 仍断言抛出；定向 37 pass。预防（规则化去向：写进规则）：为自动流程新增拦截/守卫错误时，单测按流程真实行为断言 `manual`/`reason`/`issue`/`sent`，不假设错误会抛出；仅 CLI 或引擎层直接调用才断言抛出。

2026-12-25｜开发69（真实工作台验证脚本在页面 DOM 生成前执行导致 `document.body` 为空，未提交）｜首次运行 `%TEMP%\aispider-d44-verify.mjs` 时 CDP 已连上页面 target，但首个 `Runtime.evaluate` 在 `document.body.innerText` 处抛错（页面仍在加载），脚本无输出退出；另首次收尾 `await call('Browser.close')` 因连接先关闭导致 Promise 永不返回。处理：轮询条件改为 `document.body` 存在且含目标文本后再断言，收尾改为发送 `Browser.close` 后等待退出并强杀兜底；重跑真实工作台验证全部通过。预防（规则化去向：写进规则）：真实 UI 验证脚本连上 CDP 后不得立即访问 `document.body`，先轮询 body 与关键文本就绪；关闭应用用发送 `Browser.close` 后等待退出，不等待关闭响应。

2026-12-25｜开发69（导出 CSV 默认文件名使用 UTC 时间戳，与本地时间不一致，未提交）｜真实验证时本地 2026-12-25 00:21 导出的文件名为 `model-calls-20261224162103.csv`，日期显示为前一天，用户易误判导出时间。处理：`exportModelCalls` 默认文件名改用本地时间 `model-calls-YYYYMMDD-HHmmss.csv`，单测与回归重跑通过。预防（规则化去向：写进规则）：面向用户展示或生成的文件名时间统一用本地时间，不直接用 `toISOString()` 切片。

2026-12-25｜开发68（真实中通开场快速回复菜单加载被误判为对话改变，首次发送中止，未提交）｜真实转人工验证进入客服后日志「已进入中通客服，输入控件已就绪」，随即报「对话已改变，未输入」，历史行含「查件/费用/寄件/会员/查询网点电话/1–4」等菜单。处理：扩展 `MENU_LINE` 并在流程 `read()` 统一过滤菜单行，补先红用例模拟菜单在开场后加载；修复后真实发送「人工客服」成功回读。预防（规则化去向：写进规则与测试用例）：流程历史比较只使用真实对话行，快速回复菜单须加入 `MENU_LINE` 过滤并保留先红用例；真实页面新增菜单文案时先补规则与用例再复验。

2026-12-25｜开发68（未知菜单行与机器人非人工时间提示导致发送回读超时、存在夜间重复请求风险，未提交）｜真实发送「人工客服」后 18 秒报「等待结果超时，停止且不重复操作」，历史含未知菜单「不送货上门/网点态度差/快递丢失」及「很抱歉，现在是非人工时间…（人工服务时间：8:30-21:00）」；若继续按机器人分支会重复请求人工最多 3 次。处理：补齐菜单行过滤；`safety.ts` 新增 `offline` 分类，`flow.ts` 收到非人工时间提示立即停止不重发；补先红用例与变异验证；真实复验发送 1 次后以「当前非人工服务时间…」停止。预防（规则化去向：写进规则与测试用例）：真实流程出现新装饰文案先补过滤并验证不误判；转人工遇到非人工服务时间必须停止不重发，夜间复验前先确认人工服务时段。

2026-12-25｜开发68（真实转人工人工回复闭环受人工服务时段限制，未提交）｜00:13 真实运行收到「非人工时间（人工服务时间：8:30-21:00）」提示，按设计停止；未伪造人工接入或咨询回复。处理：D36-1 人工回复闭环待 8:30–21:00 复验；已完成转人工发送、非人工时间识别与不重发真实验证。预防（规则化去向：写进规则）：真实人工闭环验证安排在人工服务时段，时段外只验证安全停止路径并记录外部限制。

2026-12-24｜开发67（强杀 Electron 导致 localStorage 未落盘，跨重启恢复验证误判，未提交）｜首次跨重启验证时，第一次启动写入配置后立即用 `taskkill /T /F` 结束，第二次启动读取不到配置并回退默认，同时 `watch` 又把默认值写回存储。处理：改用 CDP `Browser.close` 优雅关闭并等待进程退出后重跑，重启恢复六项配置一致。预防（规则化去向：写进规则）：持久化验收必须优雅关闭应用并等待退出，不得用强杀作为关闭方式；后续验证 localStorage/文件落盘统一按此执行。

2026-12-24｜开发67（`npm.cmd test` 默认高并发下 `tests/target.test.ts` 文件级反序列化失败，未提交）｜新增测试后 `npm.cmd test` 两次出现 `not ok 14 - tests\\target.test.ts`，错误 `Unable to deserialize cloned data due to invalid or unsupported version`；单跑 `tests/target.test.ts` 25/25、与新增测试成对 29/29 均通过，`--test-concurrency=4` 全量 155/155 通过。处理：`package.json` 的 `test` 脚本改为 `node --test --test-concurrency=4 tests/*.test.ts`，重跑 155/155。预防（规则化去向：写进规则）：`npm test` 固定并发 4，后续新增测试不得移除该参数；若再出现文件级反序列化失败先降低并发复现确认。

2026-12-24｜开发66（浏览器聚焦验证不能以窗口标题作为页面是否加载完成的依据，未提交）｜真实 Edge 临时配置首次启动时，`engine.locate` 已按地址栏 `example.com` 匹配并返回成功（attempts=3），但前台窗口标题显示为 `无标题 - 用户配置 1 - Microsoft Edge`，页面标题尚未加载完成。处理：以 `worker focus` 返回值、地址栏 host 匹配与前台窗口句柄为准，不把窗口标题当作加载完成证据；结论按 `FOCUS_OK` 与前台为 Edge 记录。预防（规则化去向：写进规则）：浏览器窗口聚焦验证以地址栏 host 与 `focus` 返回值为准，不以窗口标题文字判定页面状态；涉及标题的断言必须先等待页面标题稳定。

2026-12-24｜开发65（真实 DeepSeek 临时验证入口导入方式错误导致 esbuild 失败并遗留 Electron 错误对话框，未提交）｜首次运行临时验证脚本时，esbuild 报 `Could not resolve "file:///c:/.../src/dify.ts"`，随后 Electron 以错误对话框进程（PID 15632）停留。原因：临时 TS 入口用 `file:///` URL 导入仓库源码，esbuild 按文件路径解析失败；构建失败后脚本仍继续启动 Electron。处理：停止命令、结束 PID 15632，把导入改为 Windows 绝对路径 `c:/.../src/dify.ts`，构建成功后再启动 Electron，重跑得到 `DEEPSEEK_OUT "OK" MS 921`。预防（规则化去向：写进规则）：临时验证脚本导入仓库 TS 用 Windows 绝对路径而非 `file:///` URL；启动 Electron 前必须确认打包命令退出码为 0，失败即停止不启动。

2026-12-24｜开发64（验证脚本先设识别策略再选业务导致 UIA 用例实际跑成 auto，未提交）｜首次运行记事本 UIA 正文验证脚本时，期望的 `启动只读流程 · notepad · uia` 实际日志为 `auto`；原因是脚本先设置侧栏识别策略再切换业务，而 `desktop/ui.ts` 的 `choose()` 会把 `strategy.value` 重置为 `auto`。处理：调整脚本顺序为先选业务再设 `uia` 并重跑，确认日志为 `notepad · uia`、`真实读取完成 · UIA · 0 条`。预防（规则化去向：写进规则）：真实流程验收脚本切换业务后必须重新设置识别策略，并以启动日志中的业务与策略字段核对实际值，不凭脚本赋值假定生效。

2026-12-23｜开发62（发布包整目录重命名偶发 EPERM，未提交）｜重跑完整运行时发布包时，`tools/release.ts` 先复制 `.venv` 与 Electron 到临时目录再整目录重命名，首次报 `Error: EPERM: operation not permitted, rename ...AIspider-1.0.0.tmp-19528-1798029812637 -> ...AIspider-1.0.0` 退出 1，临时目录已由 catch 自动清理；未定位到具体占用进程（疑似杀软/索引对大量新复制文件短暂占用），随即重试一次即退出 0 并生成 668.5 MB 完整包。预防（规则化去向：写进规则）：WORK.md 项目约束补充“Windows 下发布包整目录重命名遇到 EPERM 先重试一次并确认 `release/` 无占用；若再次出现，改为在 release.ts 内做带退避的重试并补先红测试”。

2026-12-23｜开发61（记事本修改后标题加星号触发窗口标题守卫，输入中断，未提交）｜记事本操作模式真实端到端首跑在输入步骤报 `固定操作 input-1 失败：窗口标题改变，已停止`：Win11 记事本内容一修改，窗口标题变为 `*文件名 - 记事本`，`python/desktop.py` 的 `guard` 原要求标题与绑定时完全一致，输入第一个字符后即触发守卫停止。处理：绑定目标支持可选 `dirtyMark`，记事本插件绑定传 `dirtyMark:true`；`DesktopDriver` 记录该标记，`guard` 仅对声明目标允许标题增加单个前导 `*`，其他标题变化与未声明目标仍立即停止；新增 `tests/test_guard.py` C61-1..3，插件测试锁定记事本 `dirtyMark:true`，先红后绿；修复后真实 7 步流程完成（输入 30 字、状态栏列号 1→31、点击 Edit 控件），并验证输入框非空与点击目标缺失两条真实拒绝路径。预防（规则化去向：写进规则 + 加进测试用例）：WORK.md 项目约束补充“任何因内容修改自动改标题的窗口只能显式声明 `dirtyMark` 放开单个前导 `*`，不得全局放宽标题比较”；`tests/test_guard.py` 与 `tests/plugin.test.ts` 永久锁定，改守卫或记事本绑定必须重跑。

2026-12-23｜开发60（流程真实操作误用对话区导致中通底部输入/发送控件找不到，未提交）｜中通真实流程验证前发现：`desktop/main.ts` 的 workflowRun 操作步骤统一使用插件 `area`（中通对话区 `[.2,.22,.97,.74]`），而输入框与「发送」按钮位于底部 `[.2,.74,.98,1]`，按对话区查找必然找不到输入/发送控件。处理：插件 `Business` 增加可选 `actArea`，中通声明 `[.2,.74,.98,1]`，workflowRun 操作改用 `plugin.actArea ?? plugin.area`，读取仍用对话区，`registry.list()` 解构剥离 `actArea` 不暴露给界面；`tests/plugin.test.ts` C24-1 锁定 `actArea` 与列表不含该字段，变异改坏时 3 pass / 1 fail 后恢复通过；随后单次授权真实中通流程成功输入并点击发送。预防（规则化去向：写进规则 + 加进测试用例）：WORK.md 项目约束补充“流程读取用对话区、点击/输入用插件动作区 actArea，不得用对话区操作底部控件”；C24-1 永久锁定中通动作区与列表脱敏，改插件配置或操作区必须重跑。

2026-12-23｜开发58（真实启动工作台后所有 IPC 报 `来源无效`，未提交）｜用 `electron dist/main.mjs --remote-debugging-port=9333` 启动真实工作台验收时，页面可加载但 `status`/`workflowSave` 等全部 IPC 被拒：`Error: 来源无效`。原因：`import.meta.url` 拼出的 `page` 为 `file:///c:/...`（小写盘符），Chromium 的 `wc.getURL()` 为 `file:///C:/...`（大写盘符），`desktop/main.ts` 原严格字符串比较在 Windows 误判；冒烟走相对路径解析结果一致所以未暴露。处理：新增 `isPage(url)` 在 Windows 上大小写不敏感比较页面 URL，仍校验 `event.sender===wc` 与 `event.senderFrame===wc.mainFrame`；真实只读验收重跑通过，`npm.cmd run build` 与 `desktop:smoke` 全过。预防（规则化去向：写进规则）：WORK.md 项目约束追加“Windows 本地 file URL 来源校验统一大小写不敏感比较”，后续改页面校验必须保留该归一化。

2026-12-23｜开发58（流程只读运行需先切至目标窗口，未提交）｜只读记事本验收时直接点真实运行会报 `固定操作 r1 失败：前台窗口不是记事本`：真实运行启动瞬间工作台仍在前台，而 `notepad.bind` 要求目标窗口处于前台。处理：`desktop/ui.ts` 的 `runRealWorkflow` 参考已有采集倒计时，按目标配置的 `countdown` 秒数逐秒提示“秒后真实运行 · 请切至目标窗口”，倒计时期间占位运行中、可被停止取消，结束后再发 `workflowRun`；真实记事本 5 秒切窗后绑定成功。预防（规则化去向：写进规则）：凡真实运行会绑定前台窗口的入口，启动前必须保留切窗倒计时与可取消状态，不得从工作台前台直接绑定目标。

2026-12-22｜开发57（启动默认业务为记事本导致不跳浏览器，未提交）｜用户点开始采集后报 `Error: 前台窗口标题不匹配` 且“没有跳转浏览器”，同时 cmd 错误文本仍为乱码。原因：`desktop/ui.ts` 启动时 `choose(list[0].id)` 选中 `desktop/apps.ts` 首项“Windows 记事本”；点“开始采集”倒计时 5 秒后按记事本目标 `bind` 校验前台标题（栈 `dist/main.mjs:1389`），前台仍是工作台/其他窗口故失败；记事本业务按设计不打开浏览器。乱码说明运行中的 Electron 仍是旧进程，未加载开发56对 worker stderr 的 UTF-8 转发修复。处理：默认优先选中 `zhongtong`，无则回退首项；冒烟导航前先断言默认值为 `zhongtong`（先红后绿），`npm.cmd run build` 与 `npm.cmd run desktop:smoke` 通过。预防（规则化去向：加进测试用例）：桌面冒烟永久锁定默认业务为中通客服，避免改业务列表顺序后回归成首项记事本。

2026-12-22｜开发56（cmd 中 Python 日志乱码，未提交）｜用户反馈 cmd 里登录状态日志显示为“鐧诲綍鐘舵€佹仮澶嶏細…”。原因：`src/worker.ts` 以 `python.exe -X utf8 -u python/worker.py` 启动执行器，但 `stdio` 将 stderr 直接 `inherit` 给父控制台，UTF-8 字节进入代码页 936 的 cmd 后被按 GBK 解码。处理：stderr 改为 `pipe`，新增 `forwardStderr` 以 UTF-8 解码后写入 `process.stderr`（Node 在 Windows 终端走控制台 Unicode 写入），日志内容与 JSON Lines 协议不变；新增 `tests/protocol.test.ts` 中文透传用例并先红后绿。预防（规则化去向：加进测试用例）：协议测试锁定 UTF-8 中文 stderr 经 `forwardStderr` 必须原样还原，后续调整 worker 的 stdio 或编码不得退回直接 inherit UTF-8 到 cmd。

2026-12-22｜开发55（README 演示截图、本地草稿隔离与 v1.0.0 公开推送，版本节点 `v1.0.0`）｜公开准备中发现三个风险：`.gitignore` 原有 `*.png` 会挡掉 README 截图、`local-notes.md` 是个人材料不应入库、项目尚无 Git 仓库/标签/远程；同时 Windows 125% 缩放下 ImageGrab/PrintWindow 截 Electron 窗口会裁掉右侧面板，且 Electron 调试端口在沙箱内启动会因用户数据目录写入/本地回环被拒而立即退出。处理：`.gitignore` 增加 `!docs/screenshots/*.png` 白名单并忽略 `local-notes.md`、`dist/`、`.screenshots/`、`.trae-html-share-packages/`；工作台在沙箱外带 `--remote-debugging-port=9222` 启动，经 CDP 执行只读「开始采集」后用 `Page.captureScreenshot` 按渲染尺寸截图；真实对话通过专用浏览器 CDP 对 `kf.zto.com` 页面截图并人工核对无敏感信息；初始化 `main`、提交、打 `v1.0.0` 并推送公开仓库 `fjw020205/AIspider`，补充 `gh release v1.0.0`。预防（规则化去向：写进规则 + 加进文档检查）：公众仓库提交前必须 `git status --short` 人工复核并运行 `git check-ignore` 抽查个人稿/密钥/环境目录；README 及 docs 中新增图片统一放 `docs/screenshots/` 并走 `.gitignore` 白名单；涉及截图的任务优先使用渲染进程/页面 CDP 截图而非屏幕裁剪；`ops:check` 提交后保持 `PASS 7 / SKIP 0`。

2026-12-22｜开发54（stop 未关闭专用浏览器窗口，无 Git 节点）｜用户执行 `.\stop.cmd` 后专用浏览器窗口仍在。原因：旧脚本默认 `-IncludeBrowser` 关闭，默认分支明确保留专用浏览器；同时浏览器匹配只取主进程，强制关闭未覆盖同配置目录子进程。处理：`tools/stop.ps1` 改为默认关闭专用浏览器（`$closeBrowser = $IncludeBrowser -or -not $KeepBrowser`），按配置目录匹配全部 msedge/chrome 进程，主进程先 `CloseMainWindow` 等待 3 秒，再对全部残留进程强制关闭并复查；新增 `-KeepBrowser` 保留开关，旧 `-IncludeBrowser` 兼容；同步 `tools/start.ps1` 提示与 `README.md`。实测存在 8 个专用浏览器进程时执行 `.\stop.cmd` 输出“已关闭…专用浏览器 8 个进程”，复查“专用浏览器进程已清空”。预防（规则化去向：写进规则/文档 + 现场实测）：README 与 start 提示写明默认关闭专用浏览器及 `-KeepBrowser`；后续改启停脚本需按配置目录复查进程残留。

2026-12-22｜开发53（登录等待期间前台切换导致采集中断，无 Git 节点）｜用户复测日志在恢复旧登录快照后立即报 `Error: 前台窗口改变，已停止`，调用栈为 `until → waitReady → enter → readFrame`，随后仍需重新登录。原因：首页等待扫码登录阶段 `waitReady` 未处理“前台窗口改变/窗口位置大小改变/窗口进程或线程改变”，只要前台短暂切走（例如用户点击工作台/其他窗口或窗口状态变化）就抛出并终止整个等待；等待中断后即使扫码登录成功也没有观察者继续核验并保存登录快照（`login-state.json` 仍为 15:22:30，`browser/login.json` 为 `required`），下次采集只能恢复旧过期快照再次要求登录。处理：`src/targets/zhongtong.ts` 的 `waitReady(page,timeout,recoverForeground=false)` 新增登录等待恢复分支，仅首页登录等待（`recoverForeground=true`）捕获上述三类窗口错误时记录一次“浏览器不在前台，已暂停等待，期间不操作，请切回浏览器继续登录”，置 `fresh=true` 并以 `waiting=false` 非固定方式重新绑定当前前台，期间不执行点击/输入；客服页等待与正式操作阶段失焦立即停止保护不变；新增 `tests/target.test.ts` C53-1 断言先红与事实变红验证。预防（规则化去向：加进测试用例）：C53-1 锁定登录等待失焦后必须继续轮询并只点击一次在线客服，既有 G28 锁定客服等待失焦停止，后续改动 `waitReady` 必须重跑两条；用户复测时登录后保持浏览器打开，待工作台确认登录并进入客服页后再关闭。

2026-12-22｜开发52（扫码登录后关闭再采集仍需登录，无 Git 节点）｜用户反馈“扫码之后关掉点采集又要我登录”：`login-state.json` 仍停留在 15:22:30 的旧快照，扫码后的登录态没有更新；`browser/login.json` 只写入了一次 `required`。原因：手动登录等待原为 90 秒，扫码操作稍慢时流程已超时退出，扫码成功后没有观察者触发保存；`OFFICIAL_TOKEN` 是会话 cookie，关闭专用浏览器后从 profile 消失，再次启动只能恢复旧快照；同时首次快照原由后台线程异步保存，登录确认后立即关闭浏览器存在落盘竞态。处理：`src/targets/zhongtong.ts` 新增 `LOGIN_WAIT_MS=300000` 与 `loginWaitTimeoutHint`，首页登录等待延长到 5 分钟（客服页维持 90 秒），超时提示“登录等待超时：请完成扫码登录后保持浏览器打开并再次点击开始采集，不要先关闭浏览器”；`python/login_state.py` 的 `LoginStateSaver.start()` 先同步完成首次 `save_once()` 再启动周期线程；新增 `tests/target.test.ts` C52-1/C52-3 与 `tests/test_login_state.py` C52-2 先红回归用例并做两项变异验证。预防（规则化去向：加进测试用例）：`LoginStateTests.test_signed_in_snapshot_saved_before_verify_login_returns` 锁定首次快照必须同步落盘，`target.test.ts` 的 C52 用例锁定登录等待不少于 5 分钟及超时提示，后续改动登录等待或保存触发必须重跑；用户复测时应保持浏览器打开至工作台确认登录并进入客服页后再关闭。

2026-12-22｜开发51（专用浏览器启动身份瞬时缺失，无 Git 节点）｜工作台开始采集新开专用浏览器时报 `WARNING 身份未知 PID=12452 缺少 ExecutablePath` 与 `无法读取浏览器进程身份，请检查权限，未新开页面`，页面停在 `about:blank`，界面提示“浏览器没有打开页面”。原因：WMI `Win32_Process.Create` 创建进程后立即查询 `ExecutablePath` 时字段暂时为空，启动等待循环调用的严格身份查询把瞬时缺失当作权限错误抛出，留下已启动但未导航空白页的浏览器（再次点击又会因已运行被拒）。处理：身份查询增加严格模式，启动等待阶段以非严格查询忽略暂缺字段的进程直到 8 秒超时；启动前重复启动检查与桌面驱动保持严格 fail-closed；新增 `tests/test_resume.py` 回归用例并做改回严格查询的变异验证。预防（规则化去向：加进测试用例）：`Resume.test_launch_tolerates_transient_unknown_identity` 模拟启动前空集合、创建后一次 `ExecutablePath=None` 再恢复，断言启动继续完成并打开目标页；后续改动启动等待或身份查询必须重跑该用例。

2026-12-22｜开发50（第三阶段第26轮打包交付，无 Git 节点）｜Windows PowerShell 5 解析无 BOM UTF-8 脚本会把中文按 ANSI 解码，导致 `tools/ops-check.ps1` 语法解析失败（`Expressions are only allowed as the first element of a pipeline`）；同时 `WORK.md` 巡检表格单元格内的命令若含 `|` 会被 Markdown 单元格切分，嵌套 `powershell.exe -Command` 传递双引号也会被剥离（`Missing ')' in method call`），疑似密钥扫描还会命中既有测试夹具 `sk-abcdefghijklmnopqrstuvwx`。处理：`ops-check.ps1` 写入 UTF-8 BOM 并用 `-EncodedCommand` 执行嵌套命令；巡检区命令改为不含 `|` 的单行表达式；疑似密钥扫描先剥离登记占位串再匹配。预防（规则化去向：写进规则并加进测试用例）：`WORK.md` 项目约束记明 PowerShell 5 工具脚本必须 UTF-8 带 BOM、巡检命令不得含 `|`、嵌套命令由脚本 `-EncodedCommand` 执行、假密钥占位串先去噪；`tests/release.test.ts` C26-4 会实际运行 `ops-check.ps1` 校验中文三态摘要与失败详情，编码或退出码回退会变红。

2026-12-22｜开发50（发布检查误判 Python 单测失败，无 Git 节点）｜真实运行 `npm.cmd run release -- --no-runtime` 时 Python 实际输出 `Ran 73 tests in 3.946s` 与下一行 `OK`，发布脚本解析正则 `/Ran (\d+) tests? OK/` 未覆盖耗时和换行，导致输出 `发布检查未通过：Python 单测` 并阻止生成发布包。处理：将解析正则改为 `/Ran (\d+) tests? in [\d.]+s\s+OK/`，重跑成功生成 `release/AIspider-1.0.0` 与 `docs/测试报告.md`。预防（规则化去向：写进规则并加进自动检查）：发布检查项的输出解析以工具真实输出为准，不凭记忆写正则；`npm.cmd run release` 实际运行 Python 单测并将解析失败作为生成前阻断检查，后续改动发布脚本必须重跑真实发布命令验证。

2026-12-22｜开发49（第三阶段第24轮可视化流程编排，无 Git 节点）｜流程步骤若直接执行模型输出或任意配置，可能把模型文本当成动作/代码执行，或非法流程（空流程、重复 ID、未知操作、越界循环、嵌套过深等）在运行时才暴露并触发部分副作用；同时冒烟对既有工作台 aside 按钮/输入数量、中通清除登录态、记事本/样例业务隐藏自动流程有固定断言，编排面板若直接塞进 aside 或 nav 会破坏既有布局与断言。处理：新增 `src/workflow.ts` 纯引擎，`validateWorkflow` 执行前完整校验，`runWorkflow` 只接受注入适配器、固定操作白名单 `read|click|input|wait`、模型输出只写入变量绝不执行、错误不重试、检查点抛错即停、嵌套上限 8 与 `maxSteps` 默认 500；工作台入口放在 header（默认关闭），打开时以 `.workflow` 面板替换 nav+grid，关闭后恢复原页面。预防（规则化去向：加进测试用例并写入规格欠债）：`tests/workflow.test.ts` 6 条覆盖 C25-1..C25-6（分支/循环与检查点/上限、模型输出隔离、14 种非法配置先失败、适配器失败不重试、离线 demo），冒烟 `workflow visual editor and offline run` 锁定面板步骤块、增删移动、离线试运行结果与返回工作台后既有断言；变异条件分支改坏先红后绿；未改 `src/engine.ts`、`python/login_state.py` 及测试/调用点，未调用真实模型/客服/设备、未持久化流程、未新增依赖。

2026-12-22｜开发49（冒烟步骤块计数与实际不符，无 Git 节点）｜`demoWorkflow()` 含 `read-1`、`check-1`、then `model-1`、else `wait-1`、`loop-1` 及其 body `model-2` 共 6 个步骤块，冒烟初次误断言 `.wf-step` 数量为 5，报 `Error: 流程编排检查失败 blocks {"ok":false,"step":"blocks","count":6}`。处理：将 `desktop/main.ts` 期望改为 6，重新构建与冒烟全部 PASS；未改动流程本身。预防（规则化去向：加进测试用例并写进规则）：冒烟直接断言模板块数与四类标签、增删后回到 6 且离线运行显示 `步骤 6`、`模型调用 3 次`；后续改示例模板需同步更新 `tests/workflow.test.ts` 与冒烟断言。

2026-12-22｜开发48（第三阶段第23轮业务插件标准化，无 Git 节点）｜业务采集选项、流程入口与提示文案、登录态清理按钮此前在 `desktop/capture.ts`、`desktop/main.ts`、`desktop/ui.ts` 中按 `zhongtong` 写死，新增业务需要同时改引擎外多处代码且列表可能泄露可执行回调，能力开关也难以隔离。处理：`desktop/apps.ts` 让插件声明 `capture`（气泡/仅正文/排除菜单/过滤推荐/合并多行）、`flow`（目标/单号/确认语句/确认失败提示/本地预演/`run`）与 `clearLogin`，`registry.list()` 只输出可序列化配置并剥离绑定/发送/登录清理/模拟创建/流程执行回调，新增 `runBusinessFlow` 统一调度；`desktop/capture.ts` 按 `catalog.get(name).capture` 构造 `scan`/`ocr` 请求并控制过滤、截断、时间占位与合并；主进程流程校验/执行、清除登录态与界面渲染改为按插件配置与能力开关处理；新增 `tests/plugin.test.ts` 4 条和冒烟能力隔离断言。预防（规则化去向：加进测试用例并写入规格欠债）：`tests/plugin.test.ts` 锁定插件列表可克隆且无函数、流程入口经 `runBusinessFlow` 调度、非中通业务复用采集配置、未声明能力不暴露开关；全量 `npm.cmd test` 119 pass、Python 73 OK、构建与冒烟通过；禁用采集配置与流程入口绕过插件两项变异均先红后绿；`src/engine.ts`、`tests/engine.test.ts`、`python/login_state.py`、`tests/test_login_state.py` 未改动，未连接真实客服、未调用真实模型、未发送真实消息。

2026-12-22｜开发48（插件采集配置同名遮蔽，无 Git 节点）｜`desktop/capture.ts` 解构出插件配置 `capture` 后，内部又声明 `async function capture()` 生成帧结果，内层函数声明遮蔽外层配置对象，导致 `capture.bubbles` 等读取为函数属性、自定义业务采集断言失败。处理：内部函数改名为 `readFrame()`，配置对象正常可见；恢复后 `node --test tests/plugin.test.ts` 4 pass。预防（规则化去向：加进测试用例）：C24-3 用自定义非中通业务断言 `scanArgs/ocrArgs`、过滤日志与合并结果，后续同类“配置对象与内部函数同名”改动会被测试捕获。

2026-12-22｜开发47（第三阶段第22轮通用执行引擎，无 Git 节点）｜窗口定位、识别、点击、输入、等待、校验原先分散在各业务 target 中，中通 flow 与记事本各自实现检查点、识别回退与操作校验，新增业务需重复拼装且难统一约束「缺校验不执行、失败不重复、轮询前检查暂停/停止」。处理：新增 `src/engine.ts` 的 `createEngine(driver, options)` 提供六类通用能力，支持 bind/focus、UIA/OCR/auto 回退、点击/输入强制 verify、等待轮询检查点与超时提示、独立 verify；`src/targets/zhongtong.ts` 的 flow 路径与 `src/targets/notepad.ts` 只读路径接入，旧 `until`/`readText` 与非 flow 旧 `run` 保留。预防（规则化去向：加进测试用例并写入规格欠债）：`tests/engine.test.ts` 10 条覆盖 C23-1..C23-5（绑定/聚焦/超时/重试、识别回退与无效格式、点击输入缺校验/失败/空文本、等待检查点/超时/独立校验、记事本回退），全量 `npm.cmd test` 115 pass、Python 73 OK、构建与冒烟通过；变异忽略点击校验失败或禁用 OCR 回退均先红后绿；`python/login_state.py`、`tests/test_login_state.py` 未改动，未连接真实客服、未发起真实模型调用、未发送真实消息。

2026-12-22｜开发46（第二阶段第22轮首读异常收口与历史异常详情冒烟，无 Git 节点）｜直接调用 `runFlowTarget` 时，首次基线读取位于 `runFlow` 外层，页面变化/登录失效等异常会直接拒绝 Promise，与工作台经外层 catch 兜底后的行为不一致，断点恢复路径也无法统一保留已发送与计数；历史任务详情虽有异常渲染，但缺少冒烟固定。处理：将首次读取移入 `port.history()`，由 `runFlow` 既有捕获统一返回 `manual` 并保留断点计数，新增 `tests/target.test.ts` 两条 R22 单测及冒烟 `smoke-fault-task` 历史详情断言。预防（规则化去向：加进测试用例并更新规格欠债）：R22 首读异常与断点状态单测、冒烟 `history fault details` 作为回归；变异恢复首读外置与隐藏异常行均先红后绿；`python/login_state.py`、`tests/test_login_state.py` 未改动，未连接真实客服、未发起真实模型调用。

2026-12-22｜开发45 真实故障注入复验（无 Git 节点）｜为补齐开发45欠债，在真实专用浏览器与断点 `task-mxyd9fb5-hr0c` 上做真实注入（不发送真实消息）：页面变化（临时窗口抢占前台，`guard` 报「前台窗口改变，已停止」）、登录失效（真实地址栏 `pushState('/login')`，`check_login` 报「已进入中通登录页」）、等待超时（6000ms 真实 `until` 超时）、模型网络故障（不可达 `127.0.0.1:9` 真实请求失败，隔离日志）均安全暂停为 `manual` 并返回对应 `issue`/建议，`sent=2`、`modelCalls=1`、`transferAttempts=2` 未变、未重试；页面/地址栏恢复后重新绑定与只读扫描正常。边界：复验前两次预检受瞬时前台/按键干扰未进入注入，已重试；模型故障仅在独立客户端验证，未通过真实客服窗口触发；直接调用 `runFlowTarget` 的首次只读异常由工作台 `desktop/main.ts` catch 兜底归类，脚本直调会收到异常。处理：按授权只做断点等待阶段注入，未绕过守卫、未发消息；临时脚本/临时日志已删除、临时窗口已关、原前台窗口已恢复、专用浏览器保留；未改业务代码。预防（规则化去向：加进测试用例并写入规格欠债）：本次真实结果写入 `验证记录.md` 与 `spec.md` 欠债；后续若需覆盖首次只读或完整工作台端到端断网，先补桌面级用例再另行授权单次真实复验，真实客服链路仍禁止反复连接。

2026-12-22｜开发45 用户授权真实验证（无 Git 节点，单次已用、未重试）｜目标是咨询寄件包装要求、`maxTurns=1`、`timeoutMs=30000`；真实模型输出「人工客服」使流程进入转人工模式，实际发送两条「人工客服」，客服仍为机器人，达轮次上限后返回 `manual`（`issue='人工接管'`、建议「已停止自动发送，请人工核对并接管当前会话」），未发送拟咨询文本、未确认转人工；真实发送成功且未触发鼠标守卫（用户未移动鼠标），真实 Dify 调用同步监控 `total=4/tokens=5100/cost=0.0051`，日志无敏感原文。处理：按授权上限未重试、未绕过守卫，任务 `task-mxyd9fb5-hr0c` 保留为人工接管，测试工作台与临时脚本已清理，专用浏览器保留。预防（加进测试用例并写入规则）：两条「人工客服」转入人工接管的行为与达轮次上限结果以 `tests/flow.test.ts` 安全暂停/人工接管分类用例回归；转人工后未确认接入时按既有 fail-closed 停止并人工核对，不自动补发咨询；真实故障注入（页面变化/登录失效/断网）仍需另行授权复验，不因本次仅模型输出结果而加码真实连接。

2026-12-22｜鼠标守卫（开发44 第二次拦截复核，无 Git 节点）｜本次用户明确未移动鼠标，真实发送（两条「人工客服」）全程未再触发「鼠标已被接管或移动受限，停止操作」，此前第二次拦截很可能与人为移动鼠标相关；仍未能取得守卫内部光标/前台进出日志（本轮未新增诊断代码），原因未确认。处理：保留守卫与「失败不自动重发」，未尝试绕过。预防（规则化去向：写进规则）：下次真实验证前如需定位，先只读记录进入/离开守卫时的光标坐标、前台窗口与窗口矩形；若同一点击再次被拦截（第三次）再升级为自动检查/回归用例并暂停真实发送。

2026-12-22｜开发45（第二阶段第21轮异常处理与人工接管，无 Git 节点）｜自动流程发送/读取/等待阶段抛错原先直接冒泡到工作台，只显示无分类的「流程失败」，没有异常类型与人工处理建议，也不利于核对现场后决定如何接管。处理：`src/safety.ts` 增加五类异常归类与建议，`src/flow.ts` 捕获后统一返回 `manual`（不重试、不重发、保留已发送与计数），主进程将异步异常归为「待人工接管」并保留目标页前台，任务记录与工作台实时/历史展示异常类型与建议。预防（加进测试用例）：`tests/safety.test.ts` 1 条分类用例、`tests/flow.test.ts` 2 条安全暂停/人工接管用例、冒烟 `abnormal manual takeover ui`；变异将分类固定为人工接管时 2 fail、改坏监控标签时冒烟失败；分类仅按文本匹配，后续真实异常文案变化需先只读采样再补规则与用例。

2026-12-22｜开发44 用户授权真实验证（无 Git 节点，第二次出现）｜单次真实链路在进入「主动咨询」、真实 Dify 返回后准备发送前报「鼠标已被接管或移动受限，停止操作」，断点 `sent=[]/transferAttempts=0/turns=0`，无真实消息发出；真实模型调用与监控已验证成功。原因未确认（首次见开发35同守卫拦截，曾核对 DPI/窗口矩形/发送点正常）。处理：保留守卫与「失败不自动重发」，本次授权次数已用，未重试、未绕过守卫。预防（写进规则并准备变成自动检查）：下一次真实发送尝试前先记录光标位置、前台窗口/窗口矩形与 DPI 的进出守卫日志，不再直接盲重试；若第三次发生则升级为自动检查/回归用例并暂停真实发送，由人工核对窗口后再决定。
2026-12-22｜开发44（第二阶段第20轮模型调用监控，无 Git 节点）｜原调用日志只有输入输出和耗时/Token/状态，缺少费用估算与脱敏，历史行可能含订单号、手机号或凭据原文，工作台也看不到调用统计；实现中 `failureReason` 因条件优先级把 `HTTP 500` 返回成完整错误文本，且配置缺失在 try 外抛错导致未写调用日志。处理：`src/modelLog.ts` 新增写前/读时脱敏 `sanitizeCallText`、按服务单价估算 `estimateCost`（默认 Dify ¥1/百万、DeepSeek ¥2/百万，环境变量覆盖）、容错汇总 `readModelCalls`（坏行跳过、倒序限量、旧行补费用）；`writeModelLog` 增费用/币种/错误原因；`src/dify.ts` 改为分级错误原因并将配置检查移入 try；工作台新增只读「模型调用监控」区及 `modelCalls()`，smoke 用临时日志并预置敏感样本。预防（加进测试用例）：`tests/model-monitor.test.ts` 4 条与 `tests/model-log.test.ts` 扩充断言锁定脱敏、费用、旧行兼容、错误原因与配置缺失留痕，冒烟 `model call monitor` 锁定界面与敏感原值不出现；变异关闭脱敏或费用估算均 3 fail 后恢复全绿；写入 `spec.md` 欠债与 `README.md` 说明估算费用非账单、历史磁盘原文不重写。
2026-12-22｜开发43（第二阶段第19轮历史任务与断点恢复，无 Git 节点）｜异常退出或重启后工作台缺少任务进度与断点，无法核对后继续；若直接把运行中任务保留为「运行中」会误导用户，且真实 `%LOCALAPPDATA%` 历史文件可能被冒烟测试污染。处理：新增 `src/taskStore.ts` 本机 JSON 原子写、最多 20 条、启动时 `recoverInterrupted()` 将 `running` 改为 `interrupted` 并保留阶段/步骤/断点；`src/flow.ts` 增加 `FlowState` 快照与 `resume`/`onState`，恢复时跳过开场并延续转人工次数与轮次；主进程强制校验 `resumeFrom` 与 `confirmed===true`，冒烟使用 `%TEMP%\aispider-smoke-tasks.json` 并预置 interrupted 任务。预防：`tests/task-store.test.ts` 4 条回归（含 `recoverInterrupted`、断点不重复开场、续跑到 3 次上限），冒烟新增 `task history and resume`，变异关闭恢复跳过或去掉核对校验均变红；写入 `spec.md` 欠债与 `README.md` 使用说明。
2026-12-22｜开发43环境（桌面冒烟 external focus 偶发失败，无 Git 节点）｜连续通过管道筛选输出运行 `npm.cmd run desktop:smoke` 时，旧用例 `external focus` 报「外部窗口未获得前台」退出 1；直接运行两次均全部 PASS。原因：该用例依赖真实前台焦点，管道/其他窗口抢占前台导致 Tk 测试窗未获得焦点，与本轮改动无关。处理：未改旧用例，直接重跑复核通过。预防：写入 `WORK.md` 项目约束（冒烟期间避免抢占前台，失败先直接重跑确认）与本记录；后续若再次在无抢占条件下失败，再升级为冒烟隔离方案。

2026-12-22｜开发42（真实小通快速回复菜单导致误报未知发言，无 Git 节点）｜获授权单次真实执行发送正常开场「你好」后，小通回复并展示快速回复菜单，脚本以「出现未知或异常发言，停止」人工接管退出 1，未发第二条。原因：真实按钮文案 `快递破损`（与白名单 `快件破损` 不同）、`催快递`、`查快递`、`猜您可能还想了解:` 未进入 `MENU_LINE`；菜单行落在未知方向时触发 fail-closed。处理：只读 UIA 复盘真实文案后补 `MENU_LINE`，不改未知行兜底逻辑；真实会话不再重试。预防：`tests/target.test.ts` 新增真实快速回复采样用例，先红 `出现未知或异常发言，停止` 后绿，`npm.cmd test` 92 pass；后续页面新增菜单仍按只读采样补规则与用例。

2026-12-22｜开发42（已关闭旧会话+评价面板导致 chat-ready 校验失败，无 Git 节点）｜获授权真实验证时绑定报「中通登录或客服状态未知，请检查网络和页面」退出 1，未发消息。原因：旧会话已显示「本次会话已被关闭」并弹出满意度评价面板，页面可见输入框从 1 个变成 2 个（评价输入框+聊天输入框），不满足 `zt_login.classify` 的唯一输入框条件。处理：不绕过安全校验、不点评价不发送，报告用户；用户手动回复恢复活动会话后重新授权验证。预防：已写入 `验证记录.md` 与 `spec.md` 欠债；真实验证前先只读确认页面为活动会话且只有聊天输入框与发送按钮。

2026-12-22｜开发42（真实 TTY 控制单键需回车才生效，无 Git 节点）｜在真实可见终端运行 `--control` 验证脚本，发送单键 `p` 无反应，补 `\r` 后才暂停。原因：`src/control.ts` 的 `attach()` 只监听 `data` 未设置 raw mode，默认行缓冲导致单键不立即交付。处理：`attach()` 增加 `setEncoding('utf8')`、`resume()`、`setRawMode?.(true)` 并按字符处理 `p/s/m` 与 Ctrl+C。预防：写入 `tests/control.test.ts` 真实 TTY raw mode 与单键暂停继续断言（先红 `setRawMode` 为空后绿 3 pass），并在真实 TTY 终端完成 `p/p/s/m` 四键复核。

2026-12-22｜开发42（页面级转人工信号被丢/误判，无 Git 节点）｜页面上「正在为您转接人工客服，耐心等待哟」在未知侧被静默跳过，排队超过 60 秒会直接超时；「客服代表川柏接起」若在未知侧会报未知异常；合并坐席卡片「中通川柏 在线客服」不匹配白名单。原因：`agentReply` 只把未知行当装饰跳过或抛错，未区分待转接/人工信号；`STATUS_LINE` 未覆盖合并卡片；`flow.ts` 仅转人工模式处理 pending。处理：`src/targets/zhongtong.ts` 新增 `HUMAN_LINE`/`PENDING_LINE`，未知侧人工信号优先返回、仅有等待提示时作为 pending、与客服文本同时出现时忽略等待提示，合并坐席卡片纳入 `STATUS_LINE`；`src/flow.ts` 将 pending 提前为所有目标统一等待，不调用模型不重发。预防：`tests/target.test.ts` 与 `tests/flow.test.ts` 各补断言先红 2 fail 后绿；后续真实页面新增状态文案先只读采样再补规则与测试。

2026-12-22｜开发42（B 档真实会话绑定失败，无 Git 节点）｜单次执行真实流程 `--goal=你好` 在绑定阶段报「中通登录或客服状态未知，请检查网络和页面」退出 1，未发送任何消息。原因：目标区域前台被其他程序遮挡，页面未通过 `zt_login.classify` 的 chat-ready 校验（需「发送」标志与唯一 Edit）。处理：按每阶段最多一次约束停止重试，仅只读截屏确认前台冲突，不改代码、不发送消息。预防：写入 `验证记录.md` 与 `spec.md` 欠债；后续真实验证前先由用户确认中通窗口前台且页面处于可输入状态，再另行授权单次执行。

2026-12-22｜开发41（浏览器打开未最大化且反复最大化/窗口化，无 Git 节点）｜打开专用浏览器后窗口不是最大化，定位中通窗口时先 `restore()` 再最大化，出现窗口化与最大化来回切换。原因：最大化只发生在后续定位/绑定阶段；中通窗口最小化分支统一调用 `window.restore()`，丢失最大化状态后再执行最大化。处理：`zt_browser.launch()` 确认进程后调用 `maximize_browser(pid)` 一次，已最大化跳过、未最大化只 `ShowWindow(SW_MAXIMIZE)` 一次；`desktop.focus()` 中通窗口最小化时未最大化直接 `window.maximize()`，不再 `restore()`；非中通目标保持原逻辑。预防：写入 `tests/test_resume.py` 四条回归用例（启动只调用一次、已最大化不 `ShowWindow`、未最大化只调用一次、最小化不 `restore()`），并在 `WORK.md` 固化窗口操作边界：只最大化不还原中通窗口。

2026-12-22｜开发40（真实会话重排兼容，无 Git 节点）｜真实 CLI 发送「人工客服」后页面重排、旧菜单消失，下一轮 `agentReply` 历史对齐失败并报「对话已改变，停止」。原因：页面历史不再保留发送前完整前缀，旧逻辑只接受严格前缀/后缀对齐；发送成功后无法继续识别新增人工回复。处理：`agentReply` 增加可选 `sentSelf`，对齐失败但所有我方行均等于本次已发送文本时，取最后一条我方之后的行作为新增；若存在其他我方文本仍抛「对话已改变，停止」；`nextAgent` 传入本次已发送文本。预防：写入 `tests/target.test.ts` 会话重排回归用例，变异关闭该分支后定向用例失败；异常自发言拦截保留。

2026-12-22｜开发40（居中菜单误判，无 Git 节点）｜页面重置为居中业务分类菜单后，`签收未收到` 等已知菜单项被 unknown 白名单拒绝，报「出现未知或异常发言，停止」。原因：白名单只放行时间与系统状态行，未覆盖居中菜单文案。处理：`src/targets/zhongtong.ts` 增加 `MENU_LINE` 只放行明确菜单项（含 `网点电话` 等），其余未知行仍停止。预防：写入 `tests/target.test.ts` 居中菜单兼容断言，变异移除 `MENU_LINE` 后定向用例报同一错误；页面新菜单先只读采样再补白名单与测试。

2026-12-22｜开发39（实时监控事件类型，无 Git 节点）｜进度回调里 `side` 被推断为 `string`，构建时与 `FlowRow['side']` 字面量联合类型不兼容。原因：匿名映射表达式未显式收窄。处理：回调内用三元表达式显式返回 `'agent'|'self'|'unknown'`。预防：将 `npm.cmd run build` 纳入每轮自动检查并先红后绿；事件类型由 `tests/target.test.ts` 监控用例约束。

2026-12-22｜开发38（第17轮任务配置中心，无 Git 节点）｜自动流程配置原先只能通过命令行参数提供，工作台无法配置或启动。原因：流程执行逻辑内嵌在 `runBusiness`，桌面只接采集与离线模拟。处理：复用 `runFlowTarget`，主进程新增 `flowStart`/`flowControl` 校验目标、策略、轮次与超时，中通页增加自动流程配置与流程控制展示。预防：纳入 `desktop/main.ts` 冒烟 `flow config validation` 与 `tests/target.test.ts` 策略/超时用例；变异固定识别策略为 `auto` 可使新用例变红。

2026-12-22｜开发37（工作台流程集成，无 Git 节点）｜原 `--flow` 逻辑绑定命令行运行函数，难以在不复制代码的前提下接入桌面。原因：流程循环、控制与目标调用耦合在 `runBusiness`，桌面缺少流程状态与事件通道。处理：最小重构抽取 `runFlowTarget` 并保持原 CLI 语义，主进程管理流状态、复用 `createControl`、密钥仅主进程注入，暂停/停止/接管经 `flowControl` 生效。预防：`runFlowTarget` 策略/超时回归、桌面冒烟与全量 86/69 作为自动检查；后续新增桌面入口先补冒烟断言。

2026-12-22｜开发36（真实第16轮端到端，无 Git 节点）｜真实转人工后解析器报「出现未知或异常发言，停止」且重开会重复发「人工客服」。现象：页面已出现「会话被客服代表半安接起」「我是人工很高兴为您效劳~」，但新增行中包含居中系统状态/坐席信息「正在为您转接人工客服，耐心等待哟」「中通半安」「在线客服」，被 `messages()` 归为 unknown 而拒绝；`HUMAN_CONNECTED` 未匹配「客服代表/我是人工/很高兴为您效劳」，且 `flow` 开场未检查历史人工接入。原因：真实页布局文案与白名单不全，历史人工未参与开场判断。处理：`src/targets/zhongtong.ts` 增加 `STATUS_LINE` 白名单并允许居中状态行；`src/safety.ts` 扩展人工接入句式；`src/flow.ts` 读取最近客服消息，历史已显示人工时跳过「人工客服」直接发送咨询。预防：`tests/target.test.ts`、`tests/safety.test.ts`、`tests/flow.test.ts` 各补断言先红后绿；变异关闭转人工重试后 3 条 flow 测试变红；真实页文案变化先只读采样并补白名单测试。

2026-12-22｜开发36（真实页面发送回读，无 Git 节点）｜真实发送后旧严格回读超时「等待结果超时，停止且不重复操作」。现象：真实页快速回复并插入时间戳行「12月22日13:06」，消息列表虚拟滚动裁掉顶部旧行，且转人工中整页重置为业务分类菜单。原因：旧回读要求 `items.length===current.length+1` 且整段前缀完全相等，无法容忍前缀裁行、时间戳、快速回显、居中状态行与多气泡。处理：`src/targets/zhongtong.ts` 新增 `alignHistory`/`sameHistory`/`sentBaseline`/`agentReply`，按最长后缀对齐、允许时间戳/状态行、快速发送回读只认一次原文回显、整页重置仅当无我方消息时把可见客服行作新回复、多气泡合并、异常仍停止；发送只点击一次、失败不重发。预防：`tests/target.test.ts` 增加裁行对齐、时间戳/重复回显/改字/旧行被改拒绝、多气泡与页面重置用例，先红 3 项与 2 项后转绿；变异关闭输出拦截 1 条 flow 测试变红。

2026-12-22｜开发36（离线规则安全，无 Git 节点）｜「亲亲，正在为您转接人工客服，请稍候」曾被 BOT 抢先判成机器人，真实机器人问候「您好，有什么可以为您效劳的呢？」被判为 unknown 导致停止。原因：`classifyAgent` 判断顺序 BOT 在 PENDING 前，BOT 模板未包含该问候。处理：调整顺序为 verify→human→pending→bot→generic→unknown；BOT 增加「有什么可以为您效劳」等模板。预防：`tests/safety.test.ts` 增加两条断言先红后绿；真实截图确认头像为小通机器人后固化模板。

2026-12-22｜开发35（一期第16轮真实验收，无 Git 节点，部分通过）｜真实咨询任务在人工接管下完成，但自动闭环未通过：真实 Dify 对“查询网点电话”（无订单、含最近对话上下文）两次返回“人工客服”，无法完成咨询；`src/targets/zhongtong.ts:74-97` 的 `run auto` 只响应变化后的稳定新客服消息，`src/targets/zhongtong.ts:85` 只把最后一条客服文本交给 `reply`，无目标/订单/完整上下文与主动开场；`src/loop.ts` 的暂停/停止/人工接管状态机仅在离线模拟中使用，未接入真实命令行；`src/index.ts:18` 仍使用默认 `conversation()` 调用。处理：不改代码；停止继续自动发送重复的“人工客服”，由操作者人工接管键入“我没有运单号，想查询网点的联系电话”“网点查询”，经真实键入回读、草稿核对、单击发送与回读，获得机器人指引和“【查询网点入口】”后停止，未点击外链、未重发、未提交虚构单号/隐私/投诉。预防：下一步把主动开场、完整上下文、暂停/停止/人工接管和结束判断接入真实命令行后再复验；Dify 返回与当前人工流程不符的内容时一律停止发送并转人工核对，同类问题再次出现前升级为测试。
2026-12-22｜开发35（一期第16轮真实验收现场，无 Git 节点，待查）｜发送前点击偶发被鼠标守卫拦截：键入“你好”后首次 `click` 及单独重试一次均报“鼠标已被接管或移动受限，停止操作”，未发送；核对 `python/desktop.py` 已设置 DPI awareness、窗口矩形 `(-9,-9,1929,1039)`、发送点 `(1812,955)`、`motion.glide` 正常后，再次运行同一点击脚本成功发送一次。处理：未修改守卫或重试逻辑，保留“失败不自动重发”；不将原因归为 DPI。预防：下次遇到时保留前后光标/前台日志定位，若第三次发生升级为自动检查/回归用例。

2026-12-22｜开发34（无 Git 节点）｜原 `type` 在鼠标点击聚焦后直接开始逐字输入，若点击期间输入框已被填入残留内容仍会先键入；真实 `zhongtong.run` 发送后回读只比对最后一条我方文本等于答案，重复回显或末尾多出消息可能被误判成功并进入下一轮。处理：`python/desktop.py` 在键入前复取唯一 `Edit` 并确认值为空、通过守卫与焦点校验，否则抛“输入前页面或输入框已改变，未输入”；`src/targets/zhongtong.ts` 回读要求对话长度恰为点击前 +1、前缀完全一致、最后一条为我方且文本等于答案，失败由 `until` 超时或异常停止且发送仅点击一次。预防：`tests/test_resume.py Resume.test_type_precheck` 与 `tests/target.test.ts` 严格回读用例回归，恢复旧逻辑的两处变异均报红；`python/login_state.py` 未改动，未发送真实客服消息。

2026-12-22｜开发33（无 Git 节点）｜中通窗口非最大化时整窗外框归一化与写死分区产生定位漂移；已按方案1在 `focus` 置前后及 `bind` 非 pinned 记录矩形前自动最大化，最大化失败停止。初版绑定检测误用不存在的 `win32gui.IsZoomed`，核对 API 后改为 `win32gui.GetWindowPlacement(h)[1] == 3` 检测、`ShowWindow(h, 3)` 最大化并等待稳定。预防：新增 `test_focus_maximizes_window`/`test_bind_*` 4 条回归；`python/login_state.py` 未改动，未发送真实客服消息。

2026-12-22｜开发32（无 Git 节点）｜S5 初版断言把“方向不明”场景的发送次数期望写成 0，实现后转绿失败：既有基线先发送开场 1 次，随后因方向未知转人工。处理：对照既有 B2 基线修正断言为 1，不修改实现。预防：新增验收断言先引用既有回归基线发送次数；`tests/state-machine.test.ts` 与 `tests/loop.test.ts` 同步回归。
2026-12-22｜开发31（无 Git 节点）｜接入调用记录后 `npm run build` 失败：`src/dify.ts` 被渲染层 `desktop/review.ts` 引用，新增 `node:fs` 依赖被打入浏览器包。处理：将纯函数 `kefuInput` 拆到 `src/kefu.ts`，`desktop/review.ts` 直接引用，`src/dify.ts` 保留再导出；另将 `conversation()` 超时异常统一为可读原因。预防：构建纳入每轮自动检查并完成红→绿；调用记录与故障分类由 `tests/model-log.test.ts` 回归。
2026-12-22｜开发30现场冷启动（无 Git 节点）｜首次冷启动恢复报 Connection refused：Edge 进程已创建但 CDP 端口尚未开始监听，恢复被跳过，回退仅打开页面且官网未登录。处理：`connect_context` 在 timeout 内对 OSError 短暂重试；新增 `test_connect_context_retries_while_browser_starts`。预防：回归测试覆盖端口启动竞态；现场复验补回 cookie 数量 3 且 myExpress 显示“退出/暂无相关订单”。
2026-12-22｜开发30（无 Git 节点）｜原始 CDP `Runtime.evaluate` 不执行箭头函数，首次保存页面存储为空；Edge 冷启动还会出现额外新标签页、页面列表顺序不稳定。处理：适配器把函数表达式包成 IIFE；导航优先 about:blank。预防：`tests/test_login_state.py` 断言表达式改写与恢复顺序，真实 Edge 无头端到端复验；真实官网现场验收待本人。
2026-12-22｜开发29（无 Git 节点）｜原启动方式未保留 Edge，具体终止来源未知；混合枚举会因单条缺字段中断。改用本机 WMI 创建，已核实工作台重启后原进程仍在。创建不保证前台，补官网定位。预防：test_profile_identity、test_wmi_denied 和启动顺序断言；保留 PID+创建时间现场检查。完整冷启动待验。

2026-12-21｜开发28（无 Git 节点，阻塞）｜分离控制台与进程组后，重启工作台仍未保留 Edge；等待中另报进程身份读取失败。两项根因待查，未放宽核验。预防：加入现场验收规则，重启后对照 PID 和创建时间，不以启动参数或退出瞬间作通过依据。

2026-12-21｜开发27现场（无 Git 节点，未解决）｜冷启动前后均需登录，等待本人认证时触发窗口、标题或位置变化保护。具体变化项未确认，已安全停止。预防：后续补等待期间页面变化与真实前台切换的区分用例；跨重启保持测试必须先确认已登录。

2026-12-21｜开发27（无 Git 节点）｜冷启动依赖历史定位，页面内提示登录仍可能尝试进入客服。原因：入口选择与定位耦合，绑定只查域名。处理：固定个人入口，独立核验并限时等待本人登录。预防：test_launch_without_position、test_login_gate、test_expired_before_crop 和 L08 回归。浏览器退出后官网仍要求扫码的原因未确认，阻塞现场验收。

2026-12-21 · 开发25（未打标）：首次登录停在我的快递，原先只接受官网根路径。补入 /myExpress 入口与同域路径保护。预防：当前页、后台标签、换页拦截加入 test_resume.py。冷启动进程身份读取失败另待查。

2026-12-21｜开发24（本地未打标）｜同域日常窗口可被绑定：原先只查标题域名，不区分配置。现按专用进程过滤、绑定复核，启动加互斥，分离恢复目录。预防：日常页、相邻路径、子进程、重复启动、异常快照加入恢复测试。现场登录持久化待验。

2026-12-21｜开发23（本地未打标）｜空首帧误建基线、冲突方向沿用首行、切前台未确认、明确登录路径被当对话。改为首个可靠基线、冲突未知、短暂核验前台、明确登录交本人。预防：A23/B23、登录与前台双向测试。标题候选误命中非中通页仍待处理，域名校验不可放宽。

2026-12-20｜第22轮（本地未打标）｜独立测试意外开页：与工作台共享启动权限。默认仅复用，工作台主动开始显式授权。预防：V1/V2 检查操作序列，V3 保留正常启动。旧页为何未命中尚未证实。

2026-12-20｜第21轮（本地未打标，现场待验）｜非消息混入：只按矩形与菜单排除仍保留时间和角落文字。按消息父容器筛选控件、按气泡区域筛选图片。预防：U1–U3 回归。

2026-12-20｜第20轮（本地未打标）｜重复开页：模拟复现旧记录退回首页导致漏查其他客服、首次未命中直接开页。改为继续核验其他候选、打开前复查。预防：W1–W3 自动回归。未断言这是现场所有窗口的来源。

2026-12-20 21:44 · 查件现场（本地无 tag，待核对）：UIA 过滤菜单后无候选，强制 OCR 有左上角 3 字候选，无法确定方向及类别。原因待核，未纳入历史。预防规则：不同来源的候选未核对前不得作为新增消息或触发报号。

2026-12-20 21:41 · Q19（本地无 tag）：此前工作流把思考段与答案合并。相同四组复测均精确匹配，未改本地拦截；具体上游配置变更未核实。预防：保留 Q19 四组回归，直接查件开场单独验收。

2026-12-20 · 第18轮后联调 Q19（本地无 tag，阻塞）：Dify 固定 OK 样本通过，但四个业务样本的 output 均触发思考标记；重新发布后 21:36 复测仍为 0/4，具体上游节点未定位。保留整条拒绝，待检查已发布模型输出和结束变量。预防：工作流变更后用 Q19 四组严格匹配，不以 HTTP 成功代替业务通过。

2026-12-20｜第 18 轮（本地，无 tag）：只有推荐菜单不能证明存在对话。采集排除菜单后不推断历史；空帧仅给示例，P18 检查未核对不组装、非对话不入历史。真实双方消息待验。

2026-12-20｜第 17 轮（本地，无 tag）：快照恢复到官网首页时，驱动在入口流程前直接报错。仅对已核验官网根路径回退入口，其他错页仍阻断。预防：R17 覆盖短暂经过首页、稳定首页、错页及单击次数。

2026-12-20｜第 16 轮（本地，无 tag）：原循环报号后仍等待，因仅有工作流结束判定。增加回读匹配即停，Q2 自动验证禁用后会超时。旧标签未找到，真实只读复验仍阻塞。

2026-12-20｜第 14–15 轮（本地，无 tag）：命令行将控制串当正文，输入后修改草稿仍可能点击。原因：缺少控制分流和点击时复核。处理：共享标记拦截，点击前重查唯一输入框及原文。预防：N15/N16 正反用例；仍不保证核对与点击原子性，阻塞真实发送。

2026-12-20｜第 13 轮实测（未打标）：Dify 成功返回，输出命中思考标记，具体上游节点未定位。首次整条拦截；用户修改后 20:15 固定样本复测严格返回 OK，业务分支仍待验。预防：保留现有模型输出拦截测试，连接通过不能代替业务验收。

2026-12-20｜第 12 轮（复验，未打标）：本人打开页面后原快照重新匹配。独立进程最小化恢复通过，先前不可见原因仍未确定。预防：沿用 test_background、test_snapshot，现场验收区分当前标签复用与后台恢复，后者已于 19:57 从新标签现场恢复成功，未增加标签。

2026-12-20｜第 11 轮（未打标）：非空控件可能仅有时间或截断气泡，原逻辑跳过本地识别。自动模式转图片核对；快捷按钮独立排除。预防：test_clipped、test_shortcut_ocr、K1–K3。第 12 轮预检发现旧标签无法匹配，原因未定，未关闭此问题。

2026-12-20｜第 10 轮（未打标）：回复卡片下的快捷按钮混入候选，同卡多行被拆开。改用容器结构排除按钮、合并卡片并按任务内编号提示新增。预防：test_bubble、J2、J3 覆盖按钮、同文与断帧。

2026-12-20｜第 9 轮（未打标）：手选 OCR 绕过推荐菜单过滤，因原流程没有关联容器边界。中通工作台改为按识别中心排除对应区域。预防：test_menu_ocr 验证同文内外、无证据保留与缓存隔离，I3 验证业务隔离。

2026-12-20｜第 8 轮（未打标）：恢复标签后曾无法确认地址栏。单次查询不能容忍暂缺，原现场未区分暂缺或多候选。仅空结果有限复查。预防：test_temporary、test_missing、test_interrupted、test_no_retry 覆盖恢复、持续缺失、切窗及拒绝场景。现场复验未完成。

2026-12-20｜第 7 轮（未打标）：菜单混入对话候选，位置不能证明发送方。中通工作台按两层容器排除推荐文字，方向留空待核对。预防：test_suggestion、G2、G3 检查近似容器、同文不同来源和仅菜单不回灌。

2026-12-20｜第 6 轮（未打标）：中通结束后只闪任务栏。原实现发出激活请求却不核验焦点；改为核验并尝试一次 Windows 原生激活。预防：桌面冒烟增加外部窗口占前台、普通激活无效和最小化恢复断言。

2026-12-20｜第 5 轮（未打标）：后台标签被当成不存在，导致重复开页。原驱动只看活动地址栏；改为恢复已绑定标签、定位官网候选并重新校验域名。预防：test_resume.py 覆盖后台标签、错域、快照损坏与多候选。官网实测两次均 20 标签。

2026-12-20｜第 4 轮（未打标）：模拟预先跑完，界面停止只中断回放；改为按步执行后，复用采集停止又引起窗口抢焦点。独立取消模拟并释放迭代器。预防：桌面测试在草稿暂停、恢复一次、停止拒绝继续、验证不抢焦点；D3 拦截暂停期间对话变化。

2026-12-20｜第 3 轮（未打标）：切换业务仍保留旧日志，新增目标依赖多处分支。改为注册驱动并清空会话显示。预防：桌面冒烟切换中通→记事本→样例，核对业务提示和模拟权限。

2026-12-20｜第 2 轮 B1（未打标）：固定欢迎语与气泡可能同文，原始位置推断不能证明所属区域。模拟中按区域与唯一编号区分。预防：B1 固定栏和客服同时出现“你好”只计一次。真实区域取证仍阻塞上线。

2026-12-20｜第 1 轮 S2（未打标）：中通结束后仍停在浏览器；原结束操作仅释放采集进程。改为释放后恢复并聚焦原窗口。预防：Electron 冒烟测试检查中通回台、记事本不回台。

## 2026-12-20｜S1（未打标签）
五个窗口并存：主进程无单实例锁。改为重复启动唤起原窗口，换密钥确认重启。预防：桌面验收加入连续启动两次，要求第二进程正常退出且唯一窗口 PID 不变。

## 2026-12-20｜P005｜第 1 轮 M1（未打标签）
工作流成功但格式异常导致密钥未保存；旧逻辑还会剥离完整思考块后放行余文。连接与内容分别判定，业务整条拒绝。预防：模拟检测保存回调、异常输出不回显、完整和残缺思考标记拒发、正常文本放行，变异移除拒发时必须失败。

## 2026-12-20｜P004｜第 1 轮 M4（未打标签）
成功的长输出被判连接失败，导致密钥未保存。原因：检测误用了发送长度限制。处理：检测只校验格式并报告长度。预防：模型测试加入两服务 501 字符成功保存回调及业务 500/501 边界用例。

## 2026-12-20｜P003｜中通开始采集时前台标题不匹配（待现场验收）

- 原因：工作台直接绑定当前前台，遗漏 CLI 导航。处理：共用官网导航，唯一候选校验，登录由本人完成。
- 预防：新增复用、官网单击及歧义失败测试，隐藏窗口检查中通无切窗提示。版本节点：第1轮本地工作区，无 Git 仓库，未打 tag。

## 2026-12-20｜P002｜真实中通消息方向待校准（待验证，阻塞真实发送）

- 现象：当前只能证明本地测试窗口可操作，不能证明真实客服页的每一行都被正确归为客服或我方。未观察到真实误发。
- 原因：目前按可见区域和文字中心位置分类，长气泡、侧栏和时间标签都可能改变判断；已有部分控件文字时不会再用截图补齐。
- 处理：默认只读；先探测，再将双方样本对照屏幕。未校准不启用发送。
- 预防（写进规则）：按使用指南第 5 步，布局或缩放改变后重新核对；任何漏读或方向错误都阻塞发送。
- 版本节点：2026-12-20 本地首版，目录未初始化 Git，无 commit/tag。

## 2026-12-20｜P001｜入口启动报 TypeScript 语法错误（已修复）

- 现象：Node.js 22.23.4 执行 `node src/index.ts` 时在加载阶段报 `ERR_UNSUPPORTED_TYPESCRIPT_SYNTAX`，提示不支持构造参数属性。
- 原因：当前命令只移除类型标记，不能将构造参数属性转换为运行时代码。
- 处理：将对话客户端改为普通函数和闭包保存会话，不依赖额外编译。`npm test` 已通过 6/6，包含该模块的实际导入和模拟调用，不代表线上接口已验证。
- 预防（自动检查）：保留 `npm test` 对目标和对话模块的原生导入；提交前用同一 Node 版本执行，不只看编辑器类型提示。
- 版本节点：2026-12-20 本地首版，目录未初始化 Git，无 commit/tag。