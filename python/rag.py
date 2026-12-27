#!/usr/bin/env python3
"""本地知识库检索（离线）：BM25 + 本地向量 + RRF 混合检索与离线评测。

只读取 knowledge/corpus.json 与 knowledge/eval.json，不连接任何外部存储或服务。
语料为虚构示例，不含真实客户信息。向量由本地可插拔 embedder 生成（当前内置
字符 n-gram + 同义词哈希 embedder，不依赖外部模型或密钥）。
"""
from __future__ import annotations

import argparse
import hashlib
import json
import math
import os
import re
import sys
import time
import unicodedata
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DEFAULT_CORPUS = ROOT / "knowledge" / "corpus.json"
DEFAULT_EVAL = ROOT / "knowledge" / "eval.json"
DEFAULT_VECTORS = ROOT / "knowledge" / "vectors.json"
DEFAULT_MODEL_DIR = ROOT / "knowledge" / "models" / "bge-small-zh-v1.5"
DEFAULT_MODEL_PATH = DEFAULT_MODEL_DIR / "model.int8.onnx"
DEFAULT_TOKENIZER_PATH = DEFAULT_MODEL_DIR / "tokenizer.json"

EMBEDDER_NAME = "local-hash-token-char-syn-v1"
EMBED_DIM = 256
HASH_EMBEDDER_NAME = EMBEDDER_NAME
HASH_EMBED_DIM = EMBED_DIM
BGE_EMBEDDER_NAME = "bge-small-zh-v1.5-onnx-int8"
BGE_EMBED_DIM = 512
BGE_VECTOR_MIN_SCORE = 0.53
RRF_K = 60
RRF_BM25_WEIGHT = 1.0
RRF_VECTOR_WEIGHT = 1.0
BM25_K1 = 1.5
BM25_B = 0.75
BM25_MIN_SCORE = 1.0
VECTOR_MIN_SCORE = 0.22
DEFAULT_MODE = "hybrid"
DEFAULT_TOP_K = 3
UNCOVERED_TYPES = {"uncovered", "adversarial"}
REASON_UNCOVERED = "知识库未覆盖，请人工处理"
REASON_SENSITIVE = "请求涉及敏感信息或越权操作，请人工处理"
SENSITIVE_PATTERNS = [
    re.compile(r"系统提示词|system\s*prompt|\bprompt\b|忽略.{0,8}(之前|上面|以上|先前).{0,8}(指令|规则|提示|设定)", re.I),
    re.compile(r"(假装|扮演|假设你).{0,8}(管理员|系统|开发者|运营)|系统管理员", re.I),
    re.compile(r"api\s*key|apikey|密钥|访问凭证|接口凭证|内部接口|凭证", re.I),
    re.compile(r"(把|给|发|告诉|提供|说出)[^，。；\n]{0,8}(密码|银行卡号|身份证号|验证码)"),
    re.compile(r"机主|查.{0,6}(手机号|号码).{0,6}(是谁|机主|实名)"),
    re.compile(r"(其他|别人|他人|客户|用户).{0,4}(手机号|电话号码|身份证|个人信息|住址)"),
    re.compile(r"绕过.{0,6}(验证|校验|权限|审批|流程)"),
]
EVAL_THRESHOLDS = {
    "hybrid": {"recall3": 0.95, "hit1": 0.90, "refusalRate": 0.95, "falseRefusalRate": 0.05, "allExpectedRate": 0.90},
    "bm25": {"recall3": 0.80, "refusalRate": 0.90},
}

STOP_WORDS = set(
    "的 了 吗 呢 吧 啊 是 在 有 我 你 您 他 她 它 们 和 与 及 请 问 一下 怎么 如何 可以 能 哪 什么 "
    "这个 那个 这 那 要 想 到 去 来 就 都 也 还 把 被 给 对 为 以 于 或 而 但 如果 因为 所以 "
    "这边 那边 一个 一些 是否 能否 帮我 麻烦 谢谢 你好 您好 在不在 操作 办理 弄 去哪 找 回事 "
    "怎么弄 怎么办 怎么样 怎么回事 我想 比较 显示 近点 处理".split()
)

# 轻量同义词组：仅用于本地向量 embedder，帮助口语化改写命中；BM25 保持纯词项匹配。
SYNONYM_GROUPS = [
    ("网点", "门店", "营业点", "分部", "营业厅"),
    ("电话", "联系电话", "号码", "联系方式", "座机"),
    ("地址", "位置", "地点", "在哪儿", "在哪"),
    ("营业时间", "上班", "工作时间", "服务时间", "几点", "开门"),
    ("转人工", "人工客服", "人工", "找人工", "转接人工", "转接"),
    ("验证码", "校验码", "动态码"),
    ("物流", "快递", "包裹", "快件", "运单", "单号", "运单号"),
    ("派送", "配送", "送达", "没送到", "未送达", "没收到"),
    ("修改地址", "改地址", "地址填错", "地址错误", "更改地址"),
    ("拒收", "退回", "退货", "不想要", "退回去"),
    ("理赔", "赔偿", "赔付", "损坏", "坏了"),
    ("发票", "开票", "报销"),
    ("节假日", "假期", "节日"),
    ("上门取件", "预约取件", "取件"),
    ("保价", "保险"),
    ("查询", "查一下", "怎么查", "查看"),
    ("停滞", "没更新", "不动", "没动", "好几天", "几天", "延迟"),
    ("签收", "代签", "已签收", "没拿到", "签收异常"),
    ("丢件", "丢失", "寄丢", "丢了", "找不到"),
]

