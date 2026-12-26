import io
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'python'))
import worker


class WorkerEncoding(unittest.TestCase):
    def test_cp936_reconfigures_stderr_and_keeps_protocol_utf8(self):
        raw_out, raw_err = io.BytesIO(), io.BytesIO()
        out = io.TextIOWrapper(raw_out, encoding='cp936', newline='\n')
        err = io.TextIOWrapper(raw_err, encoding='utf-8', newline='\n')
        protocol = worker.configure(
            {'AISPIDER_STDERR_ENCODING': 'cp936:replace'}, stdout=out, stderr=err
        )
        self.assertIs(protocol, out)
        self.assertEqual(protocol.encoding, 'utf-8')
        self.assertEqual(err.encoding, 'cp936')
        err.write('登录状态已保存到本地\n')
        err.flush()
        self.assertEqual(raw_err.getvalue(), '登录状态已保存到本地\n'.encode('cp936'))

    def test_default_stderr_is_utf8(self):
        raw_out, raw_err = io.BytesIO(), io.BytesIO()
        out = io.TextIOWrapper(raw_out, encoding='cp936', newline='\n')
        err = io.TextIOWrapper(raw_err, encoding='cp936', newline='\n')
        worker.configure({}, stdout=out, stderr=err)
        self.assertEqual(out.encoding, 'utf-8')
        self.assertEqual(err.encoding, 'utf-8')
        err.write('登录状态已保存到本地\n')
        err.flush()
        self.assertEqual(raw_err.getvalue(), '登录状态已保存到本地\n'.encode('utf-8'))


if __name__ == '__main__':
    unittest.main()
