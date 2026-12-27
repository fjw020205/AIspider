import sys
import json
import re
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import Mock, patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'python'))
import desktop as d


class Resume(unittest.TestCase):
    @patch.object(d.mouse, 'click')
    @patch.object(d, 'glide')
    @patch.object(d, 'check_cursor')
    @patch.object(d.gui, 'GetAncestor', return_value=18)
    @patch.object(d.gui, 'WindowFromPoint', return_value=18)
    def test_submit(self, window, ancestor, cursor, glide, click):
        a = self.driver
        a.host = 'kf.zto.com'
        a.handle, a.rect, a.guard = 18, (0,0,100,100), Mock()
        edit, button = Mock(), Mock()
        button.rectangle.return_value.mid_point.return_value = (50,50)
        a.controls = Mock(return_value=[({'role':'Edit'},edit), ({'role':'Button','text':'发送','x':.5,'y':.5},button)])
        req = dict(action='click', rule={'text':'发送'}, expectedDraft='原文')
        edit.get_value.return_value = '原文'
        glide.side_effect = lambda point: setattr(edit.get_value, 'return_value', '已改')
        with self.assertRaisesRegex(ValueError, '草稿'):
            a.run(req)
        click.assert_not_called()
        glide.side_effect = None
        edit.get_value.return_value = '原文'
        a.run(req)
        click.assert_called_once()

    def test_type_precheck(self):
        a = self.driver
        a.host = 'kf.zto.com'
        a.handle, a.rect, a.guard = 18, (0, 0, 100, 100), Mock()
        edit = Mock()
        edit.rectangle.return_value.mid_point.return_value = (50, 50)
        edit.is_enabled.return_value = True
        edit.has_keyboard_focus.return_value = True
        edit.get_value.return_value = ''
        a.controls = Mock(return_value=[({'role': 'Edit', 'x': .5, 'y': .5}, edit)])
        with patch.object(d.mouse, 'click') as click, patch.object(d.keyboard, 'send_keys') as keys, \
                patch.object(d, 'glide'), patch.object(d, 'check_cursor'), \
                patch.object(d.gui, 'GetAncestor', return_value=18), patch.object(d.gui, 'WindowFromPoint', return_value=18):
            click.side_effect = lambda coords: setattr(edit.get_value, 'return_value', '残留')
            with self.assertRaisesRegex(ValueError, '输入前页面或输入框已改变'):
                a.run(dict(action='type', area=[.2, .74, .98, 1], rule={'role': 'Edit'}, text='回复'))
            keys.assert_not_called()

    def type_driver(self):
        a = self.driver
        a.host = 'kf.zto.com'
        a.handle, a.rect, a.guard = 18, (0, 0, 100, 100), Mock()
        edit = Mock()
        edit.rectangle.return_value.mid_point.return_value = (50, 50)
        edit.is_enabled.return_value = True
        edit.has_keyboard_focus.return_value = True
        state = {'value': ''}
        edit.get_value.side_effect = lambda: state['value']
        a.controls = Mock(return_value=[({'role': 'Edit', 'x': .5, 'y': .5}, edit)])
        return a, state

    def run_type(self, a, state, value_after):
        def type_chars(text, **kwargs):
            if isinstance(value_after, str):
                state['value'] = value_after
            else:
                state['value'] += text
        with patch.object(d.mouse, 'click'), patch.object(d.keyboard, 'send_keys', side_effect=type_chars), \
                patch.object(d, 'glide'), patch.object(d, 'check_cursor'), \
                patch.object(d.gui, 'GetAncestor', return_value=18), patch.object(d.gui, 'WindowFromPoint', return_value=18):
            return a.run(dict(action='type', area=[.2, .74, .98, 1], rule={'role': 'Edit'}, text='人工客服'))

    def test_type_readback_success(self):
        a, state = self.type_driver()
        item = self.run_type(a, state, None)
        self.assertEqual(item['role'], 'Edit')
        self.assertEqual(state['value'], '人工客服')

    def test_type_readback_mismatch_stops(self):
        cases = [
            ('人工客', '输入回读不一致，未发送（期望 4 字，回读 3 字）'),
            ('', '输入回读不一致，未发送（期望 4 字，回读 0 字）'),
        ]
        for value_after, message in cases:
            a, state = self.type_driver()
            with self.assertRaisesRegex(ValueError, re.escape(message)):
                self.run_type(a, state, value_after)

    def test_type_readback_transient_mismatch_recovers(self):
        a, state = self.type_driver()
        edit = a.controls.return_value[0][1]
        reads = {'after_type': 0}

        def read_value():
            if not state['value']:
                return ''
            reads['after_type'] += 1
            return '人工客' if reads['after_type'] == 1 else '人工客服'

        edit.get_value.side_effect = read_value
        item = self.run_type(a, state, None)
        self.assertEqual(item['role'], 'Edit')

    def setUp(self):
        folder = TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.file = Path(folder.name) / 'resume.json'
        self.driver = d.DesktopDriver()
        self.driver.snapshot = self.file
        self.owners = self.enterContext(patch.object(d.DesktopDriver, 'browser_pids', return_value={77}))
        self.win = Mock(handle=18)
        self.win.process_id.return_value = 77
        self.win.window_text.return_value = '其他 - Edge'
        self.tab = Mock()
        self.win.element_info.control_type = 'Window'
        self.tab.parent.return_value = self.win
        self.tab.window_text.return_value = '中通在线客服'
        self.tab.element_info.runtime_id = (3, 8)
        self.tab.is_selected.return_value = False
        self.win.descendants.return_value = [self.tab]
        self.win.is_minimized.return_value = True
        self.bar = Mock()
        self.bar.get_value.return_value = 'example.org'
        self.driver.address_bars = lambda w: [self.bar]
        self.req = dict(action='focus', target=dict(host='kf.zto.com', title='中通|Chrome|Edge', className='Chrome_WidgetWin_1'))
        self.start = patch.object(d, 'Desktop')
        self.start.start().return_value.windows.return_value = [self.win]
        self.addCleanup(self.start.stop)
        self.foreground = self.enterContext(patch.object(d.gui, 'GetForegroundWindow', return_value=18))
        self.saver = self.enterContext(patch.object(d.DesktopDriver, 'start_state_saver'))

    def test_daily_window_excluded(self):
        self.owners.return_value = set()
        self.bar.get_value.return_value = 'https://kf.zto.com/'
        self.assertFalse(self.driver.focus(self.req))
        self.win.set_focus.assert_not_called()

    def test_daily_bind_rejected(self):
        self.binding([[self.bar]])
        self.owners.return_value = {99}
        self.bar.get_value.return_value = 'https://kf.zto.com/'
        with self.assertRaisesRegex(ValueError, '专用'):
            self.driver.bind(self.req['target'])
        self.driver.remember.assert_not_called()

    def test_profile_identity(self):
        import zt_browser as z
        exe = Path(r'C:\Test Browser\msedge.exe')
        with patch.object(z, 'executable', return_value=exe), patch.object(z.win32com.client, 'GetObject') as wmi:
            rows = wmi.return_value.ExecQuery
            arg = f'"{exe}" "--user-data-dir={z.ROOT / exe.stem}"'
            rows.return_value = [Mock(ProcessId=i, ExecutablePath=str(exe), CommandLine=line)
                                 for i, line in enumerate([arg, arg + ' --type=renderer', arg[:-1] + '-other"', f'"{exe}"'])]
            self.assertEqual(z.browser_pids(), {0})
            unknown = Mock(ProcessId=80, CommandLine=None, ExecutablePath=None)
            rows.return_value.insert(0, unknown)
            with self.assertLogs('zt_browser', 'WARNING') as logs:
                self.assertEqual(z.browser_pids(), {0})
            self.assertIn('80', logs.output[0])
            self.assertNotIn(str(z.ROOT), logs.output[0])
            rows.return_value = [Mock(ProcessId=81, CommandLine=arg + ' --type=renderer', ExecutablePath=None)]
            self.assertEqual(z.browser_pids(), set())
            rows.return_value = [unknown]
            with self.assertRaisesRegex(ValueError, '权限'):
                z.browser_pids()

    def test_open_routes_only_to_dedicated_launcher(self):
        with patch.object(d.zt_browser, 'launch') as launch, patch.object(d.os, 'startfile') as normal:
            self.driver.run(dict(action='open', url='https://www.zto.com/'))
            launch.assert_called_once()
            normal.assert_not_called()

    def test_wmi_launch(self):
        z = d.zt_browser
        with patch.object(z.win32com.client, 'GetObject') as wmi:
            obj = wmi.return_value.Get.return_value
            result = obj.ExecMethod_.return_value
            result.ProcessId, result.ReturnValue = 77, 0
            args = [r'C:\Test Browser\msedge.exe', '--user-data-dir=C:\\Test Data']
            self.assertEqual(z.create_browser(args), 77)
            wmi.return_value.Get.assert_called_once_with('Win32_Process')
            self.assertEqual(z.arguments(obj.ExecMethod_.call_args.args[1].CommandLine), args[1:])

    def test_wmi_denied(self):
        z = d.zt_browser
        with patch.object(z.win32com.client, 'GetObject') as wmi:
            wmi.return_value.Get.return_value.ExecMethod_.return_value.ReturnValue = 2
            with self.assertRaisesRegex(ValueError, '返回码 2'):
                z.create_browser(['msedge.exe'])

    def test_browser_unavailable_or_timeout(self):
        z = d.zt_browser
        with patch.object(z, 'ROOT', self.file.parent), patch.object(z, 'installed', return_value=[]) as installed, patch.object(z, 'create_browser') as start:
            with self.assertRaisesRegex(ValueError, '未找到'):
                z.launch()
            start.assert_not_called()
            installed.return_value = [Path('msedge.exe')]
            start.return_value = 77
            with patch.object(z, 'browser_pids', return_value=set()), patch.object(z.time, 'monotonic', side_effect=[0, 9]):
                with self.assertRaisesRegex(ValueError, '不重复启动'):
                    z.launch()
            start.assert_called_once()

    def test_bad_snapshot_rechecks_page(self):
        self.file.write_text('{')
        self.bar.get_value.return_value = 'https://kf.zto.com/'
        self.assertTrue(self.driver.focus(self.req))
        self.win.set_focus.assert_called_once()

    def test_browser_profile(self):
        import zt_browser as z
        with patch.object(z, 'ROOT', self.file.parent), patch.object(z, 'installed', return_value=[Path('msedge.exe')]), patch.object(z, 'browser_pids', return_value=set()) as pids, patch.object(z, 'create_browser') as start, patch.object(z, 'open_target') as opened, patch.object(z, 'maximize_browser') as maximized:
            start.return_value = 77
            pids.side_effect = [set(), {77}]
            z.launch()
            pids.side_effect = None
            first = start.call_args.args[0]
            self.assertIn('--user-data-dir=' + str(self.file.parent / 'msedge'), first)
            self.assertIn('--remote-debugging-port=0', first)
            self.assertEqual(first[-1], 'about:blank')
            opened.assert_called_once_with(Path('msedge.exe'), self.file.parent / 'msedge')
            pids.return_value = {77}
            with self.assertRaisesRegex(ValueError, '已运行'):
                z.launch()
            start.assert_called_once()
            pids.side_effect = [set(), {77}]
            with patch.object(z, 'installed', return_value=[Path('chrome.exe'), Path('msedge.exe')]):
                z.launch()
            self.assertEqual(start.call_args.args[0], first)

    def test_delayed_foreground(self):
        self.bar.get_value.return_value = 'https://kf.zto.com/'
        self.foreground.side_effect = [19, 18]
        self.assertTrue(self.driver.focus(self.req))
        self.assertEqual(self.foreground.call_count, 2)
        self.win.set_focus.assert_called_once()

    def test_focus_refused(self):
        self.foreground.return_value = 19
        self.tab.select.side_effect = self.select
        with self.assertRaisesRegex(ValueError, '前台'):
            self.driver.focus(self.req)
        self.tab.select.assert_not_called()
        self.win.set_focus.assert_called_once()

    def binding(self, results):
        gui = self.enterContext(patch.object(d, 'gui'))
        gui.GetForegroundWindow.return_value = 18
        gui.GetWindowPlacement.return_value = (0, 3, (-1, -1), (-1, -1), (0, 0, 0, 0))
        gui.GetWindowText.return_value = '中通 - Edge'
        gui.GetClassName.return_value = 'Chrome_WidgetWin_1'
        api = self.enterContext(patch.object(d, 'win32api'))
        api.GetAsyncKeyState.return_value = 0
        proc = self.enterContext(patch.object(d, 'win32process'))
        proc.GetWindowThreadProcessId.return_value = (1, 77)
        self.driver.address_bars = Mock(side_effect=results)
        self.driver.remember = Mock()
        self.driver.controls = Mock(return_value=[({'role':'Edit','text':''}, Mock()), ({'role':'Button','text':'发送'}, Mock())])
        return gui

    def test_wait_identity(self):
        gui = self.binding([[self.bar]] * 6)
        self.bar.get_value.return_value = 'https://www.zto.com/myExpress'
        req = dict(action='bind', target=dict(self.req['target'], host='www.zto.com'), waiting=True)
        self.driver.controls.return_value = [({'role':'Text','text':'扫码登录'}, Mock())]
        with self.assertRaisesRegex(ValueError, '本人登录'):
            self.driver.run(req)
        gui.GetWindowText.return_value = '中通登录 - Edge'
        with self.assertRaisesRegex(ValueError, '本人登录'):
            self.driver.run(req)
        for func, changed, reason in [(gui.GetForegroundWindow, 19, '前台'),
                                      (gui.GetWindowRect, (1,2,3,4), '位置'),
                                      (d.win32process.GetWindowThreadProcessId, (1,78), '进程')]:
            old = func.return_value
            func.return_value = changed
            with self.subTest(reason=reason), self.assertRaisesRegex(ValueError, reason):
                self.driver.run(req)
            func.return_value = old

    def test_login_gate(self):
        self.binding([[self.bar]] * 8)
        a = self.driver
        home = dict(self.req['target'], host='www.zto.com')
        self.bar.get_value.return_value = 'https://www.zto.com/myExpress'
        for labels, reason in [(['我的快递','我寄的'],'未知'), (['退出','扫码登录'],'本人登录'),
                               (['请登录后查看订单信息'],'本人登录'), (['退出','网络异常'],'未知')]:
            a.controls.return_value = [({'role':'Text','text':s}, Mock()) for s in labels]
            with self.subTest(labels=labels), self.assertRaisesRegex(ValueError,reason):
                a.bind(home)
        a.controls.return_value = [({'role':'Text','text':'退出'}, Mock())]
        self.assertTrue(a.bind(home))
        a.controls.return_value = [({'role':'Text','text':'登录/注册'}, Mock())]
        with self.assertRaisesRegex(ValueError,'本人登录'):
            a.run(dict(action='click',rule={'role':'Text','text':'在线客服'}))
        self.bar.get_value.return_value = 'https://kf.zto.com/'
        a.controls.return_value = []
        with self.assertRaisesRegex(ValueError,'未知'):
            a.bind(self.req['target'])
        a.remember.assert_not_called()
        state = json.loads((self.file.parent/'login.json').read_text())
        self.assertEqual(set(state), {'state','source','checkedAt'})
        self.assertEqual(state['state'],'unknown')

    def test_expired_before_crop(self):
        self.binding([[self.bar]])
        self.bar.get_value.return_value = 'https://kf.zto.com/'
        a = self.driver
        a.bind(self.req['target'])
        a.controls.return_value.append(({'role':'Text','text':'扫码登录'}, Mock()))
        a.capture = Mock(side_effect=AssertionError('不应截图'))
        with self.assertRaisesRegex(ValueError,'本人登录'):
            a.run(dict(action='crop'))

    def test_launch_without_position(self):
        self.driver.previous = Mock(side_effect=AssertionError('不应读取定位'))
        with patch.object(d.zt_browser,'launch') as launch:
            self.driver.run(dict(action='open',url=d.zt_browser.HOME))
            launch.assert_called_once_with()

    def test_login_required(self):
        self.binding([[self.bar]])
        for url in ('https://kf.zto.com/login?next=chat', 'https://www.zto.com/login/'):
            self.bar.get_value.return_value = url
            self.driver.address_bars = Mock(return_value=[self.bar])
            with self.assertRaisesRegex(ValueError, '本人登录'):
                self.driver.bind(self.req['target'])
            self.driver.remember.assert_not_called()
        self.bar.get_value.return_value = 'https://kf.zto.com/chat?next=/login'
        self.assertTrue(self.driver.bind(self.req['target']))
        self.bar.get_value.return_value = 'https://kf.zto.com/login'
        with self.assertRaisesRegex(ValueError, '本人登录'):
            self.driver.guard()

    def test_temporary(self):
        self.binding([[], [self.bar]])
        self.bar.get_value.return_value = 'https://kf.zto.com/'
        self.assertTrue(self.driver.bind(self.req['target']))
        self.driver.remember.assert_called_once()

    def test_missing(self):
        self.binding([[], [], []])
        with self.assertRaisesRegex(ValueError, '地址栏'):
            self.driver.bind(self.req['target'])
        self.assertEqual(self.driver.address_bars.call_count, 3)
        self.driver.remember.assert_not_called()

    def test_interrupted(self):
        gui = self.binding([[], [self.bar]])
        gui.GetForegroundWindow.side_effect = [18, 19]
        with self.assertRaisesRegex(ValueError, '窗口'):
            self.driver.bind(self.req['target'])
        self.assertEqual(self.driver.address_bars.call_count, 1)
        self.driver.remember.assert_not_called()

    def test_no_retry(self):
        self.binding([])
        for result in ([self.bar, self.bar], [self.bar], PermissionError()):
            self.driver.address_bars = Mock(side_effect=[result])
            with self.assertRaises((ValueError, PermissionError)):
                self.driver.bind(self.req['target'])
            self.driver.address_bars.assert_called_once()
            self.driver.remember.assert_not_called()

    def dialogue(self):
        a = self.driver
        a.guard = Mock()
        a.host = 'kf.zto.com'
        a.rect = (0, 0, 1000, 1000)
        pairs = []
        for kind in ('time', 'message', 'message message-system'):
            control = Mock()
            box = control.parent.return_value
            box.element_info.control_type = 'Group'
            box.element_info.class_name = kind
            box.element_info.runtime_id = [1]
            box.rectangle.return_value = Mock(left=310, top=320, right=500, bottom=400)
            pairs.append((dict(role='Text', text='12月20日22:13'), control))
        a.controls = Mock(return_value=pairs)
        return a

    def test_dialogue(self):
        rows = self.dialogue().run(dict(action='scan', bubbles=True, dialogueOnly=True))
        self.assertEqual([r.get('hint') for r in rows], ['客服'])

    def test_dialogue_ocr(self):
        a = self.dialogue()
        rows = [dict(x=x, y=.35, text='同文') for x in (.21,.4,.55)]
        a.vision = Mock(return_value=rows)
        req = dict(action='ocr', excludeSuggestions=True, dialogueOnly=True)
        self.assertEqual(a.run(req), [rows[1]])
        a.controls.return_value = []
        self.assertEqual(a.run(req), [])

    def test_menu_ocr(self):
        a = self.driver
        a.guard = Mock()
        a.host = 'kf.zto.com'
        a.rect = (100, 200, 1100, 1200)
        c = Mock()
        c.parent.return_value.rectangle.return_value = Mock(left=420, top=410, right=650, bottom=880)
        a.controls = Mock(return_value=[({'suggestion': True}, c)])
        rows = [dict(x=x, y=.35, text='你好') for x in (.4, .7)]
        a.vision = Mock(return_value=rows)
        req = dict(action='ocr', excludeSuggestions=True)
        self.assertEqual(a.run(req), [rows[1]])
        self.assertEqual(a.run(dict(action='ocr')), rows)
        a.controls.return_value = []
        self.assertEqual(a.run(req), rows)
        self.assertEqual(a.controls.call_count, 2)

    def test_clipped(self):
        c = Mock()
        box = c.parent.return_value
        box.element_info.control_type = 'Group'
        box.element_info.class_name = 'message question-btn'
        box.element_info.runtime_id = [12]
        box.rectangle.return_value = Mock(left=320, top=195, right=600, bottom=380)
        self.assertEqual(d.bubble(c, (0, 0, 1000, 1000), [.2,.22,.97,.74]), {'clipped': True})
        box.rectangle.return_value.top = 220
        self.assertEqual(d.bubble(c, (0, 0, 1000, 1000), [.2,.22,.97,.74])['hint'], '客服')

    def test_shortcut_ocr(self):
        a = self.driver
        a.guard = Mock()
        a.host = 'kf.zto.com'
        a.rect = (0, 0, 1000, 1000)
        c = Mock()
        box = c.parent.return_value
        box.element_info.class_name = 'quetions-item w50'
        box.parent.return_value.element_info.class_name = 'message question-btn'
        box.rectangle.return_value = Mock(left=320, top=300, right=440, bottom=370)
        a.controls = Mock(return_value=[({'role':'Text'}, c)])
        rows = [dict(x=.35, y=y, text='你好') for y in (.25, .33)]
        a.vision = Mock(return_value=rows)
        self.assertEqual(a.run(dict(action='ocr', excludeSuggestions=True)), rows[:1])

    def test_bubble(self):
        text = Mock()
        box = text.parent.return_value
        box.element_info.runtime_id = [1, 3]
        box.element_info.control_type = 'Group'
        box.element_info.class_name = 'message'
        box.rectangle.return_value = Mock(left=720, right=800)
        self.assertEqual(d.bubble(text, (100, 0, 1100, 900)), {'bubbleId':'1.3', 'hint':'我方'})
        box.rectangle.return_value = Mock(left=410, right=530)
        self.assertEqual(d.bubble(text, (100, 0, 1100, 900))['hint'], '客服')
        box.element_info.class_name = 'message question-btn'
        self.assertEqual(d.bubble(text, (100, 0, 1100, 900))['hint'], '客服')
        box.element_info.class_name = 'quetions-item w50'
        box.parent.return_value.element_info.class_name = 'message question-btn'
        self.assertEqual(d.bubble(text, (100, 0, 1100, 900)), {'suggestion': True})
        box.element_info.class_name = 'message message-system'
        self.assertEqual(d.bubble(text, (100, 0, 1100, 900)), {})

    def test_suggestion(self):
        text = Mock()
        box = text.parent.return_value
        group = box.parent.return_value
        box.element_info.control_type = group.element_info.control_type = 'Group'
        box.element_info.class_name = 'guess-box'
        group.element_info.class_name = 'message message-guess'
        self.assertTrue(d.is_suggestion(text))
        group.element_info.class_name = 'message message-guess-other'
        self.assertFalse(d.is_suggestion(text))
        group.element_info.class_name = 'message message-guess'
        box.element_info.class_name = 'bubble'
        self.assertFalse(d.is_suggestion(text))
        text.parent.return_value = None
        self.assertFalse(d.is_suggestion(text))

    def select(self):
        self.bar.get_value.return_value = 'https://kf.zto.com/?private=abc'
        self.tab.is_selected.return_value = True

    def test_background_login(self):
        self.tab.select.side_effect = lambda: setattr(self.bar.get_value, 'return_value', 'https://www.zto.com/login')
        with self.assertRaisesRegex(ValueError, '本人登录'):
            self.driver.run(self.req)
        self.tab.select.assert_called_once()

    def test_background(self):
        self.tab.select.side_effect = self.select
        for _ in range(2):
            self.assertTrue(self.driver.run(self.req), '后台标签未恢复')
        self.tab.select.assert_called_once()
        self.win.restore.assert_not_called()

    def test_wrong_origin(self):
        with self.assertRaisesRegex(ValueError, '域名'):
            self.driver.run(self.req)

    @patch.object(d.time, 'monotonic', side_effect=[0, 3] * 4)
    def test_restore_home(self, clock):
        self.driver.previous = Mock(return_value=dict(window=18, pid=77, tab=[3, 8]))
        for url in ('https://www.zto.com/other', 'https://www.zto.com.example.org/', 'http://www.zto.com/'):
            self.bar.get_value.return_value = url
            with self.assertRaisesRegex(ValueError, '域名不符'):
                self.driver.focus(self.req)
        self.bar.get_value.return_value = 'https://www.zto.com/'
        self.assertFalse(self.driver.focus(self.req))
        self.assertTrue(self.driver.focus(dict(target={**self.req['target'], 'host':'www.zto.com'}, path='/')))

    def other_chat(self):
        self.driver.previous = Mock(return_value=dict(window=18, pid=77, tab=[3, 8]))
        self.tab.window_text.return_value = '中通快递'
        self.tab.select.side_effect = lambda: setattr(self.bar.get_value, 'return_value', 'www.zto.com')
        other = Mock()
        other.parent.return_value = self.win
        other.element_info.runtime_id = (3, 9)
        other.window_text.return_value = '在线客服'
        other.select.side_effect = self.select
        self.win.descendants.return_value = [self.tab, other]
        return other

    @patch.object(d.time, 'monotonic', side_effect=[0, 3, 4])
    def test_other_chat(self, clock):
        other = self.other_chat()
        self.assertTrue(self.driver.focus(self.req))
        other.select.assert_called_once()

    @patch.object(d.time, 'monotonic', side_effect=[0, 3, 4])
    def test_other_ambiguous(self, clock):
        other = self.other_chat()
        self.win.descendants.return_value.append(other)
        with self.assertRaisesRegex(ValueError, '多个'):
            self.driver.focus(self.req)
        other.select.assert_not_called()

    def test_transient_home(self):
        self.driver.previous = Mock(return_value=dict(window=18, pid=77, tab=[3, 8]))
        self.bar.get_value.side_effect = ['example.org', 'www.zto.com', 'kf.zto.com']
        self.assertTrue(self.driver.focus(self.req))

    def test_entry_invoke(self):
        a = self.driver
        a.guard = Mock()
        a.host, a.handle, a.rect = 'www.zto.com', 18, (0, 0, 100, 100)
        c = Mock()
        c.rectangle.return_value.mid_point.return_value = (90, 70)
        group = c.parent.return_value
        group.element_info.control_type = 'Group'
        group.element_info.element.GetCurrentPropertyValue.return_value = True
        rule = dict(text='在线客服', role='Text')
        a.controls = Mock(return_value=[(dict(rule, x=.9, y=.7), c), ({'role':'Text','text':'退出'}, Mock())])
        with patch.object(d, 'gui') as gui, patch.object(d, 'glide', side_effect=AssertionError('不应移动鼠标')):
            gui.GetAncestor.return_value = 18
            a.run(dict(action='click', rule=rule))
            group.iface_invoke.Invoke.assert_called_once()

    def test_restart_entry(self):
        z = d.zt_browser
        with patch.object(z, 'ROOT', self.file.parent), patch.object(z, 'installed', return_value=[Path('msedge.exe')]), patch.object(z, 'browser_pids') as pids, patch.object(z, 'create_browser') as start, patch.object(z, 'open_target') as opened, patch.object(z, 'maximize_browser') as maximized:
            start.return_value = 88
            for extra in ({}, {'entry': 'personal'}, {'entry': 'https://other.example'}):
                with self.subTest(extra=extra):
                    self.file.write_text(json.dumps(dict(window=18, pid=77, tab=[3, 8], checkedAt=123, **extra)))
                    pids.side_effect = [set(), {88}]
                    self.driver.run(dict(action='open', url=z.HOME))
                    self.assertEqual(start.call_args.args[0][-1], 'about:blank')
                    opened.assert_called_once()
                    opened.reset_mock()
                    start.reset_mock()

    def test_snapshot(self):
        self.select()
        self.tab.window_text.return_value = '特殊标题 订单123'
        self.driver.remember(self.win)
        data = json.loads(self.file.read_text())
        self.assertGreater(data.pop('checkedAt'), 0)
        self.assertEqual(data, dict(window=18, pid=77, tab=[3, 8], entry='personal'))
        self.bar.get_value.return_value = 'example.org'
        self.tab.is_selected.return_value = False
        self.tab.select.side_effect = self.select
        new = d.DesktopDriver()
        new.snapshot = self.file
        new.address_bars = self.driver.address_bars
        self.assertTrue(new.run(self.req))
        self.tab.select.assert_called_once()

    def test_ambiguous(self):
        self.win.descendants.return_value = [self.tab, self.tab]
        with self.assertRaisesRegex(ValueError, '多个'):
            self.driver.run(self.req)
        self.tab.select.assert_not_called()

    def test_personal_entry(self):
        self.req['target']['host'] = 'www.zto.com'
        self.req['path'] = '/'
        for url in ('https://www.zto.com/myExpressOther', 'https://other.example/myExpress', 'http://www.zto.com/myExpress'):
            self.bar.get_value.return_value = url
            self.assertFalse(self.driver.focus(self.req))
        self.bar.get_value.return_value = 'https://www.zto.com/myExpress?from=login'
        self.assertTrue(self.driver.focus(self.req))
        self.tab.select.assert_not_called()

    def test_personal_background(self):
        self.req['target']['host'] = 'www.zto.com'
        self.req['path'] = '/'
        self.tab.window_text.return_value = '我的快递 - 中通快递 - 个人'
        self.tab.select.side_effect = lambda: setattr(self.bar.get_value, 'return_value', 'https://www.zto.com/myExpress')
        self.assertTrue(self.driver.focus(self.req))
        self.tab.select.assert_called_once()

    def test_personal_guard(self):
        self.binding([[self.bar]])
        self.bar.get_value.return_value = 'https://www.zto.com/myExpress'
        self.driver.controls.return_value = [({'role':'Hyperlink','text':'退出'},Mock())]
        self.driver.bind(dict(self.req['target'], host='www.zto.com'))
        self.driver.remember.assert_not_called()
        self.bar.get_value.return_value = 'https://www.zto.com/orders'
        with self.assertRaisesRegex(ValueError, '入口'):
            self.driver.guard()

    def test_home(self):
        self.req['target']['host'] = 'www.zto.com'
        self.req['path'] = '/'
        self.tab.window_text.return_value = '中通快递 - 内存使用量 - 87.3 MB'
        self.tab.select.side_effect = lambda: setattr(self.bar.get_value, 'return_value', 'https://www.zto.com/')
        self.assertTrue(self.driver.run(self.req))
        self.tab.select.assert_called_once()

    def test_focus_maximizes_window(self):
        self.bar.get_value.return_value = 'https://kf.zto.com/'
        self.win.is_maximized.return_value = True
        self.assertTrue(self.driver.focus(self.req))
        self.win.maximize.assert_not_called()
        self.win.is_maximized.return_value = False
        self.win.is_maximized.side_effect = lambda: self.win.maximize.called
        self.assertTrue(self.driver.focus(self.req))
        self.win.maximize.assert_called_once()

    def test_focus_minimized_maximizes_without_restore(self):
        self.bar.get_value.return_value = 'https://kf.zto.com/'
        self.win.is_maximized.return_value = False
        self.win.is_maximized.side_effect = lambda: self.win.maximize.called
        self.assertTrue(self.driver.focus(self.req))
        self.win.restore.assert_not_called()
        self.win.maximize.assert_called_once()

    def test_launch_maximizes_window_once(self):
        z = d.zt_browser
        with TemporaryDirectory() as tmp:
            with patch.object(z, 'ROOT', Path(tmp)), \
                 patch.object(z, 'installed', return_value=[Path('msedge.exe')]), \
                 patch.object(z, 'browser_pids', side_effect=[set(), {77}]), \
                 patch.object(z, 'create_browser', return_value=77), \
                 patch.object(z, 'maximize_browser') as maximize, \
                 patch.object(z, 'open_target') as target:
                z.launch()
                maximize.assert_called_once_with(77)
                target.assert_called_once()

    def test_launch_tolerates_transient_unknown_identity(self):
        z = d.zt_browser
        exe = Path(r'C:\Test Browser\msedge.exe')
        with TemporaryDirectory() as tmp:
            arg = f'"{exe}" "--user-data-dir={Path(tmp) / exe.stem}"'
            rows = [[], [Mock(ProcessId=77, ExecutablePath=None, CommandLine=arg)],
                    [Mock(ProcessId=77, ExecutablePath=str(exe), CommandLine=arg)]]
            wmi = Mock()
            wmi.ExecQuery.side_effect = lambda _sql: rows.pop(0)
            with patch.object(z, 'ROOT', Path(tmp)), \
                 patch.object(z, 'installed', return_value=[exe]), \
                 patch.object(z.win32com.client, 'GetObject', return_value=wmi), \
                 patch.object(z, 'create_browser', return_value=77), \
                 patch.object(z, 'maximize_browser'), \
                 patch.object(z, 'open_target') as opened:
                z.launch()
                opened.assert_called_once()

    def test_maximize_browser_skips_when_maximized(self):
        z = d.zt_browser
        maximized = (0, 3, (-1, -1), (-1, -1), (0, 0, 0, 0))
        with patch.object(z.gui, 'EnumWindows', side_effect=lambda cb, extra: cb(18, extra)), \
             patch.object(z.gui, 'IsWindowVisible', return_value=True), \
             patch.object(z.win32process, 'GetWindowThreadProcessId', return_value=(0, 77)), \
             patch.object(z.gui, 'GetWindowText', return_value='中通'), \
             patch.object(z.gui, 'GetWindowPlacement', return_value=maximized), \
             patch.object(z.gui, 'ShowWindow') as show:
            self.assertTrue(z.maximize_browser(77))
            show.assert_not_called()

    def test_maximize_browser_maximizes_once(self):
        z = d.zt_browser
        normal = (0, 1, (-1, -1), (-1, -1), (0, 0, 0, 0))
        maximized = (0, 3, (-1, -1), (-1, -1), (0, 0, 0, 0))
        with patch.object(z.gui, 'EnumWindows', side_effect=lambda cb, extra: cb(18, extra)), \
             patch.object(z.gui, 'IsWindowVisible', return_value=True), \
             patch.object(z.win32process, 'GetWindowThreadProcessId', return_value=(0, 77)), \
             patch.object(z.gui, 'GetWindowText', return_value='中通'), \
             patch.object(z.gui, 'GetWindowPlacement', side_effect=[normal, maximized]), \
             patch.object(z.gui, 'ShowWindow') as show:
            self.assertTrue(z.maximize_browser(77))
            self.assertTrue(z.maximize_browser(77))
            show.assert_called_once_with(18, 3)

    def test_bind_maximizes_window(self):
        gui = self.binding([[self.bar]])
        normal = (0, 1, (-1, -1), (-1, -1), (0, 0, 0, 0))
        maximized = (0, 3, (-1, -1), (-1, -1), (0, 0, 0, 0))
        gui.GetWindowPlacement.side_effect = [normal, maximized]
        self.bar.get_value.return_value = 'https://kf.zto.com/'
        self.assertTrue(self.driver.bind(self.req['target']))
        gui.ShowWindow.assert_called_once_with(18, 3)

    def test_bind_skips_maximize_when_maximized(self):
        gui = self.binding([[self.bar]])
        self.bar.get_value.return_value = 'https://kf.zto.com/'
        self.assertTrue(self.driver.bind(self.req['target']))
        gui.ShowWindow.assert_not_called()

    def test_bind_fails_when_not_maximized(self):
        gui = self.binding([[self.bar]])
        normal = (0, 1, (-1, -1), (-1, -1), (0, 0, 0, 0))
        gui.GetWindowPlacement.return_value = normal
        self.bar.get_value.return_value = 'https://kf.zto.com/'
        with patch.object(d.time, 'monotonic', side_effect=[0, 3]), patch.object(d.time, 'sleep'):
            with self.assertRaisesRegex(ValueError, '最大化'):
                self.driver.bind(self.req['target'])
        gui.ShowWindow.assert_called_once_with(18, 3)
        self.driver.remember.assert_not_called()

    def test_corrupt(self):
        self.file.write_text('{')
        self.tab.window_text.return_value = '其他网页'
        self.assertFalse(self.driver.run(self.req))
        self.tab.select.assert_not_called()


if __name__ == '__main__':
    unittest.main()
