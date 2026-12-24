import json
import sys
import time
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import Mock, patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'python'))
import desktop as d
import login_state as ls


class FakePage:
    def __init__(self, origin, local=None, session=None):
        self.origin = origin
        self.local = local or {}
        self.session = session or {}

    def is_closed(self):
        return False

    def evaluate(self, expression):
        if 'location.origin' in expression:
            return self.origin
        if 'localStorage.length' in expression:
            return self.local
        if 'sessionStorage.length' in expression:
            return self.session
        raise AssertionError(expression)


class FakeCtx:
    def __init__(self, cookies=None, pages=None):
        self._cookies = list(cookies or [])
        self.pages = list(pages or [])
        self.added = []
        self.scripts = []

    def cookies(self):
        return list(self._cookies)

    def add_cookies(self, cookies):
        self.added.append(list(cookies))

    def add_init_script(self, script=None, **kwargs):
        self.scripts.append(script if script is not None else kwargs.get('source'))

    def close(self):
        self.closed = True


class FakeWs:
    def __init__(self, host, port, path):
        self.host, self.port, self.path = host, port, path
        self.calls = []
        self.closed = False

    def call(self, method, params=None):
        self.calls.append((method, params))
        if method == 'Storage.getCookies':
            return {'cookies': [{'name': 'OFFICIAL_TOKEN', 'value': 'v', 'domain': '.zto.com'}]}
        if method == 'Runtime.evaluate':
            return {'result': {'value': 'https://www.zto.com'}}
        return {}

    def close(self):
        self.closed = True