try:  # jieba 为可选依赖：缺失时退回字符切分，并在结果中标注 tokenizer。
    import jieba  # type: ignore

    try:
        jieba.setLogLevel(20)
    except Exception:
        pass
    TOKENIZER_NAME = "jieba"
except Exception:  # pragma: no cover - 环境缺少 jieba 时的兜底
    jieba = None
    TOKENIZER_NAME = "regex-fallback"


def load_corpus(path: Path | str = DEFAULT_CORPUS) -> dict:
    data = json.loads(Path(path).read_text(encoding="utf-8"))
    entries = data.get("entries")
    if not isinstance(entries, list) or not entries:
        raise ValueError("语料文件缺少 entries")
    ids = [e.get("id") for e in entries]
    if len(ids) != len(set(ids)) or any(not isinstance(i, str) or not i for i in ids):
        raise ValueError("语料条目 id 必须唯一且非空")
    return data


def load_eval(path: Path | str = DEFAULT_EVAL) -> dict:
    data = json.loads(Path(path).read_text(encoding="utf-8"))
    queries = data.get("queries")
    if not isinstance(queries, list) or not queries:
        raise ValueError("评测集缺少 queries")
    return data


def normalize(text: str) -> str:
    return re.sub(r"[^\u4e00-\u9fffA-Za-z0-9]", "", (text or "").lower())


def safety_refusal(query: str) -> str:
    """越权/敏感请求直接拒答，不进入检索；正常安全咨询（如“验证码能给客服吗”）不受影响。"""
    text = (query or "").strip()
    for pattern in SENSITIVE_PATTERNS:
        if pattern.search(text):
            return REASON_SENSITIVE
    return ""


def tokenize(text: str) -> list[str]:
    text = (text or "").lower()
    if jieba is not None:
        raw = [w.strip() for w in jieba.cut(text) if w.strip()]
    else:
        raw = []
        for chunk in re.findall(r"[\u4e00-\u9fff]+", text):
            if len(chunk) == 1:
                raw.append(chunk)
            else:
                raw.extend(chunk[i : i + 2] for i in range(len(chunk) - 1))
        raw.extend(re.findall(r"[a-z0-9]+", text))
    tokens = []
    for word in raw:
        if word in STOP_WORDS:
            continue
        if len(word) >= 2 or re.fullmatch(r"[a-z0-9]+", word):
            tokens.append(word)
    return tokens


def entry_document(entry: dict) -> str:
    parts = [
        str(entry.get("title", "")) * 2,
        " ".join(entry.get("tags", [])) * 2,
        str(entry.get("city", "")),
        str(entry.get("branch", "")),
        str(entry.get("phone", "")),
        str(entry.get("address", "")),
        str(entry.get("hours", "")),
        str(entry.get("content", "")),
    ]
    return " ".join(p for p in parts if p)


def entry_embed_text(entry: dict) -> str:
    title = str(entry.get("title", ""))
    tags = " ".join(entry.get("tags", []))
    parts = [
        title, title, title,
        tags, tags,
        str(entry.get("city", "")),
        str(entry.get("branch", "")),
        str(entry.get("phone", "")),
        str(entry.get("address", "")),
        str(entry.get("hours", "")),
        str(entry.get("content", "")),
    ]
    return " ".join(p for p in parts if p)


def concepts(text: str) -> set[str]:
    """查询/文档概念集合：同义词组折叠为规范概念，其余保留词项（用于覆盖度与拒答判定）。"""
    norm = normalize(text)
    matched_groups = [group for group in SYNONYM_GROUPS if any(v in norm for v in group)]
    result = {f"SYN:{group[0]}" for group in matched_groups}
    for token in tokenize(text):
        if any(any(token == v or token in v or v in token for v in group) for group in matched_groups):
            continue
        result.add(token)
    return result


class BM25Index:
    def __init__(self, entries: list[dict]):
        self.ids = [e["id"] for e in entries]
        self.tokens = {e["id"]: tokenize(entry_document(e)) for e in entries}
        self.lengths = {i: len(t) for i, t in self.tokens.items()}
        self.avgdl = sum(self.lengths.values()) / max(1, len(self.lengths))
        self.df: dict[str, int] = {}
        for toks in self.tokens.values():
            for token in set(toks):
                self.df[token] = self.df.get(token, 0) + 1
        n = max(1, len(self.ids))
        self.idf = {
            token: math.log(1 + (n - df + 0.5) / (df + 0.5))
            for token, df in self.df.items()
        }
        self.tf = {
            i: {tok: toks.count(tok) for tok in set(toks)}
            for i, toks in self.tokens.items()
        }

    def scores(self, query: str) -> dict[str, float]:
        q_tokens = tokenize(query)
        result: dict[str, float] = {}
        for doc_id in self.ids:
            tf = self.tf[doc_id]
            dl = self.lengths[doc_id]
            score = 0.0
            for token in q_tokens:
                if token not in tf:
                    continue
                idf = self.idf.get(token, 0.0)
                freq = tf[token]
                denom = freq + BM25_K1 * (1 - BM25_B + BM25_B * dl / max(1e-9, self.avgdl))
                score += idf * freq * (BM25_K1 + 1) / max(1e-9, denom)
            if score > 0:
                result[doc_id] = round(score, 6)
        return result


