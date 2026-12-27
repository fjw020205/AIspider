import ctypes
import json
import os
from pathlib import Path
import re
import time
import base64
import hashlib
from functools import cache
from motion import glide, check_cursor
from urllib.parse import urlsplit

ctypes.windll.user32.SetProcessDpiAwarenessContext(-4)
import win32gui as gui
import win32api
import win32process
import login_state
import zt_browser
import zt_login
from pywinauto import Desktop, mouse, keyboard
import mss
import cv2
import numpy as np


@cache
def model():
    from rapidocr_onnxruntime import RapidOCR
    return RapidOCR()


def recognize(image):
    rows, _ = model()(image)
    h, w = image.shape[:2]
    out = []
    for box, text, score in rows or []:
        if float(score) < .8:
            continue
        points = np.asarray(box, dtype=float)
        xs, ys = points[:, 0] / w, points[:, 1] / h
        out.append(dict(text=text, role='OCR', x=float(np.mean(xs)), y=float(np.mean(ys)),
                        box=[float(xs.min()), float(ys.min()), float(xs.max()), float(ys.max())]))
    return out


def shortcut(box):
    if box and box.element_info.class_name == 'quetions-item w50':
        parent = box.parent()
        return bool(parent and parent.element_info.class_name == 'message question-btn')
    return False


def message_box(box):
    return (box and box.element_info.control_type == 'Group'
            and box.element_info.class_name in ('message', 'message question-btn'))


LAYOUT_ERROR = '页面布局或缩放不一致，已停止（请恢复浏览器默认缩放并最大化窗口后重试）'


def column_x(x, column):
    left, right = column
    return (x - left) / (right - left)


def ocr_geometry(row, column, area):
    col = column_x(row['x'], column)
    row['col'] = round(col, 4)
    if col <= .45:
        row['hint'] = '客服'
    elif col >= .55:
        row['hint'] = '我方'
    box = row.get('box')
    if isinstance(box, list) and len(box) == 4 and all(isinstance(v, (int, float)) for v in box):
        l, t, r, b = area
        tx, ty = (r - l) * .001, (b - t) * .001
        if box[0] <= l + tx or box[1] <= t + ty or box[2] >= r - tx or box[3] >= b - ty:
            row['clipped'] = True
    return row


def adaptive_geometry(rect, doc, edit, send):
    check(edit is not None and send is not None, LAYOUT_ERROR)
    l, t, r, b = rect
    w, h = r - l, b - t
    check(w > 0 and h > 0, LAYOUT_ERROR)

    def nx(px):
        return (px - l) / w

    def ny(py):
        return (py - t) / h

    col_l = min(nx(edit.left), nx(send.left))
    col_r = max(nx(edit.right), nx(send.right))
    top = ny(doc.top) if doc is not None else 0.0
    bottom = ny(edit.top)
    check(col_r - col_l >= .2 and bottom - top >= .2, LAYOUT_ERROR)
    pad = .02
    actions = [max(0.0, col_l - pad), max(0.0, min(ny(edit.top), ny(send.top)) - pad),
               min(1.0, col_r + pad), min(1.0, max(ny(edit.bottom), ny(send.bottom)) + pad)]
    check(actions[0] < actions[2] and actions[1] < actions[3], LAYOUT_ERROR)
    return {'column': [col_l, col_r], 'history': [col_l, top, col_r, bottom], 'actions': actions}


def bubble(text, rect, area=None, column=None):
    box = text.parent()
    if not box or box.element_info.control_type != 'Group':
        return {}
    kind = box.element_info.class_name
    if shortcut(box):
        return {'suggestion': True}
    if not message_box(box):
        return {}
    bounds = box.rectangle()
    left, top, right, bottom = rect
    width = right - left
    if area:
        x,y,u,v = area
        height = bottom - top
        if (bounds.left < left + int(x*width) or bounds.right > left + int(u*width)
                or bounds.top < top + int(y*height) or bounds.bottom > top + int(v*height)):
            return {'clipped': True}
    if column:
        col = column_x(((bounds.left + bounds.right) / 2 - left) / width, column)
        if col <= .45:
            hint = '客服'
        elif kind == 'message' and col >= .55:
            hint = '我方'
        else:
            return {}
    elif .29 <= (bounds.left-left)/width <= .35:
        hint = '客服'
    elif kind == 'message' and (bounds.left-left)/width >= .55:
        hint = '我方'
    else:
        return {}
    rid = box.element_info.runtime_id
    return dict(hint=hint, bubbleId='.'.join(map(str, rid))) if rid else {}