class LoginStateTests(unittest.TestCase):
    def setUp(self):
        folder = TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.state = Path(folder.name) / 'login-state.json'

    def snapshot(self):
        return ls.read_login_snapshot(self.state)

    def test_snapshot_is_encrypted_with_dpapi_and_hides_values(self):
        token = {'name': 'OFFICIAL_TOKEN', 'value': 'SECRET-TOKEN-VALUE', 'domain': '.zto.com', 'path': '/',
                 'expires': -1, 'httpOnly': True, 'secure': True}
        ctx = FakeCtx(cookies=[token], pages=[FakePage('https://www.zto.com', {'k': 'SECRET-LOCAL'})])
        logs = []
        result = ls.save_login_state(ctx, self.state, log=logs.append)
        self.assertTrue(result['ok'])
        self.assertTrue(result.get('encrypted'))
        raw = self.state.read_text(encoding='utf-8')
        envelope = json.loads(raw)
        self.assertEqual(envelope.get('encrypted'), 'dpapi')
        self.assertEqual(envelope.get('version'), 2)
        for secret in ('SECRET-TOKEN-VALUE', 'OFFICIAL_TOKEN', 'SECRET-LOCAL', '.zto.com'):
            self.assertNotIn(secret, raw)
        loaded = ls.load_login_state(FakeCtx(), self.state, log=lambda _: None)
        self.assertTrue(loaded['ok'])
        self.assertEqual(self.snapshot()['cookies'][0]['name'], 'OFFICIAL_TOKEN')
        self.assertEqual(self.snapshot()['local_storage'], {'https://www.zto.com': {'k': 'SECRET-LOCAL'}})
        self.assertNotIn('SECRET-TOKEN-VALUE', '\n'.join(logs))

    def test_legacy_plaintext_snapshot_loads_and_migrates_to_encrypted(self):
        self.state.write_text(json.dumps({
            'cookies': [{'name': 'OFFICIAL_TOKEN', 'value': 'SECRET-LEGACY', 'domain': '.zto.com', 'path': '/', 'expires': -1}],
            'local_storage': {'https://www.zto.com': {'k': 'SECRET-LOCAL'}},
        }), encoding='utf-8')
        logs = []
        result = ls.load_login_state(FakeCtx(), self.state, log=logs.append)
        self.assertTrue(result['ok'])
        self.assertEqual(result['restored_cookie_count'], 1)
        raw = self.state.read_text(encoding='utf-8')
        self.assertEqual(json.loads(raw).get('encrypted'), 'dpapi')
        self.assertNotIn('SECRET-LEGACY', raw)
        self.assertNotIn('SECRET-LOCAL', raw)
        self.assertIn('已加密迁移', '\n'.join(logs))
        self.assertNotIn('SECRET-LEGACY', '\n'.join(logs))
        again = ls.load_login_state(FakeCtx(), self.state, log=lambda _: None)
        self.assertTrue(again['ok'])
        self.assertEqual(again['restored_cookie_count'], 1)

    def test_tampered_encrypted_snapshot_fails_without_plaintext_fallback(self):
        token = {'name': 'OFFICIAL_TOKEN', 'value': 'SECRET-TOKEN-VALUE', 'domain': '.zto.com', 'path': '/', 'expires': -1}
        self.assertTrue(ls.save_login_state(FakeCtx(cookies=[token]), self.state, log=lambda _: None)['ok'])
        envelope = json.loads(self.state.read_text(encoding='utf-8'))
        envelope['data'] = 'AAAA' + envelope['data'][4:]
        self.state.write_text(json.dumps(envelope), encoding='utf-8')
        logs = []
        result = ls.load_login_state(FakeCtx(), self.state, log=logs.append)
        self.assertFalse(result['ok'])
        self.assertIn('读取登录状态快照失败', logs[-1])
        self.assertNotIn('SECRET-TOKEN-VALUE', '\n'.join(logs))

    def test_save_filters_domains_keeps_session_cookie_and_redacts_log(self):
        token = {'name': 'OFFICIAL_TOKEN', 'value': 'SECRET-TOKEN-VALUE', 'domain': '.zto.com', 'path': '/',
                 'expires': -1, 'httpOnly': True, 'secure': True, 'sameSite': 'Lax'}
        other = {'name': 'sid', 'value': 'SECRET-OTHER', 'domain': '.example.com', 'path': '/', 'expires': -1}
        lookalike = {'name': 'evil', 'value': 'SECRET-EVIL', 'domain': 'notzto.com', 'path': '/', 'expires': -1}
        ctx = FakeCtx(
            cookies=[token, other, lookalike],
            pages=[FakePage('https://www.zto.com', {'tokenKey': 'SECRET-LOCAL'}, {'sess': 'SECRET-SESSION'}),
                   FakePage('https://evil.example', {'x': 'SECRET-FOREIGN'})],
        )
        logs = []
        result = ls.save_login_state(ctx, self.state, log=logs.append)

        self.assertTrue(result['ok'])
        self.assertEqual(result['cookie_count'], 1)
        self.assertTrue(result['has_official_token'])
        data = self.snapshot()
        self.assertEqual([c['name'] for c in data['cookies']], ['OFFICIAL_TOKEN'])
        self.assertEqual(data['cookies'][0]['expires'], -1)
        self.assertEqual(set(data['local_storage']), {'https://www.zto.com'})
        self.assertNotIn('https://evil.example', data['local_storage'])
        self.assertFalse(list(self.state.parent.glob('*.tmp')))
        joined = '\n'.join(logs)
        for secret in ('SECRET-TOKEN-VALUE', 'SECRET-OTHER', 'SECRET-EVIL', 'SECRET-LOCAL', 'SECRET-SESSION', 'SECRET-FOREIGN'):
            self.assertNotIn(secret, joined)
        self.assertIn('zto.com', joined)
        self.assertIn('OFFICIAL_TOKEN=True', joined)

    def test_save_without_target_cookies_logs_failure(self):
        logs = []
        ctx = FakeCtx(cookies=[{'name': 'sid', 'value': 'SECRET', 'domain': '.example.com', 'path': '/'}])
        result = ls.save_login_state(ctx, self.state, log=logs.append)
        self.assertFalse(result['ok'])
        self.assertFalse(self.state.exists())
        self.assertIn('保存登录状态失败', logs[-1])
        self.assertNotIn('SECRET', logs[-1])

    def test_load_missing_snapshot_skips(self):
        logs = []
        result = ls.load_login_state(FakeCtx(), self.state, log=logs.append)
        self.assertTrue(result['ok'])
        self.assertIn('未找到本地登录状态快照', logs[-1])

    def test_load_only_adds_missing_cookies_and_restores_storage_before_page(self):
        self.state.write_text(json.dumps({
            'cookies': [
                {'name': 'OFFICIAL_TOKEN', 'value': 'SECRET-NEW', 'domain': '.zto.com', 'path': '/', 'expires': -1},
                {'name': 'keep', 'value': 'SECRET-OLD', 'domain': '.zto.com', 'path': '/', 'expires': -1},
                {'name': 'foreign', 'value': 'SECRET-FOREIGN', 'domain': '.example.com', 'path': '/', 'expires': -1},
            ],
            'local_storage': {'https://www.zto.com': {'k': 'SECRET-LOCAL'}, 'https://evil.example': {'x': 'SECRET-BAD'}},
            'session_storage': {'https://www.zto.com': {'s': 'SECRET-SESSION'}},
        }), encoding='utf-8')
        ctx = FakeCtx(cookies=[{'name': 'keep', 'value': 'browser-value', 'domain': '.zto.com', 'path': '/'}])
        logs = []
        result = ls.load_login_state(ctx, self.state, log=logs.append)

        self.assertTrue(result['ok'])
        self.assertEqual(len(ctx.added), 1)
        added = ctx.added[0]
        self.assertEqual([c['name'] for c in added], ['OFFICIAL_TOKEN'])
        self.assertEqual(added[0]['expires'], -1)
        self.assertEqual(len(ctx.scripts), 1)
        script = ctx.scripts[0]
        self.assertIn('localStorage.getItem(k) === null', script)
        self.assertIn('sessionStorage.getItem(k) === null', script)
        self.assertIn('SECRET-LOCAL', script)
        self.assertNotIn('SECRET-BAD', script)
        self.assertNotIn('SECRET-FOREIGN', script)
        joined = '\n'.join(logs)
        self.assertNotIn('SECRET-NEW', joined)
        self.assertNotIn('SECRET-OLD', joined)
        self.assertNotIn('SECRET-LOCAL', joined)
        self.assertIn('补回 cookie 数量 1', joined)

    def test_load_existing_cookie_not_overwritten(self):
        self.state.write_text(json.dumps({
            'cookies': [{'name': 'OFFICIAL_TOKEN', 'value': 'old', 'domain': '.zto.com', 'path': '/', 'expires': -1}],
        }), encoding='utf-8')
        ctx = FakeCtx(cookies=[{'name': 'OFFICIAL_TOKEN', 'value': 'browser', 'domain': '.zto.com', 'path': '/'}])
        result = ls.load_login_state(ctx, self.state, log=lambda _: None)
        self.assertTrue(result['ok'])
        self.assertEqual(ctx.added, [])
        self.assertEqual(result['restored_cookie_count'], 0)

    def test_load_corrupt_snapshot_logs_failure(self):
        self.state.write_text('{', encoding='utf-8')
        logs = []
        result = ls.load_login_state(FakeCtx(), self.state, log=logs.append)
        self.assertFalse(result['ok'])
        self.assertIn('读取登录状态快照失败', logs[-1])

    def test_clear_snapshot(self):
        self.state.write_text('{}', encoding='utf-8')
        logs = []
        self.assertTrue(ls.clear_login_state(self.state, log=logs.append))
        self.assertFalse(self.state.exists())
        self.assertIn('已清除', logs[-1])
        logs.clear()
        self.assertFalse(ls.clear_login_state(self.state, log=logs.append))
        self.assertIn('不存在', logs[-1])

    def test_cookie_params_drop_session_expiry_and_normalize(self):
        params = ls.cdp_cookie_params({
            'name': 'OFFICIAL_TOKEN', 'value': 'v', 'domain': '.zto.com', 'path': '/', 'expires': -1,
            'httpOnly': True, 'secure': True, 'sameSite': 'lax', 'unknown': 'drop-me',
        })
        self.assertNotIn('expires', params)
        self.assertEqual(params['sameSite'], 'Lax')
        self.assertNotIn('unknown', params)
        self.assertEqual(ls.cdp_cookie_params({'name': 'a', 'value': 'b', 'url': 'https://www.zto.com', 'expires': 99})['expires'], 99)

    def test_cdp_context_adapter(self):
        created = []
        targets = [
            {'type': 'page', 'url': 'about:blank', 'webSocketDebuggerUrl': 'ws://127.0.0.1:9333/devtools/page/1'},
            {'type': 'service_worker', 'url': 'https://www.zto.com/sw.js', 'webSocketDebuggerUrl': 'ws://127.0.0.1:9333/devtools/sw/1'},
        ]

        def factory(host, port, path):
            ws = FakeWs(host, port, path)
            created.append(ws)
            return ws

        ctx = ls.CdpContext(9333, '/devtools/browser/root', ws_factory=factory, targets_fetcher=lambda: targets)
        self.assertEqual(ctx.cookies()[0]['name'], 'OFFICIAL_TOKEN')
        ctx.add_cookies([{'name': 't', 'value': 'v', 'domain': '.zto.com', 'path': '/', 'expires': -1, 'sameSite': 'strict'}])
        set_calls = [c for c in created[0].calls if c[0] == 'Storage.setCookies']
        self.assertEqual(set_calls[0][1]['cookies'][0]['sameSite'], 'Strict')
        self.assertNotIn('expires', set_calls[0][1]['cookies'][0])
        self.assertEqual(len(ctx.pages), 1)
        self.assertEqual(ctx.pages[0].evaluate('() => location.origin'), 'https://www.zto.com')
        evaluate_calls = [c for c in created[1].calls if c[0] == 'Runtime.evaluate']
        self.assertEqual(evaluate_calls[-1][1]['expression'], '(() => location.origin)()')
        ctx.add_init_script(script='window.__restore = 1')
        ctx.navigate('https://www.zto.com/myExpress')
        page_ws = created[1]
        methods = [c[0] for c in page_ws.calls]
        self.assertIn('Page.enable', methods)
        self.assertIn('Page.addScriptToEvaluateOnNewDocument', methods)
        self.assertEqual([c[1]['url'] for c in page_ws.calls if c[0] == 'Page.navigate'], ['https://www.zto.com/myExpress'])
        ctx.close()
        self.assertTrue(all(ws.closed for ws in created))

    def test_read_devtools_port(self):
        with TemporaryDirectory() as folder:
            profile = Path(folder)
            (profile / 'DevToolsActivePort').write_text('9444\n/devtools/browser/abc\n', encoding='utf-8')
            self.assertEqual(ls.read_devtools_port(profile, timeout=0.2), (9444, '/devtools/browser/abc'))
        with TemporaryDirectory() as folder, self.assertRaises(ls.CdpError):
            ls.read_devtools_port(Path(folder), timeout=0.05)

    def test_connect_context_retries_while_browser_starts(self):
        with TemporaryDirectory() as folder:
            profile = Path(folder)
            (profile / 'DevToolsActivePort').write_text('9444\n/devtools/browser/abc\n', encoding='utf-8')
            attempts = []

            class FakeWs:
                def close(self):
                    pass

            def factory(host, port, path):
                attempts.append((host, port, path))
                if len(attempts) == 1:
                    raise ConnectionRefusedError(10061, 'refused')
                return FakeWs()

            ctx = ls.connect_context(profile, timeout=1.0, ws_factory=factory)
            self.assertIsInstance(ctx, ls.CdpContext)
            self.assertEqual(ctx.port, 9444)
            self.assertEqual(len(attempts), 2)
            ctx.close()

    def test_saver_immediate_periodic_and_final(self):
        token = {'name': 'OFFICIAL_TOKEN', 'value': 'v', 'domain': '.zto.com', 'path': '/', 'expires': -1}
        opened = []
        logs = []

        def opener(profile):
            opened.append(profile)
            return FakeCtx(cookies=[token])

        saver = ls.LoginStateSaver(self.state.parent, state_path=self.state, interval=0.05, log=logs.append, opener=opener)
        saver.start()
        try:
            deadline = time.time() + 1
            while not self.state.exists() and time.time() < deadline:
                time.sleep(0.01)
            self.assertTrue(self.state.exists())
            self.assertGreaterEqual(len(opened), 1)
            time.sleep(0.16)
            self.assertGreaterEqual(len(opened), 2)
        finally:
            saver.stop(final=True)
        after_stop = len(opened)
        time.sleep(0.12)
        self.assertEqual(len(opened), after_stop)
        self.assertEqual(self.snapshot()['cookies'][0]['name'], 'OFFICIAL_TOKEN')
        self.assertGreaterEqual(len(logs), 2)
        self.assertNotIn('"value"', '\n'.join(logs))

    def test_saver_connection_failure_logged(self):
        logs = []

        def opener(profile):
            raise ls.CdpError('端口未就绪')

        saver = ls.LoginStateSaver(self.state.parent, state_path=self.state, log=logs.append, opener=opener)
        result = saver.save_once()
        self.assertFalse(result['ok'])
        self.assertIn('保存登录状态失败', logs[-1])
        self.assertIn('端口未就绪', logs[-1])

    def test_signed_in_snapshot_saved_before_verify_login_returns(self):
        token = {'name': 'OFFICIAL_TOKEN', 'value': 'v', 'domain': '.zto.com', 'path': '/', 'expires': -1}

        def slow_opener(profile):
            time.sleep(0.15)
            return FakeCtx(cookies=[token])

        state = Path(str(self.state) + '.verify')
        driver = d.DesktopDriver()
        driver.host = 'www.zto.com'
        driver.controls = Mock(return_value=[])
        driver.guard = Mock()

        original_saver = ls.LoginStateSaver

        def make_saver(profile):
            return original_saver(profile, state_path=state, interval=60, opener=slow_opener)

        with patch.object(d.zt_login, 'verify', return_value='signed-in'), \
                patch.object(d.zt_browser, 'profile_dir', return_value=self.state.parent), \
                patch.object(d.login_state, 'LoginStateSaver', side_effect=make_saver):
            try:
                driver.verify_login()
                self.assertTrue(state.exists(), 'verify_login 返回前必须已完成首次登录快照写入')
                saved = ls.read_login_snapshot(state)
                self.assertEqual(saved['cookies'][0]['name'], 'OFFICIAL_TOKEN')
            finally:
                driver.close()

    def test_desktop_confirm_starts_saver_and_clear_stops_it(self):
        driver = d.DesktopDriver()
        driver.host = 'www.zto.com'
        driver.controls = Mock(return_value=[])
        driver.guard = Mock()
        saver = Mock()
        with patch.object(d.zt_login, 'verify', return_value='signed-in'), \
                patch.object(d.zt_browser, 'profile_dir', return_value=Path('profile')), \
                patch.object(d.login_state, 'LoginStateSaver', return_value=saver) as factory:
            driver.verify_login()
        factory.assert_called_once_with(Path('profile'))
        saver.start.assert_called_once()

        driver._state_saver = saver
        with patch.object(d.login_state, 'clear_login_state', return_value=True) as clear:
            self.assertTrue(driver.run({'action': 'clear_login_state'}))
        saver.stop.assert_called_once_with(final=False)
        clear.assert_called_once_with(d.login_state.STATE_PATH)
        self.assertIsNone(driver._state_saver)

        saver2 = Mock()
        driver._state_saver = saver2
        driver.close()
        saver2.stop.assert_called_once_with(final=True)
        self.assertIsNone(driver._state_saver)
        driver.close()

    def test_open_target_restores_before_navigation(self):
        import zt_browser as z
        ctx = Mock()
        with patch.object(ls, 'connect_context', return_value=ctx) as connect, \
                patch.object(ls, 'load_login_state', return_value={'ok': True}) as load:
            result = z.open_target(Path('msedge.exe'), Path('profile'))
            self.assertTrue(result['ok'])
            connect.assert_called_once_with(Path('profile'), 8)
            load.assert_called_once_with(ctx, ls.STATE_PATH, log=z.logger.info)
            ctx.navigate.assert_called_once_with(z.HOME + 'myExpress')
            ctx.close.assert_called_once()

    def test_open_target_restore_failure_logs_and_opens_page(self):
        import zt_browser as z
        with patch.object(ls, 'connect_context', side_effect=ls.CdpError('端口未就绪')), \
                patch.object(z, 'create_browser', return_value=90) as create, \
                self.assertLogs('zt_browser', 'WARNING') as logs:
            result = z.open_target(Path('msedge.exe'), Path('profile'))
        self.assertFalse(result['ok'])
        self.assertIn('登录态恢复失败', '\n'.join(logs.output))
        self.assertEqual(create.call_args.args[0][-1], z.HOME + 'myExpress')

    def test_open_target_fallback_failure_raises(self):
        import zt_browser as z
        with patch.object(ls, 'connect_context', side_effect=ls.CdpError('端口未就绪')), \
                patch.object(z, 'create_browser', side_effect=ValueError('WMI 返回码 2')), \
                self.assertLogs('zt_browser', 'WARNING'):
            with self.assertRaisesRegex(ValueError, '未能恢复登录态或打开页面'):
                z.open_target(Path('msedge.exe'), Path('profile'))


if __name__ == '__main__':
    unittest.main()
