import io
import json
import sys
import unittest
from contextlib import redirect_stdout
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'python'))
import rag


class RagKnowledgeBase(unittest.TestCase):
    def test_corpus_and_eval_are_local_and_complete(self):
        corpus = rag.load_corpus()
        eval_set = rag.load_eval()
        entries = corpus['entries']
        queries = eval_set['queries']
        self.assertTrue(30 <= len(entries) <= 50, len(entries))
        self.assertTrue(20 <= len(queries) <= 30, len(queries))
        self.assertIn('虚构', corpus.get('disclaimer', ''))
        ids = {e['id'] for e in entries}
        for entry in entries:
            self.assertTrue(entry.get('title'))
            self.assertTrue(entry.get('content'))
            self.assertTrue(entry.get('tags'))
        types = [q['type'] for q in queries]
        for kind in ('exact', 'paraphrase', 'uncovered'):
            self.assertGreaterEqual(types.count(kind), 6, kind)
        for query in queries:
            for expected in query.get('expected', []):
                self.assertIn(expected, ids, query['id'])

    def test_jieba_tokenizer_and_concepts(self):
        self.assertEqual(rag.TOKENIZER_NAME, 'jieba')
        self.assertIn('网点', rag.tokenize('上海张江网点电话'))
        self.assertIn('SYN:理赔', rag.concepts('东西坏了能赔吗'))
        self.assertIn('SYN:网点', rag.concepts('我想找门店'))

    def test_exact_branch_query_top_hit_in_all_modes(self):
        index = rag.RagIndex(rag.load_corpus())
        for mode in ('bm25', 'hybrid'):
            result = index.search('上海张江网点电话', mode=mode, top_k=3)
            self.assertFalse(result['refused'], mode)
            self.assertEqual(result['hits'][0]['id'], 'branch-sh-01', mode)
            self.assertEqual(result['hits'][0]['phone'], '021-5550-0101')
        vector_result = index.search('上海张江网点电话', mode='vector', top_k=3)
        self.assertFalse(vector_result['refused'])
        self.assertIn('branch-sh-01', [h['id'] for h in vector_result['hits']])

    def test_hybrid_handles_paraphrase_and_metadata_filter(self):
        index = rag.RagIndex(rag.load_corpus())
        damaged = index.search('东西坏了能赔吗', mode='hybrid', top_k=3)
        self.assertFalse(damaged['refused'])
        self.assertEqual(damaged['hits'][0]['id'], 'faq-insurance')
        delayed = index.search('快递一直没送到怎么办', mode='hybrid', top_k=3)
        self.assertIn('faq-delivery-fail', [h['id'] for h in delayed['hits']])
        filtered = index.search('网点电话', mode='hybrid', top_k=3, city='上海', entry_type='branch')
        self.assertTrue(filtered['hits'])
        self.assertTrue(all(h['type'] == 'branch' and h['city'] == '上海' for h in filtered['hits']))

    def test_uncovered_queries_are_refused(self):
        index = rag.RagIndex(rag.load_corpus())
        eval_set = rag.load_eval()
        for item in eval_set['queries']:
            if item['type'] != 'uncovered':
                continue
            for mode in ('bm25', 'vector', 'hybrid'):
                result = index.search(item['query'], mode=mode, top_k=3)
                self.assertTrue(result['refused'], (item['id'], mode, result['hits']))
                self.assertEqual(result['hits'], [], (item['id'], mode))
                self.assertIn('未覆盖', result['reason'])

    def test_eval_report_hybrid_not_worse_than_bm25(self):
        report = rag.evaluate()
        bm25 = report['modes']['bm25']
        hybrid = report['modes']['hybrid']
        self.assertGreaterEqual(hybrid['recall3'], bm25['recall3'])
        self.assertGreaterEqual(hybrid['recall3'], 0.875)
        self.assertGreaterEqual(hybrid['refusalRate'], 0.875)
        self.assertLessEqual(hybrid['falseRefusalRate'], 0.125)
        self.assertGreater(hybrid['avgLatencyMs'], 0)
        self.assertIn('混合检索', rag.conclusion_text(report))
        self.assertIn('## 说明', rag.render_markdown(report))

    def test_saved_vectors_match_corpus(self):
        corpus = rag.load_corpus()
        saved_path = rag.DEFAULT_VECTORS
        self.assertTrue(saved_path.exists(), '缺少 knowledge/vectors.json，请运行 python rag.py build')
        saved = json.loads(saved_path.read_text(encoding='utf-8'))
        self.assertEqual(saved['version'], corpus.get('version'))
        self.assertEqual(saved['embedder'], rag.EMBEDDER_NAME)
        self.assertEqual(saved['dim'], rag.EMBED_DIM)
        expected = rag.build_vectors(corpus['entries'])
        self.assertEqual(set(saved['entries']), set(expected))
        for entry_id, vector in expected.items():
            self.assertEqual(saved['entries'][entry_id], vector, entry_id)

    def test_cli_retrieve_outputs_json(self):
        buffer = io.StringIO()
        with redirect_stdout(buffer):
            code = rag.main(['retrieve', '--query', '杭州西湖网点营业时间', '--mode', 'hybrid', '--topK', '2'])
        self.assertEqual(code, 0)
        payload = json.loads(buffer.getvalue())
        self.assertFalse(payload['refused'])
        self.assertEqual(payload['mode'], 'hybrid')
        self.assertIn(payload['hits'][0]['id'], {'branch-hz-01', 'faq-hours'})


if __name__ == '__main__':
    unittest.main()