def is_suggestion(text):
    box = text.parent()
    if not box or box.element_info.control_type != 'Group' or box.element_info.class_name != 'guess-box':
        return False
    group = box.parent()
    return bool(group and group.element_info.control_type == 'Group' and
                group.element_info.class_name == 'message message-guess')


def inside(item, area):
    l, t, r, b = area
    return l <= item['x'] < r and t <= item['y'] < b


def check(condition, message):
    if not condition:
        raise ValueError(message)


def is_maximized(handle):
    return gui.GetWindowPlacement(handle)[1] == 3


def maximize_window(is_maximized, maximize):
    if is_maximized():
        return
    maximize()
    deadline = time.monotonic() + 2
    while not is_maximized():
        check(time.monotonic() < deadline, '窗口未能最大化，已停止')
        time.sleep(.05)
    time.sleep(.2)


ENTRY_PATHS = ('/', '/myExpress')


def check_login(url):
    if (url.scheme == 'https' and url.hostname in ('kf.zto.com', 'www.zto.com')
            and url.path.rstrip('/').lower() == '/login'):
        raise ValueError('已进入中通登录页，请本人登录后继续')


class DesktopDriver:
    handle = None
    last = None

    dirty_mark = False
    waiting_host = None
    _state_saver = None

    def check_window(self, foreground=True):
        h = self.handle
        if foreground:
            check(h and gui.GetForegroundWindow() == h, '前台窗口改变，已停止')
        check(win32process.GetWindowThreadProcessId(h) == self.pid, '窗口进程或线程改变，已停止')
        check(gui.GetWindowRect(h) == self.rect, '窗口位置或大小改变，已停止')

    def guard(self, foreground=True):
        self.check_window(foreground)
        title = gui.GetWindowText(self.handle)
        check(title == self.title or (self.dirty_mark and title == '*' + self.title), '窗口标题改变，已停止')
        check(not any(win32api.GetAsyncKeyState(k) & 0x8000 for k in (16, 17, 18, 27, 91, 92)), '按键中断')
        if self.host:
            value = self.address.get_value().strip()
            url = urlsplit(value if '://' in value else 'https://' + value)
            if self.host == 'kf.zto.com':
                check_login(url)
            check(url.scheme == 'https' and url.hostname == self.host, '目标域名不符')
            if self.host == 'www.zto.com':
                check_login(url)
                check((url.path or '/') in ENTRY_PATHS, '当前页面不是已确认的中通客服入口，已停止')

    @staticmethod
    def address_bars(window):
        return [c for c in window.descendants(control_type='Edit') if c.is_visible() and
                re.search('地址栏|地址和搜索栏|Address and search bar', c.element_info.name, re.I)]

    snapshot = zt_browser.ROOT / 'resume.json'
    browser_pids = staticmethod(zt_browser.browser_pids)

    @staticmethod
    def tabs(window):
        result = []
        for tab in window.descendants(control_type='TabItem'):
            parent = tab.parent()
            while parent and parent.element_info.control_type not in ('Window', 'Document'):
                parent = parent.parent()
            if parent and parent.element_info.control_type == 'Window':
                result.append(tab)
        return result

    def remember(self, window):
        selected = [tab for tab in self.tabs(window) if tab.is_selected()]
        data = dict(window=window.handle, pid=window.process_id(), checkedAt=int(time.time()), entry='personal',
                    tab=list(selected[0].element_info.runtime_id) if len(selected) == 1 else [])
        self.snapshot.parent.mkdir(parents=True, exist_ok=True)
        temp = self.snapshot.with_suffix(f'.{os.getpid()}.tmp')
        temp.write_text(json.dumps(data), encoding='utf-8')
        temp.replace(self.snapshot)

    def previous(self):
        try:
            saved = json.loads(self.snapshot.read_text(encoding='utf-8'))
            if isinstance(saved, dict) and isinstance(saved.get('tab'), list) and all(
                    type(i) is int for i in [saved.get('window'), saved.get('pid'), *saved['tab']]):
                return saved
        except (OSError, ValueError):
            pass
        return {}

    def matches(self, window, req, selected=False):
        bars = self.address_bars(window)
        if len(bars) != 1:
            return False
        value = bars[0].get_value().strip()
        url = urlsplit(value if '://' in value else 'https://' + value)
        if selected and req['target']['host'] == 'kf.zto.com':
            check_login(url)
        if url.scheme != 'https' or url.hostname != req['target']['host']:
            return False
        if url.hostname == 'www.zto.com' and req.get('path') == '/':
            return (url.path or '/') in ENTRY_PATHS
        return 'path' not in req or (url.path or '/') == req['path']

    def focus(self, req):
        target = req['target']
        chat = target['host'] == 'kf.zto.com'
        previous = self.previous() if chat else {}
        active, restored, named = [], [], []
        owners = self.browser_pids() if target['host'] in ('kf.zto.com', 'www.zto.com') else None
        for window in Desktop(backend='uia').windows(class_name=target['className']):
            if owners is not None and window.process_id() not in owners:
                continue
            if not re.search(target['title'], window.window_text()):
                continue
            if self.matches(window, req):
                active.append((window, None))
                continue
            if not chat:
                if target['host'] == 'www.zto.com':
                    for tab in self.tabs(window):
                        if re.match(r'^(?:中通快递|我的快递 - 中通快递 - 个人)(?:$| - 内存使用量)', tab.window_text()):
                            named.append((window, tab))
                continue
            known = previous.get('window') == window.handle and previous.get('pid') == window.process_id()
            for tab in self.tabs(window):
                if known and previous['tab'] and list(tab.element_info.runtime_id) == previous['tab']:
                    restored.append((window, tab))
                elif re.search(r'中通.*客服|客服.*中通|^在线客服(?:$| - )|^kf\.zto\.com(?:$|/| )', tab.window_text(), re.I):
                    named.append((window, tab))
        for candidates in (active, restored, named):
            if not candidates:
                continue
            check(len(candidates) == 1, '多个匹配窗口或标签，请只保留一个目标后继续')
            window, tab = candidates[0]
            if window.is_minimized():
                if target['host'] in ('kf.zto.com', 'www.zto.com'):
                    if not window.is_maximized():
                        window.maximize()
                else:
                    window.restore()
            window.set_focus()
            for _ in range(6):
                if gui.GetForegroundWindow() == window.handle:
                    break
                time.sleep(.05)
            else:
                raise ValueError('浏览器未进入前台，已停止，请手动切换')
            if target['host'] in ('kf.zto.com', 'www.zto.com'):
                maximize_window(window.is_maximized, window.maximize)
            if tab is None:
                return True
            tab.select()
            deadline = time.monotonic() + 2
            while not self.matches(window, req, selected=True):
                if time.monotonic() >= deadline:
                    if candidates is restored and self.matches(window, {'target': {'host': 'www.zto.com'}, 'path': '/'}):
                        break  # 旧标签退回官网入口页，仍须检查其他客服标签
                    raise ValueError('恢复标签域名不符，请手动切换至中通客服')
                time.sleep(.1)
            else:
                return True
        return False

    def bind(self, target, waiting=False):
        pinned = waiting and self.waiting_host and self.waiting_host == target.get('host')
        if pinned:
            self.check_window()
        else:
            self.waiting_host = None
        h = self.handle if pinned else gui.GetForegroundWindow()
        title = gui.GetWindowText(h)
        check(re.search(target['title'], title), '前台窗口标题不匹配')
        if target.get('className'):
            check(gui.GetClassName(h) == target['className'], '窗口类型不符')
        pid = win32process.GetWindowThreadProcessId(h)
        if target.get('host') in ('kf.zto.com', 'www.zto.com'):
            check(pid[1] in self.browser_pids(), '前台窗口不是中通专用浏览器')
        if not pinned:
            if target.get('host') in ('kf.zto.com', 'www.zto.com'):
                maximize_window(lambda: is_maximized(h), lambda: gui.ShowWindow(h, 3))
            self.handle, self.pid = h, pid
            self.rect = gui.GetWindowRect(h)
        self.title = title
        self.dirty_mark = bool(target.get('dirtyMark'))
        self.root = Desktop(backend='uia').window(handle=h).wrapper_object()
        self.host = target.get('host')
        self.last = None
        if self.host:
            bars = self.address_bars(self.root)
            if self.host == 'kf.zto.com':
                for _ in range(2):
                    if bars:
                        break
                    time.sleep(.1)
                    check(gui.GetForegroundWindow() == h, '前台窗口改变，已停止')
                    bars = self.address_bars(self.root)
            check(len(bars) == 1, '未能确认浏览器地址栏')
            self.address = bars[0]
        if waiting and self.host in ('www.zto.com', 'kf.zto.com'):
            value = self.address.get_value().strip()
            url = urlsplit(value if '://' in value else 'https://' + value)
            if url.scheme == 'https' and url.hostname == self.host:
                self.waiting_host = self.host
        self.guard()
        if self.host in ('www.zto.com', 'kf.zto.com'):
            self.verify_login()
        if self.host == 'kf.zto.com':
            self.remember(self.root)
        return True

    def verify_login(self):
        pairs = self.controls([0, 0, 1, 1])
        self.guard()
        state = zt_login.verify(self.snapshot.with_name('login.json'), self.host, [i for i, _ in pairs])
        if state in ('signed-in', 'chat-ready'):
            self.start_state_saver()

    def start_state_saver(self):
        if self._state_saver is None:
            self._state_saver = login_state.LoginStateSaver(zt_browser.profile_dir())
        self._state_saver.start()

    def close(self):
        saver, self._state_saver = self._state_saver, None
        if saver is not None:
            saver.stop(final=True)

    def controls(self, area):
        l,t,r,b = self.rect
        root = self.root
        anchors = {}
        if self.host:
            docs = [d for d in root.descendants(control_type='Document') if d.is_visible()]
            if not docs:
                self.anchors = anchors
                return []
            root = max(docs, key=lambda d: d.rectangle().width()*d.rectangle().height())
            anchors['doc'] = root.rectangle()
        items = []
        for c in root.descendants():
            role = c.element_info.control_type
            if role not in ('Text','Edit','Button','Hyperlink','ListItem','Image','MenuItem','CheckBox','TabItem','ComboBox','Custom'):
                continue
            if not c.is_visible() or not c.is_enabled() or c.element_info.element.CurrentIsPassword:
                continue
            box = c.rectangle()
            if box.width() <= 0 or box.height() <= 0:
                continue
            text = c.window_text().strip()
            if self.host == 'kf.zto.com':
                if role == 'Edit' and 'edit' not in anchors:
                    anchors['edit'] = box
                elif role == 'Button' and text == '发送' and 'send' not in anchors:
                    anchors['send'] = box
            x,y = box.mid_point()
            item = dict(x=(x-l)/(r-l), y=(y-t)/(b-t), role=role, text=text, aid=c.element_info.automation_id)
            if inside(item, area):
                if self.host == 'kf.zto.com' and role == 'Text' and is_suggestion(c):
                    item['suggestion'] = True
                items.append((item,c))
        self.anchors = anchors
        return items

    def message_regions(self, area):
        l,t,r,b = self.rect
        regions = set()
        try:
            groups = self.root.descendants(control_type='Group')
        except Exception:
            return regions
        for g in groups:
            try:
                if (g.element_info.class_name not in ('message', 'message question-btn')
                        or not g.is_visible()):
                    continue
                box = g.rectangle()
            except Exception:
                continue
            if box.width() <= 0 or box.height() <= 0:
                continue
            cx, cy = box.mid_point()
            if not inside({'x': (cx-l)/(r-l), 'y': (cy-t)/(b-t)}, area):
                continue
            regions.add(((box.left-l)/(r-l), (box.top-t)/(b-t),
                         (box.right-l)/(r-l), (box.bottom-t)/(b-t)))
        return regions

    def adaptive_layout(self):
        anchors = getattr(self, 'anchors', {})
        return adaptive_geometry(self.rect, anchors.get('doc'), anchors.get('edit'), anchors.get('send'))

    def capture(self, area):
        l,t,r,b = self.rect
        x,y,u,v = area
        check(0 <= x < u <= 1 and 0 <= y < v <= 1, '截图范围无效')
        box = (l+int(x*(r-l)), t+int(y*(b-t)), l+int(u*(r-l)), t+int(v*(b-t)))
        with mss.mss() as screen:
            image = cv2.cvtColor(np.asarray(screen.grab(box)), cv2.COLOR_BGRA2BGR)
        self.guard()
        return image

    def vision(self, area):
        image = self.capture(area)
        key = (tuple(area),hashlib.sha256(image).digest())
        if self.last and self.last[0] == key:
            return self.last[1]
        rows = recognize(image)
        x,y,u,v = area
        for row in rows:
            row['x'] = x + row['x']*(u-x)
            row['y'] = y + row['y']*(v-y)
            if isinstance(row.get('box'), list) and len(row['box']) == 4:
                bx1,by1,bx2,by2 = row['box']
                row['box'] = [x + bx1*(u-x), y + by1*(v-y), x + bx2*(u-x), y + by2*(v-y)]
        self.last = (key, rows)
        return rows

    def run(self, req):
        action = req['action']
        if action == 'ping':
            return '就绪'
        if action == 'open':
            url = req['url']
            check(urlsplit(url).scheme == 'https' and urlsplit(url).hostname, '只允许 HTTPS 地址')
            if url == zt_browser.HOME:
                zt_browser.launch()
            else:
                os.startfile(url)
            return True
        if action == 'clear_login_state':
            saver, self._state_saver = self._state_saver, None
            if saver is not None:
                saver.stop(final=False)
            return login_state.clear_login_state(login_state.STATE_PATH)
        if action == 'focus':
            return self.focus(req)
        if action == 'bind':
            return self.bind(req['target'], req.get('waiting', False))
        if action == 'layout':
            self.guard(foreground=False)
            check(self.host == 'kf.zto.com', LAYOUT_ERROR)
            self.controls([0, 0, 1, 1])
            return self.adaptive_layout()
        self.guard(foreground=action != 'scan')
        if (action == 'crop' and self.host == 'kf.zto.com') or (action == 'click' and self.host == 'www.zto.com'):
            self.verify_login()
        area = req.get('area',[0,0,1,1])
        if action == 'ocr':
            layout = None
            if req.get('adaptive') and self.host == 'kf.zto.com':
                self.controls([0, 0, 1, 1])
                layout = self.adaptive_layout()
                area = layout['history']
            if self.host != 'kf.zto.com' or not req.get('excludeSuggestions'):
                rows = self.vision(area)
            else:
                l,t,r,b = self.rect
                menus, messages = set(), set()
                dialogue = req.get('dialogueOnly')
                for item, control in self.controls(area):
                    if not item.get('suggestion') and item.get('role') != 'Text':
                        continue
                    parent = control.parent()
                    if item.get('suggestion') or shortcut(parent):
                        regions = menus
                    elif dialogue and message_box(parent):
                        regions = messages
                    else:
                        continue
                    box = parent.rectangle()
                    regions.add(((box.left-l)/(r-l), (box.top-t)/(b-t),
                                 (box.right-l)/(r-l), (box.bottom-t)/(b-t)))
                self.guard()
                if dialogue and layout:
                    messages |= self.message_regions(area)
                if dialogue and not messages and not layout:
                    rows = []
                else:
                    rows = [row for row in self.vision(area)
                            if (not dialogue or not messages or any(inside(row, box) for box in messages))
                            and not any(inside(row, box) for box in menus)]
            if layout:
                for row in rows:
                    ocr_geometry(row, layout['column'], layout['history'])
            return rows
        if action == 'crop':
            return base64.b64encode(cv2.imencode('.png',self.capture(area))[1]).decode()
        adaptive = bool(req.get('adaptive')) and self.host == 'kf.zto.com'
        layout = None
        if adaptive:
            pairs = self.controls([0, 0, 1, 1])
            layout = self.adaptive_layout()
            area = layout['history'] if action == 'scan' else layout['actions']
            pairs = [(i,c) for i,c in pairs if inside(i, area)]
        else:
            pairs = self.controls(area)
        self.guard(foreground=action != 'scan')
        if action == 'scan':
            if self.host == 'kf.zto.com' and req.get('bubbles'):
                for item, control in pairs:
                    if adaptive:
                        item['col'] = round(column_x(item['x'], layout['column']), 4)
                    if item['role'] == 'Text' and not item.get('suggestion'):
                        item.update(bubble(control, self.rect, area, layout['column'] if adaptive else None))
                if req.get('dialogueOnly'):
                    pairs = [(i,c) for i,c in pairs if i.get('suggestion') or
                             (i['role'] == 'Text' and message_box(c.parent()))]
                self.guard(foreground=False)
            return [i for i,_ in pairs]
        rule = req['rule']
        matches = [(i,c) for i,c in pairs if all(i.get(k)==v for k,v in rule.items())]
        if not matches and rule.get('text') and action != 'type':
            matches = [(i,None) for i in self.vision(area) if i['text']==rule['text']]
        check(len(matches)==1, '目标缺失或不唯一，停止操作')
        item,c = matches[0]
        if action == 'find':
            return item
        check(action in ('click','scroll','type'), '未知动作')
        l,t,r,b = self.rect
        point = (round(l+item['x']*(r-l)),round(t+item['y']*(b-t)))
        def verify():
            self.guard()
            check(gui.GetAncestor(gui.WindowFromPoint(point),2)==self.handle, '目标被遮挡')
            if c is not None:
                check(tuple(c.rectangle().mid_point()) == point and c.is_enabled(), '控件已移动或失效')
        verify()
        if action == 'type':
            text = req['text']
            check(item['role']=='Edit' and not c.get_value() and 0<len(text)<=500 and text.isprintable(), '输入框非空或内容不合规')
        if action == 'click' and rule == {'text': '在线客服', 'role': 'Text'} and c is not None and self.host == 'www.zto.com':
            group = c.parent()
            # 官网把 Invoke 暴露在图标和文字的共同父控件上。
            if group.element_info.control_type == 'Group' and group.element_info.element.GetCurrentPropertyValue(30031):
                check(group.is_visible() and group.is_enabled(), '客服入口不可用')
                verify()
                group.iface_invoke.Invoke()
                return item
        glide(point)
        if action == 'click' and 'expectedDraft' in req:
            edits = [ctrl for row, ctrl in self.controls(area) if row['role'] == 'Edit']
            check(len(edits) == 1 and edits[0].get_value() == req['expectedDraft'], '提交前草稿不符，未发送')
        verify()
        check_cursor(point)
        if action == 'scroll':
            mouse.scroll(coords=point,wheel_dist=req['steps'])
            return item
        mouse.click(coords=point)
        if action == 'type':
            edits = [ctrl for row, ctrl in self.controls(area) if row['role'] == 'Edit']
            check(len(edits) == 1 and edits[0].get_value() == '', '输入前页面或输入框已改变，未输入')
            self.guard()
            check(c.has_keyboard_focus(), '输入框失焦')
            time.sleep(.15)
            for ch in text:
                self.guard()
                check(c.has_keyboard_focus(), '输入框失焦')
                keyboard.send_keys('{'+ch+'}' if ch in '{}+^%()~' else ch, with_spaces=True, pause=0)
            time.sleep(.15)
            actual = ''
            for attempt in range(3):
                if attempt:
                    time.sleep(.15)
                self.guard()
                actual = c.get_value() or ''
                if actual == text:
                    break
            check(actual == text, f'输入回读不一致，未发送（期望 {len(text)} 字，回读 {len(actual)} 字）')
        return item