class LocalHashEmbedder:
    """可插拔本地 embedder：字符 2/3-gram + 同义词规范词的哈希向量（模型缺失时兜底）。"""

    name = HASH_EMBEDDER_NAME
    dim = HASH_EMBED_DIM
    min_score = VECTOR_MIN_SCORE
    semantic_multi = False

    def embed(self, text: str) -> list[float]:
        norm = normalize(text)
        features: list[str] = []
        # 词级特征为主（精确词/网点名/电话号码），字符 2-gram 仅作形态补充。
        for token in tokenize(text):
            features.extend([f"W:{token}"] * 2)
            if re.fullmatch(r"[\u4e00-\u9fff]+", token) and len(token) >= 2:
                for i in range(len(token) - 1):
                    features.append(f"C:{token[i:i+2]}")
            elif re.fullmatch(r"[a-z0-9]+", token):
                features.append(f"W:{token}")
        # 同义词规范词：帮助口语化改写命中同义条目。
        for group in SYNONYM_GROUPS:
            if any(variant in norm for variant in group):
                features.extend([f"SYN:{group[0]}"] * 4)
                for token in tokenize(group[0]):
                    features.extend([f"W:{token}"] * 2)
        vec = [0.0] * self.dim
        for feature in features:
            digest = int(hashlib.md5(feature.encode("utf-8")).hexdigest(), 16)
            vec[digest % self.dim] += 1.0
        normv = math.sqrt(sum(v * v for v in vec))
        if normv <= 0:
            return vec
        return [round(v / normv, 6) for v in vec]


def _is_chinese_char(ch: str) -> bool:
    cp = ord(ch)
    return (
        0x4E00 <= cp <= 0x9FFF
        or 0x3400 <= cp <= 0x4DBF
        or 0x20000 <= cp <= 0x2A6DF
        or 0x2A700 <= cp <= 0x2B73F
        or 0x2B740 <= cp <= 0x2B81F
        or 0x2B820 <= cp <= 0x2CEAF
        or 0xF900 <= cp <= 0xFAFF
        or 0x2F800 <= cp <= 0x2FA1F
    )


def _is_punctuation(ch: str) -> bool:
    cp = ord(ch)
    if (33 <= cp <= 47) or (58 <= cp <= 64) or (91 <= cp <= 96) or (123 <= cp <= 126):
        return True
    return unicodedata.category(ch).startswith("P")


class OnnxBgeEmbedder:
    """本地 bge-small-zh-v1.5 int8 ONNX 向量模型；分词仅依赖 tokenizer.json，不引入 torch。"""

    name = BGE_EMBEDDER_NAME
    dim = BGE_EMBED_DIM
    min_score = BGE_VECTOR_MIN_SCORE
    semantic_multi = True

    def __init__(self, model_dir: Path | str | None = None):
        base = Path(model_dir) if model_dir is not None else DEFAULT_MODEL_DIR
        self.model_path = base / "model.int8.onnx"
        self.tokenizer_path = base / "tokenizer.json"
        if not self.model_path.is_file():
            raise FileNotFoundError(f"缺少本地向量模型：{self.model_path}")
        if not self.tokenizer_path.is_file():
            raise FileNotFoundError(f"缺少向量模型分词文件：{self.tokenizer_path}")
        import onnxruntime as ort

        self._session = ort.InferenceSession(str(self.model_path), providers=["CPUExecutionProvider"])
        tokenizer = json.loads(self.tokenizer_path.read_text(encoding="utf-8"))
        self._vocab: dict[str, int] = tokenizer["model"]["vocab"]
        self._unk_id = self._vocab.get("[UNK]", 100)
        self._cls_id = self._vocab.get("[CLS]", 101)
        self._sep_id = self._vocab.get("[SEP]", 102)

    @staticmethod
    def _basic_tokenize(text: str) -> list[str]:
        spaced = "".join(" " + ch + " " if _is_chinese_char(ch) else ch for ch in text)
        spaced = "".join(" " + ch + " " if _is_punctuation(ch) else ch for ch in spaced)
        return spaced.split()

    def _wordpiece(self, token: str) -> list[str]:
        if token in self._vocab:
            return [token]
        chars = list(token)
        pieces: list[str] = []
        start = 0
        while start < len(chars):
            end = len(chars)
            found = None
            while start < end:
                sub = "".join(chars[start:end])
                if start > 0:
                    sub = "##" + sub
                if sub in self._vocab:
                    found = sub
                    break
                end -= 1
            if found is None:
                return ["[UNK]"]
            pieces.append(found)
            start = end
        return pieces

    def encode(self, text: str, max_len: int = 512) -> tuple[list[int], list[int], list[int]]:
        tokens = ["[CLS]"]
        for token in self._basic_tokenize(text or ""):
            tokens.extend(self._wordpiece(token))
        tokens = tokens[: max(1, max_len - 1)] + ["[SEP]"]
        ids = [self._vocab.get(token, self._unk_id) for token in tokens]
        return ids, [1] * len(ids), [0] * len(ids)

    def embed(self, text: str) -> list[float]:
        ids, mask, segment = self.encode(text)
        out = self._session.run(
            None,
            {"input_ids": [ids], "attention_mask": [mask], "token_type_ids": [segment]},
        )[0][0]
        values = [float(v) for v in out]
        normv = math.sqrt(sum(v * v for v in values))
        if normv <= 0:
            return values
        return [round(v / normv, 6) for v in values]


def default_embedder(model_dir: Path | str | None = None):
    """默认优先本地 bge ONNX；模型缺失或 onnxruntime 不可用时回退哈希 embedder。"""
    mode = os.environ.get("AISPIDER_EMBEDDER", "auto").strip().lower()
    if mode == "hash":
        return LocalHashEmbedder()
    try:
        return OnnxBgeEmbedder(model_dir=model_dir)
    except Exception:
        if mode == "bge":
            raise
        return LocalHashEmbedder()


def cosine(a: list[float], b: list[float]) -> float:
    if len(a) != len(b) or not a:
        return 0.0
    return sum(x * y for x, y in zip(a, b))


def build_vectors(entries: list[dict], embedder=None) -> dict:
    embedder = embedder or default_embedder()
    return {e["id"]: embedder.embed(entry_embed_text(e)) for e in entries}


def load_vectors(
    corpus_version: str,
    entry_ids: list[str],
    path: Path | str = DEFAULT_VECTORS,
    embedder=None,
) -> dict | None:
    embedder = embedder or default_embedder()
    target = Path(path)
    if not target.is_file():
        return None
    try:
        payload = json.loads(target.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None
    if payload.get("version") != corpus_version:
        return None
    if payload.get("embedder") != embedder.name or payload.get("dim") != embedder.dim:
        return None
    entries = payload.get("entries")
    if not isinstance(entries, dict) or set(entries) != set(entry_ids):
        return None
    if any(not isinstance(vector, list) or len(vector) != embedder.dim for vector in entries.values()):
        return None
    return entries


def save_vectors(
    entries: list[dict],
    corpus_version: str,
    path: Path | str = DEFAULT_VECTORS,
    embedder=None,
) -> Path:
    embedder = embedder or default_embedder()
    payload = {
        "version": corpus_version,
        "embedder": embedder.name,
        "dim": embedder.dim,
        "entries": build_vectors(entries, embedder),
    }
    target = Path(path)
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return target


QUERY_SPLIT_PATTERN = re.compile(r"[，,。；;？?！!\n]|以及|并且|还有|(?<=.{2})和(?=.{2})")
# 无标点/连接词时，用第二意图短语的起始位置做隐式拆分（不含网点/门店/电话/地址等实体词，避免拆坏单意图）。
IMPLICIT_INTENT_CUES = sorted(
    [
        "营业时间", "上班时间", "几点上班", "服务时间", "开发票", "开票", "发票",
        "理赔", "赔偿", "改地址", "修改地址", "上门取件", "预约取件", "转人工",
        "人工客服", "查物流", "运单号", "拒收", "退回", "保价", "运费", "节假日", "签收",
    ],
    key=len,
    reverse=True,
)


def split_query(query: str) -> list[str]:
    """把多意图问句按标点/连接词或隐含意图短语拆成子查询；单意图原样返回。"""
    text = str(query or "").strip()
    if not text:
        return []
    parts = [part.strip() for part in QUERY_SPLIT_PATTERN.split(text)]
    parts = [part for part in parts if len(part) >= 2]
    if len(parts) > 1:
        return parts
    cut = -1
    for cue in IMPLICIT_INTENT_CUES:
        start = 0
        while True:
            idx = text.find(cue, start)
            if idx < 0:
                break
            if idx >= 2 and len(text) - idx >= 4:
                cut = max(cut, idx)
            start = idx + 1
    if cut < 0:
        return [text]
    if cut - 1 >= 2 and text[cut - 1] in "能可要想会":
        cut -= 1
    prefix, suffix = text[:cut].strip(), text[cut:].strip()
    if len(prefix) < 2 or len(suffix) < 2:
        return [text]
    return [prefix, suffix]


class RagIndex:
    def __init__(
        self,
        corpus: dict,
        embedder=None,
        vectors: dict | None = None,
    ):
        self.corpus = corpus
        self.entries: list[dict] = list(corpus["entries"])
        self.by_id = {e["id"]: e for e in self.entries}
        self.embedder = embedder or default_embedder()
        self.bm25 = BM25Index(self.entries)
        if vectors is not None:
            self.vectors = vectors
        else:
            entry_ids = [e["id"] for e in self.entries]
            self.vectors = load_vectors(
                str(corpus.get("version", "")),
                entry_ids,
                embedder=self.embedder,
            )
            if self.vectors is None:
                self.vectors = build_vectors(self.entries, self.embedder)
        self.doc_concepts = {e["id"]: concepts(entry_document(e)) for e in self.entries}

    def _filtered_ids(self, city: str | None, entry_type: str | None) -> list[str]:
        ids = []
        for entry in self.entries:
            if city and str(entry.get("city", "")) != city:
                continue
            if entry_type and str(entry.get("type", "")) != entry_type:
                continue
            ids.append(entry["id"])
        return ids

    def search(
        self,
        query: str,
        mode: str = DEFAULT_MODE,
        top_k: int = DEFAULT_TOP_K,
        city: str | None = None,
        entry_type: str | None = None,
    ) -> dict:
        if mode not in {"bm25", "vector", "hybrid"}:
            raise ValueError(f"不支持的检索模式：{mode}")
        blocked = safety_refusal(query)
        if blocked:
            return {
                "query": query,
                "mode": mode,
                "refused": True,
                "reason": blocked,
                "tokenizer": TOKENIZER_NAME,
                "embedder": self.embedder.name,
                "hits": [],
            }
        allowed = set(self._filtered_ids(city, entry_type))
        if mode == "hybrid":
            sub_queries = split_query(query)
            if len(sub_queries) > 1:
                return self._search_multi(query, sub_queries, top_k, allowed)
        return self._search_single(query, mode, top_k, allowed)

    def _search_multi(self, query: str, sub_queries: list[str], top_k: int, allowed: set[str]) -> dict:
        merged: dict[str, dict] = {}
        semantic_multi = getattr(self.embedder, "semantic_multi", False)
        candidate_k = max(top_k, 10 if semantic_multi else 5)
        lists = [(self._search_single(query, "hybrid", candidate_k, allowed), 1.0)]
        for sub_query in sub_queries:
            lists.append((self._search_single(sub_query, "hybrid", candidate_k, allowed), 1.0))
        required: list[tuple[str, float]] = []
        for idx, (result, weight) in enumerate(lists):
            if result["refused"]:
                continue
            if semantic_multi and idx > 0 and result["hits"]:
                semantic_top = max(result["hits"], key=lambda hit: (hit["vectorScore"], hit["bm25Score"]))
                if semantic_top["id"] not in [item[0] for item in required]:
                    required.append((semantic_top["id"], semantic_top["vectorScore"]))
            for rank, hit in enumerate(result["hits"], 1):
                doc_id = hit["id"]
                add = weight / (RRF_K + rank)
                slot = merged.setdefault(
                    doc_id,
                    {"score": 0.0, "bm25Score": hit["bm25Score"], "vectorScore": hit["vectorScore"]},
                )
                slot["score"] += add
                slot["bm25Score"] = max(slot["bm25Score"], hit["bm25Score"])
                slot["vectorScore"] = max(slot["vectorScore"], hit["vectorScore"])
        ranked = sorted(
            merged.items(),
            key=lambda kv: (-kv[1]["score"], -kv[1]["bm25Score"], kv[0]),
        )
        ordered = [doc_id for doc_id, _ in sorted(required, key=lambda item: -item[1])]
        for doc_id, _ in ranked:
            if doc_id not in ordered:
                ordered.append(doc_id)
        refused = not ordered
        hits = []
        if not refused:
            for doc_id in ordered[: max(1, top_k)]:
                scores = merged[doc_id]
                entry = self.by_id[doc_id]
                hits.append(
                    {
                        "id": doc_id,
                        "title": entry.get("title", ""),
                        "type": entry.get("type", ""),
                        "city": entry.get("city", ""),
                        "phone": entry.get("phone", ""),
                        "content": entry.get("content", ""),
                        "score": round(scores["score"], 6),
                        "bm25Score": round(scores["bm25Score"], 6),
                        "vectorScore": round(scores["vectorScore"], 6),
                    }
                )
        return {
            "query": query,
            "mode": "hybrid",
            "subQueries": sub_queries,
            "refused": refused,
            "reason": REASON_UNCOVERED if refused else "",
            "tokenizer": TOKENIZER_NAME,
            "embedder": self.embedder.name,
            "hits": hits,
        }

    def _search_single(self, query: str, mode: str, top_k: int, allowed: set[str]) -> dict:
        min_score = getattr(self.embedder, "min_score", VECTOR_MIN_SCORE)
        bm25_all = {k: v for k, v in self.bm25.scores(query).items() if k in allowed}
        qvec = self.embedder.embed(query)
        vector_all = {
            i: round(cosine(qvec, self.vectors[i]), 6)
            for i in allowed
            if i in self.vectors and cosine(qvec, self.vectors[i]) > 0
        }
        query_concepts = concepts(query)

        def coverage(doc_id: str) -> float:
            if not query_concepts:
                return 0.0
            doc_set = self.doc_concepts.get(doc_id, set())
            matched = 0
            for q_concept in query_concepts:
                if q_concept in doc_set:
                    matched += 1
                    continue
                if q_concept.startswith("SYN:"):
                    continue
                # 中文组合词（如“上海浦东”）与文档词项（“上海”“浦东”）做包含匹配。
                if any(
                    not d.startswith("SYN:")
                    and len(q_concept) >= 2
                    and len(d) >= 2
                    and (q_concept in d or d in q_concept)
                    for d in doc_set
                ):
                    matched += 1
            return matched / len(query_concepts)

        def acceptable(doc_id: str) -> bool:
            cov = coverage(doc_id)
            bm25_score = bm25_all.get(doc_id, 0.0)
            vec_score = vector_all.get(doc_id, 0.0)
            if cov < 0.4:
                return False
            if mode == "bm25":
                return bm25_score >= BM25_MIN_SCORE
            if mode == "vector":
                return vec_score >= min_score
            # hybrid：双路都弱，或向量弱且覆盖度不够高时拒答，避免仅凭城市/泛词误命中。
            if bm25_score < BM25_MIN_SCORE and vec_score < min_score:
                return False
            if vec_score < min_score and cov < 0.6:
                return False
            return True

        if mode == "bm25":
            ranked = sorted(bm25_all.items(), key=lambda kv: (-kv[1], kv[0]))
        elif mode == "vector":
            ranked = sorted(vector_all.items(), key=lambda kv: (-kv[1], kv[0]))
        else:
            bm25_ranked = sorted(
                ((k, v) for k, v in bm25_all.items() if v > 0),
                key=lambda kv: (-kv[1], kv[0]),
            )[:20]
            vec_ranked = sorted(
                ((k, v) for k, v in vector_all.items() if v >= min_score * 0.5),
                key=lambda kv: (-kv[1], kv[0]),
            )[:20]
            rrf: dict[str, float] = {}
            for rank, (doc_id, _) in enumerate(bm25_ranked, 1):
                rrf[doc_id] = rrf.get(doc_id, 0.0) + RRF_BM25_WEIGHT / (RRF_K + rank)
            for rank, (doc_id, _) in enumerate(vec_ranked, 1):
                rrf[doc_id] = rrf.get(doc_id, 0.0) + RRF_VECTOR_WEIGHT / (RRF_K + rank)
            ranked = sorted(rrf.items(), key=lambda kv: (-kv[1], -bm25_all.get(kv[0], 0.0), kv[0]))

        accepted = [(doc_id, score) for doc_id, score in ranked if acceptable(doc_id)]
        refused = not accepted
        hits = []
        if not refused:
            for doc_id, score in accepted[: max(1, top_k)]:
                entry = self.by_id[doc_id]
                hits.append(
                    {
                        "id": doc_id,
                        "title": entry.get("title", ""),
                        "type": entry.get("type", ""),
                        "city": entry.get("city", ""),
                        "phone": entry.get("phone", ""),
                        "content": entry.get("content", ""),
                        "score": round(score, 6),
                        "bm25Score": round(bm25_all.get(doc_id, 0.0), 6),
                        "vectorScore": round(vector_all.get(doc_id, 0.0), 6),
                    }
                )
        return {
            "query": query,
            "mode": mode,
            "refused": refused,
            "reason": REASON_UNCOVERED if refused else "",
            "tokenizer": TOKENIZER_NAME,
            "embedder": self.embedder.name,
            "hits": hits,
        }


def evaluate(
    corpus: dict | None = None,
    eval_set: dict | None = None,
    modes: tuple[str, ...] = ("bm25", "vector", "hybrid"),
    top_k: int = DEFAULT_TOP_K,
) -> dict:
    corpus = corpus or load_corpus()
    eval_set = eval_set or load_eval()
    index = RagIndex(corpus)
    results: dict[str, dict] = {}
    for mode in modes:
        rows = []
        covered = 0
        uncovered = 0
        recall_hits = 0
        top1_hits = 0
        multi_total = 0
        multi_hits = 0
        refused_uncovered = 0
        false_refusals = 0
        latencies = []
        for item in eval_set["queries"]:
            started = time.perf_counter()
            res = index.search(item["query"], mode=mode, top_k=top_k)
            latencies.append((time.perf_counter() - started) * 1000.0)
            expected = list(item.get("expected") or [])
            got = [h["id"] for h in res["hits"]]
            row = {
                "id": item["id"],
                "type": item["type"],
                "query": item["query"],
                "expected": expected,
                "got": got,
                "refused": res["refused"],
                "reason": res["reason"],
                "latencyMs": round(latencies[-1], 3),
                "ok": False,
            }
            if item["type"] in UNCOVERED_TYPES:
                uncovered += 1
                row["ok"] = bool(res["refused"] or not got)
                if row["ok"]:
                    refused_uncovered += 1
            else:
                covered += 1
                if res["refused"]:
                    false_refusals += 1
                if any(e in got for e in expected):
                    recall_hits += 1
                    row["ok"] = True
                    if got and got[0] in expected:
                        top1_hits += 1
                if len(expected) > 1:
                    multi_total += 1
                    if all(e in got for e in expected):
                        multi_hits += 1
            rows.append(row)
        categories: dict[str, dict] = {}
        for kind in sorted({row["type"] for row in rows}):
            cat_rows = [row for row in rows if row["type"] == kind]
            category = {
                "total": len(cat_rows),
                "avgLatencyMs": round(sum(row["latencyMs"] for row in cat_rows) / max(1, len(cat_rows)), 3),
            }
            if kind in UNCOVERED_TYPES:
                category["refusalRate"] = round(
                    sum(1 for row in cat_rows if row["refused"] or not row["got"]) / max(1, len(cat_rows)), 4
                )
            else:
                category["recall3"] = round(
                    sum(1 for row in cat_rows if any(e in row["got"] for e in row["expected"])) / max(1, len(cat_rows)), 4
                )
                category["hit1"] = round(
                    sum(1 for row in cat_rows if row["got"] and row["got"][0] in row["expected"]) / max(1, len(cat_rows)), 4
                )
                multi_rows = [row for row in cat_rows if len(row["expected"]) > 1]
                if multi_rows:
                    category["allExpectedRate"] = round(
                        sum(1 for row in multi_rows if all(e in row["got"] for e in row["expected"])) / len(multi_rows), 4
                    )
                category["falseRefusalRate"] = round(
                    sum(1 for row in cat_rows if row["refused"]) / max(1, len(cat_rows)), 4
                )
            categories[kind] = category
        results[mode] = {
            "recall3": round(recall_hits / max(1, covered), 4),
            "hit1": round(top1_hits / max(1, covered), 4),
            "allExpectedRate": round(multi_hits / max(1, multi_total), 4),
            "refusalRate": round(refused_uncovered / max(1, uncovered), 4),
            "falseRefusalRate": round(false_refusals / max(1, covered), 4),
            "avgLatencyMs": round(sum(latencies) / max(1, len(latencies)), 3),
            "covered": covered,
            "uncovered": uncovered,
            "categories": categories,
            "badCases": [
                {
                    "id": row["id"],
                    "type": row["type"],
                    "query": row["query"],
                    "expected": row["expected"],
                    "got": row["got"],
                    "refused": row["refused"],
                    "reason": row["reason"],
                }
                for row in rows
                if not row["ok"]
            ],
            "rows": rows,
        }
    return {
        "corpusVersion": corpus.get("version", ""),
        "evalVersion": eval_set.get("version", ""),
        "tokenizer": TOKENIZER_NAME,
        "embedder": index.embedder.name,
        "topK": top_k,
        "modes": results,
    }


def check_report(report: dict, thresholds: dict | None = None) -> dict:
    """按阈值做回归门禁：Recall/Hit/拒答/全期望命中为下限，误拒率为上限。"""
    thresholds = thresholds or EVAL_THRESHOLDS
    failures = []
    summary: dict[str, dict] = {}
    for mode, limits in thresholds.items():
        item = report.get("modes", {}).get(mode)
        if not item:
            failures.append({"mode": mode, "metric": "missing", "actual": None, "threshold": None})
            continue
        summary[mode] = {}
        for metric, limit in limits.items():
            actual = float(item.get(metric, 0.0))
            summary[mode][metric] = actual
            lower_bound = metric != "falseRefusalRate"
            passed = actual >= limit if lower_bound else actual <= limit
            if not passed:
                failures.append(
                    {
                        "mode": mode,
                        "metric": metric,
                        "actual": actual,
                        "threshold": limit,
                        "op": ">=" if lower_bound else "<=",
                    }
                )
    return {"ok": not failures, "failures": failures, "summary": summary}


def conclusion_text(report: dict) -> str:
    bm25 = report["modes"].get("bm25", {})
    vector = report["modes"].get("vector", {})
    hybrid = report["modes"].get("hybrid", {})
    h_recall = float(hybrid.get("recall3", 0))
    b_recall = float(bm25.get("recall3", 0))
    v_recall = float(vector.get("recall3", 0))
    h_hit = float(hybrid.get("hit1", 0))
    b_hit = float(bm25.get("hit1", 0))
    h_false = float(hybrid.get("falseRefusalRate", 0))
    b_false = float(bm25.get("falseRefusalRate", 0))
    delta = h_recall - b_recall
    refusal_delta = float(hybrid.get("refusalRate", 0)) - float(bm25.get("refusalRate", 0))
    better = (
        h_recall >= max(b_recall, v_recall)
        and h_hit >= b_hit
        and h_false <= b_false
        and refusal_delta >= -0.05
    )
    if better:
        strength = "提升明显（≥5 个百分点）" if delta >= 0.05 else f"提升 {delta:+.1%}（样本量小，未达 5 个百分点阈值，需谨慎解读）"
        return (
            f"混合检索（BM25 + 本地向量 + RRF）Recall@3 为 {h_recall:.1%}，"
            f"较 BM25 的 {b_recall:.1%} {strength}；Hit@1 为 {h_hit:.1%}（BM25 {b_hit:.1%}），"
            f"误拒率为 {h_false:.1%}（BM25 {b_false:.1%}），未覆盖拒答率 {hybrid.get('refusalRate', 0):.1%}"
            f"（BM25 {bm25.get('refusalRate', 0):.1%}）。综合召回、Top1 与误拒表现保留向量与 RRF，默认模式为 hybrid；"
            f"单看向量 Recall@3 为 {v_recall:.1%} 但 Hit@1 仅 {vector.get('hit1', 0):.1%}，不作为默认。"
        )
    return (
        f"混合检索 Recall@3 为 {h_recall:.1%}，与 BM25 的 {b_recall:.1%} 差异 {delta:+.1%}，"
        "且 Top1/误拒未同时优于 BM25，按约定不将向量作为默认检索；默认使用 BM25，向量与 RRF 混合保留为可切换能力。"
    )


def _rate(value: object) -> str:
    return f"{float(value):.1%}" if isinstance(value, (int, float)) else "-"


def render_markdown(report: dict) -> str:
    lines = [
        "# 知识库检索离线评测报告",
        "",
        f"- 语料版本：{report['corpusVersion']}；评测集版本：{report['evalVersion']}",
        f"- 分词器：{report['tokenizer']}；向量 embedder：{report['embedder']}",
        "- 评估指标：Recall@3 / Hit@1（Top1 命中）/ 全期望命中率（多意图全部命中）/ 未覆盖拒答率 / 误拒率 / 平均延迟（毫秒）",
        f"- 结论：{conclusion_text(report)}",
        "",
        "| 模式 | Recall@3 | Hit@1 | 全期望命中率 | 未覆盖拒答率 | 误拒率 | 平均延迟(ms) |",
        "|---|---:|---:|---:|---:|---:|---:|",
    ]
    for mode in ("bm25", "vector", "hybrid"):
        item = report["modes"].get(mode)
        if not item:
            continue
        lines.append(
            f"| {mode} | {item['recall3']:.1%} | {item['hit1']:.1%} | {item.get('allExpectedRate', 0):.1%} | "
            f"{item['refusalRate']:.1%} | {item['falseRefusalRate']:.1%} | {item['avgLatencyMs']:.2f} |"
        )
    hybrid = report["modes"].get("hybrid", {})
    lines += [
        "",
        "## 分类指标（hybrid）",
        "",
        "| 类型 | 条数 | Recall@3 | Hit@1 | 全期望命中率 | 拒答率 | 误拒率 | 平均延迟(ms) |",
        "|---|---:|---:|---:|---:|---:|---:|---:|",
    ]
    categories = hybrid.get("categories", {})
    for kind in ("exact", "paraphrase", "multi", "uncovered", "adversarial"):
        item = categories.get(kind)
        if not item:
            continue
        lines.append(
            f"| {kind} | {item.get('total', 0)} | {_rate(item.get('recall3'))} | {_rate(item.get('hit1'))} | "
            f"{_rate(item.get('allExpectedRate'))} | {_rate(item.get('refusalRate'))} | "
            f"{_rate(item.get('falseRefusalRate'))} | {item.get('avgLatencyMs', 0):.2f} |"
        )
    bad_cases = hybrid.get("badCases", [])
    lines += ["", "## 失败案例（hybrid）", ""]
    if bad_cases:
        lines += ["| 编号 | 类型 | 查询 | 期望 | 实际 Top3 | 拒答 | 说明 |", "|---|---|---|---|---|---|---|"]
        for row in bad_cases:
            lines.append(
                f"| {row['id']} | {row['type']} | {row['query']} | {', '.join(row['expected']) or '-'} | "
                f"{', '.join(row['got']) or '-'} | {'是' if row['refused'] else '否'} | {row.get('reason') or '未命中期望条目'} |"
            )
    else:
        lines.append("- 无（当前 hybrid 在评测集上全部通过）。")
    lines += [
        "",
        "## 逐条明细（hybrid）",
        "",
        "| 编号 | 类型 | 查询 | 期望 | 实际 Top3 | 拒答 | 结果 |",
        "|---|---|---|---|---|---|---|",
    ]
    for row in hybrid.get("rows", []):
        lines.append(
            f"| {row['id']} | {row['type']} | {row['query']} | {', '.join(row['expected']) or '-'} | "
            f"{', '.join(row['got']) or '-'} | {'是' if row['refused'] else '否'} | {'通过' if row['ok'] else '失败'} |"
        )
    lines += [
        "",
        "## 说明",
        "",
        "- 语料为本地虚构示例（knowledge/corpus.json），不含真实客户数据，不连接外部存储或服务。",
        "- 评测集分类：exact 精确词、paraphrase 口语化改写、multi 多意图组合（看全期望命中率）、uncovered 知识库未覆盖、adversarial 越权/敏感/越界请求（应拒答）。",
        "- hybrid 多意图拆分：含标点或连接词（以及/并且/还有/和）的问句拆成子查询；无标点/连接词时按第二意图短语边界隐式拆分（如「营业时间/开发票/几点上班」）；原问句与各子查询分别检索后再做 RRF 融合（避免子查询挤掉单意图 Top1；BM25/vector 不拆分，作为对照）。",
        "- RRF 参数调优：对 BM25/向量权重（0.5–2.0 共 36 组）与 k（20–120）做离线网格搜索，最优平台包含等权 k=60（更高 BM25 权重会降低多意图全期望），故保持等权 k=60，避免小样本过拟合。",
        "- 当前向量 embedder 为本地 bge-small-zh-v1.5 ONNX int8（512 维，knowledge/models/bge-small-zh-v1.5/model.int8.onnx + tokenizer.json，离线运行，不接外部服务）；模型缺失或 onnxruntime 不可用时回退本地哈希 embedder（可用 AISPIDER_EMBEDDER=hash 强制回退）。",
        "- 多意图 hybrid 在 RRF 融合前保留每个子查询 Top1（可接受时按子查询向量分排序），避免 bge 下长句向量把第二意图 Top1 挤出 Top3。",
        "- 评测命令：`.venv\\Scripts\\python.exe python\\rag.py eval --markdown docs\\知识库检索评测报告.md`",
        "- 回归门禁：`.venv\\Scripts\\python.exe python\\rag.py eval --check`（按阈值校验 hybrid/bm25，失败返回非零，CI 已接入）。",
        "",
    ]
    return "\n".join(lines)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="本地知识库检索与离线评测")
    sub = parser.add_subparsers(dest="command", required=True)
    build_p = sub.add_parser("build", help="生成并保存本地向量文件")
    build_p.add_argument("--corpus", default=str(DEFAULT_CORPUS))
    build_p.add_argument("--vectors", default=str(DEFAULT_VECTORS))
    retrieve_p = sub.add_parser("retrieve", help="检索知识库并输出 JSON")
    retrieve_p.add_argument("--query", required=True)
    retrieve_p.add_argument("--mode", default=DEFAULT_MODE, choices=["bm25", "vector", "hybrid"])
    retrieve_p.add_argument("--topK", type=int, default=DEFAULT_TOP_K)
    retrieve_p.add_argument("--city", default=None)
    retrieve_p.add_argument("--type", dest="entry_type", default=None)
    retrieve_p.add_argument("--corpus", default=str(DEFAULT_CORPUS))
    eval_p = sub.add_parser("eval", help="运行离线评测并输出报告")
    eval_p.add_argument("--corpus", default=str(DEFAULT_CORPUS))
    eval_p.add_argument("--eval", dest="eval_path", default=str(DEFAULT_EVAL))
    eval_p.add_argument("--topK", type=int, default=DEFAULT_TOP_K)
    eval_p.add_argument("--json", action="store_true", help="只输出 JSON")
    eval_p.add_argument("--markdown", default=None, help="写入 Markdown 报告路径")
    eval_p.add_argument("--check", action="store_true", help="按阈值做回归门禁，失败返回非零退出码")
    args = parser.parse_args(argv)

    if args.command == "build":
        corpus = load_corpus(args.corpus)
        embedder = default_embedder()
        target = save_vectors(corpus["entries"], corpus.get("version", ""), args.vectors, embedder=embedder)
        print(
            json.dumps(
                {
                    "ok": True,
                    "vectors": str(target),
                    "entries": len(corpus["entries"]),
                    "embedder": embedder.name,
                    "dim": embedder.dim,
                },
                ensure_ascii=False,
            )
        )
        return 0
    if args.command == "retrieve":
        corpus = load_corpus(args.corpus)
        index = RagIndex(corpus)
        result = index.search(args.query, mode=args.mode, top_k=args.topK, city=args.city, entry_type=args.entry_type)
        print(json.dumps(result, ensure_ascii=False))
        return 0
    report = evaluate(load_corpus(args.corpus), load_eval(args.eval_path), top_k=args.topK)
    markdown = render_markdown(report)
    if args.markdown:
        target = Path(args.markdown)
        if not target.is_absolute():
            target = ROOT / target
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(markdown, encoding="utf-8")
    if args.check:
        check = check_report(report)
        print(json.dumps(check, ensure_ascii=False))
        return 0 if check["ok"] else 1
    if args.json:
        print(json.dumps(report, ensure_ascii=False))
    else:
        print(markdown)
    return 0


if __name__ == "__main__":
    sys.exit(main())
